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
  parseMessages,
  RotationMessage,
} from '@gitroom/nestjs-libraries/database/prisma/rotations/rotation.posts';
import {
  isIanaTimezone,
  nextItem,
  nextSlot,
  slotsBetween,
} from '@gitroom/nestjs-libraries/database/prisma/rotations/rotation.schedule';
import { assignRotationSlots } from '@gitroom/nestjs-libraries/database/prisma/rotations/rotation.preview';

type StoredItem = {
  id: string;
  content: string;
  image: string | null;
  messages: string | null;
  sourcePostId: string | null;
  sourceGroup: string | null;
  position: number;
};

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
    return Promise.all(rows.map((row) => this.present(orgId, row)));
  }

  async upcoming(
    orgId: string,
    startDate: string,
    endDate: string,
    customer?: string
  ) {
    const rangeStart = new Date(startDate);
    const rangeEnd = new Date(endDate);
    if (
      Number.isNaN(rangeStart.getTime()) ||
      Number.isNaN(rangeEnd.getTime()) ||
      rangeEnd.getTime() < rangeStart.getTime()
    ) {
      throw new BadRequestException('Invalid date range');
    }
    const now = new Date();
    if (rangeEnd.getTime() <= now.getTime()) {
      return { posts: [] };
    }

    const rotations = (await this._rotations.list(orgId)).filter(
      (rotation) => rotation.active && rotation.items.length
    );
    if (!rotations.length) {
      return { posts: [] };
    }

    const integrations = await this._integrationService.getIntegrationsList(orgId);
    const posts = [];
    for (const rotation of rotations) {
      const wanted = new Set(this.integrationIds(rotation.integrations));
      const channels = integrations.filter(
        (integration) =>
          wanted.has(integration.id) &&
          !integration.disabled &&
          !integration.refreshNeeded &&
          !!settingsForProvider(integration.providerIdentifier) &&
          (!customer || integration.customerId === customer)
      );
      if (!channels.length) {
        continue;
      }

      const items = [];
      for (const item of rotation.items) {
        const live = item.sourcePostId
          ? await this.snapshotFromPost(orgId, item.sourcePostId)
          : null;
        items.push({
          id: item.id,
          position: item.position,
          content: live?.content ?? item.content,
        });
      }

      const slots = slotsBetween(
        rotation.days,
        rotation.times,
        rotation.timezoneName,
        now,
        rangeEnd
      );
      const assigned = assignRotationSlots(
        items,
        rotation.lastItemId,
        slots,
        rangeStart,
        rangeEnd
      );
      for (const row of assigned) {
        for (const channel of channels) {
          posts.push({
            id: `rotation:${rotation.id}:${row.slot.toISOString()}:${channel.id}`,
            content: row.item.content,
            publishDate: row.slot.toISOString(),
            releaseURL: null,
            releaseId: null,
            state: 'QUEUE',
            group: `rotation:${rotation.id}:${row.slot.toISOString()}`,
            tags: [],
            intervalInDays: null,
            creationMethod: 'ROTATION',
            rotationPreview: true,
            rotationName: rotation.name,
            integration: {
              id: channel.id,
              providerIdentifier: channel.providerIdentifier,
              name: channel.name,
              picture: channel.picture,
            },
          });
        }
      }
    }
    posts.sort(
      (left, right) =>
        new Date(left.publishDate).getTime() - new Date(right.publishDate).getTime()
    );
    return { posts };
  }

  listPosts(orgId: string, cursor = 0, query = '', exclude = '') {
    const groups = [
      ...new Set(
        exclude
          .split(',')
          .map((group) => group.trim())
          .filter(Boolean)
      ),
    ].slice(0, 200);
    return this._rotations.listSourcePosts(
      orgId,
      Math.max(0, cursor || 0),
      query.trim().slice(0, 100),
      groups
    );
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
    return this.present(orgId, await this.require(orgId, id));
  }

  async addItem(orgId: string, id: string, body: RotationItemDto) {
    const rotation = await this.require(orgId, id);
    const snapshot = await this.snapshotNew(orgId, body.sourcePostId);
    if (
      snapshot.sourceGroup &&
      rotation.items.some((item) => item.sourceGroup === snapshot.sourceGroup)
    ) {
      throw new BadRequestException('That post is already in the list');
    }
    const item = await this._rotations.addItem(id, snapshot);
    return this.item(item);
  }

  async updateItem(
    orgId: string,
    id: string,
    itemId: string,
    body: RotationItemDto
  ) {
    const rotation = await this.require(orgId, id);
    const current = rotation.items.find((item) => item.id === itemId);
    if (!current) {
      throw new NotFoundException('Post not found');
    }
    const snapshot = body.sourcePostId
      ? await this.snapshotNew(orgId, body.sourcePostId)
      : this.keep(current);
    const item = await this._rotations.updateItem(itemId, snapshot);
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
    const messages = await this.messagesFor(rotation.organizationId, item);
    if (channels.length && messages.length) {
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
            value: messages.map((message) => ({
              id: makeId(10),
              delay: message.delay,
              content: message.content,
              image: this.images(message.image),
            })),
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
    const current = id ? await this.require(orgId, id) : null;
    if (current) {
      const known = new Set(current.items.map((item) => item.id));
      if (body.items.some((item) => item.id && !known.has(item.id))) {
        throw new BadRequestException('Post not found');
      }
    }
    const items = await this.resolveItems(orgId, body.items, current?.items || []);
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
    const foreign = await this._rotations.replaceItems(rotation.id, items);
    if (foreign) {
      throw new BadRequestException('Post not found');
    }
    return this.present(orgId, await this.require(orgId, rotation.id));
  }

  private async resolveItems(
    orgId: string,
    items: RotationItemDto[],
    existing: StoredItem[]
  ) {
    const resolved: RotationItemInput[] = [];
    const groups = new Set<string>();
    for (const item of items) {
      const current = item.id
        ? existing.find((row) => row.id === item.id)
        : undefined;
      const snapshot = item.sourcePostId
        ? await this.snapshotNew(orgId, item.sourcePostId)
        : current
        ? await this.refresh(orgId, current)
        : null;
      if (!snapshot) {
        throw new BadRequestException('Choose posts from your previous posts');
      }
      if (snapshot.sourceGroup) {
        if (groups.has(snapshot.sourceGroup)) {
          throw new BadRequestException('That post is already in the list');
        }
        groups.add(snapshot.sourceGroup);
      }
      resolved.push({ ...snapshot, id: item.id });
    }
    return resolved;
  }

  private async snapshotNew(orgId: string, sourcePostId?: string) {
    if (!sourcePostId) {
      throw new BadRequestException('Choose posts from your previous posts');
    }
    const snapshot = await this.snapshotFromPost(orgId, sourcePostId);
    if (!snapshot) {
      throw new BadRequestException('Post not found');
    }
    return snapshot;
  }

  private async refresh(orgId: string, current: StoredItem) {
    if (!current.sourcePostId) {
      return this.keep(current);
    }
    return (await this.snapshotFromPost(orgId, current.sourcePostId)) || this.keep(current);
  }

  private keep(current: StoredItem): RotationItemInput {
    return {
      content: current.content,
      image: current.image,
      messages: current.messages,
      sourcePostId: current.sourcePostId,
      sourceGroup: current.sourceGroup,
    };
  }

  private async snapshotFromPost(orgId: string, sourcePostId: string) {
    const post = await this._rotations.sourcePost(orgId, sourcePostId);
    const messages = await this._rotations.thread(orgId, sourcePostId);
    if (!post || !messages?.length) {
      return null;
    }
    return {
      content: post.content,
      image: post.image,
      messages: JSON.stringify(messages),
      sourcePostId: post.id,
      sourceGroup: post.group,
    };
  }

  private async messagesFor(orgId: string, item: StoredItem) {
    if (item.sourcePostId) {
      const live = await this._rotations.thread(orgId, item.sourcePostId);
      if (live?.length) {
        return live;
      }
    }
    const stored = parseMessages(item.messages);
    if (stored.length) {
      return stored;
    }
    return [{ content: item.content, image: item.image, delay: 0 }];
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

  private item(item: StoredItem) {
    const messages = parseMessages(item.messages);
    return {
      id: item.id,
      content: item.content,
      image: item.image,
      position: item.position,
      sourcePostId: item.sourcePostId,
      sourceGroup: item.sourceGroup,
      thread: messages.length > 1,
    };
  }

  private async present(
    orgId: string,
    rotation: {
      id: string;
      name: string;
      active: boolean;
      days: number[];
      times: string[];
      timezoneName: string;
      lastItemId: string | null;
      integrations: string;
      items: StoredItem[];
    }
  ) {
    const items = [];
    for (const item of rotation.items) {
      const live = item.sourcePostId
        ? await this.snapshotFromPost(orgId, item.sourcePostId)
        : null;
      items.push(
        this.item({
          ...item,
          content: live?.content ?? item.content,
          image: live?.image ?? item.image,
          messages: live?.messages ?? item.messages,
        })
      );
    }
    return {
      id: rotation.id,
      name: rotation.name,
      active: rotation.active,
      days: rotation.days,
      times: rotation.times,
      timezoneName: rotation.timezoneName,
      lastItemId: rotation.lastItemId,
      integrations: JSON.parse(rotation.integrations || '[]'),
      items,
    };
  }
}
