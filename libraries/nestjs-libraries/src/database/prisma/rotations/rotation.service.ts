import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { TemporalService } from 'nestjs-temporal-core';
import { TypedSearchAttributes } from '@temporalio/common';
import { organizationId } from '@gitroom/nestjs-libraries/temporal/temporal.search.attribute';
import { PostsService } from '@gitroom/nestjs-libraries/database/prisma/posts/posts.service';
import { IntegrationService } from '@gitroom/nestjs-libraries/database/prisma/integrations/integration.service';
import { makeId } from '@gitroom/nestjs-libraries/services/make.is';
import {
  RotationDto,
  RotationItemDto,
} from '@gitroom/nestjs-libraries/dtos/rotations/rotation.dto';
import {
  RotationItemInput,
  RotationRepository,
} from '@gitroom/nestjs-libraries/database/prisma/rotations/rotation.repository';
import { settingsForProvider } from '@gitroom/nestjs-libraries/database/prisma/rotations/rotation.providers';
import {
  isIanaTimezone,
  nextItem,
  nextSlot,
} from '@gitroom/nestjs-libraries/database/prisma/rotations/rotation.schedule';

@Injectable()
export class RotationService {
  constructor(
    private _rotations: RotationRepository,
    private _postsService: PostsService,
    private _integrationService: IntegrationService,
    private _temporalService: TemporalService
  ) {}

  async list(orgId: string) {
    const rows = await this._rotations.list(orgId);
    return rows.map((row) => this.present(row));
  }

  async create(orgId: string, body: RotationDto, fallbackTimezone?: string | null) {
    const saved = await this.save(orgId, body, fallbackTimezone);
    if (saved.active) {
      await this.syncWorkflow(true, orgId, saved.id, false);
    }
    return saved;
  }

  async update(
    orgId: string,
    id: string,
    body: RotationDto,
    fallbackTimezone?: string | null
  ) {
    const current = await this.require(orgId, id);
    const saved = await this.save(orgId, body, fallbackTimezone, id);
    const currentChannels = this.integrationIds(current.integrations).sort().join(',');
    const savedChannels = saved.integrations
      .map((integration: { id: string }) => integration.id)
      .sort()
      .join(',');
    const restart =
      saved.active &&
      ([...current.times].sort().join(',') !== saved.times.join(',') ||
        current.timezoneName !== saved.timezoneName ||
        [...current.days].sort().join(',') !== saved.days.join(',') ||
        currentChannels !== savedChannels);
    if (saved.active && (restart || !current.active)) {
      await this.syncWorkflow(true, orgId, id, true);
    } else if (!saved.active && current.active) {
      await this.syncWorkflow(false, orgId, id, false);
    }
    return saved;
  }

  async remove(orgId: string, id: string) {
    await this.require(orgId, id);
    await this._rotations.softDelete(orgId, id);
    await this.syncWorkflow(false, orgId, id, false);
    return { id };
  }

  async changeActive(orgId: string, id: string, active: boolean) {
    await this.require(orgId, id);
    await this._rotations.setActive(orgId, id, active);
    await this.syncWorkflow(active, orgId, id, active);
    return this.present(await this.require(orgId, id));
  }

  async addItem(orgId: string, id: string, body: RotationItemDto) {
    await this.require(orgId, id);
    const item = await this._rotations.addItem(id, body.content, body.image);
    return this.item(item);
  }

  async updateItem(
    orgId: string,
    id: string,
    itemId: string,
    body: RotationItemDto
  ) {
    const rotation = await this.require(orgId, id);
    if (!rotation.items.some((item) => item.id === itemId)) {
      throw new NotFoundException('Post not found');
    }
    const item = await this._rotations.updateItem(itemId, body.content, body.image);
    return this.item(item);
  }

  async deleteItem(orgId: string, id: string, itemId: string) {
    const rotation = await this.require(orgId, id);
    if (!rotation.items.some((item) => item.id === itemId)) {
      throw new NotFoundException('Post not found');
    }
    await this._rotations.softDeleteItem(itemId);
    return { id: itemId };
  }

  async reorder(orgId: string, id: string, ids: string[]) {
    const rotation = await this.require(orgId, id);
    const live = rotation.items.map((item) => item.id);
    const same =
      ids.length === live.length && live.every((itemId) => ids.includes(itemId));
    if (!same) {
      throw new BadRequestException('Reorder must list every post in the pool');
    }
    const items = await this._rotations.reorder(id, ids);
    return items.map((item) => this.item(item));
  }

  async runNow(orgId: string, id: string) {
    const rotation = await this.require(orgId, id);
    if (!rotation.items.length) {
      throw new BadRequestException('Add a post to the pool first');
    }
    return this.runSlot(id, new Date());
  }

  async nextRotationSlot(id: string) {
    const rotation = await this._rotations.getById(id);
    if (!rotation?.active) {
      return { active: false, slot: null as string | null };
    }
    const slot = nextSlot(
      rotation.days,
      rotation.times,
      rotation.timezoneName,
      new Date()
    );
    return { active: true, slot: slot ? slot.toISOString() : null };
  }

  async runSlot(id: string, slot: Date) {
    const rotation = await this._rotations.getById(id);
    if (!rotation?.active) {
      return { skipped: true };
    }
    const item = nextItem(rotation.items, rotation.lastItemId);
    if (!item) {
      return { skipped: true };
    }

    const existing = await this._rotations.findRun(id, slot);
    if (existing) {
      await this.remember(id, rotation.lastItemId, existing.itemId);
      return { duplicate: true, itemId: existing.itemId };
    }

    const claimed = await this._rotations.createRun(id, slot, item.id);
    if (!claimed) {
      const raced = await this._rotations.findRun(id, slot);
      await this.remember(id, rotation.lastItemId, raced?.itemId || item.id);
      return { duplicate: true, itemId: raced?.itemId || item.id };
    }

    const channels = await this.usableChannels(
      rotation.organizationId,
      this.integrationIds(rotation.integrations)
    );
    if (channels.length) {
      await this._postsService.createPost(
        rotation.organizationId,
        {
          date: slot.toISOString(),
          type: 'schedule',
          shortLink: false,
          tags: [],
          order: makeId(10),
          posts: channels.map((integration) => ({
            group: makeId(10),
            integration: { id: integration.id },
            settings: settingsForProvider(integration.providerIdentifier) as any,
            value: [
              {
                id: makeId(10),
                delay: 0,
                content: item.content,
                image: this.images(item.image),
              },
            ],
          })),
        },
        'ROTATION'
      );
    }
    await this._rotations.setLastItem(id, item.id);
    return { itemId: item.id, channels: channels.map((channel) => channel.id) };
  }

  private async save(
    orgId: string,
    body: RotationDto,
    fallbackTimezone?: string | null,
    id?: string
  ) {
    await this.assertChannels(
      orgId,
      body.integrations.map((integration) => integration.id)
    );
    if (id) {
      const current = await this.require(orgId, id);
      const known = new Set(current.items.map((item) => item.id));
      if (body.items.some((item) => item.id && !known.has(item.id))) {
        throw new BadRequestException('Post not found');
      }
    }
    const data = {
      name: body.name,
      active: body.active,
      integrations: JSON.stringify(body.integrations),
      days: [...new Set(body.days)].sort((a, b) => a - b),
      times: this.normalizeTimes(body.times),
      timezoneName: this.zone(body.timezoneName, fallbackTimezone),
    };
    const rotation = id
      ? await this._rotations.update(orgId, id, data)
      : await this._rotations.create(orgId, data);
    const foreign = await this._rotations.replaceItems(
      rotation.id,
      body.items.map(
        (item): RotationItemInput => ({
          id: item.id,
          content: item.content,
          image: item.image,
        })
      )
    );
    if (foreign) {
      throw new BadRequestException('Post not found');
    }
    return this.present(await this.require(orgId, rotation.id));
  }

  private async assertChannels(orgId: string, ids: string[]) {
    const list = await this._integrationService.getIntegrationsList(orgId);
    const missing: string[] = [];
    const unsupported: string[] = [];
    for (const id of [...new Set(ids)]) {
      const integration = list.find((row) => row.id === id);
      if (!integration) {
        missing.push(id);
        continue;
      }
      if (!settingsForProvider(integration.providerIdentifier)) {
        unsupported.push(integration.name);
      }
    }
    if (missing.length) {
      throw new BadRequestException('One or more channels were not found');
    }
    if (unsupported.length) {
      throw new BadRequestException(
        `These channels cannot be used in a rotation yet: ${unsupported.join(', ')}`
      );
    }
  }

  private async usableChannels(orgId: string, ids: string[]) {
    const wanted = new Set(ids);
    const list = await this._integrationService.getIntegrationsList(orgId);
    return list.filter(
      (integration) =>
        wanted.has(integration.id) &&
        !integration.disabled &&
        !integration.refreshNeeded &&
        !!settingsForProvider(integration.providerIdentifier)
    );
  }

  private async remember(id: string, lastItemId: string | null, itemId: string) {
    if (lastItemId !== itemId) {
      await this._rotations.setLastItem(id, itemId);
    }
  }

  private async require(orgId: string, id: string) {
    const rotation = await this._rotations.getForOrg(orgId, id);
    if (!rotation) {
      throw new NotFoundException('Rotation not found');
    }
    return rotation;
  }

  private async syncWorkflow(
    active: boolean,
    orgId: string,
    id: string,
    restart: boolean
  ) {
    if (!active || restart) {
      try {
        await this._temporalService.terminateWorkflow(`rotation-${id}`);
      } catch (err) {}
    }
    if (!active) {
      return;
    }
    try {
      await this._temporalService.client.getRawClient()?.workflow.start(
        'rotationWorkflow',
        {
          workflowId: `rotation-${id}`,
          taskQueue: 'main',
          args: [{ id }],
          workflowIdConflictPolicy: 'USE_EXISTING',
          typedSearchAttributes: new TypedSearchAttributes([
            { key: organizationId, value: orgId },
          ]),
        }
      );
    } catch (err) {}
  }

  private normalizeTimes(times: string[]) {
    const unique = [
      ...new Set(
        times
          .map((time) => time.slice(0, 5))
          .filter((time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time))
      ),
    ].sort();
    if (!unique.length) {
      throw new BadRequestException('Add at least one time');
    }
    return unique;
  }

  private zone(requested?: string | null, fallback?: string | null) {
    if (requested && isIanaTimezone(requested)) {
      return requested;
    }
    if (fallback && isIanaTimezone(fallback)) {
      return fallback;
    }
    return 'UTC';
  }

  private integrationIds(integrations: string) {
    const parsed = JSON.parse(integrations || '[]');
    return Array.isArray(parsed)
      ? parsed.map((integration) => integration?.id).filter(Boolean)
      : [];
  }

  private images(image: string | null) {
    if (!image) {
      return [];
    }
    try {
      const parsed = JSON.parse(image);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  private item(item: {
    id: string;
    content: string;
    image: string | null;
    position: number;
  }) {
    return {
      id: item.id,
      content: item.content,
      image: item.image,
      position: item.position,
    };
  }

  private present(rotation: {
    id: string;
    name: string;
    active: boolean;
    days: number[];
    times: string[];
    timezoneName: string;
    lastItemId: string | null;
    integrations: string;
    items: {
      id: string;
      content: string;
      image: string | null;
      position: number;
    }[];
  }) {
    return {
      id: rotation.id,
      name: rotation.name,
      active: rotation.active,
      days: rotation.days,
      times: rotation.times,
      timezoneName: rotation.timezoneName,
      lastItemId: rotation.lastItemId,
      integrations: JSON.parse(rotation.integrations || '[]'),
      items: rotation.items.map((item) => this.item(item)),
    };
  }
}
