// Another show while this one lights the stage: it took the room dark in one click, with no question.
import { app } from '../app.svelte';
import { ui } from './ui.svelte';

// true: go on and open it (blind if that was picked: the lights keep the look they have)
export async function leaveStage(): Promise<boolean> {
  const playing = app.output === 'live' && app.bridges.some((b) => b.state === 'ready')
    && (app.timeline.playing || Object.keys(app.engine.programmer).length > 0 || app.show.cueLists.some((l) => { const s = app.engine.status(l.id); return s.running && !s.releasing; }) || app.engine.liveEffects().length > 0);
  if (!playing) return true;
  const how = await ui.choose('This show is on stage', `"${app.show.meta.name}" lights the stage now. Open the other one blind, and the lights keep the look they have until you send it to the stage. Opened on stage, they go dark until you play something.`, 'Open it blind', 'On stage');
  if (how === 'ok') app.setOutput('blind');
  return how !== null;
}
