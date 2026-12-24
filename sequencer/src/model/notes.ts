// The designer's notes (R30-5): "14 warmer, 3 s slower, add SL side", taken during a run without
// stopping anything, each with the time, the cue on stage then and the run ("Dress 2"); ticked off
// when done. Their own list in the show (`show.notes`, 1.7.0), never on Live or the phone: a cue's
// `note` is the operator's standby text. Here: what a file's notes are put right to, the list
// filtered, and the list as text, CSV and a page to print.
import type { DesignerNote, Show } from './types';

export const NOTE_MAX = 2000;
export const RUN_MAX = 60;

type Note = (m: string) => void;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

// A file's notes, put right (mend.ts calls it): a list of notes each with an id, a time and text;
// anything else is left out and said. No notes: no `notes` at all (an old file stays as it was).
export function mendNotes(s: Record<string, unknown>, note: Note) {
  const st = s.settings as Record<string, unknown> | undefined;
  if (st && st.notesRun !== undefined) {
    const r = typeof st.notesRun === 'string' ? st.notesRun.trim().slice(0, RUN_MAX) : '';
    if (r) st.notesRun = r; else delete st.notesRun;
  }
  if (s.notes === undefined) return;
  if (!Array.isArray(s.notes)) { note('The designer\'s notes couldn\'t be read (not a list), left out'); delete s.notes; return; }
  const seen = new Set<string>(), out: DesignerNote[] = [];
  let bad = 0;
  for (const n of s.notes) {
    if (!isObj(n) || typeof n.id !== 'string' || !n.id || seen.has(n.id) || typeof n.text !== 'string' || typeof n.at !== 'string' || Number.isNaN(Date.parse(n.at))) { bad++; continue; }
    seen.add(n.id);
    n.text = n.text.slice(0, NOTE_MAX);
    for (const k of ['list', 'cue', 'label', 'run'] as const) if (n[k] !== undefined && (typeof n[k] !== 'string' || !n[k])) delete n[k];
    if (typeof n.run === 'string') n.run = n.run.slice(0, RUN_MAX);
    if (n.done !== undefined && n.done !== true) { if (n.done) n.done = true; else delete n.done; }
    out.push(n as unknown as DesignerNote);
  }
  if (bad) note(`${bad === 1 ? 'One of the designer\'s notes' : `${bad} of the designer's notes`} couldn't be read, left out`);
  s.notes = out;
}

export interface NoteFilter { open?: boolean; run?: string }
export function notesShown(s: Pick<Show, 'notes'>, f: NoteFilter = {}): DesignerNote[] {
  return (s.notes ?? []).filter((n) => (!f.open || !n.done) && (f.run === undefined || (n.run ?? '') === f.run));
}
// the runs the notes were taken in, in the order they came
export function runsOf(s: Pick<Show, 'notes'>): string[] {
  const out: string[] = [];
  for (const n of s.notes ?? []) { const r = n.run ?? ''; if (!out.includes(r)) out.push(r); }
  return out;
}

const time = (iso: string) => new Date(iso).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' });
// The cue a note is about, as it is now (its number may have changed), else as it was
export function noteCue(s: Pick<Show, 'cueLists'>, n: DesignerNote): { label: string; here: boolean } {
  const l = n.list ? s.cueLists.find((x) => x.id === n.list) : undefined, i = l && n.cue ? l.cues.findIndex((c) => c.id === n.cue) : -1;
  if (l && i >= 0) { const c = l.cues[i]; return { label: `${c.num !== undefined ? String(Math.round(c.num * 1000) / 1000) : String(i + 1)} ${c.name}`, here: true }; }
  return { label: n.label ? `${n.label}${n.cue ? ' (gone now)' : ''}` : '', here: false };
}

// The notes as plain text, a line each ("[ ] Tue 19:42 · Dress 2 · 14 Sunrise: warmer, 3 s slower")
export function notesText(s: Pick<Show, 'notes' | 'cueLists' | 'meta'>, list = s.notes ?? []): string {
  const lines = list.map((n) => {
    const c = noteCue(s, n).label;
    return `${n.done ? '[x]' : '[ ]'} ${time(n.at)}${n.run ? ` · ${n.run}` : ''}${c ? ` · ${c}` : ''}: ${n.text}`;
  });
  return `Notes for ${s.meta.name}\n\n${lines.join('\n')}\n`;
}
const csvCell = (v: string) => (/[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
export function notesCsv(s: Pick<Show, 'notes' | 'cueLists'>, list = s.notes ?? []): string {
  const rows = [['Done', 'Time', 'Run', 'Cue', 'Note']];
  for (const n of list) rows.push([n.done ? 'yes' : '', n.at, n.run ?? '', noteCue(s, n).label, n.text]);
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
// A page to print: by run, a tick box each
export function notesHtml(s: Pick<Show, 'notes' | 'cueLists' | 'meta'>, list = s.notes ?? []): string {
  const runs: string[] = [];
  for (const n of list) if (!runs.includes(n.run ?? '')) runs.push(n.run ?? '');
  const body = runs.map((r) => `<h2>${esc(r || 'Notes')}</h2><table><thead><tr><th></th><th>Time</th><th>Cue</th><th>Note</th></tr></thead><tbody>${list.filter((n) => (n.run ?? '') === r).map((n) => `<tr class="${n.done ? 'done' : ''}"><td>${n.done ? '☑' : '☐'}</td><td>${esc(time(n.at))}</td><td>${esc(noteCue(s, n).label)}</td><td>${esc(n.text)}</td></tr>`).join('')}</tbody></table>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Notes: ${esc(s.meta.name)}</title><style>
body{font:13px system-ui,sans-serif;margin:1.5cm;color:#000}h1{font-size:18px}h2{font-size:15px;margin-top:1.2em}
table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #999;padding:4px 6px;text-align:left;vertical-align:top}
td:first-child{width:1.5em;font-size:15px}td:nth-child(2){white-space:nowrap;width:7em}td:nth-child(3){width:12em}.done td{color:#666}.done td:last-child{text-decoration:line-through}
</style></head><body><h1>Notes: ${esc(s.meta.name)}</h1>${body || '<p>No notes.</p>'}<script>onload=()=>print()</script></body></html>`;
}
