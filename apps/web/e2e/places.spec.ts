import { expect, test } from '@playwright/test';
import { adminInsert, cleanup, devAdmin, signIn } from './helpers';

// #28: a place can be deleted by whoever added it, and the Today page's team
// box never headlines a team whose deadline has passed.
const STUDENT = '00000000-0000-4000-8000-00000000e2e1';
const stamp = Date.now();
const place = `e2e place ${stamp}`;
const pastTeam = `e2e past team ${stamp}`;
const soonTeam = `e2e soon team ${stamp}`;

const isoDate = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test.afterAll(async () => {
  await cleanup('places', `name=like.${encodeURIComponent('e2e place %')}`);
  await cleanup('teams', `title=like.${encodeURIComponent('e2e % team %')}`);
});

test('a student can delete a place they added', async ({ page }) => {
  await adminInsert('places', { author_id: STUDENT, category: 'chill', name: place, where_label: 'Behind the library', sort: 50 });
  await signIn(page, 'e2e.student', '/kahan-chalein');
  const card = page
    .locator('div', { hasText: place })
    .filter({ has: page.getByRole('button', { name: 'Delete' }) })
    .last();
  await expect(card).toBeVisible();
  page.once('dialog', (d) => d.accept());
  await card.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText(place)).toHaveCount(0);
});

test("other people's places have no delete link", async ({ page }) => {
  await signIn(page, 'e2e.student', '/kahan-chalein');
  await expect(page.getByText('Chill spots').first()).toBeVisible();
  // The seeded places belong to demo students, so a member sees no Delete or Remove on them.
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove' })).toHaveCount(0);
});

test('the Today page skips teams whose deadline has passed', async ({ page }) => {
  await adminInsert('teams', [
    { owner_id: STUDENT, category: 'hackathon', event_name: 'e2e', title: pastTeam, short_title: pastTeam, deadline_on: '2020-01-01' },
    { owner_id: STUDENT, category: 'hackathon', event_name: 'e2e', title: soonTeam, short_title: soonTeam, deadline_on: isoDate(1) },
  ]);
  await page.goto('/');
  await expect(page.getByText(soonTeam).first()).toBeVisible();
  await expect(page.getByText(pastTeam)).toHaveCount(0);
});

test('place photos load lazily, so a long list only fetches what comes into view', async ({ page }) => {
  const name = `e2e place photo ${stamp}`;
  const photo = `${devAdmin.url}/storage/v1/object/public/media/${STUDENT}/e2e-lazy-${stamp}.png`;
  await page.route(photo, (route) => route.fulfill({ contentType: 'image/png', body: Buffer.alloc(0) }));
  await adminInsert('places', { author_id: STUDENT, category: 'nearby', name, where_label: 'Near gate 1', image_path: photo, sort: 99 });
  await page.goto('/kahan-chalein');
  const img = page.locator(`img[src="${photo}"]`);
  await expect(img).toHaveAttribute('loading', 'lazy');
  await expect(img).toHaveAttribute('decoding', 'async');
});
