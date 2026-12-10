import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const HOOK = fileURLToPath(new URL('../.claude/hooks/typecheck-on-stop.mjs', import.meta.url));

/** A throwaway repo with a subfolder, and a stand-in `npm` that records where it ran and fails. */
function setup(changed: string | null) {
  const repo = realpathSync(mkdtempSync(join(tmpdir(), 'tc-hook-')));
  execFileSync('git', ['init', '-q'], { cwd: repo });
  mkdirSync(join(repo, 'apps/web'), { recursive: true });
  if (changed) writeFileSync(join(repo, changed), 'export {};\n');
  const bin = join(repo, '.bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'npm'), `#!/bin/sh\npwd > "${join(repo, '.ran-in')}"\necho "src/x.ts: error TS2322"\nexit 1\n`);
  chmodSync(join(bin, 'npm'), 0o755);
  const run = (cwd: string, extra: object = {}) =>
    spawnSync('node', [HOOK], {
      input: JSON.stringify({ cwd, ...extra }),
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    });
  return { repo, run, ranIn: () => readFileSync(join(repo, '.ran-in'), 'utf8').trim() };
}

describe('typecheck-on-stop', () => {
  it('typechecks the whole repo even when the session sits in a subfolder', () => {
    const { repo, run, ranIn } = setup('shared.ts');
    const r = run(join(repo, 'apps/web'));
    expect(ranIn()).toBe(repo);
    expect(JSON.parse(r.stdout)).toMatchObject({ decision: 'block' });
    expect(r.stdout).toContain('TS2322');
  });
  it('does nothing when no TypeScript file changed, or when it already retried', () => {
    const none = setup(null);
    expect(none.run(none.repo).stdout).toBe('');
    const again = setup('x.ts');
    expect(again.run(again.repo, { stop_hook_active: true }).stdout).toBe('');
  });
});
