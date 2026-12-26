// A light that does the wrong thing (R37-6): "my moving head spins when I touch colour" had no way in
// from the symptom. Ctrl+K finds it by the words people use, First steps has a page for it, Check the
// patch walks a head's pan and tilt too, and "that's not what it did" opens that very channel in the
// channel list, already editing; saved, the lights get a copy of the type.
import { expect } from '@playwright/test';
import { channels, openConnected, patch, test } from './helpers';

test('moving head spins: Ctrl+K, First steps, Check the patch walks pan and tilt, the wrong one fixed in its channel list', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover8', 1, 0, 'Head');
  // from the symptom
  await page.locator('body').press('Control+k');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('combobox').fill('moving head spins');
  await page.keyboard.press('Enter');
  const steps = page.getByRole('dialog', { name: 'First steps' });
  await expect(steps.getByRole('tab', { name: 'Does the wrong thing' })).toHaveAttribute('aria-selected', 'true');
  await expect(steps.getByRole('region', { name: 'A light does the wrong thing' })).toContainText('one channel early or late');
  await steps.getByRole('button', { name: 'Check the patch, part by part' }).click();
  const dlg = page.getByRole('dialog', { name: 'Check the patch' });
  await expect(dlg.locator('h3')).toHaveText(/^Head/);
  await dlg.getByRole('button', { name: 'This one' }).click();
  // the colours first (red, green, blue, the dimmer), as for a PAR
  await expect(dlg.getByRole('group', { name: 'Colours' })).toContainText('Colour 1 of 6: does it look like this?');
  for (let k = 0; k < 4; k++) await dlg.getByRole('button', { name: 'Yes', exact: true }).click();
  // then pan on its own, on the wire: pan a quarter off the middle, tilt in the middle
  const what = dlg.getByRole('group', { name: 'What it does' });
  await expect(what).toContainText('Step 5 of 6: does it do this?');
  await expect(what).toContainText('It turns to one side (pan)');
  await expect.poll(() => channels(0, 3)).toEqual([191, 128, 255]);
  // it tipped instead: the channel list is off, fix channel 1 (Pan) right there
  await dlg.getByRole('button', { name: "No, that's not what it did" }).click();
  await expect(dlg.getByTestId('wrong-mode')).toContainText('Channel 1 (Pan) should be pan');
  await dlg.getByRole('button', { name: 'Fix channel 1 in the channel list…' }).click();
  await expect(dlg).toBeHidden();
  const setup = page.getByRole('dialog', { name: /^Patch: Head/ });
  await expect(setup.getByRole('tab', { name: 'Channels' })).toHaveAttribute('aria-selected', 'true');
  await expect(setup.getByRole('note')).toContainText('Channel 1 should be pan, and the light did something else');
  await expect(setup.getByRole('note')).toContainText("the library's own stays as it was");
  await expect(setup.locator('tr.fix')).toHaveAttribute('data-ch', '1');
  await expect(setup.getByLabel('Channel 1 does')).toBeFocused();
  await setup.getByLabel('Channel 1 does').selectOption('tilt');
  await setup.getByLabel('Channel 2 does').selectOption('pan');
  await setup.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(setup.getByRole('note')).toHaveCount(0);
  const t = await page.evaluate(() => { const a = (window as any).__luxdmx, f = a.show.fixtures[0]; return JSON.parse(JSON.stringify(a.show.fixtureTypes.find((x: any) => x.id === f.typeId))); });
  expect(t.source).toBe('user');
  expect(t.modes[0].channels.slice(0, 2).map((c: any) => c.attr)).toEqual(['tilt', 'pan']);
});

test('First steps: Nothing lights up leads to Does the wrong thing; with a light picked, Ctrl+K opens its channels', async ({ page }) => {
  await openConnected(page);
  await patch(page, 'gen-mover8', 1, 0, 'Head');
  await page.locator('body').press('Control+k');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('combobox').fill('glossary');
  await page.keyboard.press('Enter');
  const steps = page.getByRole('dialog', { name: 'First steps' });
  await steps.getByRole('tab', { name: 'Nothing lights up' }).click();
  await steps.getByRole('button', { name: 'It lights, but does the wrong thing' }).click();
  await expect(steps.getByRole('tab', { name: 'Does the wrong thing' })).toHaveAttribute('aria-selected', 'true');
  // the only light in the show: its channels from here
  await steps.getByRole('button', { name: /^The channels of Head/ }).click();
  const setup = page.getByRole('dialog', { name: /^Patch: Head/ });
  await expect(setup.getByRole('tab', { name: 'Channels' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');
  await expect(setup).toBeHidden();
  // other words for it
  for (const words of ['wrong channels', 'manual is wrong', 'light does the wrong thing']) {
    await page.locator('body').press('Control+k');
    const pal = page.getByRole('dialog', { name: 'Find anything' });
    await pal.getByRole('combobox').fill(words);
    await expect(pal.getByRole('option').first()).toContainText('A light does the wrong thing');
    await page.keyboard.press('Escape');
  }
  // a light picked: Find out its channels
  await page.locator('.fl li[data-fixture^="Head"]').click();
  await page.locator('body').press('Control+k');
  await page.getByRole('dialog', { name: 'Find anything' }).getByRole('combobox').fill('find out the channels');
  await expect(page.getByRole('dialog', { name: 'Find anything' }).getByRole('option').first()).toContainText(/Find out the channels of Head/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: /^Patch: Head/ }).getByRole('tab', { name: 'Channels' })).toHaveAttribute('aria-selected', 'true');
});
