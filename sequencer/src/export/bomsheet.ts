// The rig's parts list and costs on paper (model/bom.ts): one table, grouped, with the totals and
// the note that it's an estimate. What you have yourself says "own" where its price would be.
// Opened in a tab of its own with a Print button, like the patch.
import type { Show } from '../model/types';
import { BOM_GROUPS, bomTotals, rowQty, rowTotal, type Bom } from '../model/bom';
import { printedAt } from './patchsheet';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const eur = (v: number) => `${v.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: v < 100 && v % 1 ? 2 : 0 })} €`;
const qtyOf = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 1 });

export function bomSheetHtml(show: Show, b: Bom, mode: 'rent' | 'buy', days: number, rate: number): string {
  const t = bomTotals(b.rows, mode, days), price = mode === 'rent' ? 'a day' : 'each';
  const groups = BOM_GROUPS.map((g) => {
    const rows = b.rows.filter((r) => r.group === g.id);
    if (!rows.length) return '';
    return `<tr class="g"><th colspan="4">${esc(g.label)}</th><th class="n">${eur(t[g.id])}</th></tr>` + rows.map((r) => `<tr><td>${esc(r.item)}${r.note ? `<small>${esc(r.note)}</small>` : ''}</td>
      <td class="n">${qtyOf(rowQty(r, days))}${r.unit === 'h' ? ' h' : ''}</td><td class="n">${r.own ? '<b class="own">own</b>' : eur(r.group === 'crew' ? r.rent : mode === 'rent' ? r.rent : r.buy)}</td><td class="n faint">${r.own ? '' : r.group === 'crew' ? 'an hour' : price}</td><td class="n">${eur(rowTotal(r, mode, days))}</td></tr>`).join('');
  }).join('');
  const how = mode === 'rent' ? `rented for ${days} day${days === 1 ? '' : 's'}` : 'bought';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(show.meta.name)}: rig costs and parts list</title><style>
  body { font: 13px/1.35 system-ui, sans-serif; margin: 1.5rem; color: #111; }
  h1 { font-size: 1.3rem; margin: 0 0 .2rem; } p { margin: .2rem 0; } .faint, small { color: #666; }
  table { border-collapse: collapse; width: 100%; margin-top: .8rem; font-variant-numeric: tabular-nums; }
  td, th { padding: .22rem .5rem; border-bottom: 1px solid #ddd; text-align: left; vertical-align: top; }
  small { display: block; font-size: .78rem; } .n { text-align: right; white-space: nowrap; }
  tr.g th { background: #eee; border-top: 2px solid #999; } tfoot td { font-weight: 600; border-top: 2px solid #999; }
  .print { position: fixed; top: 1rem; right: 1rem; font: inherit; padding: .4rem 1rem; } @media print { .print { display: none; } body { margin: 0; } tr { break-inside: avoid; } }
  </style></head><body><button class="print" onclick="print()">Print</button>
  <h1>${esc(show.meta.name)}: rig costs and parts list</h1>
  <p>Equipment ${how}, crew at ${eur(rate)} an hour. ${esc(printedAt(show))}</p>
  <p class="faint">An estimate: rough net prices of professional gear in EUR, not a quote. ${b.metres.truss ? `${b.metres.truss} m of truss, ` : ''}${b.metres.dmx} m of DMX and ${b.metres.power} m of power cable, ${b.universes} universe${b.universes === 1 ? '' : 's'}, ${b.feeds} power feed${b.feeds === 1 ? '' : 's'}.</p>
  ${b.notes.map((n) => `<p class="faint">${esc(n)}</p>`).join('')}
  <table><thead><tr><th>Item</th><th class="n">Quantity</th><th class="n">Price</th><th></th><th class="n">Total</th></tr></thead><tbody>${groups}</tbody>
  <tfoot><tr><td colspan="4">Equipment (${how})</td><td class="n">${eur(t.equipment)}</td></tr><tr><td colspan="4">Crew</td><td class="n">${eur(t.crew)}</td></tr><tr><td colspan="4">Total, estimate</td><td class="n">${eur(t.total)}</td></tr></tfoot></table>
  </body></html>`;
}
