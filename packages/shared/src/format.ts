// Formatting helpers shared by web and mobile. All dates are shown in IST.

const TZ = 'Asia/Kolkata';
const MIN = 60_000,
  HOUR = 60 * MIN,
  DAY = 24 * HOUR;

/** "2h", "52m", "3d" — compact age used in meta rows. */
export function ago(iso: string | Date, now = Date.now()): string {
  const d = now - new Date(iso).getTime();
  if (d < MIN) return 'now';
  if (d < HOUR) return `${Math.floor(d / MIN)}m`;
  if (d < DAY) return `${Math.floor(d / HOUR)}h`;
  if (d < 7 * DAY) return `${Math.floor(d / DAY)}d`;
  return shortDate(iso);
}

/** "4 min ago", "1 hr ago", "2 hours ago", "Yesterday", "3 days ago". */
export function agoLong(iso: string | Date, now = Date.now()): string {
  const d = now - new Date(iso).getTime();
  if (d < MIN) return 'just now';
  if (d < HOUR) return `${Math.floor(d / MIN)} min ago`;
  if (d < 2 * HOUR) return '1 hr ago';
  if (d < DAY) return `${Math.floor(d / HOUR)} hours ago`;
  if (d < 2 * DAY) return 'Yesterday';
  if (d < 7 * DAY) return `${Math.floor(d / DAY)} days ago`;
  if (d < 14 * DAY) return '1 week ago';
  if (d < 30 * DAY) return `${Math.floor(d / (7 * DAY))} weeks ago`;
  return shortDate(iso);
}

function parts(date: Date) {
  const f = new Intl.DateTimeFormat('en-GB', {
    timeZone: TZ,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(date);
  const get = (t: string) => f.find((p) => p.type === t)?.value ?? '';
  return {
    weekday: get('weekday'),
    day: get('day'),
    month: get('month'),
    year: get('year'),
    hour: get('hour'),
    minute: get('minute'),
    period: get('dayPeriod').toLowerCase(),
  };
}

export function shortDate(iso: string | Date): string {
  const p = parts(new Date(iso));
  return `${p.day} ${p.month.slice(0, 3)}`;
}

/** "Oct 2026": when a member joined, or a guide was last checked. */
export function monthYear(iso: string | Date): string {
  const p = parts(new Date(iso));
  return `${p.month.slice(0, 3)} ${p.year}`;
}

/** "2:05 pm", or "7 pm" on the hour. */
export function clock(iso: string | Date, dropZeroMinutes = true): string {
  const p = parts(new Date(iso));
  if (dropZeroMinutes && p.minute === '00') return `${p.hour} ${p.period}`;
  return `${p.hour}:${p.minute} ${p.period}`;
}

/** "8:02", "10:15", "7 pm", "12 am" — the Today timeline's time column. */
export function timelineTime(iso: string | Date): string {
  const p = parts(new Date(iso));
  if (p.minute === '00') return `${p.hour} ${p.period}`;
  return `${p.hour}:${p.minute}`;
}

/** Lounge message time "4:12". */
export function chatTime(iso: string | Date): string {
  const p = parts(new Date(iso));
  return `${p.hour}:${p.minute}`;
}

/** "Saturday, 17 October 2026" */
export function longDate(date = new Date()): string {
  const p = parts(date);
  return `${p.weekday}, ${p.day} ${p.month} ${p.year}`;
}

/** "Sat, 17 Oct" */
export function mobileDate(date = new Date()): string {
  const p = parts(date);
  return `${p.weekday.slice(0, 3)}, ${p.day} ${p.month.slice(0, 3)}`;
}

export function dayOfMonth(date = new Date()): string {
  return parts(date).day;
}
export function weekdayShort(date = new Date()): string {
  return parts(date).weekday.slice(0, 3);
}
export function monthShort(iso: string | Date): string {
  return parts(new Date(iso)).month.slice(0, 3).toUpperCase();
}
export function weekdayCaps(iso: string | Date): string {
  return parts(new Date(iso)).weekday.slice(0, 3).toUpperCase();
}
export function dayNum(iso: string | Date): string {
  return parts(new Date(iso)).day.padStart(2, '0');
}

/** Calendar date (YYYY-MM-DD) in IST. */
export function istDate(date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(date);
}

/** An ISO timestamp as "YYYY-MM-DDTHH:mm" in IST, the value of a datetime-local input. */
export function istInput(iso: string | Date): string {
  return new Date(new Date(iso).getTime() + 330 * MIN).toISOString().slice(0, 16);
}

/** "YYYY-MM-DDTHH:mm" (or with a space) typed in IST back to an ISO timestamp, or null if it isn't one. */
export function fromIstInput(s: string): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})$/.exec(s.trim());
  const d = m ? new Date(`${m[1]}T${m[2]}:00+05:30`) : null;
  // Date quietly rolls 30 Feb over to 2 Mar and 24:00 to the next day: only accept a real date and time.
  return d && !Number.isNaN(d.getTime()) && istInput(d) === `${m![1]}T${m![2]}` ? d.toISOString() : null;
}

/** Whether `s` is a real calendar date written YYYY-MM-DD (not 2026-02-31, which Postgres refuses in its own words). */
export function isCalendarDate(s: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && fromIstInput(`${s}T12:00`) !== null;
}

export function daysBetween(fromIsoDate: string, toIsoDate: string): number {
  return Math.round((Date.parse(toIsoDate) - Date.parse(fromIsoDate)) / DAY);
}

/** Days from today (IST) until a YYYY-MM-DD date. */
export function daysUntil(isoDate: string, now = new Date()): number {
  return daysBetween(istDate(now), isoDate);
}

/** "Vol. 1 · No. 214" */
export function dateline(launchDate: string, now = new Date()): { vol: number; no: number } {
  const days = daysBetween(launchDate, istDate(now));
  return { vol: Math.floor(days / 365) + 1, no: days + 1 };
}

export function weekOfSem(semStart: string, now = new Date()): number {
  return Math.max(1, Math.floor(daysBetween(semStart, istDate(now)) / 7) + 1);
}

/** 1240 → "1,240" */
export function n(v: number | null | undefined): string {
  return new Intl.NumberFormat('en-US').format(v ?? 0);
}

/** 31200 → "31.2k", 1800 → "1.8k", 940 → "940", 196000 → "196k" */
export function compact(v: number | null | undefined): string {
  const x = v ?? 0;
  // Scores can be negative: shorten the size, keep the sign.
  if (x < 0) return `-${compact(-x)}`;
  if (x < 1000) return String(x);
  // One decimal under 100 of a unit, none from there; a value that rounds up to 1,000k is 1M.
  const short = (y: number, unit: string) => `${y >= 99.95 ? Math.round(y) : y.toFixed(1).replace(/\.0$/, '')}${unit}`;
  return x < 999_500 ? short(x / 1000, 'k') : short(x / 1_000_000, 'M');
}

export function fileSize(bytes: number | null | undefined): string {
  const b = bytes ?? 0;
  if (b <= 0) return '';
  const kb = Math.max(1, Math.round(b / 1024));
  if (kb < 1024) return `${kb} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

/** Flair tag "COE '28" */
export function flair(branch: string | null | undefined, gradYear: number | null | undefined): string | null {
  if (!branch || !gradYear) return null;
  return `${branch} '${String(gradYear).slice(-2)}`;
}

export function yearLabel(semester: number | null | undefined): string | null {
  if (!semester) return null;
  const y = Math.ceil(semester / 2);
  return `${y}${['th', 'st', 'nd', 'rd'][y] ?? 'th'} year`;
}

export function ordinalSem(semester: number): string {
  return `${semester}${['th', 'st', 'nd', 'rd'][semester] ?? 'th'}`;
}

/** "AK" from "aarav.k", "SS" from "segfault_sneha", "H6" from "hostel_h6". */
export function initials(handleOrName: string): string {
  const parts = handleOrName
    .replace(/^@/, '')
    .split(/[\s._\-[\]]+/)
    .filter(Boolean);
  // Array.from splits by code point, so an emoji is never cut into half a surrogate pair.
  if (parts.length >= 2) return (Array.from(parts[0])[0] + Array.from(parts[1])[0]).toUpperCase();
  return Array.from(handleOrName.replace(/^@/, '')).slice(0, 2).join('').toUpperCase();
}

/** Team deadline: "3 days left", "1 week left", or a custom label. */
export function deadlineText(deadlineOn: string | null, label: string | null, now = new Date()): string {
  if (label) return label;
  if (!deadlineOn) return 'Rolling';
  const d = daysUntil(deadlineOn, now);
  if (d < 0) return 'Closed';
  if (d === 0) return 'Closes today';
  if (d === 1) return '1 day left';
  if (d < 7) return `${d} days left`;
  if (d < 14) return '1 week left';
  return `${Math.floor(d / 7)} weeks left`;
}

/** Society-post kicker kind label. */
export const POST_KIND_LABEL: Record<string, string> = {
  event: 'Event',
  recruiting: 'Recruiting',
  workshop: 'Workshop',
  talk: 'Talk',
};
export function postKindTone(kind: string): 'accent' | 'accent2' {
  return kind === 'event' || kind === 'recruiting' ? 'accent2' : 'accent';
}

/** "You’re suspended from writing until 2 Dec, 2:30 pm IST. Reason: spam" (#64). Same wording as public.suspension_message(). */
export function suspensionText(s: { reason: string; ends_at: string | null }): string {
  const until = s.ends_at ? ` until ${shortDate(s.ends_at)}, ${clock(s.ends_at, false)} IST` : '';
  return `You’re suspended from writing${until}. Reason: ${s.reason}`;
}

/** Where a thread's attached file lives in the Library: "Library › COE › Sem 3", or "Library › CO201" if the subject is unknown. */
export function libraryPath(subject: string, place: { branch: string; semester: number } | null): string {
  return place ? `Library › ${place.branch} › Sem ${place.semester}` : `Library › ${subject}`;
}

/**
 * The GitHub username in what a member typed: "priya-s", "@priya-s", or a pasted
 * "https://github.com/priya-s/dtour" all give "priya-s". Null when nothing usable is left.
 */
export function githubUser(raw: string | null | undefined): string | null {
  let s = (raw ?? '').trim();
  const url = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#\s]+)/i.exec(s);
  if (url) s = url[1];
  s = s.replace(/^@/, '').replace(/\/.*$/, '');
  return /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(s) ? s : null;
}

/**
 * The LinkedIn profile name in what a member typed: "priya-s", "@priya-s", or a pasted
 * "https://www.linkedin.com/in/priya-s/?utm=…" all give "priya-s". Null when nothing usable is left.
 */
export function linkedinUser(raw: string | null | undefined): string | null {
  let s = (raw ?? '').trim();
  const url = /^(?:https?:\/\/)?(?:[a-z]{2,3}\.)?linkedin\.com\/in\/([^/?#\s]+)/i.exec(s);
  if (url) {
    try {
      s = decodeURIComponent(url[1]);
    } catch {
      s = url[1];
    }
  }
  s = s.replace(/^@/, '').replace(/\/.*$/, '');
  return /^[\p{L}\p{M}\p{N}_-]{3,100}$/u.test(s) ? s : null;
}
