import { expect, test, type Page } from '@playwright/test';
import { devAdmin, signIn } from './helpers';

// Structural accessibility checks on the main pages (seed data): one h1, no skipped heading
// levels, a name for every control and field, alt text on every image, and the landmarks.
// Colour contrast isn't checked here: some Broadsheet tokens fall short and are a design call.
const PAGES = [
  '/',
  '/boards',
  '/b/coe-sem-3',
  '/b/coe-sem-3/1',
  '/b/food-hangouts/9',
  '/wiki',
  '/wiki/the-week-before-end-sems',
  '/library',
  '/library/coe/3',
  '/library/subject/CO201',
  '/societies',
  '/teams',
  '/kahan-chalein',
  '/lounge',
  '/u/priya.s',
  '/login',
];

interface Report {
  h1: string[];
  skips: string[];
  unnamed: string[];
  unlabelled: string[];
  noAlt: string[];
  main: number;
}

/** Reads the page's outline and finds controls with no accessible name (a simplified accname). */
function audit(page: Page): Promise<Report> {
  return page.evaluate(() => {
    const shown = (el: Element) => el.getClientRects().length > 0 && !el.closest('[aria-hidden="true"], [hidden], [inert]');
    const snip = (el: Element) => el.outerHTML.slice(0, 140);
    const name = (el: Element): string => {
      const by = el.getAttribute('aria-labelledby');
      if (by)
        return by
          .split(/\s+/)
          .map((id) => document.getElementById(id)?.textContent ?? '')
          .join(' ')
          .trim();
      const aria = el.getAttribute('aria-label')?.trim();
      if (aria) return aria;
      const labels = (el as HTMLInputElement).labels;
      if (labels?.length)
        return [...labels]
          .map((l) => l.textContent ?? '')
          .join(' ')
          .trim();
      const copy = el.cloneNode(true) as Element;
      copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove());
      const alts = [...el.querySelectorAll('img[alt]')].map((i) => i.getAttribute('alt')).join(' ');
      return (copy.textContent ?? '').trim() || alts.trim() || el.getAttribute('title')?.trim() || '';
    };

    const headings = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(shown);
    const skips: string[] = [];
    let prev = 0;
    for (const h of headings) {
      const level = Number(h.tagName[1]);
      if (prev && level > prev + 1) skips.push(`h${prev} → h${level} "${h.textContent?.trim()}"`);
      prev = level;
    }
    const controls = 'button, a[href], [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"]';
    return {
      h1: headings.filter((h) => h.tagName === 'H1').map((h) => h.textContent?.trim() ?? ''),
      skips,
      unnamed: [...document.querySelectorAll(controls)].filter((e) => shown(e) && !name(e)).map(snip),
      // Placeholders aren't labels: they vanish as soon as you type.
      unlabelled: [...document.querySelectorAll('input:not([type="hidden"]), select, textarea')]
        .filter((e) => shown(e) && !name(e))
        .map(snip),
      noAlt: [...document.querySelectorAll('img:not([alt])')].map(snip),
      main: document.querySelectorAll('main').length,
    };
  });
}

async function check(page: Page, path: string) {
  await page.goto(path);
  await page.waitForLoadState('networkidle');
  const r = await audit(page);
  expect(r.h1, `${path}: exactly one h1`).toHaveLength(1);
  expect(r.skips, `${path}: heading levels go down one at a time`).toEqual([]);
  expect(r.unnamed, `${path}: every button and link has a name`).toEqual([]);
  expect(r.unlabelled, `${path}: every field has a label`).toEqual([]);
  expect(r.noAlt, `${path}: every image has alt text`).toEqual([]);
  expect(r.main, `${path}: one main landmark`).toBe(1);
}

test.describe('accessibility', () => {
  test('main pages have a sound outline and named controls (visitor)', async ({ page }) => {
    for (const path of PAGES) await check(page, path);
    await page.goto('/');
    await expect(page.getByRole('banner')).toHaveCount(1);
    await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible();
  });

  test('main pages have a sound outline and named controls (member)', async ({ page }) => {
    await signIn(page);
    for (const path of PAGES.filter((p) => p !== '/login')) await check(page, path);
    // Pages only a member sees: their own profile's private tabs and the composer in each post type.
    for (const path of [
      '/u/e2e.student',
      '/u/e2e.student?tab=saved',
      '/u/e2e.student?tab=drafts',
      '/new',
      '/new?type=question',
      '/new?type=poll',
      '/new?type=team',
      '/new?type=event',
      '/new?type=article',
    ])
      await check(page, path);
  });

  test('the moderation page has a sound outline and named controls (moderator)', async ({ page }) => {
    await signIn(page, 'e2e.moderator', '/mod');
    await check(page, '/mod');
  });

  test('the not-found pages have a sound outline (visitor)', async ({ page }) => {
    // Inside the site's frame (a missing guide), and the standalone one (a path no route matches).
    await check(page, '/wiki/no-such-guide');
    await check(page, '/no-such-page');
  });

  test('onboarding has a sound outline and named controls (new member)', async ({ page }) => {
    // A brand-new account, so the form is what it would see; deleted afterwards.
    const email = `e2ea11y${Date.now() % 1e8}_2k23co123@dtu.ac.in`;
    const res = await fetch(`${devAdmin.url}/auth/v1/admin/users`, {
      method: 'POST',
      headers: devAdmin.headers,
      body: JSON.stringify({ email, email_confirm: true }),
    });
    const { id } = await res.json();
    try {
      await signIn(page, email, '/onboarding');
      await check(page, '/onboarding');
    } finally {
      await fetch(`${devAdmin.url}/auth/v1/admin/users/${id}`, { method: 'DELETE', headers: devAdmin.headers });
    }
  });

  test('the skip link is the first Tab stop and jumps to the content', async ({ page }) => {
    await page.goto('/boards');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
  });
});
