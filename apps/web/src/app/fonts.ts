import localFont from 'next/font/local';

// Source Serif 4, self-hosted (see fonts/README.md): the build no longer
// downloads it from Google Fonts, which failed builds at random. Shared by the
// root layout and global-error.tsx, which replaces the layout when it fails.
export const sourceSerif4 = localFont({
  src: [
    { path: './fonts/source-serif-4-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: './fonts/source-serif-4-latin-400-italic.woff2', weight: '400', style: 'italic' },
    { path: './fonts/source-serif-4-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: './fonts/source-serif-4-latin-600-italic.woff2', weight: '600', style: 'italic' },
  ],
  variable: '--font-serif',
  display: 'swap',
  adjustFontFallback: 'Times New Roman',
});
