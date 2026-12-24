// A colour in words, for anybody who can't tell it by sight (colour blind, a screen reader, the
// High Contrast theme that drops every background). The nearest of the swatch names a new show
// starts with ("amber", "deep blue", "warm white"), or a pale one of them when the colour is washed
// out towards white. Brightness is the intensity's job, so a dim red is still "red"; only a colour
// that's all but black is said as dark. One helper for the swatches, the colour wheel, the cue
// sheet, the cue cards and "Lights in this cue".
import type { Color } from './types';

// (the same names and colours as the swatches, content/presets.ts)
const NAMED: [string, string][] = [
  ['red', '#ff0000'], ['orange', '#ff7300'], ['amber', '#ffa61a'], ['yellow', '#ffe600'], ['green', '#00ff00'],
  ['cyan', '#00ffff'], ['blue', '#0000ff'], ['deep blue', '#1a0099'], ['purple', '#9900ff'], ['magenta', '#ff00ff'],
  ['pink', '#ff4d99'], ['warm white', '#ffbf73'], ['white', '#ffffff'], ['cool white', '#d6e6ff'],
];
const WHITES = new Set(['warm white', 'white', 'cool white']);

const hex = (h: string): Color => { const n = parseInt(h.slice(1), 16); return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 }; };
// at full brightness (the intensity says how bright, not the colour)
const lift = (c: Color): Color => { const m = Math.max(c.r, c.g, c.b); return m > 0 ? { r: c.r / m, g: c.g / m, b: c.b / m } : c; };
// CIE Lab (D65): distances there are about what an eye sees as different
function lab(c: Color): [number, number, number] {
  const lin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const r = lin(c.r), g = lin(c.g), b = lin(c.b);
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, y = r * 0.2126 + g * 0.7152 + b * 0.0722, z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
// every name, and a pale one (half way to white) of each colour that isn't a white
const REFS: { name: string; lab: [number, number, number] }[] = NAMED.flatMap(([name, h]) => {
  const c = lift(hex(h)), out = [{ name, lab: lab(c) }];
  if (!WHITES.has(name)) out.push({ name: `pale ${name}`, lab: lab({ r: (c.r + 1) / 2, g: (c.g + 1) / 2, b: (c.b + 1) / 2 }) });
  return out;
});

// "amber", "pale blue", "dark red"; "black" for no light at all
export function colourName(c: Color | undefined | null): string {
  if (!c) return '';
  const max = Math.max(c.r, c.g, c.b);
  if (max < 0.03) return 'black';
  const l = lab(lift(c));
  let best = REFS[0], d = Infinity;
  for (const r of REFS) { const e = (r.lab[0] - l[0]) ** 2 + (r.lab[1] - l[1]) ** 2 + (r.lab[2] - l[2]) ** 2; if (e < d) { d = e; best = r; } }
  return max < 0.25 ? `dark ${best.name}` : best.name;
}

// The same, starting with a capital: a label or a line of its own
export const ColourName = (c: Color | undefined | null) => { const s = colourName(c); return s ? s[0].toUpperCase() + s.slice(1) : s; };

// For the wheel and anything that wants the numbers too: "Amber (red 100 %, green 65 %, blue 10 %)"
export const colourSaid = (c: Color | undefined | null) => c ? `${ColourName(c)} (red ${Math.round(c.r * 100)} %, green ${Math.round(c.g * 100)} %, blue ${Math.round(c.b * 100)} %)` : 'none';

// Several lights' colours in one go: "amber" when they agree, "amber, blue and 2 more" when not
export function coloursSaid(cs: (Color | undefined | null)[]): string {
  const names = [...new Set(cs.map(colourName).filter(Boolean))];
  if (names.length <= 1) return names[0] ?? '';
  if (names.length <= 3) return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

// A light's colour as a cue keeps it: a colour, or a preset by its name ("Night (deep blue)": a
// preset called something else says its colour too; "Amber" alone when the name says it already)
export function colourWords(c: unknown, presets: readonly { id: string; name: string; values: { color?: unknown } }[] = []): string {
  if (!c || typeof c !== 'object') return '';
  if ('preset' in c) {
    const p = presets.find((x) => x.id === (c as { preset: string }).preset);
    if (!p) return 'a colour preset';
    const n = p.values.color && typeof p.values.color === 'object' && 'r' in p.values.color ? colourName(p.values.color as Color) : '';
    if (!n) return p.name;
    return p.name.toLowerCase() === n ? n : `${p.name} (${n})`;
  }
  return 'r' in c ? colourName(c as Color) : '';
}

// A whole look's colours, for a cue card: "deep blue", "mostly amber", "red, blue and green"
export function colourMix(cs: (Color | undefined | null)[]): string {
  const n = new Map<string, number>();
  for (const c of cs) { const w = colourName(c); if (w && w !== 'black') n.set(w, (n.get(w) ?? 0) + 1); }
  if (!n.size) return '';
  const by = [...n].sort((a, b) => b[1] - a[1]), all = by.reduce((a, [, k]) => a + k, 0);
  if (by.length === 1) return by[0][0];
  if (by[0][1] / all >= 0.6) return `mostly ${by[0][0]}`;
  const names = by.map(([w]) => w);
  return names.length <= 3 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}
