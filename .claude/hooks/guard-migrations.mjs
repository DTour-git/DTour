#!/usr/bin/env node
// PreToolUse (Edit|Write): block changes to migrations that are already on origin/main.
// Applied migrations must never be edited — add a new numbered migration instead.
import { execFileSync } from 'node:child_process';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

let input = '';
for await (const chunk of process.stdin) input += chunk;
const { tool_input = {}, cwd = process.cwd() } = JSON.parse(input || '{}');
const file = tool_input.file_path;
if (!file) process.exit(0);

// Relative to the repository, not the session's folder: from apps/web the path would start with
// "../../" and the check below would let an applied migration through.
const abs = isAbsolute(file) ? file : resolve(cwd, file);
let root = cwd;
try {
  root = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: dirname(abs), encoding: 'utf8' }).trim();
} catch {
  // not inside a git checkout: fall back to the session's folder
}
const rel = relative(root, abs).split('\\').join('/');
if (!/^supabase\/migrations\/.+\.sql$/.test(rel)) process.exit(0);

let onMain = false;
try {
  execFileSync('git', ['cat-file', '-e', `origin/main:${rel}`], { cwd: root, stdio: 'ignore' });
  onMain = true;
} catch {
  // not on origin/main (new migration) or no remote — allow
}

if (onMain) {
  console.error(
    `Blocked: ${rel} is already merged to main, so it may already be applied to the database.\n` +
      'Do not edit applied migrations. Create a new file instead: supabase/migrations/<next-number>_<name>.sql',
  );
  process.exit(2);
}
