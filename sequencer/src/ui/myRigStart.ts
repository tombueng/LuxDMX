// "These are my lights" made into the open show (content/myRig.ts), with the standard presets and
// the starter looks for exactly these lights. What was open stays under Shows.
import { app, newId } from '../app.svelte';
import { emptyShow } from '../model/format';
import { addStandardPresets } from '../content/presets';
import { aimsOf, starterLooks } from '../content/looks';
import { caps as capsOf, kindOf, modeOf, typeMap } from '../model/library';
import { myRig, type Have } from '../content/myRig';
import type { StageSize } from '../stage3d/geometry';

export async function startMyRig(haves: Have[], size: Partial<StageSize>, name: string): Promise<number> {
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
  const { list, effects } = starterLooks(s, (id) => {
    const f = byId.get(id)!, m = modeOf(types.get(f.typeId), f.mode), c = capsOf(m), k = kindOf(m);
    return { color: c.color, position: c.position, cct: c.cct, aim: aim(id), light: k !== 'fog' && k !== 'strobe' && k !== 'sfx' && (c.intensity || c.color || c.white || c.cct) };
  }, newId, 'Looks');
  s.cueLists.push(list); s.effects.push(...effects);
  await app.startShow(s);
  for (const t of s.fixtureTypes) app.remember(t);
  return list.cues.length;
}
