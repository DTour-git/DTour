import { expect, test } from '@playwright/test';
import { adminInsert, adminSelect, cleanup, devAdmin, signIn } from './helpers';

// #16: robots.txt, the sitemap and link-preview metadata.
const stamp = Date.now();
const published = `e2e-seo-published-${stamp}`;
const pending = `e2e-seo-pending-${stamp}`;
const threadTitle = `e2e seo thread ${stamp}`;

test.afterAll(async () => {
  await cleanup('wiki_articles', `slug=like.${encodeURIComponent('e2e-seo-%')}`);
  await cleanup('threads', `title=eq.${encodeURIComponent(threadTitle)}`);
});

test('robots.txt blocks private pages and points at the sitemap', async ({ request }) => {
  const text = await (await request.get('/robots.txt')).text();
  for (const path of ['/new', '/onboarding', '/mod', '/login', '/auth/']) expect(text).toContain(`Disallow: ${path}`);
  expect(text).toMatch(/Sitemap: \S+\/sitemap\.xml/);
});

test('the sitemap lists public content, not pending or demo content', async ({ request }) => {
  // The seed threads are all demo content, so a thread URL in the sitemap can only come from this one.
  const boards = await fetch(`${process.env.DEV_SUPABASE_URL}/rest/v1/boards?slug=eq.campus-buzz&select=id`, {
    headers: { apikey: process.env.DEV_SUPABASE_PUBLISHABLE_KEY! },
  });
  const [{ id: boardId }] = await boards.json();
  await adminInsert('threads', {
    board_id: boardId,
    author_id: '00000000-0000-4000-8000-00000000e2e1',
    title: threadTitle,
    is_demo: false,
  });
  await adminInsert('wiki_articles', [
    { slug: published, title: 'E2E SEO published', status: 'published' },
    { slug: pending, title: 'E2E SEO pending', status: 'pending' },
  ]);
  const xml = await (await request.get('/sitemap.xml')).text();
  expect(xml).toContain(`/wiki/${published}</loc>`);
  expect(xml).toContain('/library/subject/CO201</loc>');
  // The library's shelves that have subjects, but not /library itself, which only redirects.
  const shelves = await adminSelect<{ branch_code: string; semester: number }>('subjects', 'select=branch_code,semester');
  for (const { branch_code, semester } of shelves) expect(xml).toContain(`/library/${branch_code}/${semester}</loc>`);
  expect(xml).not.toContain('/library</loc>');
  expect(xml).toContain('/b/coe-sem-3</loc>');
  for (const section of ['/teams', '/kahan-chalein', '/societies']) expect(xml).toContain(`${section}</loc>`);
  expect(xml).toMatch(/\/b\/campus-buzz\/\d+<\/loc>/);
  expect(xml).not.toContain(pending);
  expect(xml).not.toContain('/b/coe-sem-3/1</loc>'); // demo thread
});

test('a thread has a share card and demo content is not indexed', async ({ page, request }) => {
  await page.goto('/b/coe-sem-3/1');
  const meta = (selector: string) => page.locator(selector).getAttribute('content');
  expect(await meta('meta[property="og:title"]')).toContain('DSA end-sem');
  expect(await meta('meta[name="twitter:card"]')).toBe('summary_large_image');
  expect(await meta('meta[name="robots"]')).toContain('noindex');

  // The image address is built from NEXT_PUBLIC_SITE_URL; request its path from the server under test.
  const image = new URL((await meta('meta[property="og:image"]'))!);
  const res = await request.get(image.pathname + image.search);
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('image/png');
});

// Every page has its own title in one pattern ("Specific · Section · DTour"), and dynamic pages a
// description from their content.
test('each page has a specific title and description', async ({ page }) => {
  const head = async (path: string) => {
    await page.goto(path);
    return { title: await page.title(), description: await page.locator('meta[name="description"]').getAttribute('content') };
  };
  const pages: [string, string][] = [
    ['/', 'DTour — The campus, all in one place.'],
    ['/boards', 'The Boards · DTour'],
    ['/wiki', 'The Wiki · DTour'],
    ['/societies', 'Society board · DTour'],
    ['/teams', 'Team Up · DTour'],
    ['/kahan-chalein', 'Kahan chalein? · DTour'],
    ['/lounge', 'The Lounge · DTour'],
    ['/login', 'Sign in · DTour'],
    ['/library/COE/3', 'COE · Sem 3 · Library · DTour'],
  ];
  for (const [path, title] of pages) expect((await head(path)).title, path).toBe(title);

  const board = await head('/b/coe-sem-3');
  expect(board.title).toBe('COE · 3rd semester · Boards · DTour');
  expect(board.description).toBeTruthy();

  const thread = await head('/b/coe-sem-3/1');
  expect(thread.title).toBe('DSA end-sem: which units actually matter? Six years of PYQs inside · COE · 3rd semester · DTour');
  expect(thread.description).toContain('Trees and graphs are roughly 45% of marks');

  const subject = await head('/library/subject/CO201');
  expect(subject.title).toBe('CO201 Data Structures · Library · DTour');
  expect(subject.description).toContain('Data Structures (CO201)');

  const profile = await head('/u/aarav.k');
  expect(profile.title).toBe('@aarav.k · DTour');
  expect(profile.description).toContain('Learning backend');

  // A missing profile (a deleted account, or a handle nobody has) says nothing about the handle.
  expect((await head(`/u/e2e-seo-nobody-${stamp}`)).title).toBe('Page not found · DTour');
});

test('a guide shows its title only once it is published', async ({ page }) => {
  const live = `e2e-seo-live-${stamp}`;
  const waiting = `e2e-seo-waiting-${stamp}`;
  await adminInsert('wiki_articles', [
    { slug: live, title: 'E2E SEO live', dek: 'E2E SEO live dek', status: 'published' },
    { slug: waiting, title: 'E2E SEO waiting', dek: 'E2E SEO waiting dek', status: 'pending' },
  ]);
  await page.goto(`/wiki/${live}`);
  expect(await page.title()).toBe('E2E SEO live · The Wiki · DTour');
  expect(await page.locator('meta[name="description"]').getAttribute('content')).toBe('E2E SEO live dek');

  // Visitors can't see a pending guide, so its title and dek stay out of the page head too.
  await page.goto(`/wiki/${waiting}`);
  expect(await page.title()).toBe('Page not found · DTour');
  expect(await page.content()).not.toContain('E2E SEO waiting');
});

test('a thread page links a share image that renders, and an unknown thread gets the default card', async ({ page, request }) => {
  // Thread 3 is in the demo seed. Next adds a hash to the image route, so take it from the page head.
  await page.goto('/b/campus-buzz/3');
  const image = await page.locator('meta[property="og:image"]').first().getAttribute('content');
  expect(image).toMatch(/\/b\/campus-buzz\/3\/opengraph-image/);
  const path = new URL(image!).pathname;
  for (const url of [path, path.replace('/3/', '/999999999/')]) {
    const res = await request.get(url);
    expect(res.status(), url).toBe(200);
    expect(res.headers()['content-type'], url).toBe('image/png');
    expect((await res.body()).length, url).toBeGreaterThan(1000);
  }
});

test('a guide without a cover shares a card with its title; one with a cover shares the cover', async ({ page, request }) => {
  const slug = `e2e-seo-card-${stamp}`;
  const covered = `e2e-seo-cover-${stamp}`;
  const cover = `${process.env.DEV_SUPABASE_URL}/storage/v1/object/public/media/00000000-0000-4000-8000-00000000e2e1/cover.jpg`;
  await adminInsert('wiki_articles', [
    { slug, title: 'E2E SEO share card', status: 'published', is_demo: false, cover_path: null },
    { slug: covered, title: 'E2E SEO covered', status: 'published', is_demo: false, cover_path: cover },
  ]);

  await page.goto(`/wiki/${slug}`);
  const og = (await page.locator('meta[property="og:image"]').first().getAttribute('content'))!;
  expect(og).toMatch(new RegExp(`/wiki/${slug}/share-image$`));
  expect(await page.locator('meta[property="og:image:alt"]').first().getAttribute('content')).toBe('E2E SEO share card');
  const res = await request.get(new URL(og).pathname);
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('image/png');
  expect(res.headers()['cache-control']).toContain('max-age=3600');

  await page.goto(`/wiki/${covered}`);
  expect(await page.locator('meta[property="og:image"]').first().getAttribute('content')).toBe(cover);

  // An unknown guide still gets an image (the site card), never an error.
  const missing = await request.get('/wiki/no-such-guide-e2e/share-image');
  expect(missing.status()).toBe(200);
  expect(missing.headers()['content-type']).toContain('image/png');
});

/** The parts of a JSON-LD node these tests read. */
interface Node {
  '@type': string;
  mainEntity: Node;
  acceptedAnswer: Node;
  author: Node;
  name: string;
  headline: string;
  text: string;
  url: string;
  answerCount: number;
}

/** The JSON-LD on a page, parsed. */
async function structuredData(page: import('@playwright/test').Page) {
  const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
  return scripts.map((s) => JSON.parse(s) as Node);
}

test('a question thread carries Q&A structured data with its accepted answer', async ({ page }) => {
  await page.goto('/b/coe-sem-3/1?sort=newest');
  const [qa] = await structuredData(page);
  expect(qa['@type']).toBe('QAPage');
  const q = qa.mainEntity;
  expect(q['@type']).toBe('Question');
  expect(q.name).toBe(await page.getByRole('heading', { level: 1 }).textContent());
  expect(q.url).toMatch(/\/b\/coe-sem-3\/1$/);
  expect(q.acceptedAnswer['@type']).toBe('Answer');
  expect(q.acceptedAnswer.text.length).toBeGreaterThan(0);
  expect(q.answerCount).toBeGreaterThan(0);
});

test('a poll thread is a discussion, and a wiki guide an article', async ({ page }) => {
  await page.goto('/b/food-hangouts/9');
  const [post] = await structuredData(page);
  expect(post['@type']).toBe('DiscussionForumPosting');
  expect(post.headline).toBe(await page.getByRole('heading', { level: 1 }).textContent());
  expect(post.author.url).toMatch(/\/u\/[^/]+$/);

  await page.goto('/wiki/the-week-before-end-sems');
  const [article] = await structuredData(page);
  expect(article).toMatchObject({ '@type': 'Article', publisher: { name: 'DTour' } });
  expect(article.url).toMatch(/\/wiki\/the-week-before-end-sems$/);

  // Not on the guide's other tabs.
  await page.goto('/wiki/the-week-before-end-sems?tab=talk');
  expect(await structuredData(page)).toEqual([]);
});

test('pages ask the browser to open the Supabase connection early', async ({ request }) => {
  const link = (await request.get('/')).headers()['link'] ?? '';
  const origin = new URL(devAdmin.url!).origin;
  // Once for photos (no CORS) and once for the client's requests (CORS), which use separate connections.
  expect(link).toContain(`<${origin}>; rel=preconnect,`);
  expect(link).toContain(`<${origin}>; rel=preconnect; crossorigin`);
});

test('mixed-case and @ addresses redirect to the page, keeping the query', async ({ page }) => {
  for (const [from, to] of [
    ['/u/@E2E.Student', '/u/e2e.student'],
    ['/u/%40e2e.student?tab=threads', '/u/e2e.student?tab=threads'],
    ['/b/Academics?tab=new', '/b/academics?tab=new'],
    ['/wiki/Fresher-Survival-Guide-First-30-Days', '/wiki/fresher-survival-guide-first-30-days'],
  ]) {
    await page.goto(from);
    // The page streams behind its loading screen, so the redirect lands on the client.
    await expect(page, from).toHaveURL((u) => u.pathname + u.search === to);
    await expect(page.getByText('This page went missing.')).toHaveCount(0);
  }
});

test('a link with a broken %-escape gets the not-found page, not a server error', async ({ page, request }) => {
  for (const path of ['/wiki/%E0%A4', '/u/%ZZ', '/b/coe-sem-3/%E0%A4', '/library/subject/%E0%A4', '/t/%E0%A4']) {
    expect((await request.get(path)).status(), path).toBe(404);
  }
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto('/wiki/%E0%A4');
  await expect(page.getByText('This page went missing.')).toBeVisible();
  // Its scripts still carry the nonce (no CSP errors below), and its way out works.
  await page.getByRole('main').getByRole('link').first().click();
  await expect(page).toHaveURL('/');
  expect(errors.filter((e) => /Content Security Policy/.test(e))).toEqual([]);
});

test('each indexable page names its one address, whatever variant was asked for', async ({ page }) => {
  const [t] = await adminSelect<{ id: number; board: { slug: string } }>('threads', 'select=id,board:boards(slug)&order=id&limit=1');
  for (const [from, to] of [
    ['/', '/'],
    ['/boards', '/boards'],
    ['/wiki', '/wiki'],
    ['/teams', '/teams'],
    ['/societies', '/societies'],
    ['/kahan-chalein', '/kahan-chalein'],
    ['/b/academics?tab=new&n=60', '/b/academics'],
    [`/b/${t.board.slug}/${t.id}?sort=newest`, `/b/${t.board.slug}/${t.id}`],
    ['/wiki/fresher-survival-guide-first-30-days?tab=talk', '/wiki/fresher-survival-guide-first-30-days'],
    ['/u/e2e.student?tab=threads', '/u/e2e.student'],
    ['/library/coe/3', '/library/COE/3'],
    ['/library/subject/co201', '/library/subject/CO201'],
  ]) {
    await page.goto(from);
    const href = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(href && new URL(href).pathname, from).toBe(to);
  }
});

test('a thread at the wrong board address redirects to its own, keeping the sort', async ({ page }) => {
  const [t] = await adminSelect<{ id: number; board: { slug: string } }>('threads', 'select=id,board:boards(slug)&order=id&limit=1');
  await page.goto(`/b/not-its-board/${t.id}?sort=newest`);
  // Behind the loading screen, so the redirect lands on the client.
  await expect(page).toHaveURL((u) => u.pathname + u.search === `/b/${t.board.slug}/${t.id}?sort=newest`);
});

test('short links, the Library and wrong-case URLs are real redirects, not meta refreshes', async ({ request, page }) => {
  // A page's own redirect() reached a full page load as a 200 with a one-second meta refresh, which
  // link previews don't follow: a shared /t/123 previewed as plain "DTour".
  const [t] = await adminSelect<{ id: number; board: { slug: string } }>('threads', 'select=id,board:boards(slug)&order=id&limit=1');
  const go = (url: string) => request.get(url, { maxRedirects: 0 });
  let r = await go(`/t/${t.id}?from=share`);
  expect(r.status()).toBe(307);
  expect(new URL(r.headers().location, 'http://x').pathname + new URL(r.headers().location, 'http://x').search).toBe(
    `/b/${t.board.slug}/${t.id}?from=share`,
  );

  r = await go(`/b/${t.board.slug.toUpperCase()}/${t.id}`);
  expect(r.status()).toBe(308);
  expect(new URL(r.headers().location, 'http://x').pathname).toBe(`/b/${t.board.slug}/${t.id}`);
  r = await go('/u/@E2E.Student');
  expect(r.status()).toBe(308);
  expect(new URL(r.headers().location, 'http://x').pathname).toBe('/u/e2e.student');

  r = await go('/library');
  expect(r.status()).toBe(307);
  expect(new URL(r.headers().location, 'http://x').pathname).toBe('/library/COE/1');

  // A member lands on their own branch and semester, and a short link still opens in the browser.
  await signIn(page, 'e2e.student', `/t/${t.id}`);
  await expect(page).toHaveURL(new RegExp(`/b/${t.board.slug}/${t.id}$`));
  const [p] = await adminSelect<{ branch_code: string; semester: number }>(
    'profiles',
    'id=eq.00000000-0000-4000-8000-00000000e2e1&select=branch_code,semester',
  );
  r = await page.request.get('/library', { maxRedirects: 0 });
  expect(r.status()).toBe(307);
  expect(new URL(r.headers().location, 'http://x').pathname).toBe(`/library/${p.branch_code}/${p.semester}`);
});
