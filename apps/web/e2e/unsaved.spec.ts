import { expect, test, type Page } from '@playwright/test';
import { adminSelect, signIn } from './helpers';

// Writing a reply, a talk post or a guide edit asks before the tab closes or reloads (the composer has
// its own test in composer.spec.ts). Nothing here is posted.

/** True when the page would stop a tab close or reload to ask. */
const asks = (page: Page) =>
  page.evaluate(() => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });

test('a half-written reply asks before the tab closes', async ({ page }) => {
  const [t] = await adminSelect<{ id: number; board: { slug: string } }>('threads', 'select=id,board:boards(slug)&order=id&limit=1');
  await signIn(page, 'e2e.student', `/b/${t.board.slug}/${t.id}`);
  await page.getByText('Add a reply…').first().click();
  const box = page.getByRole('textbox', { name: 'Reply' }).first();
  expect(await asks(page)).toBe(false);
  await box.fill('Half a thought');
  await expect.poll(() => asks(page)).toBe(true);
  await box.fill('');
  await expect.poll(() => asks(page)).toBe(false);
});

test('an unsaved guide edit and a half-written talk post ask before the tab closes', async ({ page }) => {
  await signIn(page, 'e2e.student', '/wiki/how-to-get-a-9-cgpa-at-dtu?tab=edit');
  const editor = page.getByRole('article').locator('textarea').first();
  await expect(editor).toBeVisible();
  expect(await asks(page)).toBe(false);
  await editor.fill('A different guide.');
  await expect.poll(() => asks(page)).toBe(true);

  await page.goto('/wiki/how-to-get-a-9-cgpa-at-dtu?tab=talk');
  expect(await asks(page)).toBe(false);
  await page.getByPlaceholder('Start a discussion about this guide…').fill('A question');
  await expect.poll(() => asks(page)).toBe(true);
});
