import { expect, test, type Page } from '@playwright/test';
import { postReply, setBoardJoined, setSaved } from '@dtour/shared';
import { adminInsert, adminSelect, cleanup, signIn, signInClient } from './helpers';

// #10: the thread lifecycle: create, edit, delete, vote, save, accept an answer.
// Everything these tests create starts with the marker and is removed in afterAll.
const stamp = Date.now();
const prefix = `e2e flow ${stamp}`;
const CAMPUS_BUZZ = '00000000-0000-4000-8000-000000000201';
const STUDENT = '00000000-0000-4000-8000-00000000e2e1';
const MODERATOR = '00000000-0000-4000-8000-00000000e2e2';

test.afterAll(async () => {
  await cleanup('threads', `title=like.${encodeURIComponent('e2e flow %')}`);
  // Triggers also wrote activity rows (thread posted, answer accepted) that would now link to nothing.
  await cleanup('activities', `title=like.${encodeURIComponent('%e2e flow %')}`);
});

/** Opens a thread from its board page, the way a student would find it. */
async function openFromBoard(page: Page, title: string) {
  await page.goto('/b/campus-buzz?tab=new');
  await page.getByRole('link', { name: title }).first().click();
  await expect(page).toHaveURL(/\/b\/campus-buzz\/\d+$/);
  return Number(new URL(page.url()).pathname.split('/').pop());
}

for (const [type, label] of [
  ['thread', 'thread'],
  ['question', 'question'],
] as const) {
  test(`a student can create, edit and delete a ${label}`, async ({ page }) => {
    const title = `${prefix} ${label}`;
    await signIn(page, 'e2e.student', `/new?type=${type}&board=campus-buzz`);
    await page.getByLabel('Title', { exact: true }).fill(title);
    await page.getByPlaceholder('Add context. What have you tried? Which branch, semester, professor?').fill(`Body of the ${label}.`);
    await page.getByRole('button', { name: 'Post', exact: true }).click();
    await expect(page).toHaveURL(/\/b\/campus-buzz\/\d+$/);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();

    // It is listed on its board.
    await page.goto('/b/campus-buzz?tab=new');
    await expect(page.getByRole('link', { name: title }).first()).toBeVisible();
    await page.getByRole('link', { name: title }).first().click();

    // Edit the title.
    await page.getByRole('button', { name: 'Edit' }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit thread' });
    await dialog.getByLabel('Title').fill(`${title} edited`);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('heading', { level: 1, name: `${title} edited` })).toBeVisible();

    // Delete it: it returns to the board and the post is gone.
    page.once('dialog', (d) => d.accept());
    await page.getByRole('button', { name: 'Delete' }).click();
    await expect(page).toHaveURL(/\/b\/campus-buzz$/);
    await page.goto('/b/campus-buzz?tab=new');
    await expect(page.getByRole('link', { name: 'Post here' })).toBeVisible(); // the board has rendered
    await expect(page.getByRole('link', { name: title })).toHaveCount(0);
  });
}

test('a student can vote on, save and accept an answer on a thread', async ({ page }) => {
  const title = `${prefix} votes`;
  await adminInsert('threads', { board_id: CAMPUS_BUZZ, author_id: STUDENT, kind: 'question', title, body: 'Votes, saves and answers.' });
  await signIn(page, 'e2e.student');
  const threadId = await openFromBoard(page, title);
  await adminInsert('replies', { thread_id: threadId, author_id: MODERATOR, body: `${prefix} an answer` });
  await page.reload();
  await expect(page.getByRole('main').getByText(`${prefix} an answer`)).toBeVisible();

  // The votes update the page at once, so wait for the server call and reload to see what was stored.
  const saved = (rpc: string) => page.waitForResponse((r) => r.url().includes(`/rpc/${rpc}`) && r.ok());

  // Thread vote: up, then back to zero.
  const up = page.getByRole('button', { name: 'Upvote' });
  const score = up.locator('xpath=following-sibling::span[1]');
  await expect(score).toHaveText('0');
  let done = saved('set_thread_vote');
  await up.click();
  await done;
  await page.reload();
  await expect(up).toHaveAttribute('aria-pressed', 'true');
  await expect(score).toHaveText('1');
  done = saved('set_thread_vote');
  await up.click();
  await done;
  await page.reload();
  await expect(up).toHaveAttribute('aria-pressed', 'false');
  await expect(score).toHaveText('0');

  // Reply vote: the only button named by a bare number is the reply's.
  const replyVote = page.getByRole('button', { name: /^\d+$/ });
  await expect(replyVote).toHaveText('0');
  done = saved('set_reply_vote');
  await replyVote.click();
  await done;
  await page.reload();
  await expect(replyVote).toHaveAttribute('aria-pressed', 'true');
  await expect(replyVote).toHaveText('1');

  // Save, then find it on the profile.
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Unsave' })).toBeVisible();
  await page.goto('/u/e2e.student?tab=saved');
  await expect(page.getByRole('link', { name: title }).first()).toBeVisible();

  // The author accepts the answer.
  await page.getByRole('link', { name: title }).first().click();
  await page.getByRole('button', { name: 'Accept answer' }).click();
  await expect(page.getByText('Accepted', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Unaccept' })).toBeVisible();
});

test('a thread with more than 1,000 replies shows every one', async ({ page }) => {
  test.setTimeout(90_000);
  const title = `${prefix} long thread`;
  // The moderator writes the thread and every reply, so nobody is notified.
  await adminInsert('threads', { board_id: CAMPUS_BUZZ, author_id: MODERATOR, title, body: 'Many replies.' });
  const [thread] = await adminSelect<{ id: number }>('threads', `title=eq.${encodeURIComponent(title)}&select=id`);
  const replies = Array.from({ length: 1005 }, (_, i) => ({
    thread_id: thread.id,
    author_id: MODERATOR,
    body: `${prefix} reply ${i + 1}`,
  }));
  await adminInsert('replies', replies);

  await page.goto(`/b/campus-buzz/${thread.id}`);
  await expect(page.getByText(`${prefix} reply 1`, { exact: true })).toBeVisible();
  // Past PostgREST's 1,000-row cap: these were cut off before.
  await expect(page.getByText(`${prefix} reply 1001`, { exact: true })).toBeAttached();
  await expect(page.getByText(`${prefix} reply 1005`, { exact: true })).toBeAttached();
});

test('a reply over the length limit is refused in words, not Postgres', async () => {
  const [thread] = await adminSelect<{ id: number }>('threads', 'select=id&order=id&limit=1');
  const sb = await signInClient();
  // Refused by the replies_body_check constraint, so nothing is written.
  await expect(postReply(sb, { threadId: thread.id, userId: STUDENT, body: 'x'.repeat(10_001) })).rejects.toThrow(
    'A reply can be up to 10,000 characters.',
  );
});

test('a vote that fails is undone and says why', async ({ page }) => {
  await signIn(page, 'e2e.student', '/b/coe-sem-3/1');
  await page.route('**/rest/v1/rpc/set_thread_vote*', (route) =>
    route.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'DT429', message: 'Slow down a little — try again in 3 minutes.' }),
    }),
  );
  const up = page.getByRole('button', { name: 'Upvote' }).first();
  const before = await up.getAttribute('aria-pressed');
  await up.click();
  await expect(page.getByText('Couldn’t save your vote. Slow down a little — try again in 3 minutes.')).toBeVisible();
  await expect(up).toHaveAttribute('aria-pressed', before ?? 'false');
});

test('a member votes in a poll and changes their vote, and the counts follow', async ({ page }) => {
  const title = `e2e poll ${Date.now()}`;
  await adminInsert('threads', {
    board_id: CAMPUS_BUZZ,
    author_id: '00000000-0000-4000-8000-00000000e2e2',
    kind: 'poll',
    title,
    body: 'Which one?',
  });
  const [t] = await adminSelect<{ id: number }>('threads', `title=eq.${encodeURIComponent(title)}&select=id`);
  await adminInsert('poll_options', [
    { thread_id: t.id, label: 'Option one', sort: 0 },
    { thread_id: t.id, label: 'Option two', sort: 1 },
  ]);
  const counts = async () =>
    (await adminSelect<{ label: string; votes: number }>('poll_options', `thread_id=eq.${t.id}&select=label,votes&order=sort`)).map(
      (o) => o.votes,
    );
  try {
    await signIn(page, 'e2e.student', `/t/${t.id}`);
    const voted = () => page.waitForResponse((r) => r.url().includes('/rpc/set_poll_vote') && r.ok());
    let done = voted();
    await page.getByRole('button', { name: /^Option one/ }).click();
    await done;
    await expect.poll(counts).toEqual([1, 0]);
    done = voted();
    await page.getByRole('button', { name: /^Option two/ }).click();
    await done;
    await expect.poll(counts).toEqual([0, 1]);
    await expect(page.getByText('1 votes')).toBeVisible();
  } finally {
    await cleanup('threads', `id=eq.${t.id}`);
  }
});

test('saving and joining report a refused write, and doing either twice is fine', async () => {
  const sb = await signInClient();
  const [t] = await adminSelect<{ id: number; board_id: string }>('threads', 'select=id,board_id&order=id&limit=1');
  // Leave the fixtures as they were: only remove what this test added.
  const hadSave = (await adminSelect('saves', `user_id=eq.${STUDENT}&thread_id=eq.${t.id}&select=thread_id`)).length > 0;
  const wasMember = (await adminSelect('board_members', `user_id=eq.${STUDENT}&board_id=eq.${t.board_id}&select=board_id`)).length > 0;
  try {
    await setSaved(sb, t.id, STUDENT, true);
    await setSaved(sb, t.id, STUDENT, true); // a second click before the page caught up
    expect(await adminSelect('saves', `user_id=eq.${STUDENT}&thread_id=eq.${t.id}&select=thread_id`)).toHaveLength(1);
    await setBoardJoined(sb, t.board_id, STUDENT, true);
    await setBoardJoined(sb, t.board_id, STUDENT, true);
    // Refused writes used to pass silently, so the button showed a save or join that never happened.
    await expect(setSaved(sb, 2_000_000_000, STUDENT, true)).rejects.toThrow();
    await expect(setBoardJoined(sb, '00000000-0000-4000-8000-000000000000', STUDENT, true)).rejects.toThrow();
  } finally {
    if (!hadSave) await cleanup('saves', `user_id=eq.${STUDENT}&thread_id=eq.${t.id}`);
    if (!wasMember) await cleanup('board_members', `user_id=eq.${STUDENT}&board_id=eq.${t.board_id}`);
  }
});

test('saving a reply edit disables Save until it lands', async ({ page }) => {
  const title = `${prefix} edit reply`;
  await adminInsert('threads', { board_id: CAMPUS_BUZZ, author_id: MODERATOR, title, body: 'Edit below.' });
  const [t] = await adminSelect<{ id: number }>('threads', `title=eq.${encodeURIComponent(title)}&select=id`);
  await adminInsert('replies', { thread_id: t.id, author_id: STUDENT, body: `${prefix} first wording` });
  try {
    await signIn(page, 'e2e.student', `/t/${t.id}`);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByRole('textbox', { name: 'Edit reply' }).fill(`${prefix} second wording`);
    // Hold the update, as on a slow connection.
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    let patches = 0;
    await page.route('**/rest/v1/replies*', async (route) => {
      if (route.request().method() === 'PATCH') {
        patches++;
        await held;
      }
      await route.continue();
    });
    const save = page
      .getByRole('textbox', { name: 'Edit reply' })
      .locator('xpath=..')
      .getByRole('button', { name: /^(Save|Saving…)$/ });
    await save.click();
    await expect(save).toHaveText('Saving…');
    await expect(save).toBeDisabled();
    await expect.poll(() => patches).toBe(1);
    await save.click({ force: true });
    await page.getByRole('textbox', { name: 'Edit reply' }).press('ControlOrMeta+Enter'); // the shortcut is guarded too
    release();
    await expect(page.getByRole('textbox', { name: 'Edit reply' })).toHaveCount(0);
    await expect(page.getByText(`${prefix} second wording`)).toBeVisible();
    expect(patches).toBe(1);
  } finally {
    await cleanup('threads', `id=eq.${t.id}`);
  }
});

test('saving or deleting a thread disables its button until it lands', async ({ page }) => {
  const title = `${prefix} busy thread`;
  await adminInsert('threads', { board_id: CAMPUS_BUZZ, author_id: STUDENT, title, body: 'Edit me, then delete me.' });
  const [t] = await adminSelect<{ id: number }>('threads', `title=eq.${encodeURIComponent(title)}&select=id`);
  try {
    await signIn(page, 'e2e.student', `/t/${t.id}`);
    // Hold every write to the thread, as on a slow connection.
    let release!: () => void;
    let held = new Promise<void>((r) => (release = r));
    const writes = { PATCH: 0, DELETE: 0 };
    await page.route('**/rest/v1/threads*', async (route) => {
      const method = route.request().method();
      if (method === 'PATCH' || method === 'DELETE') {
        writes[method]++;
        await held;
      }
      await route.continue();
    });

    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Edit thread' });
    await dialog.getByLabel('Title').fill(`${title} edited`);
    await dialog.getByRole('button', { name: 'Save' }).dblclick();
    await expect.poll(() => writes.PATCH).toBe(1);
    await expect(dialog.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    release();
    await expect(page.getByRole('heading', { level: 1, name: `${title} edited` })).toBeVisible();
    expect(writes.PATCH).toBe(1);

    held = new Promise<void>((r) => (release = r));
    page.once('dialog', (d) => d.accept());
    const del = page.getByRole('button', { name: 'Delete' });
    await del.click();
    await expect.poll(() => writes.DELETE).toBe(1);
    await expect(del).toBeDisabled();
    release();
    await expect(page).toHaveURL(/\/b\/campus-buzz$/);
    expect(writes.DELETE).toBe(1);
  } finally {
    await cleanup('threads', `id=eq.${t.id}`);
  }
});
