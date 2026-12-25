// A cue sheet: every cue list with its cues, timing, what happens next, notes. As a page to print
// (or save as PDF from the print dialog) and as CSV for a spreadsheet.
import type { Advance, Show, Values } from '../model/types';
import { cueNumber } from '../model/cuenum';
import { colourWords } from '../model/colourName';
import { actionText } from '../model/actions';
import { printedAt } from './patchsheet';
import { markPlan, marksMoves } from '../engine/markMoves';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// (a show's name inside a CSS string in the page's style: quotes and backslashes escaped, no tags)
const cssStr = (s: string) => s.replace(/[\\"]/g, (c) => `\\${c}`).replace(/[<>\n]/g, ' ');
const then = (a: Advance) => a.mode === 'manual' ? 'GO' : a.mode === 'wait' ? `auto after ${a.time} s` : a.mode === 'follow' ? (a.time ? `${a.time} s after the fade` : 'follows when the fade is done') : `after ${a.beats} beats`;

interface Row { list: string; n: string; name: string; fade: string; then: string; lights: string; effects: string; actions: string; note: string; scene: string; block: boolean; page: string }
// The lights of a cue by their level ("Front 1, Front 2 @ 50 % · Back 1 @ full"): names alone
// didn't say what the cue does with them. A level from a preset by the preset's name. Their colour
// in words beside it ("Cyc 1–8 @ full, deep blue"): a colour-blind teacher, and a kid reading the
// paper, can check that Night is deep blue and not purple.
function lightsOf(show: Show, values: Record<string, Values>): string {
  const names = new Map(show.fixtures.map((f) => [f.id, f.name])), presets = new Map(show.presets.map((p) => [p.id, p.name]));
  const sep = '\u0000';
  const by = new Map<string, string[]>();
  for (const [id, v] of Object.entries(values)) {
    const i = v.intensity as unknown, h = v.hoist as unknown;
    // (a winch or a curtain has no level: its height, "Fly 1–4" alone read like a lost "@")
    const lvl = i === undefined && typeof h === 'number' ? `height ${Math.round(h * 100)} %` : typeof i === 'number' ? (i <= 0 ? 'out' : i >= 1 ? 'full' : `${Math.round(i * 100)} %`) : i && typeof i === 'object' && 'preset' in i ? presets.get((i as { preset: string }).preset) ?? 'a preset' : '';
    const col = colourWords(v.color, show.presets), k = lvl + sep + col;
    by.set(k, [...(by.get(k) ?? []), names.get(id) ?? '?']);
  }
  return [...by].map(([k, ns]) => { const [lvl, col] = k.split(sep); return `${runs(ns)}${lvl ? ` @ ${lvl}` : ''}${col ? `${lvl ? ',' : ' in'} ${col}` : ''}`; }).join(' · ');
}
// Names in runs: "Boom 1–4, Spot 2" for Boom 1, Boom 2, Boom 3, Boom 4, Spot 2 (the festival's cue
// sheet listed some 200 names a cue: 62 pages for 67 cues), and past a dozen, how many more.
export function runs(names: string[]): string {
  const groups = new Map<string, number[]>(), loose: string[] = [];
  for (const n of names) {
    const m = n.match(/^(.*?)(\d+)$/);
    if (m) groups.set(m[1], [...(groups.get(m[1]) ?? []), +m[2]]); else loose.push(n);
  }
  const parts: string[] = [];
  for (const [pre, nums] of groups) {
    const ns = [...new Set(nums)].sort((a, b) => a - b), bits: string[] = [];
    for (let i = 0; i < ns.length; ) {
      let j = i;
      while (j + 1 < ns.length && ns[j + 1] === ns[j] + 1) j++;
      bits.push(j - i >= 2 ? `${ns[i]}–${ns[j]}` : j > i ? `${ns[i]}, ${ns[j]}` : `${ns[i]}`);
      i = j + 1;
    }
    parts.push(`${pre}${bits.join(', ')}`);
  }
  const all = [...parts, ...loose];
  return all.length > 12 ? `${all.slice(0, 10).join(', ')} and ${all.length - 10} more` : all.join(', ');
}
// Move in black: what each cue of a list moves in the dark, "moves Spot 1–3 in black for 12"
function blackMoves(show: Show, l: Show['cueLists'][number]): string[] {
  if (!marksMoves(l)) return l.cues.map(() => '');
  const presets = new Map(show.presets.map((p) => [p.id, p])), names = new Map(show.fixtures.map((f) => [f.id, f.name]));
  const lights = (eid: string) => { const e = show.effects.find((x) => x.id === eid); return !e ? [] : e.group ? show.groups.find((g) => g.id === e.group)?.fixtures ?? [] : e.fixtures ?? []; };
  return markPlan(l, presets, lights).map((m) => {
    const by = new Map<number, string[]>();
    for (const [id, x] of Object.entries(m)) by.set(x.cue, [...(by.get(x.cue) ?? []), names.get(id) ?? '?']);
    return [...by].sort((a, b) => a[0] - b[0]).map(([k, ns]) => `moves ${runs(ns)} in black for ${cueNumber(l, k)}`).join(' · ');
  });
}
function rows(show: Show, only?: string): Row[] {
  const fx = new Map(show.effects.map((e) => [e.id, e.name]));
  const lists = new Map(show.cueLists.map((l) => [l.id, l.name]));
  return show.cueLists.filter((l) => !only || l.id === only).flatMap((l) => { const black = blackMoves(show, l); return l.cues.map((c, i) => ({
    list: l.name, n: cueNumber(l, i), name: c.name,
    fade: `${c.fade} s${c.delay ? ` (delay ${c.delay} s)` : ''}${c.fadeOut !== undefined && c.fadeOut !== c.fade ? `, out ${c.fadeOut} s` : ''}`,
    then: then(c.advance),
    lights: [lightsOf(show, c.values), black[i]].filter(Boolean).join(' · '),
    effects: (c.effects ?? []).map((id) => fx.get(id) ?? '?').join(', '),
    actions: (c.actions ?? []).map((a) => a.do === 'song' ? actionText(show, a) : a.do === 'blackout' ? `blackout ${a.on ? 'on' : 'off'}` : a.do === 'off' ? 'everything off' : a.do === 'master' ? `level of ${lists.get(a.list)} to ${Math.round(a.level * 100)}%`
      : a.do === 'goto' ? `play "${show.cueLists.find((l) => l.id === a.list)?.cues.find((x) => x.id === a.cue)?.name ?? '?'}" on ${lists.get(a.list) ?? '?'}`
      : `${{ start: 'start', go: 'GO on', release: 'fade out', stop: 'stop' }[a.do]} ${lists.get(a.list) ?? '?'}`).join(', '),
    note: c.note ?? '',
    scene: c.scene ?? '',
    block: !!c.block,
    page: c.page ?? '',
  })); });
}

// `decimal`: ',' for a spreadsheet that writes 2,5 (German Excel): then the columns are split by ';'
// as it expects (with ',' each row landed in one column), and the times are numbers it can add up.
export function cueSheetCsv(show: Show, decimal: '.' | ',' = '.'): string {
  const sep = decimal === ',' ? ';' : ',';
  const q = (s: string | number) => new RegExp(`["\n${sep}]`).test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s);
  const num = (v: number | undefined) => (v === undefined ? '' : String(Math.round(v * 1000) / 1000).replace('.', decimal));
  const cues = show.cueLists.flatMap((l) => l.cues);
  // (a Scene column only when a cue starts one: a show without scenes writes the columns it always did)
  // (and Block and Page the same way, R36-3 and R36-9)
  const scenes = cues.some((c) => c.scene), blocks = cues.some((c) => c.block), pages = cues.some((c) => c.page);
  const head = ['List', 'Cue', 'Name', 'Fade (s)', 'Delay (s)', 'Fade out (s)', 'Then', 'Lights', 'Effects', 'Also', 'Note', ...(scenes ? ['Scene'] : []), ...(blocks ? ['Block'] : []), ...(pages ? ['Page'] : [])];
  return [head, ...rows(show).map((r, i) => {
    const c = cues[i];
    return [r.list, r.n.replace('.', decimal), r.name, num(c.fade), num(c.delay || undefined), num(c.fadeOut !== undefined && c.fadeOut !== c.fade ? c.fadeOut : undefined), r.then, r.lights, r.effects, r.actions, r.note, ...(scenes ? [r.scene] : []), ...(blocks ? [r.block ? 'block' : ''] : []), ...(pages ? [r.page] : [])];
  })].map((r) => r.map(q).join(sep)).join('\r\n') + '\r\n';
}

// `only`: one list's cues (a list's own menu), else every list's
// "19 cues in Show (29 in all lists)": the house lights and machine lists counted with the play said
// 29 for a 19-cue play
function cueCount(all: Row[], lists: string[]): string {
  const n = (k: number) => `${k} cue${k === 1 ? '' : 's'}`;
  if (lists.length < 2) return n(all.length);
  const first = all.filter((r) => r.list === lists[0]).length;
  return `${n(first)} in ${esc(lists[0])} (${all.length} in all lists)`;
}
export function cueSheetHtml(show: Show, only?: string): string {
  const all = rows(show, only);
  const lists = [...new Set(all.map((r) => r.list))];
  // (for the stage manager: columns nothing uses go, "Then: GO" on every row said nothing and an
  // empty Effects column in a dimmer play took the room the standby line wrapped in; a blank column
  // to pencil the changes in at tech)
  const tables = lists.map((l) => {
    const rs = all.filter((r) => r.list === l), thenCol = rs.some((r) => r.then !== 'GO'), fxCol = rs.some((r) => r.effects || r.actions), pageCol = rs.some((r) => r.page);
    // (the script page the stage manager calls it from, when any cue has one, R36-9)
    const cols = [['#', '2.6rem'], ...(pageCol ? [['Page', '3.4rem']] : []), ['Cue', '30%'], ['Fade', '8%'], ...(thenCol ? [['Then', '11%']] : []), ...(fxCol ? [['Effects / also', '14%']] : []), ['Note', ''], ['Changes', '13%']];
    return `
    <h2>${esc(l)}</h2>
    <table><colgroup>${cols.map(([, w]) => (w ? `<col style="width:${w}">` : '<col>')).join('')}</colgroup>
    <thead><tr>${cols.map(([h]) => `<th>${h}</th>`).join('')}</tr></thead><tbody>
    ${rs.map((r) => `${r.scene ? `<tr class="scene"><th colspan="${cols.length}" scope="colgroup">${esc(r.scene)}</th></tr>` : ''}<tr><td class="n">${r.n}</td>${pageCol ? `<td class="pg">${esc(r.page)}</td>` : ''}<td><b>${esc(r.name)}</b>${r.block ? ' <span class="blk">block</span>' : ''}<div class="l">${esc(r.lights)}</div></td><td>${esc(r.fade)}</td>${thenCol ? `<td>${esc(r.then)}</td>` : ''}${fxCol ? `<td>${esc([r.effects, r.actions].filter(Boolean).join('; '))}</td>` : ''}<td class="note">${esc(r.note)}</td><td class="pen"></td></tr>`).join('')}
    </tbody></table>`;
  }).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Cue sheet: ${esc(show.meta.name)}</title>
<style>
  /* On paper: its own margins (they added up with the print dialog's to 2.5 cm), the page number and
     the show on every page (62 loose pages said neither), a heading kept with its table, every cell
     wrapping (a pasted link in a note made Chrome shrink the whole sheet and still cut it off), and
     the columns in fixed widths with room for the notes. */
  @page { margin: 12mm 12mm 14mm; @top-left { content: "${cssStr(show.meta.name)} · cue sheet"; font: 8pt system-ui, sans-serif; color: #555; } @bottom-right { content: "page " counter(page) " of " counter(pages); font: 8pt system-ui, sans-serif; color: #555; } }
  body { font: 11pt/1.35 system-ui, sans-serif; color: #111; margin: 1.5cm; }
  h1 { font-size: 16pt; margin: 0 0 .2rem; } .sub { color: #555; margin-bottom: 1rem; }
  h2 { font-size: 12pt; margin: 1.2rem 0 .3rem; border-bottom: 2px solid #111; padding-bottom: .15rem; break-after: avoid; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; } th, td { text-align: left; vertical-align: top; padding: .3rem .4rem; border-bottom: 1px solid #ccc; overflow-wrap: anywhere; }
  th { font-size: 9pt; text-transform: uppercase; letter-spacing: .05em; color: #555; }
  .n { font-weight: 700; font-size: 12pt; } .pen { border-left: 1px dotted #bbb; } .l { color: #666; font-size: 9pt; } .note { font-style: italic; }
  tr { break-inside: avoid; }
  .blk { font-size: 8pt; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; border: 1px solid #111; border-radius: 3px; padding: 0 .25rem; }
  .pg { font-size: 10pt; }
  tr.scene th { font-size: 11pt; text-transform: none; letter-spacing: 0; color: #111; padding-top: .8rem; border-bottom: 1.5px solid #111; break-after: avoid; }
  @media screen { body { max-width: 60rem; } .print { position: fixed; top: 1rem; right: 1rem; font: inherit; padding: .4rem 1rem; } }
  @media print { .print { display: none; } body { margin: 0; } }
</style></head><body>
<button class="print">Print</button>
<h1>${esc(show.meta.name)}</h1><div class="sub">Cue sheet, ${printedAt(show)} · ${show.fixtures.length} fixtures · ${cueCount(all, lists)}</div>
${tables || '<p>No cues yet.</p>'}
</body></html>`;
}
