// @vitest-environment happy-dom
// R44-A: newer firmware says which box it is (boxId, the factory MAC) and whether its socket to the
// box stalled (stalled, since). With an id, a move is the same id at a new address and never another
// id, whatever the names; without (older firmware) the round-43 rules stay. A stall the page says is
// one at once, with its own since; without it the stall is still inferred from the frames.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { freshApp } from './app.harness';
import { boxIdOf } from './output/bridge';

const win = () => ({ closed: false, postMessage: vi.fn(), close() { this.closed = true; } });
afterEach(() => vi.unstubAllGlobals());
async function oneThenAnother(oldSays: Record<string, unknown>, newSays: Record<string, unknown>) {
  const { app } = await freshApp();
  vi.stubGlobal('open', () => win());
  app.bridges = []; app.show.outputs.devices = [{ host: 'old.local' }];
  app.replaceShow(JSON.parse(JSON.stringify(app.show)));
  const [old] = app.bridges;
  old.open(); old.handle({ type: 'ready', outputs: [{ en: true, uni: 0 }], ...oldSays });
  old.handle({ type: 'status', ws: 'closed' });
  await new Promise((r) => setTimeout(r, 5));
  app.addDevice('new.local');
  const nu = app.bridges.find((x: any) => x.host === 'new.local');
  nu.open(); nu.handle({ type: 'ready', outputs: [{ en: true, uni: 0 }], ...newSays });
  return { app, old, nu };
}

describe('box id (R44-A)', () => {
  it('only 12 hex digits count as an id', () => {
    expect(boxIdOf('A0B1C2D3E4F5')).toBe('a0b1c2d3e4f5');
    expect(boxIdOf('')).toBe('');
    expect(boxIdOf(undefined)).toBe('');
    expect(boxIdOf('a0:b1:c2:d3:e4:f5')).toBe('');
  });

  it('the same id at a new address is a move, even under a new name', async () => {
    const { app, old, nu } = await oneThenAnother({ name: 'Bar box', boxId: 'a0b1c2d3e4f5' }, { name: 'dmx-gateway', boxId: 'A0B1C2D3E4F5' });
    expect(old.boxId).toBe('a0b1c2d3e4f5');
    expect(app.movedTo(old)).toBe(nu);
    expect(app.alarmed(old)).toBe(false);
  });

  it('another id is never a move, however alike the name and universes', async () => {
    const { app, old } = await oneThenAnother({ name: 'dmx-gateway', boxId: 'a0b1c2d3e4f5' }, { name: 'dmx-gateway', boxId: '0123456789ab' });
    expect(app.movedTo(old)).toBeUndefined();
    expect(app.alarmed(old)).toBe(true);
  });

  it('older firmware (no id, or an empty one): the name and universes decide, as in round 43', async () => {
    const { app, old, nu } = await oneThenAnother({ name: 'Bar box' }, { name: 'Bar box', boxId: '' });
    expect(app.movedTo(old)).toBe(nu);
    const mixed = await oneThenAnother({ name: 'Bar box', boxId: 'a0b1c2d3e4f5' }, { name: 'Bar box' });
    expect(mixed.app.movedTo(mixed.old)).toBe(mixed.nu);
  });

  it('the id is kept for the address: after a restart it is known before the box answers', async () => {
    const { app } = await oneThenAnother({ name: 'Bar box', boxId: 'a0b1c2d3e4f5' }, { name: 'x', boxId: '0123456789ab' });
    app.replaceShow(JSON.parse(JSON.stringify(app.show)));
    expect(app.bridges.find((x: any) => x.host === 'old.local')?.boxId).toBe('a0b1c2d3e4f5');
  });
});

describe('the box page says the stall (R44-A)', () => {
  async function ready() {
    const { app } = await freshApp();
    vi.stubGlobal('open', () => win());
    app.bridges = []; app.show.outputs.devices = [{ host: 'a.local' }];
    app.replaceShow(JSON.parse(JSON.stringify(app.show)));
    const [b] = app.bridges;
    b.open(); b.handle({ type: 'ready', name: 'Stage', outputs: [{ en: true, uni: 0 }], boxId: 'a0b1c2d3e4f5' });
    return b;
  }
  it('stalled with its since: stalled at once, since as the page says', async () => {
    const b = await ready();
    b.handle({ type: 'stats', fps: 0, drops: 4, acks: 0, unacked: 1, silentMs: 3200, stalled: true, since: 1_700_000_000_000, reconnects: 1 });
    expect(b.slow).toBe('stalled');
    expect(b.stalledAt).toBe(1_700_000_000_000);
    b.handle({ type: 'stats', fps: 30, drops: 0, acks: 30, unacked: 0, silentMs: 0, stalled: false, since: 0, reconnects: 1 });
    expect(b.slow).toBe('');
    expect(b.stalledAt).toBe(0);
  });
  it('its new socket opening in the middle of the stall: still that stall, no red "lost" bar on top', async () => {
    const b = await ready();
    const { app } = await import('./app.svelte');
    b.handle({ type: 'stats', fps: 0, drops: 4, stalled: true, since: 1_700_000_000_000 });
    b.handle({ type: 'status', ws: 'closed' });
    expect(b.state).toBe('reconnecting');
    expect(b.slow).toBe('stalled');
    expect(b.stalledAt).toBe(1_700_000_000_000);
    expect(app.alarmed(b)).toBe(false);
    b.handle({ type: 'status', ws: 'open' });
    b.handle({ type: 'stats', fps: 1, drops: 0, stalled: true, since: 1_700_000_000_000 });
    expect(b.slow).toBe('stalled');
    expect(b.stalledAt).toBe(1_700_000_000_000);
  });
  it('a page that says no stall is not taken for one from a trickle of frames', async () => {
    const b = await ready();
    for (const fps of [1, 0, 1, 0, 1]) b.handle({ type: 'stats', fps, drops: 3, acks: fps, unacked: 0, silentMs: 0, stalled: false, since: 0, reconnects: 0 });
    expect(b.slow).toBe('slow');
  });
  it('an older page (no stalled field): inferred from the frames, as before', async () => {
    const b = await ready();
    for (const fps of [1, 0, 1, 0, 1]) b.handle({ type: 'stats', fps, drops: 3 });
    expect(b.slow).toBe('stalled');
    expect(b.stalledAt).toBeGreaterThan(0);
  });
});
