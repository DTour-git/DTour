import { expect, test, type Page } from '@playwright/test';

// Missing records render the not-found page inside the site shell, never a 500.
const MISSING = 'This page went missing.';

async function expectNotFound(page: Page, path: string) {
  const res = await page.goto(path);
  expect(res?.status(), path).toBeLessThan(500);
  await expect(page.getByRole('heading', { name: MISSING }), path).toBeVisible();
  await expect(page, path).toHaveTitle('Page not found · DTour');
  // Inside the shell: the main site's section nav is still there.
  await expect(page.getByRole('link', { name: 'Browse the boards' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible();
}

test.describe('not found', () => {
  test('unknown thread ids', async ({ page }) => {
    for (const path of [
      '/b/coe-sem-3/999999999',
      '/b/coe-sem-3/not-a-number',
      '/b/coe-sem-3/99999999999999999999',
      '/t/999999999',
      '/t/abc',
    ])
      await expectNotFound(page, path);
  });

  test('unknown board, guide, subject, library branch and handle', async ({ page }) => {
    for (const path of [
      '/b/no-such-board-e2e',
      '/wiki/no-such-guide-e2e',
      '/library/subject/ZZ999',
      '/library/NOPE/3',
      '/u/no_such_handle_e2e',
    ])
      await expectNotFound(page, path);
  });

  test('known records still render', async ({ page }) => {
    await page.goto('/b/coe-sem-3/1');
    await expect(page.getByRole('heading', { name: MISSING })).toHaveCount(0);
    await page.goto('/t/1');
    await expect(page).toHaveURL(/\/b\/[\w-]+\/1$/);
    await page.goto('/library/COE/3');
    await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible();
    await page.goto('/library/FY/1');
    await expect(page.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible();
  });

  test('unknown top-level URLs get a 404 page', async ({ page }) => {
    const res = await page.goto('/no-such-page-e2e');
    expect(res?.status()).toBe(404);
    await expect(page.getByRole('heading', { name: MISSING })).toBeVisible();
  });
});
