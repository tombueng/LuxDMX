// @vitest-environment happy-dom
// Review 61 (a countdown party): the timetable and the Autopilot (R61-2), a moment on the second with
// its countdown (R61-1, R61-10), and what a laptop that slept over 23:59 does (R61-6).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp, type App } from './app.harness';
import { countSaid, inWords, nextCount, nextUp, passedWhen, validEntry, type ScheduleEntry } from './model/schedule';
import { emptyShow, parseShow } from './model/format';

const Y = 2026;
const at = (h: number, m: number, s = 0, next = false) => new Date(Y, 11, next ? 32 : 31, h, m, s);
const manual = { mode: 'manual' };
const wait = (t: number) => ({ mode: 'wait', time: t });

// six dimmers; the Looks list the Autopilot plays, and a Midnight list: wait 50 s, 10..1 a second
// each at a tenth more each, Burst at full
async function party() {
  const r = await freshApp();
  const s = r.app.show;
  for (let i = 0; i < 6; i++) s.fixtures.push({ id: `p${i}`, name: `PAR ${i + 1}`, typeId: 'gen-dimmer', mode: '', universe: 0, address: i + 1, x: 0.1 * i, y: 0.5 } as never);
  const all = (v: number) => Object.fromEntries(s.fixtures.map((f: { id: string }) => [f.id, { intensity: v }]));
  s.cueLists.push({ id: 'L', name: 'Looks', end: 'loop', cues: [
    { id: 'a', name: 'Party', values: all(1), fade: 0, advance: manual },
    { id: 'b', name: 'Calm', values: all(0.6), fade: 0, advance: manual },
    { id: 'red', name: 'Red storm', values: all(0.9), fade: 0, advance: manual },
  ] } as never);
  const cues: unknown[] = [{ id: 'mw', name: 'Wait', values: {}, fade: 0, advance: wait(50) }];
  for (let n = 10; n >= 1; n--) cues.push({ id: `m${n}`, name: String(n), values: all((11 - n) / 10), fade: 0, advance: wait(1) });
  cues.push({ id: 'mb', name: 'Burst', values: all(1), fade: 0, advance: wait(8) });
  s.cueLists.push({ id: 'M', name: 'Midnight', end: 'release', priority: 'high', cues } as never);
  s.cueLists.push({ id: 'C', name: 'Count', end: 'release', cues: [{ id: 'c0', name: 'Burst', values: all(1), fade: 0, advance: wait(5) }] } as never);
  r.app.goList = 'L';
  r.app.checkpoint();
  return r;
}
const cueOf = (app: App, id: string) => { const l = app.show.cueLists.find((x: { id: string }) => x.id === id), st = app.engine.status(id); return st.running && !st.releasing ? l.cues[st.index].name : '-'; };

afterEach(() => { vi.useRealTimers(); });

describe('R61-1 a row on the second, counted down to', () => {
  const e = (o: Partial<ScheduleEntry>): ScheduleEntry => ({ id: 'x', at: '00:00', do: { do: 'off' }, ...o });
  it('seconds in a row: passed, next up and its moment say them', () => {
    const row = e({ at: '23:59', sec: 50, count: true });
    expect(validEntry(row)).toBe(true);
    expect(validEntry(e({ sec: 60 }))).toBe(false);
    expect(passedWhen([row], at(23, 59, 49), at(23, 59, 49, false))).toBeUndefined();
    expect(passedWhen([row], at(23, 59, 45), at(23, 59, 50))?.at).toBe(at(23, 59, 50).getTime());
    expect(passedWhen([row], at(23, 59, 50), at(23, 59, 55))).toBeUndefined();   // (once)
    expect(nextUp([row], at(23, 59, 10))?.when.getTime()).toBe(at(23, 59, 50).getTime());
    expect(nextCount([e({ id: 'n' }), row], at(23, 0))?.entry.id).toBe('x');
  });
  it('the last minute is said in seconds, rounded up', () => {
    expect(countSaid(9000)).toBe('0:09');
    expect(countSaid(8001)).toBe('0:09');
    expect(countSaid(0)).toBe('0:00');
    expect(inWords(at(0, 0, 0, true), at(23, 59, 52))).toBe('in 0:08');
    expect(inWords(at(0, 5, 0, true), at(23, 59, 52))).toBe('in 5 min');
  });
  it('a bad second is mended away, the row stays', () => {
    const f: any = emptyShow();
    f.settings.schedule = [{ id: 'a', at: '00:00', sec: 77, count: 'yes', do: { do: 'off' } }, { id: 'b', at: '23:59', sec: 50, count: true, do: { do: 'off' } }];
    const s = parseShow(JSON.stringify(f));
    expect(s.settings.schedule).toEqual([{ id: 'a', at: '00:00', do: { do: 'off' } }, { id: 'b', at: '23:59', sec: 50, count: true, do: { do: 'off' } }]);
  });
  it('fires on the second from the frame, as of that moment; the countdown counts in the last minute', async () => {
    const { app, tick } = await party();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at(23, 58, 0));
    app.show.settings.schedule = [{ id: 'nye', at: '00:00', count: true, do: { do: 'start', list: 'C' } }];
    tick(1);                                           // (first look: nothing plays, nothing was on before)
    vi.setSystemTime(at(23, 59, 50, false)); tick(1);
    expect(app.cdShown).toMatchObject({ id: 'nye', left: 10, said: '0:10' });
    vi.setSystemTime(new Date(at(0, 0, 0, true).getTime() - 30)); tick(1);
    expect(app.engine.status('C').running).toBe(false);
    expect(app.cdShown?.left).toBe(1);
    vi.setSystemTime(new Date(at(0, 0, 0, true).getTime() + 20)); tick(1);    // the very next frame, 20 ms on
    expect(app.engine.status('C').running).toBe(true);
    expect(app.engine.startedAgo('C')).toBeGreaterThanOrEqual(0.015);        // as of 00:00:00.000, not the frame
    expect(app.engine.startedAgo('C')).toBeLessThan(0.5);
  });
  it('Count down now: ten seconds, then the moment; its own time doesn\'t fire it again', async () => {
    const { app, tick } = await party();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(at(23, 59, 40));
    app.show.settings.schedule = [{ id: 'nye', at: '00:00', count: true, do: { do: 'start', list: 'C' } }];
    tick(1);
    expect(app.countDownNow()).toMatch(/Counting down/);
    vi.setSystemTime(at(23, 59, 45)); tick(1);
    expect(app.cdShown).toMatchObject({ id: 'nye', left: 5, hand: true });
    vi.setSystemTime(at(23, 59, 50, false)); tick(1);
    expect(app.engine.status('C').running).toBe(true);
    app.engine.stop('C');
    vi.setSystemTime(new Date(at(0, 0, 0, true).getTime() + 10)); tick(1);
    expect(app.engine.status('C').running).toBe(false);
  });
});

describe('R61-2 the timetable and the Autopilot', () => {
  it('a look of its list from the timetable holds Auto GO like one tapped by hand', async () => {
    const { app } = await party();
    app.engine.jumpTo('L', 0, 0);
    app.autoGo = 4;
    app.show.settings.schedule = [{ id: 'nye', at: '00:00', do: { do: 'goto', list: 'L', cue: 'red' } }];
    app.runSchedule(at(23, 59, 50));
    app.runSchedule(at(0, 0, 0, true));
    expect(cueOf(app, 'L')).toBe('Red storm');
    expect(app.autoHeld).toBe(true);
  });
  it('another list started gets the stage to itself; when it ends the Autopilot goes on', async () => {
    const { app, tick } = await party();
    app.engine.jumpTo('L', 0, 0);
    app.autoGo = 4;
    app.show.settings.schedule = [{ id: 'nye', at: '00:00', do: { do: 'start', list: 'C' } }];
    app.runSchedule(at(23, 59, 50));
    app.runSchedule(at(0, 0, 0, true));
    expect(app.autoYield).toBe('C');
    expect(app.engine.status('L').releasing || !app.engine.status('L').running).toBe(true);
    app.engine.release('C', 0); tick(3);
    expect(app.autoYield).toBe('');
    expect(cueOf(app, 'L')).not.toBe('-');
  });
  it('GO by hand ends the wait, and a reload keeps it', async () => {
    const { app } = await party();
    app.engine.jumpTo('L', 0, 0); app.autoGo = 4;
    app.show.settings.schedule = [{ id: 'nye', at: '00:00', do: { do: 'start', list: 'C' } }];
    app.runSchedule(at(23, 59, 50)); app.runSchedule(at(0, 0, 0, true));
    app.pbAt = -1e9; app.savePlayback(performance.now() + 60_000);
    expect(JSON.parse(app.pbSaved).ay).toBe('C');
    app.go('L');
    expect(app.autoYield).toBe('');
  });
});

describe('R61-6 asleep over 23:59', () => {
  it('a list started late plays where it would be by now', async () => {
    const { app } = await party();
    app.show.settings.schedule = [{ id: 'nye', at: '23:59', do: { do: 'start', list: 'M' } }];
    app.runSchedule(at(23, 58, 30));
    app.runSchedule(at(0, 0, 5, true));                // 65 s late: Wait 50, 10..1 (10 s), Burst at 60 s
    expect(cueOf(app, 'M')).toBe('Burst');
  });
  it('past its end: skipped, said', async () => {
    const { app } = await party();
    app.show.settings.schedule = [{ id: 'nye', at: '23:59', do: { do: 'start', list: 'M' } }];
    app.runSchedule(at(23, 58, 30));
    app.runSchedule(at(0, 2, 30, true));               // 150 s late: it would have ended at 68 s
    expect(cueOf(app, 'M')).toBe('-');
  });
  it('a moment counted down to is missed, not played late', async () => {
    const { app } = await party();
    const { ui } = await import('./ui/ui.svelte');
    app.show.settings.schedule = [{ id: 'nye', at: '00:00', count: true, do: { do: 'start', list: 'C' } }];
    app.runSchedule(at(23, 58, 30));
    app.runSchedule(at(0, 1, 10, true));
    expect(app.engine.status('C').running).toBe(false);
    expect(ui.warns.map((w: { text: string }) => w.text).join(' ')).toMatch(/missed: the laptop was asleep/);
  });
  it('a few seconds late (the 5 s look) still plays, from its moment', async () => {
    const { app } = await party();
    app.show.settings.schedule = [{ id: 'nye', at: '00:00', count: true, do: { do: 'start', list: 'C' } }];
    app.runSchedule(at(23, 59, 58));
    app.runSchedule(at(0, 0, 1, true));
    expect(app.engine.status('C').running).toBe(true);
  });
});

// ---- the phones at the party (R61-3, R61-4, R61-10)
async function phones() {
  const r = await party();
  const s = r.app.show;
  (s as any).pages = [{ id: 'dj', name: 'DJ', widgets: [
    { id: 'look', type: 'cue', list: 'L', cue: 'a' }, { id: 'bo', type: 'special', do: 'blackout' }, { id: 'tempo', type: 'fader', target: 'bpm' },
    { id: 'sp', type: 'fader', target: 'fxSpeed' }, { id: 'sz', type: 'fader', target: 'fxSize' }, { id: 'hz', type: 'fader', target: 'haze' },
    { id: 'en', type: 'special', do: 'energy' }, { id: 'tap', type: 'special', do: 'tap' }] }];
  r.app.checkpoint();
  const sent: any[] = [];
  const box = { relay: (m: unknown) => sent.push(m) } as never;
  r.app.remote.start();
  const from = (rid: string) => (m: Record<string, unknown>) => r.app.remote.handle(box, { code: r.app.remote.code, rid, n: ++n, ...m });
  let n = 0;
  return { ...r, sent, from };
}
describe('R61-3 what a guest phone changes doesn\'t outlive the guest', () => {
  it('guests get no tempo, FX speed or size, haze or energy unless ticked; a raw press is ignored', async () => {
    const { app, from } = await phones();
    app.show.settings.phones = { guest: true };
    const g = from('g1');
    g({ k: 'hello' });
    g({ k: 'fader', w: 'tempo', v: 1 }); g({ k: 'fader', w: 'sp', v: 1 }); g({ k: 'fader', w: 'sz', v: 1 }); g({ k: 'fader', w: 'hz', v: 1 });
    g({ k: 'down', w: 'en' }); g({ k: 'bpm', v: 200 });
    expect(app.show.settings.bpm).toBe(120);
    expect(app.fxSpeed).toBe(1); expect(app.fxSize).toBe(1); expect(app.autoMood).toBe('');
    const ids = (app.remote as any).pages(app.show.settings.phones)[0].widgets.map((w: { id: string }) => w.id);
    expect(ids).toEqual(['look']);
  });
  it('ticked: they may; Put back what phones changed brings back the feel from when the remote came on', async () => {
    const { app, from } = await phones();
    app.show.settings.phones = { guest: true, feel: true };
    const g = from('g1');
    g({ k: 'hello' });
    g({ k: 'fader', w: 'sp', v: 4 }); g({ k: 'fader', w: 'sz', v: 2 }); g({ k: 'bpm', v: 200 });
    expect(app.fxSpeed).toBe(4); expect(app.show.settings.bpm).toBe(200);
    expect(app.remote.feelChanged()).toMatch(/Tempo 200 → 120 BPM/);
    expect(app.remote.putBackFeel()).toMatch(/FX speed x4 → x1/);
    expect(app.fxSpeed).toBe(1); expect(app.fxSize).toBe(1); expect(app.show.settings.bpm).toBe(120);
    expect(app.remote.feelChanged()).toBe('');
  });
});
describe('R61-4 the host\'s own phone keeps Blackout', () => {
  it('marked mine: everything, its Blackout works; the guest\'s is ignored; each gets its own page', async () => {
    const { app, from, sent, tick } = await phones();
    app.show.settings.phones = { guest: true };
    const me = from('me'), g = from('g1');
    me({ k: 'hello' }); g({ k: 'hello' });
    app.remote.setMine('me', true);
    expect(app.remote.list.find((p: { rid: string }) => p.rid === 'me').mine).toBe(true);
    g({ k: 'bo', on: true });
    expect(app.blackout).toBe(false);
    me({ k: 'bo', on: true });
    expect(app.blackout).toBe(true);
    me({ k: 'bo', on: false });
    sent.length = 0;
    for (let i = 0; i < 40; i++) { app.remote.tick(performance.now() + i * 250); }
    const layouts = sent.filter((m) => m.k === 'layout');
    expect(new Set(layouts.map((m) => m.to))).toEqual(new Set(['me', 'g1']));
    const tilesFor = (rid: string) => sent.filter((m) => m.k === 'tiles' && m.to === rid).flatMap((m) => m.tiles.map((t: { id: string }) => t.id));
    expect(tilesFor('me')).toEqual(expect.arrayContaining(['bo', 'tempo']));
    expect(tilesFor('g1')).not.toContain('bo');
    void tick;
  });
  it('no phone marked: one page for all, sent to all (as before)', async () => {
    const { app, from, sent } = await phones();
    app.show.settings.phones = { guest: true };
    from('g1')({ k: 'hello' }); from('g2')({ k: 'hello' });
    for (let i = 0; i < 10; i++) app.remote.tick(performance.now() + i * 250);
    expect(sent.filter((m) => m.k === 'layout').every((m) => m.to === undefined)).toBe(true);
  });
});
describe('R61-10 the phone sees and starts the moment', () => {
  it('a Count down now tile on a phone that isn\'t a guest\'s; its tap counts down; a guest\'s tap does nothing', async () => {
    const { app, from, sent } = await phones();
    app.show.settings.schedule = [{ id: 'nye', at: '00:00', count: true, do: { do: 'start', list: 'C' } }];
    const me = from('me');
    me({ k: 'hello' });
    for (let i = 0; i < 10; i++) app.remote.tick(performance.now() + i * 250);
    expect(sent.filter((m) => m.k === 'tiles').flatMap((m) => m.tiles.map((t: { id: string; label: string }) => t.label))).toEqual(expect.arrayContaining([expect.stringMatching(/^Count down now · /)]));
    app.show.settings.phones = { guest: true };
    from('g1')({ k: 'down', w: '__count' });
    expect(app.countdown).toBeNull();
    me({ k: 'down', w: '__count' });       // (the guest rules hold for it too now: not mine)
    expect(app.countdown).toBeNull();
    delete app.show.settings.phones;
    me({ k: 'tap', w: '__count' });           // (what the phone's page sends for a tile that isn't held)
    expect(app.countdown?.id).toBe('nye');
  });
});

describe('R61-5 a mashed keyboard', () => {
  it('put back what the keys did: looks kept undone, Blackout off, the haze and effects stopped, the Autopilot as it was', async () => {
    const { app } = await party();
    app.engine.jumpTo('L', 0, 0); app.autoGo = 4;
    app.show.effects.push({ id: 'e1', name: 'Chase', kind: 'chase', fixtures: ['p0', 'p1'], params: {} } as never);
    app.checkpoint();
    const b = app.keysBefore();
    app.keepStage(); app.keepStage();                 // K twice
    app.setBlackout(true);
    app.engine.startEffect('e1');
    app.autoGo = 0;
    expect(app.show.cueLists.find((l: { id: string }) => l.id === 'L').cues.length).toBe(5);
    const said = app.keysPutBack(b);
    expect(said).toMatch(/2 changes undone.*Blackout off.*1 effect stopped.*Autopilot on/);
    expect(app.show.cueLists.find((l: { id: string }) => l.id === 'L').cues.length).toBe(3);
    expect(app.blackout).toBe(false);
    expect(app.engine.liveEffects()).toEqual([]);
    expect(app.autoGo).toBe(4);
  });
});

describe('R61-7 haze for a small room', () => {
  it('the engine hazes `on` seconds in every `per` from when it came on, hazer and fan off between', async () => {
    const { Engine } = await import('./engine/engine');
    const { hazeRoomAt, hazeRoomOf } = await import('./model/haze');
    const s = emptyShow();
    s.fixtures.push({ id: 'h', name: 'Hazer', typeId: 'gen-hazer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    let t = 100;
    const e = new Engine(() => s, () => t);
    e.haze = { ids: ['h'], level: 0.25, fan: 0.5, room: { on: 30, per: 300, from: 100 } };
    const ch = (at: number) => { t = at; return [...e.tick().frames.get(0)!.slice(0, 2)]; };
    expect(ch(101)).toEqual([64, 128]);
    expect(ch(129)).toEqual([64, 128]);
    expect(ch(131)).toEqual([0, 0]);
    expect(ch(399)).toEqual([0, 0]);
    expect(ch(401)).toEqual([64, 128]);             // the next round
    e.haze = { ids: ['h'], level: 0.25, fan: 0.5 };   // all night
    expect(ch(500)).toEqual([64, 128]);
    expect(hazeRoomAt({ on: 30, per: 300 }, 40)).toEqual({ hazing: false, left: 260 });
    expect(hazeRoomOf({ room: { on: 30, per: 20 } })).toBeNull();
    expect(hazeRoomOf({ room: { on: 30, per: 300 } })).toEqual({ on: 30, per: 300 });
  });
  it('the app: the round counts from the tap, the tile says when it hazes next, the toast says so', async () => {
    const { app, tick } = await freshApp();
    app.show.fixtures.push({ id: 'h', name: 'Hazer', typeId: 'gen-hazer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    app.show.settings.haze = { room: { on: 30, per: 300 } };
    app.checkpoint();
    tick(1);
    expect(app.setHaze(true)).toContain('30 s every 5 min');
    tick(1);
    expect(app.engine.haze.room).toMatchObject({ on: 30, per: 300 });
    expect(app.engine.haze.room.from).toBeCloseTo(app.engine.now(), 0);
    const { widgetFace } = await import('./ui/widgetFace');
    const face = widgetFace(app as never, { id: 'w', type: 'special', do: 'haze' } as never);
    expect(face.sub).toMatch(/^on · hazing, (30|29) s · 25 %$/);
    app.setHaze(false); tick(1);
    expect(app.hazeFrom).toBeNaN();
  });
});
