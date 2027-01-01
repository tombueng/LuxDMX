// Talking to LuxDMX boxes. A browser can't send Art-Net (no UDP), and this page is https while
// the box is plain http, so it can't open the box's WebSocket either. Instead every box gets a
// small popup from its own origin (/bridge) that does the talking; we postMessage to it.
// See DESIGN.md, "Talking to LuxDMX".

import type { RdmReply, RdmRequest } from '../rdm/types';
import type { PortInfo } from '../model/ledCurve';
import { BOX_ID, BOX_INFO, BOX_NAME } from '../store/kept';
import { originOf } from '../model/host';

import { cut, dmxMessage, due, prioOf, yieldOf, type Sent } from './wire';

// silent: the popup opened but nothing answered for a while (wrong address, or a box whose
// firmware has no /bridge yet). It keeps trying.
// reconnecting: the popup is there, its socket to the box dropped (Wi-Fi); it reconnects by itself.
// ('badaddress': an address the browser can't open as written, R37-5)
export type BridgeState = 'closed' | 'opening' | 'asking' | 'ready' | 'denied' | 'blocked' | 'silent' | 'reconnecting' | 'badaddress';

export interface BoxOutput { en: boolean; uni: number }

// A live box page says something at least every second (its stats). Quiet this long: ask it (a
// hello); not answered after two of those, PROBE_MS apart: it's lost.
export const QUIET_MS = 3000, PROBE_MS = 1500;

// A box's pixel ports as its bridge page says them (only the well-formed ones)
export const portsOf = (v: unknown): PortInfo[] => (Array.isArray(v) ? v : []).filter((q): q is PortInfo => !!q && typeof q === 'object'
  && ['uni', 'start', 'count', 'bright', 'gamma', 'maxMa', 'mAPerCh', 'quiesMa'].every((k) => Number.isFinite((q as Record<string, unknown>)[k])));

export class Bridge {
  state: BridgeState = 'closed';
  outputs: BoxOutput[] = [];
  pixels: number[] = [];      // the universes its pixel ports listen on
  ports: PortInfo[] = [];     // and how each drives its LEDs (a box older than this doesn't say)
  name = '';
  // R44-A: which box this is, whatever its address and name (its factory MAC as 12 hex digits, from
  // newer firmware; '' when its page doesn't say). Kept from the last time like the name.
  boxId = '';
  idWas = '';          // R50-1: the id this address had before, when another box answered there now (read once)
  ip = '';             // the box's own address (what a phone can reach when the name doesn't resolve there)
  fps = 0;
  drops = 0;
  reconnAt = 0;        // when it went to reconnecting (Date.now())
  lostAt = 0;          // when it stopped getting through, after having been live (0: it hasn't)
  // this one box only (R43-4, app.svelte.ts boxScope): handed over (nothing goes to it) or blind
  // (it gets the look it had, `heldLook`), while the other boxes go on. The page sends to it then,
  // not the output thread (output/host.svelte.ts).
  held: '' | 'handed' | 'blind' = '';
  heldLook: Map<number, Uint8Array> | null = null;
  backAt = 0;          // when it came back after that (the red bar turns green for a while: see ConnectionBanner)
  // The last few seconds as its page counted them: frames sent a second, and frames it had to
  // replace because the box hadn't answered the one before. A link that's connected but slow or
  // stalled (venue Wi-Fi) looked perfectly healthy while the lights got a look every few seconds.
  recent: { fps: number; drops: number }[] = [];
  readonly origin: string;
  // messages other pages on this box sent (a phone used as a remote, see remote/host.svelte.ts)
  onRelay: ((d: unknown) => void) | null = null;
  private win: Window | null = null;
  private hello: ReturnType<typeof setInterval> | undefined;
  protected sent: Sent = new Map();
  protected usesWindow = true;     // a popup that may be closed (LuxDMX Link isn't one)
  // RDM: asked of the box's own RDM controller through its page, answered by id (rdm/types.ts)
  protected rdmWaiting = new Map<number, { done: (r: RdmReply) => void; timer: ReturnType<typeof setTimeout> }>();
  protected rdmNext = 1;
  rdmSilent = 0;                   // requests nobody answered in a row (an older bridge page: no RDM)
  // when its page last said anything (performance.now()), and the hellos asked since without an answer
  heardAt = 0;
  private probedAt = 0;
  private probes = 0;
  // R42-1: why it went quiet. asleep: its page stopped answering at all (on a tablet the box page is
  // a tab, and a tab off screen is stopped: the lights hold or go dark, and "trying again by itself"
  // never comes true). Not asleep while reconnecting: the page said its socket to the box dropped.
  asleep = false;
  // What its page says about itself, where its firmware says it (an older bridge page doesn't: null).
  // hidden: the box page isn't on screen (a tab in the background, a minimised window).
  pageHidden: boolean | null = null;
  // R63-2: how many computers send to the box now, as the box counts them (every IP and protocol
  // that sent a frame in the last 5 s: this laptop too while it sends), and whether it says they
  // fight (1) or merge (2). null: its page doesn't pass that on (older firmware).
  senders: number | null = null;
  srcStatus = 0;
  // the gaps between its stats (it says them every second; a page in the background gets its timers
  // held back to one a minute, or stopped): the last few, in ms
  gaps: number[] = [];
  private statsAt = 0;
  // one more each time a page of the box says it's ready: a new one (its window reloaded) has none of
  // the old one's channel, the output thread is offered a new one (output/host.svelte.ts)
  page = 0;

  constructor(readonly host: string, private changed: () => void) {
    // (as the browser writes it: lower case, no :80. A name typed in capitals never matched the
    // replies' origin; a leading-zero address kept from before opens nothing, open() says so)
    this.origin = originOf(host) || 'http://' + host;
    // its name from the last time (a tablet switched on again says "the bar's box", not an address)
    this.name = BOX_NAME.of(host).get();
    this.boxId = BOX_ID.of(host).get();
  }

  // Must run from a click: browsers only allow popups from user gestures.
  open() {
    // Not 'noopener': the bridge needs window.opener to know who is talking to it.
    if (!originOf(this.host)) { this.set('badaddress'); return; }
    // (never an uncaught error from a click: an address the browser refuses is said, R37-5)
    try { this.win = window.open(this.origin + '/bridge', 'luxdmx-' + this.host, 'width=440,height=320'); }
    catch { this.win = null; this.set('badaddress'); return; }
    if (!this.win) { this.set('blocked'); return; }
    this.set('opening');
    const since = performance.now();
    clearInterval(this.hello);
    this.hello = setInterval(() => {   // the popup takes a moment to load: say hello until it answers
      if (!this.win || this.win.closed) { clearInterval(this.hello); this.set('closed'); return; }
      if (this.state === 'ready' || this.state === 'denied') { clearInterval(this.hello); return; }
      if (this.state === 'opening' && performance.now() - since > 8000) this.set('silent');
      this.win.postMessage({ luxdmx: 1, type: 'hello' }, this.origin);
    }, 400);
  }

  close() { this.win?.close(); this.win = null; this.set('closed'); }

  // The output thread's channel to the popup (output/host.svelte.ts), offered once it's ready: frames
  // then go from the thread straight to the box's page, whatever this page is busy with. The popup
  // says it took it; one from older firmware doesn't answer, and this page goes on sending to it.
  portTaken = false;
  offerPort(port: MessagePort): boolean {
    if (!this.usesWindow || this.state !== 'ready' || !this.win || this.win.closed) return false;
    this.portTaken = false;
    try { this.win.postMessage({ luxdmx: 1, type: 'port' }, this.origin, [port]); return true; } catch { return false; }
  }
  // The page is going: the last look (fog and the machines off), and nothing from the thread's
  // channel after it (a frame the thread sent a moment before mustn't come after the safe look).
  sendFinal(frames: Map<number, Uint8Array>, now = performance.now()) {
    if (this.portTaken && this.state === 'ready' && this.win && !this.win.closed) {
      this.win.postMessage({ luxdmx: 1, type: 'bye', frames: [...frames].filter(([u]) => this.wants(u) && yieldOf(u) !== 1).map(([uni, data]) => ({ uni, prio: prioOf(uni), data: cut(uni, data)! })) }, this.origin);
      return;
    }
    for (const [uni, data] of frames) this.send(uni, data, now);
  }

  // Messages from our popup only (checked by the caller against source and origin).
  handle(m: any) {
    this.heardAt = performance.now(); this.probes = 0; this.asleep = false;
    if (typeof m.hidden === 'boolean') this.pageHidden = m.hidden;
    switch (m.type) {
      case 'asking': this.set('asking'); break;
      case 'ready':
        this.outputs = m.outputs ?? []; this.pixels = Array.isArray(m.pixels) ? m.pixels.filter(Number.isInteger) : []; this.ports = portsOf(m.pixelPorts); this.name = m.name ?? ''; this.ip = typeof m.ip === 'string' ? m.ip : ''; this.sent.clear(); this.adopting = false;
        // (an older box page says no boxId, or ''; then the last one known stays, it's still that box's)
        // R50-1: another id than the one kept for this address is another box (a friend's box at the
        // same IP), never taken silently for the old one: `idWas` says it once (app.boxUp)
        { const id = boxIdOf(m.boxId); if (id) { if (this.boxId && this.boxId !== id) this.idWas = this.boxId; this.boxId = id; BOX_ID.of(this.host).set(id); } }
        // kept for this tab: a popup taken back after a reload doesn't say it again
        BOX_INFO.of(this.host).set({ outputs: this.outputs, pixels: this.pixels, ports: this.ports, name: this.name, ip: this.ip });
        if (this.name) BOX_NAME.of(this.host).set(this.name);
        // (a page that says ready is a fresh one: it has had nothing yet)
        this.page++; this.sent.clear(); this.portTaken = false;
        this.set('ready'); break;
      case 'denied': this.adopting = false; this.set('denied'); break;
      case 'status':
        if (this.adopting && m.ws === 'open') { this.adopting = false; this.set('ready'); }
        else if (m.ws === 'open' && this.state === 'reconnecting') this.set('ready');
        else if (m.ws === 'closed') { this.senders = null; this.srcStatus = 0; this.set(this.win?.closed ? 'closed' : 'reconnecting'); }
        break;
      case 'stats': {
        const t = this.heardAt;
        if (this.statsAt) this.gaps = [...this.gaps.slice(-3), t - this.statsAt];
        this.statsAt = t;
      }
        this.fps = m.fps; this.drops = m.drops; this.recent = [...this.recent.slice(-4), { fps: m.fps, drops: m.drops }];
        // R44-A: newer box pages say it themselves (nothing answered for 3 s, and since when); an older
        // one doesn't, and the stall is inferred from the frames as before
        this.saysStall = typeof m.stalled === 'boolean' ? m.stalled : null;
        if (Number.isInteger(m.reconnects)) this.reconnects = m.reconnects;
        if (this.saysStall !== null) this.stalledAt = this.saysStall ? (Number.isFinite(m.since) && m.since > 0 ? m.since : this.stalledAt || Date.now()) : 0;
        else { const st = this.slow === 'stalled'; if (st && !this.stalledAt) this.stalledAt = Date.now(); else if (!st) this.stalledAt = 0; }
        this.changed(); break;
      case 'relay': this.onRelay?.(m.data); break;
      case 'senders': {
        const n = Number.isInteger(m.n) && m.n >= 0 && m.n < 256 ? m.n : null, st = m.status === 1 || m.status === 2 ? m.status : 0;
        if (n !== this.senders || st !== this.srcStatus) { this.senders = n; this.srcStatus = st; this.changed(); }
        break;
      }
      case 'visibility': this.changed(); break;
      case 'port': if (m.ok) { this.portTaken = true; this.changed(); } break;
      case 'rdm': this.rdmAnswer(m); break;
    }
  }

  owns(e: MessageEvent) { return e.origin === this.origin && e.source === this.win; }

  // This page was reloaded while the box's popup stayed open: the popup still talks to us (it is
  // live, so the user allowed us) and sends its stats every second. Take it back, no click needed:
  // say hello, and it's ours once it answers like a live bridge does (with its socket's status).
  private adopting = false;
  adopt(src: Window) {
    if (this.adopting || (this.win && !this.win.closed && this.state === 'ready')) return;
    this.win = src;
    this.adopting = true;
    this.sent.clear();
    try {
      const info = BOX_INFO.of(this.host).get() as { outputs?: BoxOutput[]; pixels?: unknown; ports?: unknown; name?: string; ip?: string } | null;
      if (info) { this.outputs = info.outputs ?? []; this.pixels = Array.isArray(info.pixels) ? info.pixels : []; this.ports = portsOf(info.ports); this.name = info.name ?? ''; this.ip = info.ip ?? ''; }
    } catch { /* it sends everything until it says otherwise */ }
    this.set('opening');
    src.postMessage({ luxdmx: 1, type: 'hello' }, this.origin);
  }

  // Does this box play `uni`, on a DMX output or a pixel port? A box that didn't say (an older
  // bridge) gets everything; one that says only its outputs (too old to name its pixel ports) gets
  // those: sending every pixel universe to every box slows down what it really plays.
  wants(uni: number) { return this.outputs.length === 0 || this.outputs.some((o) => o.en && o.uni === uni) || this.pixels.includes(uni); }
  // whether a universe reaches something real through it (a winch there is held until armed): what it plays
  reaches(uni: number) { return this.wants(uni); }

  // 'stalled': nothing gets through. Its page sends the next frame without an answer only after 2 s
  // (bridge.html ACK_WAIT), so a box that doesn't answer at all shows as under one frame a second
  // with frames waiting (a still look alone sends about 4 a second for each universe, answered);
  // R43-3: it was "answers slowly, about 1 look a second" while nothing reached the box. 'slow': it had more to send
  // than the box took (frames replaced) and got under 10 through a second, or under 2 at all. Only
  // while connected, and only from what its page has said lately.
  get slow(): '' | 'slow' | 'stalled' {
    // (not from its first second: the page warming up said "hardly answers" right after connecting)
    // (the page knows: a stall it says is one from its first second on, also while its new socket
    // opens, and none it doesn't say is no stall; slow still comes from the frames)
    if (this.saysStall && (this.state === 'ready' || this.state === 'reconnecting')) return 'stalled';
    if (this.state !== 'ready') return '';
    if (this.recent.length < 4) return '';
    const r = this.recent.slice(-3), fps = r.reduce((n, x) => n + x.fps, 0) / 3, drops = r.reduce((n, x) => n + x.drops, 0);
    // (only with frames it had to skip: an idle show sends next to nothing and is fine, it was said
    // to be "answering slowly")
    if (drops < 3) return '';
    // (over four reports: a box that never answers gets one frame every 2 s, 1-0-1-0, a slow one
    // answering once a second 1-1-1-1)
    const four = this.recent.slice(-4).reduce((n, x) => n + x.fps, 0) / 4;
    return four < 0.75 && this.saysStall === null ? 'stalled' : fps < 10 ? 'slow' : '';
  }
  // what its page said of a stall at its last report (null: an older page, it doesn't say)
  saysStall: boolean | null = null;
  // sockets its page opened again since it loaded (newer firmware; 0 when it doesn't say)
  reconnects = 0;
  // since when nothing has got through (Date.now(), 0: it does), from its page's reports
  stalledAt = 0;
  // Its page is in the background, slowed or about to be stopped (R42-1): it said so (newer firmware),
  // or its once-a-second stats came over 2.5 s apart twice running while it's still connected
  get backgrounded(): boolean {
    if (this.state !== 'ready') return false;
    if (this.pageHidden !== null) return this.pageHidden;
    const g = this.gaps.slice(-2);
    return g.length === 2 && g.every((x) => x > 2500);
  }
  get sentRate() { const r = this.recent.slice(-3); return r.length ? r.reduce((n, x) => n + x.fps, 0) / r.length : 0; }

  // Its window closed (the popup shut by hand): said at once, whoever sends to it (this page or the
  // output thread), so the red bar comes up. Called every frame.
  // And its page gone quiet while live (it says its stats every second): reloaded (F5 in it, and the
  // "socket closed" it says on the way out didn't always get here: it waited for a hello and took
  // nothing, while this said "connected" and sent into nowhere), crashed or hanging. A hello finds
  // out: a live page answers at once with its status (in the background its timers are held back,
  // not its messages), a reloaded one says ready (or asks to be allowed again). Two unanswered: lost,
  // the red bar, and the hellos go on (set below) until it's back.
  watch(now = performance.now()) {
    if (!this.usesWindow) return;
    if ((this.state === 'ready' || this.state === 'reconnecting') && (!this.win || this.win.closed)) { this.set('closed'); return; }
    if (this.state !== 'ready' || !this.win || now - this.heardAt < QUIET_MS || now - this.probedAt < PROBE_MS) return;
    if (this.probes >= 2) { this.asleep = true; this.set('reconnecting'); return; }
    this.probes++; this.probedAt = now;
    this.win.postMessage({ luxdmx: 1, type: 'hello' }, this.origin);
  }
  // only what changed, plus a heartbeat so the box keeps the source (wire.ts)
  send(uni: number, data: Uint8Array, now = performance.now()) {
    if (this.state !== 'ready' || !this.win || this.win.closed) { this.watch(); return; }
    if (this.wants(uni) && due(this.sent, uni, data, now)) this.win.postMessage(dmxMessage(uni, data), this.origin);
  }

  // RDM through the box (rdm/rig.svelte.ts): what the page asks, answered within `wait` ms (a box
  // without RDM in its bridge page never answers: 'timeout')
  rdm(req: RdmRequest, wait = 6000): Promise<RdmReply> {
    if (this.state !== 'ready' || !this.win || this.win.closed) return Promise.resolve({ ok: false, error: 'unreachable' });
    return this.rdmAsk(req, wait, (id) => this.win!.postMessage({ luxdmx: 1, type: 'rdm', id, ...req }, this.origin));
  }
  protected rdmAsk(req: RdmRequest, wait: number, send: (id: number) => void): Promise<RdmReply> {
    const id = this.rdmNext++;
    return new Promise((done) => {
      const timer = setTimeout(() => { this.rdmWaiting.delete(id); this.rdmSilent++; done({ ok: false, error: 'timeout' }); }, wait);
      this.rdmWaiting.set(id, { done, timer });
      try { send(id); } catch { clearTimeout(timer); this.rdmWaiting.delete(id); done({ ok: false, error: 'unreachable' }); }
    });
  }
  protected rdmAnswer(m: { id?: number; ok?: boolean; status?: number; data?: unknown; error?: string; nack?: number }) {
    const w = typeof m.id === 'number' ? this.rdmWaiting.get(m.id) : undefined;
    if (!w) return;
    clearTimeout(w.timer); this.rdmWaiting.delete(m.id!); this.rdmSilent = 0;
    w.done({ ok: !!m.ok, ...(m.status !== undefined ? { status: m.status } : {}), ...(m.data !== undefined ? { data: m.data } : {}), ...(m.error ? { error: m.error } : {}), ...(typeof m.nack === 'number' ? { nack: m.nack } : {}) });
  }

  // A message for the other pages on this box; the box passes it on and never reads it.
  relay(d: unknown) {
    if (this.state === 'ready' && this.win && !this.win.closed) this.win.postMessage({ luxdmx: 1, type: 'relay', data: d }, this.origin);
  }

  protected set(s: BridgeState) {
    if (s !== 'ready') this.portTaken = false;
    if (this.state === 'ready' && s !== 'ready') this.lostAt = Date.now();
    else if (s === 'ready') { if (this.lostAt) this.backAt = Date.now(); this.lostAt = 0; }
    if (s !== 'ready') {
      this.recent = []; this.gaps = []; this.statsAt = 0;
      // (newer firmware drops a stalled socket and opens a new one at once: that blip is the same
      // stall going on, not a box lost and back, R44-A)
      if (s !== 'reconnecting' || !this.saysStall) { this.stalledAt = 0; this.saysStall = null; }
    }
    if (s !== 'reconnecting') this.asleep = false;
    else { this.heardAt = performance.now(); this.probes = 0; }
    if (s === 'reconnecting' && this.state !== 'reconnecting') this.reconnAt = Date.now();
    this.state = s; this.changed();
    // reconnecting: its window may say it's closed only after its socket did; look again
    clearInterval(this.recheck);
    // (and a hello every second: a popup that was reloaded (F5 in it) waits for one, and stayed
    // waiting while this said "trying again" for ever; a live one only answers with its status)
    if (s === 'reconnecting' && this.usesWindow) this.recheck = setInterval(() => {
      if (this.state !== 'reconnecting') clearInterval(this.recheck);
      else if (!this.win || this.win.closed) this.set('closed');
      else this.win.postMessage({ luxdmx: 1, type: 'hello' }, this.origin);
    }, 1000);
  }
  private recheck: ReturnType<typeof setInterval> | undefined;
}

// One listener for all bridges.
// `ready`: the show is loaded (until then the boxes aren't known, and nothing is taken or closed).
export function listen(bridges: () => Bridge[], ready: () => boolean = () => true) {
  const unclaimed = new Map<string, number>();      // origin -> when an unknown live popup first spoke
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (!m || m.luxdmx !== 1) return;
    for (const b of bridges()) if (b.owns(e)) { b.handle(m); return; }
    if (m.type !== 'stats' || !e.source || !/^http:/.test(e.origin) || !ready()) return;
    const b = bridges().find((x) => e.origin === x.origin);
    if (b) { unclaimed.delete(e.origin); if (b.state !== 'ready') b.adopt(e.source as Window); return; }
    // A live popup of ours for a box that's no longer in the show (removed before it was taken
    // back): close it, so it doesn't keep the box's output for this page. Only once nobody has
    // claimed it for a few seconds.
    const since = unclaimed.get(e.origin) ?? Date.now();
    unclaimed.set(e.origin, since);
    if (Date.now() - since < 4000) return;
    unclaimed.delete(e.origin);
    try { (e.source as Window).close(); } catch { /* not ours to close */ }
  });
}

// a box's id as its page says it (R44-A): 12 hex digits, lower case; anything else is no id
export function boxIdOf(v: unknown): string {
  return typeof v === 'string' && /^[0-9a-f]{12}$/i.test(v) ? v.toLowerCase() : '';
}
