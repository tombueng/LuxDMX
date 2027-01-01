// "These are my lights" made into the open show (content/myRig.ts), with the standard presets and
// the starter looks for exactly these lights. What was open stays under Shows.
import { HAZE_ROOM } from '../model/haze';
import { app, newId } from '../app.svelte';
import { emptyShow } from '../model/format';
import { addStandardPresets } from '../content/presets';
import { aimsOf, djLooks, starterLooks } from '../content/looks';
import { caps as capsOf, kindOf, modeOf, typeMap } from '../model/library';
import { laserList, myRig, type Have } from '../content/myRig';
import type { StageSize } from '../stage3d/geometry';
import { quietRoom } from '../content/quiet';

// What it's for: 'band' looks to play for a band; 'dj' looks for a DJ (by energy, heads moving, chases,
// fades in beats, the DJ booth on the 3D stage, the strobe kept to half); 'play' for a play (a
// school's, a club's): an empty numbered list that runs as a play is the one GO plays, the looks are
// there to record from, and the 3D stage has no rock band or crowd
export type Purpose = 'band' | 'dj' | 'play';
// (a DJ show's lights flash at most 3 times a second, what photosensitivity guidance asks for, R41-2;
// changed under Find anything. A share of 20 flashes a second, engine/flashLimit.ts)
export const DJ_STROBE_MAX = 0.15;
export async function startMyRig(haves: Have[], size: Partial<StageSize>, name: string, purpose: Purpose | boolean = 'band'): Promise<number> {
  const play = purpose === true || purpose === 'play', dj = purpose === 'dj';
  const s = emptyShow(name.trim() || 'My show');
  for (const h of haves) if (h.type.source !== 'generic' && !s.fixtureTypes.some((t) => t.id === h.type.id)) s.fixtureTypes.push(JSON.parse(JSON.stringify(h.type)));
  s.settings.stageMoves = true;
  myRig(s, haves, size, newId);
  addStandardPresets(s);
  for (const [id, k] of [['pp-stage', 'stage'], ['pp-audience', 'crowd']] as const) {
    const p = s.presets.find((x) => x.id === id), at = aimsOf(s);
    if (p) for (const f of s.fixtures) { const a = at(f.id)?.[k]; if (a) p.perFixture = { ...p.perFixture, [f.id]: a }; }
  }
  const types = typeMap(s), byId = new Map(s.fixtures.map((f) => [f.id, f])), aim = aimsOf(s);
  const rigCaps = (id: string) => {
    const f = byId.get(id)!, m = modeOf(types.get(f.typeId), f.mode), c = capsOf(m), k = kindOf(m);
    return { color: c.color, position: c.position, cct: c.cct, aim: aim(id), cells: c.cells > 1, light: k !== 'fog' && k !== 'strobe' && k !== 'sfx' && k !== 'laser' && (c.intensity || c.color || c.white || c.cct) };
  };
  const { list, effects } = dj ? djLooks(s, rigCaps, newId, 'Looks') : starterLooks(s, rigCaps, newId, 'Looks');
  // (and the Autopilot first on its Live page: one tap and the looks follow the music, R35-4)
  // (a Small stage is a living room or a pub's corner: the Haze button hazes a while and waits, R61-7)
  if ((size.w ?? 6) <= 4) s.settings.haze = { ...(s.settings.haze ?? {}), room: { ...HAZE_ROOM } };
  if (dj) { s.settings.stage3d = { ...(s.settings.stage3d ?? {}), act: 'dj' }; s.settings.strobeMax = DJ_STROBE_MAX; s.settings.autopilot = true; }
  s.cueLists.push(list); s.effects.push(...effects);
  // (the lasers: a button of their own, never in a look, R35-1)
  const laser = laserList(s, newId);
  if (laser) s.cueLists.push(laser);
  const P = play ? { id: newId('l'), name: 'The play', cues: [], end: 'stop' as const, play: true, record: 'changes' as const } : undefined;
  if (P) { s.cueLists.unshift(P); s.settings.stage3d = { ...(s.settings.stage3d ?? {}), act: 'none' }; quietRoom(s); }
  await app.startShow(s);
  if (P) app.currentList = P.id;
  for (const t of s.fixtureTypes) app.remember(t);
  return list.cues.length;
}
