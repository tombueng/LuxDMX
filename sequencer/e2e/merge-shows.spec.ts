// Bring in from another show (R43-10): the band's lists, effects and Live pages into the festival's
// house show, with the presets and groups they need; their lights found here by address and type
// (two lights both called "Wash" stay two); what comes and what clashes listed before anything
// changes; one Undo. And cues pasted from the band's show bring their preset along (R43-5).
import type { Page } from '@playwright/test';
import { test, expect, fresh, newBlankShow, stored, dialogsLoaded } from './helpers';

const rgb = { id: 'user:rgb', manufacturer: 'M', model: 'RGB', source: 'user', modes: [{ name: '4', channels: [{ name: 'D', attr: 'intensity' }, { name: 'R', attr: 'red' }, { name: 'G', attr: 'green' }, { name: 'B', attr: 'blue' }] }] };
// two washes of one name at 1 and 5 (and, in the band's show, a floor can the house hasn't got)
async function fill(page: Page, name: string, band: boolean) {
  await page.evaluate(([n, b, t]) => {
    const a = (window as any).__luxdmx, s = a.show, p = b ? 'b' : 'h';
    s.meta.name = n;
    s.fixtureTypes.push(t);
    s.fixtures.push({ id: p + '1', name: 'Wash', typeId: 'user:rgb', mode: '4', universe: 0, address: 1, x: 0.2, y: 0.5 },
      { id: p + '2', name: 'Wash', typeId: 'user:rgb', mode: '4', universe: 0, address: 5, x: 0.4, y: 0.5 });
    if (b) {
      s.fixtures.push({ id: 'b3', name: 'Floor can', typeId: 'user:rgb', mode: '4', universe: 3, address: 1, x: 0.6, y: 0.5 });
      s.presets.push({ id: 'pr', name: 'Band red', kind: 'color', values: { color: { r: 1, g: 0, b: 0 } } });
      s.cueLists.push({ id: 'Lb', name: 'Band set', end: 'stop', cues: [
        { id: 'c1', name: 'Intro', values: { b1: { intensity: 1, color: { preset: 'pr' } }, b2: { intensity: 0.4 }, b3: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } },
        { id: 'c2', name: 'Verse', values: { b1: { intensity: 0.5 } }, fade: 0, advance: { mode: 'manual' } }] });
    } else s.cueLists.push({ id: 'Lh', name: 'House', end: 'stop', cues: [{ id: 'h0', name: 'Walk-in', values: { h1: { intensity: 0.3 } }, fade: 0, advance: { mode: 'manual' } }] });
    a.checkpoint();
  }, [name, band, rgb] as const);
  await stored(page);
}

test('R43-10 the band\'s set into the house show: preview says what comes and what clashes; brought in matched by address; one Undo', async ({ page }) => {
  await fresh(page);
  await fill(page, 'Band', true);
  await newBlankShow(page);
  await fill(page, 'House', false);
  await page.locator('.top .show').click();
  const shows = page.getByRole('dialog', { name: 'Shows' });
  await shows.getByRole('button', { name: 'Bring in from another show…' }).click();
  await dialogsLoaded(page);
  const d = page.getByRole('dialog', { name: 'Bring in from another show' });
  await d.getByLabel('Bring in from').selectOption({ label: 'Band' });
  await expect(d.getByRole('button', { name: 'Bring them in' })).toBeDisabled();
  await d.getByRole('checkbox', { name: /Band set/ }).check();
  const comes = d.getByRole('region', { name: 'What comes' }), clash = d.getByRole('region', { name: 'What clashes' });
  await expect(comes).toContainText('1 list ("Band set"), 2 cues');
  await expect(comes).toContainText('Band red');
  await expect(clash).toContainText(`1 light of theirs isn't here ("Floor can")`);
  // nothing changed yet
  expect(await page.evaluate(() => (window as any).__luxdmx.show.cueLists.map((l: any) => l.name))).toEqual(['House']);
  await d.getByRole('button', { name: 'Bring them in' }).click();
  await expect(d).toBeHidden();
  const got = await page.evaluate(() => { const s = (window as any).__luxdmx.show; return { lists: s.cueLists.map((l: any) => l.name), intro: s.cueLists[1]?.cues[0].values, presets: s.presets.map((p: any) => p.name) }; });
  expect(got.lists).toEqual(['House', 'Band set']);
  expect(Object.keys(got.intro).sort()).toEqual(['h1', 'h2']);
  expect(got.intro.h2).toEqual({ intensity: 0.4 });
  expect(got.presets).toContain('Band red');
  const toast = page.locator('.toast').filter({ hasText: 'From "Band": 1 list brought in' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__luxdmx.show.cueLists.map((l: any) => l.name))).toEqual(['House']);
  expect(await page.evaluate(() => (window as any).__luxdmx.show.presets.map((p: any) => p.name))).not.toContain('Band red');
});

test('R43-5 cues copied in the band\'s show, pasted in the house show: two washes stay two, the band\'s red comes along, said', async ({ page }) => {
  await fresh(page);
  await fill(page, 'Band', true);
  await page.evaluate(async () => { const a = (window as any).__luxdmx; a.currentList = 'Lb'; await a.copyCues(['c1']); });
  await newBlankShow(page);
  await fill(page, 'House', false);
  await page.evaluate(async () => { const a = (window as any).__luxdmx; a.currentList = 'Lh'; a.cueSel = []; await a.pasteCues(); });
  const r = await page.evaluate(() => { const a = (window as any).__luxdmx, s = a.show; return { v: s.cueLists[0].cues.at(-1).values, presets: s.presets.map((p: any) => [p.id, p.name]), note: a.cuePasteNote }; });
  expect(Object.keys(r.v).sort()).toEqual(['h1', 'h2']);
  const red = r.presets.find(([, n]: string[]) => n === 'Band red');
  expect(red).toBeTruthy();
  expect(r.v.h1).toEqual({ intensity: 1, color: { preset: red[0] } });
  expect(r.note).toContain('its preset came along ("Band red")');
});
