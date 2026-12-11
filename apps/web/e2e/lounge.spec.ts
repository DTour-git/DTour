import { expect, test, type Page, type WebSocketRoute } from '@playwright/test';
import { getLoungeMessages } from '@dtour/shared';
import { adminInsert, cleanup, signIn, signInClient } from './helpers';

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

test('a message missed while the connection was down shows up once it reconnects', async ({ page }) => {
  const text = `${prefix} missed while offline`;
  // Pass Realtime through, except the live event for `text`: the page never hears about it, as if the
  // connection had dropped. Then cut the socket; only the catch-up after rejoining can show it.
  const sockets: WebSocketRoute[] = [];
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
    sockets.push(ws);
    const server = ws.connectToServer();
    server.onMessage((m) => {
      if (!(typeof m === 'string' ? m : m.toString()).includes(text)) ws.send(m);
    });
  });
  const ready = realtimeReady(page, 'lounge:global');
  await page.goto('/lounge');
  const lounge = page.getByRole('dialog', { name: 'Lounge' });
  await expect(lounge).toBeVisible();
  await ready;

  await adminInsert('lounge_messages', { room_slug: 'global', author_id: '00000000-0000-4000-8000-00000000e2e1', body: text });
  const message = lounge.locator('.lounge-msg').filter({ hasText: text });
  await page.waitForTimeout(1500);
  await expect(message).toHaveCount(0); // the live event really was lost

  await sockets[0].close({ code: 4000, reason: 'e2e: connection lost' });
  await expect(message).toBeVisible({ timeout: 20_000 });
  expect(sockets.length).toBeGreaterThan(1); // it came back through a new connection
});

test('a room that fails to load says so, and try again loads it', async ({ page }) => {
  let fail = true;
  await page.route('**/rest/v1/lounge_messages?*', (route) =>
    fail && route.request().method() === 'GET' ? route.abort() : route.continue(),
  );
  await page.goto('/lounge');
  const alert = page.getByRole('alert').filter({ hasText: 'Couldn’t load this room' });
  await expect(alert).toBeVisible();
  await expect(page.getByText('Quiet in here. Say hi.')).toHaveCount(0);
  fail = false;
  await alert.getByRole('button', { name: 'try again' }).click();
  await expect(alert).toHaveCount(0);
  await expect(page.getByText('koi canteen pe hai? chai pe chalo')).toBeVisible();
});

test('a link to a room that is gone opens the first room instead', async ({ page }) => {
  // Visitors can read the Lounge, so no sign-in (and no rate-limited send) is needed.
  await page.goto('/lounge?room=no-such-room');
  const lounge = page.getByRole('dialog', { name: 'Lounge' });
  await expect(lounge.getByRole('tab', { name: '#global' })).toHaveAttribute('aria-selected', 'true');
  await expect(lounge.getByRole('tab', { selected: true })).toHaveCount(1);
});

test('loading older messages shows every message, even ones sent at the same moment', async () => {
  const marker = `e2e same-moment ${Date.now()}`;
  // Five messages with one timestamp, older than anything else in the room, so they are the room's first page back.
  const at = '2000-01-01T00:00:00+00:00';
  await adminInsert(
    'lounge_messages',
    Array.from({ length: 5 }, (_, i) => ({
      room_slug: 'global',
      author_id: '00000000-0000-4000-8000-00000000e2e1',
      body: `${marker} ${i}`,
      created_at: at,
    })),
  );
  try {
    const sb = await signInClient();
    const seen: string[] = [];
    let page = await getLoungeMessages(sb, 'global', 2, { created_at: '2000-01-01T00:00:01+00:00', id: 0 });
    while (page.length) {
      seen.unshift(...page.map((m) => m.body));
      page = await getLoungeMessages(sb, 'global', 2, page[0]);
    }
    expect(seen.filter((b) => b.startsWith(marker)).sort()).toEqual(Array.from({ length: 5 }, (_, i) => `${marker} ${i}`));
  } finally {
    await cleanup('lounge_messages', `body=like.${encodeURIComponent(`${marker}*`)}`);
  }
});

test('Escape while editing a message cancels the edit and keeps the Lounge open', async ({ page }) => {
  const text = `${prefix} escape`;
  await adminInsert('lounge_messages', { room_slug: 'global', author_id: '00000000-0000-4000-8000-00000000e2e1', body: text });
  await signIn(page, 'e2e.student', '/lounge');
  const lounge = page.getByRole('dialog', { name: 'Lounge' });
  await lounge.locator('.lounge-msg').filter({ hasText: text }).getByRole('button', { name: 'Edit' }).click();
  await lounge.getByLabel('Edit message').fill(`${text} not saved`);
  await lounge.getByLabel('Edit message').press('Escape');
  await expect(lounge.getByLabel('Edit message')).toHaveCount(0);
  await expect(lounge).toBeVisible();
  await expect(lounge.getByText(text, { exact: true })).toBeVisible();

  // A second Escape, with nothing being edited, still closes the drawer.
  await page.keyboard.press('Escape');
  await expect(lounge).toHaveCount(0);
});

test('earlier messages that fail to load say so, and load when tried again', async ({ page }) => {
  // A full first page (60) and one more, so "Load earlier messages" shows and its page holds the first.
  const base = Date.now() - 61_000;
  await adminInsert(
    'lounge_messages',
    Array.from({ length: 61 }, (_, i) => ({
      room_slug: 'global',
      author_id: '00000000-0000-4000-8000-00000000e2e2',
      body: `${prefix} older ${String(i).padStart(2, '0')}`,
      created_at: new Date(base + i * 1000).toISOString(),
    })),
  );
  await signIn(page, 'e2e.student', '/lounge');
  const lounge = page.getByRole('dialog', { name: 'Lounge' });
  await expect(lounge.getByText(`${prefix} older 60`)).toBeVisible();

  // The earlier page is the request with a cursor ("or=" created_at…).
  let offline = true;
  await page.route(
    (u) => u.pathname.endsWith('/rest/v1/lounge_messages') && u.searchParams.has('or'),
    (route) => (offline ? route.abort('internetdisconnected') : route.fallback()),
  );
  const more = lounge.getByRole('button', { name: 'Load earlier messages' });
  await more.click();
  await expect(page.getByText('Couldn’t load earlier messages — try again.')).toBeVisible();
  await expect(more).toBeEnabled();

  // Rows inserted just before the page opened can still arrive over the live connection, so
  // check the request rather than which messages are on screen.
  offline = false;
  const earlier = page.waitForResponse(
    (r) => new URL(r.url()).pathname.endsWith('/rest/v1/lounge_messages') && new URL(r.url()).searchParams.has('or'),
  );
  await more.click();
  expect((await earlier).ok()).toBe(true);
  await expect(page.getByText('Couldn’t load earlier messages — try again.')).toHaveCount(0, { timeout: 10_000 });
});

test('an edit that fails to save puts the message back and keeps the new wording', async ({ page }) => {
  const text = `${prefix} edit fails`;
  const other = `${prefix} another message`;
  await adminInsert('lounge_messages', [
    { room_slug: 'global', author_id: '00000000-0000-4000-8000-00000000e2e1', body: text },
    { room_slug: 'global', author_id: '00000000-0000-4000-8000-00000000e2e1', body: other },
  ]);
  await signIn(page, 'e2e.student', '/lounge');
  const lounge = page.getByRole('dialog', { name: 'Lounge' });
  await page.route('**/rest/v1/lounge_messages*', (route) =>
    route.request().method() === 'PATCH'
      ? route.fulfill({
          status: 400,
          contentType: 'application/json',
          body: JSON.stringify({ code: 'DT403', message: 'You can’t post right now.' }),
        })
      : route.fallback(),
  );
  await lounge.locator('.lounge-msg').filter({ hasText: text }).getByRole('button', { name: 'Edit' }).click();
  await lounge.getByLabel('Edit message').fill(`${text} reworded`);
  await lounge.getByLabel('Edit message').press('Enter');

  // The new wording is back in the editor, so nothing typed is lost.
  await expect(page.getByText('You can’t post right now.')).toBeVisible();
  await expect(lounge.getByLabel('Edit message')).toHaveValue(`${text} reworded`);
  // Editing another message closes this editor: the message reads as it did, not as the failed edit.
  await lounge.locator('.lounge-msg').filter({ hasText: other }).getByRole('button', { name: 'Edit' }).click();
  await expect(lounge.getByText(text, { exact: true })).toBeVisible();
  await expect(lounge.getByText(`${text} reworded`)).toHaveCount(0);
});
