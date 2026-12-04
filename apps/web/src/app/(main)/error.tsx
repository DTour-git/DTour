'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { ErrorNotice } from '@/components/ErrorNotice';
import { reportError } from '@/lib/monitoring';

// Any render or data error in a page of the main site. The shell (masthead, nav,
// Lounge) stays up because this boundary sits inside (main)/layout.tsx.
export default function MainError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
    reportError(error);
  }, [error]);
  return (
    <ErrorNotice
      kicker="Something went wrong"
      title="We couldn’t load this page."
      digest={error instanceof Error ? (error as Error & { digest?: string }).digest : undefined}
      actions={
        <>
          {/* retry() re-fetches the server data and re-renders; reset() would only re-render. */}
          <button className="btn btn-primary" onClick={() => retry()}>
            <Icon name="clock-counter-clockwise" size={17} />
            Try again
          </button>
          <Link href="/" className="btn btn-secondary" style={{ color: 'var(--color-text)' }}>
            Back to Today
          </Link>
        </>
      }
    >
      It’s probably a hiccup with the connection. Try again in a moment.
    </ErrorNotice>
  );
}
