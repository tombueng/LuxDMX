// The theatre paperwork on paper (R36-9): the channel hookup (every light with its number, what it's
// for, where it hangs, its gel, circuit and address, sorted by number, by position or by purpose) and
// a simple magic sheet (the plan from above with each light's number and purpose, to look up a
// channel during a rehearsal). Opened with export/paper.ts: no inline script (the app's CSP).
import type { Fixture, Show } from '../model/types';
import { modeOf, typeLabel, typeMap } from '../model/library';
import { printedAt } from './patchsheet';

export type HookupBy = 'number' | 'position' | 'purpose';
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cssStr = (s: string) => s.replace(/[\\"]/g, (c) => `\\${c}`).replace(/[<>\n]/g, ' ');
const byNum = (a: Fixture, b: Fixture) => (a.num ?? 1e9) - (b.num ?? 1e9) || a.name.localeCompare(b.name);
const BY_SAID: Record<HookupBy, string> = { number: 'by light number', position: 'by position', purpose: 'by purpose' };

const PAGE = (show: Show, what: string) => `
  @page { margin: 12mm 12mm 14mm; @top-left { content: "${cssStr(show.meta.name)} · ${what}"; font: 8pt system-ui, sans-serif; color: #555; } @bottom-right { content: "page " counter(page) " of " counter(pages); font: 8pt system-ui, sans-serif; color: #555; } }
  body { font: 10.5pt/1.35 system-ui, sans-serif; color: #111; margin: 1.5cm; }
  h1 { font-size: 16pt; margin: 0 0 .2rem; } .sub { color: #555; margin-bottom: 1rem; }
  h2 { font-size: 12pt; margin: 1.1rem 0 .3rem; border-bottom: 2px solid #111; padding-bottom: .15rem; break-after: avoid; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  @media screen { body { max-width: 64rem; } .print { position: fixed; top: 1rem; right: 1rem; font: inherit; padding: .4rem 1rem; } }
  @media print { .print { display: none; } body { margin: 0; } }`;

export function hookupHtml(show: Show, by: HookupBy = 'number'): string {
  const types = typeMap(show);
  const here = show.fixtures.filter((f) => !f.absent).sort(byNum), away = show.fixtures.filter((f) => f.absent);
  const oneUni = new Set(here.map((f) => f.universe)).size <= 1;
  const addr = (f: Fixture) => (oneUni ? `${f.address}` : `${f.universe}.${f.address}`);
  // grouped by position or purpose (the ones without at the end), plain by number
  const key = (f: Fixture) => (by === 'number' ? '' : (f[by] ?? ''));
  const heads = by === 'number' ? [''] : [...new Set(here.map(key))].sort((a, b) => (!a ? 1 : !b ? -1 : a.localeCompare(b, undefined, { numeric: true })));
  const row = (f: Fixture) => {
    const t = types.get(f.typeId), m = modeOf(t, f.mode);
    return `<tr><td class="n">${f.num ?? ''}</td><td><b>${esc(f.name)}</b>${f.notes ? `<div class="note">${esc(f.notes)}</div>` : ''}</td><td>${esc(f.purpose ?? '')}</td><td>${esc(f.position ?? '')}</td><td>${esc(f.gel ?? '')}</td><td>${esc(f.circuit ?? '')}</td><td class="a">${addr(f)}</td><td class="c">${esc(t ? typeLabel(t) : f.typeId)}${m && t && t.modes.length > 1 ? `, ${esc(m.name)}` : ''}</td></tr>`;
  };
  const table = (fs: Fixture[]) => `<table><colgroup><col style="width:3.2rem"><col style="width:18%"><col style="width:20%"><col style="width:14%"><col style="width:8%"><col style="width:6%"><col style="width:5rem"><col></colgroup>
    <thead><tr><th>No</th><th>Light</th><th>Purpose</th><th>Position</th><th>Gel</th><th>Circuit</th><th>${oneUni ? 'Address' : 'Uni.Addr'}</th><th>Type</th></tr></thead><tbody>${fs.map(row).join('')}</tbody></table>`;
  const body = heads.map((h) => {
    const fs = here.filter((f) => key(f) === h);
    return `${by === 'number' ? '' : `<h2>${h ? esc(h) : `No ${by} given`}</h2>`}${table(fs)}`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Channel hookup: ${esc(show.meta.name)}</title>
<style>${PAGE(show, 'hookup')}
  table { width: 100%; border-collapse: collapse; table-layout: fixed; } th, td { text-align: left; vertical-align: top; padding: .25rem .35rem; border-bottom: 1px solid #ccc; overflow-wrap: anywhere; }
  th { font-size: 8.5pt; text-transform: uppercase; letter-spacing: .05em; color: #555; }
  .n { font-weight: 800; font-size: 12pt; } .a { font-family: ui-monospace, monospace; white-space: nowrap; } .c { color: #555; font-size: 9pt; }
  .note { color: #555; font-size: 9pt; } tr { break-inside: avoid; }
</style></head><body>
<button class="print">Print</button>
<h1>${esc(show.meta.name)}</h1><div class="sub">Channel hookup ${BY_SAID[by]}, ${printedAt(show)} · ${here.length} light${here.length === 1 ? '' : 's'}${away.length ? ` (${away.length} not here tonight)` : ''}</div>
${here.length ? body : '<p>No lights yet.</p>'}
${away.length ? `<h2>Not here tonight</h2><p>${away.sort(byNum).map((f) => esc(f.name)).join(', ')}</p>` : ''}
</body></html>`;
}

// The magic sheet: the plan from above (as the stage view has it, upstage at the top, the audience
// below), every light a circle with its number in it and its purpose beside it; the lights by
// purpose listed under it, for a screen reader or when the plan's crowded.
export function magicSheetHtml(show: Show): string {
  const here = show.fixtures.filter((f) => !f.absent).sort(byNum);
  const W = 1000, H = 620, pad = 40, r = 15;
  const at = (f: Fixture) => ({ x: pad + Math.max(0, Math.min(1, f.x)) * (W - 2 * pad), y: pad + Math.max(0, Math.min(1, f.y)) * (H - 2 * pad - 30) });
  const dots = here.map((f) => {
    const p = at(f), label = f.purpose ?? f.name;
    return `<g><circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${r}" fill="#fff" stroke="#111" stroke-width="1.6"/>`
      + `<text x="${p.x.toFixed(1)}" y="${(p.y + 4.5).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="700">${f.num ?? ''}</text>`
      + `<text x="${p.x.toFixed(1)}" y="${(p.y + r + 12).toFixed(1)}" text-anchor="middle" font-size="9.5" fill="#333">${esc(label.length > 22 ? `${label.slice(0, 21)}…` : label)}</text></g>`;
  }).join('');
  const purposes = [...new Set(here.map((f) => f.purpose ?? ''))].sort((a, b) => (!a ? 1 : !b ? -1 : a.localeCompare(b, undefined, { numeric: true })));
  const list = purposes.map((p) => `<li><b>${p ? esc(p) : 'No purpose given'}</b>: ${here.filter((f) => (f.purpose ?? '') === p).map((f) => `${f.num ?? ''} ${esc(f.name)}${f.gel ? ` (${esc(f.gel)})` : ''}`.trim()).join(', ')}</li>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Magic sheet: ${esc(show.meta.name)}</title>
<style>${PAGE(show, 'magic sheet')}
  @page { size: landscape; }
  svg { width: 100%; height: auto; border: 1px solid #999; } ul { columns: 2; padding-left: 1.1rem; font-size: 9.5pt; } li { break-inside: avoid; margin-bottom: .2rem; }
</style></head><body>
<button class="print">Print</button>
<h1>${esc(show.meta.name)}</h1><div class="sub">Magic sheet, ${printedAt(show)} · light numbers on the plan, purposes beside them</div>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="The plan from above with each light's number and purpose; the same by purpose is listed below">
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" fill="#fafafa" stroke="none"/>
<text x="${W / 2}" y="22" text-anchor="middle" font-size="11" fill="#777" letter-spacing="3">UPSTAGE</text>
<text x="${W / 2}" y="${H - 10}" text-anchor="middle" font-size="11" fill="#777" letter-spacing="3">AUDIENCE</text>
${dots}</svg>
<h2>By purpose</h2>
${here.length ? `<ul>${list}</ul>` : '<p>No lights yet.</p>'}
</body></html>`;
}
