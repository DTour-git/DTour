import Link from 'next/link';
import { Icon } from '@/components/Icon';
import { ErrorNotice } from '@/components/ErrorNotice';

// notFound() anywhere in the main site, and unknown URLs under it: an unknown
// thread, board, guide, subject, library branch or handle.
export default function NotFound() {
  return (
    <ErrorNotice
      kicker="404 · Page not found"
      title="This page went missing."
      actions={
        <>
          <Link href="/" className="btn btn-primary" style={{ color: 'var(--color-bg)' }}>
            <Icon name="sun-horizon" size={17} />
            Back to Today
          </Link>
          <Link href="/boards" className="btn btn-secondary" style={{ color: 'var(--color-text)' }}>
            <Icon name="squares-four" size={17} />
            Browse the boards
          </Link>
        </>
      }
    >
      It may have been deleted, or the link has a typo. If it was someone’s profile, they may have changed their handle.
    </ErrorNotice>
  );
}
