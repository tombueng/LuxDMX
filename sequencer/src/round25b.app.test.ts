// @vitest-environment happy-dom
// Round 25, batch B (review 25): a cheap PAR whose manual starts "CH1 Red" (R25-7), the radio
// groups that answer the arrow keys (R25-10), and the help in a finger's words (R25-11).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshApp } from './app.harness';
import { fromManual, keyOf, orderChannels, twice } from './model/manualOrder';
import { GENERIC, modeOf } from './model/library';
import { STARTS } from './model/typeCheck';
import { radios } from './ui/radios';
import { touchWords } from './ui/pointer.svelte';

afterEach(() => { vi.restoreAllMocks(); document.body.innerHTML = ''; });

describe('R25-7 the channel list from the manual', () => {
  it('the colour-first cheap layouts are built in, and offered to start from', () => {
    const attrs = (id: string) => modeOf(GENERIC.find((t) => t.id === id), '')!.channels.map((c) => c.attr);
    expect(attrs('gen-rgbd')).toEqual(['red', 'green', 'blue', 'intensity']);
    expect(attrs('gen-rgbwd')).toEqual(['red', 'green', 'blue', 'white', 'intensity']);
    expect(attrs('gen-rgbwds')).toEqual(['red', 'green', 'blue', 'white', 'intensity', 'strobe']);
    expect(attrs('gen-rgbdsms')).toEqual(['red', 'green', 'blue', 'intensity', 'strobe', 'control', 'raw']);
    expect(attrs('gen-rgbwdsm')).toEqual(['red', 'green', 'blue', 'white', 'intensity', 'strobe', 'control']);
    expect(attrs('gen-rgbwauv')).toEqual(['red', 'green', 'blue', 'white', 'amber', 'uv']);
    const pars = STARTS.find((g) => g.label === 'PARs and washes')!.ids;
    for (const id of ['gen-rgbd', 'gen-rgbwd', 'gen-rgbwds', 'gen-rgbdsms', 'gen-rgbwdsm', 'gen-rgbwauv']) expect(pars).toContain(id);
  });
  it('a list that is a built-in one gives that one; another one a type of its own, named after the row', () => {
    const t1 = fromManual(['red', 'green', 'blue', 'intensity'], 'PAR', () => 'user:x');
    expect(typeof t1 !== 'string' && t1.id).toBe('gen-rgbd');
    const t2 = fromManual(['red', 'green', 'blue', 'intensity', 'strobe', 'mode', 'speed'], 'PAR', () => 'user:x');
    expect(typeof t2 !== 'string' && t2.id).toBe('gen-rgbdsms');
    const t3 = fromManual(['red', 'green', 'blue', 'uv', 'intensity', 'strobe', 'mode'], 'PAR', () => 'user:x');
    if (typeof t3 === 'string') throw new Error(t3);
    expect([t3.id, t3.model, t3.source, t3.modes[0].name]).toEqual(['user:x', 'PAR from my manual (7 ch)', 'user', '7 ch']);
    expect(t3.modes[0].channels.map((c) => c.name)).toEqual(['Red', 'Green', 'Blue', 'UV', 'Dimmer', 'Strobe', 'Mode']);
    expect(t3.modes[0].channels[6].default).toBe(0);                     // (the mode channel rests at 0: DMX control)
  });
  it('nothing that makes light: said; two the same: said, allowed; a layout reads back as picks', () => {
    expect(fromManual(['strobe', 'mode'], 'PAR', () => 'u')).toMatch(/brightness or a colour/);
    expect(twice(['red', 'red', 'blue', 'other', 'other'])).toEqual(['Red']);
    const drgbsms = modeOf(GENERIC.find((t) => t.id === 'gen-drgbsms'), '')!.channels;
    expect(drgbsms.map(keyOf)).toEqual(['intensity', 'red', 'green', 'blue', 'strobe', 'mode', 'speed']);
    expect(orderChannels(['other', 'red'])[0].name).toBe('Channel 1');
  });
  it('These are my lights with a manual list starting CH1 Red: red goes out on channel 1, not the dimmer', async () => {
    const { app, tick } = await freshApp();
    const { startMyRig } = await import('./ui/myRigStart');
    const t = fromManual(['red', 'green', 'blue', 'uv', 'intensity', 'strobe', 'mode'], 'PAR', () => 'user:par7');
    if (typeof t === 'string') throw new Error(t);
    await startMyRig([{ type: t, mode: '7 ch', count: 2, name: 'PAR', spot: 'front' }], {}, 'Club');
    expect(app.show.fixtureTypes.map((x: any) => x.id)).toContain('user:par7');
    const f = app.show.fixtures.find((x: any) => x.typeId === 'user:par7');
    expect([f.address, app.show.fixtures.filter((x: any) => x.typeId === 'user:par7').length]).toEqual([1, 2]);
    app.programmer = { [f.id]: { intensity: 1, color: { r: 1, g: 0, b: 0 } } };
    tick(3);
    const d = app.frames.get(0)!;                                          // (what goes out on universe 0)
    expect([d[0], d[1], d[2], d[4]]).toEqual([255, 0, 0, 255]);         // red on CH1, the dimmer on CH5
  });
});

describe('R25-10 radio groups: one Tab stop, the arrows move and pick', () => {
  function group(disabled = -1) {
    const g = document.createElement('div');
    g.setAttribute('role', 'radiogroup');
    let picked = 1;
    const bs = ['Small', 'Medium', 'Large', 'Huge'].map((n, i) => {
      const b = document.createElement('button');
      b.textContent = n; b.setAttribute('role', 'radio'); b.disabled = i === disabled;
      b.addEventListener('click', () => { picked = i; bs.forEach((x, k) => x.setAttribute('aria-checked', String(k === picked))); });
      g.append(b); return b;
    });
    bs.forEach((x, k) => x.setAttribute('aria-checked', String(k === picked)));
    document.body.append(g);
    const a = radios(g);
    return { g, bs, a, picked: () => picked };
  }
  const press = (el: HTMLElement, key: string) => el.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const flush = () => new Promise((r) => setTimeout(r, 0));
  it('the picked one is the Tab stop; Right picks the next, Left the one before, round the ends; Home and End', async () => {
    const { bs, picked } = group();
    expect(bs.map((b) => b.tabIndex)).toEqual([-1, 0, -1, -1]);
    bs[1].focus(); press(bs[1], 'ArrowRight'); await flush();
    expect([picked(), document.activeElement]).toEqual([2, bs[2]]);
    expect(bs.map((b) => b.tabIndex)).toEqual([-1, -1, 0, -1]);
    press(bs[2], 'ArrowDown'); press(bs[3], 'ArrowRight'); await flush();
    expect(picked()).toBe(0);                                                // (round the end)
    press(bs[0], 'ArrowLeft'); await flush(); expect(picked()).toBe(3);
    press(bs[3], 'Home'); await flush(); expect(picked()).toBe(0);
    press(bs[0], 'End'); await flush(); expect(picked()).toBe(3);
  });
  it('a disabled one is passed over; the keys don\'t reach the page; a click moves the Tab stop', async () => {
    const { bs, picked, g } = group(2);
    const page = vi.fn(); document.body.addEventListener('keydown', page);
    press(bs[1], 'ArrowRight'); await flush();
    expect(picked()).toBe(3);
    expect(page).not.toHaveBeenCalled();
    bs[0].click(); await flush();
    expect(bs.map((b) => b.tabIndex)).toEqual([0, -1, -1, -1]);
    press(bs[0], 'a'); expect(page).toHaveBeenCalledTimes(1);              // (other keys go on as ever)
    expect(g.getAttribute('role')).toBe('radiogroup');
  });
});

describe('R25-11 help in a finger\'s words', () => {
  it('click, double-click, right-click and Shift become tap, double tap, hold and + Add', () => {
    expect(touchWords('Double-click to go to this cue')).toBe('Double tap to go to this cue');
    expect(touchWords('Double-click to rename, right-click for more')).toBe('Double tap to rename, hold for more');
    expect(touchWords('Right-click a light, Set it up')).toBe('Hold a light, Set it up');
    expect(touchWords('Click a light to select it, Shift or Ctrl to add more, or drag a box around several.')).toBe('Tap a light to select it, with + Add on, a tap adds more, or drag a box around several.');
    expect(touchWords('Select the group (Shift adds)')).toBe('Select the group (with + Add on, a tap adds)');
    expect(touchWords('right-click (or the Menu key) for more. A click adds it, two clicks...')).toBe('hold for more. A tap adds it, two taps...');
    expect(touchWords('Ctrl+C copies')).toBe('Ctrl+C copies');
  });
});
