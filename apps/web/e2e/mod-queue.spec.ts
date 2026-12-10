import { expect, test } from '@playwright/test';
import { adminInsert, adminSelect, cleanup, signIn } from './helpers';

// A moderator's decision is saved once: the item's buttons are off while it's in flight.
const summary = `e2e mod busy ${Date.now()}`;

test.afterAll(() => cleanup('wiki_revisions', `summary=eq.${encodeURIComponent(summary)}`));

test('a review decision can’t be clicked twice while it saves', async ({ page }) => {
  const [article] = await adminSelect<{ id: number }>('wiki_articles', 'status=eq.published&select=id&order=id&limit=1');
  await adminInsert('wiki_revisions', {
    article_id: article.id,
    editor_id: '00000000-0000-4000-8000-00000000e2e1',
    body: 'A suggested edit.',
    summary,
    status: 'suggested',
  });
  await signIn(page, 'e2e.moderator', '/mod');
  const item = page.locator('.row-rule').filter({ hasText: summary });
  const reject = item.getByRole('button', { name: 'Reject' });
  const approve = item.getByRole('button', { name: 'Approve' });

  // Hold the review request so the in-flight state can be seen.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  let calls = 0;
  await page.route('**/rest/v1/rpc/review_wiki_revision', async (route) => {
    calls++;
    await held;
    await route.continue();
  });
  await reject.click();
  await expect(reject).toBeDisabled();
  await expect(approve).toBeDisabled();
  await approve.click({ force: true });
  release();
  await expect(page.getByText('Rejected — the author has been notified.')).toBeVisible();
  expect(calls).toBe(1);
});
