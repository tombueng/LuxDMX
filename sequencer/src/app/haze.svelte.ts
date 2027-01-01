// Haze for the night (R35-5, model/haze.ts), moved out of app.svelte.ts (R37-11): the hazers at the
// show's level while it's on, as long as nobody switches it off. The app keeps its state and a
// one-line method for each.
import { HAZE_FAN, hazeRoomOf } from '../model/haze';
import type { Engine } from '../engine/engine';
import type { app as theApp } from '../app.svelte';

type App = typeof theApp;

// the engine's haze input (Engine.haze): the hazers, the level, the fan (`was` again when it's the same)
export function hazeInput(app: App, was: Engine['haze']): NonNullable<Engine['haze']> {
  const ids = app.hazerIds, level = app.hazeLevel, r = hazeRoomOf(app.show.settings.haze), from = app.hazeFrom;
  const room = r && Number.isFinite(from) ? { ...r, from } : undefined;
  if (was && was.level === level && was.fan === HAZE_FAN && was.ids.length === ids.length && was.ids.every((x, i) => x === ids[i])
    && was.room?.on === room?.on && was.room?.per === room?.per && was.room?.from === room?.from) return was;
  return { ids: [...ids], level, fan: HAZE_FAN, ...(room ? { room } : {}) };
}

export function setHaze(app: App, on: boolean): string {
  if (on && !app.hazers.length) return 'No hazer in this show (a fog machine fogs from its Fog button)';
  if (on === app.hazeOn) return '';
  app.hazeOn = on;
  if (!on) return 'Haze off';
  const pct = Math.round(app.hazeLevel * 100);
  return app.output !== 'live' ? `Haze at ${pct} %: blind, so nothing goes out yet (the stage here shows it)`
    : app.blackout ? `Haze at ${pct} %, once Blackout is off` : roomSaid(app, pct);
}
function roomSaid(app: App, pct: number) {
  const r = hazeRoomOf(app.show.settings.haze);
  return r ? `Haze at ${pct} %, ${r.on} s every ${r.per % 60 ? `${r.per} s` : `${r.per / 60} min`} (a small room: Ctrl+K "haze" to change it)` : `Haze at ${pct} %, all night until you switch it off`;
}

export function setHazeLevel(app: App, v: number) {
  const lv = Math.round(Math.max(0, Math.min(app.hazeMax, v)) * 100) / 100;
  if (lv === app.hazeLevel) return;
  app.show.settings.haze = { ...app.show.settings.haze, level: lv };
  app.thread.showChanged();
  app.liveHaze = lv;
  clearTimeout(app.liveBpmTimer);
  app.liveBpmTimer = setTimeout(() => app.keepLiveTempo(), 350);
}

// Held off on the live layer until a cue that fogs one of them comes on (not in the programmer: a
// later haze cue still hazes, and a Record doesn't write "hazer off" into whatever cue it makes).
export function stopHaze(app: App) {
  const ids = app.hazing;
  app.holdOn('haze-stop', Object.fromEntries(ids.map((id) => [id, { fog: 0, haze: 0 }])));
  app.hazeStopped = ids;
  app.hazeStopAt = Object.fromEntries(app.show.cueLists.map((l) => [l.id, app.engine.status(l.id).cue]));
}

export function letHazeGo(app: App) { app.holdOff('haze-stop'); app.hazeStopAt = null; }

export function hazeNext(app: App) {
  for (const l of app.show.cueLists) {
    const cue = app.status[l.id]?.cue ?? '';
    if (!app.hazeStopAt || cue === app.hazeStopAt[l.id]) continue;
    app.hazeStopAt[l.id] = cue;
    const c = cue ? l.cues.find((x) => x.id === cue) : undefined;
    if (c && app.hazeStopped.some((id) => [c.values[id]?.fog, c.values[id]?.haze].some((v) => typeof v === 'number' && v > 0))) { app.letHazeGo(); return; }
  }
}
