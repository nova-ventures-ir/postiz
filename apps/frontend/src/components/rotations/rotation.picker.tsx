'use client';

import React, { FC, useCallback, useMemo, useState } from 'react';
import useSWR from 'swr';
import clsx from 'clsx';
import { useDebounce } from 'use-debounce';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { Button } from '@gitroom/react/form/button';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import SafeImage from '@gitroom/react/helpers/safe.image';
import { fromUtc } from '@gitroom/frontend/components/layout/set.timezone';

export type PickedPost = {
  id: string;
  group: string;
  content: string;
  image: string | null;
  publishDate: string;
  state: string;
  thread: boolean;
  channels: {
    id: string;
    name: string;
    providerIdentifier: string;
    picture: string | null;
  }[];
};

export const plainPostText = (content: string) =>
  content
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

const excludeEmpty = (params: string) => {
  const exclude = new URLSearchParams(params).get('exclude');
  return !exclude;
};

export const postThumb = (image: string | null) => {
  if (!image) {
    return '';
  }
  try {
    const parsed = JSON.parse(image);
    const first = Array.isArray(parsed) ? parsed[0] : null;
    return first?.thumbnail || first?.path || '';
  } catch {
    return '';
  }
};

const useRotationPosts = (params: string) => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    const response = await fetch(`/rotations/posts?${params}`);
    if (!response.ok) {
      throw new Error('posts');
    }
    return response.json();
  }, [params]);
  return useSWR(`/rotation-posts-${params}`, load, {
    revalidateOnFocus: false,
  });
};

const PostChoice: FC<{
  post: PickedPost;
  checked: boolean;
  onToggle: () => void;
}> = ({ post, checked, onToggle }) => {
  const t = useT();
  const text = plainPostText(post.content);
  const thumb = postThumb(post.image);
  return (
    <button
      type="button"
      onClick={onToggle}
      className={clsx(
        'w-full text-start flex gap-[12px] items-start p-[12px] rounded-[8px] border',
        checked
          ? 'border-forth bg-boxHover'
          : 'border-newTableBorder bg-newBgColorInner'
      )}
    >
      <input
        type="checkbox"
        checked={checked}
        readOnly
        className="mt-[4px]"
        tabIndex={-1}
      />
      {!!thumb && (
        <SafeImage
          src={thumb}
          alt=""
          width={48}
          height={48}
          className="w-[48px] h-[48px] rounded-[6px] object-cover shrink-0"
        />
      )}
      <div className="min-w-0 flex-1 flex flex-col gap-[6px]">
        <div className="text-[14px] text-textColor line-clamp-3">
          {text || t('rotation_image_only', 'Image post')}
        </div>
        <div className="flex flex-wrap gap-[8px] items-center text-[12px] text-textColor/60">
          <span>{fromUtc(post.publishDate).format('YYYY-MM-DD HH:mm')}</span>
          {post.thread && <span>{t('rotation_thread', 'Thread')}</span>}
          {post.channels.map((channel) => (
            <span key={channel.id}>{channel.name}</span>
          ))}
        </div>
      </div>
    </button>
  );
};

const RotationPostsPage: FC<{
  params: string;
  cursor: number;
  isLast: boolean;
  searching: boolean;
  selected: Set<string>;
  onToggle: (post: PickedPost) => void;
  onLoaded: (posts: PickedPost[]) => void;
  loadMore: (cursor: number) => void;
}> = ({
  params,
  cursor,
  isLast,
  searching,
  selected,
  onToggle,
  onLoaded,
  loadMore,
}) => {
  const t = useT();
  const { data, isLoading, error } = useRotationPosts(`${params}&cursor=${cursor}`);
  const posts: PickedPost[] = data?.posts || [];

  React.useEffect(() => {
    if (data?.posts?.length) {
      onLoaded(data.posts);
    }
  }, [data, onLoaded]);

  if (isLoading) {
    return (
      <div className="text-textColor/60 text-center py-[20px]">
        {t('loading', 'Loading...')}
      </div>
    );
  }
  if (error) {
    return (
      <div className="text-red-400 text-center py-[20px]">
        {t('rotation_posts_load_failed', 'Could not load posts')}
      </div>
    );
  }
  if (!posts.length && !data?.hasMore) {
    return (
      <div className="text-textColor/60 text-center py-[20px]">
        {cursor
          ? t('no_more_posts_found', 'No more posts found')
          : searching
          ? t('no_posts_found', 'No posts found')
          : excludeEmpty(params)
          ? t('rotation_no_posts', 'You have no posts yet. Create a post first, then add it here.')
          : t('rotation_no_posts_left', 'Every post is already in this list.')}
      </div>
    );
  }

  return (
    <>
      {posts.map((post) => (
        <PostChoice
          key={post.group}
          post={post}
          checked={selected.has(post.group)}
          onToggle={() => onToggle(post)}
        />
      ))}
      {isLast && data?.hasMore && (
        <button
          type="button"
          onClick={() => loadMore(data.cursor)}
          className="self-center px-[16px] py-[8px] rounded-[8px] border border-newTableBorder text-[14px] text-textColor"
        >
          {t('load_more', 'Load more')}
        </button>
      )}
    </>
  );
};

export const RotationPostPicker: FC<{
  excludeGroups: string[];
  onAdd: (posts: PickedPost[]) => void;
}> = ({ excludeGroups, onAdd }) => {
  const t = useT();
  const modal = useModals();
  const [query, setQuery] = useState('');
  const [debounced] = useDebounce(query.trim(), 300);
  const [selected, setSelected] = useState<Record<string, PickedPost>>({});
  const [loaded, setLoaded] = useState<PickedPost[]>([]);
  const params = useMemo(() => {
    return new URLSearchParams({
      q: debounced,
      exclude: excludeGroups.join(','),
    }).toString();
  }, [debounced, excludeGroups]);
  const [paging, setPaging] = useState({ params, cursors: [0] });
  const cursors = paging.params === params ? paging.cursors : [0];
  React.useEffect(() => {
    setLoaded([]);
  }, [params]);
  const selectedGroups = useMemo(() => new Set(Object.keys(selected)), [selected]);

  const loadMore = useCallback(
    (next: number) => setPaging({ params, cursors: [...cursors, next] }),
    [params, cursors]
  );
  const remember = useCallback((posts: PickedPost[]) => {
    setLoaded((current) => {
      const seen = new Set(current.map((post) => post.group));
      const next = posts.filter((post) => !seen.has(post.group));
      return next.length ? [...current, ...next] : current;
    });
  }, []);
  const toggle = (post: PickedPost) => {
    setSelected((current) => {
      const next = { ...current };
      if (next[post.group]) {
        delete next[post.group];
      } else {
        next[post.group] = post;
      }
      return next;
    });
  };
  const selectAll = () => {
    setSelected((current) => {
      const next = { ...current };
      for (const post of loaded) {
        next[post.group] = post;
      }
      return next;
    });
  };
  const count = Object.keys(selected).length;

  return (
    <div className="flex flex-col gap-[12px] text-textColor">
      <div className="text-[14px] text-textColor/70">
        {t(
          'rotation_picker_hint',
          'Select one or more posts, then add them. Posts already in the list are hidden.'
        )}
      </div>
      <input
        type="text"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t('rotation_search_posts', 'Search posts')}
        className="w-full h-[44px] px-[14px] rounded-[8px] bg-newBgColorInner border border-newTableBorder text-[14px] outline-none"
      />
      <div className="flex items-center justify-between gap-[8px] text-[13px]">
        <span>
          {t('rotation_selected_count', '{{count}} selected', {
            count,
          })}
        </span>
        <div className="flex gap-[8px]">
          <button type="button" onClick={selectAll} className="underline">
            {t('rotation_select_all', 'Select all')}
          </button>
          {!!count && (
            <button
              type="button"
              onClick={() => setSelected({})}
              className="underline"
            >
              {t('rotation_clear_selection', 'Clear selection')}
            </button>
          )}
        </div>
      </div>
      <div className="flex flex-col gap-[8px] max-h-[52vh] overflow-auto pe-[4px]">
        {cursors.map((cursor, index) => (
          <RotationPostsPage
            key={`${params}-${cursor}`}
            params={params}
            cursor={cursor}
            isLast={index === cursors.length - 1}
            searching={!!debounced}
            selected={selectedGroups}
            onToggle={toggle}
            onLoaded={remember}
            loadMore={loadMore}
          />
        ))}
      </div>
      <Button
        type="button"
        disabled={!count}
        onClick={() => {
          onAdd(Object.values(selected));
          modal.closeCurrent();
        }}
      >
        {t('rotation_add_selected', 'Add selected posts')}
      </Button>
    </div>
  );
};
