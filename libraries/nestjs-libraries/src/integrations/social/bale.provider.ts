import {
  AuthTokenDetails,
  PostDetails,
  PostResponse,
  SocialProvider,
} from '@gitroom/nestjs-libraries/integrations/social/social.integrations.interface';
import { makeSecureId } from '@gitroom/nestjs-libraries/services/make.secure.id';
import { ioRedis } from '@gitroom/nestjs-libraries/redis/redis.service';
import dayjs from 'dayjs';
import {
  BadBody,
  SocialAbstract,
} from '@gitroom/nestjs-libraries/integrations/social.abstract';
//@ts-ignore
import mime from 'mime';
import TelegramBot from 'node-telegram-bot-api';
import { Integration } from '@prisma/client';
import striptags from 'striptags';
import { toDataURL } from 'qrcode';
import { Readable } from 'stream';

const baleApiUrl = 'https://tapi.bale.ai';
const pairTtlSeconds = 3600;
const albumSize = 10;
const forwardMaxAgeSeconds = 180;
const pairWordPattern = /^[A-Za-z0-9]{8,32}$/;
const frontendURL = process.env.FRONTEND_URL || 'http://localhost:5000';
const mediaStorage = process.env.STORAGE_PROVIDER || 'local';

const baleBot = new TelegramBot(process.env.BALE_TOKEN || '', {
  baseApiUrl: baleApiUrl,
});

type OutgoingFile = {
  kind: 'photo' | 'video' | 'document';
  media: string | Readable;
  fileOptions: { filename: string; contentType: string };
};

type BaleSent = {
  message_id: number;
  date?: number;
};

// Bale formats every message as its own markdown. A space is required before
// an opening ** or __ and after the closing one. There is no parse_mode.
export function toBaleMarkdown(html: string): string {
  let text = html || '';
  text = text.replace(
    /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_, href: string, label: string) => `[${striptags(label).trim()}](${href})`
  );
  text = text.replace(
    /<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi,
    (_, inner: string) => {
      const content = inner.trim();
      if (!content) {
        return '\n';
      }
      if (/<\/?(strong|b)\b/i.test(content)) {
        return `\n${content}\n`;
      }
      return `\n<strong>${content}</strong>\n`;
    }
  );
  text = text.replace(
    /<(strong|b)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi,
    '**$2**'
  );
  text = text.replace(/<(em|i)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi, '__$2__');
  text = text.replace(/<li[^>]*>\s*<p[^>]*>/gi, '\n');
  text = text.replace(/<\/p>\s*<\/li>/gi, '');
  text = text.replace(/<li[^>]*>/gi, '\n');
  text = text.replace(/<\/li>/gi, '\n');
  text = text.replace(/<p[^>]*>/gi, '');
  text = text.replace(/<\/p>/gi, '\n');
  text = text.replace(/<br\s*\/?>/gi, '\n');
  text = decodeHtml(striptags(text));
  text = text
    .replace(/[^\S\n]{2,}/g, ' ')
    .replace(/[^\S\n]+\n/g, '\n')
    .replace(/\n[^\S\n]+/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');
  return spaceMarkers(spaceMarkers(text, '**'), '__');
}

function decodeHtml(value: string): string {
  return value
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

// Public chats are connected by username. Bale does not deliver channel
// posts to getUpdates, so a /connect command posted in the channel never arrives.
export function baleUsername(input: string): string | null {
  const trimmed = (input || '').trim();
  if (!trimmed) {
    return null;
  }

  let path = trimmed;
  if (/^https?:\/\//i.test(path)) {
    try {
      const url = new URL(path);
      const host = url.hostname.replace(/^www\./i, '');
      if (host !== 'ble.ir' && host !== 'bale.ai') {
        return null;
      }
      path = url.pathname;
    } catch {
      return null;
    }
  }

  path = path
    .replace(/^(www\.)?ble\.ir\//i, '')
    .replace(/^@/, '')
    .replace(/^\/+/, '');
  const segment = path.split(/[/?#]/)[0];
  if (!segment || /^(join|post|share|s)$/i.test(segment)) {
    return null;
  }
  if (!/^[A-Za-z][A-Za-z0-9_]{3,31}$/.test(segment)) {
    return null;
  }
  return segment;
}

export function forwardedChat(
  updates: Array<{
    message?: {
      date?: number;
      forward_from_chat?: { id?: number; type?: string };
    };
  }>
): number | undefined {
  const now = Math.floor(Date.now() / 1000);
  for (let index = updates.length - 1; index >= 0; index--) {
    const message = updates[index]?.message;
    const forwarded = message?.forward_from_chat;
    if (
      forwarded?.id &&
      (forwarded.type === 'channel' ||
        forwarded.type === 'group' ||
        forwarded.type === 'supergroup') &&
      typeof message?.date === 'number' &&
      now - message.date <= forwardMaxAgeSeconds &&
      now - message.date >= 0
    ) {
      return forwarded.id;
    }
  }
  return undefined;
}

function spaceMarkers(text: string, marker: string): string {
  const parts = text.split(marker);
  const markerCount = parts.length - 1;
  if (markerCount < 2 || markerCount % 2 !== 0) {
    return text;
  }

  let out = '';
  for (let index = 0; index < parts.length; index++) {
    if (index % 2 === 0) {
      out += parts[index];
      continue;
    }
    if (!out.endsWith(' ')) {
      out += ' ';
    }
    out += `${marker}${parts[index]}${marker}`;
    const next = parts[index + 1] ?? '';
    if (!next.startsWith(' ')) {
      out += ' ';
    }
  }
  return out;
}

export class BaleProvider extends SocialAbstract implements SocialProvider {
  override maxConcurrentJob = 3;
  identifier = 'bale';
  name = 'Bale';
  isBetweenSteps = false;
  isWeb3 = true;
  scopes = [] as string[];
  editor = 'html' as const;

  maxLength() {
    return 4096;
  }

  async refreshToken(): Promise<AuthTokenDetails> {
    return {
      refreshToken: '',
      expiresIn: 0,
      accessToken: '',
      id: '',
      name: '',
      picture: '',
      username: '',
    };
  }

  async generateAuthUrl() {
    const state = makeSecureId(17);
    const word = makeSecureId(10);
    return {
      url: `${word}||${state}`,
      codeVerifier: word,
      state,
    };
  }

  async authenticate(params: {
    code: string;
    codeVerifier: string;
    refresh?: string;
  }) {
    const pairKey = `balePair:${params.codeVerifier}`;
    const pairedChatId = await ioRedis.get(pairKey);
    if (!pairedChatId) {
      return 'No chat found';
    }
    await ioRedis.del(pairKey);

    const chat = await baleBot.getChat(pairedChatId);
    if (!chat?.id) {
      return 'No chat found';
    }

    let photo = '';
    if (chat.photo?.big_file_id) {
      try {
        photo = await baleBot.getFileLink(chat.photo.big_file_id);
      } catch {
        photo = '';
      }
    }

    return {
      id: String(chat.username ? chat.username : chat.id),
      name: chat.title || chat.username || String(chat.id),
      accessToken: String(chat.id),
      refreshToken: '',
      expiresIn: dayjs().add(200, 'year').unix() - dayjs().unix(),
      picture: photo || '',
      username: chat.username || '',
    };
  }

  async getBotLinks() {
    const { username } = await baleBot.getMe();
    const channel = `https://ble.ir/${username}`;
    const group = `https://ble.ir/${username}?startgroup`;
    return {
      username,
      channel: { url: channel, qrCode: await toDataURL(channel) },
      group: { url: group, qrCode: await toDataURL(group) },
    };
  }

  async connectChat(word: string, rawChat: string) {
    const username = baleUsername(rawChat);
    if (!username || !pairWordPattern.test(word || '')) {
      return { error: 'invalid' as const };
    }

    try {
      const chat = await baleBot.getChat(`@${username}`);
      if (!chat?.id) {
        return { error: 'not-found' as const };
      }
      const kind = chat.type === 'supergroup' ? 'group' : chat.type;
      if (kind !== 'channel' && kind !== 'group') {
        return { error: 'not-channel' as const };
      }
      const rights = await this.postingRights(chat.id, kind);
      if (rights !== 'ok') {
        return { error: rights };
      }
      await this.rememberChat(word, chat.id);
      return { chatId: chat.id };
    } catch (error: any) {
      return {
        error: (error?.response?.body?.error_code === 400
          ? 'not-found'
          : 'unavailable') as 'not-found' | 'unavailable',
      };
    }
  }

  // A private channel or group has no username. Forwarding one of its
  // messages to the bot arrives as a private update with forward_from_chat.
  async getBotId(query: { id?: number; word: string }) {
    if (!pairWordPattern.test(query.word || '')) {
      return {};
    }

    const started = query.id ? Number(query.id) : undefined;
    let offset = started;
    let found: number | undefined;
    for (let batch = 0; batch < 4; batch++) {
      const res = await baleBot.getUpdates({
        ...(offset ? { offset } : {}),
        timeout: 0,
        limit: 100,
      });
      if (!res.length) {
        break;
      }
      const chatId = forwardedChat(res as any);
      offset = res[res.length - 1].update_id + 1;
      if (chatId) {
        found = chatId;
      }
      if (res.length < 100) {
        const tail = await baleBot.getUpdates({
          offset,
          timeout: 0,
          limit: 100,
        });
        const tailChat = forwardedChat(tail as any);
        if (tailChat) {
          found = tailChat;
        }
        if (tail.length) {
          await baleBot.getUpdates({
            offset: tail[tail.length - 1].update_id + 1,
            timeout: 0,
            limit: 1,
          });
        }
        break;
      }
    }

    if (!found) {
      return offset && offset !== started ? { lastChatId: offset } : {};
    }
    await this.rememberChat(query.word, found);
    return { chatId: found };
  }

  async post(
    id: string,
    accessToken: string,
    postDetails: PostDetails[]
  ): Promise<PostResponse[]> {
    const [firstPost] = postDetails;
    const message = await this.deliver(accessToken, firstPost);
    return this.completed(id, accessToken, firstPost.id, message);
  }

  async comment(
    id: string,
    postId: string,
    lastCommentId: string | undefined,
    accessToken: string,
    postDetails: PostDetails[],
    integration: Integration
  ): Promise<PostResponse[]> {
    const [commentPost] = postDetails;
    const replyToId = Number(lastCommentId || postId);
    const message = await this.deliver(accessToken, commentPost, replyToId);
    return this.completed(id, accessToken, commentPost.id, message);
  }

  private async deliver(
    chatId: string,
    message: PostDetails,
    replyToMessageId?: number
  ): Promise<BaleSent | null> {
    try {
      const text = toBaleMarkdown(message.message || '');
      const files = await this.filesFor(message.media || []);
      if (!files.length) {
        return baleBot.sendMessage(chatId, text, {
          ...(replyToMessageId
            ? { reply_to_message_id: replyToMessageId }
            : {}),
        });
      }
      return this.sendFiles(chatId, files, text, replyToMessageId);
    } catch (error: any) {
      const body = error?.response?.body;
      if (error?.code === 'ETELEGRAM' && body?.error_code === 400) {
        const description = (body.description || '').replace(
          'Bad Request: ',
          ''
        );
        throw new BadBody(
          'bale-error',
          JSON.stringify(body),
          Buffer.from(JSON.stringify(body)),
          description === 'failed to get HTTP URL content'
            ? 'Bale could not download your media file, please check the file and try again'
            : description
            ? `Bale rejected the post: ${description}`
            : 'Bale rejected the post'
        );
      }
      throw error;
    }
  }

  private async sendFiles(
    chatId: string,
    files: OutgoingFile[],
    text: string,
    replyToMessageId?: number
  ): Promise<BaleSent | null> {
    let captionLeft = text;
    const takeCaption = () => {
      const caption = captionLeft;
      captionLeft = '';
      return caption;
    };
    let first: BaleSent | null = null;
    const remember = (message?: BaleSent) => {
      if (!first && message?.message_id) {
        first = message;
      }
    };

    let index = 0;
    while (index < files.length) {
      const reply =
        replyToMessageId && !first
          ? { reply_to_message_id: replyToMessageId }
          : {};
      if (files[index].kind === 'document') {
        const caption = takeCaption();
        const sent = await baleBot.sendDocument(
          chatId,
          files[index].media,
          { ...reply, ...(caption ? { caption } : {}) },
          files[index].fileOptions
        );
        remember(sent);
        index += 1;
        continue;
      }

      const batch: OutgoingFile[] = [];
      while (
        index < files.length &&
        files[index].kind !== 'document' &&
        batch.length < albumSize
      ) {
        batch.push(files[index]);
        index += 1;
      }

      if (batch.length === 1) {
        const file = batch[0];
        const caption = takeCaption();
        const options = { ...reply, ...(caption ? { caption } : {}) };
        const sent =
          file.kind === 'video'
            ? await baleBot.sendVideo(
                chatId,
                file.media,
                options,
                file.fileOptions
              )
            : await baleBot.sendPhoto(
                chatId,
                file.media,
                options,
                file.fileOptions
              );
        remember(sent);
        continue;
      }

      const caption = takeCaption();
      // The published types only list a string file id. The library uploads a
      // stream when `fileOptions` is set, which is how a remote file stays
      // under Bale's multipart limits instead of the smaller URL limits.
      const sent = await baleBot.sendMediaGroup(
        chatId,
        batch.map((file, batchIndex) => ({
          type: file.kind,
          media: file.media,
          fileOptions: file.fileOptions,
          ...(caption && batchIndex === 0 ? { caption } : {}),
        })) as any[],
        reply
      );
      remember(sent?.[0]);
    }

    return first;
  }

  private async filesFor(mediaFiles: PostDetails['media']): Promise<OutgoingFile[]> {
    const files: OutgoingFile[] = [];
    for (const media of mediaFiles || []) {
      let mediaUrl = media.path;
      if (mediaStorage === 'local' && mediaUrl.startsWith(frontendURL)) {
        mediaUrl = mediaUrl.replace(frontendURL, '');
      }
      const filename =
        media.path.split('/').pop()?.split('?')[0] || 'file';
      const detected =
        mime.getType(filename) || mime.getType(mediaUrl.split('?')[0]);
      const contentType = detected || 'application/octet-stream';
      const kind = this.fileKind(contentType, detected, media.type);
      const source =
        mediaUrl.indexOf('http') === 0
          ? await this.mediaStream(mediaUrl, 'bale-error')
          : this.localMediaPath(mediaUrl, 'bale-error');
      files.push({
        kind,
        media: source,
        fileOptions: { filename, contentType },
      });
    }
    return files;
  }

  private fileKind(
    contentType: string,
    detected: string | null,
    mediaType: 'image' | 'video'
  ): OutgoingFile['kind'] {
    if (contentType.startsWith('image/') || (!detected && mediaType === 'image')) {
      return 'photo';
    }
    if (contentType.startsWith('video/') || (!detected && mediaType === 'video')) {
      return 'video';
    }
    return 'document';
  }

  private completed(
    channelId: string,
    chatId: string,
    internalId: string,
    message: BaleSent | null
  ): PostResponse[] {
    if (!message?.message_id) {
      return [];
    }
    return [
      {
        id: internalId,
        postId: String(message.message_id),
        releaseURL: this.messageLink(channelId, chatId, message),
        status: 'completed',
      },
    ];
  }

  // Public links are ble.ir/<username>/<message_id>/<date>. Private ones are
  // ble.ir/post/<id>/<message_id>/<date>. `date` is not listed on the Message
  // object, so without it a public chat links to the channel and a private
  // chat has no message URL.
  private messageLink(channelId: string, chatId: string, message: BaleSent) {
    const username =
      channelId && channelId !== 'undefined' && !/^-?\d+$/.test(channelId)
        ? channelId
        : '';
    const dated = typeof message.date === 'number';
    if (username && dated) {
      return `https://ble.ir/${username}/${message.message_id}/${message.date}`;
    }
    if (username) {
      return `https://ble.ir/${username}`;
    }
    if (dated) {
      return `https://ble.ir/post/${chatId}/${message.message_id}/${message.date}`;
    }
    return '';
  }

  private async rememberChat(word: string, chatId: number | string) {
    await ioRedis.set(
      `balePair:${word}`,
      String(chatId),
      'EX',
      pairTtlSeconds
    );
  }

  private async postingRights(chatId: number, type: string) {
    try {
      const botId = (await baleBot.getMe()).id;
      const member = await baleBot.getChatMember(chatId, botId);
      if (member.status === 'creator') {
        return 'ok' as const;
      }
      if (member.status === 'administrator') {
        if (
          type === 'channel' &&
          (member as { can_post_messages?: boolean }).can_post_messages ===
            false
        ) {
          return 'cannot-post' as const;
        }
        return 'ok' as const;
      }
      if (type === 'group' && member.status === 'member') {
        return 'ok' as const;
      }
      return 'not-found' as const;
    } catch (error: any) {
      if (error?.response?.body?.error_code === 400) {
        return 'not-found' as const;
      }
      throw error;
    }
  }
}
