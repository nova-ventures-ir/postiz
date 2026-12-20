export type RotationMessage = {
  content: string;
  image: string | null;
  delay: number;
};

export type SourcePostRow = {
  id: string;
  group: string;
  content: string;
  image: string | null;
  publishDate: Date;
  createdAt: Date;
  state: string;
  integration: {
    id: string;
    name: string;
    providerIdentifier: string;
    picture: string | null;
  };
};

export type SourcePostCard = {
  id: string;
  group: string;
  content: string;
  image: string | null;
  publishDate: Date;
  state: string;
  thread: boolean;
  channels: {
    id: string;
    name: string;
    providerIdentifier: string;
    picture: string | null;
  }[];
};

// One card per post group. The representative is the earliest row in that group.
export function cardsFromRows(
  rows: SourcePostRow[],
  groupOrder: string[],
  threaded: Set<string>
): SourcePostCard[] {
  const byGroup = new Map<string, SourcePostRow[]>();
  for (const row of rows) {
    const list = byGroup.get(row.group) || [];
    list.push(row);
    byGroup.set(row.group, list);
  }

  return groupOrder.flatMap((group) => {
    const list = (byGroup.get(group) || []).sort(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime()
    );
    const first = list[0];
    if (!first) {
      return [];
    }
    const channels = [];
    const seen = new Set<string>();
    for (const row of list) {
      if (seen.has(row.integration.id)) {
        continue;
      }
      seen.add(row.integration.id);
      channels.push(row.integration);
    }
    return [
      {
        id: first.id,
        group: first.group,
        content: first.content,
        image: first.image,
        publishDate: first.publishDate,
        state: first.state,
        thread: list.some((row) => threaded.has(row.id)),
        channels,
      },
    ];
  });
}

export function parseMessages(raw: string | null | undefined): RotationMessage[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((row) => row && typeof row.content === 'string')
      .map((row) => ({
        content: row.content,
        image: typeof row.image === 'string' ? row.image : null,
        delay: Number.isFinite(row.delay) ? Number(row.delay) : 0,
      }));
  } catch {
    return [];
  }
}
