import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { sessionCookieOptions } from '@/lib/session-cookies';
import { contentSecurityPolicy, newNonce, reportingEndpoints } from '@/lib/csp';
import { pathDecodes } from '@/lib/url-path';
import { getMe, threadBoardSlug } from '@dtour/shared';
import { canonicalPath, isLibraryHome, shortLinkId } from '@/lib/early-redirect';
import { parseId } from '@/lib/routes';

// Reading is public; only these need an account (writes are also guarded in the UI and by RLS).
const MEMBERS_ONLY = ['/new', '/onboarding', '/mod'];

// Refreshes the Supabase session cookie on every request, sends visitors to /login only for member
// pages, and sets the Content Security Policy with a fresh nonce (src/lib/csp.ts).
export async function proxy(request: NextRequest) {
  // Same environment name as src/lib/monitoring.ts, so violation reports sit with the errors.
  const sentryEnvironment =
    process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || (process.env.NODE_ENV === 'production' ? 'production' : 'development');
  const csp = contentSecurityPolicy({
    nonce: newNonce(),
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    sentryEnvironment,
    dev: process.env.NODE_ENV === 'development',
  });
  const endpoints = reportingEndpoints(process.env.NEXT_PUBLIC_SENTRY_DSN, sentryEnvironment);
  // Next.js reads the nonce for its own scripts from the request's CSP header. Built on each call, so
  // it carries any session cookie the Auth client has just refreshed onto `request`.
  const next = () => {
    const headers = new Headers(request.headers);
    headers.set('Content-Security-Policy', csp);
    return NextResponse.next({ request: { headers } });
  };
  // A broken %-escape would make Next.js throw while decoding the route's params (a 500, and an error in
  // Sentry for every bot that tries one). Show the ordinary "Page not found" instead, with a real 404.
  const notFound = () => {
    const url = request.nextUrl.clone();
    url.pathname = '/_not-found-malformed';
    const headers = new Headers(request.headers);
    headers.set('Content-Security-Policy', csp);
    const res = NextResponse.rewrite(url, { request: { headers } });
    res.headers.set('Content-Security-Policy', csp);
    return res;
  };
  if (!pathDecodes(request.nextUrl.pathname)) return notFound();
  // "/b/CAMPUS-BUZZ" → "/b/campus-buzz": a real redirect, sent before the page streams (src/lib/early-redirect.ts).
  const cased = canonicalPath(request.nextUrl.pathname);
  if (cased) {
    const url = request.nextUrl.clone();
    url.pathname = cased;
    return NextResponse.redirect(url, 308);
  }
  let response = next();
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = next();
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const path = request.nextUrl.pathname;
  const membersOnly = MEMBERS_ONLY.some((p) => path.startsWith(p));
  // Members-only pages ask the Auth server (getUser), so a revoked session is refused at once; elsewhere
  // getClaims() verifies the JWT locally. Both refresh an expired session. See AGENTS.md "Session freshness".
  const signedIn = membersOnly ? !!(await sb.auth.getUser()).data.user : !!(await sb.auth.getClaims()).data?.claims;
  // Keeps any cookie the Auth client just cleared or refreshed on a redirect.
  const redirectTo = (pathname: string) => {
    const url = request.nextUrl.clone();
    url.pathname = pathname;
    const res = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };
  // /t/123 → /b/{board}/123, and /library → the member's branch and semester, as real redirects
  // rather than a page's redirect(), which reaches a full page load as a meta refresh.
  const short = shortLinkId(path);
  if (short !== null) {
    const id = parseId(short);
    const slug = id === null ? null : await threadBoardSlug(sb, id).catch(() => null);
    // A missing thread falls through to the page, whose "Page not found" keeps the site's navigation.
    if (slug) return redirectTo(`/b/${slug}/${id}`);
  }
  if (isLibraryHome(path)) {
    const me = signedIn ? await getMe(sb).catch(() => null) : null;
    return redirectTo(`/library/${me?.profile.branch_code ?? 'COE'}/${me?.profile.semester ?? 1}`);
  }
  if (!signedIn && membersOnly) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    const redirect = NextResponse.redirect(url);
    // Keep any cookie the Auth client just cleared or refreshed (a revoked session's dead cookie).
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  response.headers.set('Content-Security-Policy', csp);
  if (endpoints) response.headers.set('Reporting-Endpoints', endpoints);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|.*\\.(?:png|jpg|svg|webp|ico)$).*)'],
};
