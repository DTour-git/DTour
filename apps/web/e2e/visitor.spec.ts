import { expect, test } from '@playwright/test';

// Reading is public; anything that writes sends visitors to sign in.
test.describe('visitor', () => {
  test('Today shows the lead story, timeline and boards', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('main').getByText('Today at DTU')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'From the boards' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
  });

  test('Boards and a thread are readable without an account', async ({ page }) => {
    await page.goto('/boards');
    await expect(page.getByRole('heading', { name: 'The Boards' })).toBeVisible();
    await page.goto('/t/1');
    await expect(page).toHaveURL(/\/b\/coe-sem-3\/1$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('DSA end-sem');
  });

  test('malformed profile handles show the not-found page', async ({ page }) => {
    await page.goto('/u/e2e%2Estudent');
    await expect(page.getByRole('heading', { name: '@e2e.student' })).toBeVisible();
    await page.goto('/u/e2e%252Estudent');
    await expect(page.getByRole('heading', { name: 'This page went missing.' })).toBeVisible();
    await expect(page).not.toHaveTitle('@e2e.student · DTour');
    await page.goto('/u/100%25');
    await expect(page.getByRole('heading', { name: 'This page went missing.' })).toBeVisible();
  });

  test('voting as a visitor asks you to sign in', async ({ page }) => {
    await page.goto('/b/coe-sem-3/1');
    await page.getByRole('button', { name: 'Upvote' }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
  });

  test('posting is members-only', async ({ page }) => {
    await page.goto('/new');
    await expect(page).toHaveURL(/\/login\?next=%2Fnew/);
    await expect(page.getByRole('button', { name: /Continue with Google/ })).toBeVisible();
  });

  test('search palette opens with / and ranks matches', async ({ page }) => {
    await page.goto('/boards');
    const dialog = page.getByRole('dialog', { name: 'Search' });
    // The `/` listener attaches on hydration, which can land after `goto` resolves: retry the key until it's heard.
    await expect(async () => {
      await page.keyboard.press('/');
      await expect(dialog).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
    await dialog.getByLabel('Search query').fill('dsa pyq');
    await expect(dialog.getByText(/DSA end-sem/).first()).toBeVisible();
  });
});

test('the typeface is served by DTour itself, not Google Fonts', async ({ page }) => {
  const google: string[] = [];
  page.on('request', (r) => {
    if (/fonts\.(googleapis|gstatic)\.com/.test(r.url())) google.push(r.url());
  });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  const loaded = await page.evaluate(() =>
    [...document.fonts].filter((f) => f.family.includes('sourceSerif4') && f.status === 'loaded').map((f) => `${f.weight} ${f.style}`),
  );
  expect(loaded.length).toBeGreaterThan(0);
  expect(await page.evaluate(() => getComputedStyle(document.body).fontFamily)).toContain('sourceSerif4');
  expect(google).toEqual([]);
});

test('a search that fails says so, and Try again runs it again', async ({ page }) => {
  let fail = true;
  await page.route('**/rest/v1/rpc/search*', (route) => (fail ? route.abort() : route.continue()));
  await page.goto('/boards');
  const dialog = page.getByRole('dialog', { name: 'Search' });
  await expect(async () => {
    await page.keyboard.press('/');
    await expect(dialog).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
  await dialog.getByLabel('Search query').fill('dsa pyq');
  await expect(dialog.getByRole('alert')).toContainText('Couldn’t search right now');
  await expect(dialog.getByText('Nothing matches.')).toHaveCount(0);
  fail = false;
  await dialog.getByText('try again →').click();
  await expect(dialog.getByText(/DSA end-sem/).first()).toBeVisible();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
});
