import { embedEndedPage } from '@gitroom/helpers/embed/embed.sso';

export function GET() {
  return new Response(embedEndedPage(), {
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}
