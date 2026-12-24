// Two senders on one box (R32-1). Two laptops on the same box fight: the box merges them (HTP: the
// house look stays under the guest's, the house Blackout does nothing) or the newest frame wins (the
// lights flicker between the two shows), and neither screen said a word.
//
// What this app can see is only this browser: every window and tab of the app here says, about once
// a second, which boxes it sends to right now (a channel of the browser's own, nothing on the
// network). Another one sending to a box of ours is said, with a way out: hand the box over, or ask
// that window to. Another laptop, or another browser on this one, isn't seen: the box knows how many
// send to it, but its bridge page doesn't pass that on yet (firmware, GUIDE "Two computers, one box").
export const SENDERS_CHANNEL = 'luxdmx-senders';
export const BEAT_MS = 1000;          // said this often while sending
export const GONE_MS = 3500;          // not heard from for this long: it stopped (closed, crashed, asleep)

export interface OtherSender { tab: string; show: string; hosts: string[]; at: number }
type Msg = { tab: string; show?: string; hosts?: string[]; letGo?: string; from?: string };

export class Senders {
  // the other windows of this browser sending to a box now (any box)
  others = $state.raw<OtherSender[]>([]);
  private ch: BroadcastChannel | null = null;
  private heard = new Map<string, OtherSender>();
  private saidAt = -1e9;
  private said = '';
  constructor(private tab: string, private letGo: (from: OtherSender | undefined) => void) {}

  start() {
    try {
      this.ch = new BroadcastChannel(SENDERS_CHANNEL);
      this.ch.onmessage = (e) => this.take(e.data as Msg);
    } catch { /* no BroadcastChannel: nothing to see */ }
    if (typeof addEventListener !== 'undefined') addEventListener('pagehide', () => this.say([], ''));
  }
  // Each frame of the app: the boxes this window sends to now ([] when it sends nothing).
  tick(now: number, hosts: string[], show: string) {
    const key = hosts.join(' ');
    // (at once when it changes, a beat while it lasts, once more when it ends)
    if (key !== this.said || (hosts.length && now - this.saidAt >= BEAT_MS)) { this.say(hosts, show); this.saidAt = now; }
    let gone = false;
    for (const [t, o] of this.heard) if (now - o.at > GONE_MS) { this.heard.delete(t); gone = true; }
    if (gone) this.refresh();
  }
  // the other windows sending to one of these boxes
  on(hosts: string[]): OtherSender[] { return this.others.filter((o) => o.hosts.some((h) => hosts.includes(h))); }
  // ask another window to hand the box over (it says so on its screen)
  askToLetGo(tab: string) { try { this.ch?.postMessage({ tab: this.tab, letGo: tab } satisfies Msg); } catch { /* closed */ } }

  private say(hosts: string[], show: string) {
    this.said = hosts.join(' ');
    try { this.ch?.postMessage({ tab: this.tab, hosts, show } satisfies Msg); } catch { /* closed */ }
  }
  private take(m: Msg) {
    if (!m || typeof m.tab !== 'string' || m.tab === this.tab) return;
    if (m.letGo !== undefined) { if (m.letGo === this.tab) this.letGo(this.heard.get(m.tab)); return; }
    if (!Array.isArray(m.hosts)) return;
    const hosts = m.hosts.filter((h): h is string => typeof h === 'string');
    if (hosts.length) this.heard.set(m.tab, { tab: m.tab, show: typeof m.show === 'string' ? m.show : '', hosts, at: performance.now() });
    else if (!this.heard.delete(m.tab)) return;
    this.refresh();
  }
  private refresh() {
    const next = [...this.heard.values()];
    // (the same list again: no new array, nothing on screen redrawn for a beat)
    if (next.length === this.others.length && next.every((o, i) => o.tab === this.others[i]?.tab && o.show === this.others[i].show && o.hosts.join() === this.others[i].hosts.join())) return;
    this.others = next;
  }
}
