import { describe, expect, it } from 'vitest';
import { headings, inline, inlineLines, markdownExcerpt, parse, plain, slugify, splitMentions, wordCount } from './markdown';

describe('markdownExcerpt', () => {
  it('keeps inline and display maths intact in a compact preview', () => {
    expect(markdownExcerpt('Inline $x^2$\n\n$$\ny=1\n$$')).toEqual([
      { t: 'text', v: 'Inline ' },
      { t: 'math', v: 'x^2' },
      { t: 'text', v: ' ' },
      { t: 'math', v: 'y=1' },
    ]);
  });

  it('does not cut a formula in half at the excerpt limit', () => {
    expect(markdownExcerpt('Hi $x^2$', 4)).toEqual([
      { t: 'text', v: 'Hi ' },
      { t: 'text', v: '…' },
    ]);
  });

  it('retains inline formatting, link labels and code in a compact preview', () => {
    expect(markdownExcerpt('**bold** *italic* `code` [link](/wiki) @student\n\n```\nx=1\n```')).toEqual([
      { t: 'b', v: 'bold' },
      { t: 'text', v: ' ' },
      { t: 'i', v: 'italic' },
      { t: 'text', v: ' ' },
      { t: 'code', v: 'code' },
      { t: 'text', v: ' ' },
      { t: 'link', v: 'link', href: '/wiki' },
      { t: 'text', v: ' ' },
      { t: 'link', v: '@student', href: '/u/student' },
      { t: 'text', v: ' ' },
      { t: 'code', v: 'x=1' },
    ]);
  });
});

describe('parse', () => {
  it('reads headings, paragraphs and lists', () => {
    const blocks = parse('### 1. How grading works\n\nFirst line\nsame paragraph\n\n- one\n- two');
    expect(blocks[0]).toEqual({ t: 'h', level: 3, text: '1. How grading works', id: '1-how-grading-works' });
    expect(blocks[1]).toMatchObject({ t: 'p' });
    expect(blocks[2]).toMatchObject({ t: 'ul' });
    expect((blocks[2] as { items: unknown[] }).items).toHaveLength(2);
  });

  it('turns > [!senior] into a pull quote with attribution', () => {
    const [b] = parse('> [!senior] "Ask for old papers." — @offer_letter_pls, IT \'25');
    expect(b).toEqual({ t: 'senior', quote: '"Ask for old papers."', by: "@offer_letter_pls, IT '25" });
  });

  it('reads a standalone image line', () => {
    expect(parse('![photo](https://x.supabase.co/a.jpg)')).toEqual([{ t: 'img', alt: 'photo', src: 'https://x.supabase.co/a.jpg' }]);
  });

  it('omits image blocks without changing surrounding Markdown when images are disabled', () => {
    expect(parse('**Before**\n![photo](https://example.invalid/a.png)\nAfter', { allowImages: false })).toEqual([
      { t: 'p', inl: [{ t: 'b', v: 'Before' }] },
      { t: 'p', inl: [{ t: 'text', v: 'After' }] },
    ]);
  });

  it('shows only images imageSrc allows, and the rest as links', () => {
    const own = 'https://x.supabase.co/storage/v1/object/public/media/u/a.jpg';
    const imageSrc = (src: string) => (src === own ? src : null);
    expect(parse(`![photo](${own})`, { imageSrc })).toEqual([{ t: 'img', alt: 'photo', src: own }]);
    expect(parse('![Timetable](https://tracker.example/p.png?u=1)', { imageSrc })).toEqual([
      { t: 'p', inl: [{ t: 'link', v: 'Image: Timetable', href: 'https://tracker.example/p.png?u=1' }] },
    ]);
    expect(parse('![ ](https://tracker.example/p.png)', { imageSrc })).toEqual([
      { t: 'p', inl: [{ t: 'link', v: 'Image', href: 'https://tracker.example/p.png' }] },
    ]);
  });

  it('uses the address imageSrc returns', () => {
    expect(parse('![a](https://x.example/1.png)', { imageSrc: () => 'https://y.example/2.png' })).toEqual([
      { t: 'img', alt: 'a', src: 'https://y.example/2.png' },
    ]);
  });

  it('still drops every image when images are disabled, whatever imageSrc says', () => {
    expect(parse('![a](https://x.example/1.png)', { allowImages: false, imageSrc: () => null })).toEqual([]);
  });

  it('shows an image inside a line as a link, without a stray "!"', () => {
    expect(inline('see ![map](https://x.example/a.png) here')).toEqual([
      { t: 'text', v: 'see ' },
      { t: 'link', v: 'Image: map', href: 'https://x.example/a.png' },
      { t: 'text', v: ' here' },
    ]);
    expect(inline('![](https://x.example/a.png)')).toEqual([{ t: 'link', v: 'Image', href: 'https://x.example/a.png' }]);
    expect(inline('wow! [docs](https://x.example)')).toEqual([
      { t: 'text', v: 'wow! ' },
      { t: 'link', v: 'docs', href: 'https://x.example' },
    ]);
  });

  it('keeps code fences verbatim', () => {
    expect(parse('```\nconst a = 1;\n```')).toEqual([{ t: 'code', v: 'const a = 1;' }]);
  });

  it('parses standalone display maths and leaves code fences alone', () => {
    expect(parse('Before\n\n$$\na^2 + b^2\n= c^2\n$$\n\n$$x=1$$\n\n```\n$$x$$\n```')).toEqual([
      { t: 'p', inl: [{ t: 'text', v: 'Before' }] },
      { t: 'math', v: 'a^2 + b^2\n= c^2' },
      { t: 'math', v: 'x=1' },
      { t: 'code', v: '$$x$$' },
    ]);
    expect(parse('$$\nunclosed')).toEqual([{ t: 'p', inl: [{ t: 'text', v: '$$ unclosed' }] }]);
  });

  it('does not pair a stray $$ across a blank line or code fence', () => {
    expect(parse('$$\nx\n\ntext\n\n```\n$$\n```')).toEqual([
      { t: 'p', inl: [{ t: 'text', v: '$$ x' }] },
      { t: 'p', inl: [{ t: 'text', v: 'text' }] },
      { t: 'code', v: '$$' },
    ]);
  });

  it('does not join two display formulas on one line', () => {
    expect(parse('$$a^2$$ and $$b^2$$')).toEqual([{ t: 'p', inl: [{ t: 'text', v: '$$a^2$$ and $$b^2$$' }] }]);
  });

  it('headings() lists the table of contents', () => {
    expect(headings(parse('### A\n\ntext\n\n### B'))).toEqual([
      { text: 'A', id: 'a' },
      { text: 'B', id: 'b' },
    ]);
  });
});

describe('inline', () => {
  it('parses bold, italic, code and links', () => {
    const kinds = inline('**b** *i* `c` [l](/wiki/x)').map((p) => p.t);
    expect(kinds).toEqual(['b', 'text', 'i', 'text', 'code', 'text', 'link']);
  });

  it('recognizes inline maths and preserves escaped dollars, currency and code', () => {
    expect(inline('Let $x^2$ be ` $y$ ` and \\$5.')).toEqual([
      { t: 'text', v: 'Let ' },
      { t: 'math', v: 'x^2' },
      { t: 'text', v: ' be ' },
      { t: 'code', v: ' $y$ ' },
      { t: 'text', v: ' and ' },
      { t: 'text', v: '$' },
      { t: 'text', v: '5.' },
    ]);
    expect(inline('₹100 and $5 or ₹/$ 100')).toEqual([{ t: 'text', v: '₹100 and $5 or ₹/$ 100' }]);
    expect(inline('$5 and $10')).toEqual([{ t: 'text', v: '$5 and $10' }]);
    expect(inline('$unclosed')).toEqual([{ t: 'text', v: '$unclosed' }]);
    expect(inline('$\\frac{1}{2}$')).toEqual([{ t: 'math', v: '\\frac{1}{2}' }]);
  });

  it('keeps maths that uses \\to after a number', () => {
    expect(inline('$1 \\to 2$')).toEqual([{ t: 'math', v: '1 \\to 2' }]);
    expect(inline('$0 \\to \\infty$')).toEqual([{ t: 'math', v: '0 \\to \\infty' }]);
  });
});

describe('inlineLines', () => {
  it('keeps line breaks and ignores block syntax', () => {
    expect(inlineLines('Unit 1: trees\n## Unit 2: $x$\n- ![x](https://e.x/p.gif)')).toEqual([
      [{ t: 'text', v: 'Unit 1: trees' }],
      [
        { t: 'text', v: '## Unit 2: ' },
        { t: 'math', v: 'x' },
      ],
      [
        { t: 'text', v: '- ' },
        { t: 'link', v: 'Image: x', href: 'https://e.x/p.gif' },
      ],
    ]);
  });
});

describe('splitMentions', () => {
  it('links @handles to profiles, ignoring emails', () => {
    const parts = splitMentions('hi @Riya_codes and mail a@b.com');
    expect(parts).toContainEqual({ t: 'link', v: '@Riya_codes', href: '/u/riya_codes' });
    expect(parts.filter((p) => p.t === 'link')).toHaveLength(1);
  });
  it('drops a trailing full stop from the handle', () => {
    expect(splitMentions('thanks @aarav.k.')).toContainEqual({ t: 'link', v: '@aarav.k', href: '/u/aarav.k' });
  });
});

describe('helpers', () => {
  it('slugify, wordCount, plain', () => {
    expect(slugify('How to get a 9+ CGPA!')).toBe('how-to-get-a-9-cgpa');
    expect(wordCount('one two  three')).toBe(3);
    expect(plain('### Title\n\n**bold** text ![x](https://a/b.png)')).toBe('Title bold text');
  });
});
