// A timetable: at 17:00 the opening look, at 21:00 the evening one, after midnight the late one,
// DJ night on Fridays and Saturdays. Each entry does what a cue action does (play a cue of a list,
// start or release a list, blackout). It runs while the app is open (the tablet or laptop stays on).
//
// The rule is "what came since the last look": every few seconds the app plays the latest entry
// whose time came since it last looked (`passed`). A tablet that slept through 21:00, even past
// midnight, catches up when it wakes; one switched on later picks up what came while it was off;
// the very first time, with nothing playing, it puts on what should be on now (`current`). Editing
// an entry never fires it by itself: a time already past isn't "since the last look".
//
// A row after midnight can belong to the night it closes (R41-4, `night`): "Fr Sa, 04:00 everything
// off" with it is Saturday 04:00 and Sunday 04:00, the ends of Friday's and Saturday's nights, which
// is what a club means. Without it the days are the calendar days the time falls on (as before
// 1.18.0: that row closed on Friday and Saturday mornings and never on Sunday). The timetable sets
// it on a row with days whose time is before 06:00 (the edge Skip tonight uses), and a tap in the
// row makes it "that morning" instead.
//
// An entry can go by the sun instead ("30 min after sunset"): its time moves with the date, for the
// show's place (model/sun.ts). Its `at` is then kept at the day's time it was set on, which is what
// an older app that doesn't know the sun plays.
import type { CueAction } from './types';
import { sunTimes, type Place } from './sun';

export interface ScheduleEntry {
  id: string;
  at: string;          // "HH:MM", local time
  sun?: 'rise' | 'set';  // by the sun instead (then `at` is only for older apps)
  offset?: number;     // minutes after (negative: before) sunrise or sunset
  days?: number[];     // 0 = Sunday ... 6 = Saturday; none or empty: every day
  night?: true;        // (1.18.0) its days are the nights it ends: Fr = Friday night, Saturday's early hours
  sec?: number;        // (1.25.0, R61-1) the second in its minute (0..59; none: on the minute). Not by the sun
  count?: true;        // (1.25.0, R61-1) a moment counted down to: the last minute shown big, fired on the second
  do: CueAction;
}

export const minutesOf = (at: string) => { const [h, m] = String(at).split(':').map(Number); return Math.min(23, h || 0) * 60 + Math.min(59, m || 0); };
// What a show file may hold: well-formed entries only (a hand-written file mustn't stop the clock).
export const validEntry = (e: unknown): e is ScheduleEntry => !!e && typeof e === 'object' && typeof (e as ScheduleEntry).id === 'string'
  && /^([01]\d|2[0-3]):[0-5]\d$/.test(String((e as ScheduleEntry).at)) && !!(e as ScheduleEntry).do && typeof (e as ScheduleEntry).do === 'object'
  && (!(e as ScheduleEntry).days || (Array.isArray((e as ScheduleEntry).days) && (e as ScheduleEntry).days!.every((d) => Number.isInteger(d) && d >= 0 && d <= 6)))
  && ((e as ScheduleEntry).sun === undefined || (e as ScheduleEntry).sun === 'rise' || (e as ScheduleEntry).sun === 'set')
  && ((e as ScheduleEntry).offset === undefined || (Number.isFinite((e as ScheduleEntry).offset) && Math.abs((e as ScheduleEntry).offset!) <= 720))
  && ((e as ScheduleEntry).sec === undefined || (Number.isInteger((e as ScheduleEntry).sec) && (e as ScheduleEntry).sec! >= 0 && (e as ScheduleEntry).sec! <= 59));
/** the second in its minute an entry comes at (by the sun: on the minute) */
export const secOf = (e: ScheduleEntry) => (e.sun ? 0 : e.sec ?? 0);
const secOfDay = (d: Date) => d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds();
// (a night's row: the calendar day it falls on is the day after the night's)
const onDay = (e: ScheduleEntry, day: number) => !e.days?.length || e.days.includes(e.night ? (day + 6) % 7 : day);
/** before this minute of the day a row with days belongs to the night before, unless made "that morning" */
export const NIGHT_EDGE = 6 * 60;
const SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
/** a night row's days said: "Fr, Sa nights" (none for a row that isn't one) */
export const nightsSaid = (e: ScheduleEntry) => (e.night && e.days?.length ? `${e.days.map((d) => SHORT[d]).join(', ')} night${e.days.length > 1 ? 's' : ''}` : '');

// The minute of the day an entry comes on `day` (by the sun: that day's sunrise or sunset there,
// plus its offset). None when the sun doesn't rise or set that day (far north).
export function minuteOn(e: ScheduleEntry, day: Date, place?: Place): number | undefined {
  if (!e.sun || !place) return minutesOf(e.at);
  const t = sunTimes(day, place)[e.sun];
  if (t === undefined) return undefined;
  const d = new Date(t + (e.offset ?? 0) * 60e3), m = d.getHours() * 60 + d.getMinutes();
  // an offset that runs over midnight stays on its day (the far ends of the day)
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime()) / 864e5);
  return days < 0 ? 0 : days > 0 ? 23 * 60 + 59 : m;
}
const hhmmOf = (m: number, sec = 0) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}${sec ? `:${String(sec).padStart(2, '0')}` : ''}`;
/** the time a row says, with its seconds when it has them ("23:59:50") */
export const atSaid = (e: ScheduleEntry) => `${e.at}${secOf(e) ? `:${String(secOf(e)).padStart(2, '0')}` : ''}`;
// the time an entry says, for that day ("21:00", or today's "17:42" for "at sunset")
export const timeOn = (e: ScheduleEntry, day: Date, place?: Place) => { const m = minuteOn(e, day, place); return m === undefined ? '' : hhmmOf(m); };

// The latest entry whose time came in (from, to] (by the clock, over the days in between).
export function passed(entries: ScheduleEntry[], from: Date, to: Date, place?: Place): ScheduleEntry | undefined { return passedWhen(entries, from, to, place)?.entry; }
// ... and the moment it came (ms since 1970): how late a catch-up is (R61-6), the moment a row fires as of (R61-1)
export function passedWhen(entries: ScheduleEntry[], from: Date, to: Date, place?: Place): { entry: ScheduleEntry; at: number } | undefined {
  let best: ScheduleEntry | undefined, bestT = -Infinity;
  for (let d = 0; d < 8; d++) {
    const day = new Date(to.getFullYear(), to.getMonth(), to.getDate() - d);
    if (new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1).getTime() <= from.getTime()) break;   // (a day isn't always 24 h: the clocks change)
    for (const e of entries) {
      if (!onDay(e, day.getDay())) continue;
      const m = minuteOn(e, day, place);
      if (m === undefined) continue;
      const t = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(m / 60), m % 60, secOf(e)).getTime();
      if (t > from.getTime() && t <= to.getTime() && t > bestT) { best = e; bestT = t; }
    }
  }
  return best ? { entry: best, at: bestT } : undefined;
}

// What should be on now: the entry whose time came last, today or on the days before (a tablet
// switched on at 00:30 shows last night's 21:00 look, not nothing).
export function current(entries: ScheduleEntry[], now: Date, place?: Place): ScheduleEntry | undefined {
  const secs = secOfDay(now);
  for (let d = 0; d < 8; d++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - d);
    const c = byTime(entries, day, place).filter(([e, m]) => onDay(e, day.getDay()) && (d > 0 || m * 60 + secOf(e) <= secs));
    if (c.length) return c[c.length - 1][0];
  }
  return undefined;
}
// a day's entries with their minute, earliest first (ones that don't come that day left out)
const byTime = (entries: ScheduleEntry[], day: Date, place?: Place) =>
  entries.map((e) => [e, minuteOn(e, day, place)] as const).filter((x): x is readonly [ScheduleEntry, number] => x[1] !== undefined).sort((a, b) => a[1] * 60 + secOf(a[0]) - (b[1] * 60 + secOf(b[0])));

// The next entry to come (today later, or the next days), and when.
export function nextUp(entries: ScheduleEntry[], now: Date, place?: Place): { entry: ScheduleEntry; when: Date } | undefined {
  const secs = secOfDay(now);
  for (let d = 0; d < 8; d++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d);
    const todays = byTime(entries, day, place).filter(([e, m]) => onDay(e, day.getDay()) && (d > 0 || m * 60 + secOf(e) > secs));
    if (todays.length) {
      const [e, m] = todays[0];
      return { entry: e, when: new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(m / 60), m % 60, secOf(e)) };
    }
  }
  return undefined;
}

// When an entry that just ran was due, said the way people say it: "21:00", or "Sunday 11:00"
// when it was another day (a tablet that caught up after a weekend).
export function whenSaid(e: ScheduleEntry, now: Date, place?: Place): string {
  const m = minuteOn(e, now, place), secs = secOfDay(now);
  if (onDay(e, now.getDay()) && m !== undefined && m * 60 + secOf(e) <= secs) return hhmmOf(m, secOf(e));
  for (let d = 1; d < 8; d++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - d), dm = minuteOn(e, day, place);
    if (onDay(e, day.getDay()) && dm !== undefined) return `${d === 1 ? 'yesterday' : DAY_NAMES[day.getDay()]} ${hhmmOf(dm, secOf(e))}`;
  }
  return atSaid(e);
}
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// "in 2 h 46 min", "in 5 min", "tomorrow at 17:00", "on Friday at 22:00"
export function inWords(when: Date, now: Date): string {
  // (the last minute in seconds, "in 0:42": it said "in 1 min" down to the moment, R61-1)
  const ms = when.getTime() - now.getTime();
  if (ms < 59_500) return `in ${countSaid(ms)}`;
  const m = Math.round(ms / 60000);
  if (m < 60) return `in ${Math.max(1, m)} min`;
  if (m < 12 * 60) return `in ${Math.floor(m / 60)} h ${m % 60} min`;
  const hhmm = `${String(when.getHours()).padStart(2, '0')}:${String(when.getMinutes()).padStart(2, '0')}`;
  const days = Math.round((new Date(when.getFullYear(), when.getMonth(), when.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 864e5);
  return days <= 0 ? `at ${hhmm}` : days === 1 ? `tomorrow at ${hhmm}` : `on ${DAY_NAMES[when.getDay()]} at ${hhmm}`;
}

// ---- a moment counted down to (R61-1): "0:09", and which row is next to count down to
/** seconds left said as a clock, rounded up ("0:09"; 61 s: "1:01") */
export function countSaid(ms: number): string { const s = Math.max(0, Math.ceil(ms / 1000 - 1e-9)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
/** the next row marked Count down, when it comes (the next row of all, when it's one) */
export function nextCount(entries: ScheduleEntry[], now: Date, place?: Place): { entry: ScheduleEntry; when: Date } | undefined {
  const counts = entries.filter((e) => e.count);
  return counts.length ? nextUp(counts, now, place) : undefined;
}
