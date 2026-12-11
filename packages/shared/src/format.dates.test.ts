import { describe, expect, it } from 'vitest';
import {
  isCalendarDate,
  POST_KIND_LABEL,
  ago,
  agoLong,
  chatTime,
  clock,
  dayNum,
  dayOfMonth,
  daysUntil,
  istDate,
  longDate,
  mobileDate,
  monthShort,
  monthYear,
  postKindTone,
  shortDate,
  timelineTime,
  weekdayCaps,
  weekdayShort,
} from './format';

// Every date is shown in IST (UTC+5:30), whatever time zone the device or server runs in.
const afternoon = '2026-10-17T08:32:00Z'; // Sat 17 Oct 2026, 2:02 pm IST
const sevenPm = '2026-10-17T13:30:00Z'; // 7:00 pm IST
const midnight = '2026-10-16T18:30:00Z'; // 12:00 am IST on the 17th (still the 16th in UTC)

describe('clock times in IST', () => {
  it('clock drops ":00" on the hour unless asked not to', () => {
    expect(clock(afternoon)).toBe('2:02 pm');
    expect(clock(sevenPm)).toBe('7 pm');
    expect(clock(sevenPm, false)).toBe('7:00 pm');
    expect(clock(midnight)).toBe('12 am');
  });

  it('timelineTime shows minutes without am/pm, and the hour with it', () => {
    expect(timelineTime(afternoon)).toBe('2:02');
    expect(timelineTime(sevenPm)).toBe('7 pm');
    expect(timelineTime(midnight)).toBe('12 am');
  });

  it('chatTime is always hour:minute', () => {
    expect(chatTime(afternoon)).toBe('2:02');
    expect(chatTime(sevenPm)).toBe('7:00');
    expect(chatTime(new Date(sevenPm))).toBe('7:00');
  });
});

describe('calendar dates in IST', () => {
  const d = new Date(afternoon);

  it('names the day, month and year', () => {
    expect(longDate(d)).toBe('Saturday, 17 October 2026');
    expect(mobileDate(d)).toBe('Sat, 17 Oct');
    expect(shortDate(afternoon)).toBe('17 Oct');
    expect(dayOfMonth(d)).toBe('17');
    expect(weekdayShort(d)).toBe('Sat');
    expect(monthShort(afternoon)).toBe('OCT');
    expect(weekdayCaps(afternoon)).toBe('SAT');
  });

  it('pads dayNum to two digits', () => {
    expect(dayNum('2026-10-04T06:00:00Z')).toBe('04');
    expect(dayNum(afternoon)).toBe('17');
  });

  it('uses the IST date just after midnight, not the UTC one', () => {
    expect(istDate(new Date(midnight))).toBe('2026-10-17');
    expect(shortDate(midnight)).toBe('17 Oct');
    expect(dayOfMonth(new Date(midnight))).toBe('17');
    expect(istDate(new Date('2026-10-17T18:29:00Z'))).toBe('2026-10-17');
    expect(istDate(new Date('2026-10-17T18:30:00Z'))).toBe('2026-10-18');
  });

  it('daysUntil counts from today in IST', () => {
    expect(daysUntil('2026-10-20', new Date(midnight))).toBe(3);
    expect(daysUntil('2026-10-17', new Date(afternoon))).toBe(0);
    expect(daysUntil('2026-10-10', new Date(afternoon))).toBe(-7);
  });
});

describe('ages', () => {
  const now = Date.parse(afternoon);
  const before = (ms: number) => new Date(now - ms).toISOString();
  const MIN = 60_000,
    HOUR = 60 * MIN,
    DAY = 24 * HOUR;

  it.each([
    [0, 'now'],
    [59_999, 'now'],
    [MIN, '1m'],
    [52 * MIN, '52m'],
    [HOUR, '1h'],
    [23 * HOUR + 59 * MIN, '23h'],
    [DAY, '1d'],
    [6 * DAY, '6d'],
    [7 * DAY, '10 Oct'],
  ])('ago %d ms → %s', (ms, text) => {
    expect(ago(before(ms), now)).toBe(text);
  });

  it.each([
    [30_000, 'just now'],
    [4 * MIN, '4 min ago'],
    [HOUR, '1 hr ago'],
    [2 * HOUR, '2 hours ago'],
    [DAY, 'Yesterday'],
    [2 * DAY, '2 days ago'],
    [7 * DAY, '1 week ago'],
    [14 * DAY, '2 weeks ago'],
    [29 * DAY, '4 weeks ago'],
    [30 * DAY, '17 Sep'],
  ])('agoLong %d ms → %s', (ms, text) => {
    expect(agoLong(before(ms), now)).toBe(text);
  });

  it('accepts a Date as well as an ISO string', () => {
    expect(ago(new Date(now - 3 * HOUR), now)).toBe('3h');
  });
});

describe('society post kinds', () => {
  it('labels each kind', () => {
    expect(POST_KIND_LABEL).toEqual({ event: 'Event', recruiting: 'Recruiting', workshop: 'Workshop', talk: 'Talk' });
  });

  it('gives events and recruiting the second accent', () => {
    expect(postKindTone('event')).toBe('accent2');
    expect(postKindTone('recruiting')).toBe('accent2');
    expect(postKindTone('workshop')).toBe('accent');
    expect(postKindTone('talk')).toBe('accent');
  });
});

describe('monthYear', () => {
  it('reads the month in IST, not UTC', () => {
    // 20:00 UTC on 30 Sep is 1:30 am on 1 Oct in India.
    expect(monthYear('2026-09-30T20:00:00Z')).toBe('Oct 2026');
    expect(monthYear('2026-12-31T19:00:00Z')).toBe('Jan 2027');
    expect(monthYear(new Date('2026-03-15T06:00:00Z'))).toBe('Mar 2026');
  });
});

describe('isCalendarDate', () => {
  it('accepts real dates written YYYY-MM-DD', () => {
    for (const d of ['2026-02-28', '2028-02-29', '2026-12-31', '2026-01-01']) expect(isCalendarDate(d), d).toBe(true);
  });
  it('refuses impossible dates and other shapes', () => {
    for (const d of ['2026-02-31', '2026-02-29', '2026-13-01', '2026-00-10', '2026-1-5', '05-01-2026', '2026-01-01 ', '', 'soon'])
      expect(isCalendarDate(d), d).toBe(false);
  });
});
