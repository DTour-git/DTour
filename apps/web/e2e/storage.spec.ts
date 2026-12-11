import { expect, test } from '@playwright/test';
import {
  deleteThread,
  editThread,
  IMAGE_MIME_TYPES,
  jpegHasGps,
  LIBRARY_MIME_TYPES,
  saveWithUpload,
  uploadImage,
  uploadLibraryItem,
  type DB,
} from '@dtour/shared';
import { adminInsert, adminSelect, cleanup, signIn, signInClient } from './helpers';

const marker = `e2e-upload-${Date.now()}`;
const paths: Record<string, string[]> = { media: [], library: [] };
let sb: DB;
let uid: string;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a5WQAAAAASUVORK5CYII=', 'base64');

test.beforeAll(async () => {
  sb = await signInClient();
  const { data, error } = await sb.auth.getUser();
  if (error || !data.user) throw error ?? new Error('Missing test member');
  uid = data.user.id;
});

test.afterAll(async () => {
  if (!sb || !uid) return;
  await cleanup('library_items', `title=eq.${marker}`);
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await sb.storage.from('library').list(`${uid}/CO201`, { offset, limit: 100 });
    expect(error).toBeNull();
    const files = data ?? [];
    paths.library.push(...files.filter((f) => f.name.includes(marker)).map((f) => `${uid}/CO201/${f.name}`));
    if (files.length < 100) break;
  }
  for (const [bucket, names] of Object.entries(paths)) {
    if (!names.length) continue;
    const { error: removeError } = await sb.storage.from(bucket).remove(names);
    expect(removeError).toBeNull();
  }
});

for (const bucket of ['media', 'library']) {
  for (const contentType of ['text/html', 'image/svg+xml']) {
    test(`${bucket} rejects a direct ${contentType} upload`, async () => {
      const path = `${uid}/${marker}-${bucket}-${contentType.replace('/', '.')}`;
      paths[bucket].push(path);
      const { error } = await sb.storage.from(bucket).upload(path, '<svg xmlns="http://www.w3.org/2000/svg"/>', { contentType });
      expect(error?.message).toMatch(/mime type.*not supported/i);
    });
  }
  test(`${bucket} accepts every supported MIME type`, async () => {
    const types = bucket === 'media' ? IMAGE_MIME_TYPES : LIBRARY_MIME_TYPES;
    for (const [index, contentType] of types.entries()) {
      const path = `${uid}/${marker}-${bucket}-${index}`;
      paths[bucket].push(path);
      const { error } = await sb.storage.from(bucket).upload(path, png, { contentType });
      expect(error, contentType).toBeNull();
    }
  });
}

test('shared image upload supports browser blobs and mobile byte buffers', async () => {
  for (const file of [new Blob([png], { type: 'image/png' }), Uint8Array.from(png).buffer]) {
    const url = await uploadImage(sb, uid, file, 'photo.png', 'image/png');
    paths.media.push(url.split('/object/public/media/')[1]);
    const response = await fetch(url);
    expect(response.ok).toBe(true);
    expect(response.headers.get('content-type')).toContain('image/png');
  }
});

test('library upload infers missing types and accepts Windows ZIP metadata', async () => {
  for (const [ext, contentType] of [
    ['pdf', ''],
    ['docx', 'application/octet-stream'],
    ['zip', 'application/x-zip-compressed'],
  ]) {
    const id = await uploadLibraryItem(sb, {
      userId: uid,
      subjectCode: 'CO201',
      kind: 'notes',
      title: marker,
      file: Uint8Array.from(png).buffer,
      fileName: `${marker}.${ext}`,
      contentType,
      size: png.length,
    });
    expect(id).toBeGreaterThan(0);
  }
});

test('upload helpers reject unsupported types before uploading', async () => {
  const file = new ArrayBuffer(1);
  await expect(uploadImage(sb, uid, file, 'drawing.svg', 'image/svg+xml')).rejects.toThrow('Choose a PNG');
  for (const [fileName, contentType] of [
    ['page.html', 'application/octet-stream'],
    ['fake.pdf', 'text/html'],
  ]) {
    await expect(
      uploadLibraryItem(sb, {
        userId: uid,
        subjectCode: 'CO201',
        kind: 'notes',
        title: marker,
        file,
        fileName,
        contentType,
        size: 1,
      }),
    ).rejects.toThrow('Choose a PDF');
  }
  // A file over the bucket's 50 MB limit is refused with a sentence, before any bytes are sent.
  const big = new Blob([new Uint8Array(50 * 1048576 + 1)], { type: 'application/pdf' });
  await expect(
    uploadLibraryItem(sb, {
      userId: uid,
      subjectCode: 'CO201',
      kind: 'notes',
      title: marker,
      file: big,
      fileName: 'big.pdf',
      contentType: 'application/pdf',
      size: big.size,
    }),
  ).rejects.toThrow('Files can be up to 50 MB.');
});

test('the composer explains unsupported image types', async ({ page }) => {
  await signIn(page, 'e2e.student', '/new');
  const input = page.locator(`input[accept="${IMAGE_MIME_TYPES.join(',')}"]`).first();
  const message = page.getByText('Choose a PNG, JPEG, WebP, GIF or HEIC/HEIF image.', { exact: true });
  // On a cold first load the file can land before React has attached the
  // composer's change handler, and that event is lost. Retry the upload until
  // the composer reacts; it still fails if the message never appears.
  await expect(async () => {
    await input.setInputFiles({ name: 'drawing.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') });
    await expect(message).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 10_000 });
});

test.describe('photos are shrunk before upload', () => {
  // Inserts a file through the composer's image button and returns the URL it put in the body.
  const insert = async (page: import('@playwright/test').Page, name: string, mimeType: string, buffer: Buffer) => {
    const body = page.getByPlaceholder(/Add context/);
    await body.fill('');
    await page.locator(`input[type=file][accept*="image/png"]`).setInputFiles({ name, mimeType, buffer });
    await expect(body).toHaveValue(/!\[[^\]]*\]\(http[^)]+\)/, { timeout: 20_000 });
    const url = /\((http[^)]+)\)/.exec(await body.inputValue())![1];
    paths.media.push(url.split('/object/public/media/')[1]);
    return url;
  };

  test('a small photo loses its GPS position; one without keeps every byte', async ({ page }) => {
    await signIn(page, 'e2e.student', '/new');
    const plain = Buffer.from(
      await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 800;
        c.height = 600;
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#c33';
        ctx.fillRect(0, 0, 800, 600);
        return c.toDataURL('image/jpeg', 0.9).split(',')[1];
      }),
      'base64',
    );
    // The same JPEG with an EXIF block whose IFD0 points at GPS data, as a phone camera writes it.
    const tiff = Buffer.from([0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x25, 0x88, 4, 0, 1, 0, 0, 0, 26, 0, 0, 0, 0, 0, 0, 0]);
    const body = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff]);
    const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (body.length + 2) >> 8, (body.length + 2) & 0xff]), body]);
    const tagged = Buffer.concat([plain.subarray(0, 2), app1, plain.subarray(2)]);
    expect(jpegHasGps(tagged)).toBe(true);

    const taggedUrl = await insert(page, `${marker}-gps.jpg`, 'image/jpeg', tagged);
    const uploaded = new Uint8Array(await (await fetch(taggedUrl)).arrayBuffer());
    expect(jpegHasGps(uploaded)).toBe(false);
    expect(uploaded.length).toBeGreaterThan(1000); // still a real image

    const plainUrl = await insert(page, `${marker}-plain.jpg`, 'image/jpeg', plain);
    expect(Buffer.from(await (await fetch(plainUrl)).arrayBuffer()).equals(plain)).toBe(true);
  });

  test('a large photo goes up at 1600 px, a small one unchanged', async ({ page }) => {
    await signIn(page, 'e2e.student', '/new');
    // A noisy 3000×2000 JPEG, the kind a phone camera makes: big in pixels and in bytes.
    const big = Buffer.from(
      await page.evaluate(() => {
        const c = document.createElement('canvas');
        c.width = 3000;
        c.height = 2000;
        const ctx = c.getContext('2d')!;
        const img = ctx.createImageData(3000, 2000);
        for (let i = 0; i < img.data.length; i++) img.data[i] = i % 4 === 3 ? 255 : (Math.random() * 256) | 0;
        ctx.putImageData(img, 0, 0);
        return c.toDataURL('image/jpeg', 0.95).split(',')[1];
      }),
      'base64',
    );
    const bigUrl = await insert(page, `${marker}-big.jpeg`, 'image/jpeg', big);
    expect(bigUrl).toMatch(/\.jpg$/);
    const size = await page.evaluate(async (src) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }, bigUrl);
    expect(size).toEqual([1600, 1067]);
    const uploaded = (await (await fetch(bigUrl)).arrayBuffer()).byteLength;
    expect(uploaded).toBeLessThan(big.length / 2);

    const smallUrl = await insert(page, `${marker}-small.png`, 'image/png', png);
    expect(Buffer.from(await (await fetch(smallUrl)).arrayBuffer()).equals(png)).toBe(true);
  });
});

test('deleting a post removes its photos that nothing else shows, and keeps the rest', async () => {
  const only = await uploadImage(sb, uid, new Blob([png], { type: 'image/png' }), 'only.png', 'image/png');
  const shared = await uploadImage(sb, uid, new Blob([png], { type: 'image/png' }), 'shared.png', 'image/png');
  paths.media.push(...[only, shared].map((u) => u.split('/object/public/media/')[1]));
  const board = '00000000-0000-4000-8000-000000000201';
  await adminInsert('threads', [
    { board_id: board, author_id: uid, title: `${marker} gone`, body: `![one](${only})\n\n![two](${shared})` },
    { board_id: board, author_id: uid, title: `${marker} stays`, body: `![two](${shared})` },
  ]);
  try {
    const [gone] = await adminSelect<{ id: number }>('threads', `title=eq.${encodeURIComponent(`${marker} gone`)}&select=id`);
    await deleteThread(sb, gone.id);
    expect((await fetch(only)).status, 'the photo only the deleted post showed').toBe(400);
    expect((await fetch(shared)).ok, 'the photo another post still shows').toBe(true);
  } finally {
    await cleanup('threads', `title=like.${encodeURIComponent(`${marker}*`)}`);
  }
});

test('editing a photo out of a post removes it, unless a draft still uses it', async () => {
  const png1 = new Blob([png], { type: 'image/png' });
  const dropped = await uploadImage(sb, uid, png1, 'dropped.png', 'image/png');
  const drafted = await uploadImage(sb, uid, png1, 'drafted.png', 'image/png');
  paths.media.push(...[dropped, drafted].map((u) => u.split('/object/public/media/')[1]));
  const board = '00000000-0000-4000-8000-000000000201';
  await adminInsert('threads', [
    { board_id: board, author_id: uid, title: `${marker} edited`, body: `![a](${dropped})\n\n![b](${drafted})` },
  ]);
  await adminInsert('drafts', [{ user_id: uid, kind: 'discussion', title: `${marker} draft`, body: `![b](${drafted})`, payload: {} }]);
  try {
    const [t] = await adminSelect<{ id: number }>('threads', `title=eq.${encodeURIComponent(`${marker} edited`)}&select=id`);
    await editThread(sb, t.id, { title: `${marker} edited`, body: 'No photos now.' });
    expect((await fetch(dropped)).status, 'the photo the edit took out').toBe(400);
    expect((await fetch(drafted)).ok, 'the photo a draft still holds').toBe(true);
  } finally {
    await cleanup('threads', `title=like.${encodeURIComponent(`${marker}*`)}`);
    await cleanup('drafts', `title=like.${encodeURIComponent(`${marker}*`)}`);
  }
});

test('a photo uploaded for a post that then fails to save is removed again', async () => {
  const url = await uploadImage(sb, uid, new Blob([png], { type: 'image/png' }), 'cover.png', 'image/png');
  paths.media.push(url.split('/object/public/media/')[1]); // in case the removal under test doesn't happen
  expect((await fetch(url)).ok).toBe(true);
  // The save is refused (as a rate limit or a suspension would be): its error reaches the caller.
  await expect(
    saveWithUpload(sb, url, async () => {
      throw new Error('Slow down a little — try again in 5 minutes.');
    }),
  ).rejects.toThrow('Slow down');
  expect((await fetch(url)).status, 'the cover nobody will see').toBe(400);

  // A save that works keeps its photo.
  const kept = await uploadImage(sb, uid, new Blob([png], { type: 'image/png' }), 'kept.png', 'image/png');
  paths.media.push(kept.split('/object/public/media/')[1]);
  expect(await saveWithUpload(sb, kept, async () => 'saved')).toBe('saved');
  expect((await fetch(kept)).ok).toBe(true);
});
