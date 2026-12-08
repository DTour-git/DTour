import Link from 'next/link';
import { inline, inlineLines, linkTarget, mediaImageUrl, parse, type Inline } from '@dtour/shared';
import { Formula } from './Formula';

function Inl({ parts }: { parts: Inline[] }) {
  return (
    <>
      {parts.map((p, i) => {
        switch (p.t) {
          case 'b':
            return <b key={i}>{p.v}</b>;
          case 'i':
            return <i key={i}>{p.v}</i>;
          case 'code':
            return <code key={i}>{p.v}</code>;
          case 'math':
            return <Formula key={i} source={p.v} />;
          case 'link': {
            // Only DTour pages and http(s) links become links; javascript:, data:, intent: and the like stay text.
            const to = linkTarget(p.href);
            if (to.kind === 'internal')
              return (
                <Link key={i} href={to.path}>
                  {p.v}
                </Link>
              );
            if (to.kind === 'external')
              return (
                <a key={i} href={to.url} target="_blank" rel="noreferrer">
                  {p.v}
                </a>
              );
            return <span key={i}>{p.v}</span>;
          }
          default:
            return <span key={i}>{p.v}</span>;
        }
      })}
    </>
  );
}

/** Inline Markdown (bold, italic, code, links, maths) and @mentions for replies and Lounge messages, line by line. */
export function MentionText({ text }: { text: string }) {
  return (
    <div className="mention-text">
      {inlineLines(text).map((parts, i) => (
        <span key={i}>
          {i > 0 && <br />}
          <Inl parts={parts} />
        </span>
      ))}
    </div>
  );
}

// Only DTour's own uploads load; any other image is shown as a link (issue #43, and the CSP's img-src).
const imageSrc = (src: string) => mediaImageUrl(src, process.env.NEXT_PUBLIC_SUPABASE_URL);

/** Renders DTour markdown. `senior` quotes get the "From a senior" box. */
export function Markdown({
  source,
  size = 17,
  lineHeight = 1.65,
  allowImages,
}: {
  source: string;
  size?: number;
  lineHeight?: number;
  allowImages?: boolean;
}) {
  const blocks = parse(source, { allowImages, imageSrc });
  return (
    <div className="markdown" style={{ fontSize: size, lineHeight }}>
      {blocks.map((b, i) => {
        switch (b.t) {
          case 'h':
            // `##` and `###` sit right under the page's h1, so they are h2 and h3 that look like h3 and h4.
            return b.level === 3 ? (
              <h2 key={i} id={b.id} className="h3">
                <Inl parts={inline(b.text)} />
              </h2>
            ) : (
              <h3 key={i} id={b.id} className="h4">
                <Inl parts={inline(b.text)} />
              </h3>
            );
          case 'p':
            return (
              <p key={i}>
                <Inl parts={b.inl} />
              </p>
            );
          case 'ul':
            return (
              <ul key={i}>
                {b.items.map((it, k) => (
                  <li key={k}>
                    <Inl parts={it} />
                  </li>
                ))}
              </ul>
            );
          case 'quote':
            return (
              <blockquote
                key={i}
                style={{
                  margin: '0 0 15px',
                  paddingLeft: 14,
                  borderLeft: '2px solid var(--color-neutral-300)',
                  color: 'var(--color-neutral-800)',
                }}
              >
                <Inl parts={b.inl} />
              </blockquote>
            );
          case 'code':
            return <pre key={i}>{b.v}</pre>;
          case 'math':
            return <Formula key={i} source={b.v} display />;
          case 'img':
            return (
              // Plain <img>: uploads have no known size, and the local stack serves them from 127.0.0.1, which next/image refuses.
              // eslint-disable-next-line @next/next/no-img-element
              <img key={i} src={b.src} alt={b.alt} loading="lazy" style={{ maxWidth: '100%', borderRadius: 2, margin: '6px 0 16px' }} />
            );
          case 'senior':
            return (
              <div key={i} style={{ margin: '26px 0', padding: '20px 24px', background: 'var(--color-surface)', borderRadius: 2 }}>
                <div className="kicker" style={{ color: 'var(--color-accent-2-700)', marginBottom: 6 }}>
                  From a senior
                </div>
                <div style={{ font: 'italic 400 19px/1.5 var(--font-body)' }}>
                  <Inl parts={inline(b.quote)} />
                </div>
                {b.by && <div style={{ fontSize: 13.5, color: 'var(--color-neutral-700)', marginTop: 8 }}>— {b.by}</div>}
              </div>
            );
        }
      })}
    </div>
  );
}
