// "These are my lights" made into the open show (content/myRig.ts), with the standard presets and
// the starter looks for exactly these lights. What was open stays under Shows.
import { app, newId } from '../app.svelte';
import { emptyShow } from '../model/format';
import { addStandardPresets } from '../content/presets';
import { myRig, type Have } from '../content/myRig';
import type { StageSize } from '../stage3d/geometry';

export async function startMyRig(haves: Have[], size: Partial<StageSize>, name: string): Promise<number> {
  const s = emptyShow(name.trim() || 'My show');
  for (const h of haves) if (h.type.source !== 'generic' && !s.fixtureTypes.some((t) => t.id === h.type.id)) s.fixtureTypes.push(JSON.parse(JSON.stringify(h.type)));
  s.settings.stageMoves = true;
  myRig(s, haves, size, newId);
  addStandardPresets(s);
  await app.startShow(s);
  for (const t of s.fixtureTypes) app.remember(t);
  return app.makeStarterLooks();
}
