import { expect, test } from '@playwright/test';
import { adminSelect, devAdmin, signIn } from './helpers';

// A brand-new account (made through the admin API) is sent to onboarding, finds the form pre-filled
// from the roll number in its email, can't take a handle someone has, and enters DTour.
const stamp = Date.now() % 1e8;
const email = `e2eonb${stamp}_2k23co123@dtu.ac.in`;
const handle = `e2e_onb${stamp}`;
let userId = '';

test.afterAll(async () => {
  if (userId) await fetch(`${devAdmin.url}/auth/v1/admin/users/${userId}`, { method: 'DELETE', headers: devAdmin.headers });
});

test('a new member is sent to onboarding, pre-filled from their roll number, and enters DTour', async ({ page }) => {
  const res = await fetch(`${devAdmin.url}/auth/v1/admin/users`, {
    method: 'POST',
    headers: devAdmin.headers,
    body: JSON.stringify({ email, email_confirm: true }),
  });
  userId = (await res.json()).id;
  expect(userId).toBeTruthy();

  // Any page sends a member who hasn't onboarded to the form.
  await signIn(page, email, '/boards');
  await expect(page).toHaveURL(/\/onboarding$/);

  // 2k23 + co: Computer Engineering, graduating 2027.
  await expect(page.getByLabel('Branch')).toHaveValue('COE');
  await expect(page.getByLabel('Graduating')).toHaveValue('2027');
  await expect(page.getByLabel('Handle')).toHaveValue(`e2eonb${stamp}`);

  const enter = page.getByRole('button', { name: 'Enter DTour' });
  await page.getByLabel('Handle').fill('e2e.student');
  await expect(page.getByText('@e2e.student is taken. Try another.')).toBeVisible();
  await expect(enter).toBeDisabled();

  await page.getByLabel('Handle').fill(handle);
  await page.getByLabel('Semester').selectOption('5');
  await page.getByLabel('One line about you').fill('Here for the notes.');
  await expect(enter).toBeEnabled();
  await enter.click();
  await expect(page).toHaveURL('/');

  const [p] = await adminSelect<{
    handle: string;
    onboarded: boolean;
    branch_code: string;
    grad_year: number;
    semester: number;
    bio: string;
  }>('profiles', `id=eq.${userId}&select=handle,onboarded,branch_code,grad_year,semester,bio`);
  expect(p).toEqual({ handle, onboarded: true, branch_code: 'COE', grad_year: 2027, semester: 5, bio: 'Here for the notes.' });

  // Onboarded now: pages no longer send them back.
  await page.goto('/boards');
  await expect(page).toHaveURL('/boards');
});
