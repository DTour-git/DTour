'use client';

import { useEffect } from 'react';
import { ErrorNotice } from '@/components/ErrorNotice';
import { reportError } from '@/lib/monitoring';
import { sourceSerif4 } from './fonts';
import './globals.css';

// Last-resort error screen when even the root layout fails. It replaces that
// layout, so it brings its own <html>, font and styles.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    reportError(error);
  }, [error]);
  return (
    <html lang="en" className={sourceSerif4.variable}>
      <body>
        <title>Something went wrong · DTour</title>
        <ErrorNotice
          standalone
          kicker="Something went wrong"
          title="DTour hit a snag."
          digest={error instanceof Error ? (error as Error & { digest?: string }).digest : undefined}
          actions={
            <button className="btn btn-primary" onClick={() => retry()}>
              Try again
            </button>
          }
        >
          Something broke on our side. Try again in a moment.
        </ErrorNotice>
      </body>
    </html>
  );
}
