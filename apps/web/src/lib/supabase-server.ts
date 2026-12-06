import 'server-only';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { createServerClient } from '@supabase/ssr';
import { getMe, getSessionUser, type Database } from '@dtour/shared';
import { sessionCookieOptions } from './session-cookies';

export async function supabaseServer() {
  const store = await cookies();
  return createServerClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => store.set(name, value, options));
        } catch {
          /* called from a Server Component — the proxy refreshes the session */
        }
      },
    },
  });
}

/**
 * The request's client and the signed-in user's id, from the JWT alone (no profile query), memoised
 * per request. Start page queries from this, so they run alongside the profile lookup in currentUser()
 * instead of after it. `user` can be set while currentUser().me is null (a deleted account's JWT
 * stays valid until it expires); queries keyed on its id then find nothing, as for a visitor.
 */
export const currentSession = cache(async () => {
  const sb = await supabaseServer();
  return { sb, user: await getSessionUser(sb) };
});

/** Current user + profile, memoised per request. */
export const currentUser = cache(async () => {
  const { sb, user } = await currentSession();
  return { sb, me: await getMe(sb, user) };
});
