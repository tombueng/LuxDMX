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
| Shows (the open one and the saved ones) | IndexedDB `luxdmx-sequencer`, stores `shows` and `meta`; a copy of the open one in `luxdmx.seq.show` | `formatVersion` in the show (1.3.0); the database's own version (3) | `format.ts` `MIGRATIONS` (shows), `shows.ts` `onupgradeneeded` (the database) |
| Versions of each show (R30-3) | IndexedDB `luxdmx-versions` (a database of its own), stores `meta` (the list, index `show`) and `data` (the show's text, gzip'd by `CompressionStream` where the browser has it, else as text); up to 40 a show or 10 MB stored, the oldest go first (a pinned one, `pinned: true` in its meta, never goes and isn't counted: the house version of guest mode, R32-4); deleted with the show; not in files or backups | the database's version (1); each version's text has its own `formatVersion` | `versions.ts` `onupgradeneeded` (the database), `format.ts` (a version from an older format, when it's compared or brought back) |
| My fixture types | IndexedDB `luxdmx-sequencer`, store `types` | as in a show's `fixtureTypes` | `format.ts` (they are read like a show's types) |
| Songs of shows, beat models | IndexedDB `luxdmx-audio` (`songs`, `models`); a song's key is a fingerprint of its bytes (`sha256-…`/`h53-…`, R33-1), older ones `<show id>:<file name>` | the database's version (2) | `audio.ts` `onupgradeneeded`; an old song key is moved to its content key when the song is first played (`player.svelte.ts` `rekey`, the old entry stays until nothing names it). A song file nothing names (no show, no version of any show, not the open show or its Undo steps) is freed by Shows' **Free up space…** and when a show is deleted (`songSweep.ts`; nothing is freed if a show or version can't be read) |
| Songs kept for offline | Cache Storage `luxdmx-songs` | the cache's name | `songCache.ts` |
| The app itself, for offline | Cache Storage `luxdmx-sequencer-<build>` | the build | `public/sw.js` (the old builds' copies go) |
| Settings, views, the last of each panel | localStorage `luxdmx.seq.*` | `{"v": n}` per key | `kept.ts` |
| Undo of the open show | in memory (up to 1000 steps, 30 MB); the newest (up to 300 steps, 1.5 MB) in sessionStorage `luxdmx.seq.undo` for a reload of the tab | the show's `formatVersion` inside, `v: 2` for patch steps | `app/history.ts` (whole-text steps from before are made into patches) |
| A show file | `<name> <date> <hh.mm>.luxdmx.json` (its `meta.id` says which show it is) | `formatVersion` | `format.ts` |
| A show with its songs | `.luxdmx.zip` | `manifest.json` `version` (1) | `bundle.ts` |
| Every show of a browser (a backup) | `luxdmx-backup-<date>.zip`: `shows/*.luxdmx.json`, `my-fixtures.json` | `backup.json` `version` (1) | `backup.ts` (each show file by `format.ts`) |
| An effect add-on | `.luxdmx-effect.json` | `version` in it | `addons/package.ts` |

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
