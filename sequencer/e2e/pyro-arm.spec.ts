// R47-1: a show with nothing but a pyro node has the Arm button (the safety only goes up while armed;
// before, the button only came for flames, confetti, CO2 and winches, so no jack could ever fire)
import { openConnected, test, expect } from './helpers';

test('only a pyro node in the show: Arm is in the top bar and says what it does for the node', async ({ page }) => {
  await openConnected(page);
  await expect(page.locator('.top button.arm')).toHaveCount(0);
  await page.evaluate(() => {
    const a = (window as any).__luxdmx;
    a.show.fixtures.push({ id: 'N1', name: 'Node', typeId: 'ofw-node24', mode: '26 ch', universe: 100, address: 1, x: 0.5, y: 0.2 });
    a.markDirty(0); a.checkpoint();
  });
  const arm = page.locator('.top button.arm');
  await expect(arm).toBeVisible();
  await expect(arm).toHaveText(/Safe/);
  await expect(arm).toHaveAttribute('title', /Pyro nodes: their jacks fire only from a GO/);
  expect(await page.evaluate(() => (window as any).__luxdmx.gatedMachines.map((f: any) => f.id))).toEqual(['N1']);
});
