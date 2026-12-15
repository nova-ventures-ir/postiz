import { createServer, request as httpRequest } from 'http';
import { AddressInfo } from 'net';
import { PrismaClient, Role } from '@prisma/client';
import { verify } from 'jsonwebtoken';
import { AuthService as JwtAuth } from '@gitroom/helpers/auth/auth.service';
import { OrganizationRepository } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.repository';
import { UsersRepository } from '@gitroom/nestjs-libraries/database/prisma/users/users.repository';
import { embedSessionCookies, embedSignInPage } from '@gitroom/helpers/embed/embed.sso';
import { EmbedPlatformService } from '@gitroom/backend/services/embed/embed.platform.service';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';

jest.mock('@gitroom/backend/services/auth/auth.service', () => ({
  AuthService: class AuthService {},
}));

const NOVA_ORG = 'liveorgembed';
const NOVA_USER = 'liveuserembed';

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

describe('embed platform against Postgres and Redis', () => {
  const prisma = new PrismaClient();

  afterAll(async () => {
    await prisma.userOrganization.deleteMany({
      where: { organization: { novaOrganizationId: NOVA_ORG } },
    });
    await prisma.organization.deleteMany({ where: { novaOrganizationId: NOVA_ORG } });
    await prisma.user.deleteMany({ where: { novaUserId: NOVA_USER } });
    await prisma.$disconnect();
    if (typeof ioRedis.quit === 'function') await ioRedis.quit();
  });

  it('creates the organization, signs the user in once, and rejects the token after that', async () => {
    const wrapped = { model: prisma };
    const organizations = new OrganizationRepository(
      wrapped as never,
      wrapped as never,
      wrapped as never,
      wrapped as never
    );
    const users = new UsersRepository(wrapped as never, wrapped as never);
    const service = new EmbedPlatformService(organizations, users, {
      sessionFor: async (user: { id: string; activated: boolean }) =>
        JwtAuth.signJWT({ id: user.id, activated: user.activated }, { expiresIn: '365d' }),
    } as never);

    await prisma.userOrganization.deleteMany({
      where: { organization: { novaOrganizationId: NOVA_ORG } },
    });
    await prisma.organization.deleteMany({ where: { novaOrganizationId: NOVA_ORG } });
    await prisma.user.deleteMany({ where: { novaUserId: NOVA_USER } });

    const org = await service.ensureOrganization({
      novaOrganizationId: NOVA_ORG,
      name: 'Live Clinic',
      active: true,
    });
    const again = await service.ensureOrganization({
      novaOrganizationId: NOVA_ORG,
      name: 'Live Clinic renamed',
      active: true,
    });
    const created = await service.ensureUser({ novaUserId: NOVA_USER, name: 'Live Agent' });
    await service.upsertMember(org.id, created.id, Role.SUPERADMIN);

    expect(again.id).toBe(org.id);
    const stored = await prisma.organization.findUnique({ where: { id: org.id } });
    expect(stored?.name).toBe('Live Clinic renamed');
    expect(stored?.deletedAt).toBeNull();

    const loginUrl = await service.loginUrl(created.id, org.id);
    const url = new URL(loginUrl!);
    const token = url.searchParams.get('token')!;
    const page = embedSignInPage({
      token,
      org: org.id,
      redirect: url.searchParams.get('redirect') || '',
    });
    expect(page).toContain('method="post"');

    const server = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk as Buffer);
      const fields = new URLSearchParams(Buffer.concat(chunks).toString());
      const session = await service.consume(fields.get('token') || '', fields.get('org') || '');
      if (!session) {
        res.statusCode = 401;
        res.end();
        return;
      }
      res.statusCode = 303;
      res.setHeader('Location', '/launches');
      for (const cookie of embedSessionCookies({
        frontendUrl: process.env.FRONTEND_URL || 'http://localhost:4007',
        jwt: session.jwt,
        organizationId: org.id,
      })) {
        res.appendHeader('set-cookie', cookie);
      }
      res.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;

    try {
      const body = `token=${encodeURIComponent(token)}&org=${encodeURIComponent(org.id)}`;
      const signedIn = await postForm(port, body);
      expect(signedIn.status).toBe(303);
      const auth = signedIn.headers.find((cookie) => cookie.startsWith('auth='));
      expect(auth).toContain('Partitioned');
      expect(auth).toContain('HttpOnly');
      const jwt = auth?.split(';')[0].slice('auth='.length);
      expect(verify(jwt!, process.env.JWT_SECRET!)).toMatchObject({ id: created.id });
      expect(signedIn.headers.some((cookie) => cookie.startsWith(`showorg=${org.id}`))).toBe(true);

      const replay = await postForm(port, body);
      expect(replay.status).toBe(401);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
