// What the app opens on (GUIDE, "When the app opens"). A visit starts with the big demo show
// playing and a short intro over it, until there's a show of the person's own: then with that one
// (or with what they chose: always the demo, an empty show, whatever was open last). A
// reload opens what was open, and a show night (locked, or kept on stage) never gets another show.
import { leaveStage } from './leave';
import { app } from '../app.svelte';
import { ui } from './ui.svelte';
import { DEMO_SHOW, INTRO_SEEN, OPENED, OUTPUT_LOCKED_LIVE, START_WITH } from '../store/kept';
// (the demo's code and its song list are fetched only when the demo is wanted: a returning person
// with their own show doesn't need them at the start, R37-7)
const demoCode = () => import('./startDemo');

export async function opening() {
  // (the opening demo's song still to come: only when the demo nobody touched is open, songStillComing)
  if (OPENED.get()) { if (DEMO_SHOW.get() === app.showId && app.show.timeline && !app.show.timeline.audio) void demoCode().then((m) => m.songStillComing()); return; }
  OPENED.set(true);
  if (app.locked || OUTPUT_LOCKED_LIVE.get() || app.output === 'live') return;
  const how = START_WITH.get();
  if (how === 'last') return;
  if (how === 'empty') { if (!app.isBlank()) await app.newShow(); return; }
  if (how === 'mine') {
    // (the one open last when it's theirs, else the one they worked on last; the demo nobody changed isn't)
    if (app.showId !== DEMO_SHOW.get() && !app.isBlank()) return;
    const mine = app.shows.filter((s) => s.id !== DEMO_SHOW.get() && s.id !== app.showId && s.fixtures > 0).sort((a, b) => b.modified.localeCompare(a.modified))[0];
    if (mine) { await app.openShow(mine.id); return; }
  }
  // (asked for less motion: the demo's strobes, blinders and song don't start by themselves. The
  // welcome offers it instead, and says what it has, review 25)
  if (calm()) { ui.welcomeDemos = true; ui.modal = 'welcome'; return; }
  await playDemo(!INTRO_SEEN.get());
}
// the system asks for less motion (prefers-reduced-motion)
export const calm = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// The big demo show playing, with the intro over it (the first visit, or asked for in Shows). At
// once, its song joining when it's down; not at all once something was done meanwhile (R37-1/2)
export async function playDemo(intro: boolean, asked = false) {
  const was = DEMO_SHOW.get();
  // (nothing done meanwhile, while its code came down: else it doesn't start, as in openDemo, R37-1)
  const at = { id: app.showId, undo: app.canUndo, modal: ui.modal, boxes: app.bridges.length, out: app.output };
  const code = await demoCode();
  if (app.showId !== at.id || app.canUndo !== at.undo || ui.modal !== at.modal || app.bridges.length !== at.boxes || app.output !== at.out) return;
  if (!await code.openDemo(!intro, asked)) return;
  // (the one from last time, nobody changed it: it goes, rather than a new copy every visit)
  if (was && was !== app.showId && app.shows.some((s) => s.id === was)) await app.deleteShow(was);
  DEMO_SHOW.set(app.showId);
  if (intro) ui.intro = true;
}

// A show of one's own, from nothing: an empty stage and These are my lights (the intro's button, the
// top bar's chip, Add in the demo nobody changed: the first PARs went in among its 233 lights). The
// library is one click from there ("One by one from the library instead", R32-8)
export async function myOwnShow(how: 'myLights' | 'addFixtures' = 'myLights') {
  if (!await leaveStage()) return;
  ui.intro = false;
  await app.newShow();
  app.view = 'program';
  ui.stage3d = false;                     // (a few lights are easier to see from above)
  ui.modal = how;
}
export const inDemo = () => !!app.show.fixtures.length && DEMO_SHOW.get() === app.showId && !app.canUndo;
export async function addLights() {
  if (inDemo() && await ui.confirm('This is the demo show', 'Your own lights want a show of their own, with an empty stage. The demo stays under Shows. (No: they go in among the demo\'s lights.)', 'Start my own show', false)) return myOwnShow('myLights');
  // (a show with no lights yet: the wizard made for a first show, not the 2499-light library, R32-8)
  ui.modal = app.show.fixtures.length ? 'addFixtures' : 'myLights';
}
