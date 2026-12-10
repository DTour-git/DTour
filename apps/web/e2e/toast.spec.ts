import { expect, test } from '@playwright/test';
import { adminSelect } from './helpers';

// Toasts: announced by an always-present live region, and a newer toast isn't cut short by an older one's timer.
test('a toast is announced, and a second one stays its full time', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.clock.install();
  const [t] = await adminSelect<{ id: number; board: { slug: string } }>('threads', 'select=id,board:boards(slug)&order=id&limit=1');
  await page.goto(`/b/${t.board.slug}/${t.id}`);
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { value: undefined })); // the copy-link path

  const live = page.locator('[role="status"][aria-live="polite"]');
  await expect(live).toHaveCount(1); // there before any message, so the first one is read out
  await expect(live).toHaveText('');

  const share = page.getByRole('button', { name: 'Share' }).first();
  await share.click();
  await expect(live).toHaveText('Link copied.');
  await page.clock.runFor(2000);
  await share.click(); // a second toast, 2 s into the first one's 2.6 s
  await page.clock.runFor(1000); // past the first toast's timer
  await expect(live).toHaveText('Link copied.');
  await page.clock.runFor(2000); // past the second one's
  await expect(live).toHaveText('');
});
