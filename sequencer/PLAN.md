# Plan

What gets built, in which order, and how each step is proven. VISION.md says why. Every
phase ends with tests that run in CI against a fake LuxDMX (`test/fake-luxdmx.mjs`, the real
bridge page, frame-by-frame timestamps) plus a run on a real box (WT32 on the bench). A phase
isn't done until both pass.

## The model

Six things, nothing else at the top level:

1. **Fixture types** (what the channels mean) and **fixtures** (a type at an address, on the stage).
2. **Groups**: ordered selections. Order matters for effects.
3. **Presets**: named colour / position / beam / intensity values. By reference: a cue that uses
   "Warm White" follows when you change it. Matched by attribute, so "Red" works on an RGB PAR, an
   RGBW bar and a colour-wheel mover alike (nearest slot).
4. **Cue lists**: the only thing that plays. A scene is a list with one cue, a chase is a list that
   loops with step times, a theatre show is a list with manual GOs. Several run at once.
5. **Effects**: a waveform or colour sequence on a group (speed in beats, size, spread, direction,
   mirror, blocks). Playable on their own from a button, or stored in a cue.
6. **Pages**: the live surface. Buttons, solo rows, faders, pickers, fog, tap, masters.

### Values

A fixture's state is attributes, never raw channels: intensity, colour (as a colour, resolved per
fixture: RGB, RGBW, RGBA, RGBWAUV, CMY, colour wheel), pan/tilt, beam (gobo, zoom, focus, prism,
frost), strobe/shutter, fog/haze, speed, and raw channels for anything else. Each attribute holds
either a value or a preset reference.

### Cues

- A cue stores a full look for the fixtures it touches (cue-only, no tracking). Fixtures it doesn't
  touch are left alone.
- Timing: fade, and behind "advanced" a separate fade out and a delay.
- Advance: manual GO, after X s, when the fade is done (follow), after N beats.
- End of list: loop, stop on the last cue, or release.
- Actions, picked from a list: start / stop / release another cue list, set a master, blackout.
  That's the whole "macro" system (fog timers, "house to 10 % then start the preshow").

### Playing several things at once

- Intensity: highest wins across cue lists (HTP), scaled by each list's master, the group masters
  and the grand master.
- Everything else: the most recently started cue list wins (LTP). Advanced: priority low / normal /
  high per list (house lights, safety looks).
- Release fades back to what's underneath over the list's release time (default 2 s).
- The programmer (what you're editing) sits on top of everything.

### Effects

- Intensity waveforms: sine, ramp up, ramp down, square (with width), triangle, random, flicker.
- Colour: step through 2-4 colours or a theme, rainbow, gradient.
- Position: circle, figure eight, pan sweep, tilt sweep, fan, random (ballyhoo).
- Knobs every effect has: speed (beats, following the speed master), size, spread (0 = all
  together, 100 % = evenly across the group), direction (forward, backward, in, out, random),
  mirror. Advanced: blocks of N, width, base mode (relative to the cue or absolute).
- Built-ins with the names people know: chase, pulse, sparkle, strobe, wave, fill, meteor, fire,
  candle, lightning, colour chase, rainbow, gradient, circle, figure eight, ballyhoo, fan.
- Same engine everywhere: deterministic `f(t, i, n, params)`, so preview, playback and export match.

### Pages

- Widgets: button (target + action: go, back, toggle, flash, solo, release, blackout, tap), solo
  row (one of N looks), fader (cue list master, group master, grand master, speed, effect size),
  colour picker, position pad, fog (hold + timed burst with a hard max), clock, label.
- Modes: edit, play, locked (PIN), fullscreen. Widgets show live state (running, fading, holding).
- A fixed bar on every page: grand master, blackout, tap/BPM, speed ×2 ÷2.
- Touch first; the busking page is generated from the patch.
- Inputs: keyboard keys and Web MIDI (where the browser has it) with "move the control now" learn.

### Files

- Our format: JSON, `format: "luxdmx-show"`, semver `formatVersion`, `minReaderVersion`,
  `requiredFeatures`, `extensions`; unknown fields are kept and written back; one migration per
  version; a JSON Schema and FORMAT.md that explain every field. Shows are self-contained (fixture
  types are embedded).
- Import: Open Fixture Library fixtures, QLC+ `.qxf` fixtures, QLC+ `.qxw` workspaces (fixtures,
  groups, scenes, chasers, sequences, EFX shapes onto our effects; the rest kept as raw XML so an
  export doesn't lose it).
- Export: QLC+ `.qxw` (fixtures, scenes, chasers), our format, CSV of channel values.

## Phases

Status 2026-10-27 morning: phases 1 to 8 done and tested (unit 87, e2e 47 on the fake box, 3 on
the WT32). QLC+ `.qxw` import/export done (CSV and a JSON Schema not yet). Phase 9: an independent
code review (24 findings) and UX review (top 10 plus ~30 more) came back overnight; the high and
medium code findings and most of the UX top 10 are fixed, each with a test. Also added beyond the
plan: command palette (Ctrl+K), shortcut sheet, MIDI learn, tablet and phone layouts, stage zoom,
undo toasts, a Worker clock so output keeps running in a background tab.

| # | Phase | Proof (fake box in CI, then the WT32) |
|---|---|---|
| 1 | **Foundation**: model v1, format (schema, migrations, unknown fields kept), undo/redo, engine rewrite (several cue lists, HTP/LTP, masters), FORMAT.md | unit: merge rules, fades, migrations, round trip with unknown fields. e2e: two lists at once, master scaling, undo |
| 2 | **Fixtures**: attribute set, generic library (incl. fog, strobe, RGBA, RGBWAUV, CCT, 16-bit mover, pixel bar), colour resolution (RGBW white extraction, CMY, nearest wheel slot), OFL search + import (build-time index, pinned commit), GDTF import (pro gear), QLC+ `.qxf` import, all-channels view with range labels, fixture editor, live channel wizard, address conflict warnings | unit: colour resolution, OFL and qxf parsing on real files. e2e: OFL fixture patched and driven; wizard pokes the right channel |
| 3 | **Presets and groups**: auto groups and presets on patch, by-reference presets, position presets, programmer v2 (beam, raw channels) | unit: preset resolution on mixed fixtures. e2e: change a preset, recorded cue follows on output |
| 4 | **Cue lists v2**: advance modes, loop/stop/release, actions, priority, release time, fog timer as a cue list | e2e with timestamps: follow and wait times, 3 s / 117 s style fog loop (shortened), actions start another list |
| 5 | **Effects**: engine, built-ins, knobs, effects in cues and on their own, live preview, BPM/tap | unit: waveforms, spread/mirror/blocks math. e2e: measured waveform period and phase spread on the fake box |
| 6 | **Pages**: widgets, modes, lock, fixed bar, generated busking page, keyboard + Web MIDI learn, mobile layout | e2e: every widget action, flash vs toggle, solo row, lock; phone viewport |
| 7 | **Content**: venue templates (band, DJ/party, theatre, church, cinema, bar), colour themes | e2e: each template loads and produces output |
| 8 | **Files**: QLC+ `.qxw` import/export, CSV, JSON Schema published | unit: round trips on real QLC+ sample workspaces. e2e: import a workspace and play it |
| 9 | **Review**: independent agents (code, UX/complexity, tests), fixes, user guide, full run on the WT32 | review findings closed, full e2e suite green on both |

### Later (needs firmware or a decision from Thomas)

- Show runs on the LuxDMX (player in the firmware, export format, upload), schedules with sunset.
  Spelled out below in "The show on the box".
- Publishing on GitHub Pages and the public bridge test (Chrome local network access, Firefox,
  Safari).
- The firmware side of the bridge as a PR (e2e spec, docs).
- Audio beat detection, music-reactive auto show, setlists, user effect scripts in a Worker,
  OSC (needs the node to relay it).


## The show on the box (Thomas, 2026-10-28: "send a project to one LuxDMX controller so that it can play the show automatically and autonomously, plannable by schedule, cron, or triggered by hardware IO, network request")

Requirement, not built yet (needs firmware work and a go):

- **Send it**: the app renders what should run on its own (looks, cue lists, effects, a timeline
  show without its sound) into the box's own format (keyframes and changes per universe, DESIGN.md
  "Standalone playback"), as named items, and uploads it to one box over its bridge or HTTP. The box
  keeps it in flash (size per board, a checksum, a version) and says what it has.
- **Play it**: the box plays an item as its lowest-priority source. A console or Art-Net/sACN
  taking over wins (HTP/LTP as the box is set up); when they go away, the box does what it's set
  to: hold, go back to its own show, or dark.
- **Start it**:
  - by the clock: times and weekdays, dates, sunset/sunrise for a stored place, cron-style rules
    for the odd ones; time from NTP, an RTC where fitted, and a clear rule for a box without time;
  - by hardware: GPIO inputs (a button, a contact, a motion sensor) with debounce, each mapped to
    play, stop, next or a given item;
  - by the network: an HTTP request with a token, OSC, ArtTrigger;
  - at power on.
- **Safety**: confetti, flames, sparks and CO2 never fire from the box on their own unless that
  item was sent with "unattended machines allowed" (off unless set, per item); fog keeps its
  maximum on-time; an input can be an emergency stop (everything to its safe state, dark if set).
- **See and stop it**: the box's page lists its items, what plays now, what's next by the clock,
  and has Stop and Test; the app shows the same for each box and can switch the schedule off.
- **Tests**: export → upload → trigger by HTTP → measured frames on the fake box; firmware unit
  tests; on the WT32: the clock, a GPIO input and a network trigger, with the console taking over.

## Effects as add-ons (Thomas, 2026-11-07: "externalize them so they become configuration as code, so others can define and contribute such in the UI, exchange, share them ... safe ... a repository that delivers such addons, pure files ... our library is the default")

Requirement, not built yet. Today every effect is TypeScript in engine/effects.ts, pixels.ts and
shapes.ts, all with the same knobs (engine/knobs.ts now hides the ones an effect ignores). Your own
effects are the Formula (a small language of our own, no eval) and the Picture (an image or GIF).

**A package** (`.luxfx`, one JSON file, also what a repository serves):

```json
{ "format": "luxdmx-effect", "formatVersion": 1,
  "id": "tom.aurora-rings", "version": "1.0.0", "name": "Aurora rings",
  "author": { "name": "...", "url": "..." }, "license": "CC-BY-4.0",
  "description": "...", "tags": ["calm"], "category": "pixel",
  "fits": ["ring", "disc", "matrix", "strip", "lights"],
  "preview": "pic1:...",
  "uses": ["speed", "level", "contrast", "palette", "orientation", "spread", "direction", "order"],
  "params": [{ "id": "arms", "name": "Arms", "description": "How many spiral arms", "type": "number",
               "min": 1, "max": 12, "step": 1, "default": 4 },
             { "id": "glow", "name": "Glow", "type": "colour", "default": "#ff8000" }],
  "code": { "lang": "luxfx-1", "frame": "...", "pixel": "..." },
  "media": { "clip": "pic1:..." } }
```

- **Standard parameters** the app provides the same way for every effect and an effect only says
  it `uses`: speed (seconds or beats), strength, brightness range (dim to, bright to), contrast,
  size, palette, orientation on a ring or matrix (turn, mirror), and how it spreads over many
  lights (spread, direction, order, blocks). The app draws them; the effect gets the values.
- **Own parameters**: number (min, max, step, default, unit), choice (a list), on/off, colour,
  text. Each with a name and a sentence of description; the editor builds itself from that.
- **Preview**: a small animation for the picker, made by the app when a package is saved (the
  effect rendered on a disc, a matrix and a strip), kept in the package.

**The code** is the Formula language grown up, still read by our own parser into closures, never
JavaScript: `let` for in-between values, `if ... else` as an expression, a `frame` part that runs
once per frame (a story's positions, an eye's look), a `pixel` part per LED, bounded `for` loops
(a few hundred steps per frame at most), the package's parameters by name, and only the names it
already knows: the pixel's place (x, u, i, n, row, rows, sx, sy, rad, ang, lane, gx, gy...), time
(t, beat, c, phase), bass, hash and noise, maths, colours (hsv, rgb, palette). Nothing else exists
in it: no window, no storage, no network, no other show's data. Budgets on size, nesting, loop
steps and time per frame; one that runs over is stopped and named (the rest of the frame goes
out). Why not JavaScript in a sandboxed frame or worker: it would work, but a closed language gives
a hard guarantee, the same output on every computer, and something a LuxDMX box can one day play
by itself.

**Media**: a picture, a GIF or a video (decoded in the browser: frames taken off a video element
at the effect's size) packed as frames like the Picture effect, with limits on size and frames.

**A repository** is plain files, no login: `index.json` (`{ "format": "luxdmx-addons", "name",
"maintainer", "addons": [{ "id", "kind": "effect", "version", "name", "author", "license",
"description", "tags", "fits", "preview", "file", "size", "sha256" }] }`) and the packages next to
it. Ours is the default and is shown without asking: `sequencer/addons/` in this repo, published by
the Pages workflow (luxdmx.org can mirror it). Someone else's is added by its address under
Settings, Add-ons, More sources, with a plain warning (only add sources you trust; what they say
about themselves isn't checked), never on the main screens. Fetched without credentials, checked
against its size and sha256, kept for offline use.

**In the app**: the effect library lists installed and available add-ons with their previews and
authors; an add-on used in a show goes into the show (like a fixture type), so the show plays
anywhere. Export an effect as a package, import one from a file, and a short "how to send yours
in" (a pull request to the repository).

**Our own effects** describe themselves the same way first (a package without code whose `native`
names the built-in), then move into the language one by one where it's fast enough.

**Steps**: (1) the package and parameter description for every built-in, the library reading it,
export and import; (2) the language with its budgets, a fuzz test and an editor with live
preview; (3) video into the Picture effect; (4) repositories, the default one built by CI, more
sources in the submenu; (5) built-ins ported where it pays.

## UX overhaul (Thomas, 2026-10-26: "not appealing, lacks detail, can't move or modify things")

The first slices worked but looked like a form. What changes, across all phases:

- **Two modes in the top bar: Program and Live.** Program = build the show (patch, stage,
  programmer, cues). Live = big buttons and faders to play it. Hobbyists think in exactly these two.
- **Shows live in the browser**: a show manager (IndexedDB) with thumbnails, last change, counts;
  new (blank or from a template), open, duplicate, rename, delete, export, import. Autosave.
- **Every list item is a real object**: icon, live state, the important details at a glance,
  drag & drop to reorder, multi-select (click, Shift, Ctrl), cut / copy / paste / duplicate /
  delete with the usual keys, a context menu, and inline editing. That goes for fixtures, cues,
  groups, presets and effects alike. Copy/paste also works between shows (clipboard).
- **Cues are cards with a picture of the look**: a mini stage showing each fixture's colour and
  intensity at that cue, plus fade, advance and effect badges; "update from stage" re-records one.
- **The stage shows fixtures as what they are**: PAR, moving head with its beam (pan/tilt drawn),
  pixel bar with its cells, fog machine, strobe; labels and addresses on demand; select by group.
- **Effects with presets you can see**: every effect card animates a preview on a little row of
  fixtures; moving-head presets (circle, figure eight, fan, sweep, ballyhoo), colour and intensity
  presets (rainbow, colour chase, pulse, sparkle, fire, lightning, police, ocean...).
- **Explanations where they're needed**: every panel has a short "what is this" line and a ?
  with more, empty states say what to do next, a first-run guide walks through the first light.
- Every one of these gets an e2e test. Visual quality gets an independent UX review at the end.

## Pro gear

Hobbyist first is about the workflow, not the fixtures. Pro moving lights have to work fully: GDTF
import in phase 2 (pro manufacturers publish GDTF), multiple modes, 16-bit, CMY + colour wheels,
gobo wheels, shutter/strobe ranges, beam attributes, multi-cell fixtures, and an all-channels view
where every channel can be set through its labelled ranges. No hard universe limit: a show can
spread over several LuxDMX boxes. The e2e for phase 2 includes a real pro spot profile from OFL
and one from GDTF.

## Rethinking, pass 1 (against the research)

- *Cue lists only, no separate scene/chase objects.* Kept: one concept covers scene, chase, fog
  timer and theatre stack. The UI still says "scene" when a list has one cue, so nobody has to know.
- *Presets by reference.* Kept: it's the one pro feature QLC+ users ask for, and it makes a show
  editable. The rule stays simple: picking a preset stores the reference, touching the value by
  hand replaces it for that attribute only.
- *Tracking.* Out, per research; cue-only is what everyone understands.
- *Effects inside cues and on their own.* Both: bands busk effects from buttons, theatre stores
  them in cues.
- *Schedules.* Bars and cinemas need them, but a browser that has to stay open all night is no
  answer. Moved to "Later" together with playback on the node, where they belong.
- *Fog.* Not a special system: a widget for hold/burst, and the timer is a looping cue list with a
  hard maximum on time.
- *Channel wizard.* Moved into phase 2, it's the thing nobody else has for cheap fixtures.

## Rethinking, pass 2 (is it too much?)

- *Six concepts* is the floor: without presets shows can't be edited, without pages there's no
  live use. Nothing else becomes a top-level concept (no "scenes", "chasers", "macros", "shows").
- *Priority low/normal/high, fade out, delay, blocks, width, base mode*: advanced fold only, with
  defaults that are right for 95 % of shows.
- *Engine in a Worker*: not now. The engine stays pure and DOM-free so it can move later; measure
  output jitter in the e2e (frame timestamps). Real show safety comes from playback on the node.
- *Undo by snapshot* of the whole show (shows are small), not by command objects. Less code, fewer
  bugs.
- *Page widget zoo*: eight widget types cover every recipe in the research. No matrix, animation,
  audio triggers or frames-in-frames.
- *QLC+ export*: only fixtures, scenes and chasers. Effects and pages don't map cleanly; say so in
  the export dialog instead of half-converting.
- *Colour themes*: just preset sets with a name, no new concept.
- *Every phase keeps the simple path short*: a test per phase checks the first-light path still
  takes the same few clicks (template, patch, colour, record).

## Move in black (review 22, R22-6): built in round 24

A head that comes up from dark in cue 12 at a new position (or colour, gobo, zoom) has to swing
there while it fades up: the motors take their time, so the audience sees it travel in. Desks move
it while it's dark, during the cue before (auto-mark / move in black). Built in round 24 as designed
in round 23, with what came up on the way:

- **Off by default, per list:** `CueList.markMoves?: true` ("Move in black" in a play's settings,
  next to Run as a play) and `markDelay?` seconds (0 to 60, default 1, not stored when 1). Only a play
  (isPlay). Old shows play exactly as they did: `src/engine/markMoves.golden.test.ts` hashes every
  frame of the round 23 Theatre show played through (GO, jump, Back, quick GOs) and the hash is the
  one the code from before move in black made, with the setting unset and false.
- **Deterministic:** `marksAt(list, n, ...)` (engine/markMoves.ts) is a pure function of the list:
  for each light dark in trackedLook(n) (no level of its own or of a cell, of intensity, white, amber
  or UV) the position, colour and beam it has in the next cue where it comes up, only what differs.
  `markedLook(list, n)` (player.ts) is trackedLook plus that. Never a level, fog, haze, a machine, a
  winch (hoist), raw channels or strobe; never a light one of cue n's effects runs on. GO, Back, a
  jump, a GO during a fade and a reload settle on the same look (markMoves.test.ts compares frames).
- **Playback:** the player keeps the marked values as a second stage of a light's track (`mark`),
  so `settledLook` (what Record and Update keep) is the cue's own look. A light dark at the GO (in
  this list and on stage) moves at once; one still lit moves at its own fade end + markDelay and,
  until then, what's going to move stays where it is (Back from 12 to 11 used to swing a lit head
  home while it faded, without move in black too; with it on it now waits). A light another list or
  an effect running by hand lights at the GO isn't moved (`Engine.litElsewhere`, checked again when
  the setting is switched on mid-cue): `markHeld` says who, the card says it. A mark that's the same
  in the next cue carries on with its own timing.
- **Cards and sheet:** an "M n" chip on each cue that moves lights in black, its title says which and
  for which cue; dashed with "but lit by House lights" on the cue on stage when one is held. The cue
  sheet says "moves Spot 1–3 in black for 12" under the lights.
- **Not done (open):** a light another list starts lighting after the GO, while it waits in the dark,
  isn't checked again (it's held where the mark put it, it doesn't swing, but it's in the later
  cue's place); no per-cue "don't mark" switch (nobody asked yet); a looping list doesn't look round
  past its end for the next cue; a reload lands a mark that was still moving at once (dark, so
  nothing to see).
