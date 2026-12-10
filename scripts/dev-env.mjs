// Loads the dev Supabase settings from .env.dev (or the environment, in CI) and refuses
// to continue if anything points at the production project.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const PROD_REF = 'megohwzcghnbfdzsaypz';
const KEYS = ['DEV_SUPABASE_URL', 'DEV_SUPABASE_PUBLISHABLE_KEY', 'DEV_SUPABASE_SECRET_KEY', 'DEV_DB_URL'];

export function loadDevEnv({ need = KEYS } = {}) {
  const file = join(ROOT, '.env.dev');
  const env = {};
  if (existsSync(file)) Object.assign(env, parseEnv(readFileSync(file, 'utf8')));
  for (const k of KEYS) if (process.env[k]) env[k] = process.env[k];
  const missing = need.filter((k) => !env[k]);
  if (missing.length) fail(`Missing ${missing.join(', ')}. Copy .env.dev.example to .env.dev and fill it in.`);
  for (const k of KEYS)
    if (env[k]?.includes(PROD_REF))
      fail(`${k} points at the PRODUCTION project (${PROD_REF}). Dev tooling only runs against the dev project.`);
  return env;
}

/**
 * Reads KEY=value lines. Takes off what editors and copy-paste add around a value: Windows line
 * endings, surrounding spaces, matching quotes, and an `export ` prefix. Before, `KEY="value"` kept its
 * quotes and a CRLF file left "\r" on every value, so URLs and keys failed in confusing ways.
 */
export function parseEnv(text) {
  const env = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    let v = m[2];
    const q = /^(["'])(.*)\1$/.exec(v);
    if (q) v = q[2];
    else v = v.replace(/\s+#.*$/, ''); // an unquoted trailing comment
    env[m[1]] = v;
  }
  return env;
}

export function fail(msg) {
  console.error(`\n✖ ${msg}\n`);
  process.exit(1);
}
