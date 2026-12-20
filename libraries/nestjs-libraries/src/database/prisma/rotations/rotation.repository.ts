import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';
import {
  cardsFromRows,
  RotationMessage,
  SourcePostRow,
} from '@gitroom/nestjs-libraries/database/prisma/rotations/rotation.posts';

export type RotationItemInput = {
  id?: string;
  content: string;
  image?: string | null;
  messages?: string | null;
  sourcePostId?: string | null;
  sourceGroup?: string | null;
};

const liveItems = {
  where: { deletedAt: null as Date | null },
  orderBy: { position: 'asc' as const },
};

const pageSize = 20;

@Injectable()
export class RotationRepository {
  constructor(private _prisma: PrismaService) {}

  list(organizationId: string) {
    return this._prisma.rotation.findMany({
      where: { organizationId, deletedAt: null },
      include: { items: liveItems },
      orderBy: { createdAt: 'desc' },
    });
  }

  getForOrg(organizationId: string, id: string) {
    return this._prisma.rotation.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: { items: liveItems },
    });
  }

  getById(id: string) {
    return this._prisma.rotation.findFirst({
      where: { id, deletedAt: null },
      include: { items: { orderBy: { position: 'asc' } } },
    });
  }

  create(
    organizationId: string,
    data: {
      name: string;
      active: boolean;
      integrations: string;
      days: number[];
      times: string[];
      timezoneName: string;
    }
  ) {
    return this._prisma.rotation.create({
      data: { organizationId, ...data },
      include: { items: liveItems },
    });
  }

  update(
    organizationId: string,
    id: string,
    data: {
      name: string;
      active: boolean;
      integrations: string;
      days: number[];
      times: string[];
      timezoneName: string;
    }
  ) {
    return this._prisma.rotation.update({
      where: { id, organizationId },
      data,
      include: { items: liveItems },
    });
  }

  softDelete(organizationId: string, id: string) {
    return this._prisma.rotation.update({
      where: { id, organizationId },
      data: { deletedAt: new Date(), active: false },
    });
  }

  setActive(organizationId: string, id: string, active: boolean) {
    return this._prisma.rotation.update({
      where: { id, organizationId },
      data: { active },
      include: { items: liveItems },
    });
  }

  setLastItem(id: string, lastItemId: string) {
    return this._prisma.rotation.update({
      where: { id },
      data: { lastItemId },
    });
  }

  findRun(rotationId: string, slot: Date) {
    return this._prisma.rotationRun.findUnique({
      where: { rotationId_slot: { rotationId, slot } },
    });
  }

  async createRun(rotationId: string, slot: Date, itemId: string) {
    try {
      await this._prisma.rotationRun.create({
        data: { rotationId, slot, itemId },
      });
      return true;
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        return false;
      }
      throw err;
    }
  }

  async replaceItems(rotationId: string, items: RotationItemInput[]) {
    const existing = await this._prisma.rotationItem.findMany({
      where: { rotationId, deletedAt: null },
    });
    const foreign = items.find(
      (item) => item.id && !existing.some((current) => current.id === item.id)
    );
    if (foreign?.id) {
      return foreign.id;
    }
    const kept = new Set<string>();
    for (let position = 0; position < items.length; position++) {
      const item = items[position];
      const row = item.id
        ? existing.find((current) => current.id === item.id)
        : undefined;
      const data = {
        content: item.content,
        image: item.image ?? null,
        messages: item.messages ?? null,
        sourcePostId: item.sourcePostId ?? null,
        sourceGroup: item.sourceGroup ?? null,
        position,
      };
      if (row) {
        kept.add(row.id);
        await this._prisma.rotationItem.update({
          where: { id: row.id },
          data,
        });
        continue;
      }
      const created = await this._prisma.rotationItem.create({
        data: { rotationId, ...data },
      });
      kept.add(created.id);
    }
    const remove = existing
      .filter((row) => !kept.has(row.id))
      .map((row) => row.id);
    if (remove.length) {
      await this._prisma.rotationItem.updateMany({
        where: { id: { in: remove } },
        data: { deletedAt: new Date() },
      });
    }
    return null;
  }

  async addItem(rotationId: string, item: RotationItemInput) {
    const last = await this._prisma.rotationItem.findFirst({
      where: { rotationId, deletedAt: null },
      orderBy: { position: 'desc' },
    });
    return this._prisma.rotationItem.create({
      data: {
        rotationId,
        content: item.content,
        image: item.image ?? null,
        messages: item.messages ?? null,
        sourcePostId: item.sourcePostId ?? null,
        sourceGroup: item.sourceGroup ?? null,
        position: (last?.position ?? -1) + 1,
      },
    });
  }

  updateItem(id: string, item: RotationItemInput) {
    return this._prisma.rotationItem.update({
      where: { id },
      data: {
        content: item.content,
        image: item.image ?? null,
        messages: item.messages ?? null,
        sourcePostId: item.sourcePostId ?? null,
        sourceGroup: item.sourceGroup ?? null,
      },
    });
  }

  softDeleteItem(id: string) {
    return this._prisma.rotationItem.update({
      where: { id },
      data: { deletedAt: new Date() },
    });
  }

  liveItems(rotationId: string) {
    return this._prisma.rotationItem.findMany({
      where: { rotationId, deletedAt: null },
      orderBy: { position: 'asc' },
    });
  }

  async reorder(rotationId: string, ids: string[]) {
    for (let position = 0; position < ids.length; position++) {
      await this._prisma.rotationItem.update({
        where: { id: ids[position] },
        data: { position },
      });
    }
    return this.liveItems(rotationId);
  }

  sourcePost(organizationId: string, id: string) {
    return this._prisma.post.findFirst({
      where: {
        id,
        organizationId,
        deletedAt: null,
        parentPostId: null,
      },
    });
  }

  async thread(organizationId: string, postId: string): Promise<RotationMessage[] | null> {
    const root = await this.sourcePost(organizationId, postId);
    if (!root) {
      return null;
    }
    const messages: RotationMessage[] = [];
    let current: { id: string; content: string; image: string | null; delay: number } | null =
      root;
    const seen = new Set<string>();
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      messages.push({
        content: current.content,
        image: current.image,
        delay: current.delay || 0,
      });
      current = await this._prisma.post.findFirst({
        where: {
          organizationId,
          parentPostId: current.id,
          deletedAt: null,
        },
        orderBy: { createdAt: 'asc' },
      });
    }
    return messages;
  }

  async listSourcePosts(
    organizationId: string,
    cursor: number,
    query: string,
    exclude: string[]
  ) {
    const like = query.replace(/[\\%_]/g, '\\$&');
    const where = {
      organizationId,
      deletedAt: null as Date | null,
      parentPostId: null as string | null,
      ...(exclude.length ? { group: { notIn: exclude } } : {}),
      ...(like
        ? { content: { contains: like, mode: 'insensitive' as const } }
        : {}),
      integration: {
        deletedAt: null as Date | null,
        organizationId,
      },
    };
    const grouped = await this._prisma.post.groupBy({
      by: ['group'],
      where,
      _max: { createdAt: true },
      orderBy: { _max: { createdAt: 'desc' } },
      skip: cursor,
      take: pageSize + 1,
    });
    const hasMore = grouped.length > pageSize;
    const groupOrder = grouped.slice(0, pageSize).map((row) => row.group);
    if (!groupOrder.length) {
      return { posts: [], cursor, hasMore: false };
    }
    const rows = (await this._prisma.post.findMany({
      where: {
        organizationId,
        deletedAt: null,
        parentPostId: null,
        group: { in: groupOrder },
        integration: { deletedAt: null, organizationId },
      },
      select: {
        id: true,
        group: true,
        content: true,
        image: true,
        publishDate: true,
        createdAt: true,
        state: true,
        integration: {
          select: {
            id: true,
            name: true,
            providerIdentifier: true,
            picture: true,
          },
        },
      },
    })) as SourcePostRow[];
    const children = await this._prisma.post.findMany({
      where: {
        organizationId,
        deletedAt: null,
        parentPostId: { in: rows.map((row) => row.id) },
      },
      select: { parentPostId: true },
    });
    const threaded = new Set(
      children.map((row) => row.parentPostId).filter((id): id is string => !!id)
    );
    return {
      posts: cardsFromRows(rows, groupOrder, threaded),
      cursor: cursor + groupOrder.length,
      hasMore,
    };
  }
}
