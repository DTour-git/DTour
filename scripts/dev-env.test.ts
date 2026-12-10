import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseEnv, PROD_REF } from './dev-env.mjs';

describe('parseEnv', () => {
  it('reads plain KEY=value lines and skips comments and blanks', () => {
    expect(parseEnv('# dev project\n\nDEV_SUPABASE_URL=https://dev.supabase.co\nDEV_DB_URL = postgres://x \n')).toEqual({
      DEV_SUPABASE_URL: 'https://dev.supabase.co',
      DEV_DB_URL: 'postgres://x',
    });
  });
  it('drops the \\r of Windows line endings', () => {
    expect(parseEnv('A=one\r\nB=two\r\n')).toEqual({ A: 'one', B: 'two' });
  });
  it('takes off matching quotes, an export prefix and a trailing comment', () => {
    expect(parseEnv(`A="https://dev.supabase.co"\nB='sb_secret_x'\nexport C=c\nD=d # note\nE="has # inside"`)).toEqual({
      A: 'https://dev.supabase.co',
      B: 'sb_secret_x',
      C: 'c',
      D: 'd',
      E: 'has # inside',
    });
  });
  it('keeps unmatched quotes and characters inside the value', () => {
    expect(parseEnv(`A="half\nB=postgres://u:p@h:5432/db?x=1`)).toEqual({ A: '"half', B: 'postgres://u:p@h:5432/db?x=1' });
  });
});

describe('loadDevEnv', () => {
  const script = fileURLToPath(new URL('./dev-env.mjs', import.meta.url));
  const run = (env: Record<string, string>) =>
    spawnSync(
      'node',
      ['--input-type=module', '-e', `import { loadDevEnv } from ${JSON.stringify(script)}; loadDevEnv({ need: [] }); console.log('ok')`],
      {
        env: { PATH: process.env.PATH!, ...env },
        encoding: 'utf8',
      },
    );
  it('refuses a value that points at production', () => {
    const r = run({ DEV_SUPABASE_URL: `https://${PROD_REF}.supabase.co` });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('PRODUCTION');
  });
  it('accepts dev values', () => {
    expect(run({ DEV_SUPABASE_URL: 'http://127.0.0.1:54321' }).stdout).toContain('ok');
  });
});
