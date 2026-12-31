import { pinHash } from '../model/pin';
import { type Page, type Values, type Widget } from '../model/types';
import { listRisk } from '../model/safety';
import { machines } from '../ui/risk';
import { buskingPages, isMachineList } from '../content/busking';
import { dutyOf } from '../model/fogDuty';
import { groupFlash } from '../model/values';
import { levelOf } from '../engine/flashLimit';
import { ui } from '../ui/ui.svelte';
import { untrack } from 'svelte';
import type { BurstAttr } from '../model/timeline';
import type { TimedHold } from '../engine/engine';
import type { app as theApp } from '../app.svelte';

type App = typeof theApp;

export const GROUP_FLASH_MAX = 30;         // seconds a held flash button stays on at most
export const HOLD_MS = 400;          // how long a "hold to fire" button wants holding
export const MAX_FOG = 60;          // and a fog button, whatever its own maximum says
const fmtPer = (s: number) => (s % 60 ? `${s} s` : `${s / 60} min`);
const fmtWait = (s: number) => (s < 60 ? `${Math.ceil(s)} s` : `${Math.floor(s / 60)}:${String(Math.ceil(s % 60)).padStart(2, '0')}`);

// A show without a page of its own gets the generated one, built once per change of the show:
// through the show's proxies that's ~100 ms on the big demo, and the phone remote reads `pages`
// (and `livePage`) several times a tick. Built on every read, a phone on the demo froze the laptop.
export function pages(app: App): Page[] {
  if (app.show.pages.length) return app.show.pages;
  const show = app.show, rev = app.rev, go = app.goList, c = app.generated;
  if (c && c.show === show && c.rev === rev && c.go === go) return c.pages;
  const pages = untrack(() => buskingPages(show, go));
  app.generated = { show, rev, go, pages };
  return pages;
}

// A locked live page is the service mode for the whole show: only playing, nothing that edits
// or leaves it (other pages can still be played, they're locked too).
// Pages first: with nothing locked this never reads the view, so switching views doesn't rebuild Live's GO strip.
export function locked(app: App) { return app.show.pages.some((p) => p.locked) && app.view === 'live'; }

// Lock (or unlock) every page for the service; locking also leaves Edit mode, whoever asks.
// Not an undo step: Ctrl+Z never locks or unlocks (after unlocking, it locked the page again
// instead of taking back what was done); every step Undo restores keeps the lock as it is now.
export function lockShow(app: App, on: boolean) {
  app.checkpoint();                       // (what came before is its own step)
  const pages = ownPages(app);
  for (const p of pages) p.locked = on;
  if (on) {
    app.editPage = false; app.show.settings.lockPage = pages.some((p) => p.id === app.page) ? app.page : pages[0].id;
    if (livePage(app)?.go === false) app.autoGo = 0;      // a staff page: its looks stay as tapped
  }
  else { if (app.show.settings.lockPage && pages.some((p) => p.id === app.show.settings.lockPage)) app.page = app.show.settings.lockPage; delete app.show.settings.lockPage; }
  app.keepOutput();
  quietSave(app);
}

// The show saved as it is now without making an undo step of the change (the lock)
export function quietSave(app: App) {
  const json = app.showJson();
  app.thread.showChanged(); app.thread.showJsonIs(json);
  if (json === app.lastSnap) return;
  app.lastSnap = json; app.rev++;
  app.persist(json);
}

// A forgotten PIN (or a show someone else locked): open the app with #unlock and confirm.
export async function unlockByLink(app: App) {
  if (!app.show.pages.some((p) => p.locked)) return;
  if (app.guest.refuse('safety')) return;
  if (!(await ui.confirm('Unlock this show?', 'For a forgotten PIN: the show is unlocked and its PIN removed. Lock it again (and set a new PIN) from the padlock in Live.', 'Unlock', false))) return;
  lockShow(app, false);
  delete app.show.settings.lockPin;
  ui.toast('Unlocked, the PIN is gone');
}

// Lock with a PIN: asks for it (empty: none), keeps it with the show, locks. False: cancelled.
export async function pinLock(app: App): Promise<boolean> {
  // (a guest's PIN would lock the house out of its own show, R32-4)
  if (app.guest.refuse('safety')) return false;
  // (the show keeps only the PIN's hash: it can't be shown again; empty keeps the one it has)
  const has = !!app.show.settings.lockPin;
  const pin = await ui.ask('Lock with a PIN', '', { label: 'PIN', ok: 'Lock', digits: true, empty: true,
    hint: has ? '3 to 8 digits. Empty: the PIN it has now.' : '3 to 8 digits. Empty: no PIN, holding the padlock unlocks.',
    check: (v) => (!v ? '' : /\D/.test(v) ? 'Digits only' : v.length < 3 || v.length > 8 ? 'A PIN is 3 to 8 digits' : ''),
    body: 'This page only, for playing: no other pages, no editing, no masters. Holding the padlock asks for the PIN.' });
  if (pin === null) return false;
  const p = pin.trim();
  if (p && !/^\d{3,8}$/.test(p)) { ui.toast('A PIN is 3 to 8 digits'); return false; }
  if (p) app.show.settings.lockPin = pinHash(p);
  lockShow(app, true);
  ui.toast(p || has ? 'Locked for the show. Hold the padlock and type the PIN to unlock.' : 'Locked for the show: only playing. Hold the padlock to unlock.', 4000);
  return true;
}

// The live page on screen: the locked one while locked, else the one picked.
export function livePage(app: App): Page | undefined {
  const all = pages(app), lp = locked(app) ? app.show.settings.lockPage : undefined;
  return (lp && all.find((p) => p.id === lp)) || all.find((p) => p.id === app.page) || all[0];
}

// Live's next or previous page (PageDown / PageUp, a Next page button, a pedal), round at the ends.
// Not while locked for the service: the page it was locked on is the only one then.
export function stepPage(app: App, by: 1 | -1): boolean {
  const ps = pages(app);
  if (locked(app)) { ui.toast('Locked for the show: this page only', 2500); return false; }
  if (ps.length < 2) return false;
  const i = Math.max(0, ps.findIndex((p) => p.id === app.page));
  app.page = ps[(i + by + ps.length) % ps.length].id;
  return true;
}

// The generated page becomes a real one the moment you edit it.
export function ownPages(app: App) {
  if (!app.show.pages.length) { app.show.pages.push(...buskingPages(app.show, app.goList)); if (!app.show.pages.some((p) => p.id === app.page)) app.page = app.show.pages[0].id; }
  return app.show.pages;
}

// On a page locked for the service the masters are out of reach: a slip of the thumb mustn't take
// the room dark or stop the show (Blackout: holding the one at the top).
export function lockedOut(app: App, w: Widget) {
  // (every level fader alike: an effect's went on working while a list's was greyed; one that whoever
  // locked it ticked "Works while locked" stays in reach: the house lights for the video, review 28)
  return locked(app) && ((w.type === 'fader' && !w.whileLocked && (w.target === 'grand' || w.target === 'list' || w.target === 'bpm' || w.target === 'fxSpeed' || w.target === 'fxSize' || w.target === 'effect' || w.target === 'group' || w.target === 'haze'))
    || (w.type === 'special' && (w.do === 'fadeOut' || w.do === 'releaseAll' || w.do === 'tap' || w.do === 'one' || w.do === 'blackout')));
}

// `at`: when it was pressed (the event's own time, ms on the performance.now() clock), for Tap
export function fireWidget(app: App, w: Widget, down: boolean, instant = false, at?: number) {
  if (!w.hold || instant || lockedOut(app, w)) return fireNow(app, w, down, at);
  const was = app.holding.get(w.id);
  if (down) {
    if (was) return;                                   // (a key's repeat, a second finger)
    app.holding.set(w.id, setTimeout(() => { app.holding.set(w.id, 'fired'); fireNow(app, w, true); }, HOLD_MS));
    return;
  }
  app.holding.delete(w.id);
  if (was === 'fired') return fireNow(app, w, false);
  if (was) { clearTimeout(was); ui.toast(`${w.label || 'This button'}: hold it a moment to fire`, 2000); }
}

export function fireNow(app: App, w: Widget, down: boolean, at?: number) {
  if (down && (w.type === 'cue' || (w.type === 'list' && w.action !== 'release' && w.action !== 'select'))) app.handPress++;
  if (lockedOut(app, w)) {
    if (down) ui.toast(w.type === 'special' && w.do === 'blackout' ? 'Locked for the show: hold Blackout at the top' : 'Locked for the show: this one is out of reach until you unlock', 2500);
    return;
  }
  // a machine's shot that won't come out: it plays (the stage shows it), and says why (blind:
  // nothing goes out; safe: confetti, flames, sparks and CO2 wait for arming; bubbles just blow)
  if (down && w.type === 'list' && (!app.sfxArmed || app.output !== 'live')) {
    const l = app.show.cueLists.find((x) => x.id === w.list);
    const gated = !!l && isMachineList(l, app.isMachineFx) && (listRisk(app.show, l.id, machines(app.show)) === 'hazard' || listRisk(app.show, l.id, machines(app.show)) === 'once');
    if (l && app.output !== 'live' && isMachineList(l, app.isMachineFx)) ui.toast(`${l.name}: blind, so nothing goes out (the stage here shows it).`, 5000);
    else if (gated) ui.toast(`${l!.name}: the machines are safe, so nothing fires (the stage here shows it). Hold Arm at the top to arm them.`, 5000);
  }
  switch (w.type) {
    case 'list': {
      if (w.action === 'flash') { const list = w.list; app.engine.flash(list, down); capHold(app, w.id, down, () => app.engine.flash(list, false)); app.holdToSong(w.id, down, `list:${list}`, { do: 'flash', list, seconds: 1 }, at); return; }
      if (!down) return;
      if (w.action === 'select') { app.chooseLiveList(w.list); return; }
      if (w.action === 'go') app.go(w.list, 'go', at);                       // (the double-press guard: tiles, pads, phones)
      else if (w.action === 'back') app.back(w.list);
      else if (w.action === 'toggle') { app.keepMoment(); if (!app.engine.isOn(w.list)) { app.played(w.list); app.followSel = true; } app.engine.toggle(w.list); app.pressToSong(`list:${w.list}`, { do: app.engine.isOn(w.list) ? 'start' : 'release', list: w.list }, at); }   // (switching one off isn't a look going up)
      else if (w.action === 'release') { app.keepMoment(); app.engine.release(w.list); app.pressToSong(`list:${w.list}`, { do: 'release', list: w.list }, at); }
      else if (w.action === 'solo') {
        app.keepMoment();
        app.played(w.list);
        for (const l of app.show.cueLists) if (l.id !== w.list && (l.priority ?? 'normal') !== 'high' && app.engine.isOn(l.id)) { app.engine.release(l.id); app.pressToSong(`list:${l.id}`, { do: 'release', list: l.id }, at); }
        app.engine.start(w.list);
        app.pressToSong(`list:${w.list}`, { do: 'start', list: w.list }, at);
        app.followSel = true;
      }
      return;
    }
    case 'cue': {
      if (!down) return;
      const l = app.show.cueLists.find((x) => x.id === w.list);
      const i = l?.cues.findIndex((c) => c.id === w.cue) ?? -1;
      const st = app.engine.status(w.list);
      // the look that's already on (or fading in): a second tap leaves it alone, no restart, no jump
      // (but it does what any look tap does: ends a blackout, brings a faded-out master back)
      if (i < 0) return;
      if (st.running && !st.releasing && st.at === i) { if (app.armed) app.armed = null; if (app.blackout || app.fadedOut) app.played(); return; }
      // on the beat or the bar (R45-8): it waits for it, the tile says so; pressed again it doesn't wait
      if (app.lookOn > 0 && !app.firingArmed) {
        if (app.armed?.w.id === w.id) { app.armed = null; ui.toast('Not waiting for the beat after all', 2000); return; }
        app.armed = { w: $state.snapshot(w) as Widget, at: app.nextLookBeat() };
        return;
      }
      app.keepMoment();
      app.played(w.list);
      app.engine.jumpTo(w.list, i);
      app.pressToSong(`list:${w.list}`, { do: 'goto', list: w.list, cue: w.cue }, at);
      // (the picked card follows, as with GO: Update in Program went into a card picked earlier, the
      // tweak vanished from the stage and a look not playing got it, review 17)
      app.followSel = true;
      app.songTakesOver(w.list);
      app.holdAuto(w.list);
      return;
    }
    case 'effect':
      if (w.action === 'flash') { const fx = w.effect; app.flashEffect(fx, down); capHold(app, w.id, down, () => app.flashEffect(fx, false)); app.holdToSong(w.id, down, 'fx', { do: 'effect', effect: fx, on: true }, at); }
      // (on a take: app.toggleEffect records it, a bar while it's on)
      else if (down) app.onStage(() => { app.toggleEffect(w.effect); if (app.engine.liveEffects().includes(w.effect)) app.fromTile.add(w.effect); else app.fromTile.delete(w.effect); });
      return;
    case 'fog':
      if (down) fogOn(app, w.id, w.fixtures, w.level, w.max); else fogOff(app, w.id);
      app.holdToSong(w.id, down, 'special', { do: 'burst', attr: 'fog', seconds: 1 }, at);
      return;
    case 'group': {
      const g = app.show.groups.find((x) => x.id === w.group);
      if (!g) return;
      if (down) {
        holdOn(app, w.id, Object.fromEntries(g.fixtures.map((id) => [id, groupFlash(g, id, app.caps(id).cells, { intensity: w.level, ...(w.strobe ? { strobe: w.strobe } : {}), ...(w.white ? { color: { r: 1, g: 1, b: 1 } } : {}) })])));
        app.fogUntil = { ...app.fogUntil, [w.id]: performance.now() + GROUP_FLASH_MAX * 1000 };   // never stuck on
      } else fogOff(app, w.id);
      app.holdToSong(w.id, down, 'special', { do: 'flash', group: g.id, seconds: 1, ...(w.level !== undefined && w.level !== 1 ? { level: w.level } : {}), ...(w.strobe ? { strobe: w.strobe } : {}), ...(w.white ? { white: true as const } : {}) }, at);
      return;
    }
    case 'preset':
      // a colour or a position over what's playing, until it's tapped again (or Clear): the looks
      // go on underneath. Another one for the same lights takes its place.
      if (down) { app.onStage(() => app.tapPreset(w.preset, w.group)); app.takes.notRecorded('A colour or position tapped'); }
      return;
    case 'song':
      // the set list on stage: Play / pause, Next song, Next part, Hold this part (a tap, a key, a pedal)
      if (!down) return;
      if (w.do === 'next') app.nextSong(); else if (w.do === 'part') app.nextPart(); else if (w.do === 'hold') app.holdPart(); else if (w.do === 'play') app.songPlay();   // (a newer app's: nothing, R50-3)
      return;
    case 'special':
      // Blinder: every light full white while held. Drop: that, plus the strobes going and a fog
      // burst (fog with its usual hard maximum). Both let go on release, and never stay on.
      if (w.do === 'blinder' || w.do === 'drop') {
        const hit: BurstAttr = w.do === 'drop' ? 'strobe' : 'blinder';
        app.holdToSong(w.id, down, 'special', { do: 'burst', attr: hit, seconds: 1 }, at);
        if (!down) { fogOff(app, w.id); fogOff(app, `${w.id}:fog`); return; }
        const light = app.show.fixtures.filter((f) => { const c = app.caps(f.id); return !c.fog && (c.intensity || c.color || c.white || c.cct); });
        // Drop: the strobes strobe; a rig without any strobes the whole rig (a light with no strobe
        // channel blinks its level, see the engine)
        const own = w.do === 'drop' ? light.filter((f) => app.kinds[f.id] === 'strobe' || (app.caps(f.id).strobe && !app.caps(f.id).color)) : [];
        const strobes = w.do === 'drop' && !own.length ? light : own;
        holdOn(app, w.id, Object.fromEntries([
          ...light.map((f) => [f.id, { intensity: 1, color: { r: 1, g: 1, b: 1 }, strobe: 0 }]),
          ...strobes.map((f) => [f.id, { intensity: 1, ...(own.length ? {} : { color: { r: 1, g: 1, b: 1 } }), strobe: 0.85 }]),
        ]));
        app.fogUntil = { ...app.fogUntil, [w.id]: performance.now() + GROUP_FLASH_MAX * 1000 };
        // (the fog machines: a hazer goes on at its own level, R35-5)
        const fog = app.show.fixtures.filter((f) => app.caps(f.id).fog && !app.caps(f.id).hazer).map((f) => f.id);
        if (w.do === 'drop' && fog.length && !w.noFog) fogOn(app, `${w.id}:fog`, fog, 1, 10);
        return;
      }
      // Strobe (R45-12): the lights that are on now strobe in their own colours while held (the Drop's
      // strobe is white); the strobe limit holds it like any other flash
      if (w.do === 'strobe') {
        app.holdToSong(w.id, down, 'special', { do: 'flash', lit: true, strobe: 0.85, seconds: 1 }, at);
        if (!down) { fogOff(app, w.id); return; }
        const lit = app.show.fixtures.filter((f) => { const c = app.caps(f.id); return !c.fog && !app.isMachineFx(f.id) && (c.intensity || c.color || c.white) && levelOf(app.look[f.id] ?? {}) > 0.02; });
        holdOn(app, w.id, Object.fromEntries(lit.map((f) => [f.id, { strobe: 0.85 }])));
        app.fogUntil = { ...app.fogUntil, [w.id]: performance.now() + GROUP_FLASH_MAX * 1000 };
        return;
      }
      if (!down) return;
      // the autopilot, its energy, the haze for the night (R35-4, R35-5): a tap each, said
      if (w.do === 'autopilot') { void app.setAutopilot(!app.autopilot, false).then((m) => { if (m) ui.toast(m, 5000); }); return; }
      if (w.do === 'energy') { ui.toast(app.nextMood(), 3500); return; }
      if (w.do === 'haze') { const m = app.setHaze(!app.hazeOn); if (m) ui.toast(m, 4000); app.takes.notRecorded('Haze on or off'); return; }
      if (w.do === 'blackout') app.pressBlackout(at);       // (on a take: pressBlackout records it, wherever it's pressed)
      else if (w.do === 'fadeOut') app.pressFadeOut(w.seconds ?? 5, at);
      else if (w.do === 'releaseAll') app.onStage(() => { app.releaseAll(); if (app.onlyTapped) app.programmer = {}; });   // (the colours tapped on Live too)
      else if (w.do === 'tap') app.tap(at !== undefined ? at / 1000 : undefined);   // (when it was pressed: a busy page handles it late)
      else if (w.do === 'one') app.setOne(at !== undefined ? at / 1000 : undefined);
      else if (w.do === 'nextPage' || w.do === 'prevPage') stepPage(app, w.do === 'nextPage' ? 1 : -1);
      else if (w.do === 'stopEffects') {
        // everything stops moving: the ones started by hand, and the ones the cues on stage run
        // (their looks stay; the next cue brings its own effects again), said so
        app.stopAllEffects();
        const fromCues = app.engine.muteCueEffects();
        // (on a take, R49-2/R49-3: the bars end there, the looks' own effects stopped as by their keys)
        for (const id of fromCues) app.pressToSong('fx', { do: 'effect', effect: id, on: false, hand: true }, at);
        if (fromCues.length) {
          const names = fromCues.map((id) => app.show.effects.find((e) => e.id === id)?.name).filter(Boolean);
          ui.toast(`Stopped, ${names.join(', ')} too (${names.length > 1 ? 'they come' : 'it comes'} back with the next cue that runs ${names.length > 1 ? 'them' : 'it'})`, 5000);
        }
      }
      return;
  }
}

export function consoleLevel(app: App, to: string): number {
  const [k, id] = to.split(/:(.*)/s);
  if (k === 'grand') return app.grandMaster;
  if (k === 'list') { const s = app.engine.status(id); return s.running && !s.releasing ? s.master : 0; }
  if (k === 'group') return app.groupMasters[id] ?? 1;
  return app.look[id]?.intensity ?? 0;
}

// A console fader by what it moves ('grand', 'list:<id>', 'group:<id>', 'light:<id>')
export function consoleFader(app: App, to: string, v: number) {
  v = Math.max(0, Math.min(1, v));
  const [k, id] = to.split(/:(.*)/s);
  if (k === 'grand') app.grandMaster = v;
  else if (k === 'list' && app.show.cueLists.some((l) => l.id === id)) {
    const was = app.engine.status(id);
    app.playbackFader(id, v);
    // (started from a controller: said when it would fire machines that aren't armed)
    if (v > 0.03 && (!was.running || was.releasing)) { const n = app.safeNote(id); if (n) ui.toast(`${app.show.cueLists.find((l) => l.id === id)?.name}${n}`, 3000); }
  }
  else if (k === 'group' && app.show.groups.some((g) => g.id === id)) app.groupMasters = { ...app.groupMasters, [id]: v };
  else if (k === 'light' && app.show.fixtures.some((f) => f.id === id)) app.setLevelOf([id], v);
}

export function setFader(app: App, w: Widget, v: number) {
  if (w.type !== 'fader' || lockedOut(app, w)) return;
  if (w.target === 'effect') app.markDirty();
  v = Math.max(0, Math.min(1, v));
  if (w.target === 'grand') app.grandMaster = v;
  // (the tempo goes to the output thread as it is, not in the show; saved, but no undo step, R35-6)
  else if (w.target === 'bpm') { app.setLiveTempo(40 + v * 160, false); app.takes.tempo(); }
  // (the middle as made; a quarter to four times as fast, nothing to twice as big; near the middle it
  // snaps to it, a fader's centre detent. FX speed in doublings, 1/4, 1/2, 1, 2, 4, so tempo effects
  // stay on the beat (R41-3); one made free goes anywhere, off the beat)
  else if (w.target === 'fxSpeed') app.fxSpeed = Math.abs(v - 0.5) < 0.03 ? 1 : w.free ? 4 ** (2 * v - 1) : 2 ** Math.round(4 * v - 2);
  else if (w.target === 'fxSize') app.fxSize = Math.abs(v - 0.5) < 0.03 ? 1 : 2 * v;
  // (a list's fader works as the console's: up from 0 starts the list, down to 0 lets it go)
  else if (w.target === 'list' && w.ref) consoleFader(app, `list:${w.ref}`, v);
  else if (w.target === 'effect') { const fx = app.show.effects.find((e) => e.id === w.ref); if (fx) fx.params = { ...fx.params, level: v }; }
  else if (w.target === 'group' && w.ref) app.groupMasters = { ...app.groupMasters, [w.ref]: v };
  // (the haze for the night: the fader's whole travel is up to the limit)
  else if (w.target === 'haze') app.setHazeLevel(v * app.hazeMax);
}

// (`times`: a song item's hold, on from one engine moment to another: the engines put it on by time,
// engine.timedLive, R58-F1)
export function holdOn(app: App, widget: string, values: Record<string, Values>, times?: { from: number; until: number }) {
  app.holds.delete(widget);
  app.holds.set(widget, values);
  if (times) app.holdTimes.set(widget, times); else app.holdTimes.delete(widget);
  rebuildLive(app);
}

export function holdOff(app: App, widget: string) { if (app.holds.delete(widget)) { app.holdTimes.delete(widget); rebuildLive(app); } }

export function rebuildLive(app: App) {
  const live: Record<string, Values> = {}, timed: TimedHold[] = [];
  for (const [w, v] of app.holds) {
    const t = app.holdTimes.get(w);
    if (t) { timed.push({ key: w, from: t.from, until: t.until, values: v }); continue; }
    for (const [id, x] of Object.entries(v)) live[id] = { ...live[id], ...x };
  }
  app.live = live;
  if (timed.length || app.timedLive.length) app.timedLive = timed;
}

export function capHold(app: App, id: string, down: boolean, letGo: () => void) {
  if (down) { app.capped.set(id, letGo); app.fogUntil = { ...app.fogUntil, [id]: performance.now() + GROUP_FLASH_MAX * 1000 }; }
  else { app.capped.delete(id); fogOff(app, id); }
}

export function expire(app: App, id: string) {
  const letGo = app.capped.get(id);
  app.capped.delete(id);
  letGo?.();
  fogOff(app, id);
}

// Fog: on while held (or for a burst), never longer than the widget's hard maximum.
export function fogOn(app: App, widget: string, fixtures: string[], level: number, maxSeconds: number) {
  // (a time that isn't a number would never come: such a button fogs 10 s)
  let secs = Math.max(0.5, Math.min(MAX_FOG, Number.isFinite(maxSeconds) ? maxSeconds : 10));
  // the machines' share of the time (show settings, 30 s in 5 min unless set): a press over it is
  // held back or cut short, and says so (the duty counts every press, review 26). The count is the
  // engine's, from the wire: a look's or a fog timer's fog has used the same share (R41-5)
  // (a hazer isn't counted: its limit is how thick, not how long, R35-5)
  const machines = fixtures.filter((id) => app.caps(id).fog && !app.caps(id).hazer), d = dutyOf(app.show.settings.fogDuty), now = performance.now();
  if (machines.length && d) {
    const a = app.engine.fogLedger.allow(machines, app.engine.now() * 1000, secs, d);
    if (a.secs <= 0) {
      app.fogRest = { ...app.fogRest, [widget.replace(/:fog$/, '')]: now + a.again * 1000 };
      if (now - app.fogSaid > 3000) { app.fogSaid = now; ui.toast(`Fog holds back: ${d.on} s in ${fmtPer(d.per)} is its limit. Again in ${fmtWait(a.again)}`, 4000); }
      return;
    }
    if (a.secs < secs - 0.05 && now - app.fogSaid > 3000) { app.fogSaid = now; ui.toast(`Fog for ${a.secs.toFixed(1)} s only: ${d.on} s in ${fmtPer(d.per)} is its limit`, 3500); }
    secs = a.secs;
    app.fogBy.set(widget, machines);
  }
  // (a hazer held up: at most the haze limit, however thick the button asks)
  holdOn(app, widget, Object.fromEntries(fixtures.map((id) => [id, app.caps(id).hazer ? { haze: Math.min(level, app.hazeMax) } : app.caps(id).fog ? { fog: level, haze: level } : { intensity: level }])));
  app.fogUntil = { ...app.fogUntil, [widget]: now + secs * 1000 };
}

export function fogBurst(app: App, w: Widget & { type: 'fog' }) { fogOn(app, w.id, w.fixtures, w.level, Math.min(w.burst, w.max)); }

export function fogOff(app: App, widget: string) {
  const m = app.fogBy.get(widget);
  if (m) app.fogBy.delete(widget);
  holdOff(app, widget);
  const { [widget]: _gone, ...rest } = app.fogUntil;
  app.fogUntil = rest;
}
