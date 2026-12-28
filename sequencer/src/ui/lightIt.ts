// "Light this song for me" (content/lightSong.ts) on the open song: which looks, what was placed by
// hand before, what it did and another way of it. The song's parts come from the timeline's view
// (the demo beat has its own).
import { app } from '../app.svelte';
import { ui } from './ui.svelte';
import { machines } from './risk';
import { lightSong, looksFor, movesOf } from '../content/lightSong';
import { isLit, litChanged, litWayOf } from '../content/litIds';
import { songIndex, songsOf } from '../model/timeline';
import type { TimelineSection } from '../model/timeline';

// made by it, and still there (the button then offers another way)
export const litWay = (): number | undefined => litWayOf(app.show.timeline?.items ?? []);

// `busy`: changes often, heads move on every part (Show it off); `dj`: with no looks it can use, it
// makes the DJ's looks (heads moving, chases along the bars) instead of the band's starter looks
export async function lightIt(sections: TimelineSection[] | undefined, way = songIndex(app.show), o: { busy?: boolean; dj?: boolean } = {}): Promise<void> {
  // (each song of a set starts on a mix of its own, or they'd all be the same show)
  const T = app.show.timeline, showId = app.showId;
  if (!T || !(T.duration > 0)) { ui.toast('Load a song first: yours, or a demo song'); return; }
  if (!app.show.fixtures.length) { ui.toast('No lights yet: add them first', 6000, { label: 'These are my lights', run: () => (ui.modal = 'myLights') }); return; }
  const lamps = app.show.fixtures.filter((f) => !['fog', 'sfx', 'laser', 'strobe'].includes(app.kinds[f.id])).length, risk = machines(app.show);
  const usable = (l: (typeof app.show.cueLists)[number] | undefined) => (l ? looksFor(app.show, l, lamps, risk) : []);
  const best = () => { const own = usable(app.list); if (own.length > 1) return { list: app.list!, looks: own }; return app.show.cueLists.map((list) => ({ list, looks: usable(list) })).sort((a, b) => b.looks.length - a.looks.length)[0]; };
  let b = best(), made = 0;
  // what's on its tracks from a hand: asked, the rest (fog, flames, blackouts, the crowd) stays anyway
  const theirs = T.items.filter((i) => !isLit(i.id) && (i.lane === 'fx' || i.lane.startsWith('list:'))).length, changed = litChanged(T.items);
  const what = [theirs ? `${theirs} cue${theirs === 1 ? ' or effect is' : 's and effects are'} placed on this song already` : '', changed ? `${changed} of the ones it placed ${changed === 1 ? 'was' : 'were'} moved, stretched or removed by hand` : ''].filter(Boolean).join(', and ');
  if (what && !await ui.confirm('Light this song for me', `${what[0].toUpperCase()}${what.slice(1)}. ${theirs + changed === 1 ? 'That' : 'All that'} would go, and it starts afresh. Undo brings it back.`, 'Start afresh', false)) return;
  if (app.showId !== showId || app.show.timeline !== T) return;
  if (!b || b.looks.length < 2) { made = app.makeStarterLooks(!!o.dj); b = best(); }
  if (!b || b.looks.length < 1) { ui.toast('No looks it could use: record a few first (it leaves out the ones with smoke or machines)', 7000); return; }
  app.checkpoint();
  const t = app.timeline.ensure(), lit = lightSong({ ...t, sections: sections?.length ? sections : t.sections }, b.list.id, b.looks, movesOf(app.show), way, songsOf(app.show).length > 1, !!o.busy);
  t.items = [...t.items.filter((i) => i.lane !== 'fx' && !i.lane.startsWith('list:')), ...lit.items].sort((x, y) => x.at - y.at);
  app.markDirty(0);
  ui.toast(`${made ? `Made ${made} looks, and ` : ''}${lit.looks} look${lit.looks === 1 ? '' : 's'} of "${b.list.name}" on ${lit.found ? `the song's ${lit.parts} parts` : 'the song, changing every 16 bars (no parts known: P adds them)'}. Space plays it, drag anything you like`, 12000,
    { label: 'Another way', run: () => void lightIt(sections, way + 1, o) });
}
