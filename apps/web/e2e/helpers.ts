import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@dtour/shared';

// Same rules as scripts/dev-env.mjs: read .env.dev (or CI env vars) and never touch production.
const PROD_REF = 'megohwzcghnbfdzsaypz';
function devEnv() {
  const env: Record<string, string> = {};
  const file = join(__dirname, '../../../.env.dev');
  if (existsSync(file)) {
    // The same parsing as parseEnv() in scripts/dev-env.mjs: CRLF, quotes, `export `, trailing comments.
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (!m) continue;
      const q = /^(["'])(.*)\1$/.exec(m[2]);
      env[m[1]] = q ? q[2] : m[2].replace(/\s+#.*$/, '');
    }
  }
  for (const k of ['DEV_SUPABASE_URL', 'DEV_SUPABASE_PUBLISHABLE_KEY', 'DEV_SUPABASE_SECRET_KEY']) {
    if (process.env[k]) env[k] = process.env[k]!;
    if (!env[k]) throw new Error(`${k} is missing — copy .env.dev.example to .env.dev`);
    if (env[k].includes(PROD_REF)) throw new Error(`${k} points at PRODUCTION — e2e tests only run against dev`);
  }
  return env;
}
const env = devEnv();
const admin = {
  apikey: env.DEV_SUPABASE_SECRET_KEY,
  Authorization: `Bearer ${env.DEV_SUPABASE_SECRET_KEY}`,
  'Content-Type': 'application/json',
};

/** Dev-project URL and secret-key headers, for tests that create their own accounts. */
export const devAdmin = { url: env.DEV_SUPABASE_URL, headers: admin };

async function signInToken(handle: string) {
  const res = await fetch(`${env.DEV_SUPABASE_URL}/auth/v1/admin/generate_link`, {
    method: 'POST',
    headers: admin,
    body: JSON.stringify({ type: 'magiclink', email: handle.includes('@') ? handle : `${handle}@dtour.invalid` }),
  });
  const body = await res.json();
  const hash = body.hashed_token ?? body.properties?.hashed_token;
  if (!hash) throw new Error(`No sign-in link for ${handle}: ${JSON.stringify(body)}`);
  return hash as string;
}

/** Signs the page in as a dev test account through a one-time magic link. */
export async function signIn(page: Page, handle = 'e2e.student', next = '/') {
  const hash = await signInToken(handle);
  await page.goto(`/auth/confirm?token_hash=${hash}&type=magiclink&next=${encodeURIComponent(next)}`);
  await page.waitForURL((u) => !u.pathname.startsWith('/auth') && !u.pathname.startsWith('/login'));
}

/** A member client for API integration tests, using the same dev account as the browser. */
export async function signInClient() {
  const sb = createClient<Database>(env.DEV_SUPABASE_URL, env.DEV_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error } = await sb.auth.verifyOtp({ token_hash: await signInToken('e2e.student'), type: 'magiclink' });
  if (error) throw error;
  return sb;
}

/** Deletes rows the tests created, using the dev secret key (bypasses RLS). */
/** Inserts rows with the dev service key, for setting up data the UI can't create (cleaned up by `cleanup`). */
export async function adminInsert(table: string, rows: object | object[]) {
  const res = await fetch(`${env.DEV_SUPABASE_URL}/rest/v1/${table}`, {
    method: 'POST',
    headers: { ...admin, Prefer: 'return=minimal' },
    body: JSON.stringify(rows),
  });
  if (!res.ok) throw new Error(`Insert into ${table} failed: ${res.status} ${await res.text()}`);
}

/** Reads rows with the dev service key (bypasses RLS), for checking what a flow stored. */
export async function adminSelect<T = Record<string, unknown>>(table: string, query: string): Promise<T[]> {
  const res = await fetch(`${env.DEV_SUPABASE_URL}/rest/v1/${table}?${query}`, { headers: admin });
  if (!res.ok) throw new Error(`Select from ${table} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

export async function cleanup(table: string, filter: string) {
  await fetch(`${env.DEV_SUPABASE_URL}/rest/v1/${table}?${filter}`, { method: 'DELETE', headers: admin });
}
