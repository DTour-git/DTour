import { expect, test } from '@playwright/test';
import { adminSelect, devAdmin, signIn } from './helpers';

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
