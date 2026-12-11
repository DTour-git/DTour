import type { NextConfig } from 'next';
import { withSentryConfig } from '@sentry/nextjs/config';

// Sent with every page and API response (#42).
// - HSTS: browsers that have seen DTour over https never fall back to http, so
//   the session cookie can't be stripped onto a plain connection. No
//   includeSubDomains: other subdomains of the site's domain aren't ours to
//   commit to https. Browsers ignore this header on plain http responses.
// - The rest stop other sites framing DTour (clickjacking), MIME sniffing, and
//   full URLs leaking in the Referer header to other sites.
// - The full Content Security Policy needs a nonce per page, so proxy.ts sets it
//   (src/lib/csp.ts). This `frame-ancestors` one also covers what the proxy skips.
// - Permissions-Policy turns off browser features DTour never uses (camera,
//   microphone, location, payments, device access), for the site and
//   anything it ever embeds, so injected or third-party code can't ask for them.
//   Copying links (the Share button) stays allowed for the site itself; sharing
//   is same-origin by default (Chrome doesn't know a `web-share` entry).
//   Photo uploads use a file input, which needs none of these. Don't keep
//   features Chrome has retired: an unknown one (like `browsing-topics`, from
//   the Topics API) logs a warning on every page. (Some builds lack a feature,
//   such as Web Bluetooth on Linux, and warn about it; that's expected.)
// - Cross-Origin-Opener-Policy keeps a page DTour opens (a library file in a new
//   tab) or that opens DTour from getting a handle on its window. Google sign-in
//   is a full-page redirect, not a popup, so nothing relies on that handle.
const PERMISSIONS_POLICY = [
  'camera=()',
  'microphone=()',
  'geolocation=()',
  'payment=()',
  'usb=()',
  'serial=()',
  'hid=()',
  'bluetooth=()',
  'midi=()',
  'display-capture=()',
  'clipboard-write=(self)',
].join(', ');

const securityHeaders = [
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'Permissions-Policy', value: PERMISSIONS_POLICY },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  transpilePackages: ['@dtour/shared'],
  images: { remotePatterns: [{ protocol: 'https', hostname: '*.supabase.co' }] },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
};

// Source maps are uploaded to Sentry only when the host sets SENTRY_AUTH_TOKEN
// (with SENTRY_ORG and SENTRY_PROJECT) for the build (#15). Without it the
// config is unchanged and the build never contacts Sentry.
export default process.env.SENTRY_AUTH_TOKEN ? withSentryConfig(nextConfig, { silent: !process.env.CI, telemetry: false }) : nextConfig;
