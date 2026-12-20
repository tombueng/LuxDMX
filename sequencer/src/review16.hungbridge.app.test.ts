// @vitest-environment happy-dom
// Review 16: the box's bridge popup stops answering without closing (its renderer hung or crashed,
// F5 pressed in it while the box was rebooting so it shows an error page, a socket half-dead after
// the laptop's Wi-Fi came back with a new address).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Bridge } from './output/bridge';

afterEach(() => vi.useRealTimers());

describe('a bridge popup that hangs', () => {
  it('ends in a state the banner offers a fix for (or recovers by itself)', async () => {
    vi.useFakeTimers();
    const posted: unknown[] = [];
    const win = { closed: false, postMessage: (m: unknown) => posted.push(m), close() { (this as { closed: boolean }).closed = true; } } as unknown as Window;
    const b = new Bridge('box.test', () => {});
    b.adopt(win);
    b.handle({ type: 'status', ws: 'open' });
    expect(b.state).toBe('ready');
    const t0 = b.heardAt;
    // nothing more from it: two unanswered hellos and it's "reconnecting"
    for (let t = t0; t < t0 + 10_000; t += 25) b.watch(t);
    expect(b.state).toBe('reconnecting');
    // ten minutes later, still nothing from the popup
    vi.advanceTimersByTime(10 * 60_000);
    for (let t = t0 + 10_000; t < t0 + 12_000; t += 25) b.watch(t);
    const hellos = posted.filter((m: any) => m.type === 'hello').length;
    // the banner offers Reconnect once it has been trying by itself for 10 s (ConnectionBanner: stuck)
    expect(b.state).toBe('reconnecting');
    expect(Date.now() - b.reconnAt).toBeGreaterThanOrEqual(10_000);
    expect(hellos).toBeGreaterThan(500);
  });
});
