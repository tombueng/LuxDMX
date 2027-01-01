// @vitest-environment happy-dom
// Recording a set (round 49): Rec presses never changes what goes out (R49-5), everything a busker
// presses lands on the take (R49-2), Release all and Stop effects end what's held (R49-3), a replay
// from the top starts from a known state (R49-4), a press costs the same at the 3000th (R49-6), a
// take survives a reload and ends with its show (R49-7), and a set recorded with no song runs on the
// app's clock and grows as long as it runs (R49-1).
import { describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow, settle } from './app.harness';

type It = { id: string; at: number; lane: string; len?: number; do: Record<string, unknown> & { do: string } };

async function song(opts: { free?: boolean } = {}) {
  const r = await freshApp(); smallShow(r.app);
  const app = r.app;
  app.show.cueLists[0].cues[0].fade = 3;
  app.show.cueLists[0].cues[1].fade = 3;
  app.show.groups = [{ id: 'g1', name: 'Front', fixtures: ['p1', 'p2'] }];
  app.show.timeline = opts.free ? { duration: 0, items: [] } : { duration: 120, bpm: 120, items: [] };
  app.show.pages = [{ id: 'pg', name: 'Mine', widgets: [] }];
  app.checkpoint();
  const all = (): It[] => [...app.show.timeline.items, ...app.takes.items];
  const kinds = () => all().map((i) => i.do.do);
  return { ...r, app, all, kinds };
}
const look = (cue: string) => ({ id: `w${cue}`, type: 'cue', list: 'L', cue });
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function playAt(app: any, tick: (n?: number) => void, t: number) {
  app.timeline.seek(t);
  await app.timeline.play(false); await settle(20); tick(2);
}

describe('R49-5 arming Rec presses changes nothing that goes out', () => {
  it('a press lands no later than the song has played: the next frames never play it again', async () => {
    const { app, tick, all } = await song();
    app.setRecPresses(true);
    await playAt(app, tick, 5);
    const played = vi.spyOn(app, 'doTimeline');
    for (let k = 0; k < 12; k++) {
      await wait(37);
      tick(1);
      app.fireWidget(look(k % 2 ? 'c1' : 'c2'), true, false, performance.now());
      const it = all().at(-1)!;
      expect(it.at).toBeLessThanOrEqual(app.timeline.last + 1e-9);
      tick(2);
    }
    expect(played.mock.calls.filter((c: unknown[]) => all().some((i) => i.id === c[3]))).toEqual([]);
    app.timeline.pause();
  }, 60000);
  it('a look from dark keeps its fade with Rec presses on, the same as with it off', async () => {
    const levels: number[][] = [];
    for (const rec of [false, true]) {
      const { app, tick } = await song();
      app.setRecPresses(rec);
      await playAt(app, tick, 5);
      app.fireWidget(look('c1'), true, false, performance.now());
      const out: number[] = [];
      for (let k = 0; k < 6; k++) { await wait(60); tick(1); out.push(app.engine.tick().frames.get(0)![0]); }
      levels.push(out);
      app.timeline.pause();
    }
    for (const out of levels) { expect(out.at(-1)).toBeLessThan(200); expect(out.at(-1)).toBeGreaterThan(0); }
  }, 60000);
});

describe('R49-2 everything a busker presses is on the take', () => {
  it('Blackout from anywhere, Ctrl+K looks, Back, group and list flashes, Strobe, Release all', async () => {
    const { app, tick, all, kinds } = await song();
    app.setRecPresses(true);
    await playAt(app, tick, 2);
    app.setBlackout(true); app.setBlackout(false);                       // (B, the GO strip, the phone)
    app.jump('L', 1);                                                     // (Ctrl+K, the command line)
    app.back('L');
    const gf = { id: 'wg', type: 'group', group: 'g1', level: 1 };
    app.fireWidget(gf, true, false, performance.now()); await wait(300); tick(1); app.fireWidget(gf, false, false, performance.now());
    const lf = { id: 'wl', type: 'list', list: 'L', action: 'flash' };
    app.fireWidget(lf, true, false, performance.now()); await wait(200); tick(1); app.fireWidget(lf, false, false, performance.now());
    const st = { id: 'ws', type: 'special', do: 'strobe' };
    app.fireWidget(st, true, false, performance.now()); await wait(200); tick(1); app.fireWidget(st, false, false, performance.now());
    app.releaseAll();
    expect(kinds()).toEqual(expect.arrayContaining(['blackout', 'goto', 'flash', 'off']));
    expect(all().filter((i) => i.do.do === 'blackout').map((i) => i.do.on)).toEqual([true, false]);
    const gotos = all().filter((i) => i.do.do === 'goto').map((i) => i.do.cue);
    expect(gotos).toEqual(['c2', 'c1']);
    const flashes = all().filter((i) => i.do.do === 'flash');
    expect(flashes.find((f) => f.do.group === 'g1')!.do.seconds).toBeGreaterThan(0.2);
    expect(flashes.find((f) => f.do.list === 'L')).toBeTruthy();
    expect(flashes.find((f) => f.do.lit)).toBeTruthy();
    app.timeline.pause();
  }, 60000);
  it('every fader move, thinned; the grand master, FX speed, a group master, a list master', async () => {
    const { app, tick, all } = await song();
    app.jump('L', 0); tick(1);
    app.setRecPresses(true);
    await playAt(app, tick, 2);
    app.pressToSong('list:L', { do: 'goto', list: 'L', cue: 'c1' });    // (the take open)
    for (let k = 1; k <= 20; k++) { app.grandMaster = 1 - k * 0.03; tick(1); await wait(20); }
    app.fxSpeed = 2; app.groupMasters = { g1: 0.4 }; app.engine.setMaster('L', 0.6);
    await wait(250); tick(2);
    const gm = all().filter((i) => i.do.do === 'fader' && i.do.fader === 'grand');
    expect(gm.length).toBeGreaterThan(1); expect(gm.length).toBeLessThan(10);
    expect(gm.at(-1)!.do.v).toBeCloseTo(0.4, 2);
    expect(all().find((i) => i.do.fader === 'fxSpeed')?.do.v).toBe(2);
    expect(all().find((i) => i.do.fader === 'group:g1')?.do.v).toBe(0.4);
    expect(all().find((i) => i.do.do === 'master')?.do).toMatchObject({ list: 'L', level: 0.6 });
    app.timeline.pause();
  }, 60000);
  it('Tap and The 1 record the tempo when the show\'s own tempo counts', async () => {
    const { app, tick, all } = await song({ free: true });
    app.recordSet(); tick(2);
    const t0 = performance.now();
    for (let k = 0; k < 5; k++) app.tap((t0 + k * 500) / 1000);
    await wait(250); tick(2);
    expect(all().filter((i) => i.do.do === 'tempo').length).toBeGreaterThan(0);
    app.stopRecording();
  }, 60000);
});

describe('R49-3 Release all and Stop effects end what\'s held', () => {
  it('an effect bar ends at Release all; Stop effects ends the next one', async () => {
    const { app, tick, all } = await song();
    app.selected = ['p1', 'p2'];
    const e = app.addEffect('pulse') ?? app.addEffect('chase');
    app.engine.stopEffect(e.id, 0); app.checkpoint();
    app.setRecPresses(true);
    await playAt(app, tick, 1);
    const w = { id: 'we', type: 'effect', effect: e.id };
    app.fireWidget(w, true, false, performance.now());
    await wait(400); tick(1);
    app.releaseAll();
    expect(app.takes.isOpen(`fx:${e.id}`)).toBe(false);
    const bar = all().find((i) => i.lane === 'fx')!;
    expect(bar.len).toBeLessThan(2);
    app.fireWidget(w, true, false, performance.now());
    await wait(300); tick(1);
    app.stopAllEffects();
    expect(app.takes.isOpen(`fx:${e.id}`)).toBe(false);
    expect(all().filter((i) => i.lane === 'fx').every((i) => (i.len ?? 0) < 2)).toBe(true);
    app.timeline.pause();
  }, 60000);
});

describe('R49-4 a replay from the top starts from what the timeline says', () => {
  it('list masters, group masters, FX speed and size back; the take\'s faders at 0', async () => {
    const { app, tick } = await song();
    app.show.timeline.items = [{ id: 'f0', at: 0, lane: 'faders', do: { do: 'fader', fader: 'grand', v: 0.7 } }, { id: 'g0', at: 0.5, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c1' } }];
    app.checkpoint();
    app.jump('L', 1); app.engine.setMaster('L', 0.3);
    app.fxSpeed = 3; app.fxSize = 0.5; app.groupMasters = { g1: 0.2 }; app.grandMaster = 0.1;
    await app.timeline.play(true); await settle(20); tick(2);
    expect(app.fxSpeed).toBe(1); expect(app.fxSize).toBe(1);
    expect(app.groupMasters).toEqual({});
    expect(app.engine.status('L').master).toBe(1);
    expect(app.grandMaster).toBeCloseTo(0.7, 3);
    app.timeline.pause();
  }, 60000);
});

describe('R49-6 a press costs the same at the 3000th', () => {
  it('3000 presses: the last ones as quick as the first, one undo of the take well under a second', async () => {
    const { app, tick } = await song();
    app.setRecPresses(true);
    await playAt(app, tick, 1);
    const times: number[] = [];
    for (let k = 0; k < 3000; k++) {
      const t = performance.now();
      app.pressToSong('list:L', { do: 'master', list: 'L', level: k / 3000 });
      times.push(performance.now() - t);
    }
    const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const first = avg(times.slice(0, 300)), last = avg(times.slice(-300));
    expect(app.takes.count).toBeGreaterThan(2900);
    expect(last).toBeLessThan(Math.max(0.5, first * 4));
    app.timeline.pause();
    expect(app.show.timeline.items.length).toBeGreaterThan(2900);
    const t = performance.now();
    app.undo();
    expect(performance.now() - t).toBeLessThan(1000);
    expect(app.show.timeline.items).toEqual([]);
  }, 120000);
});

describe('R49-7 a take ends with its show; a reload keeps it', () => {
  it('another show: Rec off, the take kept in the show it was made on', async () => {
    const { app, tick } = await song();
    app.setRecPresses(true);
    await playAt(app, tick, 1);
    app.jump('L', 1);
    const was = app.show;
    const { buildDemo } = await import('./content/demo');
    app.replaceShow(buildDemo());
    expect(app.recPresses).toBe(false);
    expect(app.takes.on).toBe(false);
    expect(was.timeline.items.some((i: It) => i.do.do === 'goto')).toBe(true);
  }, 60000);
  it('a reload mid-take: the presses go on the song, said; Rec is off', async () => {
    const { app, tick } = await song();
    app.setRecPresses(true);
    await playAt(app, tick, 1);
    app.jump('L', 1); app.setBlackout(true);
    app.takes.saveNow();
    await app.flushSave();
    const r2 = await freshApp({ keepStorage: true });
    const items = r2.app.show.timeline.items as It[];
    expect(items.map((i) => i.do.do)).toEqual(expect.arrayContaining(['goto', 'blackout']));
    expect(r2.app.recPresses).toBe(false);
    expect(JSON.parse(localStorage.getItem('luxdmx.seq.take') ?? 'null')?.data ?? null).toBe(null);
  }, 60000);
});

describe('R49-1 a set with no song of its own', () => {
  it('runs on the app\'s clock, grows past 4:00, ends as long as it ran, one undo step', async () => {
    const { app, tick, all } = await song({ free: true });
    const steps = app.history.undoDepth;
    app.recordSet(); tick(2);
    expect(app.timeline.playing).toBe(true); expect(app.timeline.appClock).toBe(true);
    app.jump('L', 0);
    for (let k = 0; k < 30; k++) { app.skipClock(10); tick(1); }        // (5 minutes)
    expect(app.timeline.position).toBeGreaterThan(290);
    expect(app.show.timeline.duration).toBeGreaterThan(app.timeline.position);
    app.jump('L', 1);
    const at = all().at(-1)!.at;
    expect(at).toBeGreaterThan(290);
    app.stopRecording();
    expect(app.timeline.playing).toBe(false);
    expect(app.show.timeline.duration).toBeGreaterThanOrEqual(Math.ceil(at));
    expect(app.show.timeline.duration).toBeLessThan(at + 5);
    expect(app.history.undoDepth).toBe(steps + 1);
    // (played back from the top: the looks where they were pressed)
    await app.timeline.play(true); await settle(20); tick(2);
    app.skipClock(at + 0.5); tick(2);
    expect(app.engine.status('L').cue).toBe('c2');
    app.timeline.pause();
  }, 60000);
});

describe('R49-1 armed on a song-less timeline from the Timeline', () => {
  it('no stop at its end while armed; a late first press lands; nothing pressed: its length given back', async () => {
    const { app, tick, all } = await song({ free: true });
    app.show.timeline.duration = 240;
    app.show.timeline.items = [{ id: 'x', at: 1, lane: 'list:L', do: { do: 'goto', list: 'L', cue: 'c1' } }];
    app.checkpoint();
    app.setRecPresses(true);
    app.timeline.seek(230);
    await app.timeline.play(false); await settle(20); tick(2);
    for (let k = 0; k < 6; k++) { app.skipClock(5); tick(1); }
    expect(app.timeline.playing).toBe(true); expect(app.timeline.position).toBeGreaterThan(255);
    app.timeline.pause();
    expect(app.show.timeline.duration).toBe(240);                        // (no take: as it was)
    app.timeline.seek(235);
    await app.timeline.play(false); await settle(20); tick(2);
    for (let k = 0; k < 4; k++) { app.skipClock(5); tick(1); }
    app.jump('L', 1);
    const at = all().at(-1)!.at;
    expect(at).toBeGreaterThan(240);
    app.stopRecording();
    expect(app.show.timeline.duration).toBeGreaterThanOrEqual(Math.ceil(at));
    expect(app.show.timeline.items.some((i: It) => i.at === at)).toBe(true);
  }, 60000);
});

describe('R49 format 1.23.0: a take\'s hands in the file', () => {
  it('fader, flash, tempo and hand effect moments go through a save and a load, and fit the schema', async () => {
    const fs = await import('node:fs');
    const { default: Ajv2020 } = await import('ajv/dist/2020');
    const { serializeShow, parseShow, FORMAT_VERSION } = await import('./model/format');
    const { app } = await song();
    expect(FORMAT_VERSION).toBe('1.26.0');
    app.selected = ['p1']; const fx = app.addEffect('pulse') ?? app.addEffect('chase');
    const items = [
      { id: 'a', at: 1, lane: 'faders', do: { do: 'fader', fader: 'grand', v: 0, fade: 3 } },
      { id: 'b', at: 2, lane: 'faders', do: { do: 'fader', fader: 'group:g1', v: 0.4 } },
      { id: 'c', at: 3, lane: 'special', do: { do: 'flash', group: 'g1', seconds: 0.6, level: 1, white: true } },
      { id: 'd', at: 4, lane: 'special', do: { do: 'flash', lit: true, strobe: 0.85, seconds: 1.2 } },
      { id: 'e', at: 5, lane: 'tempo', do: { do: 'tempo', bpm: 128, beat: 10.5, one: 8 } },
      { id: 'f', at: 6, lane: 'fx', do: { do: 'effect', effect: fx.id, on: false, hand: true } },
      { id: 'g', at: 7, lane: 'faders', do: { do: 'fader', fader: 'fxSpeed', v: 2 } },
    ];
    app.show.timeline.items = items;
    const text = serializeShow(app.show);
    const back = parseShow(text);
    expect(back.timeline!.items).toEqual(items);
    const validate = new Ajv2020({ allErrors: true, strict: false }).compile(JSON.parse(fs.readFileSync('schema/luxdmx-show.schema.json', 'utf8')));
    expect(validate(JSON.parse(text)), JSON.stringify(validate.errors)).toBe(true);
    // (one that can't be: left out)
    const bad = JSON.parse(text); bad.timeline.items.push({ id: 'x', at: 8, lane: 'faders', do: { do: 'fader', fader: 'nope', v: 1 } }, { id: 'y', at: 9, lane: 'tempo', do: { do: 'tempo', bpm: 5000, beat: 1 } });
    expect(parseShow(JSON.stringify(bad)).timeline!.items.map((i) => i.id)).toEqual(items.map((i) => i.id));
  }, 60000);
});

// R54-4: a take's faders played a frame late (a loaded machine) move as of their own moment: FX speed
// from then on (the page's engine and the output thread both get the moment), a Fade out that far on
describe('R54-4 a take played late moves its faders as of their moment', () => {
  it('FX speed: the moment it moved is the item\'s, on the page and in what goes to the thread', async () => {
    const { app, tick } = await song();
    tick(1);
    const now = app.engine.now();
    app.doTimeline({ do: 'fader', fader: 'fxSpeed', v: 2 } as never, false, 0.4, 'f1');
    expect(app.fxSpeed).toBe(2);
    expect(app.fxSpeedAt).toBeGreaterThan(now - 0.4 - 0.05);
    expect(app.fxSpeedAt).toBeLessThan(now - 0.4 + 0.05);
    tick(1);
    expect(app.engine.fxSpeedAt).toBe(app.fxSpeedAt);
    // by hand: the moment of the hand
    const t = app.engine.now(); app.fxSpeed = 1;
    expect(Math.abs(app.fxSpeedAt - t)).toBeLessThan(0.05);
    // (the host sends the moment with the value)
    const sent: any[] = [];
    const host = app.thread as unknown as { post: (m: unknown) => void; prev: Record<string, unknown> };
    const post = host.post.bind(host); host.post = (m) => { sent.push(m); post(m); };
    tick(1);
    const v = sent.find((m) => m?.t === 'inputs' && m.v.fxSpeed !== undefined)?.v;
    expect(v?.fxSpeedAt).toBe(app.fxSpeedAt);
  });
  it('a Fade out played late is that far on', async () => {
    const { app, tick } = await song();
    tick(1);
    app.doTimeline({ do: 'fader', fader: 'grand', v: 0, fade: 4 } as never, false, 1, 'g1');
    expect(app.gmFade).not.toBeNull();
    expect(performance.now() - app.gmFade!.start).toBeGreaterThan(990);
    expect(performance.now() - app.gmFade!.start).toBeLessThan(1100);
  });
});

// R54-1: a fader dragged on a take, several moves in one of the page's frames: each one goes to the
// page's engine and to the output thread with its moment, also there and back to where it was
describe('R54-1 every FX speed move of a drag, with its moment', () => {
  it('two moves and back within one frame: all three kept, in order, and sent to the thread', async () => {
    const { app, tick } = await song();
    tick(1);
    const now = app.engine.now();
    const sent: any[] = [];
    const host = app.thread as unknown as { post: (m: unknown) => void };
    const post = host.post.bind(host); host.post = (m) => { sent.push(m); post(m); };
    app.doTimeline({ do: 'fader', fader: 'fxSpeed', v: 2 } as never, false, 0.4, 'f1');
    app.doTimeline({ do: 'fader', fader: 'fxSpeed', v: 3 } as never, false, 0.3, 'f2');
    app.doTimeline({ do: 'fader', fader: 'fxSpeed', v: 1 } as never, false, 0.2, 'f3');
    const m: { n: number; at: number; v: number }[] = app.fxMoves.slice(-3);
    expect(m.map((x) => x.v)).toEqual([2, 3, 1]);
    expect(m[1].n).toBe(m[0].n + 1); expect(m[2].n).toBe(m[1].n + 1);
    for (const [k, ago] of [[0, 0.4], [1, 0.3], [2, 0.2]] as const) expect(Math.abs(m[k].at - (now - ago))).toBeLessThan(0.05);
    tick(1);
    expect(app.engine.fxMoves).toBe(app.fxMoves);
    // (FX speed is back at 1: the value didn't change, the moves still go over)
    const v = sent.filter((x) => x?.t === 'inputs' && x.v.fxMoves).at(-1)?.v;
    expect(v?.fxMoves.slice(-3).map((x: { v: number }) => x.v)).toEqual([2, 3, 1]);
    // (the list stays short: moves older than 10 s go with the next one)
    app.fxMoves = app.fxMoves.map((x: { at: number }) => ({ ...x, at: x.at - 11 })); app.fxSpeed = 2;
    expect(app.fxMoves.map((x: { v: number }) => x.v)).toEqual([2]);
  });
});

