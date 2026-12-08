// The site's Content Security Policy, built per request by proxy.ts with a fresh nonce.
//
// Scripts: only ours. Next.js puts the nonce on its own scripts (it reads it from the request's
// Content-Security-Policy header), and 'strict-dynamic' lets those load the page's chunks and lazy
// imports (KaTeX, Sentry). An injected <script> or inline event handler has no nonce, so it never
// runs, even if markup gets past the markdown renderer. JSON-LD blocks aren't scripts to the
// browser, so they need no nonce.
//
// Styles keep 'unsafe-inline': React renders the `style` prop as attributes, which a nonce can't
// cover, and the whole Broadsheet layout uses it. Style injection can't run code.
//
// Connections and images: this site, the Supabase project (REST, Auth, Storage, and Realtime over
// wss) and, when monitoring is on, the Sentry ingest host from the DSN. Nothing else.

export interface CspOptions {
  nonce: string;
  /** NEXT_PUBLIC_SUPABASE_URL */
  supabaseUrl?: string;
  /** NEXT_PUBLIC_SENTRY_DSN */
  sentryDsn?: string;
  /** `next dev`: React needs eval for its debugging aids. Never in a production build. */
  dev?: boolean;
}

/** The origin of an http(s) URL, or null for anything else (unset, malformed, another scheme). */
function httpOrigin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.origin : null;
  } catch {
    return null;
  }
}

/** A fresh, unguessable nonce for one response. */
export function newNonce(): string {
  return btoa(crypto.randomUUID());
}

export function contentSecurityPolicy({ nonce, supabaseUrl, sentryDsn, dev = false }: CspOptions): string {
  const supabase = httpOrigin(supabaseUrl);
  const realtime = supabase?.replace(/^http/, 'ws');
  const sentry = httpOrigin(sentryDsn);
  const list = (...items: (string | null | undefined | false)[]) => items.filter(Boolean).join(' ');
  const directives: [string, string][] = [
    ['default-src', "'self'"],
    ['script-src', list("'self'", `'nonce-${nonce}'`, "'strict-dynamic'", dev && "'unsafe-eval'")],
    ['style-src', "'self' 'unsafe-inline'"],
    ['img-src', list("'self'", 'data:', 'blob:', supabase)],
    ['font-src', "'self' data:"],
    ['connect-src', list("'self'", supabase, realtime, sentry)],
    ['frame-src', "'none'"],
    ['object-src', "'none'"],
    ['base-uri', "'self'"],
    ['form-action', "'self'"],
    ['frame-ancestors', "'none'"],
  ];
  return directives.map(([name, value]) => `${name} ${value}`).join('; ');
}
