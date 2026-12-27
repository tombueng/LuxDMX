// "Nothing lights up" (R32-11): what the app can see for itself, said as a checklist with a fix next to
// each thing that's wrong (Basics, its page "Nothing lights up"; linked from the connection banner and
// Check the patch). What only the room can tell (cables, the light's own menu) follows as plain steps.
import type { app as App } from '../app.svelte';
import { ui } from './ui.svelte';

export interface Check { id: string; ok: boolean; text: string; fix?: { label: string; run: () => unknown } }

type AppLike = typeof App;

export function darkChecks(app: AppLike): Check[] {
  const out: Check[] = [];
  const ready = app.bridges.filter((b) => b.state === 'ready');
  const closed = app.bridges.filter((b) => b.state !== 'ready');
  out.push(app.show.fixtures.length
    ? { id: 'patch', ok: true, text: `${app.show.fixtures.length} light${app.show.fixtures.length === 1 ? '' : 's'} in the patch` }
    : { id: 'patch', ok: false, text: 'No lights in the show yet: the app has nothing to send them', fix: { label: 'These are my lights', run: () => { app.view = 'program'; ui.modal = 'myLights'; } } });
  out.push(ready.length
    ? { id: 'box', ok: true, text: `Box connected: ${ready.map((b) => b.name || b.host).join(', ')}` }
    : closed.length
      ? { id: 'box', ok: false, text: `The box isn't connected (${closed.map((b) => b.name || b.host).join(', ')}). Its box page (a small window, or a tab on a tablet) has to stay open: it carries the DMX`, fix: { label: 'Connect', run: () => closed[0].open() } }
      : { id: 'box', ok: false, text: 'No box in this show yet', fix: { label: 'Find my box', run: () => { ui.basicsTab = 'box'; } } });
  if (app.handedOver) out.push({ id: 'out', ok: false, text: 'Handed over: this laptop sends nothing, another computer has the box', fix: { label: 'Take it back', run: () => app.takeBack() } });
  else out.push(app.output === 'live'
    ? { id: 'out', ok: true, text: 'On stage: what you do goes out' }
    : { id: 'out', ok: false, text: 'Blind: you see it here, the lights don\'t get it', fix: { label: 'Go on stage', run: () => app.askOnStage() } });
  out.push(app.blackout
    ? { id: 'master', ok: false, text: 'Blackout is on', fix: { label: 'Blackout off', run: () => app.setBlackout(false) } }
    : app.grandMaster < 0.05
      ? { id: 'master', ok: false, text: `The grand master is at ${Math.round(app.grandMaster * 100)} %`, fix: { label: 'Master to full', run: () => { app.grandMaster = 1; } } }
      : { id: 'master', ok: true, text: `Master at ${Math.round(app.grandMaster * 100)} %, no blackout` });
  // (a box plays only the universes its outputs are set to: lights on another one get nothing)
  if (ready.length) {
    const unis = [...new Set(app.show.fixtures.map((f) => f.universe))].sort((a, b) => a - b);
    const lost = unis.filter((u) => !ready.some((b) => b.reaches(u)));
    if (lost.length) out.push({ id: 'uni', ok: false, text: `No box plays universe ${lost.join(', ')}: set one of the box's DMX outputs to it (in the box's settings), or move those lights` });
    else if (unis.length) out.push({ id: 'uni', ok: true, text: `The box plays universe${unis.length > 1 ? 's' : ''} ${unis.join(', ')}` });
  }
  return out;
}
