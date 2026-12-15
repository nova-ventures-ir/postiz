'use client';

import React, { FC, Fragment, useCallback, useState } from 'react';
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
    return t('rotation_pool_empty', 'Add a post to the pool first');
  }
  if (message === 'One or more channels were not found') {
    return t('rotation_channels_missing', 'One or more channels were not found');
  }
  if (message === 'Post not found') {
    return t('post_not_found', 'Post not found');
  }
  return message;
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
        classNames: { modal: 'w-[100%] max-w-[720px]' },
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
          t('rotation_pool_empty', 'Add a post to the pool first'),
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
      <div className="text-customColor18 mt-[4px]">
        {t(
          'rotations_description',
          'A rotation posts the next item in the pool to the selected channels on a schedule. Channels that need a destination, such as a subreddit, are not supported yet.'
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
  const [items, setItems] = useState<{ id?: string; content: string }[]>(
    data?.items?.length
      ? data.items.map((item: any) => ({ id: item.id, content: item.content }))
      : [{ content: '' }]
  );
  const [integrations, setIntegrations] = useState<any[]>(
    data?.integrations || []
  );
  const [error, setError] = useState('');
  const integrationList = useCallback(async () => {
    return (await fetch('/integrations/list')).json();
  }, []);
  const { data: channels, isLoading } = useSWR('integrations', integrationList, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
  });

  const toggleDay = (value: number) => {
    setDays((current) =>
      current.includes(value)
        ? current.filter((day) => day !== value)
        : [...current, value]
    );
  };

  const save = async () => {
    const pool = items
      .map((item) => ({ ...item, content: item.content.trim() }))
      .filter((item) => item.content);
    const clocks = [
      ...new Set(times.map((value) => value.slice(0, 5)).filter((value) => clock.test(value))),
    ];
    if (!name.trim() || !days.length || !clocks.length || !pool.length || !integrations.length) {
      setError(
        t(
          'rotation_missing_fields',
          'Add a name, at least one weekday, one time, one channel, and one post.'
        )
      );
      return;
    }
    setError('');
    const response = await fetch(data?.id ? `/rotations/${data.id}` : '/rotations', {
      method: data?.id ? 'PUT' : 'POST',
      body: JSON.stringify({
        name: name.trim(),
        times: clocks,
        days,
        active,
        timezoneName: user?.timezoneName || 'UTC',
        integrations: integrations.map((integration) => ({ id: integration.id })),
        items: pool.map((item) => ({
          ...(item.id ? { id: item.id } : {}),
          content: item.content,
        })),
      }),
    });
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
      <div className="flex flex-col gap-[16px]">
        <Input
          disableForm
          label={t('name', 'Name')}
          name="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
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
              onClick={() => setTimes((current) => [...current, '12:00'])}
            >
              {t('add_time', 'Add time')}
            </Button>
          </div>
        </div>
        <div className="flex flex-col gap-[6px]">
          <div className="text-[14px]">{t('weekdays', 'Weekdays')}</div>
          <div className="flex flex-wrap gap-[8px]">
            {weekdays.map((day) => (
              <button
                key={day.value}
                type="button"
                className={clsx(
                  'px-[12px] py-[6px] rounded-[8px] border border-newTableBorder',
                  days.includes(day.value) && 'bg-boxHover'
                )}
                onClick={() => toggleDay(day.value)}
              >
                {t(day.key, day.label)}
              </button>
            ))}
          </div>
        </div>
        <label className="flex items-center gap-[8px] text-[14px]">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          {t('active', 'Active')}
        </label>
        <div className="flex flex-col gap-[6px]">
          <div className="text-[14px]">{t('channels', 'Channels')}</div>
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
        </div>
        <div className="flex flex-col gap-[8px]">
          <div className="text-[14px]">{t('pool', 'Pool')}</div>
          {items.map((item, index) => (
            <div key={item.id || index} className="flex gap-[8px]">
              <textarea
                className="flex-1 min-h-[80px] bg-newBgColorInner border-newTableBorder border rounded-[8px] text-textColor p-[12px] outline-none"
                value={item.content}
                onChange={(e) =>
                  setItems((current) =>
                    current.map((row, rowIndex) =>
                      rowIndex === index ? { ...row, content: e.target.value } : row
                    )
                  )
                }
              />
              <div className="flex flex-col gap-[8px]">
                <Button
                  type="button"
                  onClick={() =>
                    setItems((current) => {
                      if (index === 0) {
                        return current;
                      }
                      const next = current.slice();
                      const [moved] = next.splice(index, 1);
                      next.splice(index - 1, 0, moved);
                      return next;
                    })
                  }
                >
                  {t('move_up', 'Up')}
                </Button>
                <Button
                  type="button"
                  onClick={() =>
                    setItems((current) => {
                      if (index === current.length - 1) {
                        return current;
                      }
                      const next = current.slice();
                      const [moved] = next.splice(index, 1);
                      next.splice(index + 1, 0, moved);
                      return next;
                    })
                  }
                >
                  {t('move_down', 'Down')}
                </Button>
                <Button
                  type="button"
                  onClick={() =>
                    setItems((current) =>
                      current.length === 1
                        ? [{ content: '' }]
                        : current.filter((_, rowIndex) => rowIndex !== index)
                    )
                  }
                >
                  {t('remove', 'Remove')}
                </Button>
              </div>
            </div>
          ))}
          <div>
            <Button
              type="button"
              onClick={() => setItems((current) => [...current, { content: '' }])}
            >
              {t('add_pool_post', 'Add post')}
            </Button>
          </div>
        </div>
        {!!error && <div className="text-red-400 text-[14px]">{error}</div>}
        <Button type="button" onClick={save}>
          {t('save', 'Save')}
        </Button>
      </div>
    </FormProvider>
  );
};
