import {
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  Get,
  HttpException,
  Injectable,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { Role } from '@prisma/client';
import {
  CreateEmbedOrganizationDto,
  CreateEmbedUserDto,
  SetEmbedSuperAdminDto,
  RemoveEmbedMemberDto,
  UpsertEmbedMemberDto,
} from '@gitroom/nestjs-libraries/dtos/embed/embed.platform.dto';
import {
  EmbedNotConfiguredError,
  EmbedPlatformService,
} from '@gitroom/backend/services/embed/embed.platform.service';

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

@Injectable()
export class PlatformTokenGuard implements CanActivate {
  constructor(private _embedPlatformService: EmbedPlatformService) {}

  canActivate(context: ExecutionContext) {
    if (!this._embedPlatformService.configured()) {
      throw new HttpException('Postiz platform API is not configured', 503);
    }
    const request = context.switchToHttp().getRequest<Request>();
    const token = request.header('api_access_token');
    if (!this._embedPlatformService.tokenMatches(token)) {
      throw new HttpException('Unauthorized', 401);
    }
    return true;
  }
}

@ApiTags('Platform')
@Controller('/platform')
@UseGuards(PlatformTokenGuard)
export class PlatformController {
  constructor(private _embedPlatformService: EmbedPlatformService) {}

  @Post('/organizations')
  createOrganization(@Body() body: CreateEmbedOrganizationDto) {
    return this._embedPlatformService.ensureOrganization(body);
  }

  @Post('/users')
  createUser(@Body() body: CreateEmbedUserDto) {
    return this._embedPlatformService.ensureUser(body);
  }

  @Post('/users/:novaUserId/super-admin')
  async setSuperAdmin(
    @Param('novaUserId') novaUserId: string,
    @Body() body: SetEmbedSuperAdminDto
  ) {
    const superAdmin = await this._embedPlatformService.setSuperAdmin(novaUserId, body.superAdmin);
    return { superAdmin };
  }

  @Post('/organizations/:id/members')
  async addMember(
    @Param('id') id: string,
    @Body() body: UpsertEmbedMemberDto
  ) {
    await this._embedPlatformService.upsertMember(
      id,
      body.userId,
      body.role as Role
    );
    return { added: true };
  }

  @Delete('/organizations/:id/members')
  async removeMember(
    @Param('id') id: string,
    @Body() body: RemoveEmbedMemberDto
  ) {
    await this._embedPlatformService.removeMember(id, body.userId);
    return { removed: true };
  }

  @Get('/users/:id/login')
  async login(
    @Param('id') id: string,
    @Query('organizationId') organizationId: string
  ) {
    if (!UUID.test(id) || !UUID.test(organizationId || '')) {
      throw new HttpException('Not a member', 404);
    }
    try {
      const url = await this._embedPlatformService.loginUrl(id, organizationId);
      if (!url) throw new HttpException('Not a member', 404);
      return { url };
    } catch (error) {
      if (error instanceof EmbedNotConfiguredError) {
        throw new HttpException(error.message, 503);
      }
      throw error;
    }
  }
}
