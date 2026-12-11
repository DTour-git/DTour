import { canonicalSegment } from './routes';

// Redirects the proxy sends before a page renders. A page's own redirect() runs after
// (main)/loading.tsx has started the response, so a full page load gets a 200 with a one-second
// <meta http-equiv="refresh">, which link previews (WhatsApp, Slack, Discord) and crawlers don't
// follow: a shared /t/123 link previewed as plain "DTour". Pages keep their redirect() as a fallback.

const CASED = /^\/(u|b|wiki)\/([^/]+)(\/.*)?$/;

/**
 * The stored-case path for a /u/, /b/ or /wiki/ URL whose first segment isn't canonical
 * ("/b/CAMPUS-BUZZ/3" → "/b/campus-buzz/3", "/u/@Priya" → "/u/priya"), or null when it already is.
 */
export function canonicalPath(pathname: string): string | null {
  const m = CASED.exec(pathname);
  if (!m) return null;
  const seg = canonicalSegment(m[2]);
  if (!seg || seg === m[2]) return null;
  return `/${m[1]}/${seg}${m[3] ?? ''}`;
}

/** The thread id in a /t/<id> short link (as typed, unchecked), or null for any other path. */
export function shortLinkId(pathname: string): string | null {
  return /^\/t\/([^/]+)\/?$/.exec(pathname)?.[1] ?? null;
}

/** Whether this is the Library's front door, which sends a member to their own branch and semester. */
export const isLibraryHome = (pathname: string) => pathname === '/library' || pathname === '/library/';
