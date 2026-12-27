// The handover on paper: for whoever stands in at the desk. What plays now, what comes next, the few
// keys that matter, the looks with their keys, which box the lights hang on, how the lock opens.
import { cueNumber } from '../model/cuenum';
import type { Page, Show } from '../model/types';
import { printedAt } from './patchsheet';

export interface Handover { now: string; next: string; list?: string; also?: string[]; keys: [string, string][]; looks: { key: string; name: string; note: string }[]; boxes: { name: string; ok: boolean }[]; songs: { name: string; secs: number; up: boolean }[]; pin: boolean; autoGo: number }
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// the keys that matter, the same ones the dialog shows
// (a locked page blacks out only with its button held; a page of just the looks has no GO)
export function keysFor(page: Page | undefined): [string, string][] {
  const out: [string, string][] = page?.go === false ? [] : [['Space', 'GO: the next look']];
  for (const [d, said] of [['play', 'Play or pause the song'], ['next', 'The next song'], ['part', 'The next part of the song'], ['hold', 'Hold this part (a vamp), again to go on']] as const) {
    const w = page?.widgets.find((x) => x.type === 'song' && x.do === d);
    if (w?.key) out.push([w.key, said]);
  }
  out.push(['B', 'Blackout, and B again to come back. On a locked page: hold the Blackout button']);
  if (page?.go !== false) out.push(['Backspace', 'A wrong press: back to how it was (not while a song plays)']);
  return out;
}

// the looks of a list, with the keys their buttons have on the page
export function looksOf(show: Show, listId: string | undefined, keyOf: (cue: string) => string | undefined): Handover['looks'] {
  const l = show.cueLists.find((x) => x.id === listId);
  return l ? l.cues.map((c, i) => ({ key: keyOf(c.id) ?? '', name: `${cueNumber(l, i)}. ${c.name}`, note: c.note ?? '' })) : [];
}
export function handoverHtml(show: Show, h: Handover): string {
  const keyed = h.looks.some((l) => l.key), noted = h.looks.some((l) => l.note);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Handover: ${esc(show.meta.name)}</title>
<style>
  @page { margin: 14mm; }
  body { font: 12pt/1.4 system-ui, sans-serif; color: #111; margin: 1.5cm; max-width: 50rem; }
  h1 { font-size: 18pt; margin: 0 0 .1rem; } .sub { color: #555; margin-bottom: 1rem; }
  h2 { font-size: 12pt; margin: 1.1rem 0 .3rem; border-bottom: 2px solid #111; break-after: avoid; }
  .big { font-size: 14pt; margin: .2rem 0; } kbd { font: 700 11pt ui-monospace, monospace; border: 1px solid #111; border-radius: 4px; padding: .05rem .45rem; }
  table { border-collapse: collapse; width: 100%; } td { padding: .25rem .5rem .25rem 0; border-bottom: 1px solid #ccc; vertical-align: top; } td:first-child { width: 7rem; } tr { break-inside: avoid; }
  .print { position: fixed; top: 1rem; right: 1rem; font: inherit; padding: .4rem 1rem; } @media print { .print { display: none; } body { margin: 0; } }
</style></head><body>
<button class="print">Print</button>
<h1>${esc(show.meta.name)}</h1><div class="sub">Handover, ${printedAt(show)}</div>
${h.list ? `<p>Space plays <b>${esc(h.list)}</b>.</p>` : ''}<p class="big">On now: <b>${esc(h.now || 'nothing')}</b></p><p class="big">Next: <b>${esc(h.next || 'end of the list')}</b></p>
${h.also?.length ? `<p>Also playing: ${h.also.map(esc).join(', ')}</p>` : ''}
${h.autoGo ? `<p>Auto GO is on: it goes on by itself every ${h.autoGo} bar${h.autoGo > 1 ? 's' : ''}.</p>` : ''}
${h.songs.length ? `<h2>The songs</h2><table>${h.songs.map((s, i) => `<tr><td>${i + 1}.</td><td>${s.up ? `<b>${esc(s.name)}</b> (up now)` : esc(s.name)}</td><td>${Math.floor(s.secs / 60)}:${String(Math.round(s.secs % 60)).padStart(2, '0')}</td></tr>`).join('')}</table>` : ''}
<h2>The keys</h2><table>${h.keys.map(([k, v]) => `<tr><td><kbd>${esc(k)}</kbd></td><td>${esc(v)}</td></tr>`).join('')}</table>
<p>${h.pin ? 'The page is locked with a PIN. Hold the padlock for a second and type it: ______________' : 'Is the page locked? Hold the padlock for a second.'}</p>
${h.looks.length ? `<h2>The looks${h.list ? ` of ${esc(h.list)}` : ''}</h2><table>${h.looks.map((l) => `<tr>${keyed ? `<td>${l.key ? `<kbd>${esc(l.key.toUpperCase())}</kbd>` : ''}</td>` : ''}<td>${esc(l.name)}</td>${noted ? `<td>${esc(l.note)}</td>` : ''}</tr>`).join('')}</table>` : ''}
<h2>If it goes dark</h2>
<p>A red bar at the top means the box lost its connection: press Reconnect there. ${h.boxes.length ? `The lights hang on ${h.boxes.map((b) => `<b>${esc(b.name)}</b>`).join(', ')}.` : 'No box is set up in this show yet.'} Until then it holds the last look it had.</p>
</body></html>`;
}
