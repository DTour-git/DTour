import { expect, test } from '@playwright/test';
import { devAdmin, signIn } from './helpers';

// The e2e.student fixture (supabase/dev/fixtures.sql); afterAll puts it back.
const STUDENT_ID = '00000000-0000-4000-8000-00000000e2e1';
const FIXTURE = { bio: 'Automated test account.', open_to_teams: false, skills: [] as string[] };

async function setProfile(fields: object) {
  const res = await fetch(`${devAdmin.url}/rest/v1/profiles?id=eq.${STUDENT_ID}`, {
    method: 'PATCH',
    headers: { ...devAdmin.headers, Prefer: 'return=minimal' },
    body: JSON.stringify(fields),
  });
  if (!res.ok) throw new Error(`Profile update failed: ${res.status} ${await res.text()}`);
}

test.beforeEach(() => setProfile(FIXTURE));
test.afterAll(() => setProfile(FIXTURE));

test.describe('profile', () => {
  test('a student can edit their bio', async ({ page }) => {
    const bio = `e2e bio ${Date.now()}`;
    await signIn(page, 'e2e.student', '/u/e2e.student');
    await page.getByRole('button', { name: 'Edit profile' }).click();
    await page.getByPlaceholder('Bio').fill(bio);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(bio)).toBeVisible();

    await page.reload();
    await expect(page.getByText(bio)).toBeVisible();
  });

  test('visitors see "Open to teams" only once the student opts in', async ({ page, browser }) => {
    const skill = `e2e-skill-${Date.now()}`;
    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto('/u/e2e.student');
    await expect(visitor.getByText(FIXTURE.bio)).toBeVisible();
    await expect(visitor.getByRole('heading', { name: 'Open to teams' })).toHaveCount(0);

    await signIn(page, 'e2e.student', '/u/e2e.student');
    const toggle = page.getByRole('button', { name: 'Open to teams' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await page.getByPlaceholder('+ add skill').fill(skill);
    await page.getByPlaceholder('+ add skill').press('Enter');
    await expect(page.getByRole('button', { name: `Remove ${skill}` })).toBeVisible();

    // The writes are fire-and-forget; poll the visitor's view until they land.
    await expect(async () => {
      await visitor.reload();
      await expect(visitor.getByRole('heading', { name: 'Open to teams' })).toBeVisible({ timeout: 1000 });
      await expect(visitor.getByText(skill, { exact: true })).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 15_000 });
    await visitor.context().close();
  });
});
