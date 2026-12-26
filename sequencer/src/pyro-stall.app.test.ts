// The output thread and the pyro while the page is stalled or gone (thread.ts, the pyro review's
// PY-1, PY-2, PY-6; PY-3 and PY-4 as the thread asks Link). The thread never fires a song's pyro
// moment on its own (it doesn't know a loop, a Next part or a clock that stopped): it notes it as
// skipped ("stalled"). The page silent for PYRO_PAGE_SILENT_S: the safety and the key go to 0 here by
// themselves. A shot counts as fired only once its frame went to Link. A pyro universe goes to Link
// only while Link says it's ours, never to a Link older than 1.6.0, and with one protocol.
import { afterEach, expect, it, vi } from 'vitest';
import { emptyShow } from './model/format';
import { PYRO_PAGE_SILENT_S } from './model/pyro';

afterEach(() => { vi.useRealTimers(); });
type W = { t: number; d: number[] };
const PAGE = 'page-me';
async function rig(opts: { version?: string; refuse?: string; proto?: 'artnet' | 'sacn' | 'both' } = {}) {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  const wire: W[] = [], posted: any[] = [], texts: any[] = [];
  const g = globalThis as any;
  g.self = globalThis; g.postMessage = (m: any) => posted.push(m);
  let sock: FakeWS | null = null;
  class FakeWS {
    readyState = 1; binaryType = ''; onmessage: any; onclose: any; refuse = opts.refuse;
    constructor(public url: string) { sock = this; setTimeout(() => this.onmessage?.({ data: JSON.stringify({ type: 'hello', version: opts.version ?? '1.6.0' }) }), 0); }
    send(b: any) {
      if (typeof b === 'string') {
        const m = JSON.parse(b); texts.push(m);
        // (Link 1.6: a "nodes" route asks for the universe; another window may hold it)
        if (m.type === 'routes' && !/^1\.[0-5]\./.test(opts.version ?? '1.6.0')) for (const r of m.routes) if (r.to === 'nodes') setTimeout(() => this.onmessage?.({ data: JSON.stringify(this.refuse ? { type: 'claim', uni: r.uni, ok: false, page: this.refuse } : { type: 'claim', uni: r.uni, ok: true }) }), 0);
        return;
      }
      const u = new Uint8Array(b instanceof ArrayBuffer ? b : b.buffer ?? b); const uni = u[2] | (u[3] << 8);
      if (uni === 100) wire.push({ t: performance.now(), d: [...u.slice(6, 6 + 26)] });
    }
    close() {}
  }
  g.WebSocket = FakeWS;
  await import('./output/thread');
  const say = (data: unknown) => g.onmessage({ data });
  const s = emptyShow();
  s.fixtures.push({ id: 'N', name: 'Node', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, x: 0, y: 0 } as never);
  say({ t: 'init', origin: performance.timeOrigin, page: PAGE });
  say({ t: 'show', json: JSON.stringify(s) });
  say({ t: 'policy', quiet: false, blind: null });
  say({ t: 'pyroMine', on: true, other: false });
  say({ t: 'link', on: true, url: 'ws://127.0.0.1:1/ws', proto: opts.proto ?? 'artnet' });
  say({ t: 'inputs', v: { armed: true } });
  vi.advanceTimersByTime(30);
  const now = () => performance.now() / 1000;
  const fired = (j: number) => wire.filter((f) => f.d[2 + j - 1] === 255);
  const results = () => posted.filter((m) => m.t === 'pyro').flatMap((m) => m.log).map((r: any) => `${r.key}:${r.jack}:${r.ok ? 'fired' : r.why}`);
  // the page playing a song: its window from now, a `song` message every frame up to `to` s
  const play = (items: object[], run = 1) => {
    const t0 = now();
    say({ t: 'call', m: 'pyroWindow', a: ['song', t0], at: t0 });
    const beat = (pos: number, withItems = false) => say({ t: 'song', run, seg: 1, playing: true, pos, at: t0 + pos, rate: 1, done: pos, ...(withItems ? { items } : {}) });
    beat(0, true);
    return { t0, to: (s: number) => { for (let k = 1; k <= Math.round(s / 0.025); k++) { vi.advanceTimersByTime(25); beat(k * 0.025); } } };
  };
  return { wire, posted, texts, say, now, fired, results, play, sock: () => sock! };
}
const pyroItem = (at: number, jack: number) => ({ id: `P${jack}`, at, lane: 'special', do: { do: 'pyro', shots: [{ fixture: 'N', jack }] } });

it('PY-1: the page stalls just before a loop end: the moment after it never fires, it\'s noted "stalled"', async () => {
  const h = await rig();
  const p = h.play([pyroItem(5.05, 1)]);
  p.to(4.95);
  expect(h.wire.at(-1)!.d[0]).toBe(178);
  vi.advanceTimersByTime(250);
  expect(h.fired(1).length).toBe(0);
  expect(h.results()).toContain('song:P1:1:stalled');
});

it('PY-1: a stall over a part Next part jumps over, and a followed clock that stopped: nothing fires', async () => {
  const a = await rig();
  a.play([pyroItem(8.2, 2)]).to(7.9);
  vi.advanceTimersByTime(500);
  expect(a.fired(2).length).toBe(0);
  const b = await rig();
  b.play([pyroItem(2.5, 3)]).to(2.0);
  vi.advanceTimersByTime(1000);
  expect(b.fired(3).length).toBe(0);
  expect(b.results()).toContain('song:P3:3:stalled');
});

it('PY-2: the page silent: the safety and the key at 0 within PYRO_PAGE_SILENT_S and a frame; back, up again', async () => {
  const h = await rig();
  h.play([pyroItem(30, 1)]).to(2);
  expect(h.wire.at(-1)!.d.slice(0, 2)).toEqual([178, 90]);
  const quietFrom = performance.now();
  vi.advanceTimersByTime(PYRO_PAGE_SILENT_S * 1000 + 30);
  const down = h.wire.find((f) => f.t > quietFrom && f.d[0] === 0)!;
  expect(down).toBeTruthy();
  expect(down.t - quietFrom).toBeLessThanOrEqual(PYRO_PAGE_SILENT_S * 1000 + 25);
  expect(down.d[1]).toBe(0);
  h.say({ t: 'alive' }); vi.advanceTimersByTime(30);
  expect(h.wire.at(-1)!.d[0]).toBe(178);
});

it('PY-2: Stop from a page that talks (the window shut): down in the next frame', async () => {
  const h = await rig();
  h.play([pyroItem(30, 1)]).to(2);
  const at = performance.now();
  h.say({ t: 'call', m: 'pyroWindow', a: ['song', null], at: h.now() });
  vi.advanceTimersByTime(26);
  const down = h.wire.find((f) => f.t > at && f.d[0] === 0)!;
  expect(down.t - at).toBeLessThanOrEqual(26);
});

it('PY-6: the thread itself frozen past a shot: never "fired" with nothing on the wire', async () => {
  const h = await rig();
  const p = h.play([]);
  p.to(2);
  // (a GO's shot, then the worker's clock jumps a second on without a frame: laptop lid, tab freeze)
  h.say({ t: 'call', m: 'pyroFire', a: ['cue:L:c', [{ fixture: 'N', jack: 4 }]], at: h.now() });
  (performance as any).now = ((orig) => () => orig() + 1000)(performance.now.bind(performance));
  h.say({ t: 'alive' });
  vi.advanceTimersByTime(25);
  expect(h.fired(4).length).toBe(0);
  expect(h.results()).toEqual(['cue:L:c:4:late']);
});

it('a GO\'s shot on time: fired once, after its frame went out', async () => {
  const h = await rig();
  const p = h.play([]);
  p.to(2);
  h.say({ t: 'call', m: 'pyroFire', a: ['cue:L:c', [{ fixture: 'N', jack: 4 }]], at: h.now() });
  for (let i = 0; i < 12; i++) { vi.advanceTimersByTime(25); h.say({ t: 'alive' }); }
  expect(h.fired(4).length).toBeGreaterThan(3);
  expect(h.results()).toEqual(['cue:L:c:4:fired']);
});

it('PY-3: another window holds the pyro universe at Link: nothing of it sent from here, said; let go: ours', async () => {
  const h = await rig({ refuse: 'page-other' });
  h.play([pyroItem(30, 1)]).to(2);
  expect(h.wire.length).toBe(0);
  expect(h.posted.filter((m) => m.t === 'claim').at(-1)).toMatchObject({ ok: false, other: true });
  h.say({ t: 'call', m: 'pyroFire', a: ['cue:L:c', [{ fixture: 'N', jack: 1 }]], at: h.now() });
  vi.advanceTimersByTime(25);
  expect(h.results().at(-1)).toBe('cue:L:c:1:other');
  // (our own page's socket held it for a moment: not "another window", asked again until ours)
  h.sock().refuse = PAGE;
  h.sock().onmessage({ data: JSON.stringify({ type: 'claim', uni: 100, ok: false, page: PAGE }) });
  expect(h.posted.filter((m) => m.t === 'claim').at(-1)).toMatchObject({ ok: false, other: false });
  h.sock().refuse = undefined;
  h.sock().onmessage({ data: JSON.stringify({ type: 'free', uni: 100 }) });
  for (let i = 0; i < 8; i++) { vi.advanceTimersByTime(25); h.say({ t: 'alive' }); }
  expect(h.posted.filter((m) => m.t === 'claim').at(-1)).toMatchObject({ ok: true });
  expect(h.wire.length).toBeGreaterThan(3);
});

it('PY-3: this window without the pyro lock: the universe isn\'t even asked for, nothing sent', async () => {
  const h = await rig();
  h.say({ t: 'pyroMine', on: false, other: true });
  h.play([pyroItem(30, 1)]).to(1);
  const n = h.wire.length;
  h.play([pyroItem(30, 1)]).to(1);
  expect(h.wire.length).toBe(n);
  expect(h.texts.filter((m) => m.type === 'routes').at(-1).routes.some((r: any) => r.uni === 100)).toBe(false);
});

it('PY-13: a Link older than 1.6.0 gets no pyro universe at all', async () => {
  const h = await rig({ version: '1.5.0' });
  h.play([pyroItem(30, 1)]).to(2);
  expect(h.wire.length).toBe(0);
  expect(h.texts.filter((m) => m.type === 'routes').flatMap((m) => m.routes).some((r: any) => r.uni === 100)).toBe(false);
  expect(h.posted.filter((m) => m.t === 'claim').at(-1)).toMatchObject({ ok: false, old: true });
});

it('PY-4: Link set to "both": a pyro universe is asked for as Art-Net alone; "sacn": sACN alone', async () => {
  for (const [proto, want] of [['both', 'artnet'], ['artnet', 'artnet'], ['sacn', 'sacn']] as const) {
    const h = await rig({ proto });
    h.play([pyroItem(30, 1)]).to(0.5);
    const r = h.texts.filter((m) => m.type === 'routes').flatMap((m) => m.routes).filter((x: any) => x.uni === 100);
    expect([proto, [...new Set(r.map((x: any) => `${x.proto}/${x.to}`))]]).toEqual([proto, [`${want}/nodes`]]);
  }
});
