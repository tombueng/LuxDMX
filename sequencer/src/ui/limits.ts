// Limits a show keeps whatever a look, a flash or a pad asks: a group never brighter than so much
// (blinders at 60 % in a small pub), and the fastest strobe any light may do (a photosensitive
// audience, in flashes a second). Empty takes a limit away. One Undo each.
import { app, BACK_TIME } from '../app.svelte';
import { ui } from './ui.svelte';
import { dutyOf, FOG_DUTY } from '../model/fogDuty';
import { HAZE_MAX, HAZE_ROOM, hazeMaxOf, hazeRoomOf } from '../model/haze';
import { FLASH_HZ, NO_STROBE_LIMIT, SAFE_HZ, strobeMaxOf } from '../engine/flashLimit';
import { handoutOf, looserFog, looserStrobe } from '../model/handout';

// a class handout (R63-3): its limits only get stricter; said, nothing changes
const handoutSays = (what: string) => ui.toast(`This is a class handout: the teacher's ${what} stays (or gets stricter). The teacher's PIN ends the handout (the Class handout chip at the top).`, 7000);

const pct = (v: string) => { const n = Number(v.trim().replace(/%$/, '')); return v.trim() === '' ? 100 : Number.isFinite(n) && n >= 0 && n <= 100 ? n : NaN; };
const check = (v: string) => (Number.isNaN(pct(v)) ? 'A percentage from 0 to 100 (empty: no limit)' : '');

export async function askGroupMax(id: string) {
  const g = app.show.groups.find((x) => x.id === id);
  if (!g) return;
  const v = await ui.ask(`${g.name}: never brighter than`, g.max !== undefined ? String(Math.round(g.max * 100)) : '', {
    label: 'At most (%)', ok: 'Set the limit', empty: true, check,
    body: 'Its lights stay at or under this, whatever a look, a flash or a blinder asks. Empty or 100: no limit.' });
  if (v === null) return;
  const n = pct(v);
  app.checkpoint();
  if (n >= 100) delete g.max; else g.max = Math.round(n) / 100;
  app.markDirty(0);
  ui.toast(g.max !== undefined ? `${g.name} stays at ${Math.round(g.max * 100)} % or less` : `${g.name} has no limit now`, 3000);
}

// The strobe limit in flashes a second (R41-2): no light starts a flash sooner than 1 / limit after
// its last, whatever asks (engine/flashLimit.ts). Stored as a share of 20 a second (strobeMax).
// Over 3 a second (photosensitivity guidance) it asks once more and says why. Every show starts at 3
// a second (R45-2): not set is that; "no limit" is stored as 1, on purpose.
export const strobeHzSaid = (m: number | undefined) => { const v = strobeMaxOf(m); return v >= 1 ? 'no limit' : v <= 0 ? 'no strobe' : `${+(v * FLASH_HZ).toFixed(1)} a second`; };
export async function askStrobeMax() {
  const s = app.show.settings, now = strobeMaxOf(s.strobeMax);
  const parse = (x: string) => { const t = x.trim().replace(/\s*(\/s|a second|hz)$/i, ''); if (t === '') return Infinity; const n = Number(t.replace(',', '.')); return Number.isFinite(n) && n >= 0 && n <= FLASH_HZ ? n : NaN; };
  const v = await ui.ask('Strobe at most', now < 1 ? String(+(now * FLASH_HZ).toFixed(1)) : '', {
    label: 'Flashes a second (0 to 20)', ok: 'Set the limit', empty: true,
    check: (x) => (Number.isNaN(parse(x)) ? 'Flashes a second, 0 to 20 (empty: no limit)' : ''),
    body: `No light starts a flash sooner than this allows after its last one, whatever a look, an effect, a chase, the Drop or a tapped button asks. ${SAFE_HZ} a second is what photosensitivity guidance asks for, and where every show starts. 0: no strobe at all. Empty or 20: no limit.` });
  if (v === null) return;
  const hz = parse(v);
  if (Number.isNaN(hz)) return;
  if (looserStrobe(app.show.settings, !Number.isFinite(hz) || hz >= FLASH_HZ ? 1 : hz / FLASH_HZ)) { handoutSays(`strobe limit (${strobeHzSaid(handoutOf(app.show.settings)!.strobeMax)})`); return; }
  if (hz > SAFE_HZ && !(await ui.confirm('Faster than 3 flashes a second?',
    `${Number.isFinite(hz) ? `${hz} flashes a second` : 'No limit'} is over what photosensitivity guidance asks for (about ${SAFE_HZ} a second). Flashing faster can bring on a seizure in someone with photosensitive epilepsy, and the audience isn't asked. Only when you know the room.`,
    Number.isFinite(hz) ? `Allow ${hz} a second` : 'Take the limit away', true))) return;
  app.checkpoint();
  if (!Number.isFinite(hz) || hz >= FLASH_HZ) s.strobeMax = NO_STROBE_LIMIT; else s.strobeMax = Math.round(hz * 10) / 10 / FLASH_HZ;
  app.markDirty(0);
  ui.toast(s.strobeMax < 1 ? (s.strobeMax > 0 ? `Lights flash at most ${strobeHzSaid(s.strobeMax)}` : 'No strobe at all now') : 'No strobe limit now', 3000);
}

// How long the programmer takes to change a light: a Clear, a colour from a palette, an edit put
// back on stage glide over this many seconds instead of landing in one frame (review 17).
export async function askProgFade() {
  const s = app.show.settings;
  const v = await ui.ask('Programmer fade', s.progFade ? String(s.progFade) : '', {
    label: 'Seconds (0 to 10)', ok: 'Set the fade', empty: true,
    check: (x) => { const n = Number(x.trim().replace(/s$/, '')); return x.trim() === '' || (Number.isFinite(n) && n >= 0 && n <= 10) ? '' : 'Seconds from 0 to 10 (empty: at once)'; },
    body: 'What you change by hand (a colour, a palette, Clear) glides there over this time instead of jumping. Empty or 0: at once, as before.' });
  if (v === null) return;
  const n = v.trim() === '' ? 0 : Math.round(Number(v.trim().replace(/s$/, '')) * 10) / 10;
  app.checkpoint();
  if (!(n > 0)) delete s.progFade; else s.progFade = n;
  app.markDirty(0);
  ui.toast(s.progFade ? `The programmer fades over ${s.progFade} s` : 'The programmer changes at once again', 3000);
}

// Back time (R36-2): how long Back and "As it was" take to put the stage back after a wrong GO. 1 s
// unless set (Back used to take the earlier cue's whole fade: ten seconds of the stage creeping up).
// "cue": Back takes that cue's own fade again.
export { backTimeSaid } from '../app.svelte';
export async function askBackTime() {
  const s = app.show.settings;
  const v = await ui.ask('Back time', s.backTime === undefined ? '' : String(s.backTime), {
    label: 'Seconds (0 to 60), or cue', ok: 'Set the back time', empty: true,
    check: (x) => { const t = x.trim().toLowerCase().replace(/\s*s$/, ''); return t === '' || t === 'cue' || (Number.isFinite(Number(t)) && Number(t) >= 0 && Number(t) <= 60) ? '' : 'Seconds from 0 to 60, or "cue" for the cue\'s own fade (empty: 1 s)'; },
    body: `How long Back (and "As it was", Backspace) takes to put the stage back after a wrong GO. Empty: ${BACK_TIME} s. "cue": Back takes the earlier cue's own fade, "As it was" ${BACK_TIME} s.` });
  if (v === null) return;
  const said = app.setBackTime(v);
  if (said) ui.toast(said, 3000);
}

// How much a fog machine may fog from the live buttons (Fog, the Drop's burst, a MIDI pad): at most
// so many seconds in so many minutes, every press counted (review 26). "30 / 5": 30 s in 5 min.
export async function askFogDuty() {
  const s = app.show.settings, d = dutyOf(s.fogDuty);
  const parse = (x: string) => {
    const t = x.trim();
    if (t === '' || t === '0') return { on: 0, per: 300 };
    const m = /^(\d+(?:\.\d+)?)\s*s?\s*(?:(?:\/|in|per)\s*(\d+(?:\.\d+)?)\s*(?:min)?)?$/i.exec(t);
    if (!m) return null;
    const on = Number(m[1]), per = m[2] !== undefined ? Number(m[2]) * 60 : (d?.per ?? FOG_DUTY.per);
    return on >= 0 && on <= 600 && per >= 60 && per <= 3600 ? { on, per } : null;
  };
  const v = await ui.ask('Fog at most', d ? `${d.on} / ${d.per / 60}` : '0', {
    label: 'Seconds / in minutes', ok: 'Set the limit', empty: true,
    check: (x) => (parse(x) ? '' : 'Seconds of fog, then the minutes: "30 / 5" is 30 s in any 5 min (0: no limit)'),
    body: `Every fog press counts (the Fog button, the Drop's burst, a MIDI pad): over the limit a press is cut short or held back, and it says so. A room fills up quickly, and smoke detectors notice. ${FOG_DUTY.on} / ${FOG_DUTY.per / 60} unless you set it; 0: no limit. Fog timers and songs on the Timeline fog as they're made.` });
  if (v === null) return;
  const n = parse(v)!;
  if (looserFog(app.show.settings, dutyOf(n))) { const h = handoutOf(app.show.settings)!.fogDuty; handoutSays(`fog limit (${h.on} s in ${h.per / 60} min)`); return; }
  app.checkpoint();
  if (n.on === FOG_DUTY.on && n.per === FOG_DUTY.per) delete s.fogDuty; else s.fogDuty = n;
  app.markDirty(0);
  const now = dutyOf(s.fogDuty);
  ui.toast(now ? `Fog: at most ${now.on} s in ${now.per % 60 ? `${now.per} s` : `${now.per / 60} min`}` : 'No fog limit now: a press fogs as long as its button says', 3500);
}

// How thick a hazer may haze from the live buttons (the Haze level's top, a hazer held up on a Fog
// button): a percentage, R35-5. A hazer runs for hours, so its limit is the level, not seconds.
export async function askHazeMax() {
  const s = app.show.settings, cur = Math.round(hazeMaxOf(s.haze) * 100);
  const v = await ui.ask('Haze at most', String(cur), {
    label: 'Percent', ok: 'Set the limit', digits: true,
    check: (x) => (/^\d+$/.test(x.trim()) && +x >= 5 && +x <= 100 ? '' : '5 to 100'),
    body: `The most the Haze button, its level and a hazer held up on a Fog button haze (${Math.round(HAZE_MAX * 100)} unless you set it; for how long, see Haze in a small room). A room filled to the ceiling is what the smoke detector notices; lists and songs on the Timeline haze as they're made.` });
  if (v === null) return;
  const n = Math.round(Number(v.trim())) / 100;
  if (handoutOf(s) && n > cur / 100) { handoutSays(`haze limit (${cur} %)`); return; }
  app.checkpoint();
  const { max: _m, ...rest } = s.haze ?? {};
  s.haze = n === HAZE_MAX ? rest : { ...rest, max: n };
  if (s.haze.level !== undefined && s.haze.level > n) s.haze.level = n;
  if (!Object.keys(s.haze).length) delete s.haze;
  app.markDirty(0);
  ui.toast(`Haze: at most ${Math.round(n * 100)} %`, 3000);
}

// Haze for a small room (R61-7): the Haze button hazes N seconds in every M minutes, or all night.
export async function askHazeRoom() {
  const s = app.show.settings, r = hazeRoomOf(s.haze);
  const parse = (x: string) => {
    const t = x.trim();
    if (t === '' || t === '0') return { on: 0, per: 0 };
    const m = /^(\d+)\s*s?\s*(?:(?:\/|in|every|per)\s*(\d+(?:\.\d+)?)\s*(?:min)?)?$/i.exec(t);
    if (!m) return null;
    const on = Number(m[1]), per = Math.round((m[2] !== undefined ? Number(m[2]) : (r?.per ?? HAZE_ROOM.per) / 60) * 60);
    return on >= 1 && per >= 60 && per <= 3600 && on < per ? { on, per } : null;
  };
  const v = await ui.ask('Haze in a small room', r ? `${r.on} / ${r.per / 60}` : '0', {
    label: 'Seconds / every minutes', ok: 'Set it', empty: true,
    check: (x) => (parse(x) ? '' : 'Seconds of haze, then the minutes: "30 / 5" hazes 30 s every 5 min (0: all night)'),
    body: `In a living room a hazer at a steady level fills the room in minutes, and the flat's smoke detector is close. Then the Haze button hazes a while and waits, over and over, as long as it's on (its tile says when it hazes next). ${HAZE_ROOM.on} / ${HAZE_ROOM.per / 60} is what a Small stage starts with; 0: all night at its level, for a hall.` });
  if (v === null) return;
  const n = parse(v)!;
  app.checkpoint();
  const { room: _r, ...rest } = s.haze ?? {};
  s.haze = n.on ? { ...rest, room: n } : rest;
  if (!Object.keys(s.haze).length) delete s.haze;
  app.markDirty(0);
  ui.toast(n.on ? `Haze: ${n.on} s every ${n.per / 60} min while it's on` : 'Haze: all night while it\'s on, at its level', 3500);
}

// Lights earlier by N ms (R41-6): for what the sound and the light take to reach the room. This
// device's setting (the room's sound chain and the box), not the show's.
export async function askLightsEarly() {
  const v = await ui.ask('Lights earlier', String(app.lightsEarlyMs), {
    label: 'Milliseconds (0 to 300)', ok: 'Set it', empty: true,
    check: (x) => { const n = Number(x.trim().replace(/\s*ms$/i, '').replace(',', '.') || 0); return Number.isFinite(n) && n >= 0 && n <= 300 ? '' : 'Milliseconds, 0 to 300 (empty: 0)'; },
    body: 'The beat heard (♪), a MIDI clock and MIDI timecode put this far ahead, so a flash on the kick lands on the kick as the room hears it. Film the stage and a speaker with a phone (slow motion if it has it) and count the frames between the kick and the flash; or start at 40. Taps and the show\'s own tempo aren\'t moved.' });
  if (v === null) return;
  const n = Number(v.trim().replace(/\s*ms$/i, '').replace(',', '.') || 0);
  if (!Number.isFinite(n)) return;
  app.setLightsEarly(n);
  ui.toast(app.lightsEarlyMs ? `Lights ${app.lightsEarlyMs} ms ahead of the music and the clock` : 'Lights on the beat as heard (no lead)', 3000);
}
export const lightsEarlySaid = () => (app.lightsEarlyMs ? `${app.lightsEarlyMs} ms` : 'none');
