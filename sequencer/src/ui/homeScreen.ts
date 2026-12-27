// The Home Screen app on an iPad or iPhone, opened for the first time (R42-2): it keeps its own
// storage, apart from Safari's, so the shows made in Safari aren't here and it looks like a first
// visit. Said once, with the way over: Open a backup (made in Safari with Back up all shows).
import type { ShowMeta } from '../store/shows';

// only the demo (or nothing) here: none of the person's own shows
export const noOwnShows = (shows: Pick<ShowMeta, 'id' | 'fixtures' | 'cues'>[], demoId: string) =>
  !shows.some((s) => s.id !== demoId && (s.fixtures > 0 || s.cues > 0));

export function offerBackupHere(o: { apple: boolean; standalone: boolean; said: boolean; shows: Pick<ShowMeta, 'id' | 'fixtures' | 'cues'>[]; demoId: string }): boolean {
  return o.apple && o.standalone && !o.said && noOwnShows(o.shows, o.demoId);
}

export const HOME_SCREEN_EMPTY = 'This Home Screen app keeps its own storage, apart from Safari: shows you made in Safari aren\'t here yet. In Safari: Shows, Back up all shows. Then here: Open a backup, and pick that file.';
