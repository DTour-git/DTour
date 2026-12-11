import { expect, test } from '@playwright/test';
import { adminInsert, adminSelect, cleanup, signIn } from './helpers';

// #62: a moderator creates a society on /mod with e2e.student as its first lead; the
// student adds a member from "Your societies" on /societies, and can't leave as the
// last lead. The society starts with the `e2e-soc-` slug and is removed in afterAll
// (its memberships cascade).
const stamp = Date.now();
const slug = `e2e-soc-${stamp}`;
const name = `e2e soc ${stamp}`;

test.afterAll(async () => {
  await cleanup('societies', `slug=like.${encodeURIComponent('e2e-soc-%')}`);
});

test('a moderator creates a society and its lead manages members', async ({ page }) => {
  await signIn(page, 'e2e.moderator', '/mod');
  await page.waitForLoadState('networkidle'); // let the form hydrate, or Add submits natively
  const add = page.getByRole('form', { name: 'Add to Societies' });
  await add.getByLabel('Slug (fixed once created)').fill(slug);
  await add.getByLabel('Name', { exact: true }).fill(name);
  await add.getByLabel('Add a lead (handle)').fill('e2e.student');
  await add.getByRole('button', { name: 'Add' }).click();
  await expect(page.getByRole('form', { name: `Edit ${name}` })).toBeVisible();

  await page.context().clearCookies();
  await signIn(page, 'e2e.student', '/societies');
  await page.waitForLoadState('networkidle');
  const row = page.locator('.row-rule').filter({ hasText: name }).first();
  await expect(row).toContainText('lead');
  await row.getByRole('button', { name: 'Manage' }).click();

  const addMember = page.getByRole('form', { name: `Add a member to ${name}` });
  await addMember.getByLabel('Handle').fill('e2e.moderator');
  await addMember.getByLabel('Role').fill('Treasurer');
  await addMember.getByRole('button', { name: 'Add member' }).click();
  await expect(page.getByRole('textbox', { name: 'Role of @e2e.moderator' })).toHaveValue('Treasurer');

  page.once('dialog', (d) => d.accept());
  await row.getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByText('A society needs at least one lead', { exact: false })).toBeVisible();
});

test.describe('on a computer set to another time zone', () => {
  test.use({ timezoneId: 'America/New_York' });

  test("an event's start is read in IST, the time every page shows", async ({ page }) => {
    const evSlug = `e2e-soc-tz-${stamp}`;
    await adminInsert('societies', { slug: evSlug, name: `e2e soc tz ${stamp}`, verified: true });
    const [soc] = await adminSelect<{ id: string }>('societies', `slug=eq.${evSlug}&select=id`);
    await adminInsert('society_members', {
      society_id: soc.id,
      user_id: '00000000-0000-4000-8000-00000000e2e1',
      can_post: true,
      is_lead: true,
    });
    const title = `e2e tz event ${stamp}`;
    await signIn(page, 'e2e.student', '/new?type=event');
    await page.waitForLoadState('networkidle');
    await page.getByLabel('Title', { exact: true }).fill(title);
    await page.locator('#event-starts').fill('2027-01-15T18:00');
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    await expect
      .poll(
        async () =>
          (await adminSelect<{ starts_at: string }>('society_posts', `title=eq.${encodeURIComponent(title)}&select=starts_at`))[0]
            ?.starts_at,
      )
      .toBe('2027-01-15T12:30:00+00:00');
  });
});
