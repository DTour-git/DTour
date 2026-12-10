import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { appRoute } from './routes';

const isGroup = (name: string) => /^\(.*\)$/.test(name);

/** Every screen under apps/mobile/src/app, as a regex an app route (without its query) must match. */
const screens = (dir: string, prefix = ''): RegExp[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return screens(join(dir, e.name), isGroup(e.name) ? prefix : `${prefix}/${e.name}`);
    const name = e.name.replace(/\.tsx$/, '');
    if (name === '_layout' || name === e.name) return [];
    const seg = name === 'index' ? '' : `/${name}`;
    return [new RegExp(`^${(prefix + seg).replace(/\[[^\]]+\]/g, '[^/]+') || '/'}$`)];
  });
const real = screens(join(__dirname, '../app'));
const isScreen = (href: string) => real.some((re) => re.test(href.split('?')[0]));

/** Every page of the website, as its route pattern (`/b/[slug]/[id]`), from apps/web/src/app. */
const webPages = (dir: string, prefix = ''): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (e.isDirectory()) return webPages(join(dir, e.name), isGroup(e.name) ? prefix : `${prefix}/${e.name}`);
    return e.name === 'page.tsx' ? [prefix || '/'] : [];
  });

// The database stores website routes (search, activity, notifications); the app must map every one.
describe('appRoute', () => {
  it.each([
    ['/', '/'],
    ['/t/12', '/thread/12'],
    ['/b/coe-sem-3/12', '/thread/12'],
    ['/b/academics', '/board/academics'],
    ['/wiki/how-to-get-a-9-cgpa-at-dtu', '/wiki/how-to-get-a-9-cgpa-at-dtu'],
    ['/wiki/how-to-get-a-9-cgpa-at-dtu?tab=talk', '/wiki/how-to-get-a-9-cgpa-at-dtu'],
    ['/library/subject/CO201', '/library/CO201'],
    ['/u/aarav.k', '/u/aarav.k'],
    ['/lounge?room=global', '/lounge?room=global'],
    ['/lounge', '/lounge'],
    ['/kahan-chalein', '/kahan'],
    ['/teams', '/teams'],
    ['/societies', '/societies'],
    ['/library/COE/3', '/library'],
    ['/library', '/library'],
    ['/wiki', '/wiki'],
    ['/boards', '/boards'],
    ['/mod', '/mod'],
    ['/new', '/new'],
    ['/somewhere-unknown', '/'],
    // Handles and slugs as people type them; the website redirects these too.
    ['/u/@Aarav.K', '/u/aarav.k'],
    ['/u/%40aarav.k', '/u/aarav.k'],
    ['/b/COE-SEM-3', '/board/coe-sem-3'],
    ['/b/Academics/12', '/thread/12'],
    ['/wiki/How-To-Get-A-9-CGPA-At-DTU', '/wiki/how-to-get-a-9-cgpa-at-dtu'],
    ['/library/subject/co201', '/library/CO201'],
    ['/u/100%', '/u/100%25'],
  ])('%s → %s', (web, app) => {
    expect(appRoute(web)).toBe(app);
  });

  // Links people write in posts can carry a #section, a query or a trailing slash.
  it.each([
    ['/t/12#r40', '/thread/12'],
    ['/t/12?sort=new', '/thread/12'],
    ['/b/academics/12/', '/thread/12'],
    ['/b/academics#top', '/board/academics'],
    ['/b/academics/', '/board/academics'],
    ['/b/academics?sort=new', '/board/academics'],
    ['/wiki/how-to-get-a-9-cgpa-at-dtu#hostel', '/wiki/how-to-get-a-9-cgpa-at-dtu'],
    ['/library/subject/CO201#notes', '/library/CO201'],
    ['/library/subject/CO201?kind=pyq', '/library/CO201'],
    ['/u/aarav.k#activity', '/u/aarav.k'],
    ['/u/aarav.k?tab=saved', '/u/aarav.k'],
    ['/lounge?room=global#m12', '/lounge?room=global'],
    ['/lounge?x=1&room=placements', '/lounge?room=placements'],
    ['/lounge?room=', '/lounge'],
    ['/lounge#latest', '/lounge'],
    ['/kahan-chalein?tag=chai', '/kahan'],
    ['/teams#open', '/teams'],
    ['/boards/', '/boards'],
    ['/wiki/', '/wiki'],
    ['/new?board=academics', '/new'],
    ['/mod#reports', '/mod'],
  ])('%s → %s (ignores the query and hash)', (web, app) => {
    expect(appRoute(web)).toBe(app);
  });

  // A prefix of a section name is not that section.
  it.each(['/newsletter', '/moderators', '/teamspeak', '/wikipedia', '/boardsx', '/loungeroom', '/libraryfoo', '/b'])(
    '%s → home',
    (web) => {
      expect(appRoute(web)).toBe('/');
    },
  );
});

// Each page of the website, with sample values for its parameters, and the app screen it opens.
// Add a row here when you add a web page (and map it in routes.ts): the test below fails until you do.
const WEB_TO_APP: Record<string, [sample: string, app: string]> = {
  '/': ['/', '/'],
  '/b/[slug]': ['/b/academics', '/board/academics'],
  '/b/[slug]/[id]': ['/b/academics/12', '/thread/12'],
  '/boards': ['/boards', '/boards'],
  '/kahan-chalein': ['/kahan-chalein', '/kahan'],
  '/library': ['/library', '/library'],
  '/library/[branch]/[sem]': ['/library/COE/3', '/library'],
  '/library/subject/[code]': ['/library/subject/CO201', '/library/CO201'],
  '/lounge': ['/lounge', '/lounge'],
  '/mod': ['/mod', '/mod'],
  '/new': ['/new', '/new'],
  '/societies': ['/societies', '/societies'],
  '/t/[id]': ['/t/12', '/thread/12'],
  '/teams': ['/teams', '/teams'],
  '/u/[handle]': ['/u/aarav.k', '/u/aarav.k'],
  '/wiki': ['/wiki', '/wiki'],
  '/wiki/[slug]': ['/wiki/how-to-get-a-9-cgpa-at-dtu', '/wiki/how-to-get-a-9-cgpa-at-dtu'],
};
// Sign-in pages: the app has its own, and the database never stores these routes.
const NOT_STORED = ['/login', '/onboarding'];

describe('every web page has an app screen', () => {
  const pages = webPages(join(__dirname, '../../../web/src/app'));

  it('finds the website pages', () => {
    expect(pages.length).toBeGreaterThan(10);
  });

  it('lists every web page in WEB_TO_APP (or NOT_STORED)', () => {
    expect(pages.filter((p) => !NOT_STORED.includes(p)).sort()).toEqual(Object.keys(WEB_TO_APP).sort());
  });

  it.each(Object.entries(WEB_TO_APP))('%s', (_pattern, [sample, app]) => {
    expect(appRoute(sample)).toBe(app);
    expect(isScreen(app)).toBe(true);
  });
});

// Every route a notification row can carry (the notify() calls in supabase/migrations), and the
// phone push tap uses appRoute() on it. Each must land on a real screen, not the home fallback.
describe('notification routes', () => {
  it.each([
    ['reply / comment / mention / upvote / accepted', '/t/12', '/thread/12'],
    ['thread mention in a board URL', '/b/academics/12', '/thread/12'],
    ['lounge mention', '/lounge?room=placements', '/lounge?room=placements'],
    ['team request (sent and reviewed)', '/teams', '/teams'],
    ['wiki review (guide or edit)', '/wiki/how-to-get-a-9-cgpa-at-dtu', '/wiki/how-to-get-a-9-cgpa-at-dtu'],
    ['badge earned', '/u/aarav.k', '/u/aarav.k'],
    ['event reminder', '/societies', '/societies'],
  ])('%s: %s', (_kind, web, app) => {
    const href = appRoute(web) as string;
    expect(href).toBe(app);
    expect(isScreen(href)).toBe(true);
  });
});
