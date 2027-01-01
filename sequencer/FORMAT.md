# The LuxDMX show format

A show is one JSON file, usually named `<name>.luxdmx.json`. This document describes format
version **1.26.0** (1.1.0 specified effects and live pages; 1.2.0 added single cells of pixel
lights in cues, presets, groups and effects, fixture numbers, a cue's own times for colour,
position and beam, the console's MIDI controls, `settings.recordChanges`, a type's `physical` and
RDM ids, and new attributes; 1.3.0 added `meta.id`, `meta.changed` and the venues' fuller `kept`; 1.4.0 added a venue's hang, room and focus, `outputs.priority`, `outputs.yield`, a song's `skip` and the set list's saved `orders`; 1.5.0 added `settings.quiet` and a live fader's `whileLocked`; 1.6.0 added a cue's `scene`; 1.7.0 added the designer's `notes` and `settings.notesRun`; 1.8.0 added a song part's own tempo (`sections[].bpm`) and a song cue's fade in counts (`fadeBeats` on a timeline `goto`); 1.9.0 added `meta.client` and `settings.contact`; 1.10.0 added `modes[].laser`; 1.11.0 added `settings.haze`, `settings.autopilot`, the `autopilot`, `energy` and `haze` specials and the `haze` fader; 1.12.0 added `settings.backTime`; 1.13.0 added a cue's `block` and `page` and a light's `purpose`, `position`, `gel`, `circuit` and `notes`. 1.14.0 added `meta.basedOn` (a copy of another show that can take its patch); 1.15.0 added a light's `reversed`; 1.16.0 added a group's `surface`, a light's `pxPerUni` and runs in a picture's frame times (`40*750`); 1.17.0 added pyro: a mode's `pyro`, a cue's `pyro`, the timeline's `pyro` moments and the show's `pyroRuns`, and the set's and a song's MIDI timecode start (`tc`) and the song button's `hold`. 1.18.0 added an FX speed fader's `free`, a timetable row's `night`, `settings.phones`, and reads `settings.strobeMax` as a share of 20 flashes a second. 1.19.0 adds no field: a show with a laser or pyro says so in `requiredFeatures` (`laser`, `pyro`). 1.20.0 reads a missing `settings.strobeMax` as 3 flashes a second (it was no limit), takes `1` for no limit, and adds the `strobe` special. 1.21.0 adds Link's `protos`, a protocol per universe. 1.22.0 adds a pyro run's shot's `cause`. 1.23.0 adds what a take of Rec presses records of the hands: the timeline's `fader`, `flash` and `tempo` moments and an effect item's `hand`. 1.24.0 adds a cue's `spread`, its delay fanned over its lights. 1.25.0 adds a timetable row's `sec` and `count`, `settings.phones.feel` and `settings.haze.room`. 1.26.0 adds `settings.handout`, a class handout's lock, with `handout` in `requiredFeatures`, and a list's `solo`. A 1.0.0 reader opens newer files and keeps what it doesn't know untouched; a show with
cells says so in `requiredFeatures`, so an older reader refuses it instead of playing it wrong). The TypeScript types in `src/model/types.ts` are the same thing in code.

The format is open: read it, write it, generate it from a script. Nothing in it is encrypted or
tied to this app. A downloaded file is laid out for reading (indented by two spaces), unless it's
over a megabyte without that: a big pixel show (a wall of strips with a colour per pixel) comes
compact on one line, three times smaller, and any JSON tool lays it out again (`jq . show.luxdmx.json`).
Readers must take both: the layout carries nothing. A show can also travel as a link (R63-10): the
app's address with `#show=` and the file's JSON (compact, its `outputs.devices` emptied) deflated
(zlib, RFC 1950) and written as base64url without padding; opening it is opening that file. A JSON Schema for checking files is in `schema/luxdmx-show.schema.json` (it
allows unknown fields everywhere, like readers must).

## Versioning, and what readers must do

```json
{
  "format": "luxdmx-show",
  "formatVersion": "1.12.0",
  "minReaderVersion": "1.0.0",
  "requiredFeatures": [],
  ...
}
```

- `format` is always `"luxdmx-show"`.
- `formatVersion` is the [semver](https://semver.org) version of the format the file was written
  with. Minor versions only add fields; a major version changes the meaning of existing ones.
- `minReaderVersion` is the oldest format version that can still read this file correctly. A
  reader that's older than this must refuse the file and say so.
- `requiredFeatures` lists features a reader must understand to play the show correctly. A reader
  that doesn't know one of them must refuse the file. There are four:
  - `cells`, written when a cue, a preset, a group or an effect uses single cells of pixel lights
    (`cells` in Values, Groups, Effects);
  - `laser` (1.19.0), written when a light's mode is a laser (`modes[].laser`): a reader from before
    1.10.0 plays a laser as a plain light, with no arming and no stop at Blind;
  - `pyro` (1.19.0), written when a light's mode is a pyro node (`modes[].pyro`) or a cue fires one
    (a cue's `pyro`): a reader from before 1.17.0 sees the node as a plain light, and a cue's value, a
    fader or a fan could put levels on its safety and fire channels without the protocol below.
  - `handout` (1.26.0), written when the show is a class handout (`settings.handout`): an older
    reader would let a student's laptop add the box and loosen the strobe and fog limits.

  A file without any has none. The rule since 1.19.0: **a field that makes something safer for people
  is a required feature**, so a reader that doesn't know it refuses the show instead of playing it
  without. `handout` (1.26.0) is one: a class handout's lock, see `settings.handout`. Looked at and left out, with the reason: `settings.strobeMax` and `settings.fogDuty` are
  in every reader since 1.0.0; `outputs.yield` (1.4.0) and `outputs.priority` decide which of two
  consoles has the lights, which an older reader leaves to the box's merge as before; `settings.haze`
  (1.11.0) caps a hazer's top (an older reader runs it as a fog machine, under `fogDuty`); a MIDI
  mapping's or song button's `hold` and a fader's `whileLocked` guard against slips, not people.
  A writer writes these from what the show uses (`format.ts` `usedFeatures`): one taken out goes
  from the list at the next save; one it doesn't know (a newer app's) stays.
- A writer keeps a newer `formatVersion` and `minReaderVersion` it found in the file (it doesn't
  write its own older numbers over them).
- **A file from a newer app** (a `formatVersion` above the reader's, R50-3): a value of a known field
  that this reader can't use is kept as it is, played as this reader can, and said once, field by
  field, when the show opens. In 1.23.0 these are `settings.stage3d.room` and `act` (shown as the big
  stage and the band), a list's `priority` (plays at normal) and `restart` (starts from its first
  cue), a song button's `do` (does nothing) and Link's `protos` per universe (a protocol it doesn't
  know goes as Art-Net). In a file of the reader's own version or older such a value is damage and
  is mended as before. Saved, the file keeps its newer `formatVersion` (a newer app mustn't run its
  upgrades on it again) and says that an older one saved it:
  `"extensions": { "org.luxdmx.savedByOlder": { "formatVersion": "1.23.0", "app": "..." } }`. The
  newer app can then tell that values it writes may have been edited by an app that didn't know
  them. A file of the reader's own version or older is saved without it (one found is taken off).
- **Unknown fields must be kept.** A reader that finds a field it doesn't know (anywhere, at any
  depth) keeps it and writes it back unchanged when it saves. That's what lets an older app open a
  newer show, edit it, and save it without destroying what it didn't understand.
- `extensions` is the place for data that isn't part of the format: use a reverse-domain key
  (`"org.example.mytool": {...}`). Readers keep it like any other unknown field.
  The app itself uses `"org.luxdmx.mvr": { "uuids": { "<fixture id>": "<MVR uuid>" } }` on a show
  opened from an MVR file, so exporting it again keeps the ids the other program knows its lights by.
- Older files are upgraded on load by one migration per format version, in order. A migration is
  never changed once released.
- **What can't be used is mended, never played.** A file can hold anything (written by hand,
  damaged on the way), and nothing in it may stop the lights. The app reads it like this: an
  entry of a list that isn't an object (a `null`), or has no id or the id of
  one before it, is left out; a number written as text (`"0"`) is that number; a number outside
  its range is brought into it (levels 0 to 1, tempos (`bpm`) 20 to 300, fades, delays and release
  times 0 to 3600 s, a `wait` or `follow` time 0 to 86400 s (one that can't be read waits for GO), `beats` 0 to 10000, effect `speed` 0.05 to 3600, `blocks` 1 to 512, a fog button's `max` 1 to 60 s, 10 s
  when it has none, a timeline's `duration` at most a day); something that isn't a number where one goes (or is endless, like `1e999`) is
  left out, so its default plays. A fixture whose `universe` or `address` can't be read, or is
  out of range, is kept with `absent: true` on the nearest address it could have (sending it would
  light something else), with its part in every look, and said so. A live button, a timeline
  moment, a cue action, a timetable entry or the set list's `between` that points at a list, cue,
  effect, group or preset the file doesn't have is taken off, and said (an effect on no lights is
  kept: it may wait for lights to come).

## Conventions

- All levels are numbers from 0 to 1 (not percent, not DMX). DMX values (0 to 255) only appear
  where the file talks about channels directly (`raw` values, channel ranges, defaults).
- Times are seconds (decimals allowed).
- IDs are strings, unique within their list, and never shown to users. Names are what users see.
- Colours are `{ "r": 0..1, "g": 0..1, "b": 0..1 }`; colour wheel slots use `"#rrggbb"`.
- Universes are Art-Net port-addresses (0 to 32767), the number set on a LuxDMX output.
  Addresses are 1 to 512.

## Top level

| Field | Type | Meaning |
|---|---|---|
| `format`, `formatVersion`, `minReaderVersion`, `requiredFeatures` | | see above |
| `meta` | object | `name`, `created`, `modified` (ISO 8601 times: made, last saved), `app` (what wrote it), `id`, `changed` (below), `client` (optional, 1.9.0: who the show is for or where, "Hotel Krone, bar", up to 120 characters; Shows lists, searches and sorts by it; not set: none), `basedOn` (optional, 1.14.0: a copy of another show, below) |
| `fixtureTypes` | FixtureType[] | every non-built-in type the show uses, so the file is self-contained |
| `fixtures` | Fixture[] | the patch |
| `groups` | Group[] | |
| `presets` | Preset[] | |
| `cueLists` | CueList[] | everything that plays |
| `effects` | Effect[] | chases, rainbows, moves: see Effects |
| `pages` | Page[] | live control pages: see Pages |
| `venues`, `venue` | Venue[], string | the rig per venue and the one picked last: see Fixtures, Venues |
| `outputs` | object | `devices`: `[{ "host": "192.168.1.50" }]`, the LuxDMX boxes to send to; `{ "host": "link", "proto": "sacn" }` is LuxDMX Link on this computer, sending `artnet` (the default), `sacn` or `both` to any node; Link's `protos` (optional, 1.21.0): a universe sent as another of the three than `proto`, `{ "3": "sacn" }` (a node that only takes sACN next to ones on Art-Net), the rest as `proto`; never applied to a pyro node's universe, which goes as `proto` (one protocol only: Art-Net, or sACN when `proto` is `sacn`); an older app leaves it out and sends every universe as `proto`; `priority` (optional, 1.4.0): the show's sACN priority by universe, `{ "0": 150 }` (1 to 200; a universe not in it: 100), sent with every frame to a box (which merges by it) and by Link as the sACN priority; `yield` (optional, 1.4.0): per universe, the first channel left to another source such as a house desk, `{ "0": 200, "3": 1 }`: frames for that universe carry only the channels below it, and `1` means nothing is sent on that universe at all (a box in HTP then leaves the rest to the other source) |
| `settings` | object | `bpm`: tempo for beat-based cues and effects; `stage`: `{ image, opacity }`, a picture (data: URL) drawn under the stage; `marks`: the stage's marks, below; `stage3d.views`: camera views saved with the show, `{ name, p, t }` with where the camera stands and what it looks at in metres; `stage3d.rig`: your own truss pieces, towers and stage decks on the 3D stage (see The 3D stage's venue); `strobeMax`: the strobe limit as a share of 20 flashes a second, 0 to 1 (0.15 is 3 a second; 0 no strobe at all; 1, 20 a second, is no limit). Not set: 3 a second, since 1.20.0 (before: no limit; a file from before without it gets the limit, a show that wants none says `1`, which the app writes when the limit is taken away). No light starts a flash sooner than 1 / (strobeMax x 20) seconds after its last; a light's own strobe channel is held to the part of its range that flashes that fast (assumed 1 to 25 a second across it). Before 1.18.0 the app read it as a share of each strobe's fastest: the same number now holds strobes a little slower; `quiet` (optional, `true`, 1.5.0): a quiet room, a service or a play: the Live page the app makes from the show puts Blinder, Drop and strobing group flashes on no key (they stay as buttons), so nothing that flashes or fogs sits next to Enter; the Church and Theatre templates and *These are my lights* for a play start with it and a strobe limit of 0.2 (not set: the keys as they always were); `handout` (optional, 1.26.0): a class handout, `{ "pin": "h1:…", "strobeMax": 0.15, "fogDuty": { "on": 30, "per": 300 } }`: the file plays on the 3D stage only (the app adds no box, goes on no stage and sends nothing while it's there), `strobeMax` and `fogDuty` in it are the loosest the show's own limits may be (the app holds the stricter of the two, its dialogs refuse looser ones, and a file whose own limits are looser is read at the lock's); `pin` is the teacher's PIN as its hash (as `lockPin`), and with it the app deletes `handout`; a lock that isn't whole is dropped (it can't be checked); the file also lists `handout` in `requiredFeatures`. It keeps honest people honest, not more: the file can be edited. `fogDuty` (optional): `{ "on": 30, "per": 300 }`, the fog machines' share of the time, at most `on` seconds (0 to 600) of fog in any `per` seconds (60 to 3600); not set: 30 in 300; `on` 0 (or as long as `per`): no limit; `progFade`: seconds (up to 10) a light the programmer changes takes to get there (not set: at once); `backTime` (optional, 1.12.0): seconds (0 to 60) Back and "As it was" (Backspace) take to put the stage back after a wrong GO, or `"cue"` for Back to take the earlier cue's own fade ("As it was" then takes 1 s); not set: 1 s (before 1.12.0 Back took the earlier cue's fade and "As it was" half a second); `moveAim`: `"with"` lets a moved head's beams move with it (not set: they stay on their spots); `haze` (optional, 1.11.0): `{ "level": 0.25, "max": 0.6 }`, the hazers' own model: `level` (0 to 1) is what the Haze button runs them at all night (not set: 0.25), `max` (0.05 to 1) the most a live button hazes (the Haze fader's top, a hazer held up on a Fog button; not set: 0.6); `room` (optional, 1.25.0): `{ "on": 30, "per": 300 }`, a small room: the Haze button hazes `on` seconds (1 or more) in every `per` seconds (10 to 3600, more than `on`), counted from when it was switched on, hazer and fan at 0 between; not set: all night (*These are my lights* with a Small stage writes 30 in 300; an older app hazes all night); `fogDuty` is for fog machines (a hazer is a fixture with a `haze` channel and no `fog` channel); `autopilot` (optional, `true`, 1.11.0): the Live page the app makes starts with the Autopilot and its Energy (a DJ's show; it never starts by itself); not set: no such buttons; `contact` (optional, 1.9.0): who to call about an installation, free text up to 500 characters ("Questions: Lichtverleih Maier, 0171 2345678"), printed on the install handover (not set: none); `bomPrices`, `bom`: the rig's parts list priced your way, see Rig costs below |
| `notes` | DesignerNote[] | optional (1.7.0): the designer's notes from the runs, see Designer's notes below |
| `pyroRuns` | PyroRun[] | optional (1.17.0): what the pyro did in the last runs, see Pyro below |
| `timeline`, `setlist` | object | the song that's up, and the other songs of the set: see The timeline, The set list |
| `extensions` | object | anything else, under reverse-domain keys |

`meta.basedOn` (optional, 1.14.0) says the show is a copy of another one, a seasonal variant (the
Christmas copy of "Sunday service"): `{ "id": "<the main show's meta.id>", "name": "Sunday service",
"at": "<ISO 8601>", "lights": ["f1", "f2", …] }`. `at` is when the copy was made or last took the
main show's patch, `lights` the ids of the main show's lights then (optional). Duplicate writes it;
*Bring the patch over* (the app, R38-10) rewrites it. A reader that brings a patch over takes the main
show's lights by id (their whole record: type, mode, universe, address, name, number, place, setup),
adds the main show's lights the copy hasn't (unless they're in `lights`: the copy left them out on
purpose), removes the copy's lights that are in `lights` but no longer in the main show (the copy's
own lights, never in `lights`, stay), and takes the main show's groups (the copy's own lights in a
group stay in it). Cues, presets, lists and pages are the copy's own and stay. An empty or broken
`basedOn` (no id, no name, a time that isn't one) is left out; without `lights` nothing is removed.
Older readers keep it untouched, like any field they don't know.

`meta.id` (optional, added in 1.3.0) is the show's own id: any string, written once and kept in
every file of that show, on every computer it goes to. A copy kept beside it ("Keep both",
Duplicate) gets a new one. `meta.changed` (optional, an ISO 8601 time) is when something in the
show last changed; `modified` is only when it was last written, so a save alone doesn't make a show
look newer. Opening a file whose `meta.id` is a show the reader already has: the same content (not
counting `modified`, `changed`, the name and `outputs`) is that show; otherwise the app asks (keep
both, replace, or nothing) and says which was changed later. A file without `meta.id` (written before
1.3.0) opens as ever and gets one; the app then matches it by its name. An empty or non-text `id`
or `changed`, or a `changed` that isn't a time, is left out.

## Fixture types

```json
{
  "id": "ofl:cameo/flat-pro-18",
  "manufacturer": "Cameo",
  "model": "Flat Pro 18",
  "source": "ofl",
  "ref": "cameo/flat-pro-18",
  "physical": { "panDeg": 540, "tiltDeg": 270 },
  "modes": [
    { "name": "6 ch", "channels": [
      { "name": "Dimmer", "attr": "intensity" },
      { "name": "Red", "attr": "red" },
      { "name": "Pan fine", "attr": "pan", "fine": true },
      { "name": "Shutter", "attr": "shutter", "ranges": [
        { "from": 0, "to": 7, "label": "Closed", "kind": "closed" },
        { "from": 8, "to": 15, "label": "Open", "kind": "open" },
        { "from": 16, "to": 255, "label": "Strobe slow-fast", "kind": "strobe" } ] },
      { "name": "Iris", "attr": "iris", "span": [0, 191], "ranges": [ ... ] }
    ] }
  ]
}
```

- `source`: `generic` (built in), `ofl` (Open Fixture Library), `gdtf`, `qxf` (QLC+), `user`.
- `physical` (optional): `panDeg`, `tiltDeg`, how far pan and tilt go from 0 to 255, in degrees;
  `rollDeg`, how far a third axis (roll) turns (360 when not said); `beamDeg`, the beam's opening
  angle in degrees, `[narrowest, widest]` (zoomed in and out; the same twice for a light without a
  zoom), from the fixture file (OFL `physical.lens.degreesMinMax` or a zoom's angles, GDTF a zoom
  in degrees or the beam's `BeamAngle`, QLC+ `Lens DegreesMin/DegreesMax`). The 3D stage draws the
  beam at that angle; without it, a guess for its kind. `dims`: how big it is in metres, `{ w, h, d }`
  (each 0.02 to 100, each optional; `w` across: a strip's or a bar's length, a matrix's width), as the
  3D stage draws it. `travel` and `hoistSpeed`, for a winch:
  how far its load goes from the top down (metres, 0.1 to 100) and its top speed (metres a second,
  0.01 to 10); the 3D stage moves it so (4 m and 0.4 m/s when not said).
- `modes[].laser` (optional, `true`, 1.10.0): the fixture is a laser. Every mode of a laser type
  says so (a reader that finds it on one mode puts it on all). An app treats it like an effect
  machine: its program channels (`effectMacro`, `colorMacro`, a raw channel with an off range) and
  its light channels send their off value until the machines are armed, and on Blackout, a master
  at 0 or Blind. Not set: not a laser (files from before 1.10.0 read as they were).
- `modes[].pyro` (optional, `"openfireworks"`, 1.17.0): the mode is an OpenFireworks ignition node
  (26 channels: 1 safety, 2 key, 3 to 26 fire J1 to J24). An app writes those channels only by the
  node's safety protocol (see Pyro below), never from a look. Any other value is removed by a
  reader (an unknown pyro protocol never plays). The built-in type is `ofw-node24`.
- `rdm` (optional): what the real fixture says it is over RDM, so a light found on the line is
  patched with this type: `maker` (its ESTA manufacturer id), `model` (its device model id) and
  `modes`, its RDM personalities by number (`{ "1": "6 ch" }`, the name of this type's mode).
  A GDTF file brings them along; a copy of a type made for one light leaves them out.
- Built-in generic types (ids starting with `gen-`) are not stored in the file; a reader that
  doesn't know one should treat the fixture's channels as `raw`.
- A channel's `attr` says what it does:

| attr | meaning |
|---|---|
| `intensity` | dimmer |
| `red`, `green`, `blue`, `white`, `warmWhite`, `coolWhite`, `amber`, `uv`, `lime`, `cyan`, `magenta`, `yellow` | colour emitters / CMY flags |
| `cct` | colour temperature, 0 = warm, 255 = cool |
| `colorWheel` | colour wheel; slots are `ranges` with a `color` |
| `pan`, `tilt` | position; `fine: true` marks the low byte of a 16-bit pair |
| `strobe` | 0 = no strobe, then slow to fast |
| `shutter` | `ranges` with `kind` `open`, `closed`, `strobe` (and on wheels `slot`, or `other`) |
| `gobo` | gobo wheel; slots are `ranges` |
| `gobo2` | a second gobo wheel (most profile spots have a static and a rotating one); slots are `ranges` |
| `goboRotation`, `gobo2Rotation`, `prism`, `prismRotation`, `zoom`, `focus`, `iris`, `frost` | beam (each wheel's rotation, the prism and its turning) |
| `animation`, `animationRotation` | an animation wheel: how far it's in (or which part), and its turning |
| `panRotation`, `tiltRotation` | endless pan / tilt: turning round and round (ranges: off, CW, stop, CCW, or an index) |
| `roll`, `rollRotation` | a third axis (the head turning round its own beam, over the type's `physical.rollDeg`), and its endless turning |
| `hoist` | a winch (kinetics): how far down its load is, 0 at the top of its travel, 1 at the bottom. Sent only while the machines are armed, within the light's `hoistLimits` (a `raw` number on its channel is never sent); safe, or armed with nothing setting it, the last value sent armed is held (never 0, its top). A winch's motion enable is an `enable` channel; it stays shut while the winch's place isn't known |
| `effectMacro` | the light's own built-in effects (programs, chases); each is a range of the channel, picked by its place in the list |
| `effectSpeed` | the speed of those effects |
| `colorMacro` | the light's own colour programs (fades, chases); each is a range, picked like the effects |
| `fog`, `haze`, `fan` | atmospherics |
| `confetti`, `bubbles`, `flame`, `sparks`, `co2` | effect machines: confetti fires once each time it rises past 50 %, the others run while above 0 |
| `enable` | a machine's own safety / enable channel: the app drives it, on (its range labelled enable, armed, active or ready, else 255) while the machines are armed, 0 while they're safe; a look or a raw value never sets it |
| `speed` | pan/tilt or internal effect speed |
| `control` | reset, lamp, internal programs: sits at its `default`, never driven |
| `raw` | anything else: its `default`, unless a cue sets it by channel index |

A mode can say where its pixels are, `layout`, for a ring or a matrix. Cells count in data order.
It has to fit the mode's pixels, or it's dropped with a note and the light runs as a strip.

```json
{ "kind": "rings", "rings": [60, 48, 40, 32, 24, 16, 12, 8, 1], "ccw": false, "turn": 0 }
{ "kind": "matrix", "cols": 16, "rows": 16, "zigzag": true, "vertical": false, "from": "tl" }
```

`rings`: LEDs per ring, in the order the data runs through them. A bigger ring is further out, the
steps between rings are even, each ring starts at the top and runs clockwise (`ccw` the other way;
`turn` degrees turns it all). `matrix`: lines of LEDs from the corner `from` (`tl`, `tr`, `bl`, `br`,
top left unless it says), along the rows (`vertical`: along the columns); `zigzag`: every second
line runs back.

A mode with more than 512 channels runs on over the following universes from its `universe` and
`address`, with whole pixels on each: `floor(room / size) * size` channels, where `size` is its
channels per cell (3: 170 pixels a universe, 4: 128). Only a pixel mode (channels with a `cell`)
may have more than 512, and none more than 16384; a reader leaves any other mode out, with a note.
A light's `pxPerUni` (1.16.0, below) sets fewer pixels a universe: then it runs on over the next
universe after that many pixels, even when its mode would fit in one.

- `default` is the DMX value sent when nothing drives the channel. Never something dangerous: a
  reader takes back (with a note) and an app never sends a default above 0 on `fog`, `haze`,
  `bubbles`, `confetti`, `flame`, `sparks`, `co2` or `enable`; on `strobe` only a default inside a
  range whose label says it's off or open (else that range's start, else 0); on `shutter` never one
  inside its strobe range (its open range's middle instead); on a machine's `effectMacro` /
  `colorMacro` only up to its off range (model/safety.ts `safeDefault`). `cell` (0-based) marks which
  pixel of a multi-cell fixture a channel belongs to. `span: [from, to]` is the DMX range the
  attribute moves through when it only owns part of the channel (an iris on 0..191 with effects
  above): value 0 sends `from`, 1 sends `to`. A dimmer's span comes from its ranges when they have
  a strobe or an effect in it (the dimmer part, never into the strobe), and since R44-1 it follows
  them when they change: a type saved with other ranges gets its span worked out again (and loses
  one that would reach into the strobe). A span set by hand on the same ranges stays. The file
  format is the same (no new field, no migration); an older file's span is read as it is.

## Fixtures

```json
{ "id": "f1", "name": "PAR 1", "num": 1, "typeId": "gen-drgb", "mode": "4 ch",
  "universe": 0, "address": 1, "x": 0.25, "y": 0.1, "invertPan": false }
```

`x`, `y` place the fixture on the 2D stage (0 to 1, top left is 0,0). `mode` is the mode's name.
A fixture whose `typeId` the file doesn't carry (and the app doesn't know) is kept as it is: dark,
on its address, its values in every look, said when the show opens. For clash checks it takes as
many channels as its `mode` names (`"12 ch"`, `"16-channel"`, 1 to 512), else one (R50-6).
`num` is its number (a whole number from 1, each once), what the console and typed commands go by
("5 @ full"). It stays when other fixtures are added, deleted or moved in the list. A file without
numbers, or with a number used twice, gets them in list order after the highest one.

For the 3D stage (all optional; without them a fixture hangs on the nearest truss or stands on
the deck, by its kind, under its 2D place):

- `p3`: `{ "x", "y", "z" }` in metres, y up; the deck's top is at y 1.2, its middle at x 0, z 0;
  the audience is at +z. `x`, `y` (2D) follow it. A standing light's `p3` is its base; a hung one's
  (its own up facing down) is 0.35 m under the truss's bottom chord, where its body starts. An MVR
  export writes the clamp as the fixture's origin (that 0.35 m back up its own up axis), the import
  takes it down again.
- `rot`: `{ "yaw", "pitch", "roll" }` in degrees, applied yaw (about up), then pitch, then roll.
- `absent`: `true` when the light isn't here tonight (another venue's rig). It stays in every look and
  effect, nothing goes out to it, and its address is free for another light (no clash). Left out otherwise.
  An effect's elements leave absent lights out (a chase over 8 with 2 absent has 6 elements, see Effects),
  so the result depends only on the show and which lights are absent.
- `purpose`, `position`, `gel`, `circuit`, `notes` (optional text, 1.13.0): the paperwork, words for
  the channel hookup and the magic sheet, nothing on the wire: what the light is for ("DS wash, area
  3"), where it hangs ("FOH bar"), its gel ("L201"), the dimmer or circuit it's on, and a note. Each
  1 to 60 characters (`notes` up to 400), trimmed; empty is left out. A reader mends a number to its
  text and drops anything else.

  Its own up is where a standing moving head's base faces (and a fixed light's beam); front is +z.
  Hanging is `roll: 180`.
- `panOffset`, `tiltOffset`: degrees, where DMX 50 % really points (calibration). The pan and
  tilt range come from the fixture's own `panDeg`, `tiltDeg` when it has them, else from the
  type's `physical` (`panDeg`, `tiltDeg`; 540 and 270 if unknown). A head at tilt 50 % points
  straight along its base's up; pan 50 % tilts it towards its front.
- `panDeg`, `tiltDeg`: this light's own pan and tilt range in degrees (1 to 1080), for a type that
  doesn't say or says wrong. Optional.
- `beamDeg`: this light's own beam angle in degrees (0.5 to 180), `[at zoom 0 %, at zoom 100 %]`, over
  its type's `physical.beamDeg`. Usually the narrow one first; the wide one first means its zoom
  channel closes the beam as it goes up. Optional.
- `bright`: how bright pictures draw it, matched to the real light: `{ "full", "half" }`, `full` a
  factor at full (0.05 to 4; 1, as drawn, when left out), `half` how bright it looks at 50 % next to
  full (0.02 to 0.98; 0.5, straight, when left out; in between `level ^ (ln half / ln 0.5) * full`).
  Never changes the DMX. Optional, each part too.
- `dims`: this light's own size, `{ w, h, d }` in metres as in a type's `physical.dims`, over its
  type's (a strip cut to the length of the bar, a bigger PAR). Optional; a value that can't be right
  is left out with a note.
- `cloth`: stage machinery's cloth, `{ "w", "h", "picture" }`: a curtain track's or a fly bar's
  width and height in metres, and the picture painted on a drop (`forest`, `city`, `stars`,
  `castle`, `sea`, `clouds`). Optional, each part too: a curtain spans its type's `physical.travel`,
  10.4 m high; a drop is 18 x 10.2 m, a forest. On a curtain `hoist` is how far it's open (0 shut,
  1 open), on a fly bar how far its drop is flown in (0 out, 1 in).
- `hoistLimits`: a winch's soft limits, `[highest, lowest]` as parts of its travel (0 the top, 1 the
  bottom): whatever a cue says, its `hoist` is sent within them. Optional (none: its whole travel);
  anything that isn't two numbers from 0 to 1 is left out with a note.
- `swapPanTilt`: `true` sends what a cue has as pan to the light's tilt channel and tilt to its
  pan channel. `invertPan` / `invertTilt` and the offsets are the motors' own (after the swap).
  Optional, default `false`.
- `panReversed`, `tiltReversed`: `true` when this light's pan (tilt) turns the other way round
  from what its type says. Only the model follows it (the 3D stage, Aim, the mounting picture: the
  range counts backwards); the DMX is the same. `invertPan` / `invertTilt` turn what goes out
  round instead, and the model with it. Optional, default `false`.
- `lined`: a moving head lined up with the real stage: `{ "base": { "p", "rot" }, "at": { "p", "rot" },
  "seen": { "fl": { "pan": 0.41, "tilt": 0.63 } }, "sure": true }`. `seen` has, by the id of a mark in
  `settings.marks`, what its pan and tilt motors got (0 to 1 on the wire, after invert and swap) with
  its beam on that mark; `base` is where the show had it before, `at` where the marks put it (its `p3`
  and `rot` unless it was moved since), `sure` that its place was measured with a tape, `rev` that its
  pan was already reversed, `range` its ranges before and after the marks measured them. The light's `p3`, `rot`, offsets and `panReversed` are worked out from it
  (`src/model/lineUp.ts`) and are what players use; this is kept so one mark can be put right later.
  Optional; without a readable `base` or any mark it's left out.
- `uid`: the real light this fixture is, its RDM UID (`"MMMM:DDDDDDDD"`, the maker's ESTA id and
  the light's own number, hex). Set when the fixture was patched from the rig or matched to a light
  found with RDM; the rig check follows the light by it wherever its address goes. Optional.
- `led`: how a pixel light's LEDs really light, set by hand: `{ "gamma": 2.2, "bright": 150, "maxMa":
  500, "maPerCh": 20, "idleMa": 1 }`, any of them (gamma 1 to 4, brightness 0 to 255 as on a box's
  pixel port, the power cap in mA with 0 for none, mA per channel at full and per dark pixel). Only
  for the stage pictures: the DMX is the same. Unset: what the box playing it says about its port,
  else a port as it comes (2.2, 255, no cap, 20, 1). Optional.
- `layout`: a ring or a matrix wired or hung differently from its type, the same shape as a mode's
  `layout` (below the channel list above). It counts only when it has as many pixels as the type's
  layout; one that doesn't is ignored and the type's is used. Optional, set by the light's LEDs tab.
- `reversed` (optional, `true`, 1.15.0): a light with cells but no ring or matrix of its own (a
  pixel bar, a strip from the library) hung or wired the other way round: its first cell is at the
  right as you look at it. Effects run along it by where each cell is, and the stage draws it that
  way; the DMX is the same. Ignored on a ring or a matrix (their wiring is `layout`). Set by the
  light's LEDs tab.
- `pxPerUni` (optional, a whole number 1 to 512, 1.16.0): a pixel light's pixels a universe, as its
  controller takes them (170, 168, 150; 128 for RGBW; a matrix often one row or column each). From
  `address` on its universe, then after every `pxPerUni` pixels from channel 1 of the next one.
  Not set: as many whole pixels as fit (170 RGB, 128 RGBW), and only a mode over 512 channels runs
  on. Ignored when it's as many as fit or more, or on a light without cells; mend drops a value
  out of range. Set in the Add dialog and the light's patch.

### Venues

The same show on another rig (Club Rex, the town hall). `venues` is optional:
`[{ "id", "name", "patch": { "<fixture id>": { "u": 0, "a": 17, "t": "gen-mover8", "m": "", "absent": true } }, "kept": { … } }]`, where `u` and
`a` are the light's universe and address there, `t` and `m` its fixture type and mode there (optional: older
files have none, then the type stays as it is) and `absent` that it isn't there. Picking a venue writes
those onto the fixtures (`universe`, `address`, `typeId`, `mode`, `absent`; a new type refits the cue values as Replace does). A `t` that
names a type the show doesn't have leaves the light's type as it is and makes it `absent` at that venue
(a reader must not send it a layout it doesn't have).

Whenever a light gets another type or mode (a venue picked, Replace, a type or mode changed), every venue
whose `patch` has it with the type and mode it had keeps what the change did to it, in
`kept[<fixture id>]`: per cue and preset, `"c:<cue id>"` / `"p:<preset id>": { "was": Values, "now": Values }`,
the light's whole values there before (`was`) and after (`now`; either left out when there were none), and
`"light": { "was": { "name", "panDeg", "tiltDeg" }, "now": { … } }` for the light's own fields that changed.
Picking that venue again puts every `was` back as it was (a cue or preset deleted since is skipped) and
drops the light's entry from every venue that has its new type. So each venue keeps its own version of the
looks of a light that is another model there. A head that gets a type with another pan/tilt range (both
in `physical`, or the light's own `panDeg`/`tiltDeg` for the old one; the generic heads say 540 and 270) has its pan and tilt converted by
angle around the middle, `v' = 0.5 + (v - 0.5) * old / new`, clamped to 0..1, in cues, its presets
(a shared position preset gets the light's own value in `perFixture`) and the programmer.
**Hang, room and focus (1.4.0, all optional).** A patch entry can have `h`, how the light hangs at that
venue: `{ "x", "y", "p3", "rot", "invertPan", "invertTilt", "swapPanTilt", "panReversed", "tiltReversed",
"panOffset", "tiltOffset", "lined" }`, each as on a fixture (see Fixtures), left out when not set (a flag
that's off, an offset of 0). An `h` that's there, even `{}`, is the whole hang: picking the venue writes
every field of it onto the fixture and takes off the ones it doesn't have (except `x`, `y`). Without `h`
(every venue before 1.4.0) picking the venue leaves the hang as it is. `room` (optional) is
`{ "stage3d", "marks" }`: `settings.stage3d` without its `views` (camera views stay the show's) and
`settings.marks` at that venue; picking the venue puts them in place of the show's (a part `room` doesn't
have is taken off). `focus` (optional) is the venue's own position presets, by preset id:
`{ "<preset id>": { "values": Values, "perFixture": { … } } }`; picking the venue puts each into that
position preset (a preset not in it, made later, stays as it is), so every cue that refers to the preset
points where it was focused at that venue. The app writes all three whenever a venue is saved, and a
venue counts as changed when the hang, the room or a position preset in its `focus` differs from the show
now. A broken `h` field, `room` part or `focus` entry is left out when the show is read.

Files from before 1.3.0 have entries of only `{ "raw", "cells" }` per cue and preset: a reader puts those
back onto the light's values as they are. A fixture not in the venue's `patch` (added
later) wasn't there and gets `absent`, an id in it that no fixture has is ignored. `venue` is the id of the venue
picked last (left out when it names none). A broken entry is left out when the show is read.

## Groups

```json
{ "id": "g1", "name": "Front", "fixtures": ["f1", "f2", "f3"], "auto": false }
```

The order of `fixtures` is the order effects run in. `auto: true` marks groups the app made from
the patch (it may rebuild them). `cells` (optional, numbers from 0) makes it a group of some cells
of its lights ("Rim": `[0, 1, ... 59]` on discs): selecting it picks those cells, and an effect on
the group (without `cells` of its own) runs on just them, in this order. `num` (optional, a whole
number from 1, no two the same) is its number on the console ("group 5"); it stays when the list
is reordered. A group without one counts by its place, after the numbers that are taken (a show
from before has none: its groups are 1, 2, 3 in order).
`max` (optional, 0 to under 1): its lights (or its cells) are never brighter than that, whatever
a look, a flash or a master asks; not set is no limit.

`surface` (optional, 1.16.0) makes its lights one picture for the effects (a pixel map): a wall of
strips, panels side by side, a ring next to a matrix.

```json
"surface": { "at": { "f1": { "x": 0, "y": 0, "turn": 270 }, "f2": { "x": 1, "y": 0, "turn": 270 } } }
```

`at` has each light's place: `x`, `y` whole numbers 0 to 4095, the column and row of its top left
pixel on the surface, counted from the top left. A light is its own grid of pixels first (a strip
one row, cell 0 on the left; a matrix or a ring by where its LEDs are, a light without cells one
pixel), mirrored left to right when `flip` is `true`, then turned clockwise by `turn` (90, 180 or
270; a standing strip with cell 0 at the bottom is 270). The surface is as wide and high as what's
placed on it. Pixel effects of the group (shapes, text, pictures, video, the pixel shows) draw on
the whole surface and each light shows its part; effects that move heads ignore it, and so do
effects on single cells. A light of the group not in `at` goes to the right of the others, at the
top. Mend drops places of lights that aren't in the group and a surface it can't read (the
lights then play each on their own, as without one). The app lays it out from where the lights
hang (the 3D stage, the plan), and you can place and turn each by hand.

## Values

The state of one fixture. Every field is optional: a missing field means "not touched".

```json
{ "intensity": 0.8, "color": { "r": 1, "g": 0.5, "b": 0 }, "white": 0, "pan": 0.5, "tilt": 0.3,
  "strobe": 0, "gobo": 0.5, "zoom": 1, "fog": 0, "raw": { "7": 200 } }
```

- Numeric attributes: `intensity`, `white`, `amber`, `uv`, `cct`, `pan`, `tilt`, `strobe`, `zoom`,
  `focus`, `iris`, `frost`, `prism`, `goboRotation`, `gobo`, `fog`, `haze`, `fan`, `speed`,
  `confetti`, `bubbles`, `flame`, `sparks`, `co2`, `gobo2`, `gobo2Rotation`, `prismRotation`,
  `animation`, `animationRotation`, `effectMacro`, `effectSpeed`, `colorMacro`, `goboShake`,
  `goboScroll`, `gobo2Shake`, `gobo2Scroll`, `panRotation`, `tiltRotation`, `roll`, `rollRotation`,
  `hoist`.
- `gobo`, `gobo2`, `effectMacro` and `colorMacro` pick a slot by its position in the channel's slot
  list (0 = first, 1 = last; a channel without ranges takes it as a plain level). They jump to the
  new slot when a fade starts, they don't fade through the ones in between.
- `goboShake` / `gobo2Shake` (0..1: 0 still, then how fast) and `goboScroll` / `gobo2Scroll`
  (-1..1: counter-clockwise .. clockwise, 0 not running, the only attributes below 0) are a gobo
  wheel's own functions: the gobo on it shaking, and the whole wheel running round through its
  gobos. They go out on the wheel channel's other ranges (a range named "Shake 3 ..." for the third
  slot, counting Open; "... rotation CW / CCW ..." for running round; "fast..slow" in the name
  turns the speed round); a channel without such ranges just shows the slot. They jump like the
  slots. (Added in 1.2.0; an older reader leaves them out.)
- `raw` sets channels by their index in the fixture's mode (as a string key) to a DMX value.
- `cells` sets single cells of a fixture made of cells (a pixel bar, a ring, each LED of a pixel
  head: the channels with a `cell`), by cell index from 0 (as a string key). A cell takes
  `intensity`, `color`, `white`, `amber` and `uv` (values or preset references, like the fixture's
  own), and on a fixture whose cells are heads (a moving bar: `pan` or `tilt` channels with a
  `cell`) also `pan` and `tilt`, where that head points (a `tilt` for the whole bar tilts every
  head, as `color` does); on one whose cells are winches (`hoist` channels with a `cell`), `hoist`.
  A position preset of a moving bar keeps each head's own `pan` / `tilt` as `cells` in its values
  (or its `perFixture` entry); a cue referring to the preset's `pan` or `tilt` gets them too. What a cell doesn't set, it takes from the fixture's own values, so
  `{ "intensity": 0, "cells": { "0": { "intensity": 1 } } }` lights only the first cell and
  `{ "color": { "preset": "p-blue" }, "cells": { "3": { "color": { "preset": "p-red" } } } }` makes
  cell 3 red and every other cell blue.
  - In a play, cues add up cell by cell like everything else: a later cue that sets cell 5 keeps
    the cell 2 an earlier one set. A later cue that sets a fixture's own colour (or level) for
    the whole light takes the cells with it (all blue means every cell blue).
  - Intensity is highest-takes-precedence per cell across lists, like the fixture's own: a list
    that doesn't name cells lights all of them at its level.
  - Effects on cells (a pixel chase) run on top of what the cues set.
  - Cell numbers past the fixture's cells are kept but do nothing.
- Any attribute can instead hold a preset reference: `"color": { "preset": "p-warm" }`.
- How a colour reaches a fixture is the reader's job (the app does: RGB direct; white extracted
  onto a white emitter when `white` isn't set; CMY inverted; colour wheel nearest slot; on a
  fixture that only has warm/cool white or a colour temperature channel, a whitish colour sets the
  temperature (warm white 0, white 0.5, cool white 1) when `cct` isn't set, and a real colour
  leaves it alone. A warm/cool pair with no `cct` runs both whites at full).

## Presets

```json
{ "id": "p-warm", "name": "Warm white", "kind": "color",
  "values": { "color": { "r": 1, "g": 0.78, "b": 0.5 } },
  "perFixture": { "f7": { "color": { "r": 1, "g": 0.7, "b": 0.45 } } } }
```

`kind` is `color`, `position`, `beam` or `intensity`. `values` apply to every fixture that has the
attribute; `perFixture` overrides them per fixture (positions usually live there). Presets don't
reference other presets. `mark` (optional): the id of a mark in `settings.marks` this position preset
points at; it's worked out again when a head is lined up. The built-in starter looks and templates put
head positions in their cues as references to position presets (`{ "preset": "pp-stage" }`, or a
`"<look> focus"` preset the template made for a spot several looks share), just as colours go by colour
presets; a venue can keep its own version of each position preset (Venues, `focus`). Shows written
before keep their plain numbers: nothing is turned into references when a file is read.

## Cue lists

Everything that plays is a cue list: a scene is a list with one cue, a chase is a looping list
whose cues advance on their own, a theatre show is a list you step through with GO.

```json
{
  "id": "l1", "name": "Show", "end": "stop",
  "priority": "normal", "releaseTime": 2, "restart": "first",
  "cues": [
    { "id": "c1", "name": "Opening", "fade": 3, "fadeOut": 1, "delay": 0,
      "advance": { "mode": "manual" },
      "values": { "f1": { "intensity": 1, "color": { "preset": "p-warm" } } },
      "effects": ["e1"], "actions": [ { "do": "start", "list": "l2" } ], "note": "on the downbeat" }
  ]
}
```

- `color` (optional, `#rrggbb`): the list's colour on the tabs, its buttons and the timeline.
- `end`: `stop` (stay on the last cue), `loop` (back to the first), `release` (fade out).
- `priority` (`low`, `normal`, `high`), `releaseTime` (seconds, default 2) and `restart` (`first`
  or `resume`) are optional.
- `play` (optional): `true` runs the list as a play (Record goes after the cue on stage, the live
  page shows the whole list), `false` as a set of moods; unset, a list with standby notes or cues
  that follow on is taken for a play.
- `record` (optional, `changes` or `looks`): what Record and Update keep in this list, only what the
  programmer holds (in a play the cues track through) or each touched fixture with its whole look.
  Unset: `settings.recordChanges` decides (so a file from before plays and records as it did). The
  app sets `changes` on a new play.
- `markMoves` (optional, a play only): `true` moves lights in black. A light that's dark in a cue
  (no level of its own or of a cell in the cue as it tracks) already takes the position, colour and
  beam it has in the next cue where it comes up, so it doesn't swing in while it fades up. Never a
  level, fog, haze, a machine, a winch (`hoist`) or raw channels; never a light one of the cue's
  effects runs on, or one another list or an effect lights at the GO. Nothing is stored in the cues:
  it's worked out from the list. Unset or `false`: off, the list plays as it always did.
  `markDelay` (optional, seconds 0 to 60, default 1): how long after a light has gone out it's moved
  (one that's dark at the GO moves at once). The move takes the cue's fade, or its own colour /
  position / beam times.
- `solo` (optional, `true`, 1.26.0): when the list starts (from not playing, or fading out), the
  other lists that are playing fade out in their own release time, so one scene doesn't shine
  through the next (a class's groups, played in turn). Lists started at the same moment (a song's
  first cues) stay, and a GO on it while it plays lets nothing go. Unset: as before. An older reader
  plays it without that (the lights it doesn't set keep what the others gave them).
- `bpm` (optional) is the song's tempo: when a set list makes this the list GO plays, the show
  tempo (`settings.bpm`) is set to it. Following the music overrides it while it's on.
- A cue's `values` lists only the fixtures it sets. Fixtures it doesn't list keep what the list had
  for them.
- `fade` is the crossfade time. `fadeOut` (intensity going down) and `delay` (before the fade
  starts) are optional. `times` (optional): `{ "color": 0, "position": 4, "beam": 2 }`, a fade of
  its own in seconds for colour (`color`, `cct`), position (`pan`, `tilt`) and the beam (zoom,
  focus, iris, frost, prism, gobos, animation and their rotations); one not given uses `fade`.
  Intensity and white, amber, UV keep `fade` / `fadeOut`.
- `spread` (optional, 1.24.0): `{ "delay": 2, "group": "g1" }`, the delay fanned over the cue's
  lights: the first light the cue sets starts at `delay`, the last `spread.delay` seconds (above 0,
  at most 600) later, the others evenly between. The order: `group`'s lights that the cue sets, in
  the group's order, then the cue's other lights in patch order (no `group`, or one that's gone:
  patch order). A jump with a time of its own (Back, the Timeline) starts them together, as it skips
  `delay`; a follow counts from the last light's start. An older reader keeps it and starts every
  light at `delay`.
- `fadeBeats` (optional, 0 to 256): the fade in beats at the tempo playing (4 is a bar). When it's
  there it's used instead of `fade` (and of `fadeOut` when that's left out), at whatever tempo is
  playing when the cue starts; `fade` keeps the seconds it was last set to, so a reader that
  doesn't know beats still fades. Left out: `fade` as always.
- `energy` (optional): `"calm"`, `"medium"` or `"big"`, what kind of look it is for Auto GO going
  by the music's energy (a calm one in a breakdown, a big one on the drop). Left out: Auto GO goes
  by how bright and busy the look is.
- `num` (optional) is the cue's number as in a script (`20.5`). A list without numbers is numbered by
  position; once a cue went in between two others every cue carries its own, and readers should
  show `num` when present, the position (1, 2, 3) otherwise.
- `pyro` (optional, 1.17.0): the pyro jacks this cue fires on its GO, `[{ "fixture": "n1", "jack": 3 }]`:
  `fixture` a light with a `pyro` mode, `jack` 1 to 24, no pair twice. A reader drops a shot with a
  jack out of range or a pair seen before; a shot on a light that isn't a pyro node stays in the file
  but never fires (the run says `nonode`). See Pyro below.
- `scene` (optional, a name up to 80 characters, 1.6.0): this cue starts a scene or an act of a play
  (`"Scene 4: The forest"`, `"Act 2"`). The app shows it as a heading over the cue in the cue list,
  on Live's whole-list panel and on the printed cue sheet, and `goto scene 4` or Ctrl+K go to the cue
  (a quiet jump, as any jump by hand). It changes nothing in how the list plays. Not set: no heading
  (a file from before opens and plays exactly as it did). An empty or non-text value is dropped.
- `block: true` (optional, 1.13.0): a block. Tracking stops here: when an edit to an earlier cue (an
  update, a cue put in, deleted or moved) would change what tracks into this cue, the app writes the
  values this cue had into it instead, so this cue and every cue after it keep their look; a light the
  edit brought up that had no level here before gets intensity 0 written in. It changes nothing in
  how the list plays (a reader that doesn't know it plays the file right). The app sets it when a
  scene is named on a cue. Anything other than `true` is dropped.
- `page` (optional, text up to 20 characters, 1.13.0): the script page the cue is called from
  (`"34"`, `"12a"`), on the cue sheet. Empty: dropped.
- `auto: false` (optional): Auto GO leaves this cue out. GO by hand, waits and follows play it as usual.
- `effects` lists effect ids that run while the cue is on stage. They fade in with the cue's fade,
  and fade out with the fade of the next cue that doesn't list them (or with the release).
- `advance` says what happens after the cue:

| mode | fields | next cue starts |
|---|---|---|
| `manual` | | on GO |
| `wait` | `time` | `time` seconds after this cue started |
| `follow` | `time` | `time` seconds after this cue's fade finished |
| `beats` | `beats` | after that many beats at `settings.bpm` |

- `actions` run when the cue starts:

| do | fields | |
|---|---|---|
| `start` | `list` | start that list (from its first cue) if it isn't running |
| `go` | `list` | GO on that list |
| `release` | `list` | fade that list out over its release time |
| `stop` | `list` | stop that list at once |
| `master` | `list`, `level` | set that list's level (0 to 1) |
| `blackout` | `on` | blackout on or off |
| `goto` | `list`, `cue`, `fade`, `fadeBeats` | play that cue (by id) of that list, whatever it was on (house lights up at the interval); `fade` (optional, seconds) fades it in that fast instead of the cue's own; `fadeBeats` (optional, 1.8.0) in beats instead, at the tempo then (on a song: the song's tempo where it's placed) |
| `song` | `song`, `part` | play a song of the set with its timeline: `song` (optional) is its place in the set counted from 0 (`songsOf`: `setlist.before`, `timeline`, `setlist.after`; unset: the song that's up; moving, adding or removing songs in the app keeps it on its song, and a removed song takes the action with it), `part` (optional) the name of one of its `sections` to start at (unset or not found: its start). Only when the cue is played (GO, a follow-on), never from a jump by hand or from the song's own moments. A reader that doesn't know it ignores it |

How a cue plays depends on the list. In a play (`play: true`; a file without `play` is a play
when any cue has a `note` or a `follow` advance, decided once when it's opened) and in a list
that steps by itself (any `wait` or `beats` advance: a chase, a sequence) it fades to the look it
has when the list is played from the top (every cue up to it, each over what came before:
tracking). So GO, Back and a jump to any cue all land on the
same look, a light only a later cue set goes out when the list jumps back before it, and a GO
during a fade lets the lights the new cue doesn't mention finish where they were going. In a list
of looks (everything else: every cue advanced by hand) a cue sets the lights it names and leaves
the others as they are, whatever order the looks are played in. In both, `fog` and `haze` (and
the effect machines: `confetti`, `bubbles`, `flame`, `sparks`, `co2`) belong to the cue that sets
them: the next cue that doesn't set them takes them to 0.

`{ "do": "off" }` is a cue action too: every list fades out and effects stop (not a blackout,
the next look comes up).

## Marks and moving heads

`settings.marks` (optional): marks on the real stage (bits of tape) that moving heads are steered
onto to work out where they really hang (Set up lights):
`[{ "id": "fl", "name": "Front left", "p": { "x": -3.6, "y": 1.2, "z": 2.5 } }]`, in metres in the 3D
stage's frame (x to the audience's right, y up from the floor, z towards the audience). Without it
the app suggests a rectangle on the deck and its middle. A mark that can't be read is left out with
a note.

`settings.stageMoves` (optional, default `false`): `true` makes pan and tilt effects go by the stage. An
effect's pan is then that part of 540° (its tilt of 270°) for every head whatever its own range, pan
turns them all the same way round seen from above, and tilt plus goes up (towards the audience for a
beam straight down or up). `invertPan` / `invertTilt` still mirror a head. Without it an effect moves
each head by a part of its own range, whichever way that goes. Cues and presets are the same either way.

## The timetable

`settings.schedule` (optional) runs actions by the clock while the app is open:

```json
"schedule": [ { "id": "s1", "at": "17:00", "do": { "do": "goto", "list": "l1", "cue": "c1" } },
              { "id": "s2", "at": "22:00", "days": [5, 6], "do": { "do": "goto", "list": "l1", "cue": "c4" } } ]
```

- `at`: local time `HH:MM`; `days` (optional): 0 = Sunday to 6 = Saturday, none = every day; `do`:
  a cue action (see above).
- `night` (optional, `true`, 1.18.0): `days` are the nights the entry ends, not the calendar
  days it falls on: `{ "at": "04:00", "days": [5, 6], "night": true }` comes on Saturday and Sunday
  at 04:00, the ends of Friday's and Saturday's nights. The timetable sets it on a row with days
  whose time is before 06:00. An older app reads the days as calendar days (Friday and Saturday
  at 04:00).
- `sun` (optional): `"set"` or `"rise"`: the entry comes at that day's sunset or sunrise instead,
  plus `offset` minutes (optional, -720 to 720; negative is before). It moves with the seasons and
  doesn't come on a day the sun doesn't set or rise there. `at` then holds the time it had on the
  day it was set, which is what an app that doesn't know `sun` plays.
- `sec` (optional, 0 to 59, 1.25.0): the second in the minute the row comes at (`{ "at": "23:59",
  "sec": 50 }` is 23:59:50); none is on the minute. Not with `sun`. An older app plays the row on
  its minute.
- `count` (optional, `true`, 1.25.0): a moment counted down to (midnight): the app shows the last
  minute counting down and fires the row on its second; a first start doesn't play it as "what
  should be on now", and a device that slept over it by more than 10 s skips it. An older app plays
  it as a plain row.
- `settings.scheduleOff` (optional): `true` switches the timetable off. `settings.schedulePause`
  (optional): ms since 1970; until then nothing plays by the clock (entries that come meanwhile are
  skipped, not played later). Gone once it's over.
- `settings.place` (optional): `{ "lat": 52.52, "lon": 13.4, "name"?: "..." }`, where the show is
  (degrees, north and east positive), for the sun. Without it the app guesses from the device's
  time zone (its city). Sunrise and sunset are worked out in the app, no internet needed.
- Every few seconds the app plays the latest entry whose time came since it last looked (when it
  last looked is kept per show in the browser, so an app switched on again plays what came while
  it was off, even across midnight). Catching up puts the look on at once, without its fade or
  actions. An app that never looked before, with nothing playing, plays the latest entry that
  came at all (what should be on now). Entries that aren't well-formed are dropped on load.

## The 3D stage's venue

`settings.stage3d` (optional): `hideVenue: true` leaves out the built-in stage (band, truss, PA,
crowd); `model`: `{ "name", "store", "scale", "x", "y", "z", "yaw" }`, your own venue as a glTF
model kept in the browser that loaded it (`store` is its key there), placed in metres and turned
in degrees about up. Another browser asks for the file again. `act`: `"none"` puts nobody on the
hall's or the pub's stage (a play, a service, a premiere): no band, drum kit or backline, an
audience standing calmly (no flags, no phones in the air), the banners and screens with the show's
name (or `bandName`); `"dj"`: a DJ at a booth in the middle of the deck instead of the band (a
lively crowd, the booth with the show's name); `"band"` or left out, the band plays. `room`: the built-in room, `"hall"`
(the big stage, also when it's left out) or `"pub"` (a small club or pub: a smaller deck under a
low ceiling with two little trusses), or one of the demos' rooms: `"club"` (a DJ on a 12 m stage
with truss on four towers and one over the dance floor), `"party"` (no stage: a 12 x 12 m square
of truss over the crowd on four legs, the DJ's table on the floor) or `"truss"` (an empty room with
one straight truss on two towers), the templates' rooms `"cinema"` (a big cinema: the screen, a
stage in front of it, raked rows with an audience), `"bar"` (a long counter with a back bar,
stools, tables, a little dance floor), `"theatre"` (a proscenium stage with a cyclorama, stalls and
a balcony), `"church"` (the chancel with the altar, pews down the nave, stained glass) and
`"ballroom"` (a wedding: draped walls, round tables, a dance floor, the head table), or `"custom"`: your own stage at the size in `size`, `{ w, d,
riser?, trussY?, trusses? }` in metres: the deck `w` wide and `d` deep, on a 1.2 m riser
(`riser: true`, the default) or on the floor, `trusses` spans across it (0 to 4, default 2) on
towers at its sides, their underside `trussY` above the floor (default 5). Out of range numbers are
brought into range on load (width 2-40, depth 1.5-25, truss 2.5-15 m); without `size` it's 8 x 5 m.
The plan is that stage: a quarter across the plan is a quarter across its width. Lights without a `p3` of their own go where their plan
position puts them in that room; a `p3` stays where it is in metres in either. Any other value is
dropped on load (the big stage).

`settings.stage3d.rig` (optional): your own truss and towers, put up on the 3D stage on top of the
room's (in any room). A list of pieces, each with an `id` unique in the list:
`{ "id", "kind": "truss", "a": { x, y, z }, "b": { x, y, z } }` is a straight 0.3 m box truss from
`a` to `b` along its bottom chord (metres; lights hang 0.35 m under that line, as on the room's
trusses), `{ "id", "kind": "tower", "at": { x, z }, "h" }` a ground support tower standing on the
floor at `at`, `h` metres high to its top (0.5 to 50), with a base plate, and
`{ "id", "kind": "deck", "at": { x, z }, "w", "d", "h" }` a stage deck standing on the floor on its
legs: its middle at `at`, `w` metres across (along x), `d` deep (along z), its top `h` metres over the
floor (0 to 5; the app offers 2 x 1, 1 x 1 and 2 x 0.5 m plates on 0.2, 0.4, 0.6, 0.8 or 1 m legs).
A deck has no turn of its own: turned a quarter, its `w` and `d` swap. A deck's top is ground like
the room's deck: a light let go on it stands on it, a beam that comes down over it lands on it.
A truss shorter than 0.2 m, a tower lower than 0.5 m, a deck smaller than 0.2 m either way, a piece
with a missing number or an id already used is left out on load (with a note); at most 200 pieces.
Lights don't name the piece they hang or stand on: what hangs on a truss is worked out from where
the lights are (within 0.5 m of its bottom chord, between its ends), what stands on a deck likewise.

`settings.stage3d.rigSeq` (optional): `{ "truss"?, "tower"?, "deck"? }`, the highest number each
kind of piece has had in this show (`truss3` is 3). A new piece gets one past that, or past the
highest id in `rig` if that's higher, so the id of a piece you deleted is never handed out again
(the MVR export's uuids are made from the ids: a new truss must not turn into the old one in a CAD
program). Whole numbers 1 to 100000; anything else is dropped on load.

Corner blocks aren't stored. Wherever two (or more) of your trusses' ends are within 5 cm of each
other they're joined, and a 0.3 m box corner is drawn round that point, counted in the costs and
exported (MVR, DXF). Pull the trusses apart or delete one and the corner goes with it. Lengths are
measured end to end through the joint's middle (a 4 m square frame is four 4 m pieces here); the
costs take the real piece between the corners, 0.15 m shorter at each joined end (Rig costs).

`settings.bandName` (optional): the band's name, 1 to 60 characters, painted on the 3D stage's
banners, screens and kick drum. Left out, the banners show the band's own picture. Longer names
are cut to 60 on load, an empty one is dropped.

## Rig costs

`settings.bomPrices` (optional): your own prices, quantities and what you own on the rig's parts
list (Rig costs and parts list), by the row's id, each `{ "rent"?, "buy"?, "own"?, "qty"? }`:
`rent` a day and `buy` once in EUR (net), 0 to 1,000,000; `own`: `true` when you have it (listed,
costs nothing); `qty`: a quantity of its own instead of the worked-out one, 0 to 100,000 (one
decimal). A light type's row is `"type:<fixture type id>"` (`"type:gen-drgbw"`): its price is that
type's alone. The crew's rows `crew.rig`, `crew.truss`, `crew.focus`, `crew.out` take only `qty`
(hours; their price is `bom.rate`, nobody owns the crew, the operator's 10 hours a show day stay).
Older shows priced the lights by class; those keys still count, for every type of the class that
has no price of its own. The other keys are the price classes of the lights (`light.spot`, `light.wash`, `light.beam`,
`light.head`, `light.movebar`, `light.par`, `light.white`, `light.blinder`, `light.conventional`,
`light.strobe`, `light.bar`, `light.matrix`, `light.fog`, `light.haze`, `light.winch`,
`light.machinery`, `light.mirrorball`, `light.other`, `sfx.confetti`, `sfx.flame`, `sfx.sparks`,
`sfx.co2`, `sfx.bubbles`), truss and rigging (`truss.0.5`, `truss.1`, `truss.1.5`, `truss.2`, `truss.2.5`, `truss.3` for the F34 pieces,
`truss.coupler`, `truss.base`, `truss.top`, `truss.hoist`, `truss.hoistctl`, `rig.clamp`,
`rig.safety`), cables by stock length (`dmx.<1|3|5|10|15|20|30|50>`, `power.<1|3|5|10|15|20|25|30|50>`,
`net.<20|30|50|75|100>`), `dmx.term`, `node` and `power.distro`. Left out: the app's estimate
(`src/model/bom.ts`, `BOM_PRICES`). A key it doesn't know, or a price that isn't a number in range,
is left out on load (with a note); so is an `own` that isn't `true` or a `qty` out of range.
How the truss is counted (`src/model/bom.ts`): each span cut into 3 m pieces and one of 0.5 to
2.5 m for the rest, rounded up to the next half metre (up to 5 cm over takes the shorter piece);
your own truss's span between corners is its length less 0.15 m per joined end; a corner on a tower
replaces the tower's top block and shortens its mast by 0.3 m; your trusses with no tower under them
or under the frame they're joined into get a chain hoist at each end or joint (`truss.hoist`, one
controller `truss.hoistctl` per four), one for a single end on nothing. Power feeds run along one
chain through all the lights by universe, then address.
`settings.bom` (optional): how the list was last looked at: `days` to rent for (1 to 365, default
1), `rate` the crew's price an hour in EUR (0 to 1000, default 45), `buy: true` when it shows the
prices to buy (left out: to rent). Out of range numbers are brought into range on load.

## The timeline

`timeline` (optional) is a song with things placed on it (seconds from its start):

```json
"timeline": { "duration": 594.3, "bpm": 126, "demo": true, "items": [
  { "id": "t1", "at": 0, "lane": "list:l1", "do": { "do": "goto", "list": "l1", "cue": "c1" } },
  { "id": "t2", "at": 30.5, "lane": "fx", "do": { "do": "effect", "effect": "e1", "on": true }, "len": 15.2 },
  { "id": "t3", "at": 91.4, "lane": "special", "do": { "do": "burst", "attr": "confetti", "seconds": 1 } } ] }
```

- `audio` (optional): `{ "name", "duration", "store" }`, a song kept in the browser that made the
  show (`store` is its key there); another browser asks for the file, unless the show came in a
  `.luxdmx.zip` with its songs (below). Since round 33 the key is a fingerprint of the file's
  bytes (`sha256-<32 hex>`, or `h53-<…>` on a page without Web Crypto), so two files of the same
  name are two keys and the same recording is one; older shows have `<show id>:<file name>`, still
  read (and moved to the new key the first time the song is played). `store` missing while `name`
  is set: the song's file was kept under a key another song of the set kept (it has to be loaded
  again). `duration` is the length the song was made on: a kept file more than a second off isn't
  played under it. `demo: true`: the app's own
  demo beat instead. Neither: silent, its own clock.
- A song picked from the app's demo songs also has `audio.catalog` (its id in the app's list, so
  another browser can download it again) and `audio.credit` (`"Title" by Artist, CC BY`: the
  credit its licence asks for, kept with the show). Both are text; anything else is dropped.
- `sections` (optional): the song's parts, `[{ "name": "Chorus", "at": 52.3, "energy": 0.9 }, ...]`:
  a name (1 to 40 characters), where it starts (seconds) and, if known, how hard it hits (0..1).
  Drawn on the ruler; things snap to them. A reader keeps the ones that make sense, in time order,
  one per moment. The demo beat has its own and needs none here. A part's `bpm` (optional, 20 to
  300, 1.8.0) is a tempo change: the song goes at that tempo from the part's start on (a part at
  or before the first beat has the song's own `bpm`, its own is ignored). Not there: the tempo
  before it goes on. A `bpm` that isn't a tempo is left out, the part stays.
- `bpm` and `offset` (seconds before the first beat) draw the grid things snap to, and the beat
  clock effects and fades in beats go by while the song plays. With tempo changes the beats are
  counted on from part to part: a part with a tempo starts on the nearest whole beat of the tempo
  before it, and from there each beat is its own tempo's length (`src/model/tempomap.ts`). So the
  same song time is always the same beat. A song without `bpm` (no steady beat was found in its
  file) has no beat grid: things snap by time.
- A `goto` item's `fadeBeats` (optional, 0 to 256, 1.8.0): the cue fades in over that many beats
  ("over 8 counts") at the song's tempo where the item is placed, instead of `fade`; `fade` holds
  the same in seconds at that tempo, for a reader that knows only seconds. The same cue placed in
  a slower part fades for longer.
- An item's `do` is a cue action (see above), `{ "do": "effect", "effect", "on" }` (with `len`: it
  runs that long; with `curves`, `[{ "knob": "speed", "pts": [[0, 4], [0.5, 16], [1, 4]] }]`, its
  knobs change along the bar: each point is where along the bar (0 its start,
  1 its end) and the knob's value there, straight lines between them, the first and last values
  before and after; knobs `speed`, `size`, `spread`, `width`, `low`, `high`, `contrast`; a curve
  with fewer than two good points is left out), or `{ "do": "burst", "attr", "seconds" }`: the effect machines with that channel
  (`confetti`, `flame`, `sparks`, `co2`, `bubbles`), the fog machines (`fog`), or every light
  (`strobe`, `blinder`) for that long (30 s at most), or `{ "do": "pyro", "shots": [{ "fixture", "jack" }] }`
  (1.17.0): those jacks fire when the song plays through that moment, never on a seek or a resume
  past it (see Pyro below). `lane` says which track it's drawn on
  (`list:<id>`, `fx`, `special`, `faders`, `tempo`).
- What a take of Rec presses recorded of the hands (1.23.0), placed like any other item:
  - `{ "do": "fader", "fader", "v", "fade" }`: a fader goes to `v` there. `fader` is `grand` (the
    grand master, 0..1; with `fade`, 0 to 60 s, it gets there over that long, the Fade out),
    `fxSpeed` (0.25..4) or `fxSize` (0..2), `haze` (the haze level, 0..1) or `group:<group id>` (a
    group's master, 0..1). Played from a point, each fader the timeline moves is where its latest
    moment before that point left it (none before it: at full, the FX ones at x1). A list's master
    is the cue action `{ "do": "master", "list", "level" }` on that list's track.
  - `{ "do": "flash", "seconds", "group", "level", "strobe", "white", "list", "lit" }`: a flash held
    for `seconds` (30 at most): a group's (`group`, at `level`, 0..1, with `strobe` and `white` as
    the group's flash button has them), a list's flash (`list`), or Strobe on every light that's on
    (`lit: true`, `strobe` its speed). Left out when its group or list isn't in the show.
  - `{ "do": "tempo", "bpm", "beat", "one" }`: the show's tempo there (20 to 300) and where the beat
    is (`beat`, counted on the show's beat clock; `one`, the beat The 1 was set on). Only played while
    the show's own tempo is the one that counts: a song with a `bpm`, the music listened to or a
    clock followed keep theirs. A song without `bpm` played from a point takes the latest one before it.
  - An `effect` item's `hand: true`: switched as by its key on Live, so an effect a look runs is
    stopped and started again over the look (without it, `on: false` only stops an effect the
    timeline started).
  A reader that doesn't know them leaves them on the timeline untouched and plays nothing for them.
- A song-less timeline (no `audio`, no `demo`) runs on the app's own clock, the one the cues and
  effects go by. A set recorded on it with no song of the show's own (Live's Record) is that: its
  `duration` is as long as the take ran. A song put under it later starts at 0, and whatever was
  recorded past the song's end goes into its `tail`.
- `levels` (optional): a list's level over the song, `{ "<list id>": [[12, 1], [40, 0.3]] }`: each
  point is a time on the song's clock (seconds) and a level (0..1), straight lines between them, the
  first and last levels before and after (one point: that level all song long). It scales
  the list's master. A reader keeps the points that are
  two numbers, the level brought inside 0..1, in time order, one per time, and only for lists the
  show has.
- A reader that plays the show from a point puts the stage where it would be had it been played to
  there: each list on the latest cue placed before it and as far into its fade, the effects whose bars
  cover it at their step, the blackout as the items before it left it, a strobe or a blinder that's
  still going on. It never fires a machine from it.
- `name` (optional, up to 80 characters): what the song is called in the set list. Without one
  the app shows its file's name (or "Demo beat", or "Song 2").
- `lead` and `tail` (optional, seconds, 0 to 600 each; none when left out): time for the show
  before the song starts (an intro, the walk-on) and after it ends (the cheer, the house lights).
  The song keeps its own clock: it starts at 0 and ends at `duration`, so things before it have
  times below 0 (down to `-lead`) and things after it times past `duration` (up to
  `duration + tail`). Played from the start, the show begins at `-lead`; it's over at
  `duration + tail`. A reader leaves out items before `-lead` (a file without `lead`: anything
  below 0, as before). `sections`, `offset` and the beat grid are the song's: they stay at 0 or later.
- `crowd` (optional): the crowd's sound, in time order, on a track of its own:

  ```json
  "crowd": [
    { "id": "k1", "at": -32, "do": { "do": "crowd", "mood": "chatter", "level": 0.55 } },
    { "id": "k2", "at": -18, "do": { "do": "crowd", "mood": "cheer", "level": 0.6 }, "len": 4 },
    { "id": "k3", "at": 0, "do": { "do": "cheer", "level": 1 }, "len": 4 } ]
  ```

  `{ "do": "crowd", "mood", "level" }`: from `at` on the crowd chats while it waits (`chatter`)
  or cheers (`cheer`), this loud (0..1; a `cheer` at 0 is a quiet crowd), getting there over `len`
  seconds (0 to 60; left out: at once) from wherever it was. An older file's `clap` (clapping along
  on the beat, gone since it sounded ugly) is read as `cheer` at a third of its level. `{ "do": "cheer", "level" }`: a cheer that swells up and dies away over its `len` (at most
  30 s; 4 when it can't be read). A reader drops moments it can't read (an unknown mood, a level
  that isn't a number, an id used twice, before `-lead`) and brings a level outside 0..1 inside.
  It's sound only: nothing goes out to the lights.

## The set list

A show can hold the songs of a whole gig, in the order they're played. `timeline` is always the
song that's up (the one the Timeline screen shows and Play plays); `setlist` (optional) holds the
others around it. The set in order is `before`, then `timeline`, then `after`:

```json
"timeline": { "name": "Whiskey", "duration": 200.1, "bpm": 126, "offset": 0.98, "items": [ ... ] },
"setlist": {
  "before": [ { "name": "Ragazzi", "duration": 190.5, "bpm": 155.8, "items": [ ... ] } ],
  "after": [ { "name": "Going To Hell", "duration": 211.5, "bpm": 180, "items": [ ... ] } ],
  "between": { "list": "l1", "cue": "l1c1" },
  "countIn": 1
}
```

- Every song in `before` and `after` is a timeline like the one above (its own song, tempo,
  parts and items). The patch, cue lists, effects and pages are the whole set's.
- `between` (optional): the cue a song that plays to its end goes to (a look for talking between
  songs). Without it the last look of the song stays.
- `countIn` (optional): bars of clicks (0 to 2) before a song played from its start. Without it,
  Play from the start begins a beat before the song's first downbeat (`offset`).
- A file without `setlist` is a set of one. A reader that doesn't know `setlist` keeps it and plays
  the song that's up. Songs that can't be read are left out; a file with songs in `setlist` but no
  `timeline` gets the first of `after` (or the last of `before`) as the song that's up.
- Going to another song is not another show: a reader keeps what's playing, and puts each list
  the new song plays on the first cue placed for it, as a jump (its machines stay quiet).
- `skip` (optional, on any song, 1.4.0): `true` when the song isn't played tonight. It keeps its
  place and everything on it; Next song (and a reader's "the song after") passes over it, picking it
  by hand still works.
- `id` (optional, on any song, 1.4.0): the song's own id, any non-empty string, unique in the set.
  The app gives every song one when a set order is saved.
- `orders` (optional, 1.4.0): set orders saved by name,
  `[{ "name": "Tuesday set", "songs": ["song1", "song3", "song2"] }]`, the ids of the songs played
  with that order, in order. Picking one puts its songs first in that order (an id no song has is
  passed over) and makes every other song `skip`. The song that's up stays up.
- `tc` (optional, 1.17.0): MIDI timecode, `"HH:MM:SS:FF"` (`;` or `.` before the frames are read
  too; frames at the timecode's own rate). On `setlist`: where the set starts (unset: 00:00:00:00):
  the first song there, each next one right after the one before, its whole `duration` from its 0.
  On a song: where that song starts instead, the songs after it following on from it. A `skip` song
  takes no room unless it has its own `tc`. A timecode that falls before the set, between two songs
  or after the last one is outside it. A reader that doesn't follow timecode keeps both untouched;
  one that can't read the text treats it as unset.

## Locking for the service

`settings.lockPin` (optional): what unlocks a show locked for the service, kept as a hash of the
PIN, `"h1:"` and 14 hex digits (src/model/pin.ts: cyrb53 of `"luxdmx-pin:"` and the digits), so the
file doesn't say the PIN in plain text. Staff-proofing, not security: three to eight digits are
found by trying them all. A file with the digits themselves (as before) still unlocks with them and
gets the hash when it's opened. `settings.lockPage`: the live page it was locked
on, the only one shown while locked. `settings.phones` (optional, 1.18.0): what the phone remote
gives, without locking the show: `page` (a live page's id: only that one; none or gone: all of
them; a locked show still gives only `lockPage`), `guest` (`true`: a guest phone, the DJ's: no
machines and no pyro, whatever else is set, and GO doesn't step onto a cue that fires one) and, on
a guest phone only, `gm`, `blackout`, `fadeOut` (`true`: the Grand master, Blackout, Fade out with
Release all are on it; none: they aren't) and `feel` (1.25.0, `true`: Tempo and Tap, FX speed and
size, Haze and its level, the Autopilot's energy are on it; none: they aren't. An older app gives
them to a guest phone as before). Anything else is dropped. `settings.lockTouch` (optional, `true`): while locked the
keyboard's button keys do nothing, only taps (Space for GO and a held Blackout still work). A page's `locked` is the lock itself; a reader that imports a
file should open it unlocked. A page with `"go": false` (a staff page of looks) shows no GO or Back:
its looks are tapped, not stepped through.

## Designer's notes

`notes` (optional, 1.7.0) is the designer's list of notes from the runs ("14 warmer, 3 s slower,
add SL side"). It's the designer's own: the app never shows it to the operator on Live or on the
phone, unlike a cue's `note`, which is the operator's standby text. Each note:

```json
{ "id": "n1", "at": "2026-12-24T19:42:10.000Z", "text": "warmer, 3 s slower", "list": "PL", "cue": "k14", "label": "14 Sunrise", "run": "Dress 2", "done": true }
```

- `id` (a string of its own), `at` (an ISO 8601 time) and `text` (up to 2000 characters) are
  required; a note without them is left out when the file opens, and that's said.
- `list` and `cue`: the cue that was on stage when it was taken (ids); `label` its number and name
  then, for when the cue is gone or renumbered. All optional (a note taken with nothing playing).
- `run` (up to 60 characters): the run it was taken in, as `settings.notesRun` was then.
- `done` (optional, `true`): ticked off.

`settings.notesRun` (optional, up to 60 characters) is the run new notes are taken in. A show
without notes has no `notes` field at all, so a file from before 1.7.0 opens and saves as it was.
Nothing in a show plays differently because of notes.

## Recording

`settings.recordChanges` (optional, `true`): Record and Update keep only what the programmer
holds (a play tracks through); without it each touched fixture goes into the cue with its whole
look. A list's own `record` comes first; this is what a list without one does.

## The console's MIDI controls

`settings.consoleMidi` (optional): the console's faders on a MIDI controller, a list of
`{ "to": "list:l1", "midi": { "kind": "cc", "ch": 1, "num": 7 } }`. `to` is `grand` (the grand
master), `list:<id>` (a cue list's fader), `group:<id>` (a group's master) or `light:<id>` (a
light's level); `kind` is `cc`, `note` or `pc` (a program change), `ch` 1 to 16, `num` 0 to 127. One control moves one
fader. They work in every view, not just on the console.

## Pyro

1.17.0. A cue's `pyro`, a timeline `{ "do": "pyro" }` moment and a mode's `pyro` say which jacks of
which OpenFireworks node fire where. Since 1.19.0 a show with any says `pyro` in `requiredFeatures`:
a reader from before 1.17.0 fires no jack itself, but it plays the node as a plain light, and a
cue's level or a fader on its channels is DMX on its safety and fire channels without the protocol
(see `requiredFeatures` above). A reader that plays them must keep the node's safety
protocol (the node's interface doc, draft v0.2a; the app's numbers are in `src/model/pyro.ts`):
safety 178 and key 90 from at least 1.5 s before the first fire, a fire 0 to 255 for at least
100 ms then 0, both 0 at once on stop, pause, blind, blackout and losing the output, frames to the
node unicast at 20 a second or more, and fire only from a GO or the timeline playing through.

`pyroRuns` (optional) keeps the last 20 runs, oldest first:

```json
"pyroRuns": [ { "id": "r1", "kind": "list", "source": "l1", "name": "Show",
  "started": "2026-12-26T20:14:03.120Z", "ended": "2026-12-26T20:31:40.002Z", "checked": true,
  "warnings": ["Front node isn't ARMED"],
  "anomalies": { "n1": { "from": 2, "to": 3 } },
  "shots": [ { "key": "cue:l1:c4", "fixture": "n1", "jack": 3, "label": "Cue 4 Finale", "state": "fired",
               "firedAt": "2026-12-26T20:29:11.500Z", "went": "yes", "after": "fired" },
             { "key": "cue:l1:c2", "fixture": "n1", "jack": 1, "label": "Cue 2 Bang", "state": "skipped", "why": "early" } ] } ]
```

- `kind`: `list` or `song`; `source`: the list's id or the song's; `name`; `started`, `ended`: ISO times.
- `shots[]`: `state` `due`, `fired` (a frame with it went to Link) or `skipped` with `why` (`early`,
  `blind`, `disarmed`, `blackout`, `link`, `page`, `nonode`, `jumped`, `notplayed`, `stopped`, `late`
  (it would have gone out more than 50 ms after its moment), `stalled` (the page stalled over it),
  `again` (its jack fired already in the run), `other` (another window had the pyro nodes), `oldlink`
  (a Link older than 1.6.0), `gap` (a gap in the stream just before it), `clock` (the followed clock
  or timecode had gone quiet), `held` (its part was held or looped: it fires the first time through
  only), `slept` (the computer slept over it, R40-10); a reader that doesn't know a reason drops it and keeps the shot); `at`: the song's seconds for a song's shot; after the run
  `went` (`yes`, `no`, `unknown`) and `after` (what the jack said: `none`, `ok`, `open`, `short`,
  `fired`, `unknown`); `before`: `fired` when the jack already said fired before the run (the node
  refuses a fired jack until it's unplugged or restarted, so such a shot has `went` `no`); `cause`
  (optional, 1.22.0): what kept it from going off, as the app knew it during the run, for the report's
  reason: `notarmed` (its node wasn't ARMED when the run started), `unseen` (the node didn't see the
  safety 1.5 s after it went up: DMX off on the node, a wrong universe or address), `noanswer` (the
  node wasn't found over RDM, so it couldn't be asked; `went` is then `unknown`).
- `checked`: the nodes were asked after the run; `warnings`: what the app warned about at its start;
  `anomalies`: per node, its anomaly count (0 to 255) at the start and after.

A reader mends what it can't use: a run missing its id, kind, source, name, start or shots is
dropped, a shot with a bad jack or state is dropped, an unknown `why`, `went`, `after`, `before` or `cause` is left
out, and more than 20 runs keeps the last 20.

## How several cue lists combine (for readers that play shows)

- Intensity: the highest value wins across running lists (HTP), each scaled by its list level.
- Everything else: the list that moved last wins (LTP), lists with a higher `priority` first.
- Releasing a list fades its contribution out over `releaseTime`, back to what's underneath.
- The grand master and blackout apply last.

## Effects

An effect runs one of the built-in shapes over a group (or a list of fixtures), in their order.
Every effect is a function of where it is in its cycle and which element it looks at, so two
readers that follow this section produce the same output.

```json
{ "id": "e1", "name": "Rainbow on the bars", "kind": "rainbow", "group": "g2",
  "params": { "speed": 8, "tempo": true, "spread": 1, "colors": [ { "r": 1, "g": 0, "b": 0 } ] } }
```

- `group` is a group id; without one, `fixtures` (an ordered list of fixture ids) says where it
  runs.
- `cells` (optional, numbers from 0): on lights made of cells, the effect runs on just these, in
  this order (a chase round a ring's rim, `[0, 1, ... 59]`), and the light's other cells keep what
  the cues give them. Without it a pixel effect runs over every cell. Lights without cells aren't
  affected by it.
- `params` holds the knobs. Every knob is optional; a missing one takes the effect's default
  (below), and an unknown one is kept.

| knob | type | default | meaning |
|---|---|---|---|
| `speed` | 0.05..3600 | per effect | beats per cycle when `tempo` is on, seconds per cycle when off |
| `tempo` | bool | `true` | follow `settings.bpm` |
| `size` | 0..1 | per effect | how deep / how far (moves: fraction of the full pan/tilt range) |
| `spread` | 0..1 | per effect | 0 = every element together, 1 = spread evenly over one cycle |
| `direction` | string | `forward` | `forward`, `backward`, `bounce`, `in` (outside to centre), `out`, `random` |
| `blocks` | int 1..512 | 1 | neighbours that move together |
| `width` | 0..1 | 0 | how much of a cycle a step is on; 0 = one element's share |
| `colors` | Colour[] | per effect | the palette colour effects use |
| `low`, `high` | 0..1 | 0, 1 | the intensity range |
| `lightUp` | bool | `true` | colour and move effects also switch their lights on at `level`; a light a cue or the programmer sets keeps that level, and as its cue list fades out the effect takes over |
| `level` | 0..1 | 1 | the effect's own fader |
| `contrast` | number | `0` | -1 to 1: an S-curve on the element's level between `low` and `high`. Up: dim gets dimmer, bright gets brighter. Down: softer. Dark and full stay where they are. Pixel and intensity effects |
| `pixels` | bool | `true` | a multi-cell fixture (pixel bar) runs as one element per cell |
| `order` | string | `list` | which light comes first: `list` (the group's order), `x` (left to right on the stage), `y` (back to front), `centre` (nearest the middle of the lights first) |
| `formula` | string | `hsv(x - c, 1, 1)` | the `formula` effect's expression (see "Your own effects" below), at most 500 characters |
| `picture` | string | `""` | the `picture` effect's picture or animation, packed (below); empty: the built-in sample |
| `mapping` | string | `auto` | how a picture lies on the lights: `line`, `wall` or `auto` (below) |
| `text` | string | `LUXDMX` | the `scrollText` effect's words, at most 200 characters: capitals, numbers and the usual signs |
| `script` | string | `""` | the `script` effect (an add-on): its program and knobs as JSON, `{ "id", "name", "frame", "pixel", "params", "uses", "speed", "defaults" }` (ADDONS.md; `speed`: the Speed its `t` runs at 1:1; `defaults`: its own starting knobs). Knob ids are names like `glow` (a letter, then letters and digits, never one every object has such as `toString`); a script with any other is left dark |
| `vals` | object | `{}` | the `script` effect's own knobs by id: numbers, a choice's value, true / false, colours as `#rrggbb` |

**Elements and phase.** The elements are the target fixtures in order, without the ones that are
`absent` (not here tonight: they get no step of their own, so there's no dark gap); with `pixels`, a fixture
with cells becomes one element per cell. Moves only use fixtures with pan/tilt, colour effects only
fixtures that do colour. For element `i` of `n`:

1. `direction` reorders: `random` shuffles once (stable per effect), `in` folds the list so both
   ends come first (`k = min(i, n-1-i)`, `m = ceil(n/2)`), `out` is `in` reversed, `backward`
   reverses. `blocks` then divides: `k = floor(k / blocks)`, `m = ceil(m / blocks)`.
2. The effect's cycle position `c` is the fractional part of `t / speed` (`t` in beats or seconds
   since the effect started). With `bounce`, `c` runs there and back: `tri(c) * (m-1)/m`.
3. The element's phase is `frac(c - spread * k / m)`.

**The built-in effects** (`kind`), what they compute from the phase:

| kind | category | default speed / spread | output |
|---|---|---|---|
| `circle` | move | 4 / 0 | pan `0.5·size·sin(2πφ)`, tilt `0.5·size·cos(2πφ)` |
| `figure8` | move | 8 / 0 | pan `0.5·size·sin(2πφ)`, tilt `0.25·size·sin(4πφ)` |
| `pan` | move | 4 / 0 | pan `0.5·size·sin(2πφ)` |
| `tilt` | move | 2 / 0.5 | tilt `0.5·size·sin(2πφ)` |
| `fan` | move | 8 / 0 | pan `(k/(m-1) - 0.5)·size·sine(c)` |
| `cross` | move | 4 / 0 | pan `±0.5·size·sin(2πc)`, left half against right half |
| `swing` | move | 4 / 0.25 | pan as `pan`, tilt dips `-0.2·size·|cos(2πφ)|` |
| `ballyhoo` | move | 8 / 1, random | two sines per axis with a random offset per element |
| `rainbow` | colour | 8 / 1 | hue = φ, saturation = size |
| `colorChase` | colour | 4 / 1 | `colors[floor(φ·len)]` |
| `colorFade`, `gradient` | colour | 16 / 0, 16 / 0.5 | smooth along `colors` at φ |
| `random` | colour | 1 / 0 | a random palette colour per element per cycle |
| `police` | colour | 1 / 0 | first half `colors[0]`, second half `colors[1]`, double flashes |
| `fire` | colour | 2 s / 1 | palette and intensity follow smooth noise |
| `ocean` | colour | 6 s / 0.7 | palette with noise, intensity `sine(φ)` |
| `chase`, `pingpong` | intensity | 2 / 1 | `high` while φ < width (default `1/m`), else `low`; `pingpong` bounces |
| `pulse`, `wave` | intensity | 2 / 0, 4 / 1 | `low + (high-low)·sine(φ)` |
| `alternate` | intensity | 1 / 0 | odd and even elements take turns |
| `fill` | intensity | 4 | elements light up in order, then go dark in order |
| `meteor` | intensity | 2 | a head with a tail of length `width` (default 0.35) |
| `sparkle` | intensity | 0.5 / 0 | random elements flash; `size` is the share that does |
| `strobe` | intensity | 0.25 / 0 | `high` while φ < width (default 0.2) |
| `lightning` | intensity | 3 s / 0 | random white double flashes over the look (it stays as it is between them), `size` is how likely, `high` how bright |
| `candle` | intensity | 1 s / 0 | gentle noise between `low` (0.55) and `high` |
| `sound` | intensity | `low` 0.1 | `low + (high-low)·loudness·size`: pulses with the music (with the microphone; without it loudness counts as full, a plain look) |
| `vu` | intensity | default direction `out` | a level meter: element k of m is at `high` while `(k+0.5)/m ≤ loudness·(0.4+size)`, else at `low` |

`sine(x) = 0.5 - 0.5·cos(2πx)`, `tri(x)` goes 0 → 1 → 0 over a cycle. The exact noise and random
functions are in `src/engine/effects.ts`; a reader may use its own, those effects are random
by nature.

**The pixel shows** (category pixel, after WLED's and FastLED's classics) colour and light their
elements together, like `formula` below: the colour at full goes to `color`, the brightness to
intensity (scaled into `low`..`high`). An unlit element keeps a colour of the palette, so a raised
`low` shows it dimly. Pixel 0 of a light is its bottom: shows that rise or fall (`fire2012`,
`bouncing`, `ripple`, `fireworks`, `matrix`, `rain`, `popcorn`, `meteorRain`) run up each light of
a group on its own when the lights have several cells (`backward` turns them round, `in` and `out`
mirror them), and along the group when every light is a single cell. Their "speed" scales time
(at the default it moves like the original); `size` is the one extra knob each has:

| kind | name | default speed | `size` sets | default `colors` |
|---|---|---|---|---|
| `theater` | Theater chase | 1/4 beat a step | the gap (2 to 6) | Rainbow |
| `fire2012` | Flames | 1 s | how high | Heat |
| `twinkle` | Twinkles | 4 s | the share twinkling | Party |
| `juggle` | Juggle | 8 s | the trails | Rainbow |
| `sinelon` | Sinelon | 4 s a swing | the trail | Rainbow |
| `pride` | Colour waves | 10 s | | Rainbow |
| `bouncing` | Bouncing balls | 1 s | how many balls (1 to 8) | Candy |
| `ripple` | Ripples | 1 s | how many drops | Ocean |
| `fireworks` | Fireworks | 1 s | how often | Rainbow |
| `matrix` | Matrix rain | 1 s | how many drops | Matrix |
| `aurora` | Aurora | 1 s | how many curtains | Aurora |
| `plasma` | Plasma | 1 s | 1 closes the dark gaps | Sunset |
| `glitter` | Rainbow with glitter | 5 s | how much glitter | Rainbow |
| `heartbeat` | Heartbeat | 1.1 s a beat | how long it glows | two reds |
| `scanner` | Dual scanner | 4 beats there and back | the trails | red, blue |
| `meteorRain` | Meteor rain | 4 beats a pass | the tail | violet to white |
| `lightning1d` | Lightning along the strip | 1 s | how often | white, pale blue |
| `rain` | Rain drips | 1 s | how many drops | two blues |
| `popcorn` | Popcorn | 1 s | how many kernels | Party |
| `gradientChase` | Gradient chase | 2 beats a band | (`spread` sets the bands, 1 = 3) | Neon |

Like `fire` and `sparkle`, most are random by nature: the code in `src/engine/pixels.ts` is the
reference, and a reader may use its own randomness.

**Rings and matrices** (category pixel): `eye`, `reactor`, `supernova`, `radar`, `blackHole`, `warp`,
`galaxy`, `hypno`, `mandala`, `tunnel`, `plasmaClouds`, `lavaLamp`, `campfire`, `codeRain`, `raindrops`,
`skyRockets`, `kickRings`, `bigHeart`, `equaliser`, `scrollText`, `wiringTest`. They work from each
pixel's place on its light's `layout` (a line through the middle on a light without one); `spread`
shifts one light of the group against the next, in rounds. The code in `src/engine/shapes.ts` is
the reference.

**Your own effects: `formula` and `picture`** (category pixel). Both colour and light their
elements together. Their output is a colour with its brightness: the colour at full goes to
`color`, its brightest channel to intensity (scaled into `low`..`high`), so a light with a dimmer
and one without show the same.

`formula` (default speed 4) evaluates `params.formula` once per element. It is a small expression
language read by the app's own parser, never run as code: a show file can't do anything with it
but light pixels. A reader that can't read a formula leaves those elements dark.

- Numbers (`1`, `0.5`, `.5`, `2e3`), `( )`, the operators `+ - * / % ^` (`%` is the floored
  remainder, `-0.25 % 1` is `0.75`; `^` is a power, right to left, before a leading minus),
  comparisons `< <= > >= == !=` and `&& || !` (they give 1 or 0), and `a ? b : c`.
- Names: `x` (the element's place along the group, 0..1), `u` (along its own light), `i`, `n`
  (`k` and `m` above), `row`, `rows` (which light, how many), `t` (seconds since the effect
  started), `beat` (beats since then), `c` (the cycle position), `phase` (the element's phase),
  `bass` (the loudness, 0..1), `rnd` (a random number per element that stays), `size` (the knob),
  `pi`, `tau`.
- Functions: `sin cos tan` (radians); `wave(v)` = `sine(v)`, `triangle(v)` = `tri(frac(v))`,
  `square(v, on = 0.5)` = 1 while `frac(v) < on` (all in turns: 1.0 is once round); `abs floor ceil
  frac sqrt exp log`, `pow(a, b)`, `min(…)`, `max(…)` (2 to 6 values), `clamp(v, lo = 0, hi = 1)`,
  `mix(a, b, t)`, `step(edge, v)`, `smoothstep(a, b, v)`, `noise(x, y = 0)` (smooth value noise
  0..1), `random(a, b = 0)` (a stable random 0..1 for those numbers); `hsv(h, s, v)`,
  `rgb(r, g, b)` and `pal(p)` (the palette at `p`, as in `along`) make colours.
- A number result is a brightness, in the palette colour at `x`. A colour result sets colour and
  brightness (each channel kept in 0..1, NaN counts as 0). Maths on a colour works channel by
  channel (`hsv(x, 1, 1) * 0.5`); where `? :` mixes a colour and a number, the number is that
  brightness in the palette colour at `x`.
- Every function gives a real number whatever it gets (`log(0)`, `sqrt(-1)`, `pow(10, 400)`): NaN
  counts as 0, endless as ±1e9 (`pal(1 / x)` at `x = 0` is the palette's start). A result of the
  operators that is endless (`1 / 0`) counts as full brightness, NaN as dark.
- Limits: 500 characters, 24 brackets (or signs) inside each other, 250 parts.

`script` (an add-on, made from a `.luxfx` package: ADDONS.md) runs `params.script`: its `frame`
part once a frame, its `pixel` part once per element, in the luxfx-1 language (the formula's,
with `let`, `fn`, `sum` / `maxof` / `minof` and the names of a ring or a matrix), its own knobs
from `params.vals`. Its `t` is the seconds since it started times `script.speed / params.speed`
(so Speed works on it); `c` is the round as for every effect. A program that doesn't read, or
that does too much in a frame, stops that effect with a note; the rest of the frame goes on. The
show keeps the whole program, so it plays wherever the show is opened.

`picture` (default 8 s, tempo off) shows `params.picture`, packed as text:

```
pic1:<w>x<h>:<ms of frame 1>,<ms of frame 2>,...:<base64>
```

`w` x `h` is at most 160 x 120, at most 64 frames for a picture or a GIF and 2400 for a video, and
never more than 32 MB of frames unpacked (`w·h·3·frames`; a reader refuses one past that, it would
have to keep it in memory): a still picture has one, with time `0`; an animation's frames last at
least 20 ms each. A run of frames of the same time may be written `<ms>*<count>` (1.16.0): a
video's 1600 frames of 25 ms are `25*1600`. The app writes runs only past 64 frames, so a picture
or a GIF reads in an older app as before; a 1.15.0 reader refuses a picture with runs (it shows
the sample), as it would one with more than 64 frames. The base64 is a zlib stream (RFC 1950) of the frames'
RGB bytes, row by row, one frame after the other, filtered: in the first frame every byte is
stored as its difference to the byte 3 before (the same colour of the pixel before; the first
pixel as it is), in every later frame as its difference to the same byte of the frame before, all
mod 256. See-through parts of a GIF are black (off). The app keeps a packed picture under about
400 KB by scaling it down, a video under about 2 MB by keeping fewer frames a second (not a
smaller picture than the lights).

The picture's columns lie along the lights, pixel `cx = x·(w-1)` (bilinear between pixels). The
round position `r = frac(t / speed)` (with `bounce`, `tri(r)`) picks the moment:

- `auto` on a ring, a disc or a matrix: each LED shows the picture where it is: across
  `(sx / sw + 1) / 2`, down `(1 - sy / sh) / 2` (`sw`, `sh`: how far the light's LEDs reach, 1 and 1
  on a ring, 1 and 7/31 on a 32 x 8 panel), over the middle of the picture cut to the light's own
  shape (what sticks out over the sides is cropped, nothing stays black).
- `line`: the lights are one line across the picture. A still scrolls through its rows, one pass
  per round: row `r·h`, the last row blending into the first (with `bounce`, row `tri(r)·(h-1)`).
  An animation plays its frames over a round (frame times scaled to fill it, so `speed` set to the
  frames' total plays it at its own pace) and shows its middle row, `(h-1)/2`.
- `wall`: one picture row per light: light `row` of `rows` shows row `row/(rows-1)·(h-1)`, its
  cells along that row by `u`. A still stands still; an animation plays as on a line.
- `auto`: `wall` when the group is several lights and has more elements than lights (pixel bars),
  `line` otherwise.

**Mixing.** Effects run after the cue lists and the programmer: moves add their offsets to pan
and tilt, colour effects blend the colour, intensity effects set intensity (all by the effect's
weight × `level`). Intensity effects apply last. A cue's effects fade with the cue; effects
started by hand fade in and out in 0.4 s.

## Pages

Live pages are grids of controls for playing the show.

```json
{ "id": "pg1", "name": "Songs", "locked": false, "widgets": [
  { "id": "w1", "type": "cue", "list": "l1", "cue": "c3", "key": "1" },
  { "id": "w2", "type": "list", "list": "l2", "action": "toggle", "label": "Fog timer", "color": "#8a94a3" },
  { "id": "w3", "type": "fog", "fixtures": ["f9"], "level": 1, "burst": 3, "max": 10 }
] }
```

Every widget has `id`, `type` and optional `label`, `color` (`#rrggbb`), `size` (1 or 2 cells
wide), `key` (one keyboard key that presses it; since 1.20.0 also `⇧` and a digit, Shift with that number key, the 11th to the 20th look) and `midi` (a MIDI control that presses or moves
it: `{ "kind": "note" | "cc" | "pc", "ch": 1..16, "num": 0..127, "dev"?: "…" }`, `pc` a program change (a foot switch, a press each time), `dev` the device it was learned from (others on the same channel don't play it); and `hold` (`true`: it fires only when held 400 ms); a fader can have `whileLocked` (`true`, 1.5.0): it still works on a page locked for the show (the house lights, a master), where every other level fader is greyed; on anything else it's dropped; an FX speed fader can have `free` (`true`, 1.18.0): any speed from a quarter to four times (the chases off the beat), where without it the fader moves in doublings (1/4, 1/2, 1, 2, 4) that keep tempo effects on the beat; on anything else it's dropped; a note or a control above half
presses a button, a control moves a fader). By `type`:

| type | fields | what it does |
|---|---|---|
| `list` | `list`, `action` | `go`, `back`, `toggle`, `flash` (on while held), `release`, `solo` (start it, release the other lists that aren't `high` priority), `select` (GO and Space play this list from now on: a song in a set list) |
| `cue` | `list`, `cue` | go straight to that cue |
| `effect` | `effect`, `action` | `toggle` or `flash` an effect by hand |
| `fader` | `target`, `ref` | `grand` master, `bpm`, `fxSpeed` and `fxSize` (every effect, the middle is as made: a quarter to four times as fast, up to twice as big), `list` level, `effect` level or `group` level (`ref` is its id), `haze` (1.11.0: the hazers' level for the night, `settings.haze.level`; the fader's top is the haze limit; an older app shows it as a fader that moves nothing) |
| `fog` | `fixtures`, `level`, `burst`, `max` | fog while held, switched off after `max` seconds even if still held |
| `group` | `group`, `level`, `strobe`, `white` | flash a group while held (optionally strobing; `white`: full white, a blinder) |
| `preset` | `preset`, `group` | a preset (a colour, a position...) on that group, or without `group` on every light that can do it, over what plays until it's pressed again; another of the same kind on the same lights replaces it |
| `cuelist` | `list` | the whole list as rows (number, name, fade, what follows, note), the cue on stage lit; holding a row jumps to it |
| `song` | `do` | the set list: `play` (play or pause the song that's up), `next` (the next song up, stopped at its start, its first look on), `part` (on the next bar line, a jump to the next part of the song), `hold` (1.17.0: the part the song is in goes round until pressed again, then on into the next part on the next bar line; following an outside clock the lights hold their look instead). A `do` that isn't one of these: left out |
| `special` | `do`, `seconds`, `noFog` | `blackout`, `releaseAll`, `tap`, `one` (where the bar's 1 is: pressed on the first beat of a bar; an older app reads it as a button that does nothing), `stopEffects`, `blinder` (every light full white while held), `drop` (the blinder, strobes going and a fog burst, while held; `noFog: true` leaves the fog out), `fadeOut` (the grand master to 0 over `seconds`, default 5, and back on the next press), `nextPage` / `prevPage` (Live's next or previous page, round at the ends; an older app reads them as a button that does nothing), `autopilot` (1.11.0: the autopilot on or off: Auto GO every 4 bars by the music's energy when the music is followed, else on the show's tempo, the first look if nothing plays), `energy` (1.11.0: the autopilot's energy, a press goes round by the music, calm, party), `haze` (1.11.0: the hazers on or off at `settings.haze.level`; whether it's on is the playback's, never saved in the show) (an older app reads the 1.11.0 ones as buttons that do nothing), `strobe` (1.20.0: while held, the lights that are lit strobe in the colour they have; never fog or a machine; an older app reads it as a button that does nothing) |
| `label` | | a heading across the page |

A show without pages gets a page generated from its contents; it's only written to the file once
someone edits it.

## Fixture types on their own (.luxdmx-types.json)

One or several fixture types for another browser or a colleague (My fixtures, **Save as a file**):

```json
{ "format": "luxdmx-types", "version": 1, "types": [ { "id": "user:par7", "manufacturer": "Stairville", "model": "Par 7", "source": "user", "modes": [ ... ] } ] }
```

`types` holds fixture types exactly as a show's `fixtureTypes` does (Fixture types, above). A reader
mends each one as it mends a show's types and leaves out what it can't use (and built-in `generic`
ones, which every app has); unknown fields are kept like everywhere. A newer `version` is read as
far as it goes.

## Looks on their own (.luxdmx-looks.json)

My looks (looks kept for every show in a browser) as a file, **Save as a file** in My looks:

```json
{ "format": "luxdmx-looks", "version": 1, "looks": [ {
  "id": "look1", "name": "Warm bar", "made": "2026-12-25T10:00:00Z", "from": "Hotel Krone", "fade": 3,
  "lights": [ { "name": "Front L", "kind": "par", "x": 0.2, "y": 0.3, "groups": ["Front"], "cells": 0,
                "values": { "intensity": 1, "color": { "r": 1, "g": 0.5, "b": 0 } } } ] } ] }
```

A look names no fixture ids: each of its lights is described by `kind` (`par`, `mover`, `bar`,
`strobe`, `dimmer`, `other`), the names of the `groups` it was in, its place on the plan (`x`, `y`,
0 to 1) and how many `cells` it had, with `values` as in a cue (Values, above) but only plain numbers
and colours of `intensity`, `white`, `amber`, `uv`, `cct`, `pan`, `tilt`, `strobe`, `zoom`, `focus`,
`iris`, `frost`, `color` and single `cells` (no presets, no `raw`, no wheel slots, no fog or machine
attributes). A moving light also says its pan and tilt range in degrees, `"range": { "pan": 540,
"tilt": 270 }` (since R50-5; 0 to 1080), so the look goes onto a head of another range by angle; a
look without it goes on as its numbers say, as before. `fade` is seconds (0 to 60). A reader leaves out what it can't use (a light of kind
`fog` or `sfx`, values outside 0 to 1 are brought into range, a look with no light left goes).
A backup of all shows (`luxdmx-backup-<date>.zip`, STORAGE.md) carries them as `my-looks.json`, named by `looks` in its `backup.json`. Since R38-6 a backup also carries each show's pinned versions (ordinary show files under `versions/`), a few browser settings and, when asked for, the songs and 3D venues; its manifest is described in STORAGE.md (*A backup's manifest*). The show format itself didn't change for that (it was 1.13.0 then).

## A show with its songs (.luxdmx.zip)

"Save with its songs" writes a plain zip:

- `show.luxdmx.json`: the show file, exactly as "Save as file" writes it.
- `songs/<n> <name>`: each song's audio as the browser keeps it (the timeline's and the set
  list's, each once), stored uncompressed.
- `venue/<name>`: the show's own 3D venue (`settings.stage3d.model`), if it has one.
- `manifest.json`: `{ "format": "luxdmx-bundle", "version": 1, "show": "show.luxdmx.json",
  "songs": [{ "key", "file" }], "model": { "key", "file" } }`. `key` is the `store` key the show
  names the file by.

Opening one puts every file into the browser's store under its `key`, then opens the show file.
A zip without a manifest that holds a `.json` show file is opened as that show alone.

Since round 33 every entry is stored (method 0, the show file and the manifest too), with its size
and CRC-32 in the local header (no data descriptors), UTF-8 names, no zip64: any zip tool reads it,
and so does an older app. The app writes it as a Blob of parts (the songs are the browser's own Blobs,
read once for their checksums) and reads it from its central directory, each file a slice of the
picked file, so neither is held in memory whole. Bundles from before (fflate's `zipSync`, the show
file deflated) open as they always did. At most 4 GB in all.
