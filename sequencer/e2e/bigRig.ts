// The big rig of review 46, made in the page (no 5 MB file in git): 173 lights on 8 universes
// through the app's own addFixtures (as the Add dialog does): 24 spots (U0), 24 washes (U1), 80
// PARs (U2, U3), 32 pixel bars of 16 cells (U4 to U6), 8 blinders, 4 strobes and a hazer (U7);
// groups by place and by type, 8 colour and 6 position presets, 4 lists of 75 cues with every light
// by preset (a "looks" show, cells on the bars in every 5th cue), a Live page of 40 tiles. About
// 4.9 MB as text. `cues`, `scale` make it smaller (scale 1: half the lights).
import type { Page } from '@playwright/test';
export async function buildRig(page: Page, opts: { cues?: number; scale?: number } = {}) {
  return page.evaluate(({ cues, scale }) => {
    const a = (window as any).__luxdmx;
    const add = (t: string, n: number, u: number, name: string) => { const r = a.addFixtures(t, '', n, u, name); if (r) throw new Error(name + ': ' + r); };
    const t0 = performance.now();
    add('gen-spotgobo', 12 * scale, 0, 'Spot');
    add('gen-wash', 12 * scale, 1, 'Wash');
    add('gen-drgbwauvs', 40 * scale, 2, 'PAR');
    add('gen-bar16', 16 * scale, 4, 'Bar');
    add('gen-blinder2', 8, 7, 'Blinder');
    add('gen-strobe', 4, 7, 'Strobe');
    add('gen-hazer', 1, 7, 'Hazer');
    const tAdd = performance.now() - t0;
    const f = a.show.fixtures as any[];
    const by = (p: string) => f.filter((x) => x.name.startsWith(p + ' ')).map((x) => x.id);
    const half = (l: string[], i: number) => l.filter((_, k) => k % 2 === i);
    const mk = (name: string, ids: string[]) => { a.show.groups.push({ id: 'g' + name.replace(/\W/g, ''), name, fixtures: ids }); };
    const spots = by('Spot'), washes = by('Wash'), pars = by('PAR'), bars = by('Bar');
    mk('Truss front', [...half(spots, 0), ...pars.slice(0, pars.length / 4)]);
    mk('Truss mid', [...half(washes, 0), ...pars.slice(pars.length / 4, pars.length / 2), ...bars.slice(0, bars.length / 2)]);
    mk('Truss back', [...half(spots, 1), ...half(washes, 1), ...bars.slice(bars.length / 2)]);
    mk('Floor left', pars.slice(pars.length / 2, pars.length * 3 / 4));
    mk('Floor right', pars.slice(pars.length * 3 / 4));
    mk('All spots', spots); mk('All washes', washes); mk('All PARs', pars); mk('All bars', bars); mk('Blinders', by('Blinder'));
    const heads = [...spots, ...washes];
    const cols = [['Red', 1, 0, 0], ['Blue', 0, 0, 1], ['Amber', 1, .6, 0], ['Green', 0, 1, 0], ['Magenta', 1, 0, 1], ['Cyan', 0, 1, 1], ['Warm', 1, .8, .6], ['Deep blue', .1, 0, .8]];
    for (const [n, r, g, b] of cols) a.show.presets.push({ id: 'pc' + n, name: n, kind: 'color', values: { color: { r, g, b } } });
    for (let i = 0; i < 6; i++) {
      const per: any = {};
      heads.forEach((id, k) => { per[id] = { pan: (0.3 + 0.4 * k / heads.length + i * 0.03) % 1, tilt: 0.3 + i * 0.05 }; });
      a.show.presets.push({ id: 'pp' + i, name: 'Pos ' + (i + 1), kind: 'position', values: { pan: 0.5, tilt: 0.5 }, perFixture: per });
    }
    // cues: 4 lists, all lights in every cue (a "looks" style show), preset refs, bars with cells now and then
    const lists = a.show.cueLists;
    while (lists.length < 4) a.newList(`Song ${lists.length + 1}`);
    let made = 0;
    for (let li = 0; li < 4; li++) {
      const l = lists[li];
      for (let i = 0; i < cues / 4; i++) {
        const values: any = {};
        for (const x of f) {
          if (x.name.startsWith('Hazer')) continue;
          const v: any = { intensity: ((i * 7 + x.num) % 10) / 10, color: { preset: 'pc' + cols[(i + li + x.num) % cols.length][0] } };
          if (heads.includes(x.id)) { v.pan = { preset: 'pp' + (i % 6) }; v.tilt = { preset: 'pp' + (i % 6) }; }
          if (bars.includes(x.id) && i % 5 === 0) { v.cells = {}; for (let c = 0; c < 16; c++) v.cells[c] = { intensity: c / 15 }; }
          values[x.id] = v;
        }
        l.cues.push({ id: `c${li}_${i}`, name: `Cue ${i + 1}`, values, fade: 1, advance: { mode: 'manual' } });
        made++;
      }
    }
    // a Live page with 40 tiles
    const ws: any[] = [];
    for (const g of a.show.groups) ws.push({ id: 'wg' + g.id, type: 'group', group: g.id, level: 1 });
    for (const p of a.show.presets.slice(0, 20)) ws.push({ id: 'wp' + p.id, type: 'preset', preset: p.id });
    for (const l of lists) ws.push({ id: 'wl' + l.id, type: 'list', list: l.id, action: 'go' });
    for (let i = 0; i < 6; i++) ws.push({ id: 'wc' + i, type: 'cue', list: lists[0].id, cue: lists[0].cues[i].id });
    a.show.pages.unshift({ id: 'pbig', name: 'Big', widgets: ws.slice(0, 40) });
    const t1 = performance.now();
    a.checkpoint();
    const tCk = performance.now() - t1;
    const unis: Record<number, number> = {};
    for (const x of f) unis[x.universe] = (unis[x.universe] ?? 0) + 1;
    return { fixtures: f.length, unis, cues: made, tiles: ws.slice(0, 40).length, groups: a.show.groups.length, presets: a.show.presets.length, bytes: JSON.stringify(a.show).length, tAdd: Math.round(tAdd), tFirstCheckpoint: Math.round(tCk) };
  }, { cues: opts.cues ?? 300, scale: opts.scale ?? 2 });
}

// Event Timing and long tasks, installed before the app (page.addInitScript(instrument)): __ev, __lt
export const instrument = () => {
  (window as any).__ev = [];
  (window as any).__lt = [];
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries() as any[]) (window as any).__ev.push({ n: e.name, d: e.duration, s: e.startTime, p: e.processingEnd - e.processingStart }); }).observe({ type: 'event', durationThreshold: 16, buffered: true } as any);
    new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as any).__lt.push({ s: e.startTime, d: e.duration }); }).observe({ type: 'longtask', buffered: true });
  } catch (e) { console.log('no observer', e); }
};
