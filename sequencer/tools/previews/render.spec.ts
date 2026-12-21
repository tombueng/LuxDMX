// One picture per demo and template for the start dialog: the show playing on the 3D stage, a few
// seconds in (the first hit), the stage's own camera. Saved as PNG next to this, made small with
// magick afterwards (tools/previews/make.sh).
import { test, expect, fresh, welcome } from '../../e2e/helpers';

const SHOWS = ['Festival stage', 'Band on a small rig', 'DJ in a club', 'House party', 'Test truss',
  'Band', 'DJ / Party', 'Theatre', 'Church', 'Cinema', 'Bar', 'Wedding', 'Ring and matrix'];
// (a show that opens dim, house lights or a slow fade up: pictured further into its song)
const SEEK: Record<string, number> = { Band: 0.35, 'DJ / Party': 0.4, Church: 0.5, Cinema: 0.6, 'Ring and matrix': 0.5, 'Test truss': 0.3 };
const fileOf = (n: string) => n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

for (const name of SHOWS) {
  test(name, async ({ page }) => {
    await fresh(page);
    const w = await welcome(page);
    const tile = w.getByRole('group', { name, exact: true });
    await expect(tile).toBeVisible();
    const music = tile.getByLabel(`Music for ${name}`);
    if (await music.count()) await music.selectOption('beat');
    const play = tile.getByRole('button', { name: /^Play the show/ });
    if (await play.count()) await play.click();
    else await tile.getByRole('button', { name: /^Start / }).click();
    await page.evaluate(() => { (window as any).__ui.stage3d = true; (window as any).__ui.modal = null; });
    if (SEEK[name]) await page.evaluate((f) => { const tl = (window as any).__luxdmx.timeline; if (tl.duration) tl.seek(tl.duration * f); }, SEEK[name]);
    const cv = page.locator('canvas').first();
    await expect(cv).toBeVisible({ timeout: 30_000 });
    // the 3D stage alone, the whole window, none of its buttons over it
    await page.evaluate(() => {
      const c = document.querySelector('canvas')!, host = c.closest<HTMLElement>('.s3')!;
      host.style.cssText += ';position:fixed;inset:0;z-index:99999;width:100vw;height:100vh';
      for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) if (!el.contains(c) && el !== c) el.style.visibility = 'hidden';
      for (const t of Array.from(document.querySelectorAll<HTMLElement>('.toast, [role="status"], .toasts'))) t.style.display = 'none';
      window.dispatchEvent(new Event('resize'));
    });
    await page.waitForTimeout(Number(process.env.WAIT ?? 9000));
    await cv.screenshot({ path: `tools/previews/out/${fileOf(name)}.png` });
  });
}
