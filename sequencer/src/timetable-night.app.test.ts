// A club night in the timetable (R41-4): "Fr Sa 22:00 play the look, 04:00 everything off" with the
// 04:00 row a night's row closes on Saturday and Sunday at 04:00 (it never closed on Sunday, and the
// chip on Sunday 03:55 said "on Friday at 04:00"). Across the week's end and the clock changes.
import { describe, expect, it, beforeAll } from 'vitest';
import { current, inWords, nextUp, passed, nightsSaid, type ScheduleEntry } from './model/schedule';
import { emptyShow, parseShow, serializeShow } from './model/format';

beforeAll(() => { process.env.TZ = 'Europe/Berlin'; });

const open: ScheduleEntry = { id: 'o', at: '22:00', days: [5, 6], do: { do: 'goto', list: 'L', cue: 'club' } };
const close: ScheduleEntry = { id: 'c', at: '04:00', days: [5, 6], night: true, do: { do: 'off' } };
const T = [open, close];
const at = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo - 1, d, h, mi);
// what fires minute by minute from `from` to `to` (the app's own check: passed() since the last look)
function night(entries: ScheduleEntry[], from: Date, to: Date) {
  const out: string[] = [];
  for (let t = from.getTime(); t < to.getTime(); t += 60e3) {
    const e = passed(entries, new Date(t), new Date(t + 60e3));
    if (e) { const d = new Date(t + 60e3); out.push(`${['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'][d.getDay()]} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${e.id}`); }
  }
  return out;
}

describe('R41-4 a row after midnight closes the night it belongs to', () => {
  it('Saturday night: open at 22:00, closed at 04:00 on Sunday', () => {
    expect(night(T, at(2027, 1, 2, 21, 59), at(2027, 1, 3, 4, 5))).toEqual(['Sa 22:00 o', 'Su 04:00 c']);
  });
  it('a whole week: closes Saturday and Sunday at 04:00, never Friday (Thursday is no club night)', () => {
    expect(night(T, at(2027, 1, 4, 12), at(2027, 1, 11, 12))).toEqual(['Fr 22:00 o', 'Sa 04:00 c', 'Sa 22:00 o', 'Su 04:00 c']);
  });
  it('the chip on Sunday 03:55 says in 5 min (it said on Friday at 04:00)', () => {
    const n = nextUp(T, at(2027, 1, 3, 3, 55))!;
    expect(n.entry.id).toBe('c');
    expect(inWords(n.when, at(2027, 1, 3, 3, 55))).toBe('in 5 min');
  });
  it('a tablet started on Sunday at 05:00 keeps it closed (it put the club look on)', () => {
    expect(current(T, at(2027, 1, 3, 5))!.id).toBe('c');
    expect(current(T, at(2027, 1, 3, 1))!.id).toBe('o');     // in the night: open
  });
  it('the morning of the days instead (no night mark): as before, Friday and Saturday mornings', () => {
    const morning = { ...close, night: undefined };
    expect(night([open, morning], at(2027, 1, 4, 12), at(2027, 1, 11, 12))).toEqual(['Fr 04:00 c', 'Fr 22:00 o', 'Sa 04:00 c', 'Sa 22:00 o']);
  });
  it('the night of the week\'s end: a Sunday night row closes on Monday', () => {
    const sun: ScheduleEntry = { id: 's', at: '02:00', days: [0], night: true, do: { do: 'off' } };
    expect(night([sun], at(2027, 1, 3, 12), at(2027, 1, 5, 12))).toEqual(['Mo 02:00 s']);
    expect(nightsSaid(sun)).toBe('Su night');
    expect(nightsSaid(close)).toBe('Fr, Sa nights');
  });
  it('clocks go forward (28 March 2027): a 02:30 Saturday night row still fires once on Sunday', () => {
    const late: ScheduleEntry = { id: 'l', at: '02:30', days: [6], night: true, do: { do: 'off' } };
    const fired = night([late], at(2027, 3, 27, 20), at(2027, 3, 28, 12));
    expect(fired.length).toBe(1);
    expect(fired[0]).toMatch(/^Su 0[23]:30 l$/);
    // and a 04:00 close the same night on time
    expect(night(T, at(2027, 3, 27, 21), at(2027, 3, 28, 6))).toEqual(['Sa 22:00 o', 'Su 04:00 c']);
  });
  it('clocks go back (31 October 2027): the close fires once at 04:00 on Sunday', () => {
    expect(night(T, at(2027, 10, 30, 21), at(2027, 10, 31, 6))).toEqual(['Sa 22:00 o', 'Su 04:00 c']);
  });
  it('the file keeps night: true, drops anything else (the row stays)', () => {
    const s = emptyShow();
    s.settings.schedule = [close, { ...open, do: { do: 'off' }, night: 'yes' } as any];
    const back = parseShow(serializeShow(s));
    expect(back.settings.schedule![0].night).toBe(true);
    expect(back.settings.schedule![1].night).toBeUndefined();
    expect(back.settings.schedule!.length).toBe(2);
  });
});
