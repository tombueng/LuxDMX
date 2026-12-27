// @vitest-environment happy-dom
// R42-1 (safety): on a tablet the box page is a tab, and a tab that isn't on screen is stopped. The
// app told "trying again by itself" while the lights got nothing. Its page silent (no answer to the
// hellos) is "asleep" now, not "its socket dropped"; a page in the background (it says so, or its
// once-a-second stats come over 2.5 s apart) is said before it stops. And R42-2: the Home Screen
// app's first start, with none of the person's shows, offers Open a backup.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Bridge, PROBE_MS, QUIET_MS } from './output/bridge';
import { noOwnShows, offerBackupHere } from './ui/homeScreen';

describe('the box page asleep (R42-1)', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  let clock = 1000;
  const connected = () => {
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
    const win = { closed: false, postMessage: vi.fn(), close() { this.closed = true; } };
    vi.stubGlobal('open', () => win);
    const b = new Bridge('h', () => {});
    b.open();
    b.handle({ type: 'ready', name: 'Bar box' });
    return { b, win, at: (ms: number) => { clock += ms; b.watch(); } };
  };

  it('its page stops answering (the tab put to sleep): reconnecting, and asleep', () => {
    const { b, at } = connected();
    at(QUIET_MS); at(PROBE_MS); at(PROBE_MS);
    expect(b.state).toBe('reconnecting');
    expect(b.asleep).toBe(true);
    b.close();
  });
  it('its page says its socket dropped (the box off the Wi-Fi): reconnecting, not asleep', () => {
    const { b } = connected();
    b.handle({ type: 'status', ws: 'closed' });
    expect(b.state).toBe('reconnecting');
    expect(b.asleep).toBe(false);
    b.close();
  });
  it('asleep, then back on screen: the queued hello is answered, it is ready and awake', () => {
    const { b, at } = connected();
    at(QUIET_MS); at(PROBE_MS); at(PROBE_MS);
    expect(b.asleep).toBe(true);
    b.handle({ type: 'status', ws: 'open' });
    expect(b.state).toBe('ready');
    expect(b.asleep).toBe(false);
    b.close();
  });
  it('asleep, woken with its socket gone meanwhile: reconnecting by itself, not asleep any more', () => {
    const { b, at } = connected();
    at(QUIET_MS); at(PROBE_MS); at(PROBE_MS);
    b.handle({ type: 'status', ws: 'closed' });
    expect(b.state).toBe('reconnecting');
    expect(b.asleep).toBe(false);
    b.close();
  });
  it('its stats over 2.5 s apart twice running: in the background (slowed), still connected', () => {
    const { b } = connected();
    const stats = (gap: number) => { clock += gap; b.handle({ type: 'stats', fps: 4, drops: 0 }); };
    stats(1000); stats(1000); stats(1000);
    expect(b.backgrounded).toBe(false);
    stats(4000);
    expect(b.backgrounded).toBe(false);              // (one slow one: a busy moment)
    stats(6000);
    expect(b.backgrounded).toBe(true);
    stats(1000);
    expect(b.backgrounded).toBe(false);              // (on screen again)
    expect(b.state).toBe('ready');
    b.close();
  });
  it('a page that says whether it is hidden (newer firmware): that, not the guess from the gaps', () => {
    const { b } = connected();
    b.handle({ type: 'stats', fps: 30, drops: 0, hidden: true });
    expect(b.backgrounded).toBe(true);
    b.handle({ type: 'visibility', hidden: false });
    expect(b.backgrounded).toBe(false);
    b.close();
  });
});

describe('the Home Screen app starts empty (R42-2)', () => {
  const demo = { id: 'demo', fixtures: 60, cues: 40 };
  it('only the demo here, on an iPad opened from the Home Screen, not said before: offered', () => {
    expect(offerBackupHere({ apple: true, standalone: true, said: false, shows: [demo], demoId: 'demo' })).toBe(true);
    expect(offerBackupHere({ apple: true, standalone: true, said: false, shows: [], demoId: '' })).toBe(true);
  });
  it('not in Safari itself, not on a computer, not twice, not with a show of their own', () => {
    expect(offerBackupHere({ apple: true, standalone: false, said: false, shows: [demo], demoId: 'demo' })).toBe(false);
    expect(offerBackupHere({ apple: false, standalone: true, said: false, shows: [demo], demoId: 'demo' })).toBe(false);
    expect(offerBackupHere({ apple: true, standalone: true, said: true, shows: [demo], demoId: 'demo' })).toBe(false);
    expect(noOwnShows([demo, { id: 'mine', fixtures: 4, cues: 0 }], 'demo')).toBe(false);
    expect(noOwnShows([demo, { id: 'blank', fixtures: 0, cues: 0 }], 'demo')).toBe(true);
  });
});
