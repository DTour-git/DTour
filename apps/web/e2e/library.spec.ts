import { expect, test, type Page } from '@playwright/test';
import { cleanup, signIn, signInClient } from './helpers';

// The notes and PYQ library: /library/[branch]/[sem] and /library/subject/[code].
// Storage-level upload rules (MIME types, ZIP metadata) live in storage.spec.ts; this covers the pages.

const STUDENT = '00000000-0000-4000-8000-00000000e2e1';
const marker = `e2e-library-${Date.now()}`;
// The smallest file the library bucket accepts as a PDF.
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

test.afterAll(async () => {
  // Deleting the row also deletes its downloads and gives the subject counters back (triggers).
  await cleanup('library_items', `title=eq.${marker}`);
  await cleanup('activities', `user_id=eq.${STUDENT}&title=eq.${marker}`);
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

const pill = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const download = (page: Page, title: string) => page.getByRole('button', { name: `Download ${title}`, exact: true });

test.describe('library', () => {
  test('a visitor browses branch, semester and subject', async ({ page }) => {
    // Visitors have no branch or semester, so /library starts at COE, semester 1.
    await page.goto('/library');
    await expect(page).toHaveURL(/\/library\/COE\/1$/);
    await expect(page.getByRole('heading', { name: 'Library', level: 1 })).toBeVisible();
    await expect(page.getByText('Subjects · COE · Sem 1–2')).toBeVisible();

    await page.getByRole('link', { name: 'Sem 3', exact: true }).click();
    await expect(page).toHaveURL(/\/library\/COE\/3$/);
    await expect(page.getByText('Subjects · COE · Sem 3')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Sem 3', exact: true })).toHaveAttribute('aria-current', 'true');
    await expect(page.getByRole('link', { name: /Discrete Structures/ })).toBeVisible();
    // The week's most downloaded files, from the seed.
    await expect(page.getByText('Most downloaded this week · Sem 3')).toBeVisible();
    await expect(page.getByRole('link', { name: /DSA end-sem papers 2020–26/ })).toBeVisible();

    // Another branch keeps the semester.
    await page.getByRole('link', { name: /^Electrical/ }).click();
    await expect(page).toHaveURL(/\/library\/EE\/3$/);
    await expect(page.getByRole('link', { name: /Signals & Systems/ })).toBeVisible();
    await expect(page.getByRole('link', { name: /Discrete Structures/ })).toHaveCount(0);

    await page.getByRole('link', { name: /^Computer Engg/ }).click();
    await page.getByRole('link', { name: /CO201\s*Data Structures/ }).click();
    await expect(page).toHaveURL(/\/library\/subject\/CO201$/);
    await expect(page.getByRole('heading', { name: 'Data Structures', level: 1 })).toBeVisible();
    await expect(page.getByText('Prof. R. Sharma · 4 credits')).toBeVisible();
    await expect(download(page, 'DSA end-sem papers 2020–26')).toBeVisible();

    // The breadcrumb leads back to the subject's branch and semester.
    await page.getByRole('link', { name: 'COE › Sem 3' }).click();
    await expect(page).toHaveURL(/\/library\/COE\/3$/);
  });

  test('a visitor finds a subject by name or code', async ({ page }) => {
    await page.goto('/library/COE/3');
    const search = page.getByRole('textbox', { name: 'Search subjects' });
    await search.fill('signals');
    const result = page.getByRole('link', { name: /EE201\s*Signals & Systems\s*EE · Sem 3/ });
    await expect(result).toBeVisible();

    await search.fill('co207');
    await expect(page.getByRole('link', { name: /CO207\s*Object Oriented Programming/ })).toBeVisible();
    await expect(result).toHaveCount(0);

    await search.fill('signals');
    await result.click();
    await expect(page).toHaveURL(/\/library\/subject\/EE201$/);
    await expect(page.getByRole('heading', { name: 'Signals & Systems', level: 1 })).toBeVisible();
    await expect(download(page, 'Fourier transform, handwritten')).toBeVisible();
  });

  test('the subject filters show one kind of file at a time', async ({ page }) => {
    await page.goto('/library/subject/CO201');
    const pyq = download(page, 'DSA end-sem papers 2020–26');
    const notes = download(page, 'Graph algorithms cheat sheet');
    const slides = download(page, "Prof's slides, units 1–3");
    const lab = download(page, 'DS lab: all 12 programs in C++');
    const discussions = page.getByText('Discussions', { exact: true });

    await expect(pill(page, 'All')).toHaveAttribute('data-active', 'true');
    for (const item of [pyq, notes, slides, lab, discussions]) await expect(item).toBeVisible();

    await pill(page, 'PYQs').click();
    await expect(pill(page, 'PYQs')).toHaveAttribute('data-active', 'true');
    await expect(pyq).toBeVisible();
    for (const item of [notes, lab, discussions]) await expect(item).toHaveCount(0);

    // Slides are listed with notes.
    await pill(page, 'Notes').click();
    await expect(notes).toBeVisible();
    await expect(slides).toBeVisible();
    for (const item of [pyq, lab, discussions]) await expect(item).toHaveCount(0);

    await pill(page, 'Lab files').click();
    await expect(lab).toBeVisible();
    for (const item of [pyq, notes, discussions]) await expect(item).toHaveCount(0);

    await pill(page, 'Threads').click();
    await expect(discussions).toBeVisible();
    for (const item of [pyq, notes, lab]) await expect(item).toHaveCount(0);

    await pill(page, 'All').click();
    for (const item of [pyq, notes, lab, discussions]) await expect(item).toBeVisible();
  });

  test('a visitor is sent to sign in to upload or download', async ({ page }) => {
    await page.goto('/library/subject/CO201');
    await download(page, 'DSA end-sem papers 2020–26').click();
    await expect(page).toHaveURL(/\/login\?next=%2Flibrary%2Fsubject%2FCO201$/);

    await page.goto('/library/subject/CO201');
    await page.getByRole('button', { name: 'Upload', exact: true }).click();
    await expect(page).toHaveURL(/\/login\?next=%2Flibrary%2Fsubject%2FCO201$/);
    await expect(page.getByRole('dialog', { name: 'Upload to the Library' })).toHaveCount(0);
  });

  test('a student uploads a PYQ and downloading it counts once', async ({ page }) => {
    await signIn(page, 'e2e.student', '/library/subject/CO201');
    await expect(page.getByRole('heading', { name: 'Data Structures', level: 1 })).toBeVisible();
    const papers = page.getByText(/^\d+ papers$/);
    const before = Number((await papers.textContent())?.match(/\d+/)?.[0]);

    await test.step('upload', async () => {
      await page.getByRole('button', { name: 'Upload', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Upload to the Library' });
      const chooser = page.waitForEvent('filechooser');
      await dialog.getByRole('button', { name: /Choose a PDF/ }).click();
      await (await chooser).setFiles({ name: `${marker}.pdf`, mimeType: 'application/pdf', buffer: pdf });
      await expect(dialog.getByRole('button', { name: new RegExp(`${marker}\\.pdf`) })).toBeVisible();
      // The segmented control hides its radios; people click the label.
      await dialog.getByText('PYQ', { exact: true }).click();
      await expect(dialog.getByRole('radio', { name: 'PYQ', exact: true })).toBeChecked();
      await expect(dialog.getByRole('combobox', { name: 'Subject' })).toHaveValue('CO201');
      await dialog.getByRole('textbox', { name: 'Title' }).fill(marker);
      await dialog.getByRole('button', { name: 'Upload', exact: true }).click();
      await expect(page.getByRole('status')).toHaveText('Uploaded — thanks for sharing.');
      await expect(dialog).toHaveCount(0);
    });

    const item = download(page, marker);
    await expect(item).toBeVisible();
    await expect(item).toHaveText('0');
    await expect(page.getByText(/^PDF · .+ · @e2e\.student$/)).toBeVisible();
    await expect(papers).toHaveText(`${before + 1} papers`);
    await pill(page, 'PYQs').click();
    await expect(item).toBeVisible();

    await test.step('download', async () => {
      // It opens a short-lived signed link to the uploaded file in the private bucket.
      const signed = page.context().waitForEvent('request', (r) => r.url().includes('/storage/v1/object/sign/library/'));
      // It downloads in this tab rather than opening a popup, which Safari blocks after an await.
      const downloaded = page.waitForEvent('download');
      await item.click();
      expect((await signed).url()).toContain(marker);
      const file = await downloaded;
      expect(file.suggestedFilename()).toMatch(/\.pdf$/);
      await file.path(); // finished, so the reload below doesn't cut it off
    });

    // The counter is kept by a trigger, so check it the way a reader sees it: after a reload.
    await page.reload();
    await expect(item).toHaveText('1');

    // A second download by the same member isn't counted again.
    const again = page.context().waitForEvent('request', (r) => r.url().includes('/storage/v1/object/sign/library/'));
    const second = page.waitForEvent('download');
    await item.click();
    await again;
    await (await second).path();
    await page.reload();
    await expect(item).toHaveText('1');

    // A stored file whose download link can't be made says so; it isn't mistaken for a demo file.
    await page.route('**/storage/v1/object/sign/library/**', (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ message: 'boom' }) }),
    );
    await item.click();
    await expect(page.getByRole('status')).toHaveText('Couldn’t prepare the download — try again.');
  });
});

test('a subject search that fails says so', async ({ page }) => {
  await page.route('**/rest/v1/subjects?*or=*', (route) => route.abort());
  await page.goto('/library/COE/3');
  await page.getByRole('textbox', { name: 'Search subjects' }).fill('signals');
  await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t search subjects' })).toBeVisible();
});
