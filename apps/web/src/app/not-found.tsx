import Link from 'next/link';
import { ErrorNotice } from '@/components/ErrorNotice';

// Fallback for URLs outside the main site (the main layout has its own 404).
export default function RootNotFound() {
  return (
    <ErrorNotice
      standalone
      kicker="404 · Page not found"
      title="This page went missing."
      actions={
        <Link href="/" className="btn btn-primary" style={{ color: 'var(--color-bg)' }}>
          Back to DTour
        </Link>
      }
    >
      It may have been deleted, or the link has a typo.
    </ErrorNotice>
  );
}
