// What the fixture list's filter box asks for (R46-6). A light's place the ways people write it:
// "2.17", "2/17", "2:17", "u2 17", "U2 · 17" (the list's own chip) are universe 2 from channel 17,
// "u2" everything on universe 2, a bare "17" whatever sits on channel 17 of any universe, "#17"
// light number 17 (the number the console goes by). Anything else is text: name, type or group.
export type FixtureQuery =
  | { kind: 'all' }
  | { kind: 'address'; universe?: number; address: number }
  | { kind: 'universe'; universe: number }
  | { kind: 'number'; num: number }
  | { kind: 'text'; text: string };

export function parseFixtureQuery(raw: string): FixtureQuery {
  const q = raw.trim().toLowerCase();
  if (!q) return { kind: 'all' };
  let m = /^#\s*(\d+)$/.exec(q);
  if (m) return { kind: 'number', num: +m[1] };
  if (/^\d+$/.test(q)) return { kind: 'address', address: +q };
  m = /^u\s*(\d+)$/.exec(q);
  if (m) return { kind: 'universe', universe: +m[1] };
  m = /^(?:u\s*)?(\d+)\s*(?:[./:·]|\s)\s*(\d+)$/.exec(q);
  if (m) return { kind: 'address', universe: +m[1], address: +m[2] };
  return { kind: 'text', text: q };
}

// Does a light (at `address`, `width` channels wide) match? `words`: its name, type and groups.
export function fixtureMatches(q: FixtureQuery, f: { universe: number; address: number; num?: number }, width: number, words: () => string): boolean {
  switch (q.kind) {
    case 'all': return true;
    case 'number': return f.num === q.num;
    case 'universe': return f.universe === q.universe;
    case 'address': return (q.universe === undefined || f.universe === q.universe) && f.address <= q.address && q.address < f.address + Math.max(1, width);
    case 'text': return words().toLowerCase().includes(q.text);
  }
}
