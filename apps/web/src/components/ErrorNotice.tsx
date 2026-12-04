import Link from 'next/link';

// The error and not-found pages. The design doesn't cover them, so they follow the
// Broadsheet language: a thick-and-thin rule over a kicker, a display headline and
// an italic standfirst. `standalone` is for pages outside the site shell (sign-in,
// onboarding, or when the shell itself failed): it centres the notice and adds the
// masthead name so the page isn't anonymous.
export function ErrorNotice({
  kicker,
  title,
  children,
  actions,
  digest,
  standalone,
}: {
  kicker: string;
  title: string;
  children: React.ReactNode;
  actions: React.ReactNode;
  digest?: string;
  standalone?: boolean;
}) {
  const notice = (
    <div
      className={standalone ? undefined : 'px'}
      style={{ paddingTop: standalone ? 0 : 72, paddingBottom: standalone ? 0 : 96, maxWidth: 680 }}
    >
      <div style={{ borderTop: '3px solid var(--color-text)', borderBottom: '1px solid var(--color-text)', height: 3, marginBottom: 18 }} />
      <div className="kicker" style={{ color: 'var(--color-accent-2-700)' }}>
        {kicker}
      </div>
      <h1 className="display" style={{ fontSize: 46, margin: '10px 0 12px', letterSpacing: '-.025em' }}>
        {title}
      </h1>
      <p style={{ font: 'italic 400 19px/1.45 var(--font-body)', color: 'var(--color-neutral-800)', margin: 0 }}>{children}</p>
      <div style={{ display: 'flex', gap: 10, marginTop: 28, flexWrap: 'wrap' }}>{actions}</div>
      {digest && <div style={{ fontSize: 12.5, color: 'var(--color-neutral-700)', marginTop: 20 }}>Error code: {digest}</div>}
    </div>
  );
  if (!standalone) return notice;
  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: '48px 16px',
        background: 'var(--color-bg)',
        color: 'var(--color-text)',
      }}
    >
      <div style={{ width: '100%', maxWidth: 680 }}>
        <Link
          href="/"
          className="serif600"
          style={{ display: 'inline-block', fontSize: 28, letterSpacing: '-.02em', marginBottom: 28, color: 'var(--color-text)' }}
        >
          DTour
        </Link>
        {notice}
      </div>
    </main>
  );
}
