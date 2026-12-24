// Scenes and acts of a play: a cue can start one (`cue.scene`, a name). The headings in the cue list,
// on Live and on the cue sheet, and "goto scene 4" / Ctrl+K finding them.
import type { CueList } from './types';

export interface SceneMark { at: number; name: string }

// The scenes of a list, in list order: where each starts and its name.
export function scenesOf(list: CueList): SceneMark[] {
  const out: SceneMark[] = [];
  list.cues.forEach((c, i) => { if (c.scene) out.push({ at: i, name: c.scene }); });
  return out;
}

// The scene a cue is in (the last one that started at or before it), or undefined.
export function sceneAt(list: CueList, i: number): SceneMark | undefined {
  for (let k = Math.min(i, list.cues.length - 1); k >= 0; k--) { const s = list.cues[k]?.scene; if (s) return { at: k, name: s }; }
  return undefined;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A scene by what was asked: "4" is the one called Scene 4 (or "4. The forest", "Sc 4"), else the
// fourth heading; words find the first scene whose name has them ("forest", "act 2").
export function findScene(list: CueList, q: string): SceneMark | undefined {
  const all = scenesOf(list), t = q.trim().toLowerCase();
  if (!t || !all.length) return undefined;
  if (/^\d+(\.\d+)?$/.test(t)) {
    const byName = all.find((s) => new RegExp(`^(?:scene|sc\\.?)\\s*${esc(t)}(?!\\d|\\.\\d)`, 'i').test(s.name) || new RegExp(`^${esc(t)}(?!\\d|\\.\\d)`).test(s.name))
      ?? all.find((s) => new RegExp(`\\b(?:scene|sc\\.?)\\s*${esc(t)}(?!\\d|\\.\\d)`, 'i').test(s.name));
    if (byName) return byName;
    const n = Number(t);
    return Number.isInteger(n) && n >= 1 && n <= all.length ? all[n - 1] : undefined;
  }
  return all.find((s) => s.name.toLowerCase() === t) ?? all.find((s) => s.name.toLowerCase().includes(t));
}
