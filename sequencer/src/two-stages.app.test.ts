// @vitest-environment happy-dom
// A festival weekend: two stages, a box each, both as they come out of the box (the same name,
// dmx-gateway, and the same universes). Stage B's box going quiet is never taken for "moved to"
// stage A's (R43-1); one box can be handed over, blind or blacked out while the other goes on
// (R43-4); a box that doesn't answer is "nothing reaches it", and it gets the look it had, not each
// new one, until it answers again (R43-3).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { freshApp, smallShow } from './app.harness';

const win = () => ({ closed: false, postMessage: vi.fn(), close() { this.closed = true; } });
async function twoBoxes(name = 'dmx-gateway') {
  const h = await freshApp();
  vi.stubGlobal('open', () => win());
  const { app } = h;
  smallShow(app);
  app.bridges = [];
  app.show.outputs.devices = [{ host: 'a.local' }, { host: 'b.local' }];
  // (both in the show from the start, as a show file names them)
  app.replaceShow(JSON.parse(JSON.stringify(app.show)));
  const [a, b] = app.bridges;
  for (const x of [a, b]) { x.open(); x.handle({ type: 'ready', name, outputs: [{ en: true, uni: 0 }, { en: true, uni: 1 }] }); }
  return { ...h, a, b };
}
afterEach(() => vi.unstubAllGlobals());

describe('two boxes with one name (R43-1)', () => {
  it('stage B goes quiet: a red bar for it, never "moved to" stage A; the top bar not plain On stage', async () => {
    const { app, a, b } = await twoBoxes();
    expect(app.sawTogether(a.host, b.host)).toBe(true);
    b.handle({ type: 'status', ws: 'closed' });
    expect(b.state).toBe('reconnecting');
    expect(app.movedTo(b)).toBeUndefined();
    expect(app.alarmed(b)).toBe(true);
    expect(app.partOut()).toEqual([{ host: 'b.local', name: 'dmx-gateway (b.local)', why: 'lost' }]);
  });

  it('the same box at a new address (added after the old one went quiet) is still a move', async () => {
    const { app } = await freshApp();
    vi.stubGlobal('open', () => win());
    app.bridges = []; app.show.outputs.devices = [{ host: 'old.local' }];
    app.replaceShow(JSON.parse(JSON.stringify(app.show)));
    const [old] = app.bridges;
    old.open(); old.handle({ type: 'ready', name: 'Bar box', outputs: [{ en: true, uni: 0 }] });
    old.handle({ type: 'status', ws: 'closed' });
    await new Promise((r) => setTimeout(r, 5));
    app.addDevice('new.local');
    const nu = app.bridges.find((x: any) => x.host === 'new.local');
    nu.open(); nu.handle({ type: 'ready', name: 'Bar box', outputs: [{ en: true, uni: 0 }] });
    expect(app.movedTo(old)).toBe(nu);
    expect(app.alarmed(old)).toBe(false);
  });

  it('two boxes of the show that were never connected together: no move between them either', async () => {
    const { app } = await freshApp();
    vi.stubGlobal('open', () => win());
    app.bridges = []; app.show.outputs.devices = [{ host: 'a.local' }, { host: 'b.local' }];
    app.replaceShow(JSON.parse(JSON.stringify(app.show)));
    const [a, b] = app.bridges;
    b.open(); b.handle({ type: 'ready', name: 'dmx-gateway', outputs: [{ en: true, uni: 0 }] });
    b.handle({ type: 'status', ws: 'closed' });
    a.open(); a.handle({ type: 'ready', name: 'dmx-gateway', outputs: [{ en: true, uni: 0 }] });
    expect(app.movedTo(b)).toBeUndefined();          // (a was in the show already: another box)
    expect(app.alarmed(b)).toBe(true);
  });

  it('two boxes sharing a name and universes: the clash is there for the list, not said again on a reconnect', async () => {
    const warn = vi.fn();
    const { app } = await twoBoxes();
    const { ui } = await import('./ui/ui.svelte');
    const said: string[] = [];
    ui.warn = ((t: string) => { said.push(t); warn(); }) as never;
    // (said when the second came: once each, not again for the same pair)
    app.bridges[1].handle({ type: 'status', ws: 'closed' }); app.bridges[1].handle({ type: 'status', ws: 'open' });
    expect(said).toEqual([]);
    const c = app.boxClash();
    expect(c.names).toEqual([{ name: 'dmx-gateway', hosts: ['a.local', 'b.local'] }]);
    expect(c.shared).toEqual([{ unis: [0, 1], hosts: ['a.local', 'b.local'] }]);
  });
});

describe('one box only (R43-4)', () => {
  it('hand over one box: it gets nothing, the other goes on; taken back it fades in from dark', async () => {
    const { app, a, b } = await twoBoxes();
    const sentTo: Record<string, number> = { 'a.local': 0, 'b.local': 0 };
    for (const x of [a, b]) x.send = (() => { sentTo[x.host]++; return true; }) as never;
    app.go('L'); app.tick();
    expect(app.boxMenu(b).map((m: any) => m.label ?? m.heading)).toEqual(['dmx-gateway (b.local) only', 'Hand over this box', 'Blind for this box', 'Blackout this box']);
    await app.setBoxScope('b.local', 'handed', true);
    expect(b.held).toBe('handed');
    sentTo['a.local'] = 0; sentTo['b.local'] = 0;
    app.lastGo = { id: '', at: -1e9 };
    app.go('L'); for (let k = 0; k < 4; k++) app.tick();
    expect(sentTo['a.local']).toBeGreaterThan(0);
    expect(sentTo['b.local']).toBe(0);
    expect(app.partOut().map((p: any) => p.why)).toEqual(['handed']);
    expect(app.handedOver).toBe(false);                   // (the rest isn't handed over)
    const { ui } = await import('./ui/ui.svelte');
    ui.confirm = (async () => true) as never;
    await app.setBoxScope('b.local', 'handed', false);
    app.tick();
    expect(b.held).toBe('');
    expect(app.engine.uniLevels).toMatch(/^0:0(\.\d+)?,1:0(\.\d+)?$/);     // (fading in from dark)
  });

  it('blackout of one box darkens only the lights on its universes, the master untouched', async () => {
    const { app } = await twoBoxes();
    // (box b on universes 2 and 3 now: two stages done right)
    app.bridges[1].handle({ type: 'ready', name: 'Stage B', outputs: [{ en: true, uni: 2 }] });
    app.show.fixtures.push({ id: 'q1', name: 'Q1', typeId: 'gen-dimmer', mode: '', universe: 2, address: 1, x: 0.5, y: 0.5 });
    app.show.cueLists[0].cues[0].values.q1 = { intensity: 1 };
    app.go('L'); app.tick();
    await app.setBoxScope('b.local', 'black', true);
    app.tick();
    expect(app.engine.uniLevels).toBe('2:0');
    const f = app.engine.tick().frames;
    expect(f.get(2)![0]).toBe(0);
    expect(f.get(0)![0]).toBe(255);
    expect(app.grandMaster).toBe(1);
    await app.setBoxScope('b.local', 'black', false);
    app.tick();
    expect(app.engine.uniLevels).toBe('');
  });

  it('blind for one box: it keeps the look it had while the other one follows', async () => {
    const { app, a, b } = await twoBoxes();
    const last: Record<string, number> = {};
    for (const x of [a, b]) x.send = ((u: number, d: Uint8Array) => { if (u === 0) last[x.host] = d[0]; return true; }) as never;
    app.go('L'); for (let k = 0; k < 3; k++) app.tick();
    expect(last).toEqual({ 'a.local': 255, 'b.local': 255 });
    await app.setBoxScope('b.local', 'blind', true);
    app.lastGo = { id: '', at: -1e9 };                  // (past the double-press guard)
    app.go('L'); for (let k = 0; k < 3; k++) app.tick();          // (cue 2: P1 at half)
    expect(last['a.local']).toBe(128);
    expect(last['b.local']).toBe(255);
  });
});

describe('nothing reaches the box (R43-3)', () => {
  it('a box that answers nothing is stalled, held on the look it had, and gets the newest when it answers', async () => {
    const { app, a, b } = await twoBoxes();
    const last: Record<string, number> = {};
    for (const x of [a, b]) x.send = ((u: number, d: Uint8Array) => { if (u === 0) last[x.host] = d[0]; return true; }) as never;
    app.go('L'); for (let k = 0; k < 3; k++) app.tick();
    // its page sends one frame every 2 s without an answer (bridge.html ACK_WAIT), frames waiting
    for (const f of [1, 0, 1, 0]) b.handle({ type: 'stats', fps: f, drops: 8 });
    expect(b.slow).toBe('stalled');
    expect(b.stalledAt).toBeGreaterThan(0);
    app.tick();
    app.lastGo = { id: '', at: -1e9 };
    app.go('L'); for (let k = 0; k < 3; k++) app.tick();
    expect(b.held).toBe('blind');
    expect(last['b.local']).toBe(255);                    // (the look it had, not the new one)
    expect(last['a.local']).toBe(128);
    expect(app.partOut().map((p: any) => p.why)).toEqual(['lost']);
    // it answers again: a still look's heartbeat comes through
    for (const f of [4, 4, 4, 4]) b.handle({ type: 'stats', fps: f, drops: 0 });
    expect(b.stalledAt).toBe(0);
    for (let k = 0; k < 3; k++) app.tick();
    expect(b.held).toBe('');
    expect(last['b.local']).toBe(128);                    // (the newest look)
  });

  it('a slow box answering once a second is slow, not stalled', async () => {
    const { b } = await twoBoxes();
    for (const f of [1, 1, 1, 1]) b.handle({ type: 'stats', fps: f, drops: 6 });
    expect(b.slow).toBe('slow');
    expect(b.stalledAt).toBe(0);
  });
});
