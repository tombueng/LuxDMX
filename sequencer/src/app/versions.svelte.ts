// When the app keeps an older copy of the show by itself (R30-3), and the list of them for the
// open show. The copies themselves: store/versions.ts. Kept:
// - when a session starts: the show as it opened, at the first change made in this page, or the
//   first change after IDLE_MS without anybody touching the page (a booth laptop left open all week:
//   each Sunday is a session of its own, R38-8);
// - every EVERY_MS of editing: the show as it was before the change that comes after that time;
// - before something big: Replace (a file or a backup over this show), Renumber, going back to a
//   version (the show as it is now first), and by hand (Keep a version now).
// Writing one never holds anything up: it's made from the step's text (already there) and
// written in the background.
import { hashText } from './history';
import { editVersion, listVersions, makeRoom, pinVersion, putVersion, setNormal, memoryOnly, type VersionMeta, type VersionWhy } from '../store/versions';
import { ui } from '../ui/ui.svelte';

export const EVERY_MS = 15 * 60_000;
// this long without a click or a key: the next change starts a new session (R38-8)
export const IDLE_MS = 12 * 3_600_000;

export class Versions {
  list = $state.raw<VersionMeta[]>([]);          // the open show's, newest first
  memoryOnly = $state(false);
  // versions the browser refused (full) since the last one that went in (R38-5): the Versions dialog
  // says it, and the first automatic one that fails is said once in this page
  failed = $state(0);
  private failSaid = false;
  private sessionKept = new Set<string>();        // shows that got their "as it opened" this page
  private lastAt = new Map<string, number>();     // per show: when the last one was kept (ms)
  private writing: Promise<unknown> = Promise.resolve();
  private lastActive = Date.now();                // the last click, key or change in this page
  private mine: string[] = [];                    // versions kept this session (a name given later goes on them)
  constructor(private openShow: () => string, private listed?: (show: string, list: VersionMeta[]) => void,
    private opts: { who?: () => string; newSession?: () => void } = {}) {}

  // Somebody touched the page (a click, a key, a change): after IDLE_MS of nothing, a new session
  // starts here, so the next change keeps the show as it was again (R38-8)
  touch(now = Date.now()) {
    if (now - this.lastActive >= IDLE_MS) { this.sessionKept.clear(); this.lastAt.clear(); this.mine = []; this.opts.newSession?.(); }
    this.lastActive = now;
  }
  // a change was made to this show in this session
  edited(show: string) { return this.sessionKept.has(show); }
  // A name given now ("who's on today"): it goes on the versions kept this session without one
  async stamp(by: string) {
    for (const id of this.mine) await editVersion(id, (m) => (m.by ? m : { ...m, by })).catch(() => undefined);
    await this.refresh();
  }
  // Make a version the normal one ("Normal Sunday"): pinned, named, the start compares with it
  async setNormal(id: string, label: string) {
    const m = await setNormal(this.openShow(), id, label).catch(() => undefined);
    await this.refresh();
    return m;
  }

  // A step was made in a show: `before` is its text before the change
  stepped(show: string, before: string) {
    const now = Date.now();
    this.touch(now);
    if (!this.sessionKept.has(show)) { this.sessionKept.add(show); this.lastAt.set(show, now); void this.keep(show, before, 'session'); return; }
    if (now - (this.lastAt.get(show) ?? 0) >= EVERY_MS) { this.lastAt.set(show, now); void this.keep(show, before, 'timed'); }
  }

  // Keep this text of a show as a version (in the background, one after the other)
  keep(show: string, text: string, why: VersionWhy, label?: string, pinned = false): Promise<VersionMeta | undefined> {
    const run = async () => {
      let name = '', cues = 0, fixtures = 0;
      try { const s = JSON.parse(text); name = s.meta?.name ?? ''; fixtures = s.fixtures?.length ?? 0; cues = (s.cueLists ?? []).reduce((n: number, l: { cues: unknown[] }) => n + l.cues.length, 0); } catch { return undefined; }
      const by = this.opts.who?.() || '';
      const meta = { id: `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, show, at: new Date().toISOString(), why, label, name, cues, fixtures, sum: hashText(text), ...(pinned ? { pinned: true as const } : {}), ...(by ? { by } : {}) };
      let m: VersionMeta | undefined;
      try { m = await putVersion(meta, text); }
      catch (e) {
        // (full: the oldest automatic versions go, and it's tried once more; said either way, R38-5)
        const dropped = await makeRoom().catch(() => 0);
        if (dropped) m = await putVersion(meta, text).catch(() => undefined);
        if (m) ui.toast(`The browser's storage was full: ${dropped} of the oldest automatic versions went to make room`, 6000);
        else {
          console.warn('LuxDMX: a version of the show could not be kept', e);
          this.failed++;
          // (the ones asked for (by hand, before going back, the house version) are said where they were asked)
          if (!this.failSaid && ['session', 'timed', 'renumber'].includes(why)) { this.failSaid = true; ui.warn("Versions of the show can't be kept now: the browser's storage is full. Back up all shows (Shows) and free some space there.", 15000); }
        }
      }
      if (m) { this.failed = 0; if (m.id === meta.id) this.mine.push(m.id); }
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
    if (show === this.openShow()) { this.list = l; this.listed?.(show, l); }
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
