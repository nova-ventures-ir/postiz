import { createServer, request as httpRequest } from 'http';
import { AddressInfo } from 'net';
import { Role, User } from '@prisma/client';
import {
  embedSessionCookies,
  embedSignInPage,
} from '@gitroom/helpers/embed/embed.sso';
import { EmbedPlatformService } from '@gitroom/backend/services/embed/embed.platform.service';

jest.mock('@gitroom/backend/services/auth/auth.service', () => ({
  AuthService: class AuthService {},
}));

jest.mock('@gitroom/nestjs-libraries/redis/redis.service', () => {
  const store = new Map<string, string>();
  return {
    ioRedis: {
      async set(key: string, value: string) {
        store.set(key, value);
        return 'OK';
      },
      async getdel(key: string) {
        const value = store.get(key) ?? null;
        store.delete(key);
        return value;
      },
    },
  };
});

const user = {
  id: '11111111-1111-1111-1111-111111111111',
  email: 'agent.user1@social.invalid',
  activated: true,
  password: 'secret',
} as User;

function createService() {
  const organizations = new Map<
    string,
    { id: string; novaOrganizationId: string; active: boolean }
  >();
  const users = new Map<string, { id: string; novaUserId: string; email: string }>();
  const members = new Map<string, { role: Role; disabled: boolean }>();
  let orgCount = 0;
  let userCount = 0;

  const organizationsRepository = {
    findByNovaOrganizationId: jest.fn(async (novaOrganizationId: string) => {
      const found = [...organizations.values()].find(
        (org) => org.novaOrganizationId === novaOrganizationId
      );
      return found
        ? { id: found.id, name: 'Clinic', deletedAt: found.active ? null : new Date() }
        : null;
    }),
    createNovaOrganization: jest.fn(
      async (body: { novaOrganizationId: string; active: boolean }) => {
        orgCount += 1;
        const id = `22222222-2222-2222-2222-22222222222${orgCount}`;
        organizations.set(body.novaOrganizationId, {
          id,
          novaOrganizationId: body.novaOrganizationId,
          active: body.active,
        });
        return { id };
      }
    ),
    updateNovaOrganization: jest.fn(async (id: string, body: { active: boolean }) => {
      const found = [...organizations.values()].find((org) => org.id === id);
      if (found) found.active = body.active;
      return { id };
    }),
    upsertNovaMember: jest.fn(async (orgId: string, userId: string, role: Role) => {
      members.set(`${orgId}:${userId}`, { role, disabled: false });
    }),
    removeNovaMember: jest.fn(async (orgId: string, userId: string) => {
      members.delete(`${orgId}:${userId}`);
    }),
    activeNovaMember: jest.fn(async (orgId: string, userId: string) => {
      const member = members.get(`${orgId}:${userId}`);
      const org = [...organizations.values()].find((item) => item.id === orgId);
      if (!member || member.disabled || !org?.active) return null;
      return { user };
    }),
  };
  const usersRepository = {
    setNovaSuperAdmin: jest.fn(),
    findByNovaUserId: jest.fn(async (novaUserId: string) => {
      return [...users.values()].find((item) => item.novaUserId === novaUserId) ?? null;
    }),
    createNovaUser: jest.fn(async (body: { novaUserId: string; email: string }) => {
      userCount += 1;
      const created = {
        id: user.id,
        novaUserId: body.novaUserId,
        email: body.email,
      };
      users.set(body.novaUserId, created);
      return { id: created.id, email: created.email };
    }),
  };
  const auth = { sessionFor: jest.fn(async () => 'signed-jwt') };

  const service = new EmbedPlatformService(
    organizationsRepository as never,
    usersRepository as never,
    auth as never
  );
  return { service, organizationsRepository, usersRepository, auth };
}

function listen() {
  const server = createServer();
  return new Promise<{ server: typeof server; port: number }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: (server.address() as AddressInfo).port });
    });
  });
}

function postForm(port: number, body: string) {
  return new Promise<{ status: number; headers: string[] }>((resolve, reject) => {
    const req = httpRequest(
      {
        hostname: '127.0.0.1',
        port,
        path: '/embed/sso',
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          'content-length': Buffer.byteLength(body),
        },
      },
      (res) => {
        res.resume();
        const headers = res.rawHeaders.reduce<string[]>((all, item, index) => {
          if (res.rawHeaders[index - 1]?.toLowerCase() === 'set-cookie') all.push(item);
          return all;
        }, []);
        resolve({ status: res.statusCode || 0, headers });
      }
    );
    req.on('error', reject);
    req.end(body);
  });
}

describe('embed platform sign-in', () => {
  const previousFrontend = process.env.FRONTEND_URL;
  const previousToken = process.env.POSTIZ_PLATFORM_TOKEN;

  beforeAll(() => {
    process.env.FRONTEND_URL = 'http://localhost:4007';
    process.env.POSTIZ_PLATFORM_TOKEN = 'platform-secret';
  });

  afterAll(() => {
    process.env.FRONTEND_URL = previousFrontend;
    process.env.POSTIZ_PLATFORM_TOKEN = previousToken;
  });

  it('keeps staging panel administrators scoped to workspaces', async () => {
    const previous = process.env.POSTIZ_PLATFORM_WORKSPACE_ONLY;
    process.env.POSTIZ_PLATFORM_WORKSPACE_ONLY = 'true';
    try {
      const { service, usersRepository } = createService();
      await service.ensureUser({ novaUserId: 'staff', name: 'Staff', superAdmin: true });
      expect(usersRepository.createNovaUser).toHaveBeenCalledWith(expect.objectContaining({ superAdmin: false }));
      expect(await service.setSuperAdmin('staff', true)).toBe(false);
      expect(usersRepository.setNovaSuperAdmin).toHaveBeenCalledWith('staff', false);
    } finally {
      if (previous === undefined) delete process.env.POSTIZ_PLATFORM_WORKSPACE_ONLY;
      else process.env.POSTIZ_PLATFORM_WORKSPACE_ONLY = previous;
    }
  });

  it('provisions one organization and user, then signs that user in once', async () => {
    const { service, organizationsRepository, usersRepository } = createService();

    const first = await service.ensureOrganization({
      novaOrganizationId: 'org-1',
      name: 'Clinic',
      active: true,
    });
    const second = await service.ensureOrganization({
      novaOrganizationId: 'org-1',
      name: 'Clinic',
      active: true,
    });
    const createdUser = await service.ensureUser({
      novaUserId: 'user-1',
      name: 'Ada',
    });
    await service.ensureUser({ novaUserId: 'user-1', name: 'Ada' });
    await service.upsertMember(first.id, createdUser.id, Role.SUPERADMIN);

    expect(second.id).toBe(first.id);
    expect(organizationsRepository.createNovaOrganization).toHaveBeenCalledTimes(1);
    expect(usersRepository.createNovaUser).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'agent.user1@social.invalid' })
    );
    expect(usersRepository.createNovaUser).toHaveBeenCalledTimes(1);

    const loginUrl = await service.loginUrl(createdUser.id, first.id);
    expect(loginUrl).toContain('/embed/sso?');
    const url = new URL(loginUrl!);
    const token = url.searchParams.get('token')!;
    const org = url.searchParams.get('org')!;
    const page = embedSignInPage({ token, org, redirect: '/launches' });
    expect(page).toContain(`value="${token}"`);
    expect(page).toContain('method="post"');

    const { server, port } = await listen();
    server.on('request', async (req, res) => {
      if (req.method !== 'POST') {
        res.statusCode = 404;
        res.end();
        return;
      }
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const fields = new URLSearchParams(Buffer.concat(chunks).toString());
      const session = await service.consume(
        fields.get('token') || '',
        fields.get('organizationId') || fields.get('org') || ''
      );
      if (!session) {
        res.statusCode = 401;
        res.end();
        return;
      }
      res.statusCode = 303;
      res.setHeader('Location', '/launches');
      for (const cookie of embedSessionCookies({
        frontendUrl: 'http://localhost:4007',
        jwt: session.jwt,
        organizationId: org,
      })) {
        res.appendHeader('set-cookie', cookie);
      }
      res.end();
    });

    try {
      const body = `token=${encodeURIComponent(token)}&org=${encodeURIComponent(org)}&redirect=%2Flaunches`;
      const signedIn = await postForm(port, body);
      expect(signedIn.status).toBe(303);
      expect(signedIn.headers.some((cookie) => cookie.startsWith('auth=signed-jwt'))).toBe(
        true
      );
      expect(
        signedIn.headers.some(
          (cookie) =>
            cookie.includes(`showorg=${org}`) &&
            cookie.includes('Partitioned') &&
            cookie.includes('SameSite=None') &&
            cookie.includes('HttpOnly')
        )
      ).toBe(true);
      expect(signedIn.headers.some((cookie) => cookie.startsWith('embedded=1'))).toBe(true);

      const again = await postForm(port, body);
      expect(again.status).toBe(401);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it('refuses a login when the membership was removed', async () => {
    const { service } = createService();
    const org = await service.ensureOrganization({
      novaOrganizationId: 'org-2',
      name: 'Clinic',
      active: true,
    });
    const created = await service.ensureUser({ novaUserId: 'user-2', name: 'Ada' });
    await service.upsertMember(org.id, created.id, Role.USER);
    await service.removeMember(org.id, created.id);

    await expect(service.loginUrl(created.id, org.id)).resolves.toBeUndefined();
  });
});
