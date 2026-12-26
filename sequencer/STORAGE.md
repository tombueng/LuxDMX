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
| Shows (the open one and the saved ones; a `meta` record has the list's name, last change, counts, picture, and since R34-10 `client` and `created` when the show has them: a record from before simply has none) | IndexedDB `luxdmx-sequencer`, stores `shows` and `meta`; a copy of the open one in `luxdmx.seq.show` | `formatVersion` in the show (1.3.0); the database's own version (3) | `format.ts` `MIGRATIONS` (shows), `shows.ts` `onupgradeneeded` (the database) |
| Versions of each show (R30-3) | IndexedDB `luxdmx-versions` (a database of its own), stores `meta` (the list, index `show`) and `data` (the show's text, gzip'd by `CompressionStream` where the browser has it, else as text); up to 40 a show or 10 MB stored, the oldest go first (a pinned one, `pinned: true` in its meta, never goes and isn't counted: the house version of guest mode, R32-4, and since R35-6 every version kept by hand with *Keep a version now*). Versions come only from real edits: a tempo set live (Tap, the phone's Tap, the Tempo fader on Live, a song's tempo picked for GO) is saved with the show (`luxdmx.seq.show` and the `shows` store) and written into the Undo step it falls in, but makes no step and no version; deleted with the show; not in files or backups | the database's version (1); each version's text has its own `formatVersion` | `versions.ts` `onupgradeneeded` (the database), `format.ts` (a version from an older format, when it's compared or brought back) |
| My looks (R34-9): looks kept for every show, by kind, group and place, never by fixture id | localStorage `luxdmx.seq.mylooks` | `{"v": 1}`; each look is mended as it's read (`lookLib.ts` `mendLook`: one that can't be used is left out) | `kept.ts` |
| My fixture types (what goes in: types made or imported here, a show file's own only after **Keep in My fixtures**, a backup's; R34-8) | IndexedDB `luxdmx-sequencer`, store `types` | as in a show's `fixtureTypes` | `format.ts` (they are read like a show's types) |
| Songs of shows, beat models | IndexedDB `luxdmx-audio` (`songs`, `models`); a song's key is a fingerprint of its bytes (`sha256-…`/`h53-…`, R33-1), older ones `<show id>:<file name>` | the database's version (2) | `audio.ts` `onupgradeneeded`; an old song key is moved to its content key when the song is first played (`player.svelte.ts` `rekey`, the old entry stays until nothing names it). A song file nothing names (no show, no version of any show, not the open show or its Undo steps) is freed by Shows' **Free up space…** and when a show is deleted (`songSweep.ts`; nothing is freed if a show or version can't be read) |
| Songs kept for offline (a catalog song once played; the demos' songs all together only when asked for: Shows' *Keep the demo songs*, R37-2) | Cache Storage `luxdmx-songs` | the cache's name | `songCache.ts` |
| The app itself, for offline (all of it, the parts opened later too; R37-7: the worker is registered once the page has loaded and is idle, the build's files are fetched without `cache: 'reload'`, so what the page loaded comes from the browser's own cache and isn't downloaded twice) | Cache Storage `luxdmx-sequencer-<build>` | the build | `public/sw.js`, `src/pwa.ts` (the old builds' copies go) |
| Settings, views, the last of each panel (among them `luxdmx.seq.showsort`, how Shows is sorted, `luxdmx.seq.backupnudge`, until when the backup nudge is put off, and `luxdmx.seq.backupnudgeSaid`, when the start last said it, and `luxdmx.seq.songsoffered`, the demo songs offered once for offline) | localStorage `luxdmx.seq.*` | `{"v": n}` per key | `kept.ts` |
| Undo of the open show | in memory (up to 1000 steps, 30 MB); the newest (up to 300 steps, 1.5 MB) in sessionStorage `luxdmx.seq.undo` for a reload of the tab | the show's `formatVersion` inside, `v: 2` for patch steps | `app/history.ts` (whole-text steps from before are made into patches) |
| What was playing, for a reload of the tab | sessionStorage `luxdmx.seq.playing` (written at most every 0.4 s while something runs): the lists with their cue, level and timing, effects, masters, Blackout, the view, Auto GO and its energy, ♪, and since R35 `haze: 1` while the Haze button's haze runs and `mood` (`calm` / `big` / `steady`) for the Autopilot's energy picked by hand | none: a field it doesn't know is skipped, one that's missing means off (an older tab's snapshot opens with the haze off and the energy by the music) | `app.svelte.ts` `applyPlayback`; a cold start (the tab opened again, not reloaded) plays nothing by itself and says what was on (the haze too) |
| A show file | `<name> <date> <hh.mm>.luxdmx.json` (its `meta.id` says which show it is) | `formatVersion` | `format.ts` |
| A show with its songs | `.luxdmx.zip` | `manifest.json` `version` (1) | `bundle.ts` |
| Every show of a browser (a backup) | `luxdmx-backup-<date>.zip`: `shows/*.luxdmx.json`, `my-fixtures.json`, `my-looks.json` (when there are any; a backup from before has none) | `backup.json` `version` (1) | `backup.ts` (each show file by `format.ts`) |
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

## The box and the Link

The app talks to a box through its `/bridge` page (postMessage, every message marked
`luxdmx: 1`, the protocol's version) and to the LuxDMX Link over a WebSocket. The box's own HTTP API
(`/info.json`, `/config`, `/rdm.json`, `/pixels.json`) is the firmware's; versioned paths
(`/api/v1/…`, the old ones kept as they are) would go there, in a firmware change of their own.
