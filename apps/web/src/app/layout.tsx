import type { Metadata, Viewport } from 'next';
import { preconnect } from 'react-dom';
import { OPEN_GRAPH, SITE_URL } from '@/lib/seo';
import { sourceSerif4 } from './fonts';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'DTour — The campus, all in one place.', template: '%s · DTour' },
  description: 'News, boards, notes, societies, teams and the Lounge — for DTU students.',
  openGraph: OPEN_GRAPH,
  twitter: { card: 'summary_large_image' },
};

// Every page renders per request (it's per-user anyway), so each gets the nonce its Content Security
// Policy allows. A page prerendered at build time, like /login or the 404 page would otherwise be,
// would carry scripts without one, and the browser would refuse them.
export const dynamic = 'force-dynamic';

export const viewport: Viewport = { themeColor: '#f3f2f2', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Pages render on the server, so the browser's first contact with Supabase is usually a photo (the
  // home page's lead, a cover) or the Lounge's live connection. Opening the connection while the HTML
  // is still arriving saves its DNS and TLS round trips. Photos load without CORS and the client's
  // requests with it, which browsers keep in separate connection pools, so warm both.
  const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabase) {
    preconnect(supabase);
    preconnect(supabase, { crossOrigin: 'anonymous' });
  }
  return (
    <html lang="en" className={sourceSerif4.variable}>
      <body>{children}</body>
    </html>
  );
}
