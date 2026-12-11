import { expect, test } from '@playwright/test';
import { adminInsert, adminSelect, cleanup, devAdmin, signIn } from './helpers';

// #42: security headers on every response, and session cookies that never go over plain http.

test('pages send the security headers', async ({ request }) => {
  for (const path of ['/', '/login', '/boards']) {
    const headers = (await request.get(path)).headers();
    expect(headers['strict-transport-security'], path).toBe('max-age=31536000');
    expect(headers['x-content-type-options'], path).toBe('nosniff');
    expect(headers['x-frame-options'], path).toBe('DENY');
    expect(headers['referrer-policy'], path).toBe('strict-origin-when-cross-origin');
    expect(headers['cross-origin-opener-policy'], path).toBe('same-origin');
    for (const feature of ['camera=()', 'microphone=()', 'geolocation=()', 'payment=()', 'clipboard-write=(self)']) {
      expect(headers['permissions-policy'], path).toContain(feature);
    }
    // Two policies: next.config's frame-ancestors one, and proxy.ts's full one with the nonce.
    expect(headers['content-security-policy'], path).toContain("frame-ancestors 'none'");
    expect(headers['content-security-policy'], path).toContain("object-src 'none'");
  }
});

test('the Permissions-Policy has no retired entries', async ({ page }) => {
  // An entry Chrome no longer knows (the retired `browsing-topics`) logs a warning on every page. Builds
  // differ in what they support (Linux Chromium has no Web Bluetooth), so only retired entries count.
  const warnings: string[] = [];
  page.on('console', (m) => {
    if (m.text().includes('Permissions-Policy') && m.text().includes('browsing-topics')) warnings.push(m.text());
  });
  await page.goto('/boards');
  await page.waitForLoadState('networkidle');
  expect(warnings).toEqual([]);
});

test('the session cookies are Secure and SameSite=Lax', async ({ page }) => {
  await signIn(page);
  // The browser client refreshes the session too; give it a page that uses it.
  await page.goto('/boards');
  const session = (await page.context().cookies()).filter((c) => /^sb-.*-auth-token/.test(c.name));
  expect(session.length).toBeGreaterThan(0);
  for (const c of session) {
    expect(c.secure, c.name).toBe(true);
    expect(c.sameSite, c.name).toBe('Lax');
    expect(c.path, c.name).toBe('/');
  }
});

// Content Security Policy (src/lib/csp.ts, set per request in proxy.ts).
test.describe('content security policy', () => {
  /** Collects CSP violations the page reports, from the first script on. */
  async function watch(page: import('@playwright/test').Page) {
    const violations: string[] = [];
    await page.exposeFunction('__cspViolation', (v: string) => violations.push(v));
    await page.addInitScript(() => {
      document.addEventListener('securitypolicyviolation', (e) =>
        (window as unknown as { __cspViolation: (v: string) => void }).__cspViolation(`${e.violatedDirective} ${e.blockedURI}`),
      );
    });
    page.on('console', (m) => {
      if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) violations.push(m.text());
    });
    return violations;
  }

  test('pages load and hydrate with no violations, signed out and in', async ({ page, request }) => {
    const violations = await watch(page);
    for (const path of ['/', '/login', '/b/coe-sem-3/1', '/wiki/the-week-before-end-sems', '/library/coe/3', '/no-such-page-e2e']) {
      // Every script the server sends carries this response's nonce (JSON-LD is data, not a script).
      const res = await request.get(path);
      const csp = res.headers()['content-security-policy'] ?? '';
      expect(csp, path).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
      const nonce = /'nonce-([^']+)'/.exec(csp)![1];
      const scripts = (await res.text()).match(/<script\b[^>]*>/g) ?? [];
      expect(scripts.length, path).toBeGreaterThan(0);
      expect(
        scripts.filter((t) => !t.includes(`nonce="${nonce}"`) && !t.includes('application/ld+json')),
        path,
      ).toEqual([]);
      await page.goto(path);
      await page.waitForLoadState('networkidle');
    }
    // Hydrated: the search dialog opens from its button (a client component).
    await page.goto('/');
    await page.getByRole('button', { name: 'Search anything' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();

    await signIn(page, 'e2e.student', '/lounge');
    await page.waitForLoadState('networkidle');
    await page.goto('/new');
    await page.waitForLoadState('networkidle');
    expect(violations).toEqual([]);
  });

  test('a fresh nonce every response', async ({ request }) => {
    const nonce = async () => /'nonce-([^']+)'/.exec((await request.get('/boards')).headers()['content-security-policy'])![1];
    expect(await nonce()).not.toBe(await nonce());
  });

  // Markup that gets into a page (a bug in the markdown renderer, say) can't run code: an inline event
  // handler has no nonce, so it's refused. (A <script> added through DOM APIs is allowed under
  // 'strict-dynamic' by design, but adding one already takes running code.)
  test('injected markup cannot run script', async ({ page }) => {
    const violations = await watch(page);
    await page.goto('/boards');
    const ran = await page.evaluate(async () => {
      const w = window as unknown as { __injected?: boolean };
      const box = document.createElement('div');
      box.innerHTML = '<img src="data:," onerror="window.__injected = true">';
      document.body.append(box);
      await new Promise((r) => setTimeout(r, 300));
      return w.__injected === true;
    });
    expect(ran).toBe(false);
    expect(violations.some((v) => v.startsWith('script-src'))).toBe(true);
  });
});

// #43: a post can only show DTour's own uploads. Any other image address would make every reader's
// browser report to that server, so it is shown as a link instead (and the CSP would refuse it anyway).
test.describe('images in posts', () => {
  const marker = `e2e post images ${Date.now()}`;
  test.afterAll(() => cleanup('threads', `title=eq.${encodeURIComponent(marker)}`));

  test('only DTour uploads load; other images become links', async ({ page }) => {
    const own = `${devAdmin.url}/storage/v1/object/public/media/00000000-0000-4000-8000-00000000e2e1/e2e-own.png`;
    const tracker = 'https://tracker.example/pixel.png?reader=1';
    const tracked: string[] = [];
    await page.route('https://tracker.example/**', (route) => {
      tracked.push(route.request().url());
      return route.abort();
    });
    await page.route(own, (route) => route.fulfill({ contentType: 'image/png', body: Buffer.alloc(0) }));
    const [board] = await adminSelect<{ id: string }>('boards', 'slug=eq.campus-buzz&select=id');
    await adminInsert('threads', {
      board_id: board.id,
      author_id: '00000000-0000-4000-8000-00000000e2e1',
      title: marker,
      body: `Before.\n\n![Seating plan](${tracker})\n\n![Our poster](${own})`,
    });
    const [thread] = await adminSelect<{ id: number }>('threads', `title=eq.${encodeURIComponent(marker)}&select=id`);
    await page.goto(`/t/${thread.id}`);
    const link = page.getByRole('link', { name: 'Image: Seating plan' });
    await expect(link).toHaveAttribute('href', tracker);
    await expect(page.locator(`img[src="${own}"]`)).toHaveAttribute('alt', 'Our poster');
    await expect(page.locator('img[src*="tracker.example"]')).toHaveCount(0);
    expect(tracked).toEqual([]);
  });
});
