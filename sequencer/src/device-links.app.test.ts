// @vitest-environment happy-dom
// The devices' own pages from the top bar: every box of the show at http://<address>/, the nodes
// LuxDMX Link found (an OpenFireworks fleet master said as such: the pyro nodes are armed there),
// nothing secret in a link, and none for a page locked for the show, play only, or a guest who may
// not touch the boxes.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { freshApp } from './app.harness';
import { deviceLinks, pageOf, isPyroMaster, linkSaid } from './app/deviceLinks';

afterEach(() => vi.unstubAllGlobals());
const box = (host: string, name = 'dmx-gateway', state = 'ready') => ({ host, name, state });
const link = (nodes: { ip: string; short: string; long: string }[], state = 'ready') => ({ host: 'link', name: 'LuxDMX Link', state, nodes });

describe('a device\'s page address', () => {
  it('http://host/ with the port, never a user or password, a path or a query', () => {
    expect(pageOf('192.168.1.50')).toBe('http://192.168.1.50/');
    expect(pageOf('dmx-gateway.local')).toBe('http://dmx-gateway.local/');
    expect(pageOf('localhost:8300')).toBe('http://localhost:8300/');
    expect(pageOf('[fe80::1]:8080')).toBe('http://[fe80::1]:8080/');
    expect(pageOf('admin:secret@192.168.1.50')).toBe('http://192.168.1.50/');
    expect(pageOf('192.168.1.50/config?pw=1')).toBe('http://192.168.1.50/');   // (only the origin)
  });
  it('an address that would open another one (leading zeros) gets no link', () => {
    expect(pageOf('192.168.010.020')).toBe('');
  });
});

describe('which devices', () => {
  it('the boxes, then the nodes Link found; the fleet master by its name; a box Link also found only once', () => {
    const ds = deviceLinks([box('192.168.1.50', 'Stage A'), box('192.168.1.51', '', 'closed'), link([
      { ip: '192.168.1.50', short: 'Stage A', long: 'LuxDMX' },
      { ip: '192.168.1.60', short: 'Enttec ODE', long: '' },
      { ip: '192.168.1.70', short: 'OpenFireworks', long: 'OpenFireworks fleet master #1 (2 nodes)' },
      { ip: '', short: 'nothing', long: '' },
    ])], 'link');
    expect(ds.map((d) => [d.kind, d.name, d.url, d.state])).toEqual([
      ['box', 'Stage A', 'http://192.168.1.50/', 'connected'],
      ['box', 'LuxDMX', 'http://192.168.1.51/', 'not connected'],
      ['node', 'Enttec ODE', 'http://192.168.1.60/', 'found by LuxDMX Link'],
      ['pyro', 'OpenFireworks fleet master', 'http://192.168.1.70/', 'arm the pyro nodes there'],
    ]);
    expect(linkSaid(ds[0])).toBe('192.168.1.50 · connected');
    expect(isPyroMaster({ short: 'node', long: 'openfireworks master' })).toBe(true);
  });
  it('Link not running: its old node list gives nothing; Link itself is no page', () => {
    expect(deviceLinks([link([{ ip: '10.0.0.9', short: 'ODE', long: '' }], 'silent')], 'link')).toEqual([]);
  });
});

describe('in the app', () => {
  it('app.devicePages follows the boxes; hidden when locked, in play only, for a guest without the boxes', async () => {
    const { app } = await freshApp();
    vi.stubGlobal('open', () => ({ closed: false, postMessage() {}, close() {} }));
    app.bridges = [];
    expect(app.devicePages).toEqual([]);
    app.addDevice('192.168.1.50');
    expect(app.devicePages.map((d: any) => d.url)).toEqual(['http://192.168.1.50/']);
    app.addDevice('192.168.1.51');
    expect(app.devicePages.map((d: any) => d.address)).toEqual(['192.168.1.50', '192.168.1.51']);
    // a page locked for the show
    Object.defineProperty(app, 'locked', { configurable: true, get: () => true });
    expect(app.devicePages).toEqual([]);
    delete (app as any).locked;
    expect(app.devicePages).toHaveLength(2);
    // a guest who may not touch the boxes
    expect(await app.guest.start({ record: true, patch: false, boxes: false, lists: true, safety: false }, 'House', '')).toBe(true);
    expect(app.devicePages).toEqual([]);
    await app.guest.end();
  });
  it('the Sunday volunteer (play only) gets none', async () => {
    const { app } = await freshApp();
    vi.stubGlobal('open', () => ({ closed: false, postMessage() {}, close() {} }));
    app.bridges = [];
    app.addDevice('192.168.1.50');
    expect(app.devicePages).toHaveLength(1);
    expect(app.guest.startVolunteer('', '')).toBe(true);
    expect(app.devicePages).toEqual([]);
  });
});
