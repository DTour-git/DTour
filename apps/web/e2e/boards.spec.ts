import { expect, test } from '@playwright/test';
import { FEED_MAX, PAGE_SIZE } from '@dtour/shared';
import { adminInsert, adminSelect, cleanup, devAdmin, signIn } from './helpers';

const STUDENT = '00000000-0000-4000-8000-00000000e2e1';

async function setBoardsSeenAt(at: string) {
  const res = await fetch(`${devAdmin.url}/rest/v1/profiles?id=eq.${STUDENT}`, {
    method: 'PATCH',
    headers: { ...devAdmin.headers, Prefer: 'return=minimal' },
    body: JSON.stringify({ boards_seen_at: at }),
  });
  if (!res.ok) throw new Error(`Profile update failed: ${res.status} ${await res.text()}`);
}

test('the Boards index shows what is new since the last visit, then records the visit', async ({ page }) => {
  await setBoardsSeenAt('2000-01-01T00:00:00Z');
  const before = Date.now();
  await signIn(page, 'e2e.student', '/boards');
  await expect(page.getByText(/^\d+ new$/).first()).toBeVisible();

  // The visit is written after the page is sent; wait for it to land.
  await expect(async () => {
    const [p] = await adminSelect<{ boards_seen_at: string }>('profiles', `id=eq.${STUDENT}&select=boards_seen_at`);
    expect(new Date(p.boards_seen_at).getTime()).toBeGreaterThanOrEqual(before - 5_000);
  }).toPass({ timeout: 10_000 });

  await page.reload();
  await expect(page.getByRole('heading', { name: 'The Boards', level: 1 })).toBeVisible();
  await expect(page.getByText(/^\d+ new$/)).toHaveCount(0);
});

test('a board with more threads than the list shows stops offering Load more at the end', async ({ page }) => {
  const marker = `e2e feed cap ${Date.now()}`;
  const [board] = await adminSelect<{ id: string }>('boards', 'slug=eq.coe-sem-3&select=id');
  await adminInsert(
    'threads',
    Array.from({ length: FEED_MAX + 1 }, (_, i) => ({
      board_id: board.id,
      author_id: '00000000-0000-4000-8000-00000000e2e1',
      title: `${marker} ${i}`,
      is_demo: false,
    })),
  );
  try {
    await page.goto(`/b/coe-sem-3?tab=new&n=${FEED_MAX - PAGE_SIZE}`);
    await expect(page.getByRole('link', { name: 'Load more threads' })).toBeVisible();
    // At the cap, a link would load the same 400 again: the page says where the list ends instead.
    await page.goto(`/b/coe-sem-3?tab=new&n=${FEED_MAX}`);
    await expect(page.getByText('That’s as far back as this list goes.', { exact: false })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Load more threads' })).toHaveCount(0);
  } finally {
    await cleanup('threads', `title=like.${encodeURIComponent(`${marker}*`)}`);
  }
});
