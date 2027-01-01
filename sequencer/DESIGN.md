# LuxDMX sequencer: design notes

> First draft from 2026-10-26. What the product should be is now in VISION.md, the model and the
> phases in PLAN.md (both rewritten after the research). This file keeps the technical notes:
> the bridge, the engine, formats and standalone playback.

A lighting console that runs in the browser. Easy for "a few PARs and a moving head", but with the
tools a real desk has: fixtures instead of raw channels, palettes, tracking cue lists, timed fades,
parametrised effects, live busking. No backend: it's a static site (GitHub Pages), the show lives in
the browser and in files. It drives LuxDMX boxes directly, and can hand a finished show to a box
that then plays it on its own.

Status: concept. The bridge underneath it works (see "Talking to LuxDMX").

## Who it's for

Hobbyists and enthusiasts: a band with eight PARs and two cheap moving heads, a club night, a
garden party, a shop window, a school stage. Not the touring LD who already knows an MA. Most
console software assumes you went through its training; this one shouldn't.

Rules that follow from that:

- **No syntax.** No command line, no "Fixture 1 Thru 8 At 50 Enter". You click, drag, pick.
- **Things look like what they do.** A colour is a colour swatch, a position is a dot on a pad,
  a fade is a bar that fills up, an effect shows a live preview of what it does to the group.
- **Sensible defaults everywhere.** A new cue fades in 2 s, a new effect runs at a pleasant speed
  across the selected fixtures, a new fixture goes to the next free address.
- **Depth is opt-in.** Per-attribute timing, tracking, scripts, wings and blocks exist, but they sit
  behind an "advanced" fold and never get in the way of the simple path.
- **Your fixture isn't in the library? Fine.** Most hobby gear is cheap PARs whose manual has a
  channel table. Typing that table in ("ch1 red, ch2 green, ch3 blue, ch4 dimmer, ch5 strobe")
  has to take a minute, not an evening.
- **Can't break the show.** Undo for everything, autosave, and the live output never stops because
  you're editing.

## What it should feel like

- Open the page, add fixtures from a library by typing their name, drag them onto the stage.
- Select fixtures, pick a colour, move a fader, hit record: that's a cue.
- Pick an effect ("rainbow", "circle", "chase"), turn spread and speed, done.
- Play it back live, or export it to a LuxDMX that runs it with no computer attached.
- Nothing about this needs the manual. The depth (timing per attribute, tracking, scripts) is there
  when you go looking for it.

## The model

Everything is stored as **attributes on fixtures**, not as channel values. A cue says "Spot 3: red,
70 %, pan 40°", and the patch turns that into channels at output time. Re-patch a fixture, swap a
model, change a mode: the show still works.

- **Fixture type**: from the Open Fixture Library (JSON, thousands of devices, open license), or
  imported from QLC+ `.qxf` / GDTF. Channels map to attributes: intensity, colour (RGB, RGBW, CMY,
  colour wheel slots), pan/tilt (+ fine), gobo, shutter/strobe, zoom, focus, prism, speed, and
  "raw" for anything we don't understand. Per channel the value ranges and what they mean. Modes.
  Multi-head fixtures (pixel bars) as several heads in one fixture.
- **Patch**: fixture instance = type + mode + universe + address + a name + a position on the stage.
  Universes map to output targets (see "Several nodes").
- **Groups**: ordered selections. The order matters for effects (spread runs along it); a group can
  also carry a 2D layout for matrix effects. Inside one light with cells the order is where each
  cell sits, not its data order (R39-3): a ring's or a matrix's LEDs by their column (round a ring
  by their angle), a bar or a library strip from its right end when it's `reversed`. The engine
  works that out once per effect setup (`slotsOf` in model/pixelLayout.ts) and runEffect counts
  along it; their dice (twinkles, sparks) go by the same place, so a mirrored strip mirrors them too.
- **Palettes** (presets): named colour / position / beam looks per fixture. Cues reference palettes,
  so changing the "blue" palette changes every cue that uses it. This is the thing that makes big
  shows editable.
- **Programmer**: the live "what I'm building right now" layer. Selected fixtures, values touched.
  Record turns it into a cue.

## Playback

- **Cue lists with tracking**: a cue only stores what changes, values carry over until changed.
  Small to store, and it's how theatre and touring desks work. A "block" cue stops tracking: an edit
  before it tracks up to it and is written into it there, so it and the cues after it keep their look
  (`cue.block`, model/tracking.ts reach). Playback never looks at it: blocks change edits, not output.
- **Timing**: fade and delay per cue, overridable per attribute (colour snaps, intensity fades 3 s,
  position moves in 5 s), with easing curves. Timing can fan across a group (each fixture starts a
  bit later) using the same spread idea as effects.
- **Playbacks**: cue lists and effects on virtual faders and buttons, with HTP/LTP mixing between
  them (intensity HTP, everything else latest takes precedence). Tap tempo / BPM for speed.
- **Chasers and loops**: a cue list can loop, ping-pong, or follow a step time; loop start and end
  markers on the timeline.
- **Autopilot** (R35-4): not a second engine, one switch over what was there: Auto GO (every 4
  bars unless set), the music's energy when ♪ can listen (`navigator.permissions` says the
  microphone is allowed, or the press was on this screen so the browser may ask), else the show's
  own tempo, and the first look if the list isn't playing. `autoMood` (calm / party / every look in
  turn) pins the energy by hand: calm takes breakdown looks at twice the bars, party drop looks at
  half. It never starts on open: a DJ show (`settings.autopilot`) only puts the button first on its
  Live page; a reload carries on what ran (the playback snapshot), a cold start doesn't.
- **Haze** (R35-5): a hazer (a `haze` channel, no `fog` channel) runs for hours, a fog machine in
  bursts, so they get different limits. Fog machines keep the fog limit (seconds in minutes,
  counted on the wire from every frame whatever asked for the fog, R41-5: `engine.ts` `fogCap`, a
  `FogDuty` ledger per machine; the live buttons ask the page engine's ledger first so they can say
  so, the output thread caps on its own frames); a hazer gets a level (`settings.haze.level`) and a ceiling (`settings.haze.max`,
  60 %) for anything live, and no time limit. The Haze button's state is playback, not show: it's
  added to the live layer each frame (`withHaze`, under the holds, so a held Fog button on a hazer
  still wins, clamped to the ceiling), so Blackout (which already drops live machine values)
  pauses it, `fogSafe` zeroes it on blind and page close, Release all / Ready / another show switch
  it off. Lists and Timeline songs haze as made: the ceiling is for live hands, not for programming.
- **Keys on Live** (R36-1): Space is GO and nothing else on Live, wherever the focus is (`liveSpace`
  in `ui.svelte.ts`, switched on by LiveView outside Edit), also on a button reached by Tab: a
  keyboard or screen reader operator who learned "Space is GO" must never black out a scene because
  the focus happened to sit on Blackout or an effect. Enter presses the focused control there (held
  on a tile it holds it, locked Blackout wants Enter held). The padlock, menus and dialogs keep
  their own Space; Program, the Timeline and the Console keep the usual "Space presses what you
  tabbed to".
- **Back time** (R36-2, `settings.backTime`): Back and "As it was" put the stage back in the show's
  back time (1 s unless set) instead of the earlier cue's own fade (a wrong GO into a blackout came
  back over ten seconds). `'cue'` gives Back the old behaviour; "As it was" then uses 1 s, since it
  can restore several lists. It's a fade passed to `Engine.back` / `toMoment`, so it's the same on
  the page and in the output thread.
- **Load next and Hold** (R36-6, R36-11): both are engine commands (`loadNext`, `holdFades` in
  `output/commands.ts`), so the page's engine and the output thread apply them at the same moment
  and the wire matches the picture. A loaded cue is a field of the list's player that `nextIndex`
  reads first; a jump, Back or stopping the list clears it, and it isn't saved (a reload forgets it).
  Hold freezes each running player's clock: everything it shows (look, weight, progress, the wait
  before a follow) is worked out at the moment it stood, and going on shifts all its times by how
  long it stood, so a fade carries on where it stopped. GO, Back, a jump and As it was end it.
  Effects aren't held. While held a light isn't "fading", so Record and Update take the level you
  see rather than where the fade was going.
- **What's on stage in words** (R36-7, `model/stageSaid.ts`): a pure function of the fixtures, the
  groups and the drawn look, so it's the same in the panel, the W key and tests. Not a live region
  (it would talk over every fade); the read-only plans are `role="img"` pointing to it.
- **Timeline shows** (later): tracks over time, cues and effects as clips, for installations and
  pre-programmed shows.

## The song's place: who says where it is (R40-4, R40-7, R40-10)

The determinism rule for a song: the stage is a function of where the song is (`putTimelineState(t)`
gives the same stage whichever way the playhead came there), so everything below is about one
question, where the song is, and never about what's on stage. One answer at a time, in this order:

- **A clock from outside** (`TimelinePlayer.chase`): a followed MIDI clock (R40-1: its tick count
  from the last Start or Song Position, mapped into the set by `timeline/daw.ts`) or MIDI timecode
  (R40-4: `input/mtc.ts` reads quarter frames and full frames, `timeline/tc.ts` maps seconds of
  timecode into the set from `setlist.tc` and the songs' own `tc`). Between two messages the song
  runs on at the clock's pace for at most `max` seconds: a tick and a half for a clock, `FREEWHEEL_S`
  (1 s) for timecode, which then stops the song where it is (`app/timecode.svelte.ts`). Timecode
  heard in the last 3 s owns the place; a MIDI clock then only gives the tempo. A message more than
  `RESYNC` (0.1 s) from where the song is makes a jump.
- **The song's own clock**: the sound device's, or the page's when there's no running sound.
- **The wall clock, after a sleep** (R40-10): a real OS sleep stops `performance.now()` and the
  AudioContext, so the song's own clock would carry on where it stopped. `wakeCheck` (every tick,
  and on `resume`, `visibilitychange` and `pageshow`) compares the wall clock (`Date.now()`) with
  the song's own clock since the last tick (not with `performance.now()`: where the page's clock
  goes on through a sleep but the sound device's doesn't, the song's clock still stops); 2 s or more
  ahead (`SLEPT_S`, under half a day: a clock set by hand) is a sleep. The rule: the song is where
  it would be had it played on (`whereAfter`: its place plus the time slept, through a waiting
  Next part, round a held or looped part, at most its end), put there as a jump (`segWhy` `slept`).
  A song following a clock from outside is left alone: the next message says where. Cue lists a GO
  started aren't moved: they wait for the operator anyway, and a fade or a wait goes on from where
  it stood, as with Hold. Browsers fire no event for an OS sleep, so the jump is seen at the first
  frame after waking; an e2e moves the wall clock instead (`__luxdmxClock.sleep`).

**Holding a part** (R40-7) changes where the song goes next, not the rule. On the song's own clock
the part goes round: `hold` is `{ from, to }` with `to` the part's start plus whole bars nearest the
next part (`holdEnd`), and at `to` the song jumps back to `from` (`jumpTo`, no pause between, the
overshoot kept so the beat stays even), the sound with it. Let go, the next bar line is a Next part
to the part after (or nothing, in the part's last bar: it plays on through). Following a clock from
outside the hold is the lights' own (`light`, chosen at the press, or when a clock takes over a held
song): `frozen`, the song's place goes on with the clock but nothing on it is played and a jump from
the clock doesn't put the stage there; let go, at the next bar line by the song's place (`relock`)
the stage is put where the song is, as a jump. That's the choice for a DAW-driven show: the DAW
decides the music, so looping the lights' timeline against it would put them somewhere the music
isn't; holding the look is what a vamp over a DAW that plays on needs, and a DAW that loops its own
part is followed anyway. Not kept with the show (the Timeline's Loop this part neither).

## Effects

An effect is a small script: a pure function from time and position in the group to attribute values.

```ts
export default effect({
  name: 'Rainbow',
  params: { speed: bpm(30), spread: percent(100), saturation: percent(100) },
  attrs: ['color'],
  run({ t, i, n, p }) {
    const hue = (t * p.speed / 60 + (i / n) * p.spread) % 1;
    return { color: hsv(hue, p.saturation, 1) };
  },
});
```

- `t` time in seconds, `i` the fixture's index in the group, `n` the group size, `p` the parameters.
- Parameters are declared with type and range, so the UI builds sliders, colour pickers and
  dropdowns for them automatically.
- Group controls every effect gets for free: **spread** (phase across the group), **blocks** (fixtures
  in step together), **wings** (mirror from the middle), **width** (how much of the group is "on").
  That's the MA3 phaser / ChamSys shapes idea.
- Built-ins: dimmer chase, sine/saw/square intensity, strobe, colour fade, rainbow, colour chase,
  pan/tilt circle, eight, line, fan, random/twinkle.
- **User scripts**: same API, written in the app or loaded from a file. They run in a Web Worker
  with a time budget per frame, no DOM, no network. A broken script stops its effect, not the show.
- Deterministic: same `t`, same output. That makes scrubbing, preview and export identical.
  The page's engine (2D/3D), the output thread (the wire), a jump on the timeline and a render
  each tick at their own moments, so nothing may depend on when a frame happens to fall (R39):
  - An effect's clock starts at the moment its source came on, never at the first frame that saw
    it: a cue's start (`cueAt + delay`, which a command carries to the thread), a button's press,
    a timeline item's own time (`engine.atMoment`: the app does a bar or a cue the song passed
    between two frames as of its own time, as `locate()` does). A tempo effect counts from the
    whole beat it came on in, or the next one when it came on less than a tenth of a beat before
    it (`beatAnchor`: a GO aimed at the beat lands a few ms early and waits for that beat).
  - The beat clock is a line through time, not a count that frames add to: a tempo change
    (`setBpm(bpm, at)`, the thread gets the moment with it), a song's sync and a nudge (a tap, the
    thread steered onto the page) start a new line where the old one is at that moment; a nudge
    glides at half a beat per beat as a function of time.
  - An effect bar whose Speed changes along it: its phase is the curve's own sum of 1/speed from
    the bar's start in closed form (`model/timeline.ts` `curvePhase`, `model/tempomap.ts`
    `phasesAt`, through the song's tempo parts), not added up frame by frame. The FX speed fader
    by hand is live and goes on from where the effect is when it moves. A tempo effect off a bar
    (R41-3) counts its rounds as (beats since it came on) / speed plus an offset: a change of FX
    speed or of its own speed puts the step into the offset (no jump), and at a musical FX speed
    (1/4, 1/2, 1, 2, 4) the offset's part that isn't whole rounds glides to 0 by the next bar line
    (a line in beats, so a function of the beat). From that bar line on the effect is where the
    beat grid has it, on the page and on the wire alike, whenever each saw the change.
  - A followed MIDI clock (R40-1): the song's place is a function of the clock's tick count (24
    a beat from its last Start or Song Position, `timeline/daw.ts` `dawPlace` through the set),
    set at every tick (`player.chase`); between ticks it runs on at the clock's tempo for at most
    a tick and a half, so a clock that stalls stalls the song. More than 0.1 s from where the song
    is, it's a jump (`resyncTo`, a `locate`). The same ticks always give the same stage. Until the
    first tick after Start or Continue the song runs on its own clock (transport with no clock).
  - The song after a reload or a crash: the stage is the song's for that moment before the first
    frame (`resumeAt` locates at once, R40-9), and the song runs on from that same moment on the
    page's own clock (`runFrom`): nothing is awaited first. The sound joins where the song is once
    the device runs and the file is read (`bringBack`, `soundWith`). It used to start through
    `play()`, which reads the song and waits up to 0.4 s for the sound device; the stage stood on the
    resumed cue meanwhile, and a cue the song passed in that window went out late, a frame or two
    of the cue before whenever the box was taken back in it (R40-9b, about one crash in four). A
    cold start does the same with the song kept in `luxdmx.seq.lastplay.<show>` (R40-5).
  - The output thread steps the song's own items (`output/thread.ts` `song`): the page sends the
    song's played items and a clock anchor (song time at an engine moment, and its rate) with each
    frame, and its last done song time. When the page falls more than 0.1 s behind (a long task, a
    stall), the thread does what's due itself, each at its own moment, and skips them when the
    page's late commands for them arrive (by item id). The page stays the source of truth; the
    thread only bridges the stall (R40-8). The page itself back from a stall reads the thread's
    queued messages only after its first frame, so for 300 ms after a gap of its own it still counts
    the thread as heard (`host.svelte.ts` `wokeAt`): it sent one frame of its stale look before.
  - The exceptions: while the show stands (the song stopped on a place, a list on hold),
    effects keep running from where that moment has them. And the strobe limit's gate (R41-2,
    `engine/flashLimit.ts`): it remembers when each light's last flash began, so where it holds a
    flash back, what a frame sends depends on the last 1 / limit seconds, not only on the moment.
    Where nothing comes too soon it changes nothing. The page and the output thread run the same
    gate on their own frames, so they can let a held flash through a frame apart. The effects
    themselves stay stateless: a flasher faster than the limit runs on a grid of time from when it
    came on (`now - since.at`, 1 / limit plus a frame apart), not on the beat, so a tempo or FX
    speed change can't move it, and the gate only catches what nothing else shapes (a chase, a
    tapped button, a beat that jumped). The fog limit's ledger (R41-5) is memory of the same kind:
    a look with fog sends it for its share, then 0; a clock that goes back starts it afresh.
  - Still open: a crossfade that takes over a light an effect is moving starts from that light as
    the engine's last frame showed it, so during such a fade the page and the wire (and played vs
    jumped) can differ by a step of the effect.

## Engine

- Runs on the page at 40 Hz, ticked by a clock in a Web Worker (browsers slow down timers in
  background tabs, not Workers), so a hidden tab keeps its output steady.
- Per frame: resolve cue list states (with fades) + effects + programmer into attribute values per
  fixture, merge (HTP/LTP), map to channels through the patch, write one 512-byte buffer per
  universe, send the universes that changed.
- Pure TypeScript with no DOM, so it's unit-testable and the export renderer is the same code.
- A channel nothing drives sits at its *safe* default (`model/safety.ts` `safeDefault`): a type's
  own default, but never above off on fog, haze, bubbles, a machine's fire, confetti or enable, a
  strobe only at a default its ranges call off or open, a shutter never in its strobe range, a
  machine's program only at its off. The output sends that (`engine/render.ts`), and mend puts
  it into the type when it comes in, saying so. Fog and strobes come only from looks, buttons and
  effects, which the strobe limit, the fog limit and Arm already watch (R34-1).
- Masters scale light (intensity, colour, shutter), not a fixture's own programs, so a light whose
  master is 0 (Blackout, the grand master, its group's) also gets every program channel (an
  `effectMacro`/`colorMacro`, or a raw channel whose ranges name both an automatic program and an
  off) put to its off value in the same frame (`engine.ts` `darken`, `model/safety.ts`
  `programSafe`); `output/safe.ts` does the same for the frames sent when going blind, disarming or
  the page closing. The same light also gets `darkChannels` (`model/safety.ts`, R44-3): every
  emitter 0, a dimmer at its `closed` range (else 0, never `span[0]`), a strobe at its safe
  default, a shutter at its closed range (else its open one), so it's dark in any mode the light is
  really in, not only the one the show thinks. CMY stays (0 is no filter; the dimmer carries it),
  fog and the machines' channels aren't touched; the program and laser rules are written after it
  and win. The channel wizard's test values go to 0 under a master at 0 too. A dimmer at 0 by a
  look also sends its Closed range (`render.ts`, `Plan.closed`). A raw program channel snaps in crossfades (`lerpResolved`'s `snap`), so no fade
  passes through other programs (R35-1).
- Lasers (`modes[].laser`, R35-1) are gated like machines (`isMachine`): their program channels and
  light channels (`laserGated`) send their safe value until armed, and after arming until the look
  has been off once; no time cut. The app can't guarantee a laser is eye-safe, only that DMX tells
  it to be off while safe or dark.
- A MIDI clock with no Start (R35-3): `input/midiClock.ts` counts a beat every 24 ticks from the
  run's first tick; The 1 or a tap rephases to the tick nearest the press (`phase()`), so the beat
  always sits on the clock's grid. Chosen over guessing the phase automatically: without Start
  nothing in the clock says where the beat is. A clock with Start or Song Position can't be
  rephased. The tempo (R41-1) is a least squares line through the last 192 ticks (tick number
  against time, `tickLine`), ticks more than 4 ms (or four times the median) off it dropped and
  the line fitted again; when the last 48 ticks lean more than 1 BPM away the window starts again
  from them (a real change). It's said in tenths, moved at once by 0.1 or more, or to another tenth
  the line has kept for 24 ticks. A tick stamped at or before the last is a tick at the last one's
  time (one USB packet): the count goes on, the beat isn't reset. Only one input's clock is
  followed (`app.clockFrom`: the one picked, `luxdmx.seq.midiClockDev`, or the first that sends;
  after a second of quiet another takes over), the others said and left out.
- Lights earlier (R41-6, `luxdmx.seq.lightsEarly`, ms, 0 by default): an outside beat (♪'s onsets,
  a MIDI clock's beat, The 1 against a clock) is handed to `alignBeat` / `setBeatIs` as that much
  older than it is, and a song followed (MIDI clock, timecode) is that far further on
  (`player.extNow`). So the lead is on the beat line itself: the page draws from it, the output
  thread is steered onto it, a render from it, and the beat shown and the wire agree. Taps and the
  show's own tempo have no lead. A setting of this browser, not the show: it's the room's sound
  chain and the box, not the show's.
- Tempo set live (Tap, the phone, the Tempo fader, a list's tempo on GO) goes through
  `app.setLiveTempo`: saved and patched into the current Undo step (`history.retop`), never a step
  or a version of its own (R35-6). The phone's Tap goes through `app.tapTempo`, the same rules as
  the laptop's Tap (R35-2).
- The page's last look as it goes (pagehide: fog and the machines off) goes two ways: to the box's
  window (`bye`) and through the output thread's channel (`thread.ts` `bye`: after every frame the
  thread sent, then the channel shuts and the thread ends). A real box's window is another site, so
  another process, and Chromium drops the window message when the page is torn down right after;
  the channel's message gets there (found with the e2e box in its own process, R35-7).

## Talking to LuxDMX

Browsers can't send UDP, so there's no Art-Net or sACN from a web page. And the app is on https
while LuxDMX speaks plain http, which a browser won't mix.

- The app opens `http://<box>/bridge` as a small popup. That page lives on the box's own origin,
  so it can talk to the box's `/ws`. App and popup talk via `postMessage`.
- The popup asks once per site ("Allow ... to send DMX to this LuxDMX?"), only listens to the window
  that opened it, and only answers that origin.
- Frames go over the WebSocket as binary: `'D', 1, universe lo, universe hi, priority, 0, data`.
  The box takes them as one more source ("Web"), with the same merge, priority and signal loss as
  Art-Net and sACN.

- Only changes are sent, plus a heartbeat (4 Hz) so the box keeps the source. One message is on
  the wire at a time: the box answers each with one byte (`K`) and the popup sends the next only
  then, keeping just the newest frame per universe meanwhile, so a slow box skips looks instead of
  falling behind (and no frame header lands split across two packets, which the box's WebSocket
  library misread before firmware v1.0.290).
- **Who else sends**: each window of the app says about once a second on a BroadcastChannel
  (`luxdmx-senders`, `app/boxShare.svelte.ts`) which boxes it sends to, and `[]` when it stops; a
  window can ask another to hand the box over. Only this browser is seen. The box knows its senders
  (status byte 12, the merge state in byte 13 of every `/ws` status push), but the bridge page drops
  status frames, and web sources are keyed by IP, so two browsers on one laptop are one source.
  Passing both on, and keying web sources per connection, is firmware work.
- **A reload of the app**: the popup stays open and keeps sending its stats to `window.opener`,
  which is now the reloaded app (same browsing context). The app takes it back without a click:
  only messages from the box's own origin count, it says hello, and the popup is ours once it
  answers with its live socket status. The box's outputs and name, said only in `ready`, are kept
  per tab in sessionStorage for this. A live popup whose box is no longer in the show is closed
  once nobody has claimed it for 4 s (the show may still be loading).
  What was playing (cue lists in play order, hand-started effects, masters, blackout, the view,
  the GO list, Auto GO and ♪; never held flashes) comes back from sessionStorage when the reload
  is less than ten minutes old, and the song with it where it is by now. A cold start (the
  browser restarted, a new tab) puts back this evening's (3 h) from localStorage, the song too:
  the song that was up, at the place it would be at by now if it played on (R40-5). On stage
  only with its own box (R50-1): the record keeps `boxes` (`resume.svelte.ts` `playedBox`: address,
  `boxId`, name, universes, or for Link the nodes it found), and a cold start that was live sets
  `app.carryOn` and stays blind. Each box that becomes ready (`boxUp`, from the bridge's `changed`
  edge) is checked with `sameBox` (the ids when both have one, else address, name and universes);
  the first match goes live without asking (`setOutput('live', true)`: still the unconfirmed kind,
  as before), anything else ends the wait, stays blind and warns with *Carry on on stage*, which is
  the usual `askOnStage`. A record without `boxes` (from before) never goes live alone. A reload of
  a tab that was live (sessionStorage) keeps going on stage as it did. A box whose `ready` brings
  another id than the one known at that address (`Bridge.idWas`) is said at any time, and a live
  output that nobody confirmed in this tab goes blind for it.
- **On a tablet or phone the box page is a tab, and a tab off screen is stopped (R42-1).** iPadOS
  and Android open `window.open(..., 'width=440,height=320')` as a new tab, not a window. iOS
  suspends a background tab within seconds (Android Chrome slows its timers, later freezes or
  discards it), and with it the frames: the box holds the last one or the lights go dark. The app
  can't keep that page running: nothing in a web page reliably keeps a hidden tab alive (a silent
  audio loop, a Web Lock or a held WebSocket are all tried by people and all broken by some
  version of iOS or Chrome), so the app doesn't try and says the truth instead. How it knows:
  - its page stops answering at all (two hellos unanswered after 3 s of quiet, `Bridge.watch`):
    `reconnecting` with `asleep` set, told apart from "its socket to the box dropped" (the page
    says `status: closed`), which really does reconnect by itself. On a tablet (`app/platform.ts`
    `boxPageIsTab`: an iPhone or iPad, the iPad by "Macintosh" with touch points, or Android) the
    red bar then says *the box page is asleep*, with **Open the box page** (`window.open` with the
    same name brings that tab to the front and reloads it; the box remembers the allow) and the
    Split View steps. On a computer it keeps its old words, a hung window still gets Reconnect.
  - while still connected: its once-a-second stats coming over 2.5 s apart twice running
    (`Bridge.backgrounded`), or, from a bridge page that says it, `hidden: true` on any message
    (`stats`, `status`, or a `{ type: 'visibility', hidden }` of its own): an orange note on a
    tablet, before it stops.
  - the app's own tab off screen on a tablet while it sends to the stage: on the way back it says
    for how long, and that the lights may have held.
  **Firmware, open:** the bridge page (`src/pages/bridge.html`) doesn't say its visibility yet:
  adding `hidden: document.hidden` to its `stats` and a `visibility` message on
  `visibilitychange` lets the app warn the moment the box tab goes to the background, not seconds
  later from the gaps. And its "Keep this window open" could say "Go back to the sequencer tab,
  and keep both on screen (Split View)" on a touch device. Both need the user's go (firmware
  goes out to every box by OTA).
- **Two boxes, one name (R43-1).** Boxes out of the box share a name (*dmx-gateway*) and universes,
  and the app has no stable id for a box (no MAC or chip id in `/info.json` or `ready`). So "moved to
  another address" needs more than name and universes: the other entry was added after this one went
  quiet (`boxAdded` against `lostAt` or the app's start), and the two were never connected at the
  same time (`together`, pairs seen ready together). A box that gets nothing always alarms, whatever
  another box covers. **Box id (R44-A):** newer firmware (branch `fix/bridge-stall-box-id`, not
  merged yet) puts `boxId` (the factory MAC, 12 hex digits) in `/info.json` and the bridge's
  `ready`. `Bridge.boxId` keeps it (`boxIdOf`: anything else is ''), and per address in localStorage
  (`BOX_ID`), so an address from last time knows its box before it answers. In `movedTo` the id
  settles it when both sides have one: the same id at another address is that box moved (whatever
  its name or universes now), another id never is. Only when one of them says none (older
  firmware, or `''`) do the round-43 rules above decide.
- **One box only (R43-4).** `boxScope` (`{ handed, blind, black }` of box addresses, this tab's,
  sessionStorage) is applied each frame (`applyScope`): a handed-over box is dropped from the output
  thread's ports and the page's send loop and from the senders' broadcast; a blind box gets
  `heldLook`, its last frames with fog and machines put to 0; a dark box's universes get a level of
  0 in the engine (`Inputs.uniLevels`, `"u:level,..."`, multiplied into each light's master like the
  group masters), so pan, tilt and colour stay where they are. Back from handed over or blind fades
  `uniLevels` up from 0 over the take-back time. A dark universe is dark for every box playing it.
- **Nothing gets through (R43-3).** The bridge page's stats say how many looks a second went out; a
  box that answers nothing gets one frame every `ACK_WAIT` (2 s), which reads as 1, 0, 1, 0. Four
  reports averaging under 0.75 with drops is *stalled* (`Bridge.slow`, `stalledAt`), said as
  *Nothing reaches the box*, and the box is treated like a blind one while it lasts: only the held
  look goes to it, so what piles up on the way is that look. **Firmware, open:** the bridge page
  itself, `src/pages/bridge.html`: with no answer for `ACK_WAIT` it sends the next frame anyway, so a
  silent network fills the socket with frames that all land when it's back (10 looks in 2 ms in the
  review's probe). It should keep at most one message unanswered, drop the socket and reconnect after
  a few seconds without an answer (a fresh socket throws away what's queued), say acks and stalls in
  its stats, and after a reconnect send only the newest frame per universe. That's what the branch
  `fix/bridge-stall-box-id` does (not merged yet): one message out at a time, the socket dropped and
  opened again after 3 s without an answer, and its stats say `acks, unacked, silentMs, stalled,
  since, reconnects`. The app (R44-A) takes `stalled` and `since` as they are when the page says
  them (`Bridge.saysStall`; `stalledAt` is the page's `since`, the same clock), from the first
  report, and keeps it through the page's own reconnect (`reconnecting` with `saysStall` is still
  that stall: no red *lost* bar blinking on top, `alarmed` false then). A page that says
  `stalled: false` is never taken for stalled from a trickle of frames; an older page (no `stalled`)
  gets the inference above.

## Content-Security-Policy and the shared origin

The page carries a Content-Security-Policy as a `<meta>` in `index.html` (GitHub Pages can't send
headers). It's defence in depth: names from show files are escaped everywhere today, and if one
ever slips through, no script from it runs. What it allows, and why:

| Directive | Allows | For |
|---|---|---|
| `default-src` | `'self'` | everything not named below |
| `script-src` | `'self'` | the app's own modules only: no inline script, no `eval`, nothing from another site. The one classic script, `too-old.js` (R42-10: a browser too old for the app says so instead of a blank page; checks `structuredClone`, `Array.at`, `Object.hasOwn`, CSS `color-mix()`, `:has()` and container queries, then the app doesn't start), is a file for that reason |
| `style-src` | `'self' 'unsafe-inline'` | Svelte and three.js set `style` attributes; CSS can't run code |
| `img-src` | `'self' data: blob:` | stage pictures and thumbnails (data: URLs), textures out of a 3D venue (blob:) |
| `font-src` | `'self' data:` | |
| `media-src` | `'self' blob: data: https: http://127.0.0.1:* http://localhost:*` | songs played from the catalogue's hosts and our mirror, a video or song picked from the disk (blob:) |
| `connect-src` | `'self' https: blob: data: ws://127.0.0.1:* ws://localhost:* http://127.0.0.1:* http://localhost:*` | the fixture libraries (jsDelivr, raw.githubusercontent.com), song downloads, add-on repositories (any https address you type), the LuxDMX Link on `ws://127.0.0.1:47920`, a server on this computer |
| `worker-src` | `'self' blob:` | the output thread, song analysis and the crowd as workers; the 40 Hz clock and the video encoder as blob workers; the service worker |
| `manifest-src` | `'self'` | |
| `frame-src`, `object-src` | `'none'` | nothing is framed or embedded |
| `base-uri`, `form-action` | `'self'` | |

The box isn't in it: the app reaches a box only through the box's own `/bridge` popup (a window of
its own on the box's origin, outside this policy) and `postMessage`. The links to the devices' own
pages (the top bar, `app/deviceLinks.ts`: a box at `http://<address>/`, a node Link found, an
OpenFireworks fleet master) are plain `<a target=_blank rel="noopener noreferrer">`: a navigation
to a new tab, which no directive here governs (there's no `navigate-to`, and browsers never shipped
one) and which isn't mixed content either, so the app on https opens the box's http page fine. Only
the origin goes in a link, never a user, a password, a path or a query. The printed sheets (cue sheet,
patch, handover, notes, parts list) open in a tab written by the app, which runs under the same
policy, so their Print button is wired from the app (`export/paper.ts`), not an `onclick`.
`frame-ancestors` (who may frame the app) only works as an HTTP header, not in a `<meta>`: GitHub
Pages can't send one, so it isn't set.

**The shared origin (not solved by the app).** The app runs at
`https://tombueng.github.io/LuxDMX/sequencer/`, and its origin is `https://tombueng.github.io`,
which every GitHub Pages site of that account shares, now and later. A CSP doesn't help there:

- The box's `/bridge` keeps its allow-list by origin. Once a user allowed the sequencer, any page
  under `tombueng.github.io` can open the box's `/bridge` and send it DMX frames. Arming the
  machines lives in the app (`app.sfxArmed`), so such a page could send raw frames to a flame or
  a winch; the box doesn't gate anything itself.
- Everything the app keeps (shows with client names and PIN hashes, My fixtures, songs) is in the
  origin's IndexedDB and localStorage, readable and writable by those pages, and its
  BroadcastChannels (`luxdmx-sequencer`, `luxdmx-senders`) take messages from any of them.

What fixes it: an origin of the app's own, a custom domain or subdomain on Pages (for example
`app.luxdmx.org`), with one move of the stored shows through a backup (Back up all shows, then
Open a backup on the new address); and on the firmware side, a `/bridge` allow-list by full origin
(not the github.io one), and the box knowing which channels are machines and holding them at
their safe value until it is armed itself, which no page can get past. Both are hosting and
firmware work, not in the app.

## A phone as a remote

The phone page draws what the laptop sends generically (a label, a sub line, a glyph from a fixed
set, on/off, a fader's value), so new live buttons need no firmware: the Autopilot, its Energy and
Haze with its level (R35) went out as specials and a fader with existing glyphs (`loop`, `effect`,
`fog`).

The show stays on the laptop; a phone plays its live page through the box. The box serves the
phone's page itself (`/remote`, plain JS, ~14 KB gzipped): no popup, no https, no app. Phones are
where popups and background tabs work worst, so the phone talks to `/ws` directly.

- The box relays: a `/ws` text message `{"relay":{...}}` goes, unread, by role: phones subscribe
  with `{"type":"relay"}`, the laptop's bridge with `{"type":"relay","host":1}`; the laptop's
  messages go to the phones, the phones' (and anyone else's) to the laptop, never back to the
  sender. The box takes 4 pages at a time and closes the newest non-DMX one beyond that (4001).
  4 KB at most (reassembled when it arrives in TCP pieces), valid UTF-8 only, 50/s per client,
  per-client queues like the status pushes, skipped when the heap is short. The bridge popup
  passes relay messages both ways.
- Every message has the four-digit `code` the laptop shows. Phone messages carry the phone's
  random `rid` (new per page load) and a sequence number `n` (the laptop ignores repeats, e.g. a box
  added twice); laptop messages carry `host: 1`, and a phone listens to nothing else. The laptop
  (`remote/host.svelte.ts`) ignores other codes and phones it removed. Not a password, it keeps
  stray phones out. Wrong codes are counted (different codes within 10 minutes, not messages): five
  from one `rid` shut that phone out, twelve from all of them keep new phones out for a minute,
  doubling each time; a new code starts afresh. A longer code or a token in the QR needs the phone
  page (firmware): it takes four digits only.
- Phone to laptop: `hello` (with a device guess for the laptop's list), `tap` / `down` / `up` (a
  widget id), `fader` (id, 0..1), `burst` (fog), `go`, `back`, `bo` (the wanted state), `bpm` (a
  tempo tapped and timed on the phone), `alive` (every 400 ms: what it holds, the page it shows),
  `bye`.
- Laptop to phone, only while a phone is there: `layout` (show name, pages) and `tiles` (each
  control's face without the moving parts: label, colour, symbol, size, whether it holds, a cue's
  main colours and number, an effect's colours), again when they change (looked at once a second)
  and every 10 s for a phone that missed a part; `state` (blackout, the GO bar, and per control on
  / small line / bar / fader) at most 5 times a second (sooner after a press, but never closer than
  80 ms; a fader drag doesn't speed it up) and at least every 2 s, only for the pages phones look
  at (at most 24 pages go to phones). Messages stay under 1.2 KB (one TCP segment) and go out at most one every 22 ms (a phone's queue
  on the box is 4 deep and also carries the status frames); a newer layout or state replaces one
  still waiting. `bye` ends it for everyone, `bye` with `to` for one phone.
- The faces come from `widgetFace()`, the same function the live page's tiles use, so both look
  alike. The phone redraws a page only when a new layout version is complete, and lets go of what
  it holds first.
- Safety: a held button stays held only while the phone says so in `alive`; the laptop lets go of
  anything not mentioned for 1.5 s, and of everything a phone held when it's gone 5 s, sends
  `bye`, is removed, re-joins, or the code changes; a held flash lets go after 30 s anyway (fog
  after its own maximum). The phone lets go itself when its page is hidden or loses focus, a key
  comes up anywhere, or the laptop goes quiet. A removed phone that keeps talking is told again.
- What the phones get (R41-7, `settings.phones`, `remote/phoneRules.ts`): decided on the laptop,
  the phone page being the box's. A guest phone's layout leaves out every control it may not have
  (`phoneMay`: a cue or list button whose risk mark says it fires a machine or pyro, an effect or
  group flash on a machine, a laser, a winch; the Grand master, Blackout, Fade out and Release all
  unless ticked), and `widget()` only finds controls in that layout, so a raw message for one is
  dropped; `bo` from a guest phone is dropped unless Blackout is ticked; GO and Back don't step
  onto a cue with a machine mark. Separate from the lock: the laptop stays unlocked.
- The phone tells the box link from the laptop link: the box's own status frames (10/s) are its
  heartbeat, so a socket that looks open after the Wi-Fi went is still "Can't reach the LuxDMX".
- On the phone: the hold buttons (Blinder, Drop, fog, flashes) are pinned above GO; Blackout on
  takes holding it a moment, off is a tap; when there's nothing to play it says why (no box, no
  laptop, ended, removed) with a code field instead of a dead GO. Over http there's no Wake Lock,
  so a silent looping video keeps the screen on (NoSleep.js).
- The laptop keeps the code for 12 hours across tabs, switches the remote back on after a reload
  of its tab (not in a copy of it), and says so when a phone is waiting for a remote that's off.

## Pyro: the safety design (OpenFireworks nodes)

Real pyrotechnics, so the design starts from what must never happen. The node's interface is its
own doc (draft v0.2a); the numbers all live in `src/model/pyro.ts` (and the same ones in
`test/fake-openfireworks.mjs`), nowhere else.

**One writer.** Exactly one function puts values on a pyro node's channels: `writeNode` in
`model/pyro.ts`. `PyroRun.write` (engine/pyro.ts) calls it for every pyro fixture after the look is
built, so the look, effects, faders, presets and raw channel values never reach those channels.
`output/safe.ts` calls it with "safety off, nothing firing" for the zeroed frames (Blind, page
close, a failed frame), and so do the zeros before a held pyro universe is let go (`zeros` in
`output/thread.ts` and `output/link.ts`). A source scan in `model/pyro.test.ts` fails when anything
else writes there.

**What may fire.** A shot is opened only by `PyroRun.fire`, called from two places: a cue list's
GO (`engine.go` with `by: 'go'`, or a cue's own follow or wait that continues a list a GO started:
`pyroLists`; Auto GO and the autopilot go with `'auto'` and never fire), and a timeline pyro item
played at its moment (`doTimelineNow`, with the item's id as the key so the output thread and the
page can't both fire it). Jumps, seeks, scrubs, resumes, loading a show, renders and the 3D preview
never call it; a pyro moment jumped over is logged as `jumped`. A cue's `delay` puts its shots at
the GO plus the delay. The output thread never fires a song's moment on its own (below).

**Deciding a shot.** Each jack is decided at its own moment, and skipped (logged with its reason,
never queued for later) when: the gate is shut; the safety hasn't been up `LEAD_S` before the moment
(`early`); it's asked for more than `PYRO_LATE_S` (50 ms, a frame at the node's slowest rate) after
its moment (`late`, against the real clock, not the command's back-dated moment), or the output frame
that would carry its edge is built more than `PYRO_LATE_S + PYRO_FRAME_S` (75 ms) after its moment
(`late`, checked in every frame until it's out: lateness is the output frame's time against the
shot's moment, so a page frame 30-40 ms late plus the thread's phase doesn't lose it, PZ-4); the
stream to the nodes had a gap (`gap`, below); its jack fired already in this run (`again`: a jack
fires once per run, `PyroRun.spent`; the page's `pyroForget` command clears a run's jacks when it
ends). `spent` is carried across a hand-over between the output thread and the page (PZ-2): every
`ok` the thread reports is spent on the page's engine too (`PyroRun.spend`), and when the thread
takes over from the page, the page's are sent to it (`{t:'pyroSpent'}`, `spendAll`). A shot counts as fired only when a frame with its fire channel at 255
was handed to Link: the sender calls `PyroRun.handed` with the frames that went (the output
thread's `linkSend`, or the page's `LinkOutput.send` without a thread); a pulse that never got out
is `late`, not "fired".

**The safety window.** `PyroRun` keeps windows (a list in motion, a song segment with pyro ahead)
and a gate: output live (not Blind), Link connected and the pyro universes ours there, this window
holding the pyro lock, the page heard from, the output awake, the machines armed (`app.sfxArmed`),
no blackout. The safety channel is 178 and the key 90 only while a window is open and every gate is
open; otherwise 0 and 0 in the same frame. `upSince` is the frame time the safety really went up on
the wire; a fire needs `LEAD_S` (1.5 s) since then, or `SHORT_LEAD_S` (150 ms, what the firmware
recommends) if it had been valid less than `REVALID_GAP_S` (10 s) before ("valid" counts only frames
that were handed to Link). A fire is 255 for
`PULSE_S` (200 ms, at least 3 frames at 40 fps), then 0. A list's window closes after its last
pyro cue's pulse; the song's after its last moment still to come plus the pulse (`SONG_AFTER_S`),
not at the song's end.

**Gaps in the stream.** The node keeps its safety and every sender's edge history over a gap of up
to `NO_FRAME_S` (2 s, measured on arrival, checked every ~20 ms) and resets all of it after
(firmware notes, "Gaps in the stream"). `PyroRun` keeps the frame time it last handed a pyro
universe to Link (`handed`). More than `STREAM_RESET_S` (1.8 s, the node's 2 s less a margin for
bunched frames) without one, the stream counts as dead: the safety is down in that frame (and goes
out as 0, every fire 0), and once frames go again it rises anew and needs its lead again,
`SHORT_LEAD_S` or `LEAD_S` by the last frame that was handed with it valid. A shot too soon after is
skipped `gap` and said. The lead frames all carry the fire channels at 0, so after a node reset an
edge always starts from 0. A gap up to 1.8 s changes nothing, as at the node.

**A followed clock gone quiet.** A song following a MIDI clock waits where the clock left it when
the ticks stop, and a pulled cable sends no Stop. After `CLOCK_QUIET_S` (0.5 s) without a tick
(`MidiClock.silentFor`) the desk closes the song's window (safety and key 0 on both engines, the
`pyroWindow` command) and says so; the next tick reopens it from where the song is, with the lead
(PZ-8). Following MIDI timecode (R40-4) the same after `TC_QUIET_S` (0.25 s, `app.followQuiet`):
the song freewheels for a second over a gap, but nothing fires on a freewheel.

**Held, looped, slept.** A part going round (Hold part on Live, Loop this part on the Timeline,
R40-7): a pyro moment in it is played the first time through only; once the part has gone round
(`TimelinePlayer.wrapped`), its moments are never handed to the engines (`pyroHeldAt`, noted as
`held` while still due), so there isn't even an `again` try, and the jump back fires nothing (a
jump never does). The song's window is worked out again on every jump and every change of the hold
(`holdRev`), without those moments: the safety goes down over a held part with nothing left in it,
and rises `LEAD_S` before the next part's first moment near the end of each pass (a let-go in the
last bar plays through into it). A window whose next moment is a while off is shut and opened anew
after a jump while playing (the jump has no pause, so the old window would have stayed up). A
lights-only hold (following a clock) hands nothing to the engines until it's let go, and its window
has no moments. After a sleep (R40-10) the song's place is a jump: every moment it slept over is in
the plan's skipped part, noted `slept`, never fired late (the late rule would skip it anyway).

**Where it runs.** The output thread (a Worker) runs the same engine and sends every frame, so a
busy page doesn't stall the pulse or the safety; the page forwards GOs as commands. The thread
tells the page each fire and skip (`{t:'pyro'}`), which builds the run record. The page closing
(`pagehide`) disarms and sends zeroed frames.

**A stalled page.** Stop, Pause, Blackout, Blind, disarming and the phone remote are all handled on
the page and reach the thread as commands (`pyroWindow`, `inputsNow`; Blind with the next page
frame's `policy`), so a page that's fine gets them to the wire in the thread's next frame (25 ms).
A page that's stalled can't send them, so the thread doesn't act on its own for long: the page says
something every frame (`{t:'alive'}`), and when it has been silent for `PYRO_PAGE_SILENT_S` (250 ms)
the thread's pyro gate shuts and the safety and key go to 0 by themselves (the machines' own limit,
`PAGE_SILENT_MS`, stays 5 s). The song items the thread steps during a stall (R40-8) never include
pyro: the thread doesn't know the loop end, a pending Next part or a followed clock that stopped,
so a pyro moment there is noted as skipped (`stalled`) and the page's late command for it ignored.
Worst cases, measured from the moment the page goes quiet: safety and key at 0 on the wire after
at most 250 ms + one thread frame (25 ms) + the hop through Link (a few ms), so about 280 ms; a Stop
pressed on a page that's working: the next thread frame, at most 25 ms plus the hop. A page whose
frames come slower than every 250 ms (a frame of 200 ms and its 100 ms rest) shuts the gate too:
the safety drops and comes back with the short lead, shots in between are skipped, never late.

**One sender per node.** The node tells senders apart by IP and port, and Link sends everything from
one socket, so two windows behind one Link would be one sender, their frames interleaved (a 255
from one and a 0 from the other is a new edge every frame; a second console at safety 0 wouldn't
keep the node shut). Three things keep it to one: (1) the page and its output thread never both
send pyro: the thread sends it whenever there is one (`OutputThread.pyroSends`, from its first
word on, not on a stats message), the page only without one; (2) a Web Lock `luxdmx-pyro` for the
whole origin, on top of the per-show output lock: only the window holding it asks for the pyro
universes (taken when Arm goes on with nodes in the show or a run starts, let go 3 s after neither;
without Web Locks, an insecure page, no window holds it: `PyroDesk.asks` lets a window that wants it
ask Link for the universes, and the gate opens only on Link's `claim ok`, PZ-7);
(3) Link hands each pyro universe to one connection at a time (below), the backstop for a
second browser or another site where the lock can't reach. Refused, the window says "another window
is sending to the pyro nodes", its gate stays shut (`other`), and its shots are skipped and said.

**Link.** A pyro universe is routed `to: 'nodes'` (Link 1.6.0 on): asking for it, and unicast to the
nodes whose ArtPollReply lists that universe, never broadcast or multicast, not to `-to`, in one
protocol (Art-Net; sACN only when the device is set to sACN alone, `pyroProto`; a protocol of its
own for a universe, `protos`, R46-7, never applies to a pyro universe: `linkRoutes`). The first
connection to ask holds it until its routes leave it out or it disconnects; anybody else asking gets
`{type:'claim', ok:false, page, origin}`, and its frames of that universe are dropped whatever its
routes say; when it's let go the others hear `{type:'free'}` and may ask again (the app also asks
again while refused: with a claim alone, `{type:'claim', uni, proto}`, after 100 ms doubling to 2 s,
never all its routes again, PZ-6). A pyro universe is sent from the app only while Link said it's
ours. Link 1.6.1 keeps each connection's routes apart (the last one to name a universe wins, a
connection's go with it), so a refused window can't change another's light routes.

Link 1.6.1 sends nothing to an OpenFireworks node but the frames of a claimed universe from its
holder (PZ-1). A universe is a pyro universe once anybody asked for it (`nodes` or a claim), a page
said so (`{type:'pyro', unis}`, every pyro node's universe in the show, absent ones too, sent on
each hello and change), or a node that plays it is an OpenFireworks node (its ArtPollReply short
name, or RDM manufacturer label *OpenFireworks* with model 1); it stays one while Link runs.
Nobody holding it: its frames are dropped, from anybody, as `auto` too. And no other route (`auto`
to a node listing a light universe, an address route, `-to`) sends to a pyro node's address. When a
holder lets go (its routes leave it out, or it disconnects), Link sends `ZERO_FRAMES` (3) frames of
all zeros to the nodes first, the universe blocked meanwhile; the app sends its own 3 (the last
frame with every node at 0) before routes that let go, before closing its socket when Link is
switched off, and the page's safe look 3 times when it closes (PZ-5). The node ignores broadcast and
multicast for safety and fire anyway; a node that doesn't see our safety shows in PYRO_STATUS byte
30 and the app warns. A Link older than 1.6.1 is given no pyro universe at all (1.6.0 let an
unclaimed pyro universe through as `auto`; 1.4.0 would send an unknown route to an address made of
the word "nodes"), and the app says "LuxDMX Link 1.6.1 needed for pyro" and skips every shot
(`oldlink`). The device pill (and the folded boxes' button) says the version and offers **Update**
(`Devices.svelte`, `tooOld`): the same download as Get Link; done when a new enough Link answers,
and an old one that answers again after Link went away is said as "came back" (a service starting
it again), never as updated. Link 1.6.2's installer checks the same on its side (`versionNow`).

**The first shot** (review47). The Pyro panel's checklist is `model/pyroCheck.ts`, a pure function
of what the panel knows (Link and its version, the window's claim, each node found / its state /
the safety seen, Blind, Arm, the shots and a first cue's delay, overlaps); its buttons only open
things (Get or Update Link, Ask the nodes, the node's own page, on stage, the test cue): none arms
or fires. *Make a test cue* (`PyroDesk.testCue`) writes one list *Pyro test* with one cue, no light
values, `delay` `TEST_DELAY` (2 s, over `LEAD_S`), and puts the deck on it: an ordinary cue, fired
by an ordinary GO, nothing of its own. Record with only pyro nodes selected makes a cue with no
values (the jacks go on it in its Pyro section). A list Record left on its last cue (`recordedOn`,
cleared by any GO, Back or jump through `played`) starts from cue 1 on its next GO
(`engine.goFromTop`, the GO's pyro the same as any GO's). *Ask the nodes* (`PyroDesk.ask`) scans the
rig when a node of the show has no RDM device (pressed, or the panel's poll at most once a minute)
and links the device found at the node's universe and address (`rig.link`). The run report's words
are `afterSaid` / `shotWhy` (`model/pyroRuns.ts`): "the jack says fired" only for `went: 'yes'`; a
shot whose node wasn't asked is "sent, not known"; a shot that didn't go off carries its `cause`
(`notarmed`, `unseen`, `noanswer`, noted by `warnBefore` and `seenCheck`), kept in the file (format
1.22.0). RDM sensor values carry the E1.20 prefix from Link 1.6.2 on (`sensorSaid`): VSYS and VFIRE
in volts, °C only for unit C.

**What the app never does.** Arm a node (owner's decision, 2026-12-26: only the node's web page or
USB). Fire from busking or anything but a GO or the timeline. Fire late. Fire a jack twice in a run.
Send a pyro universe from two windows, or in two protocols. Hold the safety up in Blind, in
blackout, while disarmed, without Link, for longer than 250 ms after the page went quiet, or 0.5 s
after a followed clock went quiet. Let go of a node with its last frame still saying 178/90.

**Worst cases** (from the moment named to the frame on the wire, plus the hop through Link, a few ms):

| What | Worst case |
|---|---|
| Stop, Pause, Blackout, Blind, disarm on a working page | next thread frame: 25 ms |
| The page goes quiet (stalled, frozen) | safety 0 after `PYRO_PAGE_SILENT_S` + a frame: about 280 ms |
| A followed MIDI clock goes quiet | safety 0 after `CLOCK_QUIET_S` + a page frame: about 530 ms (more if the page is slow, then the 280 ms above applies first) |
| Followed MIDI timecode goes quiet | safety 0 after `TC_QUIET_S` + a page frame: about 280 ms |
| Letting go of a pyro universe (lock, Link off, page closed, holder gone) | 3 zero frames before it's free, back to back |
| A shot's edge after its moment | at most 75 ms (`PYRO_LATE_S` + `PYRO_FRAME_S`), else skipped |
| A shot after a stream gap over 1.8 s | not before 150 ms of valid frames (1.5 s if last valid 10 s or more before), else skipped `gap` |
| A shot after a gap up to 1.8 s | fires (the node keeps the safety up to 2 s) |
| A refused window asking again | 100 ms, doubling to every 2 s; at once on `free` |

**What it can't know.** Whether the node actually fired (only what the jack reports after), the
mesh latency to each node (not compensated, out of scope), the node's own sequence mode (SEQ
RUNNING is shown, not handled), the 1 s a node needs after a master change, or a fire the fleet
dropped after its 1 s queue limit (that only shows as a jack that didn't go and the anomaly count).
"Fired" in the record means handed to Link, not received: a UDP frame lost on the way isn't seen
(the pulse is 8 frames, so one lost frame still leaves the edge). The stand-in fleet models the
firmware notes: edges collected into a bit mask per node and sent per 40 ms batch (the same jack
within one batch, from any sender, is one command), a second command for a jack that has fired
refused as "already fired" unless the operator set an override, and the gap rules above.

## Several nodes

- Every universe in the patch has a target: a LuxDMX (through its bridge) or, later, any Art-Net
  node through a LuxDMX acting as gateway (it re-sends those universes as Art-Net/sACN on the LAN).
- One popup per LuxDMX. How many universes one box takes over the WebSocket needs measuring:
  probably around ten on an S3, a few on a classic ESP32 on WiFi.
- The node list comes from the user (address), the box's `/info.json` says which universes its
  outputs use.

## Preview

- A compact version of the LuxDMX universe grid, per universe, live while playing.
- A 2D stage view: fixtures where you put them, RGB as a coloured disc, intensity as brightness,
  pan/tilt as a beam direction. Also how you select fixtures.
- 3D later (three.js; luxdmx.org already has a scene).

## A show that travels (review 50)

A show built at home goes to a friend's party or a club: another box, other lights, maybe an older
app. What it does on the way:

- **Colour on lights without the LED** (R50-2): `render.ts` emitters put a white a light has no LED
  for onto red, green and blue, and amber onto red and green (`AMBER_G` of it on green), as UV goes to
  violet. A light with the LED gets exactly the bytes it got before. `model/madeFrom.ts` counts the
  lights where that happens (by light, not cue), and a swap, a venue, a fit, Bring in and My looks
  say it.
- **One angle code** (R50-5): `model/aim.ts` (`rangeOf`, `scaleBetween`, `aimValues`) is what a type
  swap, a venue, a fit, Bring in, a paste between shows and My looks all use to carry a head's pan and
  tilt by degrees. A look in My looks keeps its head's `range` for it.
- **The home patch is a venue** (R50-4): `fitToRig` saves the patch it starts from as a venue first
  (the one it's on, else *Home*), leaves the lights it can't place as `absent` (removing them is a
  choice, asked for), and saves the house's patch as a venue after, so going home is `useVenue`. A
  venue keeps a light's looks of that venue in `kept` for the same model too (another head range at
  the club), so club and home each get their own back.
- **A newer file** (R50-3): `mend.ts` gets the file's newer version; a value of a known field it
  can't use is kept instead of mended (`keepNewer`), the readers play it as this version can
  (`PRIO[x] ?? normal`, a song button's unknown `do` does nothing, `knownProtos` for Link), and one
  note says them. `format.ts` marks the show `org.luxdmx.savedByOlder` and keeps its version.
- **A missing type** (R50-6): kept dark on its address; `widthOfMissing` gives it the channels its
  mode's name says for `spansOf`, so clash checks still see it.

## A theatre night (round 51)

- **The place survives a killed browser** (R51-1): localStorage is written to the disk late
  (Chromium: 20 to 60 s), so it can't be the record a crash recovery trusts. `store/playPlace.ts`
  keeps one IndexedDB record a show, written on every change of place (`placeKey`: each list and
  its cue; the rest of the snapshot still goes by the 0.4 s throttle) with `durability: 'strict'`,
  one write at a time, the newest waiting one next. `app/placePick.ts` `pickPlace` decides between
  the tab's copy, localStorage and that record and says whether it's sure; `resume.svelte.ts` reads
  the record first (`app.resuming` holds the saves meanwhile, so the start doesn't write over what
  it's reading), and an unsure cold start comes back blind on the newest place it has (`holdBlind`)
  with *Carry on at cue N* through the usual stage question. Measured with a SIGKILL of the browser
  process mid-fade on cue 83 of 120: before, back on nothing with the Preset next; now on cue 83.
- **Release on a play wants holding everywhere** (R51-2): `ui/holdRelease.ts`, the same 400 ms as
  Live, for the deck too. The keyboard and a screen reader (a click with no pointer) release at
  once. `app.releasedPlay` remembers a play let go, and its next GO says what it plays
  (`goFromTopSaid`: the first cue and the lists it starts, the house lights).
- **GO lifts a blackout with a fade** (R51-3): GO or Back on a play while Blackout is on sets the
  grand master to 0 before the GO's frame (`liftFrom`, the engine's copy too: Blackout off goes
  to the output thread at once and the master has to go with it, or one frame of the whole look
  went out at full) and fades it up over the cue's own time (`liftBlackout`), the same ramp as Take
  back. A list of looks keeps the old rule.
- **A cue's time, one notation** (R51-4): `model/cueSaid.ts` `timeShort` (`1 + 2/6 s`) and
  `fadeSaid` in words, used by the deck, Live's rows and the cue sheet.
- **The deck at 120 cues** (R51-5): an Update at cue 60 of 120 froze Program for 0.2 to 0.3 s twice
  (Record about 1.6 s of long tasks). Two causes. Every card re-ran its own deriveds (`cardSaid`,
  the marks, cur/next/sel, all reading the deck's whole arrays): the card is now `CueCard.svelte`,
  fed from a `CardInfo` per cue (`ui/cardInfo.svelte.ts`: plain signals the deck sets only where
  a value changed), so an edit touches the cards whose picture or chips changed. And the pictures
  were `data:` URLs, which Chromium decodes in the task that sets them: `svgImage` now makes
  `blob:` URLs (cached by their markup, the oldest revoked past 600), which load afterwards. The
  review's probe at 120 cues: Update 762 ms of long tasks (the longest 204) down to about 220 (71),
  Record 1625 (252) to 465 (93).
- **Typed cue numbers on Live** (R51-6): `ui/cueEntry.svelte.ts`, only on a page that plays a play
  and only keys nothing else on the page took. `app.jumpSaid` is the one way a cue is gone to by
  number from the keyboard (typed, Ctrl+K): a jump, never `go`, so no pyro window opens.
- **Track sheet** (R51-7): `model/trackSheet.ts` from the same `cueLooks` the cards are drawn from;
  `own` is "this cue names the light", the level is the tracked look.

## Formats

| Format | Import | Export | Notes |
|---|---|---|---|
| Our project file | yes | yes | JSON, versioned, zipped with fixture types and user scripts |
| Open Fixture Library | yes | (via OFL itself) | primary fixture source |
| QLC+ `.qxf` fixtures | yes | yes | |
| QLC+ `.qxw` workspace | yes | yes | fixtures, scenes, chasers, sequences, shows. EFX shapes mapped onto our effects where they match, RGB matrix scripts are close to ours |
| GDTF / MVR | yes | later | open standards (MA3, Vectorworks) |
| grandMA2 XML exports | sequences, effects, presets | no | MA2 can export those objects as XML |
| ChamSys show files | maybe | no | text but undocumented, reverse engineering |
| MA3 / Hog shows | no | no | closed binary formats |
| Art-Net / sACN recording | yes | | from any console, raw channels, no fixture info |
| Wireshark pcap | yes | | same, offline |
| CSV | yes | yes | raw channel frames, for scripts and spreadsheets |
| LuxDMX playback file | | yes | rendered frames, see below |

## Standalone playback on LuxDMX

The app renders the show (effects included) into the box's own format: keyframe every few seconds,
then only the channels that changed, compressed in ~4 KB blocks. The box stores it (128 KB on every
board, megabytes on 16 MB S3 boards), plays it as the lowest-priority source, and falls back to it
when the console goes away. The box never needs to know about fixtures or effects.

## Input lag (R35-9)

The load chip used to judge the page by how much of each frame it worked. With a slow graphics card
the page can be idle while the browser waits on the 3D frame, and presses still take a quarter of a
second to show. So every press and key (`watchInput`, capture phase, passive) is timed from its
event's own timestamp to the frame after the next paint (rAF, then a message-channel hop), one at
a time; the typical one (p75) of the last minute is the chip's **Slow to react** at 100 ms and
more, with the worst one beside it. It only says what helps (2D or hidden stage, smaller 3D
window, lower quality, hardware acceleration); it never turns the 3D's frame rate down by itself.

The phone layout's hits bar (R35-8): Live at 700 px and narrower puts the page's Autopilot,
Blinder, Drop, a fog or haze button and Blackout in a fixed bar at the bottom (the same tiles,
the same holds), padded by the safe-area insets, and pads the page by the bar's height (less the
home bar's, which the app already keeps clear of) so the last row scrolls clear of it. Not while the page is edited. A play (R36-10) gets GO and Back there instead
(a theatre tablet rests where the bar is, so no Fog and no one-tap Blackout under the hand);
Blackout stays once, in the GO strip, with the lock's hold.

## Under load (round 53)

- **A reload goes back at once** (R53-1): since R51-1 every start waited for the IndexedDB place
  record before putting anything back, and the Live page was up meanwhile with nothing playing and
  the grand master at 1 (0.4 to 0.8 s with the machine loaded: a reload in the middle of Fade out read
  1, a press in that window acted on the empty state). `resume.freshTabCopy`: a tab copy written at
  or after `performance.timeOrigin` (1.5 s slack, as `pickPlace`) is the old page's pagehide write,
  and the durable record is only ever written together with a tab copy, so nothing durable can be
  newer; it's applied at once, as before R51-1. An older tab copy (a crashed tab reloaded, a copy
  from an old session) still waits for the read. Measured `p.at - timeOrigin` on a real reload: 58
  to 101 ms. `reload-at-once.app.test.ts` holds the read back and checks both.
- **The disc click in `rings.spec`** (R53-2, the test, not the app): it took the disc's spot while
  the disc was selected, let go of the selection and clicked. Letting go changes the layout round
  the stage (the canvas 28 px taller, the disc 12 px up), and on a slow page that change won the
  race. The click picks from the camera's matrices and the hit boxes, both as of the last frame
  drawn, so it finds what's on screen; the governor (`EVERY`) only spaces the frames. The test now
  lets go first and clicks once the spot holds over a drawn frame.

## Under load (round 54)

- **No screen until the show is back** (R54-1): a start that waits for the durable record (a tab
  copy older than the page: a crashed tab reloaded, a copy from an old session; a cold start) drew
  Live empty meanwhile, and a press there (Space, a tile, a fader) acted on nothing: Space in the
  held window started the first list at cue 1 on the empty state, the resumed place then landed on
  top. `resumePlayback` returns a promise (`app.resumed`) settled once what was kept is back or known
  not to be (the read, then a cold start's ask of the other tabs), and `main.ts` mounts the app after
  it. Holding the presses beats queueing them: a GO pressed on an empty page and played 0.5 s later
  on the real one is a GO nobody saw coming. Meanwhile `#app` shows *Picking up where it was…*
  after 120 ms when there's a copy to pick up (`app.pickingUpSay`; a first visit shows nothing).
  Nothing goes out meanwhile either (`quiet` until a playback is applied, so the box holds its look).
  The read is given up after `READ_WAIT` (2.5 s) and taken as `'failed'`: the tab copy still goes
  back, a cold start comes back blind and asks (`pickPlace`), and an answer after that is dropped.
  Before this there was no limit: a store whose open never answered left `resuming` set for good
  and nothing written over it. `gig-presses.spec` holds the store's open in the page (Space and a
  click in the window do nothing, the show is the one before the reload) and never lets it go (up
  after 2.5 s, as it was); `reload-at-once.app.test.ts` checks `resumed` and the limit.

- **A click picks from the camera as drawn** (R54-2): round 53 said the click picks from the
  matrices of the last frame drawn, and that held only while nothing moved the camera between two
  frames. A view button or a view put back sets the position and calls `controls.update()`, whose
  `lookAt` brings the world matrix to the new position with the old turn (neither the picture on
  screen nor the next one); a lens or size change makes the projection new before it's drawn. Such a
  click hit nothing (`stage3d.spec`: Side, then a click on the light as shown, same task: `null`).
  `drawnCamera.ts` keeps a copy of the matrices right after each frame (after the overlay), and the
  click's ray, the double-click's and the tests' `screenOf` go by it. The hit boxes were already the
  drawn frame's.

- **`busking.spec` Looks: on the bar** (R53-F1, the test, not the app): it pressed 3 and read the
  waiting look in the next evaluate. Pressed 26 ms before the bar line (beat 7.947, the wait for 8),
  the look was played on the first frame past it and the read (beat 8.06) found nothing waiting,
  which is the app doing what it should. The key now goes to the page's handler and the wait is
  read in the same task, so no frame comes between. Under load: 2 red in 30 and 1 in 40 before.

- **A take's replay on a loaded machine** (R54-4, record-set.spec R49-1 off by 74 ms once under
  load): the replay itself drifted, not only the test's sampling. Two things depended on when a
  frame fell. `engine.atMoment` did a thing due between two frames as of its moment only a quarter
  second back, and the clock-stepped e2e (0.2 s steps) on a loaded page has frames 0.3 to 0.5 s
  late: a GO's fade, a chase's start (for good) and a follow-on (the same 0.25 s cap) counted from
  the rest of the way. Now `AT_MOST_BACK` (2 s) for both. And the FX speed fader a take recorded was
  set by the frame that played it, and the effects went on at the new speed from the frame that saw
  it: an effect bar, a cue's chase by time or on the beat were off by the frame's lateness times the
  change (2x: half of it, so 148 ms late in one replay against the other is 74 ms of chase), on
  the wire also by when the output thread got it. `fxSpeedAt`: the moment FX speed took its value
  (the setter on the app: `engine.now()`, which is the item's moment inside `atMoment`), copied to
  the engine every frame and sent to the thread with the value; an effect whose FX speed changed
  goes on from where it was then (a bar: its place on the line through the last two frames; a
  tempo effect: worked out at that beat, its glide back onto the beat from there; by time: at that
  moment). Not said (the engine on its own, the tests), the frame that sees it, as before. A Fade
  out on a take played late starts that far on. `effect-anchor.test.ts` plays cues and the four
  kinds of effect with FX speed moves at frames 25 ms, 0.2, 0.37, 0.45 and 0.61 s apart: the same
  frames (red before for all of them).
  The test's sampling was off too, which is what stayed red once with the app fixed (1 in 5 under
  load): a sample is the song time before and after a read of the wire, and a read stalled for 0.88
  and 1.9 s once each, so a GO's 1 s fade showed halfway in one replay and done in the other at
  "the same" place (spans p50 72 ms, a dozen of 280 over 0.12 s). `step()` now reads the wire again
  until the span is under 0.1 s (ten tries, the shortest kept), with the output thread's frame of
  lag (30 ms) before it counted in. With that, one more: the strobe's while was fixed at 71.9 to
  73.6 s, but the take has it where the busk pressed it, the first step past 72 and past 73, and on
  a loaded machine the release was at 73.8 and later: a blink sampled after 73.6 was compared as a
  steady frame. The window now comes from the take's strobe moment.
  Two FX speed moves played in one frame (a fader dragged on the take, under load) went from the
  last one's moment, and an effect bar with a Speed curve took its place on a straight line through
  two frames: both done in round 56, see R54-1 below.
- **Every move of a drag** (R54-1, round 56): the app keeps FX speed's moves of the last 10 s
  (`app.fxMoves`, each with its moment and a number counting up; at most 64), copied to the engine
  every frame and sent to the thread whenever the list is another one (a drag there and back to the
  same value goes over too). Each effect keeps the number of the last move it went through
  (`fxn`), and a frame walks it through the ones after, in order, each at its own moment
  (`Engine.fxWalk`): a bar adds its offset for each, a tempo effect works out where it is at that
  beat (its glide from the last musical one), one by time takes its anchor there. A move played by
  the song carries the effect bars' places from their curves at the item's own song time
  (`player.itemAt`), so a curved bar is exact whatever its speed did between frames; a move by hand,
  the bars' places where the song is. Not said (an engine on its own, the tests), the old way:
  FX speed at `fxSpeedAt`. `effect-anchor.test.ts` replays a drag (1 to 3 over a second, 3 to 1 over
  half) at frames 0.2, 0.37, 0.45 and 0.6 s apart against 25 ms, for bars, a curved bar, cues by time
  and on the beat: red in all five before. The glide back onto the beat picked its bar line by
  `bar - b0 < 1`, and a move exactly a beat before one landed either side on float noise of the
  moment's beat; now with 1e-9 of slack.

- **The box a cold start carries on with** (R53-3, `song-resume.spec` R40-5 *box got 0 frames
  after Connect*): reproduced under load, 7 red in 7 on this branch before the fix and 1 in 3 on
  master's code. A probe in the page said the cold start's record named no box (`carryOn.boxes`
  `[]`), so the fake box was "not the box it was on stage with" and it stayed blind. The browser
  restart closes the box's window first and then the page, whose last write (pagehide) kept only the
  boxes connected at that moment: none. Which record the start then took (that one or an older
  durable one that still named the box) went by a race in the test's own init script, hence only
  sometimes. `boxesOnStage`: none connected (and none handed over), the last boxes it was on stage
  with are kept. `show-travels.app.test.ts` closes the box before the last write: the record still
  names it and the same box carries on, by id and by address. After: 5 green in 5. Why the rate
  was higher on this branch than on master isn't pinned down (the same machine load, different
  runs); the race itself is gone either way.

## Under load (round 56)

- **The first frame after a crash and Reload** (R55-F2a, `song-resume.spec` R40-9: one frame of the
  cue before, 161 ms into the next one, in a full run). The app, not the test. A probe in the
  reloaded page (every message to the output thread, every frame the page sent a box itself) and in
  the box's window (every frame it sent on) had the song put back at 17.2 s, then nothing from the
  page for 2 s (the app is drawn only once the show is back, R54-1, and that took this long under
  load), then one frame that worked out and sent the look first and played the song's late GO for
  the cue it had passed meanwhile only after it (`timeline.tick` came at the end of `frame`, after
  the output). Right after a reload the box is served by the page itself for a moment, until the new
  output thread has the box's channel, so that frame went out: in a red run the page sent cue 9 with
  the song at 19.3 s, 1.39 s into cue 10, and the wire had it 56 ms later. Two changes. A frame that
  comes 0.1 s or more after the song last played what was due (the thread's `SONG_STALL`) plays it
  first (`app.songTick` at the top of `frame`; frames on time are as before: the song's tick after
  the output). And `resume.applyPlayback` tells the thread where the song is the moment it's put
  back (`app.songToThread`), so a box the thread already serves gets what the song passes while the
  page is being drawn from the thread, at its moments (R40-8); its first `song` message came with
  that late frame before. `song-resume.app.test.ts`: the thread has the song before any frame, and a
  frame 0.2 s past a cue after a reload sends that cue (red before: the cue before). Under load
  (vitest looping next to it): 1 red in 20 before, 4 in 25 with the probe in (it adds work), 1 in 20
  with the thread's part alone; 0 in 30 with both.
- **The strobe's while and the fades in the replay test** (R55-F2b, `record-set.spec` R49-1, the
  test): a replay had a single sample in it. Every sample stepped the clock 0.2 s and then waited for
  two reads of the wire to agree, and in the strobe the wire changes ten times a second, so that wait
  alone ran long on a loaded machine while the song went on. In that while a sample now takes no
  clock step and doesn't wait for agreement, only the read with the song time round it (which is all
  the blink comparison uses). Two samples or more in it are still required in each replay. Under
  load the old way got 2 or 3 there in each of 6 replays (one fewer is red); now 10 to 41 in 20.
  The related runs then caught the same thing in a fade: replay A went 2.3 s without a sample (the
  reads agree only now and then while every frame changes), B had one halfway (180 between A's 255
  and 0) and it was off from both ends. Not waiting for agreement anywhere was worse (2 red in 4:
  reads before the thread caught up, and many more halfway in fades). So the measure got it: where
  none of A's samples is within 0.05 s, B is also held against A's frame for that moment on the line
  between A's sample before and after (the saved reds: all off samples gone; the same replay a
  second late still 37 to 40 off, the test wants more than 5). 6 in 6 green under load since.
- **The 200 discs cost test** (R54-2, unit): one run of each cue, so a busy moment on one of them
  failed it. They take turns now over 12 pairs of 10 frame blocks and the middle pair decides
  (rim cue under 3x the whole-light cue plus 5 ms). A probe of 50 under load with two more test runs
  next to it: the paired middle ratio 1.7 to 2.8, never over; the quickest block of each went to
  4.5 once and one run of each was red 1 in 50.
- **Codes tried on the phone remote** (R47-F1, `round32.spec` R32-13, the test): the three red full
  runs (46, 47, 48) all read *6 wrong codes from 2 phones* where the test types 5 from one phone id.
  Round 49 took 5 or more (2606792) and full runs 49 to 55 were green, but where the sixth came from
  wasn't known. Caught here, with the other ids logged: in a run of remote.spec then round32 under
  load, R32-13 saw a second phone guess an old code (`f9mgagfl` with `1565`; `9ixtx37t` with `5311` in
  a second run). The phone was a test's: a context a test opens with `browser.newContext` lives as long as
  the worker's browser, and tests that passed without closing their phone (the staff-page one in
  `remote.spec`, three more in hold-part, round35 and round35b) left it knocking on the shared fake
  box with the code of a laptop long gone. (A red test isn't it: Playwright starts a new worker
  after one, browser and all.) Every e2e test now closes the contexts it opened (`helpers.ts`, an
  automatic fixture: a test that opens a phone and passes, then one that counts the browser's
  contexts, red without it, green with), and R32-13 still logs any other phone it sees. Under load:
  R32-13 alone 10 in 10 green; remote.spec then round32 with the old helpers had the stray phone,
  seven phone specs with the new one none.
- **The phone's Tap under load** (found on the way, `remote.spec` "a phone plays the live page" and
  `round35.spec` R35-2, the tests): both read 104 to 106 BPM for taps meant 500 ms apart, red in 4 of
  the phone runs above. They clicked and then waited 470 or 500 ms, so every click's own time
  (slow on a loaded machine) went into the gap. The taps go on a fixed beat from the first one now;
  4 in 4 green each since.
- **The scrub's message** (found on the way, `timeline.spec` "scrubbing never fires anything", the
  test): the *follow the playhead as you drag* message stays 9 s from the drag's start, and the
  test looked for it after six sweeps over the lanes, which took longer than that on a loaded
  machine (by then the load chip's own message had the free spot). It's looked for as the drag
  starts now; 3 in 3 green.

## Under load (round 58)

- **The message's drop-in on Live** (R56-F3, `live.spec` "a message sits in the GO bar", red in two
  full runs in a row): the app, not only the test. A message on Live sits centred in the GO bar's gap
  with `transform: translate(-50%,-50%)`, and its `toast-in` keyframes animated `transform` too
  (`translate(-50%,-6px)`), which replaced the placing one for the 0.16 s it ran: the box started
  half its height lower (a probe sampling every frame: 10.6 px past the bar's bottom, over the top row
  of tiles, at 0 to 30 % opacity) and slid 18 px up instead of dropping 6 px in. The keyframes move
  the box with the separate `translate` property now, which adds to whatever `transform` places it.
  Why only under load: the step before (Ctrl+Z) put up its own message, and a message that comes
  while one is up only changes the words (no new animation); on a loaded machine the steps took
  longer than that message's 2.2 s, so the test's message came in fresh and was measured mid-slide.
  The test clears the message first now and checks every frame of the drop-in: red every time on the
  old CSS. Under load: 0 red in 15 before (the old test, alone: it had to miss the old message by
  luck), 10 in 10 green after.
- **The take over a resize** (R57-F2, `stage3d-video.spec` "a take goes on while the window gets
  narrower", the test): the stage isn't built again on a resize while a take runs (`ui.recording`
  holds the layout), so a real recording goes on. The red run's error was at the column of the
  last read, after Stop (`__stage3d.take()` at 1:24 of the evaluated function; the reads before it
  have `!!` in front): Stop lets the layout catch up with the 1000 px window (the tablet's), the
  desktop stage goes, its hook with it, and the tablet's stage is built (a dynamic import and a scene)
  before it sets its own. On a loaded machine the read fell in between. The test marks the hook
  before the resize, checks the same one is there with the take after it (the same stage, never
  rebuilt), and after Stop waits for the new stage's hook with no take on it. Under load: 0 red in 12
  before (a 1.5 min test), 6 in 6 green after.
- **Three tests that timed the machine** (R56-F1, the tests). `a11y.spec` "live edit with a control
  selected; add fixtures and the library" did three audits and the library's search in one 60 s test.
  Split in two, each audits what it did: under load the halves took 15 to 29 s and 41 to 52 s (4 runs
  each), so together, less one setup, they were at or over the 60 s; the library half gets 120 s like
  the theatre audit. The markMoves golden ran the whole play three times in one test: 20 s of its 30
  under load; now three tests of 5 to 7 s each with 90 s. `plan.app` *Stop effects* waited on the real
  clock with a tick every 25 ms, and a busy machine gave those waits a handful of frames while the
  effects fade in and out by frame; it runs on a stepped clock now (25 ms a frame, the same waits).
  None of the three went red in the load runs here (the vitest loop: 1 red full run in 18, before its
  log was kept), so the before rates are from the round 56 and 57 full runs.
- **Two more caught in the related runs under load** (the tests): `fixtures.spec` "real fixtures
  drawn as what they are" loads two library files and the 3D stage, which alone has 45 s, in a 60 s
  test: 120 s now. `my-lights.spec` "it fits across on a phone" looked for Check the patch's heading
  for 8 s while the dialog's part was still loading: it waits for the parts first (`dialogsLoaded`,
  15 s). The 3D specs (`stage3d-feel` above all) went red one after the other with the vitest loop
  next to them (load average 35 on 16 cores, page reloads past 90 s) and were 39 in 39 green without it.
- **The Live row's fade hover** (R56-2): the card's chip said *Fade 0 s, …* and the Live row
  *fade 0 s, …*, and only the card said *(at the tempo)* for a fade in beats. One `fadeTitle` for both.

## A replay is a function of the song's time (round 59, R58-F1)

`record-set.spec` R49-1 (a 2-minute busk recorded with no song, replayed twice) went red under load in
rounds 53 to 58, and each time the test's sampling of the wire got patched. This round asked the
other question: does the app's replay itself ever send something else for the same moment?

**The tap.** The output thread keeps, on request, every frame it works out: the engine moment, the
song's place it was worked out for, an FNV-1a hash of every universe that went out and the first
channels of the universes asked for (`thread.ts` `TapFrame`; `OutputThread.tapStart / tapTake /
tapStop`, on `window.__luxdmx.thread` in a dev build). Off, it costs one check a frame. It also says
how many lights the strobe limit's backstop held back in that frame (`gate`, see below).

**The evidence.** `replay-pure.app.test.ts` runs the app with the real output thread in the same
realm (a Worker stand-in that hands every message over as it goes, fake timers for both), records
the e2e's busk once and replays it from the top. With the page's frames 25 ms apart in one replay
and 20 to 700 ms apart in the other, the thread's frames at the same song times (to the ms, 4703 of
them) differed in 95, in 15 stretches, before the fix:

- a take's **flash** (8.0 s) and **strobe** (72.0 s) went out when the page's frame played them, and
  ended at the page's frame after their end: up to 0.7 s late, off by 153 and 204;
- the **grand master** (12.0, 14.5 s) and a **group master** (104 s) the take moved: the page set
  them at its frame and told the thread then, the wire up to 0.7 s late, off by 51;
- the **FX speed** move (38 s): the chase on the wire at the old speed until the page's word came
  (off by 255 for 75 ms; once it came, the thread walked the move from its moment, R54-1);
- a **cue, a blackout, an effect bar, Release all**: the thread waited for the page's command unless
  the page was 0.1 s late (`SONG_STALL`), so the frames between the item and the command had the look
  before: one frame on time (off by 255 for a blackout, 6 for a fade's first frame), up to 0.1 s
  under load.

The page's own frames (the screen, and the wire of a box the thread doesn't serve) also played the
song's items after working out the frame, so a frame at 12.011 s had no grand master move from 12.0
on time and had it when late (R55-F2a only moved late frames).

Under load, the old e2e on master's code: 1 red in 4 (*samples off: 0.3536*, the first replay's
first sample at 1.57 s, a test artefact), the same as rounds 53 to 58: the wire reads timed by the
test made noise on top of the real differences above.

**What changed.**
- **The thread plays the song's items itself** on the song's own clock (`own` in the `song`
  message), in the frame that gets to them, each at its own moment, and skips the page's commands
  for them (the ids, as R40-8 did in a stall). It plays up to `stop`, the next place the song
  doesn't just run on through (a held or looped part's end, a Next part's bar line, the song's end:
  `TimelinePlayer.threadUntil`). Still the page's: a song's pyro (in a stall only noted as skipped,
  never fired from the thread), a burst's machines, the tempo, the haze, and a song followed from a
  clock outside (it can stop with that clock: the stall rule only).
- **A take's hands on the thread**: a fader to the grand master (with its fade), a group master, FX
  speed (with its moment, `fxSpeedAt`) and FX size; a flash of a group, of a list, of what's lit. The
  page sets the same values when it gets there and tells the thread: nothing changes then.
- **Timed holds** (`Engine.timedLive`, `ownTimed`): what a song's item holds for its seconds (a take's
  flash, a burst) is on from one engine moment to another on the engines' live layer, worked out by
  each frame's own moment, not put in `live` and taken out at the page's next frame. The page's
  `holdOn` takes the times (`app.holdTimes`); the thread's own copy for an item it played first gives
  way to the page's (same key). A list's flash ends at its moment on the thread (`flashEnds`).
- **"Strobe on what's lit"** goes by what the lists light at the flash's moment (`Engine.litAt`: the
  cues' own levels, the programmer's), one function for page and thread (`engine/hands.ts`); it went
  by the page's last drawn look.
- **The grand master's fade** is on the engine's clock and goes to the thread as a fade
  (`Engine.gmFade`, worked out at each frame's moment); it was stepped by the page's frames on
  `performance.now()` (so an e2e's clock steps didn't move it either).
- **The page plays what's due first**, then works out the frame (`app.frame`), every frame.

After: the same test, 0 of 4703 frames off with the page's frames 20 to 700 ms apart or frozen for 2
s at 60 s; with the thread's own frames late by up to 300 ms, each of its frames lies between the
dense replay's two around it; the page's own frames at about 165 probe times (every second, and
just after each item) within a count. A replay shifted by a second is off (the test wants more than
5 stretches: the measure sees a difference).

**What still depends on the frames before.** The strobe limit's backstop (`engine/flashLimit.ts`
`FlashGate`) remembers what went out: no light starts a flash sooner than 1 / limit after its last
on the wire. A thread that sent no frame for 150 ms never sent the dark half of a blink, so it has
no rise to hold back where a thread on time does (seen: a chase fading out at 45.3 s, a strobe's
end at 73.1 s, held at 0 for 125 ms in one, 204 in the other). That's the promise doing its job on
what really went out; a pure one would have to work out the missed frames after a stall, or let a
flash through. Left as it is, said in the tap (`gate`), and the tests count those frames apart
(well under 1 in 20). The other things the engine keeps between frames were checked and are by
moment: fades and follow-ons from their start (`AT_MOST_BACK`), effects from when they came on and
each FX speed move (R54-1), the beat clock as a line through time, blinks by time since the song's
start (`strobeFrom`), the programmer fade (a hand thing, never on a take).

**The e2e** compares what the thread says it worked out (the tap), played at the real clock's pace,
not wire reads timed by the test. Two real replays' frames never fall at the same moments (each
25 ms from its own start, and a loaded thread's later), so each of the second's frames is held
against the first's within 40 ms either side: every channel inside what the first has there, give
or take a count and how far the first's fastest fade moves between its two frames round it. That
slack is for a chase stepping on while a fade runs (a channel goes from one curve to another between
two frames; the first try, strictly between the two frames round it, was red on 4 such frames of
4710 in the first run under load, all of them that). A step, a master or a flash a frame or more off
is still off; frames the strobe limit held back are counted apart. The wire's last frame must be the
tap's last, a replay shifted by a second must fail (1750 frames off), and the strobe blinked in both.
Under load (a full vitest run looping beside it, nice 19, one worker): the old test and old code
were red 1 in 4 (samples off 0.35 s into the take, the replay's start read late by the test). New
code with the strict first measure: red in both runs that finished, only on the chase-over-fade
frames above. New code, final measure: 4 in 4 green, about 4700 frames compared a run, 9 to 19
held by the strobe limit.

One thing the timed holds broke and the related e2e caught (the demo beat's blinder and a fog
moment at 0:00 on a fresh page): a burst is a timed hold now, not in `live`, so a page that had
played nothing yet still thought it had nothing to send and kept the boxes quiet. The quiet check
counts the timed holds too (and Release all / another show clears them); a unit test starts quiet
and wants the burst sent.

## The rest of a song is a function of its time too (round 60, R59-1)

Round 59 moved a take's hand presses onto the output thread. It left a list of things the page still
played or worked out at its own frame. This round measured each of them with the tap
(`src/song-pure.app.test.ts`, the rig shared with `replay-pure` in `src/replay.testkit.ts`): a
programmed song (not a take), the same song followed from a MIDI clock and from MIDI timecode, and a
cue list on its own, each played with the page's frames 25 ms apart, then 20 to 700 ms apart and
then frozen for 2 s, the thread's frames compared at the same song time (or time since GO) to the ms.

**The evidence, on master's code** (random spacing; the freeze only differs where a frame of it falls
inside the curved bar):

| what | how far off | where |
|---|---|---|
| a burst's start (Blinder, Strobe, fog) | 255, up to 150 ms late | the hold's `from` was the item's moment, but the thread only got it with the page's frame |
| a take's tempo moments under a bar on the beat | a chase step (255) for the bar's length | the thread glided onto the page's beat (`steerBeats`), and the page put the show's tempo back at its next frame (`app.bpm`) |
| the haze fader (haze on) | 102 for 0.6 s | the page put the level into `live` at its frame |
| an effect bar's Speed and Size curves, FX speed moved on it | 255, the whole bar (also with the freeze: 20 stretches) | `fxOver` and `fxPhase` were the page's last frame's |
| a list's level lane | 1 to 4 counts all song long | `levelOver` the same |
| a song's own tempo (the beat, clock-followed songs) | single frames at step edges, 255 | the page's beat each frame, glided onto |
| a song on a MIDI clock or timecode | all of the above | the thread only played its items in a stall |

Numbers: programmed song 1013 of 2623 frames the same (148 stretches), freeze 2549 of 2639; MIDI
clock 957 of 1573, timecode 953 of 1573. A cue list with a follow and a wait cue: 0 off already (the
engine's follow-ons are by moment).

**What changed.**
- **Bursts on the thread.** It plays a burst like a take's flash: a timed hold from its moment for
  its seconds (`ownTimed`, key `tl:<attr>`, the page's copy takes over by key). The values are one
  function now (`engine/hands.ts burstValues`, also the page's and a render's). Machines too: the
  hold ends at its moment by itself and the fog limit is the engine's, so nothing can stick on.
- **What hangs off the song's place is worked out by the thread** for each of its own frames while it
  plays the song (`songPlace`): the curves (`curvesAt`), how far a bar with a Speed curve has got
  (`phasesAt`), the level lanes (`levelsAt`), and the beat when the song says it (its tempo, or a
  take's tempo moments while the show's tempo counts). The page sends what it needs with the items
  (`SongMeta`: tempo, parts, lanes, span, the show's tempo) and the tempo source (`tempo`, `beats`).
  The page's own values are kept and come back when the thread stops owning the song (paused, held).
  While the beat is the song's, the page's beat words and tempo aren't taken (`songBeat`).
- **A take's tempo** is played on the thread (setBpm and the beat at its moment), and `app.bpm` is the
  take's tempo while its song plays. Before, the page set it and put the show's tempo back at the next
  frame, so the page and the wire ran at different tempos. User visible: the tempo shown is the
  take's, and a Tap during the replay is overruled (GUIDE.md).
- **The haze is an engine input** (`Engine.haze`, under `live`, paused by the engine's Blackout) and
  the thread plays the haze fader item, rounded as `setHazeLevel` rounds.
- **FX speed on a curved bar**: the thread's own move carries the bars' places at its moment (`ph`),
  and a move by hand on the page takes them at the song's place at the press (`placeNow`), not at the
  page's last frame.
- **Songs on a clock from outside**: the page sends the clock's last word (`SongExt`: place, moment,
  rate, `max`, `early`) with every word as it comes (`clockWord`, a background tab's late frames
  don't hold it up) and the thread works out the song's place the same way `extNow` does: at most
  `max` past the last word, so a clock that stops stops the song there too. With that the thread
  plays such a song itself (`threadUntil` no longer says no for it). Determinism here is "same clock
  words, same output". The words come through the page (Web MIDI is main thread only): a page that's
  frozen hears no clock, and the song stands, as it did.
- **Moments to the microsecond** (`toMicro`, page and thread): worked out from different frames or
  clock words the sums' last bits differed, and a strobe burst ending right on a frame was on in one
  replay and off in the other.

After: 0 stretches off in all six runs (programmed, MIDI clock, timecode; random and freeze), and
with the thread's own frames late by up to 300 ms each of its frames lies between the on-time
replay's two around it. The curved chase near its bar's end steps faster than the strobe limit lets a
light blink, so there the backstop holds lights in both replays (about one frame in ten, counted
apart, see round 59).

**Pyro (not changed, an open point).** A song's pyro moment is still fired by the page: its command
reaches the thread at the page's frame. Measured on the thread alone (the page's frames G ms apart,
three phases each): G = 25 fires every time, 20 ms after the moment; G = 60 and 90 fire 2 of 3
(the third "late": asked for more than `PYRO_LATE_S` after its moment); G = 110 fires 1 of 3; G =
150, 300, 700 never fire ("stalled", the R40-8 rule). So on a loaded page whether a shot fires depends
on where the page's frame falls. The thread now knows up to where the song runs on by itself
(`stop`), which was the reason it never fired one; firing a song's pyro there (with the window,
Arm, Blind and the node writing last as they are) would make it a function of the song's time.
That changes the safety model, so it's left for the owner to decide.

**What still isn't a function of song time.** The strobe limit's backstop (round 59). A song
followed from a clock whose `tempoSource` is `clock` (a MIDI clock's tempo): its beat is glided onto
the clock's by the page (`alignBeat`), not checked here. Ableton Link isn't a clock source in this
app (LuxDMX Link is the output), so there was nothing to check for it.

**The e2e** `song-determinism.spec` plays such a programmed song twice at the real clock's pace and
compares the taps the way `record-set.spec` does (the measure moved to `e2e/tap.ts`). Under load (a
vitest loop beside it at nice 19, 4 workers) master's code was red 3 of 3: 1 to 6 stretches off in the
curved bar and the beat bar (17.0, 18.0, 22.0, 27.9, 30.0 s and on, a chase step, 183 to 255), strobe
limit holding 52 to 59 frames. This round's code: 3 of 4 green with 35 to 43 held; the fourth had one
frame off at 32.031 s, and that was the measure: a chase lit PAR 1 right as its bar ended and the
release faded it down, both between two of A's frames, and B had its frame on that fade (207 where A
had 184 15 ms later, falling 1.5 counts a ms). `near` now takes a frame that lies on the line of A's
two frames after it, or the two before, as on that fade; the saved replays pass with it, and the same
replay 50 ms late is still off in 129 frames. With that, three more runs under the same load: 3 of 3
green, 33 to 36 held.

`record-set.spec` under the same load (one run) had one frame off in its 2-minute busk: 73.665 s, PAR 1
dark in B, 204 in all of A's frames round it. The take's strobe flash ends there, and a blink of a
light that can't strobe is `blinkOff(now - strobeFrom)`, a function of the song's time counted in
frames: its next dark half began at about 73.662, a few ms before the flash let go. B had a frame in
those few ms, A didn't (73.658 and 73.682). Both replays are right; the state lasted less than a frame,
and the frames after it in B are the strobe limit holding the light (counted apart). Open: `near`
can't tell such a sliver from a late step without knowing the flash's end, so a take whose strobe
lets go right on a blink edge can still go red now and then.

## Show them everywhere a swap is said, and an OFL file's maker (round 60, R58-1)

- **What to check** in the message of a swap that's said in a toast (the light's Patch tab, its type or
  mode; a venue; anything through `sayOutOfRange`) when one of its lines is about some cues: it opens
  `ui.swapCheck` (ui/SwapCheck.svelte), the same `SwapReport` as Replace's done screen, Show them and
  Move by the stage in it. A toast has one button, so What to check takes the place of Move by the stage
  when both apply (the dialog has the other). Nothing about cues: as before.
- **A CSV of the patch** returns the swap's lines with it (`applyPatchPlan(...).swap`, only when there
  are some) and its dialog stays on them after Apply instead of closing; the toast with Undo still
  comes. A step can't leave its note behind for the next one (round 57), so this is the only place
  they can be shown.
- **An Open Fixture Library .json keeps its maker.** The format has no maker field: the library keeps
  it in the folder (`fixtures/<maker>/<fixture>.json`) and the site downloads it as
  `<maker>_<fixture>.json`. A file came in as *Imported*, so `olderType`'s maker and model never found
  the show's type. `import/file.ts oflMaker` looks it up in the shipped index: the file name as a key,
  then the fixture part alone (one light of that key), then the model's name when only one maker has
  it. Not found, or no index (offline before it was ever fetched): *Imported* as before. The index is
  the app's own file, so this costs no network.

## Weak hardware (review 52)

What a weak computer (an old 4 GB laptop, a Raspberry Pi 4, a cheap Android tablet) gets:

- **Where a new show starts** (`perf/gpu.ts` `draws3dFast`): said outright (`luxdmx.seq.gl`) wins;
  then what the 3D stage measured here before (`luxdmx.seq.glseen`: `frameTook`, the median of its
  frames 20 to 80, frame to frame or its own drawing if that's more; over 100 ms is `slow`, under
  40 ms `fast`, once a page); then the chip's name: software (SwiftShader, llvmpipe), a known weak
  one (`weakName`: V3D/VideoCore, Mali-400/450/T6xx-T8xx/G31/G51/G52, Adreno 2xx-5xx and 610,
  PowerVR SGX/GE8xxx, Intel HD Graphics up to 4000 and the Atom ones, GMA) or a texture limit under
  4096 starts in 2D. The demo, the templates in 3D and My lights all ask it (R52-1: the demo forced 3D;
  on software GL a GO took 7 to 24 s to reach the page under a starved CPU). A hint for the start
  only: the 3D button is always there, and 3D switched on by the person (`ui.pick3d`,
  `luxdmx.seq.stage3dmine`) makes the demo open in 3D for them.
- **Late output with 3D on** (`LoadMeter.svelte`, R52-2): the output thread late (more than 3 late
  frames in 5 s), the 3D stage on and the page busy or slow to react: the chip's advice and a
  **Switch to 2D** button, and once a page a toast with it. Never switched by itself (owner's rule:
  the 3D's rate and detail aren't lowered unasked).
- **What runs with nothing drawn** (R52-3, the demo at 6x on Live with the stage hidden was 53 %
  blocked): the song's items due each frame come from an index (`timeline/dueIndex.ts`: plain
  times, sorted, made in an ownerless derived over the items, so any change makes it again and a
  frame with none only compares versions; it gives exactly what `due()` gives, in the same order);
  the lists' state (`app.status`, read by every tile, card and list) is a new object only when a
  list's state changed; an effect preview on a view that's built but hidden doesn't draw (App keeps
  hidden views laid out, `content-visibility: hidden`, so an IntersectionObserver can't be trusted
  there). The 3D's own frame rate and detail are untouched.
- **The pictures' blob URLs** (`ui/thumb.ts`, R52-7): least recently used first, and never one an
  image on the page still shows (`use:held` counts them; trimming waits for the next task so a deck
  rendered at once holds its URLs before anything goes).
- **The tab out of sight** (R52-8): `visibilitychange` to hidden and `freeze` keep what a reload
  needs at once (`keepForHiding`: the pending checkpoint, the playback snapshot, the take, the save),
  as `pagehide` does but without making the machines safe: a tablet's app tab goes to the
  background while Allow is pressed on the box page, and Chrome may discard it there without a
  pagehide. Coming back is then a reload (sessionStorage stays), which the resume paths handle.
- **GO's double-press guard by the press's own time** (R52-9): `go(id, by, at)` with the event's
  `timeStamp`; Space, the GO buttons and Live tiles pass it. Two GOs a second apart, handled 2 ms
  apart after a freeze, are two cues; the 0.3 s guard stays.
- **Testing it**: CDP `Emulation.setCPUThrottlingRate` slows only the page's main thread, never a
  Worker, so a late output thread can't be made with it (`weak-hardware.spec` says the thread's late
  frames through a stand-in for its stats message). Review 52's probes starved the whole browser in
  a cgroup instead (`systemd-run --user --scope -p CPUQuota=70%`).

Measured with review 52's `p4-views` (the demo playing, page at 6x, production build, 3D on where
it starts; % of the time blocked in long tasks, page frames a second):

| view (two runs each) | before | after |
|---|---|---|
| timeline, 3D stage | 90 / 89 % blocked, 2.2 / 2.3 fps | 88 / 88 %, 2.3 / 2.3 fps |
| timeline, 2D stage | 61 / 60 %, 10.4 / 10.6 fps | 58 / 57 %, 10.7 / 11.7 fps |
| program, 2D | 59 / 56 %, 12.1 / 12.0 fps | 59 / 55 %, 13.2 / 14.7 fps |
| live, stage as it opens | 73 / 75 %, 14.4 / 15.0 fps | 60 / 61 %, 17.6 / 17.3 fps |
| live, stage hidden | 49 / 49 %, 36.7 / 35.4 fps | 15 / 17 %, 40.1 / 40.0 fps |
| program, 3D | 86 / 86 %, 1.8 / 1.8 fps | 91 / 92 %, 2.0 / 2.0 fps |
| timeline 2D, paused | 16 / 25 % | 5 / 8 % |

The 3D rows are the 3D stage drawing in software (SwiftShader) at a quarter of the CPU: its frames
are the same as before (nothing it draws was changed), what's left there is the stage itself. The
hidden previews and the due-index are what took Live and the paused timeline down. First visit at
6x on software GL (`p1-first`): long tasks 33.0 s -> 26.3 s, the longest 4.8 s -> 2.4 s, because the
new show starts in 2D there instead of building the 3D stage.

Start chunk (`npm run build`): 2,010 kB (gzip 690 kB) -> 1,816 kB (gzip 627 kB); its CSS 154 kB -> 142 kB (the editors' styles came along with them).

## A big show and the output thread (R46-1, R46-4, R46-5, R46-9, R46-11)

The show lives in a Svelte `$state`, so every read goes through a proxy. On the review's rig (173
lights, 8 universes, 300 cues with every light, 4.9 MB as text) `JSON.stringify(app.show)` takes
about 480 ms; the same show as a plain object, 31 ms. The app made that text after every click (to
see whether anything changed), once more for the output thread, and the thread then parsed all
4.9 MB between two frames: every edit held every universe for about 60 ms.

**The text in pieces** (`app/showText.ts`). Each top-level part of the show, each cue list's own
fields and each cue is a derived value holding its own text. It's made again only when something
it read was written, so the text of an unchanged show is a walk over the pieces (a few ms) and the
same string as last time (comparing it with the last save is instant); an edit costs the pieces it
touched. `app.showJson()` is that text, exactly `JSON.stringify(app.show)` (tests in
`show-text.app.test.ts`), and everything that used to stringify the live show uses it. The pieces
are Svelte's own `derived`/`get` with no owner: a `$derived` made while an effect runs belongs to
it and keeps its old value for good once that effect is gone, and a piece can be made anywhere (a
checkpoint from inside an effect). Svelte is pinned, `svelte-internal.d.ts` types the few calls.

Undo (`reconcile`) asks the pieces first: a cue or a part whose text is already the step's is left
alone without walking into it. Update preset finds the cues using it from their texts. The cue
deck counts each card's lights from the plain copy, not through the proxies.

**The thread gets pieces** (`output/showParts.ts`, `thread.ts`). The page posts `{t:'parts'}`: the
pieces the thread doesn't hold yet (new or changed text, by id) and the layout (which piece goes
where). The thread parses them in slices of at most 6 ms after each frame it sent and only when
all of them are in builds the new show from them: a new show object, with every list, cue and part
that didn't change the very same object as before (the engine's caches keyed on them stay), then
swaps it in between two frames. So a frame is always from one whole version of the show, never
half of an edit. A command (a GO, Blind, a pyro window: anything but the beat's steering) first
finishes what's pending, so a GO right after an edit plays the edited show, as before.

**A show as it opens** (R46-9): its text is made from the plain show before it becomes a `$state`
(30 ms, not the 600 of the first walk through the proxies), and that's the undo history's top, the
thread's first show (sent whole, `{t:'show'}`) and what the first checkpoint compares with; the
pieces are made in the background after that (`ShowText.warm`, 6 ms at a time between frames, about
two seconds on the big rig). A text asked for before that makes the rest itself.

**Clicks that only pick** (R46-1) book no compare: a tab, a row of the fixture list, its filter, All
and None on the stage (`data-selects`, next to `data-plays` and `data-saves`). Moving rows saves
by itself (`moveFixtures`), not through the pointerup it ends with.

**The fixture list's swatches** (R46-11) are taken from the stage 8 times a second (`FixtureList.svelte`
`takeSwatches`), and a row is drawn again only when its own colour or level changed: every row on
every frame was 173 rows at 40 to 60 Hz while a chase ran. The plan and the 3D still draw every
frame; nothing they draw changed.

Measured (review 46 probes, headless, 2 fake boxes, 8 universes at 40 Hz, ten renames a second apart):

| | before | after |
| --- | --- | --- |
| longest gap on the wire during edits (25 ms beat) | 86-88 ms | 30-32 ms |
| making the text of an unchanged show (checkpoint) | 482 ms | 17 ms |
| checkpoint after a rename | 477 ms | 45 ms |
| Ctrl+Z after an edit (input to paint) | 1752 ms | 440 ms |
| Record (input to paint) | 784 ms | 336 ms |
| Program, 2D, three effects playing: frames a second, long tasks in 5 s | 39-43, 1-20 | 57, 0 |
| reload to the fixture list (long tasks meanwhile) | 6.4 s (4.7 s) | 3.2-3.8 s (2.9 s) |
| a click on a light in the list: longest task | 488 ms | none over 50 ms |

## Busking safety and determinism (R45)

- **One door for Undo and Redo a person presses** (`app.stepAsked`): the top bar's arrows, Ctrl+Z,
  the phone menu, the palette, the console and the `undo` command all go through it. On Live a step
  that takes cues out isn't done. In Program `app.stepTakesStage` finds a step that would take the
  playing look (or its list) out of the show: `ui.confirm` first, the peek checked again after the
  await, and the step remembered (`stageGone`), so the Redo right after puts the list back on that
  cue at fade 0. `undo()` / `redo()` themselves stay as they were (the toast's own Undo, tests).
- **The strobe limit by default** is the engine's: `strobeMaxOf(settings.strobeMax)` reads a show
  without one as 3 a second (`DEFAULT_STROBE_MAX`), `1` as none. Nothing is written into a show to
  get it, so a file from before is held without being changed; the dialog writes `1` when the limit
  is taken away, so that choice travels with the file.
- **Looks on the beat** (`app.lookOn`, `app.armed`): a look press while it's on stores the widget
  and the beat it waits for (`nextLookBeat`, from `engine.beatCount` and the downbeat), and the
  frame tick fires it at the first frame on or past that beat. Nothing waits on a timer, so the
  same press against the same clock lands on the same beat (the clock hook in e2e steps it).
- **Backspace** keeps the stack of moments (`moments.pop` with a filter): a plain press puts the
  stage back and pushes where it was, so the next press comes back (the last two); Shift walks. A
  moment that is the dark start of the night is never put back.
- **Keep the stage** (`rec.keepStage`): the look as it's resolved now (programmer and live presses
  folded in, cells kept), the effects playing and thrown on, minus the ones Stop effects muted,
  machines left out; a new cue at the end of the list, nothing on stage touched.

## Recording a take (Rec presses, round 49)

- **One recorder** (`app/takes.svelte.ts`, `app.takes`): every press goes through `press`, `hold`,
  `fadeOut` or `tempo` from the app's own entry points (`go`, `jump`, `back`, `pressBlackout`,
  `setBlackout`, `releaseAll`, `stopAllEffects`, `toggleEffect`, `playbackFader`, `release`, `tap` and
  `setOne`, the Live widgets' flashes), so a key, a tile, a pad, the phone and Ctrl+K are the same
  press. Faders aren't hooked one by one: once a frame (`takes.frame`, before the timeline's tick)
  the recorder compares the grand master, FX speed and size, the haze level, the group masters and
  each running list's master with what it last recorded or what the timeline put there (`rebase`
  after each timeline moment and each `putTimelineState`), thinned to one value per 0.2 s per fader
  plus the last.
- **A press's time** is `floor(timeline.timeAt(press) * 1000) / 1000`, clamped to the song's start:
  never later than the clock has played (`player.last`). Rounded to the nearest ms it was sometimes
  past it, the next frame's `due(last, t)` played the fresh item again, and the second jump onto a
  look that was fading snapped its fade (R49-5).
- **The take's presses aren't in the show while it runs** (R49-6): they're an array in the recorder
  with a `$state` counter, the Timeline draws them over the show's items, and they go in with one
  checkpoint when the take ends (the song pauses, stops or ends, Rec off, Ctrl+Z, another show, Ready
  for the next performance). A press is a push: no show text, no undo fold. A bar let go after the
  take went in folds into the take's undo step (`app.takeEdit`) while nothing else changed.
- **Undo of a long take** is one step, and `reconcile` gives a list that grew or shrank by more than
  32 a new array instead of splicing the `$state` one in place: spliced, every index notified every
  reader of the list, and the undo of 1500 presses took 4 s in Svelte's `mark_reactions` (the
  things in the list keep their identity either way).
- **Kept over a reload**: `luxdmx.seq.take` (STORAGE.md) about once a second and on `pagehide`;
  `resumePlayback` first puts a found take on its song (one step, said).
- **What the hands did, replayed** (FORMAT.md 1.23.0): `fader`, `flash` and `tempo` moments and an
  effect's `hand`. `doTimelineNow` plays them through `handNow`/`setFaderKey` on the page (the thread
  skips them in a stall; the page catches up on the next frame); `putTimelineState` puts each fader
  the timeline drives where its latest moment left it (`faderAt`) and, on a song without `bpm`, the
  tempo and beat (`tempoAt`). The engine's `handEffect` is the Live key's semantics (mute or unmute a
  look's own effect, else start or stop).
- **A song-less timeline runs on the app's clock** (`player.appClock`: no audio, no demo, no crowd):
  `engineNow()`, the cues' and effects' clock, which the e2e clock hook steps, so a recorded set and
  its replay are frame for frame the same in a test. Live's Record starts it with `playFree` after
  whatever is on it; the recorder keeps `duration` two minutes ahead and sets it to the take's end
  when it goes in.
- **From the top** (`app.fromTop`, called by `player.play` when it starts at the top): list and
  group masters at full, FX speed and size at x1, the grand master at full only when the timeline has
  `grand` moments, said; `readyForShow` resets FX speed and size too.

## A surface: several lights as one picture (R39-5)

A group's `surface` places each light's own pixel grid (`lightGrid`: its places, a strip one row)
on one canvas, turned and mirrored (`model/pixelSurface.ts`). The engine's setup for a pixel effect
on that group then hands every cell a place on the whole surface in the same Places shape a matrix
has (gx, gy, gw, gh, x, y), so every shape effect, text, picture and video draws across it with no
change of its own, and the output thread, the page and an offline render (they all run the same
engine on the show's JSON) give the same frame for the same moment. A wall of 16 standing strips
of 32 gives exactly the frame of a 32 x 16 matrix (unit test). `surfaceFromPlan` lays it out from
where the lights hang: their hung position and facing in the room (or the plan), projected on the
front or the top plane (the one they spread over), the best of the eight turns for each light,
centres clustered into columns and rows. Surfaces are cached by their text (32), rebuilt when the
group or its lights' modes change.

Strips added together are laid out by `layStrips` (standing: yaw 90, roll 90, cell 0 at the
bottom, a row centred on the stage, squeezed to fit; lying across: pitch 90, one above the other),
and a pixel light's `pxPerUni` caps each span in `spansOf` (so channelAt, the box's universes and
the patch check follow).

## Longer video on the pixels (R39-8)

A video used to be 8 s at 12 frames a second, 64 frames of 160 x 120, read by seeking a <video>
element on the page. Now `engine/video.worker.ts` reads it with mediabunny (lazy, the same module
the 3D recorder uses) over WebCodecs: a CanvasSink at the size the effect plays on
(`app.pixelSizeOf`: its surface, its biggest matrix, its strips as a wall; at least 16, at most
160 x 120), the frames at the middle of each frame time, packed there too. `videoPlan` keeps
memory bounded: never more than 32 MB of frames unpacked (they stay unpacked on the page and in
the output thread) nor 2400 frames; 40 frames a second (the output rate) when the whole clip fits
at that, else 25 and a shorter part. `packVideo` halves the frame rate until the text is under
2 MB instead of shrinking the picture below the lights. The frame times go in the show as runs
(`25*1600`, only past 64 frames). A browser without WebCodecs, or a codec it can't decode in a
worker, falls back to the old seek-and-draw on the page with the same plan. Playback didn't change:
the Picture effect picks the frame by time from the frame times, so the page, the output thread
and a render agree.

## The plan at 500 lights (R39-6)

The 2D plan draws each light as SVG (StageSymbol) with a beam, a pool and a glow. At 512 heads with
an effect running that was 8000 DOM changes a second and the browser's style, layout and paint
blocked the page in tasks of 100 ms and more, half of every second (27 fps), while the app's own
timed work said 35 %. From `PLAN_CANVAS_FROM` (150) lights the plan paints every light on one
canvas (`ui/planCanvas.ts`, a foreignObject over the view box, under the labels) once per frame it
shows; the SVG keeps each light's invisible hit rectangle (role, name, pressed state, title, the
pointer and drag handlers, the preset drop), the labels and the selected lights' own symbols (24 at
most, so their pixels can still be Alt-clicked). Per-light things that don't change from frame to
frame (kind, places, machine, bar width) are kept until the show's revision changes. Small rigs stay
SVG (the e2e read `.px` and `data-cell` there).

The load chip now counts long tasks too (`watchLongTasks`, PerformanceObserver 'longtask'): the busy
figure is the bigger of the page's own work and the time blocked in them over 5 s, and a quarter
blocked is Busy on its own. On the page the engine keeps each effect's setup while the show's
revision and the effect's knobs stay the same (it rebuilt them every frame), and "What's on stage"
is worked out four times a second instead of every frame.

Measured with 48 and 512 heads (My lights, Warm wash + Head circle, 2D, 3 x 6 s, headless Chromium):

| | 48 heads before | 48 after | 512 before | 512 after |
| --- | --- | --- | --- | --- |
| frames a second | 60 | 60 | 27-28 | 57-58 |
| long tasks in 6 s | 0 | 0 | 40-42 (max 98-111 ms) | 0 |
| main thread blocked | 0 % | 0 % | 45-48 % | 0 % |
| DOM changes a second | 1700-3100 | 1700-3200 | 7700-8200 | 1-3 |
| a click on a light (Event Timing) | 16-48 ms | 24-32 ms | 40-96 ms | 24-56 ms |

## Programming a gala fast (review 55)

A desk programmer with one day for 60 cues. What changed and why:

- **Update preset takes the target, never the frame.** Record and U already stored where a fade is
  going (R22-1). Preset Update took `look`, the live mix, so 10 s into a 20 s move the half way tilt
  went into every cue using Audience, quietly. It now asks the engine for `settledProgrammed`: each
  fading light's settled look with the programmer merged on top (resolved, not its glide), the same
  rule Record uses. Effects never were in it and still aren't. The toast says which light was still
  fading so nobody wonders. A new preset from the selection goes the same way.
- **Change colour is one place to be.** The dialog opens with a checkpoint and `holdUndo` (as the
  3D gizmo drag), so the 350 ms save timer can't cut a drag into twenty steps, and the rename lands
  in the same step. Every pick is computed from the preset as it was when the dialog opened
  (`recolouring.was`), so the lights' own versions move by one clean hue shift instead of drifting
  through every intermediate step. Keeping them is the default: deleting them silently was the bug.
  Whether the stage follows live is the user's call and said plainly; nothing in it is timing
  dependent.
- **Effects are references, edits say so.** A shared effect edited changes every cue, which is
  right, but the editor now names the cues and offers a copy for this cue only. Update removes the
  cue's effects the programmer muted while that very cue is on stage (the mute is the intent), and
  only then: an off-stage cue never loses one because something else is muted.
- **Fanned delay lives in the cue, not in parts.** `cue.spread = { delay, group }`, worked out in the
  player per track (`at + spread * k/(n-1)`), so the page's engine and the output thread's agree from
  the same show text. The order is the group's, then patch order: deterministic, and it doesn't
  depend on the selection at playback. Jumps and Back skip it, as they skip the delay.
- **Swaps and colour presets are pure functions of the show** (`model/colourPresets.ts`). Making
  colours into presets only ever refers a light to a preset that gives it exactly its colour, so the
  wire is the same before and after (the test compares it). "Like it" for a swap is hue within 20
  degrees and both saturated: fuzzy on purpose, so it's an option with a count shown before.
- **The command line grew the desk's habits**: runs of cues for times, follow, delete and copy;
  renumber; store group and preset; a level with a preset number. Each run is one undo step. Copy
  of a run refuses as a whole when any target number is taken, nothing half done.
- **Messages say the cue number.** Copies share names; *Cue 30.5 "Song 20" updated* says which.
- **A refresh carries the show with it.** The output thread refreshes the cues on stage from its
  own copy of the show. A preset changed under the cue on stage (recoloured, swapped) refreshed the
  page's engine at once, but the thread's copy only came with the next save, so the wire kept the
  old colour until the next GO while the screen showed the new one. Now a refresh always sends what
  changed first (output/host.svelte.ts), so the screen and the wire can't disagree there.

## The rental company swapped the lights (review 57)

A show programmed on one model, played on another. What changed and why:

- **A slot goes by its name.** A gobo is stored as its slot's place in the wheel's list (types.ts):
  that's what makes it a fraction the engine and the output thread read the same way, so it stays.
  But on another wheel the same place is another picture, and nobody is told. So a swap
  (`retype` -> `noteLooks`, model/swapFit.ts) looks the slot's label up on the new wheel (case and
  spaces folded) and writes that place; same for a second gobo wheel and the colour and effect
  program channels. No slot of that name: the value stays (something plays) and it's said. A
  shared preset gets this light's own value where its slot moved, as positions do; a light's own
  preset values are converted first so a value just made is never converted twice.
- **Channels set by number follow their channel on another model too.** `channelMap` was only run
  for another mode of the same type. Across types it now runs as well: by name and job, else the
  one channel with that job. The ones with nowhere to go are counted and named.
- **Every shared position preset is converted.** Only presets a cue or the programmer referred to
  were, so a Live page busk button landed 31 degrees off. Converting all of them costs a per-head
  entry in presets nobody may use; that's cheap and the alternative was wrong.
- **One note per step.** What a swap changed (gobos, wheel colours, dropped raw values, positions
  past reach, effects by range) collects in `app.note` and is begun again in `checkpoint()`, the
  start of every step. A CSV swallowed the positions count and the next unrelated swap said it;
  now a count can't outlive its step, and the CSV, the Patch tab, Patch N, Replace (its done
  screen) and a venue say their own.
- **Effects by range are said, not rescaled.** An effect's size is a part of each head's range
  unless *Effects move every head the same way* is on, and an effect is shared by heads of several
  models. Scaling its size for one would change it for the others. So the swap says it (*17 %
  bigger*) and offers the switch that already exists (stageMoves), one Undo.
- **A corrected type replaces the show's in place.** A type brought in with the id of one the show
  uses and other modes is offered as *Use the new one here*, which is `saveType` (the Edit fixture
  type path: modes by name, raw values by `channelMap`). Adding it as "(2)" kept the wrong one, and
  Replace onto it dropped the raw values because it was another type id.
- **Unplayed universes move by a pure rule** (`moveOnto`): each onto the lowest universe a ready
  box plays with no other lights, in order, addresses kept. Not enough room: no button, rather than
  a half move.
- **Absent lights are out of every address plan.** `planAddresses` skips `absent` itself, so the
  pure function is right and Replace agrees with Patch N and the single Replace.
- **Show them** (round 58, R57-F1): a line of the done screen counts cues, so it carries their ids
  (`SwapLine.ids`), and its button sets `ui.cueFilter` (the ids, the line's words, the show). The deck
  draws only those cards, says what they are with Show all, opens on a list that has some once per
  filter, and its arrows go over the cards shown. A filter is UI state, not the show's: nothing saved,
  another show open ignores it. Shift with the arrows picks one card while filtered (a range would
  take the hidden ones between).
- **A corrected file by maker and model** (round 58): a file of another kind has another id (QLC+
  `qxf:Acme/Par 18` for a type that came in as `user-acme-par`), so `olderType` also takes the one used
  type of the same maker and model (folded as slot names are). Two of them used: none, it's added
  next to them as before; guessing which one would retype lights nobody pointed at.
- **Bring in onto another model goes like a swap** (round 58): `bringIn` ran `refit` without a channel
  map across types (raw values dropped) and left gobos at their place. Now `channelMap` across types
  and `slotsAcross` (swapFit.ts, the same `slotByName`), and a brought preset's shared slot value gets
  a per-light one where its slot is elsewhere. What didn't go is collected in a note of its own (not
  `app.note`, which belongs to the step's swaps) and said in the message. A paste from another show
  still drops raw values and keeps gobo places: the clipboard carries the other light's type id and
  range (`LightOf`), not its channels.

## A countdown party (review 61)

A host who isn't technical, a living room, the Autopilot, guests with phones, and midnight. What
changed and why:

- **A row on the second, fired from the frame clock.** `ScheduleEntry.sec` (0..59, `at` stays
  HH:MM so an older app plays it on its minute) and `count` (format 1.25.0). The timetable used to
  look every 5 s; now each look also works out the next row's moment (`schedNext`), and the frame
  (driven by the clock Worker's ticks, so a hidden tab keeps them) looks again the moment the wall
  clock passes it. That's one comparison a frame, no timetable walk. The row is then played as of
  its moment, not the frame's: `engine.atMoment(now - late)` puts the command's `at` back to
  00:00:00.000 on both engines, so the wire's fade and a list's waits start on the second even when
  the frame came 20 ms late. And a counted row is **armed on the output thread** 1.5 s ahead
  (`OutputThread.arm`: the command, a key, seconds from now; `disarm` when it's not coming after
  all): the thread's own frame does it when its time comes, the page does it too when it gets there
  with the same key (`songItem`) and the thread leaves that one out. Seconds from now rather than
  an engine time: the page's and the thread's clocks can be apart by a fraction of a second (they
  were 0.46 s apart under the e2e's faked clock), and a normal command's `at` never notices because
  it's only ever put back, never ahead. A frozen page freezes its Worker too, so none of this helps
  a shut lid (that's R61-6).
- **The countdown is state, not a timer of its own.** `app.cdShown` (the row, seconds left) is set
  by the frame only when it changes; the laptop's overlay (`CountdownBig.svelte`, never takes a
  click), the Live chip and the phones read it. Count down now (`countDownNow`) is
  `countdown = { id, at }` plus `schedSkip` (the row's own time doesn't fire again for ten
  minutes); both are in the playback snapshot (`cd`), so a reload mid-count keeps counting.
- **A moment isn't a look.** The first look of a new tablet plays "what should be on now"
  (`current`); a counted row is left out of that, or every new tab would fire last night's
  midnight. Caught up after a sleep (`passedWhen` gives the row's moment, so lateness is known): a
  counted row more than 10 s late is skipped and said; a started list more than 30 s late is put
  where it would be by now with `engine.locate` on a one-item timeline (the song code's "played
  to here"), or skipped when it would have ended. "Caught up" is now "the row is over a minute
  old", not "the last look was": with the per-frame looks a test (or a busy tab) with a stale
  `schedLast` would otherwise have skipped the fade.
- **The Autopilot yields.** A timetable `goto` in its list sets `autoHeld`, like a hand pick. A
  timetable `start` of another list sets `autoYield` and releases the Autopilot's look: intensity is
  HTP, so a 10 % countdown under a full Party look never showed. The frame lets it go once that list
  isn't running (or GO by hand, or the Autopilot off) and steps the Autopilot on at once. In the
  playback snapshot as `ay`.
- **Phones: the feel is the host's, and per phone rules.** `PhoneRules.feel` gates Tempo/Tap, FX
  speed and size, Haze and its level, the Autopilot's energy on a guest phone (the raw `fader`,
  `bpm` and `tap` too). Picked over "undo what guests did" because a guest's tempo isn't an undo
  step (a tapped tempo never is) and a party has nobody watching Undo. Ticked, `feelBefore` (as the
  remote came on) and Put back. "This is mine" is by the phone page's `rid`: the box's remote page
  (firmware, not in this tree) makes a new one per load and sends only "iPhone"/"Android phone", so
  nothing steadier exists; kept in the tab's session so a laptop reload keeps it.
- **Views.** With guest rules and a phone marked mine, `RemoteHost` keeps a view per kind of phone
  (layout version, last layout and state) and addresses each message with `to` (the phone page
  drops what isn't for it). No phone marked: one view, broadcast, the bytes as before. Layout
  versions come from one counter, so a phone moving between views always takes the new layout.
- **Haze in rounds for a small room.** `settings.haze.room` (`on` s in every `per`), in the engine's
  haze input (`Engine.haze.room`, with `from`, the engine second the haze came on), so both engines
  work out the same round from the same numbers, and the thread's own haze fader keeps it. Not a
  duty budget like the fog's (`fogDuty` counts seconds on the wire whatever asks): a hazer runs from
  one button, so a plain round is enough and the tile can say when it comes next. Default for a
  Small stage at the making of the show rather than read from the stage size at play time: the
  size is the 3D picture's, and a file should play the same wherever it's opened.
- **A Wi-Fi drop gets a minute.** The red bar's "hasn't helped" and its Reconnect came 10 s into
  trying again; a party Wi-Fi's drops are 20 to 30 s and come back alone, while Reconnect opens the
  box page and wants an Allow. Now 10 s gives the time counted and a quiet Reconnect now (the hung
  window of review 16 still has its way out), a minute the headline.
- **A hazer is picked in words.** The fog row's kind was the *Channels* list, fog machine first; a
  pair of buttons (Fog machine / Hazer) sits over it, and a light with a haze channel and no fog
  channel is named Hazer.
- **Keys at a party.** Locked, a key never switches on what stays on (an effect, the Haze, the
  Autopilot or its energy); held buttons still work since they let go. A mash guard (eight
  different keys within 2 s, by the events' own time stamps) holds the keys and offers Put back:
  a snapshot (`keysBefore`) taken at the first key after 1.5 s of quiet, the undo depth among it,
  so the looks kept with K are undone by `undo()` steps, not by a second mechanism.
- **Not done here.** The laptop's clock against the phones' (R61-8): the box's remote page (firmware,
  outside this tree) sends no time in its hello, so there's nothing to compare with yet; it needs
  the page to send its `Date.now()`. "Undone: a change" after a guest (R61-12) still says no more.

## Round 62: a clock's beat, a blink's edge, what Undo says

**A MIDI clock's beat is its count (R60-2a).** A song followed from a MIDI clock whose tempo is the
beat (`tempoSource` `clock`: the clock's ticks through `clockIn`, so the tempo is read off them) had
its beat glided onto the clock's by the page (`alignBeat` at each beat tick, the glide starting at the
page's frame) and the output thread steered onto the page's once a second, its tempo set at the
page's frame moment. `song-pure.app.test.ts` R60-2a plays a song on a clock at 126, 134 and 118 BPM
(each tick up to a ms off, as USB has it) with the page's frames 25 ms apart, then 20 to 700 ms apart
and frozen for 2 s: 23 of 1600 thread frames off (a tempo chase a step apart, 255) in the random run
after each tempo change. Now a clock with a known place (Start or Song Position) says its beat with
every tick: the DAW's beat from its bar 1 at that tick, its tempo, run on at most a tick and a half
(`input/midiClock.ts ClockBeat`, `clockBeatAt`, one function for both), the same way the song's place
on that clock is worked out. The page syncs its beat to it every frame and sends each word to the
thread (`beat` message), which works the beat out at each of its own frames and takes no beat words
from the page meanwhile; the 1 is the DAW's bar 1 on both (the thread never had the page's 1 before).
A clock with no Start (DJ software) still glides: which tick is the beat is a press there (The 1, a
tap), and snapping the count to it would jerk the effects (review 17). `Engine.syncBeats` now also
drops a glide still to go: set means set.

The same test found a second thing: an item's moment on a followed clock. The page took "how long
ago it was due" in song seconds, the thread by the clock's line (`momentOf`), and with the clock
faster than the song they're its rate apart: a 1 s blinder ended a couple of ms sooner when the page
played it first than when the thread did (one frame off at 4.04 s). The player works it out by the
clock's last word now (`agoOf`).

**"Undone: a change" after a guest (R61-F1).** Two things. A tempo or haze level set live (a guest's
phone, a Tap) makes no undo step of its own (R35-6): `keepLiveTempo` writes it into the step it came
in by parsing that step's text, changing it and writing it back, and the settings' keys came back in
another order than the live show has them (`haze` put at the end). The next look at the show found
a difference, and made a step of it that changed nothing: Undo took that step and said "a change"
(the texts' difference had nothing in it to name), the tempo stayed. The review's three Undos were
three of those. The keys go in the live show's order now. And steps can carry a note
(`History.note`, side by side with the steps, moved with them to the redo side and back, folded
with them, not kept over a reload): `keepLiveTempo` notes "tempo 200 BPM and haze level 60 % from a
guest's iPhone" (the phone from the remote, `liveBy`), and Undo and Redo say the note after what
the texts show (or instead, when they show nothing). The settings have names in `describeChange`
now (the phone rules are "what the phones get").

**A blink's edge against a late step (R60-2b).** `record-set.spec` went red now and then on one
frame: the take's strobe flash ends a few ms after a blink's dark half starts, one replay had a frame
in those ms and the other didn't, and `near` (each frame against the other replay's two round it)
can't tell a state shorter than a frame from a step that came late. The tap can now work out frames
at song times it's asked for (`tapStart({ probes })`, `thread.ts probeFrames`): a frame like the
others (the song's items up to its moment, sent), worked out for the moment the song is at that
place, between two of the 25 ms grid's, when the loop gets past it; one at or before the last frame
is left out. Since every frame is a function of the song's time, the replay's probe frame at B's
time is what B must have there: `replay-pure` checks it bit for bit (and that the grid's frames
don't change for it). The e2e (`e2e/tap.ts exactly`) compares both ways now, and what `near` flags
is held against a third replay with probe frames at those times: within a count (or the strobe
limit holding on either side) it's an edge, else it's off. Only when something is flagged, so a green
run costs nothing more; `song-determinism` runs the third replay every time with B shifted half a
second among the times, and those must all stay off.

**Green alone, red under load.** Measured with a full vitest loop at the lowest priority running the
whole time (`nice -n 19 ionice -c3`), one e2e worker.

- `stage3d` Ctrl+Z in a light's Height field: 5 of 8 red, each at the test's 60 s, every step slow
  in software 3D (Select all 20 s in the trace). It gets 150 s. Reading it turned up a real one:
  the field remembers its value after a commit by a timer (`ui/fieldUndo.ts`), and a busy page runs
  a key before a timer, so a Ctrl+Z right after Enter found the field "changed" and took the
  field's own undo instead of the show's. It remembers at once now, and again in a microtask and
  after the timer (a handler that sets the value after the commit). The test now commits and
  presses Ctrl+Z in one go, which was red every time before.
- `render` 4K: a second at 25 fps is 25 frames, but a render settles 2 s first (`SETTLE`), drawn at
  the video's size: 75 frames at 4K, about 2 to 3 s each in software, 4 minutes alone. It renders a
  fifth of a second of the look now, with no settle (dev hook `__stage3d.renderSettle`, like
  `renderAt`): 5 frames. On a real card the settle at 4K is a second or two, so the app keeps it.
- `connect-box` leading zeros (R61-F2): red in full runs 51 and 61, never alone or with the vitest
  loop (0 of 28). Both failures are the octal box's pill gone: the Connect button never there, or
  the pill gone right after the click on it. The boxes fold into one button when their pills don't
  fit on the bar, and that was measured in the next animation frame: a box added took the fold
  away (`wrapAt` 0), the pills stood on the bar, and a frame later they folded back (6 to 12 ms
  here, seconds on a busy page). The test looked in between, saw the pills and didn't open the
  list. A person can hit it the same way on a slow laptop. The bar is measured right in the
  effect now (the DOM is there, nothing painted yet) and once more a frame later; the test
  checks that folded or not is settled before the page gives up the task (red 3 of 3 before).

## Review 63: a stage lighting class

**Two lights on one channel (R63-1).** Every safety rule worked per light: the strobe limit on a
light's own strobe channel, the modes at their off, the machines' gate, the fog limit. A channel two
lights share got the bytes of whichever was patched last, so PAR 2 moved to 5 put its dimmer on PAR
1's strobe channel and its red on PAR 1's mode channel: 255 on both, past the limit, in every frame.
Now the one render the page and the output thread both run (engine.ts tick) puts a shared channel
right after every light is drawn and before the per-light gates (`engine/overlap.ts`): each owner's
channel there has a safety class (3: fog, haze, a machine's fire or enable, a winch, a mode or
control channel, a light's own programs, a laser's gated channels; 2: a strobe, a shutter, a dimmer
with a strobe range; 1: a level, a dimmer or the colours of a light without one; 0: the rest), and
the owner with the highest class wins the channel with its own value (that light drawn again into a
buffer of its own: only the lights that win a channel, only when there is an overlap), ties to the
light patched last as before. The gates after it (machines, winches, fog limit, pyro last) then see
the owner's value. Deterministic, no memory; the plan is worked out again only when the layout
changes (a key of addresses and mode ids). Why the owner's own value and not "the lower one": a
channel that is one light's strobe must carry a value that light's rules made, and the min of two
levels can flash twice as often as either. Colour on colour, a pan under a colour: left as it was.
Two identical lights at one address (the same type, mode and address) change nothing and aren't
said. The wizard's test values (the channel wizard, a light not patched yet) stay on top as before.
The red bar (`ConnectionBanner`, `overlapPairs`) names the pair, the channels and which safety
channels keep their own value, with the move to the next free address.

**Two laptops on one box (R63-2).** The firmware counts senders per IP and protocol
(`activeSenderCount`, the WS frames from a browser too) and puts the count and `srcStatus` (1
fight, 2 merge) in bytes 12 and 13 of the status frame it pushes to every /ws client ten times a
second. The bridge page threw that frame away. The app side: `Bridge.senders` / `srcStatus` from a
`{type:'senders', n, status}` message (posted by the bridge page when either changes; null again
when its socket drops), `app.sendsTo(b)` (this laptop sends to it: live or Blind with a frozen
look, not quiet, not handed over), `app.boxOthers(b)` (the count without this laptop while it
sends), `app.boxFights` for the red bar on both laptops, and `otherSendersSaid` for the *Send to
the stage?* and Take it back questions. The firmware page itself (repo `src/pages/bridge.html`) is
outside this app's tree and unchanged this round: the change it needs is the one in
`test/fixtures/bridge-senders.html` (a copy of it with the status frame passed on, a dozen lines),
which the fake box serves after `/fw?senders=1` so the e2e runs it; `/ws/test {senders, srcStatus}`
sets what the fake's status frame says, else it counts its sockets that sent a frame in 5 s. An
older box page never posts it, `senders` stays null and nothing is said.

**A class handout (R63-3).** The teacher's box travelled in every student's file and a student
could lift the strobe limit. The rule, kept simple: one file marked as a handout, `settings.handout`
(`model/handout.ts`: the teacher's PIN as a hash, and the strobe and fog limits it was saved with,
never looser than the defaults). While a show has it: `addDevice`, `goLive` and `askOnStage`
refuse with one sentence, `tick` is silent (nothing to the output thread, nothing from the page), the
engine holds the stricter of the show's and the lock's limits (`strobeMaxIn`, `fogDutyIn`, also
used by Live's chips and the fog buttons), the limit dialogs refuse looser values, and mend clamps a
file's own limits to the lock (a lock that isn't whole goes, it can't be checked). `handout` is a
required feature (1.26.0), so an older app refuses the file. `endHandout` asks for the PIN and
deletes the lock. It's staff-proofing like the service lock, not security: the file can be edited.
The haze limit isn't in the lock (the haze button's top only gets stricter while it's a handout).

**Class work into one show (R63-4, R63-5).** Every group's file is the template's show (same
`meta.id`, same list ids), so Bring in brought the template's 10 looks again with each group's 3
and the template's effects renamed once per group. Now in `planMerge` (model/bring.ts): an effect
with the same name and the same content (after the light map) is the one here (`effects.reused`);
`pick.onlyNew` (the dialog ticks it when `sameRoots`: the same show id or shared list ids) leaves out
a cue whose id is in the list here of that id or name with the same content, and a list with nothing
new; a song's or button's way to such a cue goes to the one here (`cueTo`). `pick.songs` brings songs
of their set (`songsOf`): the lists, effects and groups their items need come along, items are
remapped (lanes, cue actions, effect bars, a group fader, a flash, pyro shots) or left out and
counted, and `mergeInto` appends them to the set. `pick.solo` sets the new list setting `solo`: in
`Engine.jumpTo` a list that starts releases the lists started before this engine moment
(`startedAt`), the same call in the output thread's engine, so the page and the wire agree; lists
started in the same moment stay. Opening a file: Keep both names the copy after the file
(`keepBothName`), the question names the file, and Replace asks a second time.

**Smaller ones (R63-8, R63-9, R63-12).** The opening demo whose song is blocked swaps to a copy on
the demo beat (`songLater`): `replaceShowNow` ended the intro, and the old copy was deleted before
anything else, which took long enough that the intro and the *Start my own show* chip never came
back. Now the intro goes on if it was on, Undo is forgotten and `DEMO_SHOW` set before anything
looks, and the old copy goes last. `perf/gpu.ts` counts the usual school Chromebook chips as weak
(UHD Graphics 600/605, JSL, Mali-G72/G76, PowerVR GX6): only where a new show starts, 2D or 3D, the
3D stage itself draws as before. The output strip says *Blackout: nothing lit* during Blackout: its
*Sending* went by any channel above 0, and colours and positions still go out then.

**A show as a link (R63-10).** `model/showLink.ts`: the file's JSON without boxes, deflated with
fflate (already here for zips) into base64url after `#show=`. The class template from the review was
22 KB of JSON and 2.8 KB as a link, so a QR code (qrcode-generator, as the phone remote's, level L,
up to 2900 characters) fits a small show; a bigger one gets the link only, said. `App.svelte` reads
the hash once and on hashchange, cleans the address, sets `OPENED` (the first visit's demo mustn't
start over it) and opens it through `importShow` as a file (the same-show question included).
Locked or play only: it opens nothing, said. The hash never reaches a server.

## Browser extras

- Web MIDI: a cheap MIDI fader box becomes a desk (and covers the old MIDI request, #20). Not on
  an iPad or iPhone in any browser (all WebKit): said there, not hidden (R42-9).
- Per platform (`app/platform.ts`, R42-9): the help that depends on the browser (where the pop-up
  switch is, how to allow the microphone, MIDI, full screen) comes from one table for a computer,
  Android and Apple touch devices. Only the words change, never what the app does.
- iOS Silent Mode (R42-3): `navigator.audioSession.type = 'playback'` before the first
  AudioContext (Safari 16.4 / 17), so the songs play with the switch on; without it the first song
  on an Apple touch device says the switch may mute it (the page can't see that).
- Screen wake lock (R42-4): asked for on Live and whenever something runs; missing or refused
  shows a quiet chip with what to do (on a tablet: Auto-Lock off).
- An iPad as the only controller (R48): Safari reads only `-webkit-user-select`, so the CSS goes
  through lightningcss in the dev server too, not only in the build (`vite.config.ts`
  `css.transformer`, targets in `src/dev/browsers.ts`: Chrome 111, Safari 16.2, Firefox 113); the
  Svelte styles are preprocessed by nothing (`svelte.config.js` `style: false`), they reach that step
  compiled. On `pointer: coarse` buttons, tiles, cards, list rows and their pictures get no text
  selection and no picture callout (a held one cancelled the touch), fields stay selectable and are
  16 px at least (iOS zooms on a smaller one), and `html` is `touch-action: manipulation` (no
  double-tap zoom, pinch still works). The top bar folds (TopBar.svelte `fold`): it's measured when
  it or anything in it changes size (a ResizeObserver, acted on in the next frame, so never a loop)
  and the less important parts go in eight steps until nothing runs past it; Blind/On stage,
  Safe/ARMED, Blackout, ⋯ and the boxes never fold, and the ⋯ menu offers what did (undo, the note,
  ♪, Shows, the Timeline). The Console has its own GO and Blackout by the master (sticky; a bottom
  bar on a narrow screen). `viewport-fit=cover`: `.app` keeps clear of the notch and the home bar
  with `--sat/--sar/--sab/--sal` (env() in `style.css`), and what's fixed to an edge (the phone's
  hits, the menus as a sheet, the messages, the box popups, dialogs) adds them itself, nothing in
  the flow adds them twice. What pops up is as tall as `--screen-h`: the visual viewport's height
  while the on-screen keyboard is up (`--vvh`, Modal.svelte), else `100dvh`, else `100vh`.
- Web Audio: beat detection for sound-to-light, tap tempo from the music.
- Works offline once loaded (service worker), the show autosaves to IndexedDB, undo/redo.

## How the code is cut (R37)

- **What the first screen needs is one file.** Vite's build puts every module the start loads into
  one chunk (`vite.config.ts`, `codeSplitting.groups` with `$initial`): on a slow phone the browser's
  six connections made a waterfall of many small ones slower than one big one.
- **The rest comes when it's opened.** Every dialog but the plain question and the command palette
  is a `lazy(() => import(...))` part (`src/ui/lazy.svelte.ts`) drawn through `src/ui/Lazy.svelte`:
  a quiet "Loading…" after a quarter second if it's slow (Escape closes it), and "didn't load (no
  network?)" with Try again if it fails. The views (Program, Live, Timeline, Console) and the palette
  stay in the start: their keys must work the moment they're open, a Space for GO can't wait for a
  fetch. A few seconds after the start the parts not fetched yet are
  loaded one at a time when the page is really idle (`warmParts`: an idle callback with 8 ms or more
  left in it and the load chip not busy; R52-5: the old 5 s timeout ran one part's code every 5 s on
  a weak computer's never-idle demo), and after three minutes anyway, so the first open is instant
  and the service worker has them for offline. Importers and exports (QLC+, MVR, DXF, the install
  sheet with its QR code, reading a library fixture's file), the song analysis and the templates
  (the palette fetches them as it opens) are loaded when used. The editors that aren't on the first
  screen (a fixture type's with its channel wizard, an effect's with its formula fields, a Live
  button's) are `lazy()` parts inside their panels. The demo's code only for the demo.
- **The start has a budget**: `vite.config.ts` `START_BUDGET` (1.9 MB). A build whose start chunk is
  over it fails and says by how much (R52-5: it had grown back from 1.83 MB to 2.01 MB; 1.82 MB after).
- **`app.svelte.ts` is the App class and its state; the bodies live in `src/app/*.svelte.ts`.** A
  method stays on the class as a one-line delegate (`exportShow() { return files.exportShow(this); }`)
  and its body is a function taking the app (`files`, `myLooks`, `haze`, `resume`, `persist`,
  `recording`, …). New code of any size goes into such a module, not into the class.
- **Hooks for tests are dev only**: `window.__luxdmx`, `__stage3d`, `__luxdmxClock` and the like are
  set under `import.meta.env.DEV`, so a production build leaves them out.

## Slices

1. **MVP 1**: fixture library search + patch, groups, programmer (intensity, colour picker, pan/tilt),
   cues with fades, one cue list, live output to one or more LuxDMX, compact universe preview,
   project save/load.
2. **MVP 2**: effects engine, built-in effects with spread/blocks/wings, user scripts, palettes,
   2D stage view, playback faders.
3. **MVP 3**: tracking + per-attribute timing, timeline shows, QLC+ import/export, export to
   LuxDMX standalone playback.
4. **Later**: pixel mapping, Web MIDI, audio sync, Art-Net gateway for other nodes, GDTF/MVR, MA2 XML.

## Stack

TypeScript, Vite, a light UI framework (Svelte or Preact), IndexedDB for storage, the engine and
user scripts in Web Workers. Unit tests for the engine (deterministic, no browser needed),
Playwright e2e against a real LuxDMX for output. Hosted on GitHub Pages from `sequencer/` in the
LuxDMX repo.
