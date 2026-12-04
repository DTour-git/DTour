'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { ErrorNotice } from '@/components/ErrorNotice';
import { reportError } from '@/lib/monitoring';

// Errors outside the main site's own boundary: sign-in, onboarding, and the main
// layout itself (the shell's data failed to load, so there's no shell to show).
export default function RootError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
    reportError(error);
  }, [error]);
  return (
    <ErrorNotice
      standalone
      kicker="Something went wrong"
      title="We couldn’t load this page."
      digest={error instanceof Error ? (error as Error & { digest?: string }).digest : undefined}
      actions={
        <>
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
