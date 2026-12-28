# LuxDMX Sequencer

A lighting console in a browser tab. Patch your lights, build looks, throw effects on them and
play the show from big buttons, your phone or a song's timeline. No install, no account.

<p align="center"><img src="docs/media/demo-sparks.gif" width="640" alt="The demo festival stage in 3D: red light, spark fountains across the front of the stage"></p>

<p align="center"><b><a href="https://tombueng.github.io/LuxDMX/sequencer/">Open it</a></b> ·
<a href="GUIDE.md">The guide</a> · <a href="link/README.md">LuxDMX Link</a> ·
<a href="FORMAT.md">Show file</a> · <a href="SONGS.md">Songs and credits</a> ·
<a href="DEVELOPING.md">Developing</a></p>

## What's in it

- **Plays real lights.** A LuxDMX box through its own bridge page, or any Art-Net / sACN node
  through **LuxDMX Link**, a small helper for Windows, macOS and Linux. Double-click it once and it
  installs itself, no admin rights.
- **2,400 fixtures to search**: 1,781 from QLC+ and 652 from the Open Fixture Library, plus GDTF
  files, plus your own type made by poking the channels of the real light. 16-bit, colour and
  gobo wheels, pixel strips, LED rings and matrices.
- **72 effects and 50 add-ons.** Chases, circles, fire, lightning, 20 pixel shows (the WLED
  classics: fire, fireworks, matrix rain, bouncing balls...) and 21 for rings and matrices (an eye
  that wakes up, a reactor that blows, a supernova, your own words). Fifty more as add-ons in ten
  themes (fire, rain, the sea, love, darkness...), packages anyone can make, share and import
  (ADDONS.md). Or write your own as a formula, or drop in a picture or an animated GIF.
- **A 3D stage.** Beams in haze, real gobo patterns in them, moving heads that pan at real speed, moving bars,
  winches, flames, sparks, confetti, CO2, a band and a crowd. Record it as a video, or render one frame by frame in 4K or 8K.
- **A timeline.** Put cues, effects and flames on a song: it finds the tempo, the beats and the
  hits. 39 Creative Commons songs come with it.
- **Live pages.** Big buttons and faders, GO, fog only while you hold it, MIDI learn, PageUp /
  PageDown between pages, and your phone as a remote (scan a QR code).
- **A console mode** for people who know desks: a command line ("1 thru 4 @ 50", "goto cue 5",
  "record cue 2.5"), fixed fixture numbers, faders per light, group masters, encoders with gobo
  wheels that click by name, cue list faders with GO and Back, Next/Prev with Highlight. Works with
  a mouse, a keyboard or a touch screen.
- **Pixels as cells.** Pick single LEDs of a bar, a ring or a matrix (typed, dragged, or Alt-click
  on the plan), give them their own colour in a cue, run a chase on just the rim. Groups of cells
  too.
- **Safe by default.** It starts Blind. Flames and sparks fire only when armed (hold to arm) and
  cut out on their own.
- **Pyro, carefully.** OpenFireworks ignition nodes (24 jacks each): jacks on cues and on the
  timeline, fired only by a GO or the song playing through, with the node's safety protocol, live
  jack status and a report of what went off, a checklist before the first GO and a test cue for one
jack. The app never arms a node. Needs LuxDMX Link 1.6.1 (1.6.2 for the volts and the update check).
  See the guide's Pyro section.
- **RDM rig check.** Finds the lights on the cable, compares them with your patch and fixes
  addresses and modes.
- **Set up at the venue.** Try every channel of a light, change what a channel does, turn and mirror
  a LED panel until its test picture looks right. **Set up
  lights** walks you through it: which light is blinking, how they hang, which way they turn, then
  push the beams onto two or three crosses of tape and it works out where the heads really are, so
  they all meet on one spot and effects move them all the same way. One got bumped? Two marks and
  it's right again, and the cues follow. A light with a plain profile gets its pan and tilt
  found by trying its channels. On the 3D stage, Aim points the selected heads at a click or a mark,
  says which ones can't get there (out of range, or a truss in the way), and Footprints lays every
  beam's pool on the floor so you see the gaps before the doors open.
- **Build the stage from standard parts.** On the 3D stage: F34 truss in the stock lengths, towers,
  box corners that show up wherever two truss ends meet (a square frame is four clicks), and
  stage decks (2 x 1, 1 x 1, 2 x 0.5 m on 0.2 to 1 m legs) that butt together. Lights stand on the
  decks, beams land on them, and it all goes into the costs and the CAD export.
- **Rig costs and parts list.** What the rig takes and costs, rented for a few days or bought:
  the lights by type, truss cut into stock pieces, corners, decks and legs, clamps and safeties, DMX and power cables in
  stock lengths, and the crew's hours. Rough pro prices you can type over, out as CSV, copied for
  a spreadsheet, or printed. An estimate, not a quote.
- **Templates** for a band, a DJ night, theatre, church, cinema and bar. QLC+ workspaces in and out.
- **CAD in and out.** The rig as an MVR file for Vectorworks, grandMA3, Capture and friends (lights
  with their places, turns, numbers and addresses, the trusses and your decks), the plan as a DXF drawing. An
  MVR from somewhere else opens as a new show, types from the library where it finds them.
- **Your shows stay yours.** Saved in the browser as you go, every show backed up in one .zip with
  a click (and put back without overwriting anything unasked). If the browser won't promise to
  keep them, Shows says so.
- **The DMX runs in its own thread**, so a busy page never makes the lights stutter. Works offline
  once it's loaded.

## Which browsers

Chrome or Edge 111, Safari 16.2 (iPadOS / iOS 16.2), Firefox 113, or newer. An older one gets a
plain message saying so instead of a blank page (it needs CSS `color-mix()` and ES2022). On a
computer Chrome or Edge is the one to use: Web MIDI, the box page as a small window, the screen kept
awake. An iPad works too, with two things to know: the box page opens as a second tab, and the
tablet stops a tab that isn't on screen, so for a show put the two side by side (Split View); and
no browser on an iPad has MIDI. iPadOS 16.4 or newer keeps the screen awake on Live. The guide has
the details (*Connect your LuxDMX*).

## The demo

"Play the show" on the Festival stage tile of the welcome: 233 lights on 22 universes, playing
"Ready To Go" by Endtape. Over a hundred moving heads on the beat, hard changes on the song's
hits, flames, sparks and confetti.

Too big for your gig? **Band on a small rig** is the same stage with a band's budget: 12 moving
heads, 10 wide LED columns, 8 PARs, strobes, blinders, haze, on two universes. Delete what you
don't own and it keeps working.

<p align="center"><img src="docs/media/demo-moments.gif" width="720" alt="Four moments of the demo: green beams, flame columns, spark fountains, a colour wash"></p>

## What the 3D stage draws

Every light here is drawn by the app itself, live in the browser, with the same models, beams,
gobos and machines your show gets on the 3D stage. The same tiles play in **Add fixtures** (each
fixture shows what it can do) and in the gallery (the ⋯ menu at the top, the 3D stage's ⋯, or Ctrl+K "gallery").

<table>
<tr><td align="center"><img src="docs/media/gallery/gobos.webp" width="240" alt="Gobos, turning"><br><sub>Gobos, turning</sub></td><td align="center"><img src="docs/media/gallery/prism.webp" width="240" alt="Prism"><br><sub>Prism</sub></td><td align="center"><img src="docs/media/gallery/fan.webp" width="240" alt="Heads in a fan"><br><sub>Heads in a fan</sub></td><td align="center"><img src="docs/media/gallery/colours.webp" width="240" alt="Colour mixing"><br><sub>Colour mixing</sub></td></tr>
<tr><td align="center"><img src="docs/media/gallery/zoom.webp" width="240" alt="Zoom"><br><sub>Zoom</sub></td><td align="center"><img src="docs/media/gallery/profile.webp" width="240" alt="Two gobo wheels and an animation wheel"><br><sub>Two gobo wheels and an animation wheel</sub></td><td align="center"><img src="docs/media/gallery/headbar.webp" width="240" alt="Moving bars"><br><sub>Moving bars</sub></td><td align="center"><img src="docs/media/gallery/endless.webp" width="240" alt="Endless pan and tilt"><br><sub>Endless pan and tilt</sub></td></tr>
<tr><td align="center"><img src="docs/media/gallery/roll.webp" width="240" alt="A third axis"><br><sub>A third axis</sub></td><td align="center"><img src="docs/media/gallery/pixels.webp" width="240" alt="Pixel bars"><br><sub>Pixel bars</sub></td><td align="center"><img src="docs/media/gallery/disc.webp" width="240" alt="LED discs and rings"><br><sub>LED discs and rings</sub></td><td align="center"><img src="docs/media/gallery/matrix.webp" width="240" alt="Pixel matrix"><br><sub>Pixel matrix</sub></td></tr>
<tr><td align="center"><img src="docs/media/gallery/pars.webp" width="240" alt="PARs"><br><sub>PARs</sub></td><td align="center"><img src="docs/media/gallery/strobe.webp" width="240" alt="Strobes"><br><sub>Strobes</sub></td><td align="center"><img src="docs/media/gallery/blinder.webp" width="240" alt="Blinders"><br><sub>Blinders</sub></td><td align="center"><img src="docs/media/gallery/winch.webp" width="240" alt="Kinetic winches"><br><sub>Kinetic winches</sub></td></tr>
<tr><td align="center"><img src="docs/media/gallery/flame.webp" width="240" alt="Flames"><br><sub>Flames</sub></td><td align="center"><img src="docs/media/gallery/sparks.webp" width="240" alt="Cold sparks"><br><sub>Cold sparks</sub></td><td align="center"><img src="docs/media/gallery/confetti.webp" width="240" alt="Confetti"><br><sub>Confetti</sub></td><td align="center"><img src="docs/media/gallery/co2.webp" width="240" alt="CO2 jets"><br><sub>CO2 jets</sub></td></tr>
<tr><td align="center"><img src="docs/media/gallery/bubbles.webp" width="240" alt="Bubbles"><br><sub>Bubbles</sub></td><td align="center"><img src="docs/media/gallery/fog.webp" width="240" alt="Fog"><br><sub>Fog</sub></td><td align="center"><img src="docs/media/gallery/uplights.webp" width="240" alt="Uplights on a wall"><br><sub>Uplights on a wall</sub></td></tr>
</table>

## Screenshots

| | |
|---|---|
| ![Program: the stage plan, the cues and the programmer](docs/media/program.png) | ![Live: a page of buttons and faders](docs/media/live.png) |
| **Program**: set the lights, record cues, run effects | **Live**: play the show from big buttons |
| ![Timeline: the song's waveform with cues, effects and moments](docs/media/timeline.png) | ![The 3D stage with the timeline under it](docs/media/stage3d.png) |
| **Timeline**: a show on a song | **3D**: see it before the truck's unloaded |

## Running it yourself

```sh
npm ci
npm run dev        # http://localhost:5173
npm test           # about 1,550 unit tests
npm run e2e        # about 370 browser tests, the DMX checked on the wire of a fake box
BENCH=1 npx vitest run src/bench   # a big pixel rig timed: frames, GO, saving
```

The show file's JSON Schema (`schema/luxdmx-show.schema.json`) is laid out by hand; to add to it
without reformatting the rest, write the new version with any tool and carry only the changes over:
`python3 tools/json_patch_keep_format.py schema/luxdmx-show.schema.json new.json schema/luxdmx-show.schema.json`.

Rendering videos (Render in the 3D stage) uses [mediabunny](https://github.com/Vanilagy/mediabunny)
for the MP4 and the browser's encoders, loaded only when a render starts. It's MPL-2.0, used as it
comes from npm, unchanged; its source is at that link.

The whole how-to is in [GUIDE.md](GUIDE.md).
