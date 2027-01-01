// What a live control shows: its name, colour, symbol, the small line under the name, whether
// it's on, its fader value. Worked out in one place, so the live page and a phone used as a remote
// (which only ever gets these, never the show) draw the same tile.
import type { Preset, Widget } from '../model/types';
import { partials } from './partialLooks';
import { cueMarkOf, listMarkOf } from './risk';
import { clockOf, nextPlayed, songIndex, songName, songsOf } from '../model/timeline';
import { hazeRoomAt, hazeRoomOf } from '../model/haze';
import { partAfter, partsOf } from '../timeline/gig';
import type { app as theApp } from '../app.svelte';

type App = typeof theApp;

export interface Face {
  id: string;
  type: Widget['type'];
  label: string;
  color: string;
  glyph?: string;
  sub: string;                    // the small line under the name
  on: boolean;
  missing: boolean;               // its cue list, effect or group is gone
  inert?: boolean;                // a master on a page locked for the service: shown, not usable
  wide: boolean;
  holds: boolean;                 // acts while held (flash, fog, blinder): fires on press, lets go on release
  tap?: boolean;                  // Tap tempo: fires the moment it's pressed, with the press's own time
  key?: string;                   // the key and MIDI badge
  bar?: number;                   // 0..1 along the bottom: a list's fade, the fog time left
  fader?: { v: number; text: string };
  burst?: number;                 // fog: seconds of the burst button next to it
  fx?: { kind: string; params: Record<string, unknown>; bpm: number };   // an effect's preview
  risk?: 'once' | 'hazard' | 'winch' | 'pyro';  // it fires confetti (once), flames, sparks or CO2, or moves a winch (ui/risk.ts)
  safe?: boolean;                 // on, but the machines aren't armed: nothing fires (it lit up as if it did)
}

const GLYPH_LIST: Record<string, string> = { go: 'play', back: 'back', release: 'stop', flash: 'bolt', toggle: 'loop', solo: 'eye', select: 'note' };
const GLYPH_SPECIAL: Record<string, string> = { blackout: 'moon', releaseAll: 'stop', tap: 'note', one: 'note', stopEffects: 'stop', blinder: 'sun', drop: 'effect', fadeOut: 'fade', nextPage: 'right', prevPage: 'left', autopilot: 'loop', energy: 'effect', haze: 'fog', strobe: 'bolt' };
export const SPECIAL_NAME: Record<string, string> = { blackout: 'Blackout', releaseAll: 'Release all', tap: 'Tap', one: 'The 1', stopEffects: 'Stop effects', blinder: 'Blinder', drop: 'Drop', fadeOut: 'Fade out', nextPage: 'Next page', prevPage: 'Previous page', autopilot: 'Autopilot', energy: 'Energy', haze: 'Haze', strobe: 'Strobe' };
const ACTION: Record<string, string> = { go: 'GO', back: 'BACK', toggle: 'ON / OFF', flash: 'FLASH', release: 'RELEASE', solo: 'SOLO', select: 'SONG' };

export const holdsWhilePressed = (w: Widget) => (w.type === 'list' && w.action === 'flash') || (w.type === 'effect' && w.action === 'flash') || w.type === 'fog' || w.type === 'group'
  || (w.type === 'special' && (w.do === 'blinder' || w.do === 'drop' || w.do === 'strobe'));

// A fader's value, 0..1. `fresh`: this very moment (two quick key presses must add up), not the last frame's.
// FX speed as music (R41-3): x1 as made, x2, x4, half, quarter; a free one as a number
export function fxSpeedSaid(r: number): string {
  const said: Record<string, string> = { '0.25': 'quarter', '0.5': 'half', '1': 'x1', '2': 'x2', '4': 'x4' };
  return said[String(+r.toFixed(6))] ?? `x${+r.toFixed(1)}`;
}
export function faderValue(app: App, w: Widget, fresh = false): number {
  if (w.type !== 'fader') return 0;
  if (w.target === 'grand') return app.grandMaster;
  if (w.target === 'bpm') return (app.show.settings.bpm - 40) / 160;
  if (w.target === 'fxSpeed') return (Math.log(app.fxSpeed) / Math.log(4) + 1) / 2;
  if (w.target === 'fxSize') return app.fxSize / 2;
  if (w.target === 'haze') return app.hazeLevel / Math.max(0.05, app.hazeMax);
  // (as on the console: a list that isn't playing sits at 0, its fader starts it)
  if (w.target === 'list') { if (!w.ref) return 1; const s = fresh ? app.engine.status(w.ref) : app.status[w.ref]; return s?.running && !s.releasing ? s.master : 0; }
  if (w.target === 'group') return w.ref ? app.groupMasters[w.ref] ?? 1 : 1;
  const fx = app.show.effects.find((e) => e.id === w.ref);
  return fx ? app.effectParams(fx).level : 0;
}

// The set list's buttons: Play / pause the song that's up, Next song, Next part. What they say
// moves with the song (its name, where it is, the song after it, the part a jump goes to).
export const SONG_NAME: Record<string, string> = { play: 'Play', next: 'Next song', part: 'Next part', hold: 'Hold part' };
// (a phone gets the name once with the layout: one that doesn't change while it plays)
export const SONG_STILL: Record<string, { label: string; glyph: string }> = {
  play: { label: 'Play / pause', glyph: 'play' }, next: { label: 'Next song', glyph: 'note' }, part: { label: 'Next part', glyph: 'right' },
  hold: { label: 'Hold part', glyph: 'loop' } };
// the autopilot's small line: off, or how often and by what (the music, its own tempo, a clock)
export const MOOD_SAID: Record<string, string> = { music: 'by the music', steady: 'every look in turn', calm: 'calm', big: 'party' };
export function autopilotSub(app: App): string {
  if (!app.autopilot) return 'off · tap to start';
  const by = app.tempoSource === 'music' ? '♪' : app.tempoSource === 'clock' ? 'clock' : app.tempoSource === 'song' ? 'song' : `${Math.round(app.bpm)} BPM`;
  const yl = app.autoYield ? app.show.cueLists.find((l) => l.id === app.autoYield)?.name : '';
  return `${yl ? `waits for ${yl}` : app.autoHeld ? 'waits on a look' : `every ${app.autoEvery} bar${app.autoEvery === 1 ? '' : 's'}`} · ${by}`;
}
// the key and MIDI badge
const keyOf = (w: Widget) => `${w.key ?? ''}${w.midi ? `${w.key ? ' · ' : ''}${w.midi.kind === 'note' ? 'N' : 'CC'}${w.midi.num}` : ''}`;
function songFace(app: App, w: Widget & { type: 'song' }): Face {
  const P = app.timeline, tl = app.show.timeline, i = songIndex(app.show);
  let label = w.label || SONG_NAME[w.do] || 'Song', glyph = SONG_STILL[w.do]?.glyph, sub = '', on = false, bar: number | undefined;
  if (tl && w.do === 'play') {
    if (!w.label) label = P.playing ? 'Pause' : 'Play';
    glyph = P.playing ? 'stop' : 'play';
    on = P.playing;
    // counting in: the click it's on; else where the song is
    sub = `${songName(tl, i)} · ${P.count ? `${((P.count - 1) % 4) + 1} …` : `${clockOf(P.position, false)} / ${clockOf(P.duration, false)}`}`;
    // (in steps of half a percent: the tile isn't drawn again on every tick for a line that hasn't moved)
    if (P.position > 0) bar = Math.round((P.position / Math.max(1, P.duration)) * 200) / 200;
  } else if (tl && w.do === 'next') {
    const songs = songsOf(app.show);
    const k = nextPlayed(app.show, i);           // (not tonight: passed over)
    sub = k >= 0 ? songName(songs[k], k) : 'that was the last one';
  } else if (tl && w.do === 'hold') {
    // held: which part, and how (round and round, or the lights only); let go: where it goes on to
    const h = P.hold;
    on = !!h;
    if (h && !w.label) label = 'Holding';
    sub = h ? `${h.name || clockOf(h.from, false)}${h.light ? ' · lights only' : ''}` : P.relocking ? 'back to the song on the bar' : P.pending ? `${P.pending.to.name || clockOf(P.pending.to.at, false)} · on the bar` : 'the part it\'s in, round';
  } else if (tl) {
    // (a song without parts: its cues are the parts)
    const cue = (it: { do: { do: string; list?: string; cue?: string } }) => app.show.cueLists.find((l) => l.id === it.do.list)?.cues.find((c) => c.id === it.do.cue)?.name ?? '';
    const to = P.pending?.to ?? partAfter(partsOf(tl, cue), P.position);
    on = !!P.pending;
    sub = to ? `${to.name || clockOf(to.at, false)}${P.pending ? ' · on the bar' : ''}` : 'last part';
  }
  const color = w.color ?? (w.do === 'play' ? '#45d85c' : w.do === 'next' ? '#6aa2ff' : w.do === 'hold' ? '#f5a623' : '#9a6bff');
  const face: Face = { id: w.id, type: w.type, label, color, glyph, sub: tl ? sub : 'no song on the timeline yet', on, missing: !tl, wide: w.size === 2, holds: false };
  if (w.key || w.midi) face.key = keyOf(w);
  if (bar !== undefined) face.bar = bar;
  return face;
}

// a colour preset's button has its colour (its white in it; black would be no button at all)
function presetHex(p: Preset | undefined): string {
  const c = p?.values.color, w = typeof p?.values.white === 'number' ? p.values.white : 0;
  if (p?.kind !== 'color') return p?.kind === 'position' ? '#6aa2ff' : '#f5d76e';
  const rgb = c && typeof c === 'object' && 'r' in c ? [c.r, c.g, c.b] : [0, 0, 0];
  return `#${rgb.map((v) => Math.round(255 * Math.max(0.12, Math.min(1, v + w))).toString(16).padStart(2, '0')).join('')}`;
}

// `manyLists`: the page has cue buttons from more than one list (they say which). `now`: ms, for the fog countdown.
export function widgetFace(app: App, w: Widget, manyLists = false, now = performance.now()): Face {
  if (w.type === 'song') return songFace(app, w);
  const list = w.type === 'list' || w.type === 'cue' || w.type === 'cuelist' ? app.show.cueLists.find((l) => l.id === w.list) : w.type === 'fader' && w.target === 'list' ? app.show.cueLists.find((l) => l.id === w.ref) : undefined;
  const st = list ? app.status[list.id] : undefined;
  const grp = w.type === 'group' ? app.show.groups.find((g) => g.id === w.group) : w.type === 'fader' && w.target === 'group' ? app.show.groups.find((g) => g.id === w.ref) : undefined;
  const fx = w.type === 'effect' ? app.show.effects.find((e) => e.id === w.effect) : w.type === 'fader' && w.target === 'effect' ? app.show.effects.find((e) => e.id === w.ref) : undefined;
  const pre = w.type === 'preset' ? app.show.presets.find((p) => p.id === w.preset) : undefined, preGroup = w.type === 'preset' && w.group ? app.show.groups.find((g) => g.id === w.group) : undefined;
  const cueIndex = w.type === 'cue' && list ? list.cues.findIndex((c) => c.id === w.cue) : -1;
  const cue = cueIndex >= 0 ? list!.cues[cueIndex] : undefined;
  // (an effect whose lights are all gone, the pixel bars deleted, counts as gone too: it lights nothing)
  const noLights = !!fx && !(fx.group ? app.show.groups.find((g) => g.id === fx.group)?.fixtures.length : fx.fixtures?.length);
  const missing = ((w.type === 'list' || w.type === 'cue' || w.type === 'cuelist') && !list) || (w.type === 'cue' && !cue) || (w.type === 'effect' && (!fx || noLights)) || (w.type === 'group' && !grp)
    || (w.type === 'preset' && (!pre || (!!w.group && !preGroup)))
    || (w.type === 'fader' && (w.target === 'list' || w.target === 'effect') && !list && !fx) || (w.type === 'fader' && w.target === 'group' && !grp);
  // held things (flash a group, blinder, drop) are on while something holds them: a finger, a MIDI pad or a phone
  const on = w.type === 'list' && w.action === 'select' ? app.liveList?.id === w.list
    : w.type === 'list' ? (w.action === 'toggle' || w.action === 'flash' || w.action === 'solo' || w.action === 'go') && !!st?.running && !st.releasing
    : w.type === 'cue' ? !!st?.running && st.at === cueIndex
    : w.type === 'preset' ? app.presetIsOn(w.preset, w.group)
    : w.type === 'effect' ? (app.fx[w.effect] ?? 0) > 0
    : w.type === 'fog' || w.type === 'group' || (w.type === 'special' && (w.do === 'blinder' || w.do === 'drop' || w.do === 'strobe')) ? !!app.fogUntil[w.id]
    : w.type === 'special' && w.do === 'blackout' ? app.blackout
    : w.type === 'special' && w.do === 'fadeOut' ? app.fadedOut
    : w.type === 'special' && w.do === 'autopilot' ? app.autopilot
    : w.type === 'special' && w.do === 'energy' ? app.autopilot && app.moodNow !== 'steady'
    : w.type === 'special' && w.do === 'haze' ? app.hazeOn
    : false;
  const label = w.label || (w.type === 'group' ? grp?.name : w.type === 'preset' ? pre?.name : w.type === 'list' ? list?.name : w.type === 'cue' ? cue?.name : w.type === 'effect' ? fx?.name
    : w.type === 'fader' ? (w.target === 'grand' ? 'Grand master' : w.target === 'bpm' ? 'Tempo' : w.target === 'fxSpeed' ? 'FX speed' : w.target === 'fxSize' ? 'FX size' : w.target === 'haze' ? 'Haze level' : w.target === 'group' ? grp?.name : list?.name ?? fx?.name)
    : w.type === 'special' ? SPECIAL_NAME[w.do] : w.type === 'cuelist' ? list?.name : '') || (w.type === 'label' ? '' : '(missing)');
  const glyph = w.type === 'list' ? GLYPH_LIST[w.action] : w.type === 'group' ? 'bolt' : w.type === 'fog' ? 'fog' : w.type === 'preset' ? (pre?.kind === 'color' ? 'palette' : pre?.kind === 'position' ? 'position' : 'sun') : w.type === 'special' ? GLYPH_SPECIAL[w.do] : undefined;
  const color = w.color ?? list?.color ?? (w.type === 'effect' ? '#ffaa1c' : w.type === 'fog' ? '#8a94a3' : w.type === 'group' ? '#36d6e7' : w.type === 'preset' ? presetHex(pre)
    : w.type === 'special' && w.do === 'blackout' ? '#f33abc' : w.type === 'special' && w.do === 'fadeOut' ? '#9a6bff' : w.type === 'special' && (w.do === 'blinder' || w.do === 'drop' || w.do === 'strobe') ? '#f5f7fa' : (w.type === 'special' && w.do === 'haze') || (w.type === 'fader' && w.target === 'haze') ? '#8a94a3'
    : w.type === 'special' && w.do === 'energy' ? '#ffaa1c' : w.type === 'special' && w.do === 'autopilot' ? '#36d6e7' : '#45d85c');
  const left = w.type === 'fog' && app.fogUntil[w.id] ? Math.max(0, (app.fogUntil[w.id] - now) / 1000) : 0;

  let sub = '', bar: number | undefined;
  if (w.type === 'list') {
    // what it does (an on/off is plain from the tile's glow), and the cue it's on
    const act = w.action === 'toggle' || label.toUpperCase() === ACTION[w.action] ? '' : ACTION[w.action];
    const at = st?.running ? list?.cues[st.at]?.name : undefined;
    sub = `${act}${at ? `${act ? ' · ' : ''}${at}` : ''}`;
    if (st?.running) bar = st.progress ?? 0;
  } else if (w.type === 'cue') {
    // (a look that leaves lights as they are looks different after different ones: how many it has)
    const part = cue && list ? partials(app, list.id).get(cue.id) : undefined;
    sub = manyLists ? list?.name ?? '' : part ? `${part.has} of ${part.has + part.left.length} lights` : '';
    // (pressed, waiting for the beat or the bar line, R45-8)
    if (app.armed?.w.id === w.id) sub = app.lookOn === 4 ? 'NEXT BAR' : 'NEXT BEAT';
  }
  else if (w.type === 'effect') sub = w.action === 'flash' ? 'FLASH' : '';
  else if (w.type === 'group') sub = `${w.strobe ? 'STROBE' : 'FLASH'} · ${grp?.fixtures.length ?? 0} light${grp?.fixtures.length === 1 ? '' : 's'}`;
  else if (w.type === 'preset') sub = preGroup?.name ?? 'all lights';
  else if (w.type === 'fog') { const rest = (app.fogRest[w.id] ?? 0) - now; sub = on ? `${left.toFixed(1)} s left` : rest > 0 ? `rests ${Math.ceil(rest / 1000)} s` : `hold · max ${w.max} s`; if (on) bar = left / w.max; }
  else if (w.type === 'special' && w.do === 'fadeOut') {
    const f = app.gmFade, g = app.grandMaster;     // the bar follows the master (it moves every frame of a fade)
    sub = f ? (f.to === 0 ? 'fading out' : 'coming back') : app.fadedOut ? 'out · tap to come back' : `${w.seconds ?? 5} sec to black`;   // (the face writes it in capitals: "5 S" read oddly)
    if (f) bar = Math.max(0, Math.min(1, f.to === 0 ? 1 - g / Math.max(0.01, f.from) : g / Math.max(0.01, f.to)));
  }
  else if (w.type === 'special' && w.do === 'autopilot') sub = autopilotSub(app);
  else if (w.type === 'special' && w.do === 'energy') sub = MOOD_SAID[app.moodNow] + (app.moodNow === 'music' && app.music.on && app.music.section !== 'none' ? ` · ${app.music.section}` : '');
  else if (w.type === 'special' && w.do === 'haze') sub = !app.hazers.length ? 'no hazer in the show' : `${app.hazeOn ? (app.blackout ? 'paused · blackout' : roomSub(app)) : 'off'} · ${Math.round(app.hazeLevel * 100)} %`;
  else if (w.type === 'special' && w.do === 'one') sub = `beat ${app.barBeat + 1} of 4${app.oneBy ? '' : ' · press on a 1'}`;
  else if (w.type === 'special') sub = w.do === 'tap' ? `${Math.round(app.bpm)} BPM${app.midiBpm !== null ? ' · clock' : ''}` : w.do === 'blackout' ? (app.blackout ? 'ON' : '') : w.do === 'blinder' ? 'HOLD · all white' : w.do === 'drop' ? `HOLD · white, strobe${app.show.fixtures.some((f) => app.caps(f.id).fog) ? ', fog' : ''}` : w.do === 'strobe' ? 'HOLD · in its colours' : '';
  if (missing) sub = 'its target is gone';
  const inert = app.lockedOut(w);
  if (inert) sub = 'not while locked';

  const face: Face = { id: w.id, type: w.type, label, color, glyph, sub, on, missing, wide: w.size === 2, holds: holdsWhilePressed(w), ...(inert ? { inert } : {}) };
  if (w.type === 'special' && (w.do === 'tap' || w.do === 'one') && !w.hold) face.tap = true;   // (one set to hold to fire stays a hold)
  if (w.key || w.midi) face.key = keyOf(w);
  if (bar !== undefined) face.bar = bar;
  if (w.type === 'fader') {
    const v = faderValue(app, w);
    face.fader = { v, text: w.target === 'haze' ? `${Math.round(app.hazeLevel * 100)}%` : w.target === 'bpm' ? `${app.bpm} BPM` : w.target === 'fxSpeed' ? fxSpeedSaid(app.fxSpeed) : w.target === 'fxSize' ? `${Math.round(app.fxSize * 100)}%` : `${Math.round(v * 100)}%` };
    // (FX speed off the beat, or on its way back to it by the next bar, R41-3)
    if (w.target === 'fxSpeed' && app.fxBeat !== 'on') face.sub = app.fxBeat === 'off' ? 'off the beat' : 'back on the beat at the bar';
    // (a MIDI fader not caught up yet: where the hardware is, so you know which way to move it)
    if (app.pickupAt?.id === w.id) face.sub = `MIDI at ${Math.round(app.pickupAt.v * 100)}%: move it to ${Math.round(v * 100)}% to take over`;
  }
  if (w.type === 'fog' && !on) face.burst = Math.min(w.burst, w.max);
  if (w.type === 'effect' && fx) face.fx = { kind: fx.kind, params: fx.params, bpm: app.bpm };
  // what it sets off, marked on the tile: a cue's own values and the lists it plays, a list's cues
  const risk = cue ? cueMarkOf(app.show, cue, app.showRev) : list && (w.type === 'cuelist' || (w.type === 'list' && w.action !== 'select' && w.action !== 'release')) ? listMarkOf(app.show, list, app.showRev) : '';
  if (risk) { face.risk = risk; if (face.on && !app.sfxArmed) face.safe = true; }
  return face;
}

// the Haze tile in a small room (R61-7): hazing and for how long still, or when it hazes next
function roomSub(app: App): string {
  const r = hazeRoomOf(app.show.settings.haze), hz = app.engine.haze?.room;
  if (!r || !hz) return 'on';
  const at = hazeRoomAt(r, app.engine.now() - hz.from), s = Math.ceil(at.left);
  return at.hazing ? `on · hazing, ${s} s` : `on · next in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
