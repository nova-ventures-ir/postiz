import { Prisma } from '@prisma/client';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';

export type RotationItemInput = {
  id?: string;
  content: string;
  image?: string | null;
};

const liveItems = {
  where: { deletedAt: null as Date | null },
  orderBy: { position: 'asc' as const },
};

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
      if (row) {
        kept.add(row.id);
        await this._prisma.rotationItem.update({
          where: { id: row.id },
          data: {
            content: item.content,
            position,
            ...(item.image !== undefined ? { image: item.image } : {}),
          },
        });
        continue;
      }
      const created = await this._prisma.rotationItem.create({
        data: {
          rotationId,
          position,
          content: item.content,
          image: item.image ?? null,
        },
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

  async addItem(rotationId: string, content: string, image?: string | null) {
    const last = await this._prisma.rotationItem.findFirst({
      where: { rotationId, deletedAt: null },
      orderBy: { position: 'desc' },
    });
    return this._prisma.rotationItem.create({
      data: {
        rotationId,
        content,
        image: image ?? null,
        position: (last?.position ?? -1) + 1,
      },
    });
  }

  updateItem(id: string, content: string, image?: string | null) {
    return this._prisma.rotationItem.update({
      where: { id },
      data: { content, ...(image !== undefined ? { image } : {}) },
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
}
