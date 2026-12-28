// The fixture list's swatches follow the stage at 8 a second, a row only when its own colour or
// level changed (R46-11): with a chase on every light, the rows were all drawn again every frame
// (173 rows at 40 to 60 Hz on review 46's rig, Program at 39 frames a second, 20 long tasks in 5 s).
import { test, expect, openConnected, patch, tab } from './helpers';

test('the list swatches: at most 8 a second a row, and a still row not at all', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-drgb', 12, 0, 'PAR');
  await patch(page, 'gen-dimmer', 2, 0, 'D');
  await tab(page, 'Fixtures');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    const pars = a.show.fixtures.filter((f: any) => f.name.startsWith('PAR')).map((f: any) => f.id);
    a.selected = pars; a.set({ intensity: 1 });
    a.addEffect('rainbow', { fixtures: pars });
  });
  await expect(page.locator('.fl li.oitem[data-fixture="PAR 1"] .ico')).toHaveAttribute('style', /color: ?rgb/);
  const counts = await page.evaluate(() => new Promise<Record<string, number>>((done) => {
    const n: Record<string, number> = {};
    const o = new MutationObserver((ms) => { for (const m of ms) { const li = (m.target as Element).closest('li.oitem') as HTMLElement | null; const k = li?.dataset.fixture; if (k) n[k] = (n[k] ?? 0) + 1; } });
    o.observe(document.querySelector('.fl .olist')!, { subtree: true, attributes: true, attributeFilter: ['style'] });
    setTimeout(() => { o.disconnect(); done(n); }, 2000);
  }));
  // (each row has two styles: the icon's colour, the level bar; 8 a second for 2 s is 16 at most each)
  const par = Object.entries(counts).filter(([k]) => k.startsWith('PAR')).map(([, v]) => v);
  expect(par.length).toBeGreaterThan(6);                           // (the rainbow moves them)
  expect(Math.max(...par)).toBeLessThanOrEqual(2 * 18);
  expect(counts['D 1'] ?? 0).toBe(0);                              // a light nothing changes: not drawn again
  // a change shows within a fraction of a second
  await page.evaluate(() => { const a = (window as any).__luxdmx; a.programmer = { [a.show.fixtures.find((f: any) => f.name === 'D 1').id]: { intensity: 1 } }; });
  await expect(page.locator('.fl li.oitem[data-fixture="D 1"] .lvl span')).toHaveAttribute('style', /height: ?100%/, { timeout: 1000 });
});
