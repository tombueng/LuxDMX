# What the sequencer keeps, and how old data comes along

Everything the app keeps has a version, and there is one place that brings old data up to date:
`src/store/kept.ts` for the small things in the browser's storage, `src/model/format.ts` for shows.
The rules:

- **Nothing is lost.** Data an app can't read (damaged, or a step that throws) is put aside under
  `<key>.unreadable`, never deleted, and the app goes on with its default.
- **Always written in the newest form.** Old data is read, brought up to date step by step, and
  written back at once, so it's migrated only once.
- **A version in every store.** Small values are kept as `{"v": 2, "data": …}`; a show carries its
  `formatVersion`; a database its version number; a song bundle its manifest's `version`.
- **One step per version, never edited.** Each store lists its steps (from 1 to 2, from 2 to 3…). A
  change of form adds a step and raises the version; the old steps stay as they are.
- **Newer than this app:** read as far as it can (shows: `minReaderVersion` decides), and never
  written back older. A value from a newer app is left alone, the app uses its default.

## Where it all is

| What | Where | Version | Brought up to date by |
|---|---|---|---|
| Shows (the open one and the saved ones; a `meta` record has the list's name, last change, counts, picture, and since R34-10 `client` and `created` when the show has them: a record from before simply has none; a seasonal copy's show text carries `meta.basedOn` since format 1.14.0, R38-10, FORMAT.md) | IndexedDB `luxdmx-sequencer`, stores `shows` and `meta`; a copy of the open one in `luxdmx.seq.show` | `formatVersion` in the show (1.3.0); the database's own version (3) | `format.ts` `MIGRATIONS` (shows), `shows.ts` `onupgradeneeded` (the database) |
| Versions of each show (R30-3) | IndexedDB `luxdmx-versions` (a database of its own), stores `meta` (the list, index `show`) and `data` (the show's text, gzip'd by `CompressionStream` where the browser has it, else as text); up to 40 a show or 10 MB stored, the oldest go first (a pinned one, `pinned: true` in its meta, never goes and isn't counted: the house version of guest mode, R32-4, and since R35-6 every version kept by hand with *Keep a version now*). Versions come only from real edits: a tempo set live (Tap, the phone's Tap, the Tempo fader on Live, a song's tempo picked for GO) is saved with the show (`luxdmx.seq.show` and the `shows` store) and written into the Undo step it falls in, but makes no step and no version; deleted with the show (never the house version guest mode comes back to, R38-3); not in show files; the pinned ones are in a backup (R38-6). Since R38-8 a version's meta can say `by` (who was on when it was kept, "who's on today") and `normal: true` (the show's normal version, at most one a show, always pinned; unpinning takes it away); both optional, an older version without them reads as ever. When the store is full the oldest automatic ones (as it opened, while editing, before something big) of every show go first, half of them, never a pinned one or one kept by hand (`makeRoom`, R38-5) | the database's version (1); each version's text has its own `formatVersion` | `versions.ts` `onupgradeneeded` (the database), `format.ts` (a version from an older format, when it's compared or brought back) |
| My looks (R34-9): looks kept for every show, by kind, group and place, never by fixture id | localStorage `luxdmx.seq.mylooks` | `{"v": 1}`; each look is mended as it's read (`lookLib.ts` `mendLook`: one that can't be used is left out). Since R50-5 a moving light carries its `range` (pan and tilt degrees), optional: a look from before goes on by its numbers, as it did | `kept.ts` |
| My fixture types (what goes in: types made or imported here, a show file's own only after **Keep in My fixtures**, a backup's; R34-8) | IndexedDB `luxdmx-sequencer`, store `types` | as in a show's `fixtureTypes` | `format.ts` (they are read like a show's types) |
| Songs of shows, beat models | IndexedDB `luxdmx-audio` (`songs`, `models`); a song's key is a fingerprint of its bytes (`sha256-…`/`h53-…`, R33-1), older ones `<show id>:<file name>` | the database's version (2) | `audio.ts` `onupgradeneeded`; an old song key is moved to its content key when the song is first played (`player.svelte.ts` `rekey`, the old entry stays until nothing names it). A song file nothing names (no show, no version of any show, not the open show or its Undo steps) is freed by Shows' **Free up space…** and when a show is deleted (`songSweep.ts`; nothing is freed if a show or version can't be read) |
| Songs kept for offline (a catalog song once played; the demos' songs all together only when asked for: Shows' *Keep the demo songs*, R37-2) | Cache Storage `luxdmx-songs` | the cache's name | `songCache.ts` |
| The app itself, for offline (all of it, the parts opened later too; R37-7: the worker is registered once the page has loaded and is idle, the build's files are fetched without `cache: 'reload'`, so what the page loaded comes from the browser's own cache and isn't downloaded twice) | Cache Storage `luxdmx-sequencer-<build>` | the build | `public/sw.js`, `src/pwa.ts` (the old builds' copies go) |
| Who's on today (R38-8): `luxdmx.seq.whoOn` a name and when somebody last touched the page (read as gone after 12 hours of nothing); `luxdmx.seq.editedBy.<show id>` who changed that show when (each name's newest change, the last 12 names), for *changes since "Normal Sunday", by Anna* | localStorage | `{"v": 1}` per key | `kept.ts` |
| What the browser's storage did (R38): `luxdmx.seq.aside.<show id>` a show kept aside while the store is full (its meta and text, gone once the store takes it); `luxdmx.seq.showsHere` the shows the store had at its last listing, with their pinned versions' names (a start that finds some gone that weren't deleted here says the browser cleared them); `luxdmx.seq.lost` what was found cleared, until acknowledged or a backup is opened; `luxdmx.seq.persistAsked` when the browser was last asked to keep the shows for good and how many starts since (`luxdmx.seq.persist` keeps its last answer); `luxdmx.seq.homescreensaid` the Home Screen app's first start said "your shows from Safari aren't here: open a backup" (R42-2, `false` until said) | localStorage | `{"v": 1}` per key | `kept.ts` |
| Settings, views, the last of each panel (among them `luxdmx.seq.showsort`, how Shows is sorted, `luxdmx.seq.backupnudge`, until when the backup nudge is put off, and `luxdmx.seq.backupnudgeSaid`, when the start last said it, and `luxdmx.seq.songsoffered`, the demo songs offered once for offline; since R40 the MIDI menu's switches `luxdmx.seq.midiClock` (follow the MIDI clock), `luxdmx.seq.midiPcSong` (Program Change picks the song) and `luxdmx.seq.midiTc` (follow MIDI timecode, R40-4, `false` unless switched on); `luxdmx.seq.midiClockDev` (R41-1: the MIDI input whose clock is followed, by its name; `''`, the default, follows the first that sends); `luxdmx.seq.lightsEarly` (R41-6: the lights this many ms ahead of the beat heard, a MIDI clock and MIDI timecode, 0 to 300, 0 by default); `luxdmx.seq.lookOn` (R45-8: a look pressed on Live goes at once, `0`, the default, on the next beat, `1`, or on the next bar line, `4`); `luxdmx.seq.glseen` (R52-2: what the 3D stage measured here, `'slow'` or `'fast'`, `''` until measured: where a new show starts; `luxdmx.seq.gl`, said outright, still wins); `luxdmx.seq.stage3dmine` (R52-1: the person switched the stage to 3D themselves, `false` by default and after pressing 2D: the demo then opens in 3D); the timecode starts themselves are the show's, `setlist.tc` and a song's `tc`, FORMAT.md) | localStorage `luxdmx.seq.*` | `{"v": n}` per key | `kept.ts` |
| The phone remote of this tab (R32, R61-4) | sessionStorage `luxdmx.seq.remote`: `{ on, code }`, and since R61 `mine` (the page ids of the phones marked *This is mine*; a phone's id is new with every load of its page, so it's only good for a reload of this tab) and `feel` (the tempo, FX speed and size, haze level, haze on and the energy as they were when the remote came on, for *Put back what phones changed*). localStorage `luxdmx.seq.remote.code` (the last code, 12 hours) and `luxdmx.seq.remote.keep` (*Keep it on with this code*) | `{"v": 1}` (`mine`, `feel` optional: added without a step) | `kept.ts` |
| Undo of the open show | in memory (up to 1000 steps, 30 MB); the newest (up to 300 steps, 1.5 MB) in sessionStorage `luxdmx.seq.undo` for a reload of the tab | the show's `formatVersion` inside, `v: 2` for patch steps | `app/history.ts` (whole-text steps from before are made into patches) |
| Which show this tab has open (R43-2) | sessionStorage `luxdmx.seq.tabShow` (the show's id; written with `luxdmx.seq.current` whenever a show opens). A reload, or Chrome bringing a crashed tab back, opens this tab's show, not the one opened last in another tab; the quick copy `luxdmx.seq.show` is used only when it is that show, else the show is read from IndexedDB. `luxdmx.seq.current` (localStorage) stays the default for a new tab with nothing in its session | `{"v": 1}` | `kept.ts` |
| Which box an address was (R44-A) | localStorage `luxdmx.seq.boxid.<address>`: the box's `boxId` (its factory MAC, 12 hex digits) from the last time it said one; '' or none for older firmware. Tells a box moved to another address from another box | `{"v": 1}` | `kept.ts` |
| One box handed over, blind or dark (R43-4) | sessionStorage `luxdmx.seq.boxScope`: `{ handed, blind, black }`, each a list of box addresses; this tab's, kept for a reload (a box handed over stays handed over after F5, never sent to by surprise) | `{"v": 1}` | `kept.ts` |
| What was playing, for a reload of the tab | sessionStorage `luxdmx.seq.playing` (written at most every 0.4 s while something runs): the lists with their cue, level and timing, effects, masters, Blackout, the view, Auto GO and its energy, ♪, and since R35 `haze: 1` while the Haze button's haze runs and `mood` (`calm` / `big` / `steady`) for the Autopilot's energy picked by hand; since R61 `ay` (the list the timetable started while the Autopilot waits for it) and `cd` (`[row id, ms since 1970]`, a Count down now still to come; a cold start takes neither) | none: a field it doesn't know is skipped, one that's missing means off (an older tab's snapshot opens with the haze off and the energy by the music) | `app.svelte.ts` `applyPlayback`; a cold start (the tab opened again, not reloaded) reads the next row instead, and says what was on (the haze stays off) |
| A take of Rec presses still recording (R49-7) | localStorage `luxdmx.seq.take`: `{ show, song, free, to, items }` (the show's id, the song's place in the set, whether it runs on the app's clock, where it had got to, the presses not in the show yet), written about once a second while a take runs and as the page goes away, `null` once the take is in the show. A start that finds one for the show it opens puts the presses on that song as one undo step and says so (another song of the set: left out, said); Rec presses is off after it | `{"v": 1}` | `kept.ts` |
| What was playing, for a cold start (the browser restarted, a new tab, the tablet switched off and on) | localStorage `luxdmx.seq.lastplay.<show id>`: the same snapshot as `luxdmx.seq.playing`, with `at` (when it was written, `Date.now()`), read back within 3 hours. Since R40-5 both carry the song as `tl`: `{ pos, playing, song, name }` (where the song was in seconds, whether it played, its place in the set and its name; the name finds it in a set reordered since). A snapshot from before has no `tl`: the song stays at its start, as before. Since R50-1, when it was on stage, `boxes`: the boxes it was on stage with, `[{ h, id?, n?, u? }]` (address, the box's own id when its firmware says one, its name and the universes it plays). A cold start goes back on stage only on one of these (by id when both know one, else address, name and universes); a snapshot without `boxes` (from before) opens blind and offers *Carry on on stage* | `{"v": 1}` (`tl`, `boxes` optional: added without a step) | `app/resume.svelte.ts` `resumeSong`: the song that was up, at `pos` plus the time since `at` if it played, the stage put there before the next frame (R40-9) |
| Where the show is, kept for sure (R51-1) | IndexedDB `luxdmx-play` (a database of its own), store `place`, key the show's id: the same snapshot as `luxdmx.seq.lastplay.<show id>`, written whenever the place changes (a GO, Back, a jump, a Release, a cue that follows on by itself), one write at a time, `durability: 'strict'` and counted only once the transaction is `complete` (on the disk; localStorage reaches the disk up to a minute late in Chromium, a killed browser lost the last cues). A cold start reads it next to `luxdmx.seq.lastplay` and the tab's `luxdmx.seq.playing` and takes the newest; not sure (no record here, or it's older than a different localStorage one, or a cue it names is gone): back blind with *Carry on at cue N*. Since R51-1 all three snapshots carry `pc`: each running list's cue by its id, in the order of `lists` (a show changed since finds the cue by id) | the database's version (1); the record as `luxdmx.seq.lastplay` (`pc` optional: a snapshot without it goes by the index, as before) | `store/playPlace.ts` (`onupgradeneeded` makes the store), `app/placePick.ts` (which record), `app/resume.svelte.ts`; deleted with nothing: one small record a show, written over |
| A show file | `<name> <date> <hh.mm>.luxdmx.json` (its `meta.id` says which show it is) | `formatVersion` | `format.ts` |
| A show with its songs | `.luxdmx.zip` | `manifest.json` `version` (1) | `bundle.ts` |
| Every show of a browser (a backup) | `luxdmx-backup-<date>.zip`: `shows/*.luxdmx.json`, `my-fixtures.json`, `my-looks.json` (when there are any; a backup from before has none); since R38-6 also `versions/<id>.luxdmx.json` (each show's pinned versions, their meta in the manifest), `settings.json`, `open` in the manifest, and when asked for `songs/` and `venues/` (see *A backup's manifest* below) | `backup.json` `version` (1: everything since is optional, so an older app still reads it and an older backup still opens) | `backup.ts` (each show file and version by `format.ts`) |
| An effect add-on | `.luxdmx-effect.json` | `version` in it | `addons/package.ts` |
| Looks on their own (My looks, Save as a file) | `<name>.luxdmx-looks.json`, several: `my-looks-<n>.luxdmx-looks.json` | `version` in it (1) | `lookLib.ts` `readLooksFile` |
| Fixture types on their own (My fixtures, Save as a file) | `<maker model>.luxdmx-types.json`, several: `my-fixtures-<n>.luxdmx-types.json` | `version` in it (1) | `typesFile.ts` (each type by `mend.ts`) |

## How big a file may be

What the app opens has limits (`store/zipLimits.ts`), so a damaged file or one made to crash the tab
is refused with a message that says which part and why, instead of freezing the editor (R34-5):

| What | At most |
|---|---|
| A show file, a QLC+ workspace, an MVR scene `.xml` (read whole) | 64 MB |
| A fixture file (`.qxf`, an Open Fixture Library `.json`) | 8 MB |
| A `.gdtf` (only its `description.xml` is unpacked, its 3D models stay packed) | 256 MB |
| An `.mvr` or a backup (read whole) | 1 GB |
| A show with its songs (`.luxdmx.zip`, read in slices) | any size (4 GB of songs when saving) |
| Files in one zip | 5000 |
| One file in a zip, unpacked: a show | 64 MB |
| My fixtures in a backup, an MVR's own types | 32 MB |
| A GDTF's `description.xml` | 16 MB |
| An MVR's `GeneralSceneDescription.xml`; a `.gdtf` inside an MVR | 64 MB each |
| A manifest (`manifest.json`, `backup.json`) | 1 MB |
| A packed song or venue in a bundle (stored ones, as the app writes them, aren't unpacked) | 1 GB |
| Everything unpacked from one zip | 1 GB |
| Packed : unpacked, for a file over 1 MB | 1 : 200 |

The sizes are read from the zip's directory before anything is unpacked; only the files the app
reads are unpacked (a GDTF's models, an MVR's 3D files, anything a manifest doesn't name stay as
they are), in 16 KB steps that count, and stop at the size the directory said: a directory that
lies doesn't get further.

A bundle's songs go into the store under their content key worked out again from the bytes, never
the key the manifest names (R34-4); a song or venue under an older key (`<show>:<file>`) is never
written over a different file kept under it: the bundle's goes in under a key of its own and the
show it came with is told (`store/bundle.ts` `keepBundled`, `remapStore`).

Fixture types from outside a show file (My fixtures as they're read, a backup's, an MVR's own types,
an imported or downloaded fixture file, the library's cached ones) are mended one by one
(`model/mend.ts` `mendFixtureType`): what can't be used is left out and said; a broken one kept
in My fixtures is listed in Add fixtures with **Forget it**; a mended one is written back once.

## The pattern for a setting

```ts
// src/store/kept.ts: one entry per key
export const OUTPUT = kept('luxdmx.seq.output', 1, 'blind' as 'live' | 'blind', {
  // (each step: the old value in, the next version's out)
  1: (old) => (old === 'live' ? 'live' : 'blind'),
});
// anywhere
const o = OUTPUT.get();      // brought up to date if it was older, and written back
OUTPUT.set('live');          // written as {"v": 1, "data": "live"}
```

A value from before versions (a plain string or JSON) counts as version 0 and goes through step 1.
Every read brings its value up to date and writes it back; `migrateKept()` does it for every entry
at once (and for each member of a family, such as `luxdmx.seq.lastplay.<show>`). A test checks
that nothing in the app touches the browser's storage outside this list.

Undo over a reload (this tab's session) keeps the show format's version: steps from another
version, after an update, aren't brought back. A step is a patch, not a copy of the show
(`app/history.ts`): only the stretch of the show's text that changed, so a cue's fade changed in a
500 KB play costs a few bytes. Patches only go onto the exact text they were made from: the kept
steps carry a fingerprint of it (and its `meta`, as a reload stamps a newer `modified` into the
show), and steps that don't fit are dropped, never applied to the wrong show.

## How a show is saved

Every burst of edits is one save, written once the page has a moment (`requestIdleCallback` after
the frame the change is drawn in, within a second however busy it is; edits that come quicker are
one write, of the newest). What the browser keeps is compact JSON, made from the undo step's text as
it is, with only the format fields (`format`, `formatVersion`, `minReaderVersion`,
`requiredFeatures`) and `meta` put in (`format.ts` `serializeFrom`): a big pixel show is megabytes,
and parsing it and writing it out again was most of every save (70 ms an edit at 32 pixel
universes). A text it can't do that with is made the long way (`serializeShow`). Downloaded files
are laid out for reading unless they're over a megabyte compact (FORMAT.md).

## When the browser's storage lets you down (review 38)

The rule: **saved** in the top bar means the browser's store (IndexedDB) has the show, nothing less.

- **The store full, localStorage with room** (R38-1): the quick copy (`luxdmx.seq.show`) still takes
  the show, but the top bar says *not saved* and a warning says the changes are only in a quick copy,
  with *Back up all shows*. That copy belongs to whichever show is open, so before another show opens
  the show is put aside (`luxdmx.seq.aside.<id>`); Shows lists it, a backup has it, opening it reads it
  from there. It goes into the store at the first chance: the next save, a show deleted, songs freed,
  a retry a minute after the failure; each aside show is written back once a save works again. No
  room to put it aside either: opening another show asks (save it as a file, or stay). A browser
  with no IndexedDB at all (the store never opened) keeps the old behaviour: the quick copy is its store.
- **A show too big for the quick copy** (R46-12): localStorage holds about 5 M characters a site
  (Chrome, Firefox; Safari about the same), and the quick copy is the open show's whole text. A
  bigger show (the 173-light rig of review 46 is 4.9 MB) is still saved in IndexedDB, but its quick
  copy is refused: the old copy is removed (never an older version left to be taken for it), a
  warning says it once a show (*This show is too big for the browser's quick copy (5.3 MB, about 5
  fit)…*, with *Back up all shows*) and Shows' *In this browser* says it for as long as it lasts
  (`app.quickBig`). A text as long as one that was refused isn't tried again in that session (5 MB
  written for nothing on every save); a shorter one is, and a show that fits again is said no more.
  It stays in localStorage rather than moving to IndexedDB on purpose: the quick copy is what brings
  the open show back when the browser clears IndexedDB (below), so it has to live elsewhere. Nothing
  changes in what's stored, no migration.
- **The store cleared, localStorage kept** (R38-2): what Chrome does to a site that isn't kept for good
  when the disk runs short. Every listing of the store notes its shows (and their pinned versions'
  names) in `luxdmx.seq.showsHere`; the next start compares, before anything is written, and shows
  missing that weren't deleted here (nor kept aside) are said, in a warning and in Shows, with *Open a
  backup…*, until acknowledged.
- **Guest mode** (R38-3, R38-4): the house show can't be deleted, renamed, replaced by a backup or a
  file, or taken back to another version by a guest; deleting another show keeps the house version.
  The house version gone (cleared, a private window's memory-only versions after a reload): the show
  as it is becomes what's guarded, and End with the PIN always ends, keeping the show.
- **The versions store full** (R38-5): oldest automatic versions make room first; a version that
  still can't be kept is counted (`versions.failed`), said once for the automatic ones, and the steps
  that promised one (Go back to this, a file or a backup replacing a show) ask before going on.
- **Asking to keep the shows** (R38-7, `keepStorage.ts`): Chrome and Safari never prompt for
  `persist()`, they decide by engagement, so it's asked again: first start, every 5 starts or 3 days,
  standalone (installed) at most daily, on `appinstalled`, when the store was found cleared, Shows
  opened (at most hourly), by hand. Never when `persistent-storage` is `denied` (Firefox remembers its
  prompt's answer).
- **The Home Screen app's own storage** (R42-2): on an iPad or iPhone a page added to the Home
  Screen is a separate storage partition from Safari's tab: nothing of Safari's shows, songs or
  settings is in it, and its first start looks like a first visit. There's no way across in the
  browser but a file, so the keep note (KeepNote.svelte, Shows) says the steps (Back up all shows in
  Safari, Add to Home Screen, Open a backup in the Home Screen app), and the Home Screen app's first
  start with none of the person's shows (`ui/homeScreen.ts`: only the demo, or nothing) says it once
  with **Open a backup** (`luxdmx.seq.homescreensaid`, `true` once said). Verified only with a
  Chromium stand-in (`navigator.standalone` faked): the partitioning itself is WebKit's.

### A backup's manifest

`backup.json`, `format: "luxdmx-backup"`, `version: 1`. Every field after `shows` is optional; a
reader ignores what it doesn't know, so backups go both ways between app versions.

```json
{
 "format": "luxdmx-backup", "version": 1, "made": "2026-12-26T09:00:00.000Z",
 "shows": [{ "id": "s1", "name": "Sunday service", "file": "shows/Sunday service.luxdmx.json" }],
 "types": "my-fixtures.json", "looks": "my-looks.json",
 "versions": [{ "file": "versions/v1.luxdmx.json", "meta": { "id": "v1", "show": "s1", "at": "…", "why": "hand", "label": "Normal Sunday", "pinned": true, "name": "Sunday service", "cues": 12, "fixtures": 20, "size": 0, "sum": "…" } }],
 "settings": "settings.json",
 "open": "s1",
 "songs": [{ "key": "sha256-…", "file": "songs/1 Hymn.mp3", "name": "Hymn.mp3" }],
 "models": [{ "key": "s1:chapel.glb", "file": "venues/1 chapel.glb", "name": "chapel.glb" }]
}
```

- `versions`: each show's pinned versions (the house version, ones kept by hand), the version's text
  as a show file. Put back under the show they belong to here now (a copy "(from the backup)" gets
  them with ids of its own); one that's there already (its id, or the same text at the same time)
  isn't put in twice.
- `settings.json`: `holdUpdates` (Stay on this version), `dim`, `sun`, `startWith`; only these are
  read, each of its own type, the rest left alone.
- `open`: the show that was open; it opens after the restore when the app was on a blank show.
- `songs`, `models`: only with *with the songs and 3D venues* ticked. Stored as they are (the zip
  is then made of Blobs, `bundle.ts` `zipOf`); put back the way a show with its songs is
  (`keepBundled`: a song goes in under the key its bytes give, the shows told about a new key).

## The box and the Link

The app talks to a box through its `/bridge` page (postMessage, every message marked
`luxdmx: 1`, the protocol's version) and to the LuxDMX Link over a WebSocket. The box's own HTTP API
(`/info.json`, `/config`, `/rdm.json`, `/pixels.json`) is the firmware's; versioned paths
(`/api/v1/…`, the old ones kept as they are) would go there, in a firmware change of their own.
