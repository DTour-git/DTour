import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { createWikiArticle } from '@dtour/shared';
import { adminInsert, adminSelect, cleanup, signIn, signInClient } from './helpers';

// The composer at /new: opening a saved draft, and posting with a file that is also filed in the
// Library. (threads.spec.ts covers plain posting, editing and deleting.)

const STUDENT = '00000000-0000-4000-8000-00000000e2e1';
const CAMPUS_BUZZ = '00000000-0000-4000-8000-000000000201';
const marker = `e2e-composer-${Date.now()}`;
// The smallest file the library bucket accepts as a PDF.
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

test.afterAll(async () => {
  await cleanup('drafts', `user_id=eq.${STUDENT}&title=like.${marker}*`);
  await cleanup('threads', `title=like.${marker}*`);
  await cleanup('wiki_articles', `title=like.${marker}*`);
  // Deleting the row also gives the subject counters back (triggers).
  await cleanup('library_items', `title=eq.${marker}`);
  await cleanup('activities', `user_id=eq.${STUDENT}&title=like.*${marker}*`);
  const sb = await signInClient();
  const names: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await sb.storage.from('library').list(`${STUDENT}/CO201`, { offset, limit: 100 });
    expect(error).toBeNull();
    const files = data ?? [];
    names.push(...files.filter((f) => f.name.includes(marker)).map((f) => `${STUDENT}/CO201/${f.name}`));
    if (files.length < 100) break;
  }
  if (names.length) expect((await sb.storage.from('library').remove(names)).error).toBeNull();
});

test('a saved draft opens in the composer, posts with an attachment, and is then deleted', async ({ page }) => {
  const draftId = randomUUID();
  const title = `${marker} draft`;
  await adminInsert('drafts', {
    id: draftId,
    user_id: STUDENT,
    kind: 'thread',
    board_id: CAMPUS_BUZZ,
    title,
    body: 'From a draft.',
    payload: {},
  });

  await signIn(page, 'e2e.student', `/new?draft=${draftId}`);
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue(title);

  // Through the Attach button, as a student would: setting the hidden input directly can land
  // before React hydrates the page, and the file is then silently dropped.
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Attach' }).click();
  await (await chooser).setFiles({ name: `${marker}.pdf`, mimeType: 'application/pdf', buffer: pdf });
  await page.getByLabel('Subject to file it under').selectOption('CO201');
  await page.getByRole('button', { name: 'Post', exact: true }).click();
  await expect(page).toHaveURL(/\/b\/campus-buzz\/\d+$/);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();

  const [thread] = await adminSelect<{ attachment: Record<string, unknown> | null }>(
    'threads',
    `title=eq.${encodeURIComponent(title)}&select=attachment`,
  );
  expect(thread.attachment).toMatchObject({ name: `${marker}.pdf`, size: '0.0 MB', subject: 'CO201', library_item_id: expect.any(Number) });
  const [item] = await adminSelect<{ title: string }>('library_items', `id=eq.${thread.attachment!.library_item_id}&select=title`);
  expect(item.title).toBe(marker);
  // The draft it came from is gone.
  expect(await adminSelect('drafts', `id=eq.${draftId}&select=id`)).toHaveLength(0);
});

test('a malformed draft id opens an empty composer instead of an error', async ({ page }) => {
  await signIn(page, 'e2e.student', '/new?draft=not-a-draft');
  await expect(page.getByRole('heading', { level: 1, name: 'What do you want to share?' })).toBeVisible();
  await expect(page.getByLabel('Title', { exact: true })).toHaveValue('');
});

test('leaving with unsaved writing asks first; a saved draft leaves freely', async ({ page }) => {
  const title = `${marker} unsaved`;
  await signIn(page, 'e2e.student', '/new');
  // True when the page would stop a tab close or reload to ask.
  const asks = () =>
    page.evaluate(() => {
      const e = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(e);
      return e.defaultPrevented;
    });
  expect(await asks()).toBe(false);
  await page.getByLabel('Title', { exact: true }).fill(title);
  await expect.poll(asks).toBe(true);
  await page.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await expect.poll(asks).toBe(false);
  await page.getByPlaceholder(/Add context/).fill('More writing.');
  await expect.poll(asks).toBe(true);
});

test('clicking Save draft twice keeps one draft', async ({ page }) => {
  const title = `${marker} twice`;
  await signIn(page, 'e2e.student', '/new');
  await page.getByLabel('Title', { exact: true }).fill(title);
  // Hold the first save so the second click lands while it's in flight, as on a slow connection.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/rest/v1/drafts*', async (route) => {
    if (route.request().method() === 'POST') await held;
    await route.continue();
  });
  const save = page.getByRole('button', { name: 'Save draft' });
  await save.click();
  await expect(save).toBeDisabled();
  await save.click({ force: true });
  release();
  await expect(page.getByText('Draft saved.')).toBeVisible();
  await expect(save).toBeEnabled();
  expect(await adminSelect('drafts', `user_id=eq.${STUDENT}&title=eq.${encodeURIComponent(title)}&select=id`)).toHaveLength(1);
});

test('Post waits for a photo that is still uploading into the text', async ({ page }) => {
  await signIn(page, 'e2e.student', '/new');
  await page.getByLabel('Title', { exact: true }).fill(`${marker} photo`);
  // Hold the upload, and answer it without storing anything once released.
  let release!: () => void;
  const held = new Promise<void>((r) => (release = r));
  await page.route('**/storage/v1/object/media/**', async (route) => {
    await held;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ Key: 'media/x.jpg', Id: randomUUID() }) });
  });
  // A 1×1 PNG.
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await page.locator(`input[type="file"][accept*="image/"]`).first().setInputFiles({ name: 'cat.png', mimeType: 'image/png', buffer: png });
  const post = page.getByRole('button', { name: /Post|Uploading photo/ });
  await expect(post).toHaveText(/Uploading photo…/);
  await expect(post).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save draft' })).toBeDisabled();
  release();
  await expect(post).toHaveText('Post');
  await expect(post).toBeEnabled();
  await expect(page.locator('#post-body')).toHaveValue(/!\[cat\]\(.+\)/);
});

test('a new guide is saved with its first revision, waiting for review', async () => {
  const sb = await signInClient();
  const title = `${marker} guide`;
  const slug = await createWikiArticle(sb, { userId: STUDENT, title, body: 'One two three four.' });
  const [a] = await adminSelect<{ id: number; status: string; slug: string }>(
    'wiki_articles',
    `title=eq.${encodeURIComponent(title)}&select=id,status,slug`,
  );
  expect(a).toMatchObject({ status: 'pending', slug });
  const revs = await adminSelect<{ status: string; delta_words: number; editor_id: string }>(
    'wiki_revisions',
    `article_id=eq.${a.id}&select=status,delta_words,editor_id`,
  );
  expect(revs).toEqual([{ status: 'suggested', delta_words: 4, editor_id: STUDENT }]);
});
