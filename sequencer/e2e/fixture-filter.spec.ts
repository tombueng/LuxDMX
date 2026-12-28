// The fixture list's filter finds a light by its place, written the ways people write it, and by its
// number (R46-6): "2.17", "2/17", "u2 17" and the list's own "U2 · 17" are universe 2 from channel 17,
// "u2" all of universe 2, "#17" light number 17, a bare "17" channel 17 on any universe.
import { test, expect, fresh, tab } from './helpers';

test('the filter: a place on a universe, a whole universe, a light number', async ({ page }) => {
  await fresh(page);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    // 3 PARs (4 ch) on each of universes 0, 1, 2: 1-4, 5-8, 9-12 on each
    for (const u of [0, 1, 2]) a.addFixtures('gen-drgb', '', 3, u, `U${u} PAR`);
    a.addFixtures('gen-dimmer', '', 4, 3, 'Dim');
    a.checkpoint();
  });
  await tab(page, 'Fixtures');
  const filter = page.getByLabel('Filter fixtures');
  const names = page.locator('.fl li.oitem .nm');
  await expect(filter).toHaveAttribute('placeholder', 'Filter: name, type, 2.17 or #5');
  for (const q of ['2.6', '2/6', 'u2 6', 'U2 · 6', '2:5']) {
    await filter.fill(q);
    await expect(names, q).toHaveText(['U2 PAR 2']);
  }
  await filter.fill('6');                                                // (channel 6 on any universe)
  await expect(names).toHaveText(['U0 PAR 2', 'U1 PAR 2', 'U2 PAR 2']);
  await filter.fill('u1');
  await expect(names).toHaveText(['U1 PAR 1', 'U1 PAR 2', 'U1 PAR 3']);
  // the light's number, as on its row
  const num = await page.evaluate(() => (window as any).__luxdmx.show.fixtures.find((f: any) => f.name === 'Dim 2').num as number);
  await filter.fill(`#${num}`);
  await expect(names).toHaveText(['Dim 2']);
  await expect(page.locator('.fl li.oitem .num')).toHaveText(String(num));
  await filter.fill('par 3');                                            // (text as ever)
  await expect(names).toHaveText(['U0 PAR 3', 'U1 PAR 3', 'U2 PAR 3']);
  await filter.fill('2.40');                                             // nothing there
  await expect(names).toHaveCount(0);
});
