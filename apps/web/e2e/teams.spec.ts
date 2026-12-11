import { expect, test, type Page } from '@playwright/test';
import { adminInsert, cleanup, devAdmin, signIn } from './helpers';

// Team Up (/teams). community.spec.ts already covers asking to join and the owner
// accepting or declining; this file covers the rest: browsing and filtering as a
// visitor, posting a team from /new, withdrawing a request, accepting someone into
// an open role, and the "Needs my skills" filter. Everything created here has a
// title starting with `e2e teamup` and is removed in afterAll.
const stamp = Date.now();
const prefix = `e2e teamup ${stamp}`;
const STUDENT = '00000000-0000-4000-8000-00000000e2e1';
const MODERATOR = '00000000-0000-4000-8000-00000000e2e2';
const like = (p: string) => `=like.${encodeURIComponent(p)}`;
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const team = { owner_id: MODERATOR, category: 'hackathon', event_name: 'E2E Team Up', deadline_on: inDays(30) };

async function rest(path: string, init: RequestInit = {}) {
  const res = await fetch(`${devAdmin.url}/rest/v1/${path}`, { ...init, headers: { ...devAdmin.headers, ...init.headers } });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path} failed: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}
const setStudentSkills = (skills: string[]) =>
  rest(`profiles?id=eq.${STUDENT}`, { method: 'PATCH', body: JSON.stringify({ skills }), headers: { Prefer: 'return=minimal' } });

async function teamId(title: string): Promise<number> {
  const rows = (await rest(`teams?title=eq.${encodeURIComponent(title)}&select=id`)) as { id: number }[];
  expect(rows).toHaveLength(1);
  return rows[0].id;
}

test.afterAll(async () => {
  // Roles, members and requests go with their team (on delete cascade).
  await cleanup('teams', `title${like('e2e teamup %')}`);
  await setStudentSkills([]); // the fixture value
});

/** Switches accounts in the same browser. */
async function switchTo(page: Page, handle: string) {
  await page.context().clearCookies();
  await signIn(page, handle);
}

const card = (page: Page, title: string) => page.locator('.card').filter({ hasText: title });
const pill = (page: Page, name: string) => page.getByRole('link', { name: new RegExp(`^${name} · \\d+$`) });

test('a visitor browses teams, filters by kind, and is sent to sign in to ask to join', async ({ page }) => {
  const project = `${prefix} visitor project`;
  const research = `${prefix} visitor research`;
  await adminInsert('teams', [
    { ...team, category: 'project', title: project },
    { ...team, category: 'research', title: research },
  ]);

  await page.goto('/teams');
  await expect(page.getByRole('heading', { level: 1, name: 'Team Up' })).toBeVisible();
  await expect(card(page, project)).toBeVisible();
  await expect(card(page, research)).toBeVisible();

  await pill(page, 'Projects').click();
  await expect(page).toHaveURL(/\/teams\?cat=project$/);
  await expect(card(page, project)).toBeVisible();
  await expect(card(page, research)).toHaveCount(0);

  await pill(page, 'Research').click();
  await expect(page).toHaveURL(/\/teams\?cat=research$/);
  await expect(card(page, research)).toBeVisible();
  await expect(card(page, project)).toHaveCount(0);

  await pill(page, 'All').click();
  await expect(page).toHaveURL(/\/teams$/);
  await expect(card(page, project)).toBeVisible();
  await expect(card(page, research)).toBeVisible();

  await card(page, project).getByRole('button', { name: 'Ask to join' }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fteams/);
});

test('a student posts a team from /new and it is listed as theirs under its kind', async ({ page }) => {
  const title = `${prefix} posted`;
  const event = `E2E Event ${stamp}`;
  await signIn(page, 'e2e.student', '/new?type=team');
  await expect(page.getByRole('button', { name: /Team/, pressed: true })).toBeVisible();

  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Body', { exact: true }).fill('Looking for two more people.');
  await page.getByLabel('Event / hackathon').fill(event);
  await page.getByLabel('Applications close').fill(inDays(20));
  // The segmented control hides its radios; people click the label.
  await page.getByText('Project', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Project' })).toBeChecked();
  const addRole = page.getByPlaceholder('+ Add role');
  for (const role of ['Designer', 'Backend']) {
    await addRole.fill(role);
    await addRole.press('Enter');
  }
  // Clicking a role chip toggles it between open and filled.
  await page.getByRole('button', { name: 'Backend · open' }).click();
  await expect(page.getByRole('button', { name: 'Backend · filled' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Designer · open' })).toBeVisible();

  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page).toHaveURL(/\/teams$/);
  const posted = card(page, title);
  await expect(posted).toBeVisible();
  await expect(posted.getByText(event)).toBeVisible();
  await expect(posted.getByText('Looking for two more people.')).toBeVisible();
  await expect(posted.getByText('Designer', { exact: true })).toBeVisible();
  await expect(posted.getByText('Backend', { exact: true })).toBeVisible();
  await expect(posted.getByText('Your team')).toBeVisible();
  await expect(posted.getByRole('button', { name: 'Ask to join' })).toHaveCount(0);

  // What was stored: the kind, the deadline, the roles and the owner as the first member.
  const [row] = (await rest(
    `teams?title=eq.${encodeURIComponent(title)}&select=category,deadline_on,owner_id,team_roles(name,filled,filled_by),team_members(user_id)`,
  )) as {
    category: string;
    deadline_on: string;
    owner_id: string;
    team_roles: { name: string; filled: boolean; filled_by: string | null }[];
    team_members: { user_id: string }[];
  }[];
  expect(row).toMatchObject({ category: 'project', deadline_on: inDays(20), owner_id: STUDENT, team_members: [{ user_id: STUDENT }] });
  expect(row.team_roles).toEqual(
    expect.arrayContaining([
      { name: 'Designer', filled: false, filled_by: null },
      { name: 'Backend', filled: true, filled_by: STUDENT },
    ]),
  );

  await pill(page, 'Projects').click();
  await expect(card(page, title)).toBeVisible();
  await pill(page, 'Hackathons').click();
  await expect(page).toHaveURL(/cat=hackathon/);
  await expect(card(page, title)).toHaveCount(0);
});

test('a student withdraws a join request and the owner no longer sees it', async ({ page }) => {
  const title = `${prefix} withdrawn`;
  await adminInsert('teams', { ...team, title });
  const toggled = () => page.waitForResponse((r) => r.url().includes('/rpc/toggle_team_request') && r.ok());

  await signIn(page, 'e2e.student', '/teams');
  const join = card(page, title).getByRole('button', { name: /Ask to join|Requested/ });
  let done = toggled();
  await join.click();
  await done;
  await expect(join).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(join).toHaveText(/Requested/);

  done = toggled();
  await join.click();
  await done;
  await expect(join).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(join).toHaveText('Ask to join');

  await switchTo(page, 'e2e.moderator');
  await page.goto('/teams');
  await expect(card(page, title).getByText('Your team')).toBeVisible();
  await expect(card(page, title).getByText(/requests? to join/)).toHaveCount(0);
  await expect(card(page, title).getByRole('button', { name: 'Accept' })).toHaveCount(0);
});

test('the owner accepts a request into an open role and the role is filled', async ({ page }) => {
  const title = `${prefix} role`;
  const role = `Designer ${stamp}`;
  await adminInsert('teams', { ...team, title });
  const id = await teamId(title);
  await adminInsert('team_roles', { team_id: id, name: role, filled: false, sort: 0 });
  await adminInsert('team_members', { team_id: id, user_id: MODERATOR });
  await adminInsert('team_requests', { team_id: id, user_id: STUDENT });

  await signIn(page, 'e2e.moderator', '/teams');
  const owned = card(page, title);
  await expect(owned.getByText('1 request to join')).toBeVisible();
  await expect(owned.getByRole('link', { name: '@e2e.student' })).toBeVisible();
  await owned.getByRole('combobox', { name: 'Role' }).selectOption({ label: role });
  await owned.getByRole('button', { name: 'Accept' }).click();
  await expect(owned.getByText('1 request to join')).toHaveCount(0);

  const roles = (await rest(`team_roles?team_id=eq.${id}&select=filled,filled_by`)) as { filled: boolean; filled_by: string }[];
  expect(roles).toEqual([{ filled: true, filled_by: STUDENT }]);
  const members = (await rest(`team_members?team_id=eq.${id}&select=user_id`)) as { user_id: string }[];
  expect(members.map((m) => m.user_id).sort()).toEqual([STUDENT, MODERATOR].sort());

  await switchTo(page, 'e2e.student');
  await page.goto('/teams');
  await expect(card(page, title).getByText("You're in")).toBeVisible();
});

test('"Needs my skills" shows only teams with an open role matching the student\'s skills', async ({ page }) => {
  const skill = `e2eskill${stamp}`;
  const match = `${prefix} skills match`;
  const filled = `${prefix} skills filled`;
  const other = `${prefix} skills other`;
  await adminInsert('teams', [
    { ...team, title: match },
    { ...team, title: filled },
    { ...team, title: other },
  ]);
  await adminInsert('team_roles', [
    { team_id: await teamId(match), name: `${skill} lead`, filled: false, sort: 0 },
    { team_id: await teamId(filled), name: `${skill} lead`, filled: true, sort: 0 },
    { team_id: await teamId(other), name: 'Something else', filled: false, sort: 0 },
  ]);
  await setStudentSkills([skill]);

  await signIn(page, 'e2e.student', '/teams');
  await expect(card(page, other)).toBeVisible();
  await page.getByRole('link', { name: `Needs my skills: ${skill}` }).click();
  await expect(page).toHaveURL(/\/teams\?mine=1$/);
  await expect(card(page, match)).toBeVisible();
  await expect(card(page, filled)).toHaveCount(0);
  await expect(card(page, other)).toHaveCount(0);

  // The filter combines with a kind and turns off again.
  await pill(page, 'Hackathons').click();
  await expect(page).toHaveURL(/\/teams\?cat=hackathon&mine=1$/);
  await expect(card(page, match)).toBeVisible();
  await page.getByRole('link', { name: `Needs my skills: ${skill}` }).click();
  await expect(page).toHaveURL(/\/teams\?cat=hackathon$/);
  await expect(card(page, other)).toBeVisible();
});

test('withdrawing a request the owner has just answered says why it did not work', async ({ page }) => {
  const title = `${prefix} answered`;
  await adminInsert('teams', { ...team, title });
  const id = await teamId(title);
  await adminInsert('team_requests', { team_id: id, user_id: STUDENT });

  await signIn(page, 'e2e.student', '/teams');
  const join = card(page, title).getByRole('button', { name: /Requested/ });
  await expect(join).toHaveAttribute('aria-pressed', 'true');
  // The owner declines while the page is open, so the page still offers to withdraw.
  await rest(`team_requests?team_id=eq.${id}&user_id=eq.${STUDENT}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'declined' }),
    headers: { Prefer: 'return=minimal' },
  });
  await join.click();
  await expect(page.getByRole('status')).toContainText('Couldn’t withdraw your request. The team owner already answered this request');
  await expect(join).toHaveAttribute('aria-pressed', 'true'); // put back as it was
});
