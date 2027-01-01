// The output thread (thread.ts) on its own: it plays what the page last said; a page that goes
// silent (frozen, gone without a word) gets fog, haze and the machines off on the wire after a few
// seconds (their time limits live on the page), the lights' look as it was.
import { expect, it, vi } from 'vitest';
import { emptyShow } from '../model/format';

it('the page silent for five seconds: the fog goes off on the wire, the light stays', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const sent: number[][] = [];
  const g = globalThis as unknown as { self: unknown; postMessage: unknown };
  g.self = globalThis; g.postMessage = () => {};
  const { PAGE_SILENT_MS } = await import('./thread');
  const say = (data: unknown) => (globalThis as unknown as { onmessage: (e: { data: unknown }) => void }).onmessage({ data });
  const s = emptyShow();
  s.fixtures.push({ id: 'd', name: 'D', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never,
    { id: 'f', name: 'Fog', typeId: 'gen-fog', mode: '', universe: 0, address: 2, x: 0.5, y: 0.5 } as never);
  const port = { postMessage: (m: { data?: Uint8Array }) => { if (m.data) sent.push([...m.data.slice(0, 3)]); }, close() {} };
  say({ t: 'init', origin: performance.timeOrigin });
  say({ t: 'show', json: JSON.stringify(s) });
  say({ t: 'policy', quiet: false, blind: null });
  say({ t: 'port', key: 'box', port, outputs: [{ en: true, uni: 0 }] });
  say({ t: 'inputs', v: { live: { d: { intensity: 1 }, f: { fog: 1 } } } });
  // talking every second: the fog stays on
  for (let i = 0; i < 4; i++) { vi.advanceTimersByTime(1000); say({ t: 'call', m: 'syncBeats', a: [i], at: 0 }); }
  expect(sent.at(-1)).toEqual([255, 255, 0]);
  // silent: a few seconds later the fog is off, the light still on
  vi.advanceTimersByTime(PAGE_SILENT_MS + 1000);
  expect(sent.at(-1)).toEqual([255, 0, 0]);
  vi.useRealTimers();
});

it('a box that falls behind: its pixel universes go every n-th frame, the dimmers every frame (review 28)', async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const per = new Map<number, number>();
  const g = globalThis as unknown as { self: unknown; postMessage: unknown };
  const stats: { paced?: Record<string, { every: number; plain: number; pixel: number; pixels: number }> }[] = [];
  g.self = globalThis; g.postMessage = (m: { t: string }) => { if (m.t === 'stats') stats.push(m as never); };
  await import('./thread');
  const say = (data: unknown) => (globalThis as unknown as { onmessage: (e: { data: unknown }) => void }).onmessage({ data });
  const s = emptyShow();
  s.fixtures.push({ id: 'd', name: 'D', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
  for (let k = 1; k <= 4; k++) s.fixtures.push({ id: `s${k}`, name: `S${k}`, typeId: 'gen-strip170', mode: '', universe: k, address: 1, x: 0.5, y: 0.5 } as never);
  const port = { postMessage: (m: { uni?: number; data?: Uint8Array }) => { if (m.data) per.set(m.uni!, (per.get(m.uni!) ?? 0) + 1); }, close() {} };
  say({ t: 'init', origin: performance.timeOrigin });
  say({ t: 'show', json: JSON.stringify(s) });
  say({ t: 'policy', quiet: false, blind: null });
  say({ t: 'port', key: 'box', port, outputs: [] });
  // the box's page says it's replacing frames: twice, so every 4th
  say({ t: 'box', key: 'box', fps: 300, drops: 80 });
  say({ t: 'box', key: 'box', fps: 300, drops: 80 });
  // every light changing all the time
  const step = (i: number) => {
    const v = (i % 50) / 50;
    say({ t: 'inputs', v: { live: Object.fromEntries(s.fixtures.map((f) => [f.id, { intensity: v }])) } });
    vi.advanceTimersByTime(25);
  };
  for (let i = 0; i < 40; i++) step(i);
  per.clear();
  for (let i = 0; i < 160; i++) step(i);       // 4 s
  const u0 = per.get(0) ?? 0;
  expect(u0).toBeGreaterThan(130);
  for (let k = 1; k <= 4; k++) { expect(per.get(k)! / u0).toBeGreaterThan(0.2); expect(per.get(k)! / u0).toBeLessThan(0.3); }
  // and the thread says so (for the banner)
  const p = stats.at(-1)?.paced?.box;
  expect(p).toMatchObject({ every: 4, pixels: 4 });
  expect(p!.plain).toBeGreaterThan(p!.pixel * 3);
  vi.useRealTimers();
});

it('a box with no pixel-only universes: nothing gives way, whatever it says (review 28)', async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const stats: { paced?: Record<string, { every: number }> }[] = [];
  const g = globalThis as unknown as { self: unknown; postMessage: unknown };
  g.self = globalThis; g.postMessage = (m: { t: string }) => { if (m.t === 'stats') stats.push(m as never); };
  await import('./thread');
  const say = (data: unknown) => (globalThis as unknown as { onmessage: (e: { data: unknown }) => void }).onmessage({ data });
  const s = emptyShow();
  s.fixtures.push({ id: 'd', name: 'D', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
  say({ t: 'init', origin: performance.timeOrigin });
  say({ t: 'show', json: JSON.stringify(s) });
  say({ t: 'policy', quiet: false, blind: null });
  say({ t: 'port', key: 'box', port: { postMessage() {}, close() {} }, outputs: [] });
  for (let i = 0; i < 3; i++) say({ t: 'box', key: 'box', fps: 10, drops: 30 });
  vi.advanceTimersByTime(2000);
  expect(stats.at(-1)?.paced?.box.every).toBe(1);
  vi.useRealTimers();
});

it('an e2e moving the engine clock on (app/clock.ts): a 10 s fade on the wire is over at once', async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const sent: number[] = [];
  const g = globalThis as unknown as { self: unknown; postMessage: unknown };
  g.self = globalThis; g.postMessage = () => {};
  await import('./thread');
  const say = (data: unknown) => (globalThis as unknown as { onmessage: (e: { data: unknown }) => void }).onmessage({ data });
  const s = emptyShow();
  s.fixtures.push({ id: 'd', name: 'D', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
  s.cueLists.push({ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'a', name: 'A', values: { d: { intensity: 1 } }, fade: 10, advance: { mode: 'manual' } }] } as never);
  const port = { postMessage: (m: { data?: Uint8Array }) => { if (m.data) sent.push(m.data[0]); }, close() {} };
  say({ t: 'init', origin: performance.timeOrigin });
  say({ t: 'show', json: JSON.stringify(s) });
  say({ t: 'policy', quiet: false, blind: null });
  say({ t: 'port', key: 'box', port, outputs: [{ en: true, uni: 0 }] });
  say({ t: 'call', m: 'go', a: ['L'], at: performance.now() / 1000 });
  vi.advanceTimersByTime(1000);
  expect(sent.at(-1)).toBeGreaterThan(5);
  expect(sent.at(-1)).toBeLessThan(80);                 // a second into the fade
  say({ t: 'clock', shift: 20 });
  vi.advanceTimersByTime(100);
  expect(sent.at(-1)).toBe(255);                        // over
  vi.useRealTimers();
});

it('the page going (bye, R35-7): its safe look last on every box channel, then the channels shut and nothing more', async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const sent: number[][] = [];
  let closed = 0, ended = 0;
  const g = globalThis as unknown as { self: unknown; postMessage: unknown; close: unknown };
  g.self = globalThis; g.postMessage = () => {}; g.close = () => { ended++; };
  await import('./thread');
  const say = (data: unknown) => (globalThis as unknown as { onmessage: (e: { data: unknown }) => void }).onmessage({ data });
  const s = emptyShow();
  s.fixtures.push({ id: 'fl', name: 'Flame', typeId: 'gen-flame', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
  const port = { postMessage: (m: { data?: Uint8Array }) => { if (m.data) sent.push([...m.data.slice(0, 2)]); }, close() { closed++; } };
  say({ t: 'init', origin: performance.timeOrigin });
  say({ t: 'show', json: JSON.stringify(s) });
  say({ t: 'policy', quiet: false, blind: null });
  say({ t: 'port', key: 'box', port, outputs: [{ en: true, uni: 0 }] });
  say({ t: 'inputs', v: { armed: true, live: { fl: { flame: 1 } } } });
  vi.advanceTimersByTime(200);
  const before = sent.length;
  say({ t: 'bye', frames: [[0, new Uint8Array(512)]] });
  expect(sent.length).toBe(before + 1);
  expect(sent.at(-1)).toEqual([0, 0]);
  expect([closed, ended]).toEqual([1, 1]);
  vi.advanceTimersByTime(500);
  expect(sent.length).toBe(before + 1);                  // (nothing after it)
  vi.useRealTimers();
});

it('the wire and the page agree on an effect at every moment: GO just before the beat, a tempo change with its moment (R39-1, R39-9)', async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const wire: { at: number; data: number[] }[] = [];
  const g = globalThis as unknown as { self: unknown; postMessage: unknown };
  g.self = globalThis; g.postMessage = () => {};
  await import('./thread');
  const { Engine } = await import('../engine/engine');
  const say = (data: unknown) => (globalThis as unknown as { onmessage: (e: { data: unknown }) => void }).onmessage({ data });
  const s = emptyShow();
  for (let i = 0; i < 8; i++) s.fixtures.push({ id: `p${i}`, name: `P${i}`, typeId: 'gen-dimmer', mode: '', universe: 0, address: i + 1, x: i / 8, y: 0.5 } as never);
  s.effects.push({ id: 'fx', name: 'Chase', kind: 'chase', fixtures: s.fixtures.map((f) => f.id), params: { tempo: true, speed: 4 } } as never);
  s.cueLists.push({ id: 'L', name: 'L', end: 'stop', cues: [{ id: 'a', name: 'A', values: {}, fade: 0, effects: ['fx'], advance: { mode: 'manual' } }] } as never);
  const port = { postMessage: (m: { data?: Uint8Array }) => { if (m.data) wire.push({ at: performance.now() / 1000, data: [...m.data.slice(0, 8)] }); }, close() {} };
  let pageAt: number | null = null;
  say({ t: 'init', origin: performance.timeOrigin });
  say({ t: 'show', json: JSON.stringify(s) });
  say({ t: 'policy', quiet: false, blind: null });
  say({ t: 'port', key: 'box', port, outputs: [{ en: true, uni: 0 }] });
  say({ t: 'call', m: 'syncBeats', a: [0], at: 0 });
  const GO = 5.99, TEMPO = 8.013;              // 10 ms before beat 12; a new tempo between frames
  let went = false, changed = false;
  for (let ms = 1; ms <= 11000; ms++) {
    vi.advanceTimersByTime(1);
    const now = performance.now() / 1000;
    // (as the page says them: the GO with its moment, the tempo with the moment it changed)
    if (!went && now >= GO) { say({ t: 'call', m: 'go', a: ['L'], at: GO }); went = true; }
    if (!changed && now >= TEMPO) { say({ t: 'inputs', v: { bpm: 140, bpmAt: TEMPO } }); changed = true; }
  }
  // each frame the thread sent (when something changed) against the page's engine for that same
  // moment, a page whose own frames fall 12 ms after the thread's
  const lit = (d: ArrayLike<number>) => Array.from(d).map((v) => (v > 127 ? 1 : 0)).join('');
  let checked = 0;
  for (const w of wire.filter((x) => x.at > 6 && x.at < 10.9)) {
    const probe = new Engine(() => s, () => pageAt!);
    pageAt = 0; probe.syncBeats(0);
    let goneP = false, chP = false;
    for (let t = 0.012; t < w.at; t += 0.025) { pageAt = t; if (!goneP && t >= GO) { pageAt = GO; probe.go('L'); goneP = true; pageAt = t; } if (!chP && t >= TEMPO) { probe.setBpm(140, TEMPO); chP = true; } probe.tick(); }
    pageAt = w.at;
    if (!goneP) probe.go('L');
    if (!chP && w.at >= TEMPO) probe.setBpm(140, TEMPO);
    const f = probe.tick().frames.get(0)!;
    expect(lit(f.slice(0, 8)), `at ${w.at.toFixed(3)}`).toBe(lit(w.data));
    expect([...f.slice(0, 8)], `at ${w.at.toFixed(3)}`).toEqual(w.data);
    pageAt = null; checked++;
  }
  expect(checked).toBeGreaterThan(15);
  vi.useRealTimers();
});

it('the page stalled mid-song: the thread steps the song\'s cues itself, each at its own moment, and skips the page\'s late commands for them (R40-8)', async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const sent: number[] = [];
  const g = globalThis as unknown as { self: unknown; postMessage: unknown };
  g.self = globalThis; g.postMessage = () => {};
  await import('./thread');
  const say = (data: unknown) => (globalThis as unknown as { onmessage: (e: { data: unknown }) => void }).onmessage({ data });
  const s = emptyShow();
  s.fixtures.push({ id: 'd', name: 'D', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
  // a list with a cue a second, cue k: dimmer at k + 1; the song steps through them
  const cues = Array.from({ length: 10 }, (_, k) => ({ id: `c${k}`, name: `C${k}`, values: { d: { intensity: (k + 1) / 255 } }, fade: 0, advance: { mode: 'manual' } }));
  s.cueLists.push({ id: 'S', name: 'Song', end: 'stop', cues } as never);
  const items = cues.map((c, k) => ({ id: `i${k}`, at: k, lane: 'list:S', do: { do: 'goto', list: 'S', cue: c.id } }));
  const port = { postMessage: (m: { data?: Uint8Array }) => { if (m.data) sent.push(m.data[0]); }, close() {} };
  say({ t: 'init', origin: performance.timeOrigin });
  say({ t: 'show', json: JSON.stringify(s) });
  say({ t: 'policy', quiet: false, blind: null });
  say({ t: 'port', key: 'box', port, outputs: [{ en: true, uni: 0 }] });
  const now = () => performance.now() / 1000;
  // the page plays the song from 0: its first cue, and a frame's word on where the song is
  const t0 = now();
  say({ t: 'call', m: 'act', a: [items[0].do], at: t0, item: 'i0' });
  const beat = (done: number, withItems = false) => say({ t: 'song', run: 1, playing: true, pos: done, at: t0 + done, rate: 1, done, ...(withItems ? { items } : {}) });
  beat(0, true);
  for (let k = 0; k < 20; k++) { vi.advanceTimersByTime(25); beat((k + 1) * 0.025); }
  expect(sent.at(-1)).toBe(1);
  // the page stalls 4 s (nothing from it): the wire goes on through cues 1, 2, 3, 4 on time
  const seen: number[] = [];
  for (let k = 0; k < 160; k++) { vi.advanceTimersByTime(25); seen.push(sent.at(-1)!); }
  expect(sent.at(-1)).toBe(5);                                  // 4.5 s into the song: cue 4
  // (cue 2 came within a frame or two of 2 s: index of the first frame showing 3)
  const at3 = seen.indexOf(3);
  expect(Math.abs((0.5 + (at3 + 1) * 0.025) - 2)).toBeLessThan(0.15);
  // the page comes back: its late commands for the cues the thread did change nothing (a jump
  // back to cue 1 would show as 2)
  for (const k of [1, 2, 3, 4]) say({ t: 'call', m: 'act', a: [items[k].do], at: now() - 0.25, item: `i${k}` });
  beat(4.5);
  vi.advanceTimersByTime(50);
  expect(sent.at(-1)).toBe(5);
  // and on: the page's own command for the next cue is applied as ever
  vi.advanceTimersByTime(475);
  say({ t: 'call', m: 'act', a: [items[5].do], at: now(), item: 'i5' });
  beat(5);
  vi.advanceTimersByTime(50);
  expect(sent.at(-1)).toBe(6);
  vi.useRealTimers();
});

it('a moment armed ahead (R61-1): done by the thread on its own at its moment, not again when the page says it, not at all when disarmed', async () => {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const sent: { t: number; v: number }[] = [];
  const g = globalThis as unknown as { self: unknown; postMessage: unknown };
  g.self = globalThis; g.postMessage = () => {};
  await import('./thread');
  const say = (data: unknown) => (globalThis as unknown as { onmessage: (e: { data: unknown }) => void }).onmessage({ data });
  const s = emptyShow();
  s.fixtures.push({ id: 'd', name: 'D', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
  s.cueLists.push({ id: 'L', name: 'Looks', end: 'loop', cues: [
    { id: 'a', name: 'Low', values: { d: { intensity: 0.2 } }, fade: 0, advance: { mode: 'manual' } },
    { id: 'b', name: 'Burst', values: { d: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } }] } as never);
  const port = { postMessage: (m: { data?: Uint8Array }) => { if (m.data) sent.push({ t: performance.now(), v: m.data[0] }); }, close() {} };
  say({ t: 'init', origin: performance.timeOrigin });
  say({ t: 'show', json: JSON.stringify(s) });
  say({ t: 'policy', quiet: false, blind: null });
  say({ t: 'port', key: 'box', port, outputs: [{ en: true, uni: 0 }] });
  const now = () => performance.now() / 1000;
  say({ t: 'call', m: 'jumpTo', a: ['L', 0], at: now() });
  vi.advanceTimersByTime(200);
  expect(sent.at(-1)!.v).toBe(51);
  // armed 1 s ahead; the page stays silent (busy): the wire changes on the moment, within a frame
  const due = now() + 1;
  say({ t: 'call', m: 'actQuiet', a: [{ do: 'goto', list: 'L', cue: 'b' }], at: 0, item: 'sched:x@1', armed: 1 });
  for (let i = 0; i < 60; i++) { vi.advanceTimersByTime(25); if (i % 8 === 0) say({ t: 'call', m: 'syncBeats', a: [0], at: now() }); }
  const first = sent.find((x) => x.v === 255)!;
  expect(Math.abs(first.t / 1000 - due)).toBeLessThan(0.05);
  // the page gets there late with the same command and item: left out (back to Low first, to see it)
  say({ t: 'call', m: 'jumpTo', a: ['L', 0], at: now() });
  say({ t: 'call', m: 'actQuiet', a: [{ do: 'goto', list: 'L', cue: 'b' }], at: due, item: 'sched:x@1' });
  vi.advanceTimersByTime(100);
  expect(sent.at(-1)!.v).toBe(51);
  // armed, then disarmed (the timetable switched off): nothing
  say({ t: 'call', m: 'actQuiet', a: [{ do: 'goto', list: 'L', cue: 'b' }], at: 0, item: 'sched:y@2', armed: 0.5 });
  say({ t: 'disarm', item: 'sched:y@2' });
  vi.advanceTimersByTime(1000);
  expect(sent.at(-1)!.v).toBe(51);
  vi.useRealTimers();
});
