// @vitest-environment happy-dom
// Review 16: the output thread's frame starts throwing (while the page's own engine still works).
import { describe, expect, it } from 'vitest';
import { OutputThread } from './output/host.svelte';

describe('output thread says broken', () => {
  it('the page takes the sending back (its own engine still runs), instead of the wire staying frozen', () => {
    const t = new OutputThread() as any;
    t.w = { postMessage() {}, terminate() {} };
    const b: any = { host: 'box', state: 'ready', page: 1, outputs: [], pixels: [], portTaken: false, offerPort: () => true };
    t.boxesNow([b], performance.now());
    b.portTaken = true;
    t.boxesNow([b], performance.now());
    t.heard({ t: 'stats', rate: 40, worst: 25, late: 0, quiet: false, link: false });
    expect(t.serves(b)).toBe(true);
    let said = '';
    t.onBroken = (why: string) => { said = why; };
    t.heard({ t: 'broken', why: 'x is undefined' });
    t.heard({ t: 'stats', rate: 40, worst: 25, late: 0, quiet: false, link: false });   // it keeps ticking (the frozen look)
    expect({ said, servesAfter: t.serves(b) }, 'after "broken" the thread keeps the box: the wire holds the last look until a reload').toEqual({ said: 'x is undefined', servesAfter: false });
  });
});
