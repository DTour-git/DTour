import type { Metadata, Viewport } from 'next';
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

export const viewport: Viewport = { themeColor: '#f3f2f2', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={sourceSerif4.variable}>
      <body>{children}</body>
    </html>
  );
}
