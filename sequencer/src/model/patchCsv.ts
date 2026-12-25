// The patch as a spreadsheet (R34-11): out as CSV (one row per light: its number, name, maker, type,
// mode, universe, address, groups and channels), and back in. A rental company keeps its stock and
// patch in a spreadsheet; the file it sends back is read tolerantly (a comma, a semicolon or a tab
// between the cells, the columns in any order and called what people call them: "Fixture", "DMX",
// "Univ"...), shown row by row with what each does before anything changes, and applied as one undo
// step (app.applyPatchPlan).
//
// A row is matched to a light here by its name (else by its number): its universe, address, mode,
// type and groups change to the row's, and the paperwork (purpose, position, gel, circuit, notes,
// R36-9) when the file has those columns (an empty cell clears it). A row with a name that isn't here is a new light, of a type
// this show, My fixtures or the built-in ones have. Lights that aren't in the file stay as they are.
import { PAPER_FIELDS, PAPER_MAX, type Fixture, type FixtureMode, type FixtureType, type PaperField, type Show } from './types';
import { modeOf } from './library';
import { spansOf } from './pixelLayout';

// ---------------------------------------------------------------- out
export function patchCsv(show: Show, typeOf: (id: string) => FixtureType | undefined, decimal: '.' | ',' = '.'): string {
  const sep = decimal === ',' ? ';' : ',';
  const q = (s: string | number) => (new RegExp(`["\r\n${sep}]`).test(String(s)) || /^\s|\s$/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s));
  // (the paperwork's columns only when a light has some: a plain patch stays as it was)
  const paper = PAPER_FIELDS.filter((k) => show.fixtures.some((f) => f[k]));
  const head = ['No', 'Name', 'Maker', 'Type', 'Mode', 'Universe', 'Address', 'Groups', 'Channels', ...paper.map((k) => PAPER_HEAD[k])];
  const groupsOf = (id: string) => show.groups.filter((g) => !g.auto && g.fixtures.includes(id)).map((g) => g.name).join(', ');
  const rows = [...show.fixtures].sort((a, b) => (a.num ?? 1e9) - (b.num ?? 1e9)).map((f) => {
    const t = typeOf(f.typeId), m = modeOf(t, f.mode);
    return [f.num ?? '', f.name, t?.manufacturer ?? '', t?.model ?? f.typeId, m?.name ?? f.mode, f.universe, f.address, groupsOf(f.id), m?.channels.length ?? '', ...paper.map((k) => f[k] ?? '')];
  });
  return [head, ...rows].map((r) => r.map(q).join(sep)).join('\r\n') + '\r\n';
}

export const PAPER_HEAD: Record<PaperField, string> = { purpose: 'Purpose', position: 'Position', gel: 'Gel', circuit: 'Circuit', notes: 'Notes' };

// ---------------------------------------------------------------- in: the cells
// A CSV's rows of cells: quotes ("a ""b"", c"), line breaks inside quotes, \r\n or \n, a byte-order
// mark. The separator is the one of ',', ';' and tab that the first line has most of (outside quotes).
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, '');
  const first = s.split(/\r?\n/, 1)[0] ?? '';
  const count = (c: string) => { let n = 0, inq = false; for (const ch of first) { if (ch === '"') inq = !inq; else if (!inq && ch === c) n++; } return n; };
  const sep = [',', ';', '\t'].map((c) => [c, count(c)] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], cell = '', inq = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (inq) {
      if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else inq = false; }
      else cell += ch;
    } else if (ch === '"' && cell.trim() === '') { cell = ''; inq = true; }
    else if (ch === sep) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
}

// ---------------------------------------------------------------- in: the columns
export type Column = 'num' | 'name' | 'maker' | 'type' | 'mode' | 'universe' | 'address' | 'groups' | 'channels' | PaperField;
// what a heading is called in the spreadsheets people have (lower case, no spaces or dots)
const NAMES: Record<Column, string[]> = {
  num: ['no', 'nr', 'num', 'number', 'fixtureno', 'fixturenumber', 'channel', 'chan', 'id', '#'],
  name: ['name', 'label', 'fixturename', 'fixture', 'light', 'unit', 'lamp'],
  maker: ['maker', 'manufacturer', 'brand', 'make', 'vendor', 'hersteller'],
  type: ['type', 'model', 'fixturetype', 'lighttype', 'typ', 'modell'],
  mode: ['mode', 'personality', 'dmxmode', 'chmode', 'modus'],
  universe: ['universe', 'uni', 'univ', 'u', 'line', 'port', 'universum'],
  address: ['address', 'addr', 'dmx', 'dmxaddress', 'start', 'startaddress', 'adresse', 'patch'],
  groups: ['group', 'groups', 'gruppe', 'gruppen'],
  channels: ['channels', 'chans', 'footprint', 'width', 'dmxchannels', 'kanäle', 'kanaele'],
  // (the paperwork, R36-9: a Position column is where it hangs, not a group any more)
  purpose: ['purpose', 'focus', 'use', 'function', 'zweck'],
  position: ['position', 'pos', 'hangingposition', 'location', 'bar', 'pipe', 'hang', 'ort'],
  gel: ['gel', 'colour', 'color', 'filter', 'gelcolour', 'gelcolor', 'farbe', 'farbfilter'],
  circuit: ['circuit', 'circ', 'dimmer', 'dim', 'stromkreis'],
  notes: ['notes', 'note', 'comment', 'comments', 'remarks', 'bemerkung', 'notiz'],
};
const key = (s: string) => s.toLowerCase().replace(/[\s._\-()]/g, '');
export function columnsOf(head: string[]): Partial<Record<Column, number>> {
  const out: Partial<Record<Column, number>> = {};
  head.forEach((h, i) => {
    const k = key(h);
    for (const [col, names] of Object.entries(NAMES) as [Column, string[]][]) if (out[col] === undefined && names.includes(k)) { out[col] = i; return; }
  });
  // ("Fixture" is the type in some sheets when there's a Name as well)
  if (out.type === undefined && out.name !== undefined && key(head[out.name]) !== 'fixture') { const f = head.findIndex((h) => key(h) === 'fixture'); if (f >= 0 && f !== out.name) out.type = f; }
  return out;
}

export interface PatchRow { line: number; num?: number; name: string; maker: string; type: string; mode: string; universe?: number; address?: number; groups?: string[]; paper?: Partial<Record<PaperField, string>>; bad: string[] }
// The rows as read, each with what can't be read in it (said, not guessed). "1.101", "1/101" or
// "1:101" in the address column is universe 1, address 101 (how some desks write it).
export function readPatchCsv(text: string): { rows: PatchRow[]; problem: string } {
  const cells = parseCsv(text);
  if (!cells.length) return { rows: [], problem: 'The file is empty' };
  const cols = columnsOf(cells[0]);
  if (cols.name === undefined && cols.num === undefined) return { rows: [], problem: 'No column says which light a row is: a "Name" (or "No") heading in the first row is needed' };
  if (cols.address === undefined && cols.universe === undefined && cols.mode === undefined && cols.type === undefined && cols.groups === undefined && !PAPER_FIELDS.some((k) => cols[k] !== undefined))
    return { rows: [], problem: 'No column the patch has: headings like Name, Type, Mode, Universe, Address, Group, Purpose, Position, Gel in the first row' };
  const at = (r: string[], c: Column) => (cols[c] === undefined ? '' : (r[cols[c]!] ?? '').trim());
  const rows = cells.slice(1).map((r, i): PatchRow => {
    const bad: string[] = [];
    const int = (s: string, what: string, lo: number, hi: number) => {
      if (s === '') return undefined;
      const n = Number(s.replace(',', '.'));
      if (!Number.isInteger(n) || n < lo || n > hi) { bad.push(`${what} "${s}" isn't a whole number from ${lo} to ${hi}`); return undefined; }
      return n;
    };
    let uniS = at(r, 'universe'), adrS = at(r, 'address');
    const both = /^(\d+)\s*[./:]\s*(\d+)$/.exec(adrS);
    if (both && !uniS) { uniS = both[1]; adrS = both[2]; }
    const g = at(r, 'groups');
    const paper: Partial<Record<PaperField, string>> = {};
    for (const k of PAPER_FIELDS) if (cols[k] !== undefined) paper[k] = at(r, k).slice(0, PAPER_MAX[k]);
    return {
      line: i + 2, num: int(at(r, 'num'), 'The number', 1, 99999), name: at(r, 'name'), maker: at(r, 'maker'), type: at(r, 'type'), mode: at(r, 'mode'),
      universe: int(uniS, 'The universe', 0, 32767), address: int(adrS, 'The address', 1, 512),
      groups: cols.groups === undefined ? undefined : g.split(/\s*[,;|/]\s*/).filter(Boolean), ...(Object.keys(paper).length ? { paper } : {}), bad,
    };
  });
  return { rows, problem: '' };
}

// ---------------------------------------------------------------- what it would do
export interface PlanItem {
  line: number;
  name: string;
  kind: 'new' | 'change' | 'same' | 'skip';
  said: string;                    // what it does, or why not ("Universe 0 to 1, address 1 to 17")
  warn?: string;                   // done, but look at it ("overlaps Front 2 at 5")
  fixture?: string;                // the light here it changes
  typeId?: string; mode?: string; universe?: number; address?: number; groups?: string[]; rename?: string;
  paper?: Partial<Record<PaperField, string>>;   // the paperwork the file has ('' clears it)
}
// `known`: every type a row may name (the show's, My fixtures, the built-in ones), the show's first
export function planPatch(rows: PatchRow[], show: Show, known: FixtureType[]): PlanItem[] {
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const findType = (maker: string, type: string): FixtureType | undefined => {
    if (!type) return undefined;
    const t = norm(type), m = norm(maker);
    const byId = known.find((k) => k.id === type);
    if (byId) return byId;
    const named = known.filter((k) => norm(k.model) === t || norm(`${k.manufacturer} ${k.model}`) === t);
    return named.find((k) => !m || norm(k.manufacturer) === m) ?? (m ? undefined : named[0]);
  };
  const findMode = (t: FixtureType, mode: string): FixtureMode | undefined => {
    if (!mode) return undefined;
    const m = norm(mode), n = /^(\d+)\s*(ch|channels?|kanal|kan[aä]le)?$/i.exec(mode.trim());
    return t.modes.find((x) => norm(x.name) === m) ?? (n ? t.modes.find((x) => x.channels.length === Number(n[1])) : undefined);
  };
  const typeOfShow = (id: string) => show.fixtureTypes.find((t) => t.id === id) ?? known.find((t) => t.id === id);
  const byName = new Map<string, Fixture>(), byNum = new Map<number, Fixture>();
  for (const f of show.fixtures) { if (!byName.has(norm(f.name))) byName.set(norm(f.name), f); if (f.num) byNum.set(f.num, f); }
  const seen = new Set<string>();
  // where each light will be, for the overlaps: the lights here, then each row put in
  const where = new Map<string, { name: string; universe: number; address: number; mode?: FixtureMode }>();
  for (const f of show.fixtures) if (!f.absent) where.set(f.id, { name: f.name, universe: f.universe, address: f.address, mode: modeOf(typeOfShow(f.typeId), f.mode) });
  const items: PlanItem[] = [], keyOf = new Map<number, string>();
  let k = 0;
  for (const r of rows) {
    const label = r.name || (r.num ? `No ${r.num}` : `line ${r.line}`);
    const skip = (why: string) => items.push({ line: r.line, name: label, kind: 'skip', said: why });
    if (r.bad.length) { skip(r.bad.join('; ')); continue; }
    const f = (r.name ? byName.get(norm(r.name)) : undefined) ?? (r.num ? byNum.get(r.num) : undefined);
    const id = f?.id ?? `new:${k++}`;
    if (f && seen.has(f.id)) { skip(`${f.name} is on an earlier line already`); continue; }
    if (!f && !r.name) { skip(`No light ${r.num ? `with number ${r.num}` : 'of that name'} here, and no name for a new one`); continue; }
    // the type: the row's, else the light's
    let t = f ? typeOfShow(f.typeId) : undefined;
    if (r.type) {
      const named = findType(r.maker, r.type);
      if (!named) { skip(`No type "${[r.maker, r.type].filter(Boolean).join(' ')}" in this show, My fixtures or the built-in ones: add one light of it once (Add fixtures), then open the file again`); continue; }
      t = named;
    }
    if (!t) { skip('A new light needs its type (a "Type" column)'); continue; }
    let mode = f && t.id === f.typeId ? modeOf(t, f.mode) : t.modes[0], modeWarn = '';
    if (r.mode) {
      const m = findMode(t, r.mode);
      if (m) mode = m; else modeWarn = `${t.model} has no mode "${r.mode}": ${mode?.name ?? 'its first'}`;
    }
    const universe = r.universe ?? f?.universe ?? 0, address = r.address ?? f?.address;
    if (address === undefined) { skip('A new light needs its address'); continue; }
    const width = mode?.channels.length ?? 1;
    if (width <= 512 && address + width - 1 > 512) { skip(`${width} channels from address ${address} run past 512`); continue; }
    const groups = r.groups;
    seen.add(id);
    // what changes
    const parts: string[] = [];
    if (f) {
      if (t.id !== f.typeId) parts.push(`type ${typeOfShow(f.typeId)?.model ?? f.typeId} to ${t.model}`);
      else if (mode && mode.name !== modeOf(t, f.mode)?.name) parts.push(`mode ${modeOf(t, f.mode)?.name ?? f.mode} to ${mode.name}`);
      if (universe !== f.universe) parts.push(`universe ${f.universe} to ${universe}`);
      if (address !== f.address) parts.push(`address ${f.address} to ${address}`);
      if (r.name && r.name !== f.name) parts.push(`name to ${r.name}`);
      if (groups) {
        const had = show.groups.filter((g) => !g.auto && g.fixtures.includes(f.id)).map((g) => g.name);
        const into = groups.filter((g) => !had.some((h) => norm(h) === norm(g))), out = had.filter((h) => !groups.some((g) => norm(g) === norm(h)));
        if (into.length) parts.push(`into ${into.join(', ')}`);
        if (out.length) parts.push(`out of ${out.join(', ')}`);
      }
      if (f.absent && (r.universe !== undefined || r.address !== undefined)) parts.push('back in the patch');
      for (const k of PAPER_FIELDS) {
        const v = r.paper?.[k];
        if (v === undefined || v === (f[k] ?? '')) continue;
        parts.push(v ? `${k} ${f[k] ? `${f[k]} to ` : ''}${v}` : `no ${k}`);
      }
    }
    where.set(id, { name: r.name || f!.name, universe, address, mode });
    keyOf.set(items.length, id);
    items.push({
      line: r.line, name: label, kind: !f ? 'new' : parts.length ? 'change' : 'same',
      said: !f ? `New: ${t.manufacturer === 'Generic' ? t.model : `${t.manufacturer} ${t.model}`}, ${mode?.name ?? ''}, universe ${universe} at ${address}${groups?.length ? `, in ${groups.join(', ')}` : ''}${PAPER_FIELDS.filter((k) => r.paper?.[k]).map((k) => `, ${k} ${r.paper![k]}`).join('')}` : parts.length ? parts.join(', ').replace(/^./, (c) => c.toUpperCase()) : 'As it is',
      ...(modeWarn ? { warn: modeWarn } : {}),
      fixture: f?.id, typeId: t.id, mode: mode?.name, universe, address, groups, ...(f && r.name && r.name !== f.name ? { rename: r.name } : {}), ...(r.paper ? { paper: r.paper } : {}),
    });
  }
  // two lights on the same channels, once everything is where the file puts it: said on the row
  const spans = [...where].map(([id, w]) => ({ id, name: w.name, s: spansOf(w, w.mode) }));
  items.forEach((it, i) => {
    const me = spans.find((x) => x.id === keyOf.get(i));
    if (!me) return;
    const hit = spans.find((o) => o !== me && o.s.some((a) => me.s.some((b) => a.universe === b.universe && a.at < b.at + b.count && b.at < a.at + a.count)));
    if (hit) it.warn = [it.warn, `shares channels with ${hit.name}`].filter(Boolean).join('; ');
  });
  return items;
}
