// dbErrorMessage() words check violations by constraint name. supabase/tests/database/49_worded_constraints.test.sql
// checks each name still exists in the schema; this keeps that list and CHECK_MESSAGES in step.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CHECK_MESSAGES } from './api';

describe('CHECK_MESSAGES', () => {
  it('names the same constraints the database test checks', () => {
    const sql = readFileSync(join(__dirname, '../../../supabase/tests/database/49_worded_constraints.test.sql'), 'utf8');
    const tested = [...sql.matchAll(/^\s*\('([a-z_]+)', 'public\.[a-z_]+'\)/gm)].map((m) => m[1]);
    expect(tested.sort()).toEqual(Object.keys(CHECK_MESSAGES).sort());
    expect(sql).toContain(`select plan(${tested.length});`);
  });
});
