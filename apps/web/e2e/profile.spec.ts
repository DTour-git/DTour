import { expect, test } from '@playwright/test';
import { devAdmin, signIn } from './helpers';

// The e2e.student fixture (supabase/dev/fixtures.sql); afterAll puts it back.
const STUDENT_ID = '00000000-0000-4000-8000-00000000e2e1';
const FIXTURE = { bio: 'Automated test account.', open_to_teams: false, skills: [] as string[], github: null, linkedin: null };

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

  test('a double click on Save saves the profile once', async ({ page }) => {
    const bio = `e2e bio once ${Date.now()}`;
    await signIn(page, 'e2e.student', '/u/e2e.student');
    // Hold the save, so the second click lands while the first is still in flight.
    let patches = 0;
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    await page.route('**/rest/v1/profiles*', async (route) => {
      if (route.request().method() !== 'PATCH') return route.continue();
      patches++;
      await held;
      await route.continue();
    });
    await page.getByRole('button', { name: 'Edit profile' }).click();
    await page.getByPlaceholder('Bio').fill(bio);
    await page.getByRole('button', { name: 'Save', exact: true }).dblclick();
    await expect.poll(() => patches).toBe(1);
    await expect(page.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    release();
    await expect(page.getByText(bio)).toBeVisible();
    expect(patches).toBe(1);
  });

  test('pasted GitHub and LinkedIn URLs are saved as the name, and link to the right page', async ({ page }) => {
    await signIn(page, 'e2e.student', '/u/e2e.student');
    await page.getByRole('button', { name: 'Edit profile' }).click();
    await page.getByLabel('GitHub username').fill('not a name');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('That doesn’t look like a GitHub username.')).toBeVisible();

    await page.getByLabel('GitHub username').fill('https://github.com/e2e-student/dtour');
    await page.getByLabel('LinkedIn username').fill('https://www.linkedin.com/in/e2e-student/?utm_source=share');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('link', { name: 'e2e-student' })).toHaveAttribute('href', 'https://github.com/e2e-student');
    await expect(page.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', 'https://www.linkedin.com/in/e2e-student');
  });

  test('a profile that stored a pasted URL still links to the right page', async ({ page }) => {
    await setProfile({ github: 'https://github.com/e2e-student', linkedin: 'linkedin.com/in/e2e-student/' });
    await page.goto('/u/e2e.student');
    await expect(page.getByRole('link', { name: 'e2e-student' })).toHaveAttribute('href', 'https://github.com/e2e-student');
    await expect(page.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', 'https://www.linkedin.com/in/e2e-student');
  });

  test('your own profile lists your drafts, and nobody else sees the tab', async ({ page }) => {
    const title = `e2e draft ${Date.now()}`;
    const res = await fetch(`${devAdmin.url}/rest/v1/drafts`, {
      method: 'POST',
      headers: { ...devAdmin.headers, Prefer: 'return=minimal' },
      body: JSON.stringify({ user_id: STUDENT_ID, kind: 'discussion', title }),
    });
    if (!res.ok) throw new Error(`Draft insert failed: ${res.status} ${await res.text()}`);
    try {
      await signIn(page, 'e2e.student', '/u/e2e.student?tab=drafts');
      await expect(page.getByRole('link', { name: /^Drafts · \d+$/ })).toBeVisible();
      await expect(page.getByRole('link', { name: new RegExp(title) })).toHaveAttribute('href', /^\/new\?draft=/);

      await page.goto('/u/segfault_sneha?tab=drafts');
      await expect(page.getByRole('link', { name: 'Threads' })).toBeVisible();
      await expect(page.getByRole('link', { name: /^Drafts/ })).toHaveCount(0);
      await expect(page.getByText(title)).toHaveCount(0);
    } finally {
      await fetch(`${devAdmin.url}/rest/v1/drafts?user_id=eq.${STUDENT_ID}&title=eq.${encodeURIComponent(title)}`, {
        method: 'DELETE',
        headers: devAdmin.headers,
      });
    }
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

  test('a toggle that fails to save goes back and says why', async ({ page }) => {
    await signIn(page, 'e2e.student', '/u/e2e.student');
    await page.route('**/rest/v1/profiles*', (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ code: 'DT403', message: 'You can’t post right now.' }),
          })
        : route.continue(),
    );
    const toggle = page.getByRole('button', { name: 'Open to teams' });
    await toggle.click();
    await expect(page.getByText('You can’t post right now.')).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  });
});
