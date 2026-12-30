// @vitest-environment happy-dom
// R52-7: the cards' pictures as blob: URLs, kept most recently used last, and a URL an image on the
// page still shows is never revoked (it was the oldest made, held or not: a card drawn again showed a
// broken picture after 600 newer ones).
import { afterEach, describe, expect, it, vi } from 'vitest';

let made = 0;
const revoked = new Set<string>();
async function fresh() {
  vi.resetModules();
  made = 0; revoked.clear();
  vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:t/${++made}`);
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation((u: string) => { revoked.add(u); });
  return import('./thumb');
}
afterEach(() => { vi.restoreAllMocks(); });
const svg = (n: number) => `<svg data-n="${n}"></svg>`;

describe('the pictures\' cache (R52-7)', () => {
  it('a picture used again moves to the back: the least recently used goes first, not the oldest made', async () => {
    const t = await fresh();
    const first = t.svgImage(svg(0));
    for (let n = 1; n < 600; n++) t.svgImage(svg(n));
    expect(t.svgImage(svg(0))).toBe(first);                  // (a hit: the same URL, now the newest)
    for (let n = 600; n < 700; n++) t.svgImage(svg(n));
    t.trimUrls();
    expect(revoked.has(first)).toBe(false);
    expect(revoked.has('blob:t/2')).toBe(true);              // (svg 1: the least recently used)
    expect(t.thumbCache().size).toBe(600);
  });
  it('a URL an image still shows is never revoked; once the image is gone it can go', async () => {
    const t = await fresh();
    const img = document.createElement('img');
    const u = t.svgImage(svg(0));
    const h = t.held(img, u);
    for (let n = 1; n < 1300; n++) t.svgImage(svg(n));
    t.trimUrls();
    expect(revoked.has(u)).toBe(false);
    expect(t.svgImage(svg(0))).toBe(u);                      // (still the same, still good)
    h.destroy();
    for (let n = 1300; n < 2000; n++) t.svgImage(svg(n));
    t.trimUrls();
    expect(revoked.has(u)).toBe(true);
  });
  it('an image whose picture changes holds the new URL and lets go of the old', async () => {
    const t = await fresh();
    const img = document.createElement('img');
    const a = t.svgImage(svg(0)), b = t.svgImage(svg(1));
    const h = t.held(img, a);
    h.update(b);
    for (let n = 2; n < 1000; n++) t.svgImage(svg(n));
    t.trimUrls();
    expect(revoked.has(a)).toBe(true);
    expect(revoked.has(b)).toBe(false);
  });
  it('the trimming waits for the next task: images made in this one hold their URL first', async () => {
    vi.useFakeTimers();
    try {
      const t = await fresh();
      const urls = Array.from({ length: 700 }, (_, n) => t.svgImage(svg(n)));
      // (a deck of 700 cards rendered at once: each image holds its URL as it's mounted, after all were made)
      const imgs = urls.map((u) => t.held(document.createElement('img'), u));
      vi.runAllTimers();
      expect(revoked.size).toBe(0);
      expect(t.thumbCache().size).toBe(700);
      imgs.forEach((h) => h.destroy());
    } finally { vi.useRealTimers(); }
  });
});
