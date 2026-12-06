import { expect, test, type Page } from '@playwright/test';
import { cleanup, signIn } from './helpers';

// The Lounge as more than one person sees it: a message a student sends shows up
// live for another student and for a visitor, rooms keep their messages apart,
// and visitors can read but are sent to sign in when they try to write.
// (Sending, editing and deleting your own message is in community.spec.ts.)
const prefix = `e2e lounge ${Date.now()}`;

test.afterAll(async () => {
  await cleanup('lounge_messages', `body=like.${encodeURIComponent('e2e lounge %')}`);
});

/**
 * Resolves once the page's realtime channel for `topic` is listening to Postgres
 * changes, so a row inserted after that reaches it. Call before the page loads.
 */
function realtimeReady(page: Page, topic: string) {
  return new Promise<void>((resolve) => {
    page.on('websocket', (ws) => {
      ws.on('framereceived', ({ payload }) => {
        const text = typeof payload === 'string' ? payload : payload.toString();
        if (text.includes(`realtime:${topic}`) && text.includes('Subscribed to PostgreSQL')) resolve();
      });
    });
  });
}

test('a Lounge message reaches another student and a visitor live', async ({ browser }) => {
  const text = `${prefix} live hello`;

  // The reader and the visitor open #global first and wait until they're listening.
  const readerCtx = await browser.newContext();
  const reader = await readerCtx.newPage();
  const readerReady = realtimeReady(reader, 'lounge:global');
  await signIn(reader, 'e2e.moderator', '/lounge');
  const readerLounge = reader.getByRole('dialog', { name: 'Lounge' });
  await expect(readerLounge.getByRole('tab', { name: '#global' })).toHaveAttribute('aria-selected', 'true');

  const visitorCtx = await browser.newContext();
  const visitor = await visitorCtx.newPage();
  const visitorReady = realtimeReady(visitor, 'lounge:global');
  await visitor.goto('/lounge');
  const visitorLounge = visitor.getByRole('dialog', { name: 'Lounge' });
  await expect(visitorLounge).toBeVisible();
  await Promise.all([readerReady, visitorReady]);

  // The student sends.
  const studentCtx = await browser.newContext();
  const student = await studentCtx.newPage();
  await signIn(student, 'e2e.student', '/lounge');
  const lounge = student.getByRole('dialog', { name: 'Lounge' });
  await lounge.getByLabel('Message', { exact: true }).fill(text);
  await lounge.getByRole('button', { name: 'Send' }).click();
  await expect(lounge.locator('.lounge-msg').filter({ hasText: text })).toHaveCSS('opacity', '1'); // stored

  // Both see it without reloading, with the author's name.
  for (const drawer of [readerLounge, visitorLounge]) {
    const message = drawer.locator('.lounge-msg').filter({ hasText: text });
    await expect(message).toBeVisible();
    await expect(message.getByRole('link', { name: 'e2e.student' })).toBeVisible();
    // Someone else's message can be reported, not edited or deleted.
    await expect(message.getByRole('button', { name: 'Edit' })).toHaveCount(0);
    await expect(message.getByRole('button', { name: 'Delete' })).toHaveCount(0);
    await expect(message.getByRole('button', { name: 'Report message' })).toBeVisible();
  }

  await Promise.all([readerCtx.close(), visitorCtx.close(), studentCtx.close()]);
});

test('each Lounge room keeps its own messages', async ({ page }) => {
  const text = `${prefix} in coe`;
  // As the moderator: e2e.student already sends in the test above, and each account may send 10 a minute.
  await signIn(page, 'e2e.moderator', '/lounge?room=coe-28');
  const lounge = page.getByRole('dialog', { name: 'Lounge' });
  await expect(lounge.getByRole('tab', { name: '#coe-28' })).toHaveAttribute('aria-selected', 'true');
  await expect(lounge.getByLabel('Message', { exact: true })).toHaveAttribute('placeholder', 'Message #coe-28');
  await lounge.getByLabel('Message', { exact: true }).fill(text);
  await lounge.getByRole('button', { name: 'Send' }).click();
  await expect(lounge.locator('.lounge-msg').filter({ hasText: text })).toHaveCSS('opacity', '1');

  await lounge.getByRole('tab', { name: '#global' }).click();
  await expect(lounge.getByLabel('Message', { exact: true })).toHaveAttribute('placeholder', 'Message #global');
  await expect(lounge.locator('.lounge-msg').first()).toBeVisible(); // #global has loaded
  await expect(lounge.getByText(text)).toHaveCount(0);

  await lounge.getByRole('tab', { name: '#coe-28' }).click();
  await expect(lounge.getByText(text)).toBeVisible();
});

test.describe('a visitor in the Lounge', () => {
  test('reads messages but is sent to sign in when they start typing', async ({ page }) => {
    await page.goto('/lounge');
    const lounge = page.getByRole('dialog', { name: 'Lounge' });
    await expect(lounge.locator('.lounge-msg').first()).toBeVisible();
    const input = lounge.getByLabel('Message', { exact: true });
    await expect(input).toHaveAttribute('placeholder', 'Sign in to join the conversation');

    await input.focus();
    await expect(page).toHaveURL(/\/login\?next=%2F$/);
  });

  test('is sent to sign in when they try to report a message', async ({ page }) => {
    await page.goto('/lounge');
    const lounge = page.getByRole('dialog', { name: 'Lounge' });
    await lounge.getByRole('button', { name: 'Report message' }).first().click();
    await expect(page).toHaveURL(/\/login\?next=/);
  });
});
