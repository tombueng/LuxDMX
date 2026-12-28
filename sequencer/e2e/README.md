# Sequencer end-to-end tests

Playwright drives the real app in Chromium against a **fake LuxDMX** (`test/fake-luxdmx.mjs`): it
serves the real `/bridge` and `/remote` pages from the firmware, passes `/ws` relay messages on
like the box does, and records every DMX frame it receives, with a
timestamp, so the tests assert what a box would get (fade times and effect periods are measured
from the frame history, not read from the UI). `hw.spec.ts` runs the same paths against a real box.
`pyro.spec.ts` brings its own: a Link built from `link/` (on port 47931, so an installed Link is left
alone) and a stand-in OpenFireworks fleet (`test/fake-openfireworks.mjs`, HTTP 8291, UDP 16470 to
16473, all on 127.0.0.1) whose fire log the tests read. `pyro-senders.spec.ts` does the same on
its own ports (Link 47933, fleet HTTP 8293, UDP 16490 to 16503), and `pyro-link.spec.ts` drives
Link with plain WebSocket clients, no browser (Link 47937, fleet HTTP 8297, UDP 16510 to 16523); `device-links.spec.ts` uses one for the fleet master's
page (Link 47941, fleet HTTP 8295, UDP 16540 to 16549, the Link already built in `link/dist`), and
`pyro-first-shot.spec.ts` the first shot of a beginner (Link 47951, fleet HTTP 8301, UDP 16600 to
16603; it also builds the same sources as an "old" 1.4.0, `link/dist/luxdmx-link-test-1.4.0`). They
need Go to build Link. The
fleet's nodes start with DMX off, as real ones do: a test turns it on (`POST /node {dmx: true}`).
Like the firmware, a fired jack stays "already fired" across runs and a disarm until it's unplugged
(`POST /node {jack: [j, 0]}`) or the node restarts (`{restart: true}`); `{override: [j]}` is one more
shot; a sender silent over 2 s comes back as new.

```sh
npx playwright test                                   # everything against the fake box
LUXDMX_HOST=192.168.1.50 npx playwright test e2e/hw.spec.ts
LUXDMX_HOST=… LUXDMX_UNI=1 npx playwright test e2e/hw.spec.ts   # when universe 0 is busy
```

## Time in tests

A fixed `waitForTimeout` is either too long (the run takes hours) or too short on a busy machine
(red under load, green alone). Wait for the thing itself instead:

- `expect.poll(...)` on what you're waiting for: the wire (`channels`, `history`), the app
  (`__luxdmx`), a locator's text. For "nothing happens", wait for the moment it would have happened
  (the song's position past a cue, the update having looked) and then check.
- **The save**: `stored(page)` (helpers.ts) waits until the open show is in the browser's storage
  (no change waiting for its checkpoint, no write under way), instead of a sleep before a reload.
- **A dialog on its way**: most dialogs load their code when first opened (a `.lazy.modal`
  "Loading…" meanwhile). Before an instant `isVisible()` check on one, `dialogsLoaded(page)`
  (helpers.ts) waits until none is loading; auto-waiting `expect`s and clicks need nothing.
- **The engine clock**: `skipClock(page, seconds)` (helpers.ts) moves the cue engine's time on, on
  the page and in the output thread (`window.__luxdmxClock.skip`, `src/app/clock.ts`; there in a dev
  build, like `__luxdmx`). A 10 s fade, a wait or a follow is over at the next frame, effects jump
  on. The page's own timers don't move (holds, toasts, the save), nor a song on the Timeline. Then
  poll for the result, for example the list's `progress` at 1 and the wire at the new colour
  (`theatre.spec`). `wireLikePage(page, uni, from, n)` waits until the wire says what the page's own
  frame says. `window.__luxdmxClock.shift` says how far it has been moved.
- **A sleep** (R40-10): `window.__luxdmxClock.sleep(seconds)` moves the wall clock on (`Date.now()`
  as the song's sleep check reads it, `app/clock.ts` `wallNow`) while the page's and the sound
  device's clocks don't, which is what a real OS sleep does to them; headless Chrome can't be put to
  sleep. The song then jumps to where it would be by now (`clock-jump.spec`).
- **Playwright's clock** (`page.clock.install()` before the page opens, then `fastForward`) for what
  the page times by `Date.now()` or its timers: an ask that runs out after 15 s (`focus3d.spec`), the
  timetable (`timetable.spec`). It doesn't reach the output thread or the frame worker.
- **Updates** (`offline.spec`, a built app): `__luxdmxUpdateIdleMs` (how long nobody touched the
  keys, 90 s), `__luxdmxUpdateRetryMs` (how soon it looks again while it waits, 15 s), and
  `__luxdmxUpdateWaits` counts the times it looked and waited. Set them in an init script.

Some sleeps stay on purpose: a press held for a set time (Arm, a fog button), the double-press guard
between two GOs, a tap tempo's spacing, a short "still the same a moment later" after a negative.

## The box in a process of its own

A real box's bridge page is another site than the app, so Chromium runs it in its own renderer.
The headless shell used here put it into the app's process instead, and with the 3D stage open the
wire fell to 5 to 12 frames a second: the harness, not the app (R35-7). So `playwright.config.ts`
launches with `--site-per-process` and the fake box is reached as `localhost:<FAKE_PORT>`
(`helpers.ts` `FAKE`) while the app is on `127.0.0.1`: two sites, two processes. `round35`'s R35-7
test checks it (a fade with the 3D stage open: about 32 changes a second on the wire, 5 to 6
before). A spec that starts its own box (another port) on `127.0.0.1` shares the app's process
again; use `localhost` for it when timing matters. Being in its own process showed a real bug:
the page's last look as it closed never got to the box (DESIGN.md, Engine).

Two boxes (`two-stages`, `tabs`, `device-links`): those specs start a second fake box themselves on `FAKE_PORT + 1`
(`localhost`) and kill it by its process at the end, so keep that port free too. The fake box's
`POST /ws/test` takes `{ "stall": ms }` besides `ackDelay`, `noAck` and `down`: its sockets aren't
read for that long and nothing is closed, like a switch losing power, so what's sent meanwhile lands
all at once afterwards.

A big show (R46): `bigRig.ts` `buildRig(page)` makes review 46's rig in the page through the app's
own Add (173 lights on 8 universes, groups, presets, 4 lists of 75 cues with every light, a Live
page of 40 tiles, about 4.9 MB as text) in a few seconds; `instrument` (an init script) records
Event Timing and long tasks in `__ev` and `__lt`. No 5 MB file in git. `output-steady` uses it.

Older and newer box firmware (R44-A): the fake box acts as the firmware this worktree has until
`POST /fw?new=1` (or `FAKE_FW=new` when it starts): then `/info.json` says a `boxId` (`fa4e` and the
port in hex, or `&boxId=0123456789ab` for another, say two fakes as one box at two addresses) and
`/bridge` is the bridge page that passes it on in `ready` and says `stalled`, `since` and the rest in
its stats (`test/fixtures/bridge-boxid.html`, a copy of the firmware branch `fix/bridge-stall-box-id`
until that's merged; the firmware's own page once it says `boxId`). `?new=0` and `/reset` go back.
A page already open keeps the version it loaded. `box-id.spec` uses it; every other spec is on the
older firmware.

The RDM scan: `scanTheRig(dialog)` (helpers.ts) presses **Scan the rig** or **Scan again** (the
dialog can open on a list from an earlier scan, from the Link or the box, and the button turns
into *Scan again* right after it opens) and waits for that scan to have run (the button busy,
then back), never for a list that was there before (R43-F2: PF-1 red under load). The channel
wizard's dimmer walk: `dimmerNeverFlashes(page)` puts the slider at the top and presses *It never
flashes* (R44-2).

## Test names

Many specs (and `src/*.app.test.ts` files) are named after the review round that asked for them
(`round26b.spec`, `review21.safety.app.test.ts`). They stay as they are; to find the tests for a
feature, search for its name in the test titles (`npx playwright test --list | grep -i "off stage"`)
or in the coverage files below.

**New tests go into topic files, never into a new `roundNN` / `reviewNN` file.** A test for My lights
goes into `my-lights.spec.ts`, one for the connection into `connect-box.spec.ts`, one for the Timeline
into `timeline.spec.ts`; no spec for the topic yet: start one named after the feature. The same for
unit tests (`src/**/<topic>.test.ts`, `src/<topic>.app.test.ts`). Say which review finding a test is
for in its title or a comment (`(R37-1)`), not in the file name. Before adding a test, look whether
the topic's spec has one that checks the same thing already: extend it instead of writing a second.

Every test fails on an uncaught page error or a Svelte warning (`helpers.ts`), even when its own
assertions pass. The welcome dialog comes up on every fresh start: `fresh()` closes it
(`fresh(page, true)` keeps it), `welcome()` opens it again, `demo()` starts the big demo from it on
the demo beat (a real song would come down from the internet). Touch tests use real touch events (CDP); `tablet.spec` stands in for an iPad with Chromium, touch, an iPad's user agent and a Safari shim (there's no WebKit here: what only a real iPad shows is said in the spec's head), and puts the box page to sleep by pausing it in the debugger (CDP `Debugger.pause` on the popup, `Debugger.resume` wakes it); the MIDI tests a fake Web MIDI input (raw bytes too: clock, Song Position, Song Select, MIDI timecode's quarter frames and full frames), the
music tests a 120 BPM kick drum file as Chrome's fake microphone (`scripts/make-test-audio.mjs`); `round26` makes its
tracks at test time (`src/input/testTracks.ts`, into `test-results/round26-audio/`) and starts a browser of its own for each
(the fake microphone's file is a launch option).

## Coverage

What each spec proves, by area (a table per file, the spec's name and what it checks):

- [Programming: patch, looks, presets, effects, fixtures](coverage/programming.md)
- [Live and the night itself: pages, buttons, MIDI, music, the phone, safety](coverage/live.md)
- [Timeline, songs and the demos](coverage/timeline.md)
- [The 3D stage, rooms, trusses, cameras and renders](coverage/stage3d.md)
- [Boxes, files, offline and the app underneath](coverage/boxes-files.md)
- [The start, the first steps, layout and access](coverage/start-layout.md)
- [Review rounds (specs named after the round that asked for them)](coverage/rounds.md)


The firmware side of the bridge has its own spec in the firmware suite:
`docs/tests/web-bridge.spec.mjs`.
