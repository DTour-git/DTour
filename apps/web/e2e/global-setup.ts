import { devAdmin } from './helpers';

// The dev test accounts from supabase/dev/fixtures.sql.
const TEST_ACCOUNTS = ['00000000-0000-4000-8000-00000000e2e1', '00000000-0000-4000-8000-00000000e2e2'];

// Writes count against the per-user rate limits (migration 39): one full run makes 6 of
// the 10 team requests e2e.student may send in an hour, so a second run within the hour
// fails with DT429. Start every run with the test accounts' counters at zero. Only their
// rows go, and helpers.ts has already refused any URL or key that points at production.
export default async function globalSetup() {
  const res = await fetch(`${devAdmin.url}/rest/v1/rate_limit_hits?user_id=in.(${TEST_ACCOUNTS.join(',')})`, {
    method: 'DELETE',
    headers: { ...devAdmin.headers, Prefer: 'return=minimal' },
  });
  if (!res.ok) throw new Error(`Could not reset the test accounts' rate limits: ${res.status} ${await res.text()}`);
}
