// When the app keeps an older copy of the show by itself (R30-3), and the list of them for the
// open show. The copies themselves: store/versions.ts. Kept:
// - when a session starts: the show as it opened, at the first change made in this page;
// - every EVERY_MS of editing: the show as it was before the change that comes after that time;
// - before something big: Replace (a file or a backup over this show), Renumber, going back to a
//   version (the show as it is now first), and by hand (Keep a version now).
// Writing one never holds anything up: it's made from the step's text (already there) and
// written in the background.
import { hashText } from './history';
import { listVersions, pinVersion, putVersion, memoryOnly, type VersionMeta, type VersionWhy } from '../store/versions';

export const EVERY_MS = 15 * 60_000;

export class Versions {
  list = $state.raw<VersionMeta[]>([]);          // the open show's, newest first
  memoryOnly = $state(false);
  private sessionKept = new Set<string>();        // shows that got their "as it opened" this page
  private lastAt = new Map<string, number>();     // per show: when the last one was kept (ms)
  private writing: Promise<unknown> = Promise.resolve();
  constructor(private openShow: () => string) {}

  // A step was made in a show: `before` is its text before the change
  stepped(show: string, before: string) {
    const now = Date.now();
    if (!this.sessionKept.has(show)) { this.sessionKept.add(show); this.lastAt.set(show, now); void this.keep(show, before, 'session'); return; }
    if (now - (this.lastAt.get(show) ?? 0) >= EVERY_MS) { this.lastAt.set(show, now); void this.keep(show, before, 'timed'); }
  }

  // Keep this text of a show as a version (in the background, one after the other)
  keep(show: string, text: string, why: VersionWhy, label?: string, pinned = false): Promise<VersionMeta | undefined> {
    const run = async () => {
      let name = '', cues = 0, fixtures = 0;
      try { const s = JSON.parse(text); name = s.meta?.name ?? ''; fixtures = s.fixtures?.length ?? 0; cues = (s.cueLists ?? []).reduce((n: number, l: { cues: unknown[] }) => n + l.cues.length, 0); } catch { return undefined; }
      const m = await putVersion({ id: `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, show, at: new Date().toISOString(), why, label, name, cues, fixtures, sum: hashText(text), ...(pinned ? { pinned: true as const } : {}) }, text).catch((e) => { console.warn('LuxDMX: a version of the show could not be kept', e); return undefined; });
      if (why !== 'session' && why !== 'timed') this.lastAt.set(show, Date.now());
      if (show === this.openShow()) await this.refresh();
      return m;
    };
    const p = this.writing.then(run, run);
    this.writing = p;
    return p;
  }
  // pin one (it never goes for the limits) or let it go like the others
  async pin(id: string, on: boolean, label?: string) {
    const m = await pinVersion(id, on, label).catch(() => undefined);
    await this.refresh();
    return m;
  }
  async refresh() {
    const show = this.openShow();
    const l = await listVersions(show).catch(() => []);
    if (show === this.openShow()) this.list = l;
    this.memoryOnly = memoryOnly;
  }
  // (another show is open: its list)
  opened() { this.list = []; void this.refresh(); }
  // everything waiting written (a test, a show going away)
  settled() { return this.writing.then(() => undefined, () => undefined); }
}

// What a version was kept for, as the list says it
export function whySaid(v: VersionMeta): string {
  if (v.label) return v.label;
  return ({ session: 'As it opened that session', timed: 'While editing', hand: 'Kept by hand', replace: 'Before it was replaced', renumber: 'Before renumbering', restore: 'Before going back to a version', import: 'Before an import', house: 'The house version' } as Record<VersionWhy, string>)[v.why];
}

// When a version was kept, the way people say it: "today 14:02", "yesterday 21:40", "Tue 23 Dec 14:02"
export function versionWhen(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'an unknown time';
  const hm = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days === 0) return `today ${hm}`;
  if (days === 1) return `yesterday ${hm}`;
  return `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })} ${hm}`;
}
