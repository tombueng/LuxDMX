// Another show while this one lights the stage: it took the room dark in one click, with no question.
import { app } from '../app.svelte';
import { ui } from './ui.svelte';

// the show lights the stage now: on stage, a box connected, something playing or held
export function stageLit(): boolean {
  return app.output === 'live' && app.bridges.some((b) => b.state === 'ready')
    && (app.timeline.playing || Object.keys(app.engine.programmer).length > 0 || app.show.cueLists.some((l) => { const s = app.engine.status(l.id); return s.running && !s.releasing; }) || app.engine.liveEffects().length > 0);
}

// true: go on and open it (blind if that was picked: the lights keep the look they have)
export async function leaveStage(): Promise<boolean> {
  if (!stageLit()) return true;
  const how = await ui.choose('This show is on stage', `"${app.show.meta.name}" lights the stage now. Open the other one blind, and the lights keep the look they have until you send it to the stage. Opened on stage, they go dark until you play something.`, 'Open it blind', 'On stage');
  if (how === 'ok') app.setOutput('blind');
  return how !== null;
}

// Another venue while the show lights the stage: every light would jump to the new addresses at once,
// and whatever hangs on them tonight would get our looks (R27-10). Asked: pick it blind (the stage
// keeps the look it has; Blind's own "send to the stage" goes on when it's time), or on stage now.
// true: go on.
export async function venueOnStage(name: string): Promise<boolean> {
  if (!stageLit()) return true;
  const how = await ui.choose(`Go to ${name} while the show is on stage?`, `The lights are playing now. Picked on stage, every light goes to its address at ${name} at once, and whatever hangs on those addresses tonight gets the looks. Picked blind, the stage keeps the look it has: check the patch, then go on stage when it's safe.`, 'Pick it blind', 'On stage now');
  if (how === 'ok') app.setOutput('blind');
  return how !== null;
}
