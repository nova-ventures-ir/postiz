import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Organization, User } from '@prisma/client';
import { GetOrgFromRequest } from '@gitroom/nestjs-libraries/user/org.from.request';
import { GetUserFromRequest } from '@gitroom/nestjs-libraries/user/user.from.request';
import { RotationService } from '@gitroom/nestjs-libraries/database/prisma/rotations/rotation.service';
import {
  RotationDto,
  RotationItemDto,
  RotationOrderDto,
  RotationPostsQueryDto,
  RotationUpcomingQueryDto,
} from '@gitroom/nestjs-libraries/dtos/rotations/rotation.dto';

@ApiTags('Rotations')
@Controller('/rotations')
export class RotationsController {
  constructor(private _rotations: RotationService) {}

  @Get('/')
  getRotations(@GetOrgFromRequest() org: Organization) {
    return this._rotations.list(org.id);
  }

  @Get('/upcoming')
  upcoming(
    @GetOrgFromRequest() org: Organization,
    @Query() query: RotationUpcomingQueryDto
  ) {
    return this._rotations.upcoming(
      org.id,
      query.startDate,
      query.endDate,
      query.customer
    );
  }

  @Get('/posts')
  listPosts(
    @GetOrgFromRequest() org: Organization,
    @Query() query: RotationPostsQueryDto
  ) {
    return this._rotations.listPosts(
      org.id,
      query.cursor,
      query.q,
      query.exclude
    );
  }

  @Post('/')
  createRotation(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Body() body: RotationDto
  ) {
    return this._rotations.create(org.id, body, user?.timezoneName);
  }

  @Put('/:id')
  updateRotation(
    @GetOrgFromRequest() org: Organization,
    @GetUserFromRequest() user: User,
    @Param('id') id: string,
    @Body() body: RotationDto
  ) {
    return this._rotations.update(org.id, id, body, user?.timezoneName);
  }

  @Delete('/:id')
  deleteRotation(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string
  ) {
    return this._rotations.remove(org.id, id);
  }

  @Post('/:id/active')
  changeActive(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body('active') active: boolean
  ) {
    return this._rotations.changeActive(org.id, id, !!active);
  }

  @Post('/:id/run')
  runNow(@GetOrgFromRequest() org: Organization, @Param('id') id: string) {
    return this._rotations.runNow(org.id, id);
  }

  @Post('/:id/items')
  addItem(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: RotationItemDto
  ) {
    return this._rotations.addItem(org.id, id, body);
  }

  @Put('/:id/items/order')
  reorder(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Body() body: RotationOrderDto
  ) {
    return this._rotations.reorder(org.id, id, body.ids);
  }

  @Put('/:id/items/:itemId')
  updateItem(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() body: RotationItemDto
  ) {
    return this._rotations.updateItem(org.id, id, itemId, body);
  }

  @Delete('/:id/items/:itemId')
  deleteItem(
    @GetOrgFromRequest() org: Organization,
    @Param('id') id: string,
    @Param('itemId') itemId: string
  ) {
    return this._rotations.deleteItem(org.id, id, itemId);
  }
}
