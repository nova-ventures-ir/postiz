'use client';

import React, { FC, Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import useSWR from 'swr';
import clsx from 'clsx';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { Button } from '@gitroom/react/form/button';
import { Input } from '@gitroom/react/form/input';
import { Slider } from '@gitroom/react/form/slider';
import { useModals } from '@gitroom/frontend/components/layout/new-modal';
import { useToaster } from '@gitroom/react/toaster/toaster';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import { deleteDialog } from '@gitroom/react/helpers/delete.dialog';
import { PickPlatforms } from '@gitroom/frontend/components/launches/helpers/pick.platform.component';
import { useUser } from '@gitroom/frontend/components/layout/user.context';
import SafeImage from '@gitroom/react/helpers/safe.image';
import {
  PickedPost,
  plainPostText,
  postThumb,
  RotationPostPicker,
} from '@gitroom/frontend/components/rotations/rotation.picker';

const weekdays = [
  { value: 1, key: 'monday', label: 'Monday' },
  { value: 2, key: 'tuesday', label: 'Tuesday' },
  { value: 3, key: 'wednesday', label: 'Wednesday' },
  { value: 4, key: 'thursday', label: 'Thursday' },
  { value: 5, key: 'friday', label: 'Friday' },
  { value: 6, key: 'saturday', label: 'Saturday' },
  { value: 7, key: 'sunday', label: 'Sunday' },
];

const clock = /^([01]\d|2[0-3]):[0-5]\d/;

type PoolItem = {
  id?: string;
  sourcePostId?: string | null;
  sourceGroup?: string | null;
  content: string;
  image?: string | null;
  thread?: boolean;
};

const messageFrom = async (response: Response, fallback: string) => {
  try {
    const body = await response.json();
    const message = body?.message;
    if (Array.isArray(message)) {
      return message.join(', ');
    }
    return message || fallback;
  } catch {
    return fallback;
  }
};

const translateError = (
  message: string,
  t: (key: string, fallback: string, params?: Record<string, string>) => string
) => {
  const unsupported = 'These channels cannot be used in a rotation yet: ';
  if (message.startsWith(unsupported)) {
    return t(
      'rotation_unsupported_channels',
      'These channels cannot be used in a rotation yet: {{channels}}',
      { channels: message.slice(unsupported.length) }
    );
  }
  if (message === 'Add a post to the pool first') {
    return t('rotation_pool_empty', 'Add a post to the list first');
  }
  if (message === 'One or more channels were not found') {
    return t('rotation_channels_missing', 'One or more channels were not found');
  }
  if (message === 'Post not found') {
    return t('post_not_found', 'Post not found');
  }
  if (message === 'Choose posts from your previous posts') {
    return t('rotation_choose_posts_required', 'Choose posts from your previous posts');
  }
  if (message === 'That post is already in the list') {
    return t('rotation_post_already_added', 'That post is already in the list');
  }
  return message;
};

const useRotationIntegrations = () => {
  const fetch = useFetch();
  const load = useCallback(async () => {
    return (await fetch('/integrations/list')).json();
  }, []);
  return useSWR('integrations', load, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
  });
};

export const Rotations: FC = () => {
  const fetch = useFetch();
  const t = useT();
  const modal = useModals();
  const toaster = useToaster();
  const list = useCallback(async () => {
    return (await fetch('/rotations')).json();
  }, []);
  const { data, mutate } = useSWR('rotations', list);
  const open = useCallback(
    (row?: any) => () => {
      modal.openModal({
        title: row
          ? t('edit_rotation', 'Edit rotation')
          : t('add_rotation', 'Add rotation'),
        withCloseButton: true,
        classNames: { modal: 'w-[100%] max-w-[860px]' },
        children: <RotationEditor data={row} reload={mutate} />,
      });
    },
    [modal, mutate, t]
  );
  const remove = useCallback(
    (row: any) => async () => {
      if (
        !(await deleteDialog(
          t(
            'are_you_sure_you_want_to_delete',
            `Are you sure you want to delete ${row.name}?`,
            { name: row.name }
          )
        ))
      ) {
        return;
      }
      await fetch(`/rotations/${row.id}`, { method: 'DELETE' });
      mutate();
      toaster.show(t('rotation_deleted', 'Rotation deleted'), 'success');
    },
    [fetch, mutate, t, toaster]
  );
  const changeActive = useCallback(
    (row: any) => async (value: 'on' | 'off') => {
      await fetch(`/rotations/${row.id}/active`, {
        method: 'POST',
        body: JSON.stringify({ active: value === 'on' }),
      });
      mutate();
    },
    [fetch, mutate]
  );
  const weekdayLabel = (days: number[]) =>
    weekdays
      .filter((day) => days?.includes(day.value))
      .map((day) => t(day.key, day.label))
      .join(', ');
  const runNow = useCallback(
    (row: any) => async () => {
      const response = await fetch(`/rotations/${row.id}/run`, {
        method: 'POST',
      });
      if (!response.ok) {
        toaster.show(
          translateError(
            await messageFrom(response, t('rotation_run_failed', 'Could not post the next item')),
            t
          ),
          'warning'
        );
        return;
      }
      const result = await response.json();
      if (result.skipped) {
        toaster.show(
          t('rotation_pool_empty', 'Add a post to the list first'),
          'warning'
        );
        return;
      }
      if (!result.channels?.length && !result.duplicate) {
        toaster.show(
          t(
            'rotation_no_channel',
            'No connected channel could take this post. The pool moved on.'
          ),
          'warning'
        );
        mutate();
        return;
      }
      toaster.show(
        t('rotation_queued', 'The next post was queued'),
        'success'
      );
      mutate();
    },
    [fetch, mutate, t, toaster]
  );

  return (
    <div className="flex flex-col">
      <h3 className="text-[20px]">{t('rotations', 'Rotations')}</h3>
      <div className="text-textColor/60 mt-[4px] text-[14px]">
        {t(
          'rotations_description',
          'A rotation sends the next post in the list to the selected channels on the schedule. After the last post, it starts again. Channels that need a destination, such as a subreddit, are not supported yet.'
        )}
      </div>
      <div className="my-[16px] bg-sixth border-fifth border rounded-[4px] p-[24px]">
        <div className="flex flex-col w-full">
          {!!data?.length && (
            <div className="grid grid-cols-[1.2fr,1.4fr,auto,auto,auto,auto] w-full gap-y-[10px] gap-x-[12px] items-center">
              <div>{t('name', 'Name')}</div>
              <div>{t('schedule', 'Schedule')}</div>
              <div>{t('edit', 'Edit')}</div>
              <div>{t('post_next', 'Post next')}</div>
              <div>{t('delete', 'Delete')}</div>
              <div>{t('active', 'Active')}</div>
              {data.map((row: any) => (
                <Fragment key={row.id}>
                  <div>{row.name}</div>
                  <div>
                    {weekdayLabel(row.days)} {t('rotation_at', 'at')}{' '}
                    {(row.times || []).join(', ')}
                  </div>
                  <div>
                    <Button onClick={open(row)}>{t('edit', 'Edit')}</Button>
                  </div>
                  <div>
                    <Button onClick={runNow(row)}>
                      {t('post_next', 'Post next')}
                    </Button>
                  </div>
                  <div>
                    <Button onClick={remove(row)}>{t('delete', 'Delete')}</Button>
                  </div>
                  <div>
                    <Slider
                      value={row.active ? 'on' : 'off'}
                      onChange={changeActive(row)}
                      fill={true}
                    />
                  </div>
                </Fragment>
              ))}
            </div>
          )}
          <div>
            <Button
              onClick={open()}
              className={clsx((data?.length || 0) > 0 && 'my-[16px]')}
            >
              {t('add_rotation', 'Add rotation')}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

const RotationEditor: FC<{ data?: any; reload: () => void }> = ({
  data,
  reload,
}) => {
  const fetch = useFetch();
  const t = useT();
  const modal = useModals();
  const toaster = useToaster();
  const user = useUser();
  const form = useForm();
  const [name, setName] = useState(data?.name || '');
  const [times, setTimes] = useState<string[]>(
    data?.times?.length ? data.times : ['10:00']
  );
  const [days, setDays] = useState<number[]>(data?.days || [1, 3, 5]);
  const [active, setActive] = useState<boolean>(!!data?.active);
  const [items, setItems] = useState<PoolItem[]>(
    data?.items?.length
      ? data.items.map((item: any) => ({
          id: item.id,
          sourcePostId: item.sourcePostId,
          sourceGroup: item.sourceGroup,
          content: item.content,
          image: item.image,
          thread: item.thread,
        }))
      : []
  );
  const [integrations, setIntegrations] = useState<any[]>(
    data?.integrations || []
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const { data: channels, isLoading } = useRotationIntegrations();
  const hydratedChannels = useRef(false);

  useEffect(() => {
    if (hydratedChannels.current || !channels?.integrations || !data?.integrations?.length) {
      return;
    }
    const ids = new Set(data.integrations.map((integration: { id: string }) => integration.id));
    setIntegrations(
      channels.integrations.filter((integration: { id: string }) => ids.has(integration.id))
    );
    hydratedChannels.current = true;
  }, [channels, data]);

  const toggleDay = (value: number) => {
    setDays((current) =>
      current.includes(value)
        ? current.filter((day) => day !== value)
        : [...current, value]
    );
  };

  const openPicker = () => {
    const excludeGroups = items
      .map((item) => item.sourceGroup)
      .filter((group): group is string => !!group);
    modal.openModal({
      id: 'rotation-post-picker',
      title: t('rotation_picker_title', 'Choose posts'),
      withCloseButton: true,
      classNames: { modal: 'w-[100%] max-w-[760px]' },
      children: (
        <RotationPostPicker
          excludeGroups={excludeGroups}
          onAdd={(posts: PickedPost[]) => {
            setItems((current) => {
              const seen = new Set(
                current.map((item) => item.sourceGroup).filter(Boolean)
              );
              const added = posts
                .filter((post) => !seen.has(post.group))
                .map((post) => ({
                  sourcePostId: post.id,
                  sourceGroup: post.group,
                  content: post.content,
                  image: post.image,
                  thread: post.thread,
                }));
              return [...current, ...added];
            });
          }}
        />
      ),
    });
  };

  const move = (index: number, direction: -1 | 1) => {
    setItems((current) => {
      const nextIndex = index + direction;
      if (nextIndex < 0 || nextIndex >= current.length) {
        return current;
      }
      const next = current.slice();
      const [moved] = next.splice(index, 1);
      next.splice(nextIndex, 0, moved);
      return next;
    });
  };

  const save = async () => {
    const clocks = [
      ...new Set(times.map((value) => value.slice(0, 5)).filter((value) => clock.test(value))),
    ];
    if (!name.trim() || !days.length || !clocks.length || !items.length || !integrations.length) {
      setError(
        t(
          'rotation_missing_fields',
          'Add a name, at least one weekday, one time, one channel, and one post.'
        )
      );
      return;
    }
    setError('');
    setSaving(true);
    const response = await fetch(data?.id ? `/rotations/${data.id}` : '/rotations', {
      method: data?.id ? 'PUT' : 'POST',
      body: JSON.stringify({
        name: name.trim(),
        times: clocks,
        days,
        active,
        timezoneName: user?.timezoneName || 'UTC',
        integrations: integrations.map((integration) => ({ id: integration.id })),
        items: items.map((item) => ({
          ...(item.id ? { id: item.id } : {}),
          ...(item.sourcePostId ? { sourcePostId: item.sourcePostId } : {}),
        })),
      }),
    });
    setSaving(false);
    if (!response.ok) {
      setError(
        translateError(
          await messageFrom(response, t('rotation_save_failed', 'Could not save the rotation')),
          t
        )
      );
      return;
    }
    toaster.show(
      data?.id
        ? t('rotation_updated', 'Rotation updated')
        : t('rotation_added', 'Rotation added'),
      'success'
    );
    modal.closeAll();
    reload();
  };

  return (
    <FormProvider {...form}>
      <div className="flex flex-col gap-[20px] text-textColor">
        <div className="text-[14px] text-textColor/70">
          {t(
            'rotation_editor_intro',
            'Each scheduled time sends the next post in the list to the selected channels. After the last post, the rotation starts again.'
          )}
        </div>
        <Input
          disableForm
          label={t('name', 'Name')}
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <section className="flex flex-col gap-[10px]">
          <div>
            <div className="text-[15px]">{t('schedule', 'Schedule')}</div>
            <div className="text-[13px] text-textColor/60 mt-[2px]">
              {t(
                'rotation_schedule_hint',
                'On every selected day, one post goes out at each time below.'
              )}
            </div>
          </div>
          <div className="flex flex-col gap-[8px]">
            <div className="text-[14px]">{t('weekdays', 'Weekdays')}</div>
            <div className="flex flex-wrap gap-[8px]">
              {weekdays.map((day) => {
                const selected = days.includes(day.value);
                return (
                  <button
                    key={day.value}
                    type="button"
                    aria-pressed={selected}
                    className={clsx(
                      'px-[12px] py-[6px] rounded-[8px] border text-[13px]',
                      selected
                        ? 'bg-forth border-forth text-white'
                        : 'border-newTableBorder text-textColor'
                    )}
                    onClick={() => toggleDay(day.value)}
                  >
                    {t(day.key, day.label)}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex flex-col gap-[8px]">
            <div className="text-[14px]">{t('times', 'Times')}</div>
            {times.map((value, index) => (
              <div key={index} className="flex gap-[8px] items-end">
                <div className="flex-1">
                  <Input
                    disableForm
                    removeError
                    label={t('time', 'Time')}
                    name={`time-${index}`}
                    type="time"
                    value={value}
                    onChange={(event) =>
                      setTimes((current) =>
                        current.map((row, rowIndex) =>
                          rowIndex === index ? event.target.value : row
                        )
                      )
                    }
                  />
                </div>
                {times.length > 1 && (
                  <Button
                    type="button"
                    secondary
                    onClick={() =>
                      setTimes((current) =>
                        current.filter((_, rowIndex) => rowIndex !== index)
                      )
                    }
                  >
                    {t('remove', 'Remove')}
                  </Button>
                )}
              </div>
            ))}
            <div>
              <Button
                type="button"
                secondary
                onClick={() => setTimes((current) => [...current, '12:00'])}
              >
                {t('add_time', 'Add time')}
              </Button>
            </div>
          </div>
        </section>
        <section className="flex flex-col gap-[8px]">
          <div>
            <div className="text-[15px]">{t('channels', 'Channels')}</div>
            <div className="text-[13px] text-textColor/60 mt-[2px]">
              {t(
                'rotation_channels_hint',
                'Every post in the list is sent to all of these channels.'
              )}
            </div>
          </div>
          {channels && !isLoading && (
            <PickPlatforms
              integrations={channels.integrations}
              selectedIntegrations={integrations}
              onChange={(selected, callback) => {
                setIntegrations(selected);
                callback();
              }}
              singleSelect={false}
              toolTip={true}
              isMain={true}
            />
          )}
        </section>
        <section className="flex flex-col gap-[10px]">
          <div className="flex items-start justify-between gap-[12px]">
            <div>
              <div className="text-[15px]">{t('pool', 'Posts')}</div>
              <div className="text-[13px] text-textColor/60 mt-[2px]">
                {t(
                  'rotation_pool_hint',
                  'Choose posts you already created. The order here is the order they will be sent.'
                )}
              </div>
            </div>
            <Button type="button" onClick={openPicker}>
              {t('rotation_choose_posts', 'Choose posts')}
            </Button>
          </div>
          {!items.length && (
            <div className="rounded-[8px] border border-newTableBorder bg-newBgColorInner px-[16px] py-[20px] text-[14px] text-textColor/70">
              {t(
                'rotation_pool_empty_state',
                'No posts in this list yet. Choose posts you already created.'
              )}
            </div>
          )}
          {items.map((item, index) => {
            const text = plainPostText(item.content);
            const thumb = postThumb(item.image || null);
            return (
              <div
                key={item.id || item.sourceGroup || index}
                className="flex gap-[12px] items-start rounded-[8px] border border-newTableBorder bg-newBgColorInner p-[12px]"
              >
                <div className="w-[24px] text-[13px] text-textColor/60 pt-[2px]">
                  {index + 1}
                </div>
                {!!thumb && (
                  <SafeImage
                    src={thumb}
                    alt=""
                    width={48}
                    height={48}
                    className="w-[48px] h-[48px] rounded-[6px] object-cover shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[14px] line-clamp-3">
                    {text || t('rotation_image_only', 'Image post')}
                  </div>
                  {item.thread && (
                    <div className="text-[12px] text-textColor/60 mt-[4px]">
                      {t('rotation_thread', 'Thread')}
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-[6px]">
                  <Button
                    type="button"
                    secondary
                    disabled={index === 0}
                    onClick={() => move(index, -1)}
                  >
                    {t('move_up', 'Up')}
                  </Button>
                  <Button
                    type="button"
                    secondary
                    disabled={index === items.length - 1}
                    onClick={() => move(index, 1)}
                  >
                    {t('move_down', 'Down')}
                  </Button>
                  <Button
                    type="button"
                    secondary
                    onClick={() =>
                      setItems((current) =>
                        current.filter((_, rowIndex) => rowIndex !== index)
                      )
                    }
                  >
                    {t('remove', 'Remove')}
                  </Button>
                </div>
              </div>
            );
          })}
        </section>
        <label className="flex items-start gap-[8px] text-[14px]">
          <input
            type="checkbox"
            className="mt-[3px]"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          <span>
            <span className="block">{t('active', 'Active')}</span>
            <span className="block text-[13px] text-textColor/60">
              {t(
                'rotation_active_hint',
                'When this is on, posts go out on the schedule.'
              )}
            </span>
          </span>
        </label>
        {!!error && <div className="text-red-400 text-[14px]">{error}</div>}
        <Button type="button" loading={saving} onClick={save}>
          {t('save', 'Save')}
        </Button>
      </div>
    </FormProvider>
  );
};
