// Handing over between volunteers, the rota (R38-8): five people take turns at one booth laptop, and the one on
// this Sunday wants to know what last week's person changed. The show's normal version ("Normal
// Sunday": the one made the normal one in Versions, or else guest mode's house version) is compared
// with the show as it is, and the start says it: "14 changes since "Normal Sunday" (Sun 21 Dec, by
// Anna)", with What changed and Back to Normal Sunday (Live's bar, Shows, Versions).
// Who's on today: an optional name, asked once a session in a quiet toast (only where it helps: a show
// with a normal version, or versions that already carry names), or typed in Versions. It goes on the
// versions kept while it's set (VersionMeta.by), and is forgotten after 12 hours of nothing, so the
// next Sunday's person isn't taken for last week's.
import type { app as theApp } from '../app.svelte';
import { EDITED_BY, WHO_ON } from '../store/kept';
import { normalOf, readVersion } from '../store/versions';
import { compareShows } from '../model/compare';
import { parseShow } from '../model/format';
import type { Show } from '../model/types';
import { ui } from '../ui/ui.svelte';
import { IDLE_MS } from './versions.svelte';

type App = typeof theApp;
export interface Since { id: string; label: string; at: string; by?: string; count: number; names: string[] }

export class Rota {
  name = $state('');
  since = $state.raw<Since | null>(null);
  hidden = $state('');                    // the normal version whose bar Got it put away (this session)
  private asked = false;
  private savedAt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private looking = 0;
  constructor(private app: App) {
    const w = WHO_ON.get();
    if (w && Date.now() - w.at < IDLE_MS) { this.name = w.name.slice(0, 40); this.savedAt = w.at; }
  }
  // Somebody touched the page: the name stays fresh (written at most once a minute)
  touch(now = Date.now()) {
    if (this.name && now - this.savedAt > 60_000) { this.savedAt = now; WHO_ON.set({ name: this.name, at: now }); }
  }
  // A new session (12 hours of nothing, versions.touch): the name and the questions start over
  newSession() { this.name = ''; WHO_ON.set(null); this.asked = false; this.hidden = ''; }
  set(name: string): Promise<void> {
    const n = name.trim().slice(0, 40);
    this.name = n; this.asked = true;
    this.savedAt = Date.now();
    WHO_ON.set(n ? { name: n, at: this.savedAt } : null);
    // (changed something already this session: that was them)
    if (n && this.app.versions.edited(this.app.showId)) { this.note(true); void this.look(); }
    return n ? this.app.versions.stamp(n) : Promise.resolve();
  }
  async ask() {
    const n = await ui.ask("Who's on today?", this.name, { label: 'Your name', ok: 'OK', empty: true, body: 'It goes on the versions kept while you work, so the next person sees who changed what. Optional: leave it empty and nothing is said.' });
    if (n !== null) { void this.set(n); if (n.trim()) ui.toast(`Thanks, ${n.trim()}: the versions kept today say it was you`, 4000); }
  }
  // After a change: once a session, gently, where names help (a normal version, or names already)
  maybeAsk() {
    const app = this.app;
    if (this.asked || this.name || app.locked || app.guest.on) return;
    const l = app.versions.list;
    if (!normalOf(l) && !l.some((v) => v.by)) return;
    this.asked = true;
    ui.toast("Who's on today? A name goes on today's versions, so the next person knows who changed what (optional).", 9000, { label: 'Say who…', run: () => void this.ask() });
  }
  // The show changed: who did it noted (at most every ten minutes a name), the count again in a moment
  changed() {
    clearTimeout(this.timer); this.timer = setTimeout(() => void this.look(), 1500);
    this.note();
  }
  private note(force = false) {
    if (!this.name) return;
    const k = EDITED_BY.of(this.app.showId), l = k.get(), now = new Date(), was = l.find((x) => x.name === this.name);
    if (was && !force && now.getTime() - Date.parse(was.at) < 600_000) return;
    k.set([...l.filter((x) => x.name !== this.name), { name: this.name, at: now.toISOString() }].slice(-12));
  }
  // How much the show differs from its normal version
  async look() {
    const app = this.app, show = app.showId, n = ++this.looking;
    const v = normalOf(app.versions.list);
    if (!v || !app.lastSnap) { this.since = null; return; }
    let count = 0;
    try {
      const text = await readVersion(v.id);
      if (!text) { if (n === this.looking) this.since = null; return; }
      count = compareShows(parseShow(text), JSON.parse(app.lastSnap) as Show).changes.length;
    } catch { if (n === this.looking) this.since = null; return; }
    if (n !== this.looking || show !== app.showId) return;
    // (who changed it since: the names on the versions kept after it, and today's person once they've changed something)
    const names = [...new Set([...app.versions.list.filter((x) => x.at > v.at && x.by).map((x) => ({ name: x.by!, at: x.at })), ...EDITED_BY.of(show).get().filter((x) => x.at > v.at)].sort((a, b) => a.at.localeCompare(b.at)).map((x) => x.name))];
    this.since = { id: v.id, label: v.label || 'the normal version', at: v.at, by: v.by, count, names };
  }
}

// "Anna", "Anna and Ben", "Anna, Ben and Carla"
export const namesSaid = (l: string[]) => (l.length < 2 ? l[0] ?? '' : `${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`);
