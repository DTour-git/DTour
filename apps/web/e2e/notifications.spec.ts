import { expect, test, type Page } from '@playwright/test';
import { adminInsert, adminSelect, cleanup, signIn } from './helpers';

// Notifications end to end: something e2e.moderator does reaches e2e.student's
// bell while the page is open, the entry links to the right place, and opening
// the bell marks everything read. (community.spec.ts checks the bell lists a reply.)
const prefix = `e2e notif ${Date.now()}`;
const CAMPUS_BUZZ = '00000000-0000-4000-8000-000000000201';
const STUDENT = '00000000-0000-4000-8000-00000000e2e1';
const MODERATOR = '00000000-0000-4000-8000-00000000e2e2';
const like = (p: string) => `=like.${encodeURIComponent(p)}`;

test.beforeEach(async () => {
  // Start from an empty bell, so unread rows from other tests can't change the count.
  await cleanup('notifications', `user_id=eq.${STUDENT}`);
});

test.afterAll(async () => {
  await cleanup('notifications', `user_id=eq.${STUDENT}&snippet${like('%e2e notif %')}`);
  await cleanup('lounge_messages', `body${like('%e2e notif %')}`);
  await cleanup('replies', `body${like('%e2e notif %')}`);
  await cleanup('threads', `title${like('e2e notif %')}`);
  await cleanup('activities', `title${like('%e2e notif %')}`);
});

const bell = (page: Page) => page.getByRole('button', { name: /^Notifications/ });
const panel = (page: Page) => page.getByRole('dialog', { name: 'Notifications' });
const unread = () => adminSelect('notifications', `user_id=eq.${STUDENT}&read_at=is.null&select=id`);

/** Resolves once the page is listening for its own notification rows. Call before the page loads. */
function bellReady(page: Page) {
  return new Promise<void>((resolve) => {
    page.on('websocket', (ws) => {
      ws.on('framereceived', ({ payload }) => {
        const text = typeof payload === 'string' ? payload : payload.toString();
        if (text.includes(`realtime:notifications:${STUDENT}`) && text.includes('Subscribed to PostgreSQL')) resolve();
      });
    });
  });
}

test('an @mention in the Lounge lights the bell live and opens that room', async ({ browser }) => {
  const text = `@e2e.student ${prefix} see you at the canteen`;

  const studentCtx = await browser.newContext();
  const student = await studentCtx.newPage();
  const ready = bellReady(student);
  await signIn(student, 'e2e.student', '/boards');
  await expect(bell(student)).toHaveAccessibleName('Notifications');
  await ready;

  // The moderator mentions the student in #coe-28, from their own browser.
  const modCtx = await browser.newContext();
  const mod = await modCtx.newPage();
  await signIn(mod, 'e2e.moderator', '/lounge?room=coe-28');
  const modLounge = mod.getByRole('dialog', { name: 'Lounge' });
  await expect(modLounge.getByRole('tab', { name: '#coe-28' })).toHaveAttribute('aria-selected', 'true');
  await modLounge.getByLabel('Message', { exact: true }).fill(text);
  await modLounge.getByRole('button', { name: 'Send' }).click();
  await expect(modLounge.locator('.lounge-msg').filter({ hasText: prefix })).toHaveCSS('opacity', '1');
  await modCtx.close();

  // The student's bell counts it without a reload.
  await expect(bell(student)).toHaveAccessibleName('Notifications (1 unread)');
  await bell(student).click();
  const entry = panel(student).getByRole('link').filter({ hasText: prefix });
  await expect(entry).toContainText('@e2e.moderator mentioned you in #coe-28');

  // Opening the bell marked it read, in the database and on the button.
  await expect(bell(student)).toHaveAccessibleName('Notifications');
  await expect.poll(async () => (await unread()).length).toBe(0);

  // The entry opens the Lounge on the room the mention was in.
  await entry.click();
  await expect(panel(student)).toHaveCount(0);
  const lounge = student.getByRole('dialog', { name: 'Lounge' });
  await expect(lounge.getByRole('tab', { name: '#coe-28' })).toHaveAttribute('aria-selected', 'true');
  await expect(lounge.locator('.lounge-msg').filter({ hasText: prefix })).toBeVisible();
  await expect(lounge.locator('.lounge-msg').filter({ hasText: prefix }).getByRole('link', { name: '@e2e.student' })).toBeVisible();

  await studentCtx.close();
});

test('a reply opens its thread from the bell and stays read after a reload', async ({ page }) => {
  const title = `${prefix} thread`;
  const reply = `${prefix} a reply from the moderator`;
  await adminInsert('threads', { board_id: CAMPUS_BUZZ, author_id: STUDENT, title, body: 'Waiting for a reply.' });
  const [thread] = await adminSelect<{ id: number }>('threads', `title=eq.${encodeURIComponent(title)}&select=id`);
  await adminInsert('replies', { thread_id: thread.id, author_id: MODERATOR, body: reply });

  await signIn(page, 'e2e.student', '/boards');
  await expect(bell(page)).toHaveAccessibleName('Notifications (1 unread)');
  await bell(page).click();
  const entry = panel(page).getByRole('link').filter({ hasText: reply });
  await expect(entry).toContainText(`@e2e.moderator replied to "${title}"`);
  await expect(bell(page)).toHaveAccessibleName('Notifications');

  await entry.click();
  await expect(page).toHaveURL(new RegExp(`/b/campus-buzz/${thread.id}$`));
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText(reply)).toBeVisible();

  // Still read after a reload: the count came from the database, not local state.
  await page.reload();
  await expect(bell(page)).toHaveAccessibleName('Notifications');
  expect(await unread()).toHaveLength(0);
});

test('an @mention in a reply reaches someone who is not the thread author', async ({ page }) => {
  // The thread is the moderator's, so only the mention can notify the student.
  const title = `${prefix} mod thread`;
  const reply = `${prefix} what do you think, @e2e.student?`;
  await adminInsert('threads', { board_id: CAMPUS_BUZZ, author_id: MODERATOR, title, body: 'Asking around.' });
  const [thread] = await adminSelect<{ id: number }>('threads', `title=eq.${encodeURIComponent(title)}&select=id`);
  await adminInsert('replies', { thread_id: thread.id, author_id: MODERATOR, body: reply });

  await signIn(page, 'e2e.student', '/boards');
  await expect(bell(page)).toHaveAccessibleName('Notifications (1 unread)');
  await bell(page).click();
  const entry = panel(page).getByRole('link').filter({ hasText: prefix });
  await expect(entry).toContainText('@e2e.moderator mentioned you');
  await entry.click();
  await expect(page).toHaveURL(new RegExp(`/b/campus-buzz/${thread.id}`));
  await expect(page.getByText(reply.replace('@e2e.student?', ''), { exact: false })).toBeVisible();
});

test('a visitor has no bell', async ({ page }) => {
  await page.goto('/boards');
  await expect(page.getByRole('link', { name: /sign in/i }).first()).toBeVisible();
  await expect(bell(page)).toHaveCount(0);
});
