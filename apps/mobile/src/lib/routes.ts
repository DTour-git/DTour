import type { Href } from 'expo-router';

/** Map the web routes stored in the DB (search, activity feed) to app routes. */
export function appRoute(web: string): Href {
  // Only the path picks the screen: a `#section` or `?tab=` from a user-written link must not end up
  // inside a slug or handle. The Lounge room is the one query value the app keeps.
  const [, path = '', query = ''] = /^([^?#]*)(?:\?([^#]*))?/.exec(web) ?? [];
  const m = (re: RegExp) => path.match(re);
  // Whole segments only, so `/newsletter` is not the composer and `/moderators` is not the mod queue.
  const under = (...bases: string[]) => bases.some((b) => path === b || path.startsWith(`${b}/`));
  let r;
  if ((r = m(/^\/t\/(\d+)/)) || (r = m(/^\/b\/[^/]+\/(\d+)/))) return `/thread/${r[1]}` as Href;
  if ((r = m(/^\/b\/([^/]+)/))) return `/board/${r[1]}` as Href;
  if ((r = m(/^\/wiki\/([^/]+)/))) return `/wiki/${r[1]}` as Href;
  if ((r = m(/^\/library\/subject\/([^/]+)/))) return `/library/${r[1]}` as Href;
  if ((r = m(/^\/u\/([^/]+)/))) return `/u/${r[1]}` as Href;
  if (under('/lounge')) {
    const room = /(?:^|&)room=([^&]+)/.exec(query)?.[1];
    return (room ? `/lounge?room=${room}` : '/lounge') as Href;
  }
  if (under('/kahan-chalein', '/kahan')) return '/kahan' as Href;
  if (under('/teams')) return '/teams' as Href;
  if (under('/societies')) return '/societies' as Href;
  if (under('/library')) return '/library' as Href;
  if (under('/wiki')) return '/wiki' as Href;
  if (under('/boards')) return '/boards' as Href;
  if (under('/mod')) return '/mod' as Href;
  if (under('/new')) return '/new' as Href;
  return '/' as Href;
}
