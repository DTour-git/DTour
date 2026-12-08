import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, newNonce } from './csp';

const directives = (csp: string) => Object.fromEntries(csp.split('; ').map((d) => [d.split(' ')[0], d.split(' ').slice(1)]));

describe('contentSecurityPolicy', () => {
  const csp = directives(
    contentSecurityPolicy({
      nonce: 'abc123',
      supabaseUrl: 'https://megohwzcghnbfdzsaypz.supabase.co/',
      sentryDsn: 'https://public@o123.ingest.us.sentry.io/456',
    }),
  );

  it('runs only scripts carrying the nonce, and what they load', () => {
    expect(csp['script-src']).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    expect(csp['script-src']).not.toContain("'unsafe-inline'");
    expect(csp['script-src']).not.toContain("'unsafe-eval'");
  });

  it('connects only to this site, the Supabase project (https and wss) and Sentry', () => {
    expect(csp['connect-src']).toEqual([
      "'self'",
      'https://megohwzcghnbfdzsaypz.supabase.co',
      'wss://megohwzcghnbfdzsaypz.supabase.co',
      'https://o123.ingest.us.sentry.io',
    ]);
    expect(csp['img-src']).toEqual(["'self'", 'data:', 'blob:', 'https://megohwzcghnbfdzsaypz.supabase.co']);
  });

  it('blocks plugins, frames, base-tag tricks and off-site form posts', () => {
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['frame-src']).toEqual(["'none'"]);
    expect(csp['frame-ancestors']).toEqual(["'none'"]);
    expect(csp['base-uri']).toEqual(["'self'"]);
    expect(csp['form-action']).toEqual(["'self'"]);
    expect(csp['default-src']).toEqual(["'self'"]);
  });

  it('allows a local stack over http and ws, and eval only in development', () => {
    const local = directives(contentSecurityPolicy({ nonce: 'n', supabaseUrl: 'http://127.0.0.1:54321', dev: true }));
    expect(local['connect-src']).toEqual(["'self'", 'http://127.0.0.1:54321', 'ws://127.0.0.1:54321']);
    expect(local['script-src']).toContain("'unsafe-eval'");
  });

  it('leaves out an unset or malformed address instead of widening the policy', () => {
    for (const bad of [undefined, '', 'not a url', 'javascript:alert(1)', 'ftp://x.example']) {
      const d = directives(contentSecurityPolicy({ nonce: 'n', supabaseUrl: bad, sentryDsn: bad }));
      expect(d['connect-src']).toEqual(["'self'"]);
      expect(d['img-src']).toEqual(["'self'", 'data:', 'blob:']);
    }
  });
});

describe('newNonce', () => {
  it('is fresh every time and safe inside the header', () => {
    const a = newNonce();
    expect(a).not.toBe(newNonce());
    expect(a).toMatch(/^[A-Za-z0-9+/=]{24,}$/);
  });
});
