import { describe, expect, it } from 'vitest';
import { safeHref } from './links';
import { headings, inline, inlineLines, markdownExcerpt, parse, plain, slugify, splitMentions, wordCount, type Inline } from './markdown';

const links = (parts: Inline[]) => parts.filter((p): p is Extract<Inline, { t: 'link' }> => p.t === 'link');

describe('empty and whitespace-only input', () => {
  it('produces nothing', () => {
    expect(parse('')).toEqual([]);
    expect(parse('\n\n  \r\n\t')).toEqual([]);
    expect(inline('')).toEqual([]);
    expect(inlineLines('')).toEqual([[]]);
    expect(splitMentions('')).toEqual([]);
    expect(markdownExcerpt('')).toEqual([]);
    expect(plain('')).toBe('');
    expect(wordCount('')).toBe(0);
    expect(wordCount('   \n\t ')).toBe(0);
    expect(slugify('')).toBe('');
    expect(headings([])).toEqual([]);
  });

  it('a heading marker with no text is not a heading', () => {
    expect(parse('###')).toEqual([{ t: 'p', inl: [{ t: 'text', v: '###' }] }]);
  });

  it('a lone list marker or quote marker', () => {
    expect(parse('>')).toEqual([{ t: 'quote', inl: [] }]);
    expect(parse('-')).toEqual([{ t: 'p', inl: [{ t: 'text', v: '-' }] }]);
  });
});

describe('links a member can write', () => {
  it.each([
    '[click](javascript:alert(1))',
    '[click](JavaScript:alert(1))',
    '[click](data:text/html;base64,PHNjcmlwdD4=)',
    '[click](vbscript:msgbox)',
    '[click](//evil.example@dtu.ac.in)',
    '[click](https://dtu.ac.in@evil.example)',
  ])('parses %s as a link whose href the renderers refuse', (md) => {
    const [link] = links(inline(md));
    expect(link).toBeDefined();
    expect(safeHref(link.href)).toBeNull();
  });

  it('a link URL ends at the first ")", so nothing after it leaks into the href', () => {
    expect(inline('[x](javascript:alert(1))')).toEqual([
      { t: 'link', v: 'x', href: 'javascript:alert(1' },
      { t: 'text', v: ')' },
    ]);
  });

  it('a URL with a space is not a link', () => {
    expect(links(inline('[x](java script:alert(1))'))).toEqual([]);
  });

  it('keeps ordinary web and DTour links usable', () => {
    expect(links(inline('[DTU](https://dtu.ac.in) and [board](/b/academics)')).map((l) => safeHref(l.href))).toEqual([
      'https://dtu.ac.in',
      '/b/academics',
    ]);
  });

  it('a link label that holds another "[" links only the innermost pair', () => {
    expect(inline('[a [b](/x)')).toEqual([
      { t: 'text', v: '[a ' },
      { t: 'link', v: 'b', href: '/x' },
    ]);
  });

  it('an image only becomes an image block with an http(s) source', () => {
    expect(parse('![x](javascript:alert(1))')[0]).toMatchObject({ t: 'p' });
    expect(parse('![x](data:image/png;base64,AAAA)')[0]).toMatchObject({ t: 'p' });
    expect(parse('![x](//evil.example/a.png)')[0]).toMatchObject({ t: 'p' });
    expect(parse('![x](HTTPS://a.example/p.png)')[0]).toMatchObject({ t: 'p' });
    expect(parse('![x](https://a.example/p.png)')[0]).toEqual({ t: 'img', alt: 'x', src: 'https://a.example/p.png' });
  });
});

describe('raw HTML', () => {
  it('stays plain text in every kind of block, for the renderers to escape', () => {
    const html = '<script>alert(1)</script><img src=x onerror=alert(1)>';
    expect(parse(html)).toEqual([{ t: 'p', inl: [{ t: 'text', v: html }] }]);
    expect(parse(`### ${html}`)[0]).toMatchObject({ t: 'h', text: html });
    expect(parse(`> ${html}`)).toEqual([{ t: 'quote', inl: [{ t: 'text', v: html }] }]);
    expect(parse(`- ${html}`)).toEqual([{ t: 'ul', items: [[{ t: 'text', v: html }]] }]);
    expect(inlineLines(html)).toEqual([[{ t: 'text', v: html }]]);
  });

  it('HTML inside a link label stays the label text', () => {
    expect(inline('[<b>hi</b>](/x)')).toEqual([{ t: 'link', v: '<b>hi</b>', href: '/x' }]);
  });

  it('a heading id never carries markup characters', () => {
    expect(parse('### <script>"x"</script>')[0]).toMatchObject({ id: 'script-x-script' });
  });
});

describe('unicode and Hindi text', () => {
  it('keeps Devanagari, emoji and combining marks intact', () => {
    const s = 'नमस्ते 🙏 दोस्तों — café';
    expect(parse(s)).toEqual([{ t: 'p', inl: [{ t: 'text', v: s }] }]);
    expect(inline('**ज़रूरी** *सूचना* `कोड`')).toEqual([
      { t: 'b', v: 'ज़रूरी' },
      { t: 'text', v: ' ' },
      { t: 'i', v: 'सूचना' },
      { t: 'text', v: ' ' },
      { t: 'code', v: 'कोड' },
    ]);
  });

  it('gives Hindi headings a usable, distinct anchor id (bug fixed: it used to be empty)', () => {
    expect(slugify('परीक्षा की तैयारी')).toBe('परीक्षा-की-तैयारी');
    expect(headings(parse('### परीक्षा\n\n### नतीजे'))).toEqual([
      { text: 'परीक्षा', id: 'परीक्षा' },
      { text: 'नतीजे', id: 'नतीजे' },
    ]);
  });

  it('slugify keeps ASCII ids exactly as before', () => {
    expect(slugify('How to get a 9+ CGPA!')).toBe('how-to-get-a-9-cgpa');
    expect(slugify('  --Unit 3: Trees & Graphs--  ')).toBe('unit-3-trees-graphs');
    expect(slugify('🙏🙏')).toBe('');
  });

  it('only ASCII letters, digits, dot and underscore form a mention', () => {
    expect(splitMentions('नमस्ते @राहुल')).toEqual([{ t: 'text', v: 'नमस्ते @राहुल' }]);
    expect(links(splitMentions('नमस्ते @rahul_k!'))).toEqual([{ t: 'link', v: '@rahul_k', href: '/u/rahul_k' }]);
  });

  it('mentions: too short, too long, after a word character and doubled @', () => {
    expect(links(splitMentions('@ab'))).toEqual([]);
    expect(links(splitMentions(`@${'a'.repeat(30)}`))[0].v).toBe(`@${'a'.repeat(24)}`);
    expect(links(splitMentions('x@abc'))).toEqual([]);
    expect(links(splitMentions('@@abc'))).toEqual([]);
    expect(links(splitMentions('(@abc)'))).toEqual([{ t: 'link', v: '@abc', href: '/u/abc' }]);
  });

  it('wordCount counts Hindi words by whitespace', () => {
    expect(wordCount('यह एक परीक्षा है')).toBe(4);
  });
});

describe('block edge cases', () => {
  it('an unclosed code fence runs to the end, keeping blank lines and markup verbatim', () => {
    expect(parse('```\n### not a heading\n\n- not a list')).toEqual([{ t: 'code', v: '### not a heading\n\n- not a list' }]);
  });

  it('CRLF line endings parse the same as LF', () => {
    expect(parse('### A\r\n\r\n- one\r\n- two')).toEqual(parse('### A\n\n- one\n- two'));
    expect(inlineLines('a\r\nb')).toEqual([[{ t: 'text', v: 'a' }], [{ t: 'text', v: 'b' }]]);
  });

  it('#### is level 4, ##### and # are not headings', () => {
    expect(parse('#### Small')[0]).toMatchObject({ t: 'h', level: 4 });
    expect(parse('## Two')[0]).toMatchObject({ t: 'h', level: 3 });
    expect(parse('# One')[0]).toMatchObject({ t: 'p' });
    expect(parse('##### Five')[0]).toMatchObject({ t: 'p' });
  });

  it('a senior quote with no attribution', () => {
    expect(parse('> [!senior] "Just start."')).toEqual([{ t: 'senior', quote: '"Just start."', by: null }]);
  });

  it('a paragraph right after a list starts a new block', () => {
    expect(parse('- a\nafter').map((b) => b.t)).toEqual(['ul', 'p']);
  });
});

describe('very long input', () => {
  // Thread and wiki bodies have no length limit in the database, and every viewer parses them.
  it.each([
    ['"[" repeated (bug fixed: was quadratic, ~10 s at 100k)', '['.repeat(100_000)],
    ['"[a" repeated', '[a'.repeat(50_000)],
    ['"![" repeated', '!['.repeat(50_000)],
    ['"](" repeated', ']('.repeat(50_000)],
    ['"*a " repeated', '*a '.repeat(30_000)],
    ['"$5 " repeated', '$5 '.repeat(30_000)],
    ['"`" repeated', '`'.repeat(100_000)],
    ['"@abc" repeated', '@abc'.repeat(25_000)],
  ])('parses %s in well under a second', (_, md) => {
    const t = performance.now();
    parse(md);
    plain(md);
    markdownExcerpt(md);
    expect(performance.now() - t).toBeLessThan(1000);
  });

  it('a 10,000-character paragraph survives whole', () => {
    const s = 'word '.repeat(2000).trim();
    expect(parse(s)).toEqual([{ t: 'p', inl: [{ t: 'text', v: s }] }]);
    expect(wordCount(s)).toBe(2000);
  });
});

describe('plain', () => {
  it('keeps text in brackets that is not a link URL (bug fixed: it used to be dropped)', () => {
    expect(plain('End-sem (tentative) on Monday')).toBe('End-sem (tentative) on Monday');
    expect(plain('Read the [rules](/wiki/rules) (all of them)')).toBe('Read the rules (all of them)');
  });

  it('drops images and markup characters', () => {
    expect(plain('![photo](https://a.example/p.png) **bold** `code` $x$ > quote')).toBe('bold code x quote');
  });

  it('truncates to exactly max characters with an ellipsis', () => {
    const s = plain('a'.repeat(500), 200);
    expect(s).toHaveLength(200);
    expect(s.endsWith('…')).toBe(true);
    expect(plain('short', 200)).toBe('short');
    expect(plain('a'.repeat(200), 200)).toBe('a'.repeat(200));
  });

  it('never ends on half an emoji (bug fixed)', () => {
    expect(plain('😀'.repeat(5), 4)).toBe('😀…');
    expect(plain('नमस्ते '.repeat(50), 20).endsWith('…')).toBe(true);
  });
});

describe('markdownExcerpt', () => {
  it('a limit of 0 gives only the ellipsis', () => {
    expect(markdownExcerpt('hello', 0)).toEqual([{ t: 'text', v: '…' }]);
  });

  it('cuts plain text exactly at the limit and collapses whitespace', () => {
    expect(markdownExcerpt('one   two\tthree', 7)).toEqual([
      { t: 'text', v: 'one two' },
      { t: 'text', v: '…' },
    ]);
  });

  it('keeps a link href whole when it cuts the label', () => {
    expect(markdownExcerpt('[a long label](/wiki/x)', 6)).toEqual([
      { t: 'link', v: 'a long', href: '/wiki/x' },
      { t: 'text', v: '…' },
    ]);
  });

  it('previews an image as its alt text', () => {
    expect(markdownExcerpt('![Campus map](https://a.example/m.png)')).toEqual([{ t: 'text', v: 'Campus map' }]);
  });
});
