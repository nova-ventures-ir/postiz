// Providers whose required settings are a fixed choice. Destination fields
// (subreddit, board, playlist, channel id) are intentionally absent.
const rotationProviderSettings: Record<string, Record<string, unknown>> = {
  x: { who_can_reply_post: 'everyone' },
  linkedin: {},
  'linkedin-page': {},
  facebook: { post_type: 'post' },
  instagram: { post_type: 'post' },
  'instagram-standalone': { post_type: 'post' },
  threads: {},
  mastodon: {},
  bluesky: {},
  telegram: {},
  bale: {},
  nostr: {},
  vk: {},
  mewe: { postType: 'timeline' },
  gmb: { topicType: 'STANDARD' },
};

export function settingsForProvider(identifier: string) {
  if (!Object.prototype.hasOwnProperty.call(rotationProviderSettings, identifier)) {
    return null;
  }
  return {
    __type: identifier,
    ...rotationProviderSettings[identifier],
  };
}
