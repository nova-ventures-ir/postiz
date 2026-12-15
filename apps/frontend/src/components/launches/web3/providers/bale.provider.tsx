'use client';

import React, { FC, useCallback, useEffect, useRef, useState } from 'react';
import { Web3ProviderInterface } from '@gitroom/frontend/components/launches/web3/web3.provider.interface';
import { useFetch } from '@gitroom/helpers/utils/custom.fetch';
import { timer } from '@gitroom/helpers/utils/timer';
import { Input } from '@gitroom/react/form/input';
import { Button } from '@gitroom/react/form/button';
import { useVariables } from '@gitroom/react/helpers/variable.context';
import { useT } from '@gitroom/react/translation/get.transation.service.client';
import useSWR from 'swr';
import clsx from 'clsx';

interface BaleLink {
  url: string;
  qrCode: string;
}

const BaleIcon: FC = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path
      d="M12 3C7.03 3 3 6.58 3 11c0 2.1.9 4 2.36 5.4L4.5 21l4.05-2.02C9.6 19.3 10.77 19.5 12 19.5c4.97 0 9-3.58 9-8S16.97 3 12 3Z"
      fill="white"
    />
  </svg>
);

const useBaleLinks = () => {
  const fetch = useFetch();
  return useSWR<{
    username: string;
    channel: BaleLink;
    group: BaleLink;
  }>(
    '/integrations/bale/links',
    async () => {
      return (await fetch('/integrations/bale/links')).json();
    },
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      revalidateIfStale: false,
    }
  );
};

export const BaleProvider: FC<Web3ProviderInterface> = (props) => {
  const { onComplete, nonce } = props;
  const [pairWord, state] = nonce.split('||');
  const { baleBotName } = useVariables();
  const fetch = useFetch();
  const word = useRef(pairWord);
  const stop = useRef(false);
  const run = useRef(0);
  const [step, setStep] = useState(false);
  const [tab, setTab] = useState<'channel' | 'group'>('channel');
  const [chatName, setChatName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const { data: links, isLoading } = useBaleLinks();
  const t = useT();
  const connectError = (code: string) => {
    if (code === 'invalid') {
      return t(
        'bale_username_invalid',
        'Enter a public username, like @channel'
      );
    }
    if (code === 'cannot-post') {
      return t(
        'bale_cannot_post',
        'The bot is an admin, but it is not allowed to post. Turn on sending messages for it.'
      );
    }
    if (code === 'not-channel') {
      return t(
        'bale_not_channel',
        'That username is not a channel or a group.'
      );
    }
    if (code === 'not-found') {
      return t(
        'bale_chat_not_found',
        'Bale could not open that chat. Add the bot as an admin who can post, then try the username again.'
      );
    }
    return t('bale_connect_failed', 'Could not connect that chat');
  };

  async function* load() {
    let id = '';
    while (true) {
      const data = await (
        await fetch(
          `/integrations/bale/updates?word=${word.current}${
            id ? `&id=${id}` : ''
          }`
        )
      ).json();
      if (data.lastChatId) {
        id = data.lastChatId;
      }
      yield data;
    }
  }

  const showChat = () => {
    setError('');
    setWaiting(false);
    setStep(true);
  };
  const connectChat = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    setError('');
    try {
      const data = await (
        await fetch('/integrations/bale/chat', {
          method: 'POST',
          body: JSON.stringify({ word: word.current, chat: chatName }),
        })
      ).json();
      if (data.chatId) {
        onComplete(String(data.chatId), state);
        return;
      }
      setError(connectError(data.error));
    } catch {
      setError(connectError('unavailable'));
    }
    setBusy(false);
  };
  const waitForForward = async () => {
    stop.current = false;
    const current = ++run.current;
    setWaiting(true);
    setError('');
    try {
      const generator = load();
      for await (const data of generator) {
        if (stop.current || current !== run.current) {
          return;
        }
        if (data.chatId) {
          onComplete(String(data.chatId), state);
          return;
        }
        await timer(2000);
      }
    } catch {
      if (current === run.current) {
        setError(connectError('unavailable'));
        setWaiting(false);
      }
    }
  };
  const back = useCallback((event: React.MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
    run.current++;
    stop.current = true;
    setWaiting(false);
    setError('');
    setStep(false);
  }, []);
  useEffect(() => {
    return () => {
      stop.current = true;
    };
  }, []);

  return (
    <>
      <div
        className={clsx(
          'justify-center items-center flex flex-col',
          (step || !links?.[tab]?.url) && 'pt-[16px]'
        )}
      >
        {!step && !!links?.[tab]?.url && (
          <div className="flex flex-col gap-[16px] pb-[4px] w-full">
            <div className="flex w-full">
              {(['channel', 'group'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={clsx(
                    'flex-1 cursor-pointer h-[40px] text-[14px] font-[500] border-b-[2px] transition-colors',
                    tab === mode
                      ? 'border-[#00B894] text-textColor'
                      : 'border-transparent text-textColor opacity-60 hover:opacity-100'
                  )}
                  onClick={() => setTab(mode)}
                >
                  {mode === 'channel'
                    ? t('bale_channel_tab', 'Channel')
                    : t('bale_group_tab', 'Group')}
                </button>
              ))}
            </div>
            <div className="flex flex-col items-center gap-[10px]">
              <div className="text-[12px] opacity-70">
                {t('bale_option_qr', 'Scan the QR code with your phone')}
              </div>
              <img
                src={links[tab].qrCode}
                alt=""
                className="w-[200px] h-[200px] rounded-[8px] bg-white"
              />
            </div>
            <div className="flex items-center gap-[12px] w-full text-[12px]">
              <div className="flex-1 h-[1px] bg-textColor opacity-30" />
              <div className="opacity-70">{t('or', 'or')}</div>
              <div className="flex-1 h-[1px] bg-textColor opacity-30" />
            </div>
            <div className="flex flex-col items-center gap-[10px]">
              <div className="text-[12px] opacity-70 text-center">
                {tab === 'channel'
                  ? t(
                      'bale_option_link_channel',
                      'Open the bot in Bale and confirm this username'
                    )
                  : t(
                      'bale_option_link_group',
                      'Open this link in the Bale web app to add the bot to a group you manage'
                    )}
              </div>
              {tab === 'group' && (
                <div className="text-[12px] opacity-70 text-center">
                  {t(
                    'bale_group_web_only',
                    'The group picker from this link works in the Bale web app.'
                  )}
                </div>
              )}
              <div
                className="cursor-pointer bg-[#00B894] h-[44px] px-[16px] rounded-[4px] flex justify-center items-center text-white gap-[4px]"
                onClick={() => window.open(links[tab].url, '_blank')}
              >
                <BaleIcon />
                <div>{t('bale_open', 'Open in Bale')}</div>
              </div>
            </div>
            <div className="flex items-center gap-[12px] w-full text-[12px]">
              <div className="flex-1 h-[1px] bg-textColor opacity-30" />
              <div className="opacity-70">{t('or', 'or')}</div>
              <div className="flex-1 h-[1px] bg-textColor opacity-30" />
            </div>
            <div className="flex flex-col items-center gap-[10px]">
              <div className="text-[12px] flex items-center gap-[6px]">
                <span className="opacity-70">
                  {tab === 'channel'
                    ? t(
                        'bale_option_search_channel',
                        'Search for the bot in Bale and add it as an admin who can post and delete messages'
                      )
                    : t(
                        'bale_option_search_group',
                        'Search for the bot in Bale and add it as an admin of your group'
                      )}
                </span>
                <span
                  data-tooltip-id="tooltip"
                  data-tooltip-content={t(
                    'bale_search_risk',
                    'Make sure the bot you add has exactly the username shown here.\nAdding any other bot gives a third party access to your channel or group.'
                  )}
                  className="cursor-help flex"
                >
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                  >
                    <path
                      d="M12 3L22 20H2L12 3Z"
                      fill="#FFC107"
                      stroke="#FFC107"
                      strokeWidth="2"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M12 10V14.5M12 17.5V17.6"
                      stroke="#1A1919"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  </svg>
                </span>
              </div>
              <strong>@{links.username}</strong>
            </div>
            <div className="flex justify-end pt-[8px]">
              <Button onClick={showChat}>
                {t('bale_bot_added', 'I added the bot, continue')} →
              </Button>
            </div>
          </div>
        )}
        {!isLoading && !links?.[tab]?.url && (
          <div>
            {t('please_add', 'Please add')} <strong>@{baleBotName}</strong>{' '}
            {t(
              'to_your_bale_group_channel_and_click_here',
              'to your\n          Bale group / channel and click here:'
            )}
          </div>
        )}
        {!step ? (
          <div
            className={clsx(
              'w-full mt-[16px]',
              (isLoading || links?.[tab]?.url) && 'hidden'
            )}
            onClick={showChat}
          >
            <div className="cursor-pointer bg-[#00B894] h-[44px] rounded-[4px] flex justify-center items-center text-white gap-[4px]">
              <BaleIcon />
              <div>{t('connect_bale', 'Connect Bale')}</div>
            </div>
          </div>
        ) : (
          <form className="w-full flex flex-col gap-[12px]" onSubmit={connectChat}>
            <div className="text-[14px] text-center">
              {t(
                'bale_username_prompt',
                'Enter the public username of the channel or group'
              )}
            </div>
            <div className="flex gap-[8px] items-start">
              <div className="flex-1">
                <Input
                  label=""
                  dir="ltr"
                  name="bale-chat"
                  placeholder="@channel"
                  value={chatName}
                  disableForm={true}
                  removeError={true}
                  autoFocus
                  onChange={(event) => setChatName(event.target.value)}
                />
              </div>
              <Button type="submit" loading={busy}>
                {t('connect', 'Connect')}
              </Button>
            </div>
            {!!error && (
              <div className="text-[12px] text-red-400 text-center">{error}</div>
            )}
            <div className="text-[12px] opacity-70 text-center">
              {t(
                'bale_private_hint',
                'No public username? Forward any message from the channel or group to'
              )}{' '}
              <strong>@{links?.username || baleBotName}</strong>
              {t('bale_private_hint_end', ', then continue.')}
            </div>
            <Button
              type="button"
              secondary
              loading={waiting}
              onClick={waitForForward}
            >
              {waiting
                ? t('bale_waiting_forward', 'Waiting for the forwarded message')
                : t('bale_forwarded', 'I forwarded a message')}
            </Button>
            {!!links?.[tab]?.url && (
              <div
                className="cursor-pointer text-sm underline text-center"
                onClick={back}
              >
                {t('back', 'Back')}
              </div>
            )}
          </form>
        )}
      </div>
    </>
  );
};
