import { describe, expect, it } from 'vitest';
import {
  githubUser,
  linkedinUser,
  ago,
  agoLong,
  compact,
  dateline,
  daysBetween,
  deadlineText,
  fileSize,
  flair,
  fromIstInput,
  initials,
  istDate,
  istInput,
  n,
  ordinalSem,
  suspensionText,
  weekOfSem,
  yearLabel,
} from './format';

const MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;

describe('relative ages at their boundaries', () => {
  const now = Date.parse('2026-10-17T08:32:00Z');
  const before = (ms: number) => new Date(now - ms).toISOString();

  it.each([
    [MIN - 1, 'now'],
    [HOUR - 1, '59m'],
    [DAY - 1, '23h'],
    [7 * DAY - 1, '6d'],
  ])('ago one millisecond before a step (%d ms) stays on the smaller unit: %s', (ms, text) => {
    expect(ago(before(ms), now)).toBe(text);
  });

  it.each([
    [MIN - 1, 'just now'],
    [MIN, '1 min ago'],
    [HOUR - 1, '59 min ago'],
    [2 * HOUR - 1, '1 hr ago'],
    [DAY - 1, '23 hours ago'],
    [2 * DAY - 1, 'Yesterday'],
    [7 * DAY - 1, '6 days ago'],
    [14 * DAY - 1, '1 week ago'],
    [30 * DAY - 1, '4 weeks ago'],
  ])('agoLong at %d ms → %s', (ms, text) => {
    expect(agoLong(before(ms), now)).toBe(text);
  });

  it('treats a timestamp slightly in the future (clock skew) as just posted', () => {
    expect(ago(new Date(now + 5 * MIN).toISOString(), now)).toBe('now');
    expect(agoLong(new Date(now + 5 * MIN).toISOString(), now)).toBe('just now');
  });

  it('falls back to the IST calendar date, which can differ from the UTC one', () => {
    // 20:00 UTC on 1 Oct is 1:30 am IST on 2 Oct.
    expect(ago('2026-10-01T20:00:00Z', now)).toBe('2 Oct');
    expect(agoLong('2026-09-01T20:00:00Z', now)).toBe('2 Sep');
  });

  it('works across a year boundary', () => {
    const jan = Date.parse('2027-01-01T00:00:00Z');
    expect(agoLong('2026-12-31T23:00:00Z', jan)).toBe('1 hr ago');
    expect(ago('2026-12-01T00:00:00Z', jan)).toBe('1 Dec');
  });
});

describe('IST calendar days', () => {
  it('istDate flips at 18:30 UTC, IST midnight', () => {
    expect(istDate(new Date('2026-12-31T18:29:59.999Z'))).toBe('2026-12-31');
    expect(istDate(new Date('2026-12-31T18:30:00Z'))).toBe('2027-01-01');
  });

  it('daysBetween handles leap years, month ends and reversed order', () => {
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2);
    expect(daysBetween('2027-02-28', '2027-03-01')).toBe(1);
    expect(daysBetween('2026-11-05', '2026-10-17')).toBe(-19);
    expect(daysBetween('2026-10-17', '2026-10-17')).toBe(0);
  });

  it('dateline starts at Vol. 1 · No. 1 on launch day and turns the volume after 365 days', () => {
    expect(dateline('2026-03-18', new Date('2026-03-18T00:00:00+05:30'))).toEqual({ vol: 1, no: 1 });
    expect(dateline('2026-03-18', new Date('2027-03-17T12:00:00+05:30'))).toEqual({ vol: 1, no: 365 });
    expect(dateline('2026-03-18', new Date('2027-03-18T12:00:00+05:30'))).toEqual({ vol: 2, no: 366 });
  });

  it('weekOfSem never goes below week 1, even before the semester starts', () => {
    expect(weekOfSem('2026-08-03', new Date('2026-07-01T12:00:00+05:30'))).toBe(1);
    expect(weekOfSem('2026-08-03', new Date('2026-08-09T12:00:00+05:30'))).toBe(1);
    expect(weekOfSem('2026-08-03', new Date('2026-08-10T12:00:00+05:30'))).toBe(2);
  });

  it('deadlineText at each step', () => {
    const now = new Date('2026-10-17T23:59:00+05:30');
    expect(deadlineText('2026-10-17', null, now)).toBe('Closes today');
    expect(deadlineText('2026-10-16', null, now)).toBe('Closed');
    expect(deadlineText('2026-10-23', null, now)).toBe('6 days left');
    expect(deadlineText('2026-10-24', null, now)).toBe('1 week left');
    expect(deadlineText('2026-10-30', null, now)).toBe('1 week left');
    expect(deadlineText('2026-10-31', null, now)).toBe('2 weeks left');
    expect(deadlineText('2026-10-17', '', now)).toBe('Closes today');
  });
});

describe('IST form values', () => {
  it('accepts a space or T between date and time, and surrounding whitespace', () => {
    expect(fromIstInput('  2026-11-24 14:30 ')).toBe('2026-11-24T09:00:00.000Z');
    expect(fromIstInput('2026-11-24T00:00')).toBe('2026-11-23T18:30:00.000Z');
  });

  it('refuses dates and times that do not exist instead of rolling them over (bug fixed)', () => {
    expect(fromIstInput('2026-02-30 10:00')).toBeNull();
    expect(fromIstInput('2026-04-31 10:00')).toBeNull();
    expect(fromIstInput('2026-11-24 24:00')).toBeNull();
    expect(fromIstInput('2026-11-24 23:60')).toBeNull();
    expect(fromIstInput('2028-02-29 10:00')).toBe('2028-02-29T04:30:00.000Z');
  });

  it('refuses empty, partial and over-long input', () => {
    for (const s of ['', '2026-11-24', '14:30', '2026-11-24 14:30:00', '2026-11-24T14:30Z', '२०२६-११-२४ १४:३०']) {
      expect(fromIstInput(s)).toBeNull();
    }
  });

  it('istInput round-trips every quarter hour of a day', () => {
    for (let m = 0; m < 24 * 60; m += 15) {
      const hh = String(Math.floor(m / 60)).padStart(2, '0');
      const mm = String(m % 60).padStart(2, '0');
      const v = `2026-12-31T${hh}:${mm}`;
      expect(istInput(fromIstInput(v)!)).toBe(v);
    }
  });
});

describe('numbers at the edges', () => {
  it('n treats null and undefined as 0 and keeps negatives', () => {
    expect(n(undefined)).toBe('0');
    expect(n(-1240)).toBe('-1,240');
    expect(n(1234567)).toBe('1,234,567');
  });

  it('compact around 1k and 100k', () => {
    expect(compact(null)).toBe('0');
    expect(compact(999)).toBe('999');
    expect(compact(1000)).toBe('1k');
    expect(compact(1049)).toBe('1k');
    expect(compact(1050)).toBe('1.1k');
    expect(compact(99_949)).toBe('99.9k');
    expect(compact(99_950)).toBe('100k');
    expect(compact(100_499)).toBe('100k');
  });

  it('fileSize never says "0 KB" for a non-empty file, nor "1024 KB" (bug fixed)', () => {
    expect(fileSize(1)).toBe('1 KB');
    expect(fileSize(511)).toBe('1 KB');
    expect(fileSize(1536)).toBe('2 KB');
    expect(fileSize(1024 * 1024 - 1)).toBe('1.0 MB');
    expect(fileSize(1024 * 1024)).toBe('1.0 MB');
    expect(fileSize(-5)).toBe('');
    expect(fileSize(null)).toBe('');
    expect(fileSize(undefined)).toBe('');
  });
});

describe('people at the edges', () => {
  it('flair uses the last two digits and needs both parts', () => {
    expect(flair('ECE', 2030)).toBe("ECE '30");
    expect(flair('', 2028)).toBeNull();
    expect(flair('COE', 0)).toBeNull();
    expect(flair('COE', undefined)).toBeNull();
  });

  it('yearLabel and ordinalSem cover all eight semesters', () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((s) => yearLabel(s))).toEqual([
      '1st year',
      '1st year',
      '2nd year',
      '2nd year',
      '3rd year',
      '3rd year',
      '4th year',
      '4th year',
    ]);
    expect([1, 2, 3, 4, 8].map(ordinalSem)).toEqual(['1st', '2nd', '3rd', '4th', '8th']);
    expect(yearLabel(0)).toBeNull();
    expect(yearLabel(undefined)).toBeNull();
  });

  it('initials from names with several separators, Hindi and empty input', () => {
    expect(initials('Aarav Kumar')).toBe('AK');
    expect(initials('a-b c')).toBe('AB');
    expect(initials('x')).toBe('X');
    expect(initials('')).toBe('');
    expect(initials('@')).toBe('');
    expect(initials('राहुल शर्मा')).toBe('रश');
  });

  it('initials never cut an emoji in half (bug fixed)', () => {
    expect(initials('😀 smile')).toBe('😀S');
    expect(initials('a😀')).toBe('A😀');
    expect(initials('😀')).toBe('😀');
    expect(initials('😀 smile')).not.toMatch(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/);
  });
});

describe('suspensionText', () => {
  it('shows minutes even on the hour and keeps a Hindi reason as written', () => {
    expect(suspensionText({ reason: 'गाली-गलौज', ends_at: '2026-12-02T13:30:00Z' })).toBe(
      'You’re suspended from writing until 2 Dec, 7:00 pm IST. Reason: गाली-गलौज',
    );
  });
});

describe('githubUser', () => {
  it('takes the username from a name, an @name or a pasted URL', () => {
    for (const raw of [
      'priya-s',
      '@priya-s',
      ' priya-s ',
      'https://github.com/priya-s',
      'github.com/priya-s/',
      'https://www.github.com/priya-s/dtour?tab=repos',
    ])
      expect(githubUser(raw), raw).toBe('priya-s');
  });
  it('gives null for nothing usable', () => {
    for (const raw of ['', null, undefined, '   ', 'https://github.com/', 'not a name', '-starts-with-dash', 'a'.repeat(40)])
      expect(githubUser(raw), String(raw)).toBeNull();
  });
});

describe('linkedinUser', () => {
  it('takes the profile name from a name, an @name or a pasted URL', () => {
    for (const raw of [
      'priya-s',
      '@priya-s',
      'https://www.linkedin.com/in/priya-s/',
      'linkedin.com/in/priya-s?utm_source=share',
      'https://in.linkedin.com/in/priya-s',
    ])
      expect(linkedinUser(raw), raw).toBe('priya-s');
    expect(linkedinUser('https://www.linkedin.com/in/%E0%A4%AA%E0%A5%8D%E0%A4%B0%E0%A4%BF%E0%A4%AF%E0%A4%BE')).toBe('प्रिया');
  });
  it('gives null for nothing usable', () => {
    for (const raw of ['', null, 'https://www.linkedin.com/company/dtu', 'no spaces allowed', 'ab'])
      expect(linkedinUser(raw), String(raw)).toBeNull();
  });
});

describe('compact at the edges', () => {
  it('rolls over to millions instead of showing 1000k', () => {
    expect(compact(99_949)).toBe('99.9k');
    expect(compact(99_950)).toBe('100k');
    expect(compact(999_499)).toBe('999k');
    expect(compact(999_500)).toBe('1M');
    expect(compact(1_000_000)).toBe('1M');
    expect(compact(1_250_000)).toBe('1.3M');
    expect(compact(250_000_000)).toBe('250M');
  });
  it('keeps the sign on negative scores', () => {
    expect(compact(-3)).toBe('-3');
    expect(compact(-1500)).toBe('-1.5k');
    expect(compact(-2_000_000)).toBe('-2M');
  });
});
