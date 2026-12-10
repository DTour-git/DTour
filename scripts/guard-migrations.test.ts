import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const HOOK = join(ROOT, '.claude/hooks/guard-migrations.mjs');
// A migration that is on origin/main (CI checks out with full history, so the ref is there).
const applied = execFileSync('git', ['ls-tree', '--name-only', 'origin/main', 'supabase/migrations/'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n')
  .find((f) => f.endsWith('.sql'))!;

/** Runs the hook as Claude Code does, and returns its exit code (2 = blocked). */
const run = (file: string, cwd: string) =>
  spawnSync('node', [HOOK], { input: JSON.stringify({ tool_input: { file_path: file }, cwd }), encoding: 'utf8' }).status;

describe('guard-migrations', () => {
  it.each(['.', 'apps/web', 'apps/mobile/src', 'supabase'])('blocks editing an applied migration from %s', (dir) => {
    expect(run(join(ROOT, applied), join(ROOT, dir))).toBe(2);
  });
  it('blocks a path given relative to a subfolder', () => {
    expect(run(`../../${applied}`, join(ROOT, 'apps/web'))).toBe(2);
  });
  it('allows a new migration and any other file', () => {
    expect(run(join(ROOT, 'supabase/migrations/29990101000000_not_yet.sql'), join(ROOT, 'apps/web'))).toBe(0);
    expect(run(join(ROOT, 'apps/web/src/lib/seo.ts'), join(ROOT, 'apps/web'))).toBe(0);
  });
});
