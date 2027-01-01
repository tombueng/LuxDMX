// A programmed song played twice from the top (round 60, the owner's rule: the whole state is
// deterministic at every moment): bursts of the lights and the machines, a take's tempo moments under
// a bar that counts on the beat, the haze fader with the haze on, an effect bar with Speed and Size
// curves and FX speed moved on it, a list's level lane, a cue with a follow and a wait after it. The
// output thread works out the same frames at the same song times in both, as its tap says (round 59
// did this for a take: record-set.spec). Before round 60 the bursts started at the page's frame, the
// curves, the level lane and the haze fader were the page's last frame's, and the take's tempo and the
// song's beat were glided onto the page's: on a loaded machine up to 0.7 s late, a chase a step off.
import type { Page } from '@playwright/test';
import fs from 'node:fs';
import { openConnected, resetFake, skipClock, channels, test, expect } from './helpers';
import { exactly, near, type Frame, type Tap } from './tap';

test.beforeEach(async () => { await resetFake(); });

// 8 PARs on universe 0 (a chase by time, one on the beat; the curve keeps the chase slower than the
// strobe limit lets a light blink, so its backstop rarely has a frame to hold back; the beat's chase
// steps every quarter beat and its bar comes on well inside a step, so no step is shorter than a frame:
// a step B has and the two frames of A round it both missed is off for the measure, not on stage), a fog machine, a hazer and a flame on
// universe 1, a list of looks with a follow and a wait cue; the song as described above
async function songShow(page: Page) {
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx;
    const { Builder } = await import(/* @vite-ignore */ `${location.origin}/src/content/templates.ts`);
    const b = new Builder('Song');
    const ids = b.add('gen-drgb', 8, 'PAR', 0.5);
    b.add('gen-fog', 1, 'Fog', 0.8, { universe: 1 });
    b.add('gen-hazer', 1, 'Haze', 0.8, { universe: 1, from: 20 });
    b.add('gen-flame', 1, 'Flame', 0.8, { universe: 1, from: 40 });
    const g = b.group('PARs', ids);
    const chase = b.effect('Chase', 'chase', g, { speed: 1 });
    const beat = b.effect('Beat', 'chase', g, { speed: 2, tempo: true });
    const l = b.list('Looks');
    const colours = [{ r: 1, g: 0, b: 0 }, { r: 0, g: 0, b: 1 }, { r: 0, g: 1, b: 0 }, { r: 1, g: 1, b: 1 }];
    const cues: string[] = [];
    for (let k = 0; k < 4; k++) cues.push(b.cue(l, `Look ${k + 1}`, [[ids, { intensity: 0.4 + k * 0.2, color: colours[k] }]], { fade: 1, ...(k === 1 ? { advance: { mode: 'follow', time: 1.5 } } : k === 2 ? { advance: { mode: 'wait', time: 4 } } : {}) }).id);
    const s = b.done();
    let n = 0;
    const it = (at: number, lane: string, d: unknown, extra: Record<string, unknown> = {}) => ({ id: `i${++n}`, at, lane, do: d, ...extra });
    s.timeline = { duration: 40, levels: { [l.id]: [[0, 1], [12, 0.3], [24, 1], [36, 0.5]] }, items: [
      it(0.5, `list:${l.id}`, { do: 'goto', list: l.id, cue: cues[0] }),
      it(3, 'special', { do: 'burst', attr: 'blinder', seconds: 1 }),
      it(5, 'special', { do: 'burst', attr: 'strobe', seconds: 1.5 }),
      it(8, 'special', { do: 'burst', attr: 'fog', seconds: 2 }),
      it(10, 'tempo', { do: 'tempo', bpm: 140, beat: 27.75 }),
      it(11, 'fx', { do: 'effect', effect: beat, on: true }, { len: 6 }),
      it(14, 'tempo', { do: 'tempo', bpm: 96, beat: 40.25, one: 0 }),
      it(16, 'faders', { do: 'fader', fader: 'haze', v: 0.6 }),
      it(18, 'fx', { do: 'effect', effect: chase, on: true }, { len: 14, curves: [{ knob: 'speed', pts: [[0, 3], [1, 1.2]] }, { knob: 'size', pts: [[0, 0.3], [1, 1]] }] }),
      it(21, 'faders', { do: 'fader', fader: 'fxSpeed', v: 2 }),
      it(26.3, 'faders', { do: 'fader', fader: 'fxSpeed', v: 1 }),
      it(30, `list:${l.id}`, { do: 'goto', list: l.id, cue: cues[1] }),
      it(34, 'faders', { do: 'fader', fader: 'haze', v: 0.2 }),
    ] };
    await a.startShow(s);
    (window as any).__ui.stage3d = false;
  });
}
const songAt = (page: Page) => page.evaluate(() => (window as any).__luxdmx.timeline.position as number);
// the stage from dark (the haze on, the machines armed, the haze fader as made), the clock on so every fade is over
async function dark(page: Page) {
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.releaseAll(); a.setBlackout(false); a.grandMaster = 1; a.groupMasters = {}; a.fxSpeed = 1; a.setHazeLevel(0.35); a.hazeOn = true; a.armed = true; });
  await skipClock(page, 5);
}
// Played from the top at the real clock's pace up to `to` s: every frame the output thread worked out
// meanwhile, universe 0's PARs and universe 1's machines side by side
// (`probes`: song times the thread works out a frame at exactly, too: tap.ts exactly)
async function replay(page: Page, to: number, probes: number[] = []): Promise<Frame[]> {
  await dark(page);
  await page.evaluate(async (probes) => { const a = (window as any).__luxdmx; a.thread.tapStart({ n: 48, unis: [0, 1], probes }); await a.thread.tapTake(); const T = a.timeline; T.reset(); await T.play(true); }, probes);
  await expect.poll(() => songAt(page), { timeout: 120_000, intervals: [1000] }).toBeGreaterThan(to);
  const tap: Tap[] = await page.evaluate(async () => { const a = (window as any).__luxdmx; a.timeline.pause(); const f = await a.thread.tapTake(); a.thread.tapStop(); return f; });
  return tap.filter((f) => f.song !== null && f.song >= 0 && f.song <= to).map((f) => ({ song: f.song!, ch: [...(f.ch[0] ?? []).slice(0, 32), ...(f.ch[1] ?? [])], gate: f.gate, hash: f.hash, probe: !!f.probe }));
}
const during = (r: Frame[], from: number, to: number) => r.filter((f) => f.song >= from && f.song < to);

test('a programmed song played twice: the same frames at the same song times (bursts, tempo, haze, curves, a level lane; round 60)', async ({ page }) => {
  test.setTimeout(420_000);
  await openConnected(page);
  await songShow(page);
  const a = await replay(page, 38);
  // (what the tap says went out is what the box has: its last frame)
  await expect.poll(async () => (await channels(0, 32)).join(), { timeout: 10_000 }).toBe(a.at(-1)!.ch.slice(0, 32).join());
  const b = await replay(page, 38);
  for (const r of [a, b]) expect(r.length).toBeGreaterThan(1300);
  // (both ways; what that flags, against a third replay's frame at that very song time, R60-2b)
  const c = near(a, b), d = near(b, a);
  // (and the third replay always, with B half a second late among what it's asked: those must stay
  // off, so the referee sees a late step for what it is)
  const late = near(a, b.map((f) => ({ ...f, song: f.song + 0.5 }))).bad.filter((f) => f.song < 37.5).slice(0, 12);
  expect(late.length).toBeGreaterThan(5);
  const flagged = [...c.bad, ...d.bad];
  let lateOff = 0;
  const x = await exactly(flagged, async (probes) => {
    const r = await replay(page, 38, [...probes, ...late.map((f) => f.song)]);
    lateOff = (await exactly(late, async () => r)).off.length;
    return r;
  });
  if (!flagged.length) lateOff = (await exactly(late, (probes) => replay(page, 38, probes))).off.length;
  expect(lateOff, 'B half a second late, held against the replay at those very times').toBe(late.length);
  console.log(`frames ${a.length} / ${b.length}, compared ${c.n} + ${d.n}, strobe limit holding ${c.gated} + ${d.gated}; flagged ${c.bad.length + d.bad.length}, edges ${x.edges}${c.off.length + d.off.length ? ` (${[...c.off, ...d.off].slice(0, 6).join(', ')})` : ''}`);
  if (x.off.length) fs.writeFileSync(test.info().outputPath('replays.json'), JSON.stringify({ a, b }));
  expect(c.n).toBeGreaterThan(1100);
  expect(c.gated).toBeLessThan(c.n / 20);
  expect(x.off, `frames off between the replays: ${x.off.slice(0, 10).join(', ')}`).toEqual([]);
  // (the measure sees a difference: the same replay half a second late is off)
  expect(near(a, b.map((f) => ({ ...f, song: f.song + 0.5 }))).off.length).toBeGreaterThan(5);
  for (const r of [a, b]) {
    // (the blinder: every PAR at full in its second; the fog machine on in its burst and off after;
    // the hazer at the song's two haze levels)
    expect(during(r, 3.1, 3.9).every((f) => [0, 4, 8, 12, 16, 20, 24, 28].every((c) => f.ch[c] === 255))).toBe(true);
    const fog = (f: Frame) => f.ch[32];
    expect(during(r, 8.1, 9.9).every((f) => fog(f) > 0)).toBe(true);
    expect(during(r, 10.2, 12).every((f) => fog(f) === 0)).toBe(true);
    const hz = (from: number, to: number) => new Set(during(r, from, to).map((f) => f.ch.slice(32).join()));
    expect(hz(16.2, 17.9).size).toBe(1);
    expect([...hz(16.2, 17.9)][0]).not.toBe([...hz(34.2, 36)][0]);
  }
  // (and the song did something: the wire changed many times)
  expect(new Set(a.map((f) => f.hash)).size).toBeGreaterThan(20);
});
