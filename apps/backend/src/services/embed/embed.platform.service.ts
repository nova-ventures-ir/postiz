import { Injectable } from '@nestjs/common';
import { Role, User } from '@prisma/client';
import { randomBytes, timingSafeEqual } from 'crypto';
import { OrganizationRepository } from '@gitroom/nestjs-libraries/database/prisma/organizations/organization.repository';
import { UsersRepository } from '@gitroom/nestjs-libraries/database/prisma/users/users.repository';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import { AuthService } from '@gitroom/backend/services/auth/auth.service';

const EMBED_SSO_TTL_SECONDS = 5 * 60;
const EMBED_SSO_PREFIX = 'embed-sso:';

export class EmbedNotConfiguredError extends Error {
  constructor() {
    super('Postiz platform API is not configured');
  }
}

@Injectable()
export class EmbedPlatformService {
  constructor(
    private _organizationRepository: OrganizationRepository,
    private _usersRepository: UsersRepository,
    private _authService: AuthService
  ) {}

  configured() {
    return Boolean(process.env.POSTIZ_PLATFORM_TOKEN);
  }

  tokenMatches(provided: string | undefined) {
    const expected = process.env.POSTIZ_PLATFORM_TOKEN;
    if (!expected || !provided) return false;
    const left = Buffer.from(provided);
    const right = Buffer.from(expected);
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  }

  async ensureOrganization(body: {
    novaOrganizationId: string;
    name: string;
    active: boolean;
  }) {
    const name = body.name.trim() || 'Organization';
    const existing = await this._organizationRepository.findByNovaOrganizationId(
      body.novaOrganizationId
    );
    if (existing) {
      await this._organizationRepository.updateNovaOrganization(existing.id, {
        name,
        active: body.active,
      });
      return { id: existing.id };
    }

    try {
      return await this._organizationRepository.createNovaOrganization({
        novaOrganizationId: body.novaOrganizationId,
        name,
        active: body.active,
      });
    } catch (error) {
      if (!isUnique(error)) throw error;
      const again = await this._organizationRepository.findByNovaOrganizationId(
        body.novaOrganizationId
      );
      if (!again) throw error;
      return { id: again.id };
    }
  }

  async ensureUser(body: { novaUserId: string; name: string; superAdmin?: boolean }) {
    // A staging panel admin may manage its workspace, never the entire instance.
    if (process.env.POSTIZ_PLATFORM_WORKSPACE_ONLY === 'true') {
      body = { ...body, superAdmin: false };
    }
    const email = agentEmail(body.novaUserId);
    const name = body.name.trim() || 'Agent';
    const existing = await this._usersRepository.findByNovaUserId(body.novaUserId);
    if (existing) {
      if (body.superAdmin !== undefined) {
        await this._usersRepository.setNovaSuperAdmin(body.novaUserId, body.superAdmin);
      }
      return existing;
    }

    try {
      return await this._usersRepository.createNovaUser({
        novaUserId: body.novaUserId,
        email,
        name,
        superAdmin: body.superAdmin,
      });
    } catch (error) {
      if (!isUnique(error)) throw error;
      const again = await this._usersRepository.findByNovaUserId(body.novaUserId);
      if (!again) throw error;
      if (body.superAdmin !== undefined) {
        await this._usersRepository.setNovaSuperAdmin(body.novaUserId, body.superAdmin);
      }
      return again;
    }
  }

  async setSuperAdmin(novaUserId: string, superAdmin: boolean) {
    const enabled = superAdmin && process.env.POSTIZ_PLATFORM_WORKSPACE_ONLY !== 'true';
    await this._usersRepository.setNovaSuperAdmin(novaUserId, enabled);
    return enabled;
  }

  async upsertMember(organizationId: string, userId: string, role: Role) {
    await this._organizationRepository.upsertNovaMember(
      organizationId,
      userId,
      role
    );
  }

  async removeMember(organizationId: string, userId: string) {
    await this._organizationRepository.removeNovaMember(organizationId, userId);
  }

  async loginUrl(userId: string, organizationId: string) {
    const frontend = process.env.FRONTEND_URL;
    if (!frontend) throw new EmbedNotConfiguredError();

    const membership = await this._organizationRepository.activeNovaMember(
      organizationId,
      userId
    );
    if (!membership) return undefined;

    const token = randomBytes(32).toString('base64url');
    await ioRedis.set(
      `${EMBED_SSO_PREFIX}${token}`,
      `${userId}:${organizationId}`,
      'EX',
      EMBED_SSO_TTL_SECONDS
    );
    const url = new URL('/embed/sso', frontend);
    url.searchParams.set('token', token);
    url.searchParams.set('org', organizationId);
    url.searchParams.set('redirect', '/launches');
    return url.toString();
  }

  async consume(token: string, organizationId: string) {
    const stored = await takeToken(token);
    if (!stored) return undefined;
    const separator = stored.indexOf(':');
    if (separator <= 0) return undefined;
    const userId = stored.slice(0, separator);
    const storedOrganizationId = stored.slice(separator + 1);
    if (storedOrganizationId !== organizationId) return undefined;

    const membership = await this._organizationRepository.activeNovaMember(
      organizationId,
      userId
    );
    if (!membership?.user) return undefined;
    return { jwt: await this._authService.sessionFor(membership.user as User) };
  }
}

function agentEmail(novaUserId: string) {
  const local = novaUserId.replace(/[^a-zA-Z0-9]/g, '');
  return `agent.${local}@social.invalid`;
}

function isUnique(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code: string }).code === 'P2002'
  );
}

async function takeToken(token: string) {
  const key = `${EMBED_SSO_PREFIX}${token}`;
  const value = await ioRedis.getdel(key);
  return value || undefined;
}
