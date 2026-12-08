import { expect, test } from '@playwright/test';
import { IMAGE_MIME_TYPES, LIBRARY_MIME_TYPES, uploadImage, uploadLibraryItem, type DB } from '@dtour/shared';
import { cleanup, signIn, signInClient } from './helpers';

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
