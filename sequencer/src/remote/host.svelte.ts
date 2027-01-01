// A phone as a remote, the laptop's side (GUIDE.md, "A phone as a remote"; the wire format is in
// DESIGN.md). The phone opens the box's own /remote page, no app and no popup. It and this app
// talk through the box, which passes the messages on and never reads them. The phone gets what
// each live control looks like (widgetFace) and sends presses back: the show never leaves here,
// and the phone can only play, like a locked page.
//
// Holding is safe by design: a held button (flash, fog, blinder) stays held only while the phone
// keeps saying so, a few times a second. A phone that goes quiet (locked screen, out of Wi-Fi,
// page closed) lets go of everything within HOLD_MS.
import type { CueList, Page, Widget } from '../model/types';
import type { Bridge } from '../output/bridge';
import { levelOf, lookColor, wholeLook } from '../engine/cuelook';
import { cueNum, cueNumber } from '../model/cuenum';
import { sceneAt } from '../model/scenes';
import { EFFECT_MAP, paramsOf, runEffect } from '../engine/effects';
import { SONG_STILL, holdsWhilePressed, widgetFace, type Face } from '../ui/widgetFace';
import type { app as theApp } from '../app.svelte';
import { REMOTE_CODE, REMOTE_KEEP, REMOTE_TAB } from '../store/kept';
import { phoneBlackout, phoneMay, phoneTempo, rulesOf, type PhoneRules } from './phoneRules';
import { inWords, validEntry } from '../model/schedule';
import { actionShort } from '../model/actions';
import { isKinetic } from '../model/safety';
import { cueMarkOf } from '../ui/risk';

type App = typeof theApp;

// (store/kept.ts: on in this tab survives its reload, not a copy of it; the code survives closing
// the tab for a while, so phones can come back; "keep it on": on with the same code after a restart
// too, the pastor's phone every Sunday)
const CODE_KEEP_MS = 12 * 3600 * 1000;
const hasLocks = () => typeof navigator !== 'undefined' && !!(navigator as unknown as { locks?: LockManager }).locks?.request;
const STATE_MS = 200;              // state updates at most this often
const PRESS_MS = 80;               // after a press a bit sooner, but never closer than this
const BEAT_MS = 2000;              // and at least this often (the phone's "still there")
const LAYOUT_CHECK_MS = 1000;      // how often the layout is looked at for changes (it rarely does)
const LAYOUT_MS = 10000;           // the layout again now and then: a phone that missed a part catches up
export const HOLD_MS = 1500;       // a held button without word from its phone lets go after this
const GONE_MS = 5000;              // a phone not heard from for this long is gone
const RELAY_S = 0.04;              // a phone's message on its way here (Wi-Fi, the box, its bridge page): about this
// bytes of JSON per message: one TCP segment (~1.4 KB) with room to spare; the box takes up to 4 KB
// in pieces too, but a small message lost costs less
export const BUDGET = 1200;
const OUT_GAP_MS = 22;             // at most one message this often: a phone's queue on the box is 4 deep (and the box takes 50/s)
const MAX_PAGES = 24;              // pages a phone gets (the layout message stays small)
// Someone guessing the code (R32-13): the box passes every phone's message to the laptop, wrong codes
// too, so they're counted here. Different codes, not messages: a phone on an old code, or on another
// laptop's remote at the same box, says one code again and again.
export const GUESS_WINDOW_MS = 10 * 60_000;
export const GUESSES_PER_PHONE = 5;        // this many different wrong codes: that phone is ignored from now on
export const GUESSES_ALL = 12;             // from all phones together (a new phone id per try): no new phones for a while
export const SHUT_MS = 60_000;             // the first "no new phones" spell, twice as long each time after (at most 30 min)

// remote -> host
const FROM_PHONE = new Set(['hello', 'down', 'up', 'tap', 'alive', 'fader', 'burst', 'go', 'back', 'bo', 'bpm', 'bye']);

// What doesn't change while playing (sent with the layout) and what does (sent as state).
// (No effect parameters: a level fader moving them would redraw the phone's page under the finger;
// an effect gets a few colours of what it does instead.)
export type StaticFace = Pick<Face, 'id' | 'type' | 'label' | 'color' | 'glyph' | 'wide' | 'holds' | 'missing' | 'risk'> & { burst?: number; swatch?: string[]; num?: number; tap?: 1 };
export type DynamicFace = [on: 0 | 1, sub: string, bar: number, fader: number, faderText: string];

export interface PhoneInfo { rid: string; dev: string; since: number; last: string; mine?: boolean }
interface Phone extends PhoneInfo { at: number; bridge: Bridge; page: string; n: number }
type Out = { m: Record<string, unknown>; via: Bridge[]; view: string };
// What one kind of phone is sent (R61-4): all phones alike as before ('all'), or, with guest rules
// and a phone marked as the host's own, the host's phones and the guests each their own layout and
// state, addressed to each phone (`to`: the box's page drops what isn't for it).
interface View { layoutKey: string; layoutAt: number; v: number; stateKey: string; stateAt: number }
const newView = (): View => ({ layoutKey: '', layoutAt: -1e9, v: 0, stateKey: '', stateAt: -1e9 });
// the tile for the timetable's moment (R61-10), on the first page of a phone that isn't a guest's
export const COUNT_TILE = '__count';
// the party's feel as it was when the remote came on (R61-3: Put back what phones changed)
export interface Feel { bpm: number; fxSpeed: number; fxSize: number; haze: number; hazeOn: boolean; mood: '' | 'calm' | 'big' }

const enc = new TextEncoder();
const bytes = (m: unknown) => enc.encode(JSON.stringify(m)).length;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const newCode = (not = '') => { let c = not; while (c === not) c = String(1000 + Math.floor(Math.random() * 9000)); return c; };

export class RemoteHost {
  on = $state(false);
  code = $state('');
  keep = $state(false);
  private others: BroadcastChannel | undefined;   // other tabs: one remote per code, not two answering it
  phones = $state(0);
  list = $state.raw<PhoneInfo[]>([]);          // who's connected, for the dialog
  waiting = -1e9;                              // when a phone last asked while this was off (ms)
  onJoin: ((p: PhoneInfo, n: number) => void) | null = null;
  onWaiting: (() => void) | null = null;
  onSaid: ((text: string) => void) | null = null;          // a phone did something the laptop should say (Count down now)
  // someone is guessing the code: how many different wrong codes from how many phones, and until when
  // no new phone gets in (performance.now() ms; 0: only the guessing phones are shut out)
  onGuessing: ((g: { codes: number; phones: number; until: number }) => void) | null = null;
  guessed = $state(0);                         // wrong codes counted lately (the dialog says so)
  private wrong: { rid: string; code: string; at: number }[] = [];
  private shut = new Set<string>();            // phones that guessed: ignored
  private shutUntil = -1e9;                    // no new phone until then
  private shutFor = SHUT_MS;
  private oldCodes = new Set<string>();        // this tab's earlier codes (a phone still on one isn't guessing)
  private seen = new Map<string, Phone>();
  private removed = new Map<string, number>(); // phones sent away: ignored, and told again now and then (ms)
  private known = new Set<string>();          // phones seen this session (one back from a locked screen isn't new)
  private held = new Map<string, { w: Widget; rid: string; at: number }>();   // `${rid}/${widget id}`
  private out: Out[] = [];
  private views = new Map<string, View>();
  private layoutLook = -1e9;
  // the phones the host marked as their own (R61-4): guest rules don't hold for them. By the phone's
  // page id, which is new with every load of its page: kept for a reload of this tab, not of the phone
  mine = $state.raw<ReadonlySet<string>>(new Set());
  // the party's feel when the remote came on (R61-3)
  feelBefore = $state.raw<Feel | null>(null);
  // starts anywhere: after a reload of this tab a phone must not take a changed page for the one it has
  private v = Math.floor(Math.random() * 1e6);
  private last = -1e9;

  constructor(private app: App) {
    try {
      const c = REMOTE_CODE.get();
      if (c && /^\d{4}$/.test(c.code) && Date.now() - c.at < CODE_KEEP_MS) this.code = c.code;
      const s = REMOTE_TAB.get();
      // this tab's own code (another tab may have saved its own since)
      if (s && /^\d{4}$/.test(s.code)) this.code = s.code;
      if (s && Array.isArray(s.mine)) this.mine = new Set(s.mine.filter((x): x is string => typeof x === 'string').slice(0, 16));
      if (s?.feel && typeof s.feel === 'object' && Number.isFinite(s.feel.bpm)) this.feelBefore = s.feel;
      // on again only after a reload of this tab; a copy of the tab (same session storage) starts off
      const nav = (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type;
      // (and takes its code's lock again: a second tab with "keep it on" must not answer the same code)
      // (taken: another tab has that code on; its "keep it on" is its own, left alone)
      if (s?.on && this.code && (!nav || nav === 'reload')) { this.on = true; void this.holdCode().then((got) => { if (!got) { this.on = false; this.keep = false; this.saveSession(); } }); }
      // kept on: the same code, on again, unless another tab has it on already (it's asked)
      const k = REMOTE_KEEP.get();
      if (k && /^\d{4}$/.test(k.code) && (!this.on || k.code === this.code)) {
        this.keep = true; this.code = k.code;
        if (!this.on) {
          // the tab that has a code on holds a lock named after it; without Web Locks, tabs are asked
          const on = () => { if (this.keep && !this.on) { this.on = true; this.save(); } };
          if (hasLocks()) void this.holdCode().then((got) => { if (got) on(); });
          else {
            this.taken = false;
            this.channel()?.postMessage({ ask: k.code });
            setTimeout(() => { if (!this.taken) on(); }, 300);
          }
        }
      }
    } catch { /* starts off */ }
    this.channel();
  }
  private channel() {
    if (this.others) return this.others;
    try {
      this.others = new BroadcastChannel('luxdmx-remote');
      this.others.onmessage = (e) => {
        if (this.on && e.data?.ask === this.code) this.others?.postMessage({ have: this.code });
        if (e.data?.have === this.code) this.taken = true;
      };
    } catch { /* no BroadcastChannel */ }
    return this.others;
  }
  setKeep(on: boolean) { this.keep = on; this.save(); }
  private taken = false;
  private codeLock?: () => void;
  private codeLocked = '';
  // Holds the lock for the code that's on (another tab coming back with "keep it on" sees it). False: taken.
  private holdCode(): Promise<boolean> {
    // already holding this code's lock: keep it (letting go and asking again in one go finds it
    // still taken, by this very tab)
    if (this.codeLock && this.codeLocked === this.code) return Promise.resolve(true);
    this.codeLock?.(); this.codeLock = undefined;
    if (!hasLocks()) return Promise.resolve(true);
    const code = this.code;
    this.codeLocked = code;
    return new Promise((ok) => {
      (navigator as unknown as { locks: LockManager }).locks.request(`luxdmx.remote.${code}`, { ifAvailable: true }, (lock) => {
        if (!lock) { ok(false); return; }
        ok(true);
        return new Promise<void>((done) => (this.codeLock = done));
      }).catch(() => ok(true));
    });
  }

  start() {
    if (!this.code) this.code = newCode();
    if (!this.on && this.app.show) this.feelBefore = this.feelNow();
    this.on = true;
    this.saveSession();
    this.save();
    // the code is on in another tab: this one takes a new code
    void this.holdCode().then((got) => { if (!got) this.newCode(); });
  }
  stop() {
    this.releaseAll();
    this.sendNow({ k: 'bye' });
    this.on = false;
    this.forgetPhones();
    this.save();
    this.codeLock?.(); this.codeLock = undefined; this.codeLocked = '';
  }
  // Wrong codes while on: counted, different codes within GUESS_WINDOW_MS. Too many from one phone
  // shuts it out; too many from all of them shuts new phones out, longer each time it happens.
  private wrongCode(rid: string, code: unknown) {
    if (!this.on || typeof code !== 'string' || !code || this.oldCodes.has(code)) return;
    const now = performance.now();
    this.wrong = this.wrong.filter((w) => now - w.at < GUESS_WINDOW_MS);
    if (!this.wrong.some((w) => w.rid === rid && w.code === code)) this.wrong.push({ rid, code, at: now });
    const codes = new Set(this.wrong.map((w) => w.code)), mine = new Set(this.wrong.filter((w) => w.rid === rid).map((w) => w.code));
    this.guessed = codes.size;
    const phones = new Set(this.wrong.map((w) => w.rid)).size;
    let said = false;
    if (mine.size >= GUESSES_PER_PHONE && !this.shut.has(rid)) { this.shut.add(rid); said = true; }
    if (codes.size >= GUESSES_ALL && now >= this.shutUntil) {
      this.shutUntil = now + this.shutFor; this.shutFor = Math.min(this.shutFor * 2, 30 * 60_000);
      this.wrong = [];                      // (counted afresh after this spell)
      said = true;
    }
    if (said) this.onGuessing?.({ codes: codes.size, phones, until: now < this.shutUntil ? this.shutUntil : 0 });
  }
  // A new code: phones that had the old one are out (and let go of what they held).
  newCode() {
    this.releaseAll();
    this.sendNow({ k: 'bye' });
    this.forgetPhones();
    if (this.code) this.oldCodes.add(this.code);
    // (a new code is the way out of guessing: what was counted is gone with the old one, and the
    // phones that come with the new code get in at once)
    this.wrong = []; this.guessed = 0; this.shutUntil = -1e9; this.shutFor = SHUT_MS;
    this.code = newCode(this.code);
    this.save();
    if (this.on) void this.holdCode().then((got) => { if (!got && this.on) this.newCode(); });
  }
  // One phone out (a guest who scanned the code): it lets go of what it held, and is ignored from now on.
  remove(rid: string) {
    this.releasePhone(rid);
    this.sendNow({ k: 'bye', to: rid }, false);
    this.removed.set(rid, performance.now());
    this.seen.delete(rid);
    this.count(performance.now());
  }
  private forgetPhones() { this.seen.clear(); this.removed.clear(); this.known.clear(); this.out = []; this.count(performance.now()); }
  private saveSession() { REMOTE_TAB.set({ on: this.on, code: this.code, ...(this.mine.size ? { mine: [...this.mine] } : {}), ...(this.feelBefore ? { feel: this.feelBefore } : {}) }); }
  // "This is mine" (R61-4): the host's own phone gets everything, the guest rules hold for the others
  setMine(rid: string, on: boolean) {
    const m = new Set(this.mine);
    if (on) m.add(rid); else m.delete(rid);
    this.mine = m;
    this.saveSession();
    this.resend();
    this.count(performance.now(), true);
  }
  private rulesFor(rid: string): PhoneRules | undefined { return rulesOf(this.app.show.settings.phones, this.mine.has(rid)); }
  // everything again, to every phone (the next tick)
  private resend() { for (const v of this.views.values()) { v.layoutAt = -1e9; v.stateKey = ''; } this.layoutLook = -1e9; this.last = -1e9; }
  // ---- the party's feel (R61-3): as it is now, and back to how it was when the remote came on
  feelNow(): Feel { const a = this.app; return { bpm: a.show.settings.bpm, fxSpeed: a.fxSpeed, fxSize: a.fxSize, haze: a.hazeLevel, hazeOn: a.hazeOn, mood: a.autoMood }; }
  /** what differs from then, said ("Tempo 200 → 120 BPM, FX speed x4 → x1"); '' when nothing does */
  feelChanged(): string {
    const b = this.feelBefore, n = this.feelNow();
    if (!b) return '';
    const out: string[] = [];
    if (Math.round(b.bpm) !== Math.round(n.bpm)) out.push(`Tempo ${Math.round(n.bpm)} → ${Math.round(b.bpm)} BPM`);
    if (Math.abs(b.fxSpeed - n.fxSpeed) > 0.01) out.push(`FX speed x${+n.fxSpeed.toFixed(2)} → x${+b.fxSpeed.toFixed(2)}`);
    if (Math.abs(b.fxSize - n.fxSize) > 0.01) out.push(`FX size ${Math.round(n.fxSize * 100)} → ${Math.round(b.fxSize * 100)} %`);
    if (Math.abs(b.haze - n.haze) > 0.01) out.push(`Haze level ${Math.round(n.haze * 100)} → ${Math.round(b.haze * 100)} %`);
    if (b.hazeOn !== n.hazeOn) out.push(`Haze ${b.hazeOn ? 'on' : 'off'}`);
    if (b.mood !== n.mood) out.push(`Energy ${b.mood === 'calm' ? 'calm' : b.mood === 'big' ? 'party' : 'by the music'}`);
    return out.join(', ');
  }
  putBackFeel(): string {
    const b = this.feelBefore, said = this.feelChanged(), a = this.app;
    if (!b || !said) return '';
    if (Math.round(b.bpm) !== Math.round(a.show.settings.bpm)) a.setLiveTempo(b.bpm);
    a.fxSpeed = b.fxSpeed; a.fxSize = b.fxSize;
    if (Math.abs(b.haze - a.hazeLevel) > 0.01) a.setHazeLevel(b.haze);
    if (b.hazeOn !== a.hazeOn) a.hazeOn = b.hazeOn;
    a.autoMood = b.mood;
    return said;
  }
  private save() {
    this.saveSession();
    REMOTE_CODE.set({ code: this.code, at: Date.now() });
    if (this.keep && this.on) REMOTE_KEEP.set({ code: this.code });
    else if (REMOTE_KEEP.get()?.code === this.code) REMOTE_KEEP.remove();   // (only ours: another tab's stays)
  }

  // A relayed message that came in through box `b`.
  handle(b: Bridge, d: unknown) {
    if (!d || typeof d !== 'object') return;
    const m = d as Record<string, unknown>;
    if (m.host === 1 || typeof m.rid !== 'string' || !FROM_PHONE.has(m.k as string)) return;
    if (m.code !== this.code) { this.wrongCode(m.rid, m.code); return; }
    const rid = m.rid, now = performance.now(), prev = this.seen.get(rid);
    // (a phone that guessed, even with the right code at last; and while guessing goes on, no phone
    // this tab hasn't seen yet)
    if (this.shut.has(rid) || (now < this.shutUntil && !prev && !this.known.has(rid))) return;
    if (!this.on) {
      // a phone still has our code (this tab was closed and opened again): say so here
      if (m.k === 'hello' && now - this.waiting > 30000) { this.waiting = now; this.onWaiting?.(); }
      return;
    }
    if (this.removed.has(rid)) {
      // it didn't get the bye (the box dropped it) or came back: tell it again, once a second at most
      if (now - this.removed.get(rid)! > 1000) { this.removed.set(rid, now); b.relay({ k: 'bye', to: rid, code: this.code, host: 1 }); }
      return;
    }
    // the same message twice (one box added to the show twice): once is enough
    if (typeof m.n === 'number' && prev && m.n <= prev.n) return;
    const page = typeof m.p === 'string' ? m.p : prev?.page ?? '';
    if (m.k === 'bye') { this.releasePhone(rid); this.seen.delete(rid); this.count(now); return; }
    const rules = this.rulesFor(rid);
    const w = typeof m.w === 'string' ? this.widget(m.w, rules) : undefined;
    const dev = typeof m.dev === 'string' ? clip(m.dev, 24) : prev?.dev ?? 'Phone';
    const did = m.k === 'alive' || m.k === 'hello' ? prev?.last ?? '' : `${m.k}${w ? ` ${widgetFace(this.app, w).label}` : ''}`;
    this.seen.set(rid, { rid, dev, since: prev?.since ?? Date.now(), last: did, at: now, bridge: b, page, n: typeof m.n === 'number' ? m.n : prev?.n ?? 0, ...(this.mine.has(rid) ? { mine: true } : {}) });
    this.count(now);
    if (!prev && !this.known.has(rid)) {
      this.known.add(rid);
      // (on after a restart by itself, "keep it on": the feel as the first phone finds it, R61-3)
      if (!this.feelBefore && this.app.show) { this.feelBefore = this.feelNow(); this.saveSession(); }
      this.onJoin?.(this.seen.get(rid)!, this.seen.size);
    }
    // (the timetable's moment, by hand: ten seconds, then it, R61-10; never from a guest's phone)
    if ((m.k === 'down' || m.k === 'tap') && m.w === COUNT_TILE) {
      if (!rules?.guest && !this.app.countdown) { const said = this.app.countDownNow(); if (said) this.onSaid?.(`${said} (from ${dev})`); }
      this.last = Math.min(this.last, now - STATE_MS + PRESS_MS);
      return;
    }
    switch (m.k) {
      case 'hello':
        // a phone (re)joining: what it held before is let go, and it gets everything at once (the
        // same layout version: the other phones already have it and mustn't redraw under a finger)
        this.releasePhone(rid);
        this.resend();
        break;
      case 'down':
        if (!w) break;
        if (!holdsWhilePressed(w)) { this.app.fireWidget(w, true); this.app.fireWidget(w, false); break; }
        // a copy: the button edited while held still lets go of what it pressed
        if (!this.held.has(`${rid}/${w.id}`)) { this.held.set(`${rid}/${w.id}`, { w: $state.snapshot(w) as Widget, rid, at: now }); this.app.fireWidget(w, true); }
        break;
      case 'up': this.let(`${rid}/${m.w}`); break;
      case 'tap': if (w) { this.app.fireWidget(w, true); this.app.fireWidget(w, false); } break;
      case 'alive': {
        // what it says it holds stays held; what it doesn't (an "up" that got lost) lets go
        const still = new Set(Array.isArray(m.held) ? m.held.filter((x): x is string => typeof x === 'string') : []);
        for (const [k, h] of this.held) if (h.rid === rid) { if (still.has(h.w.id)) h.at = now; else this.let(k); }
        break;
      }
      case 'fader': if (w && typeof m.v === 'number' && Number.isFinite(m.v)) this.app.setFader(w, m.v); break;
      case 'burst': if (w?.type === 'fog') this.app.fogBurst(w); break;
      // (a staff page of looks has no GO, on the phone either: one tap mustn't step into "All off")
      // (a guest phone's GO and Back never step onto a cue that fires a machine, R41-7)
      case 'go': { const l = this.app.liveList; if (l && this.stepping() && this.stepOk(l, 1, rules)) this.app.go(l.id); break; }
      case 'back': { const l = this.app.liveList; if (l && this.stepping() && this.stepOk(l, -1, rules)) this.app.back(l.id); break; }
      // the state the phone wants (a repeat can't undo it); an older phone page just toggles
      // (not from a guest phone unless ticked, R41-7)
      case 'bo': if (!phoneBlackout(rules)) break; this.app.setBlackout(typeof m.on === 'boolean' ? m.on : !this.app.blackout); break;
      // a tempo the phone tapped out itself (taps timed there, not across the Wi-Fi); not while
      // locked for the show, like Tap on the laptop (review 32)
      // As Tap on the laptop (R35-2, app.tapTempo): the music or a clock may have the tempo; it isn't
      // an undo step. The last tap was a moment ago: the message's way here (RELAY_S).
      case 'bpm': if (this.app.locked || !phoneTempo(rules)) break; if (typeof m.v === 'number' && m.v >= 40 && m.v <= 240) this.app.tapTempo(m.v, now / 1000 - RELAY_S); break;
    }
    // (a tempo or haze level the phone set goes into an undo step without one of its own: Undo says
    // which phone, R61-F1)
    if (this.app.liveBpm !== null || this.app.liveHaze !== null) this.app.liveBy = `${rules?.guest && !this.mine.has(rid) ? 'a guest\'s ' : ''}${dev}`;
    // a press: the phone sees the result soon (a fader drag doesn't speed the updates up)
    if (m.k !== 'alive' && m.k !== 'fader') this.last = Math.min(this.last, now - STATE_MS + PRESS_MS);
  }

  // From the app's clock (40 Hz).
  tick(now: number) {
    if (!this.on) return;
    for (const [k, h] of this.held) if (now - h.at > HOLD_MS) this.let(k);
    this.flush(now);
    if (now - this.last < STATE_MS) return;
    this.last = now;
    this.count(now);
    if (!this.phones) return;
    // the layout: looked at once a second (it changes when the page is edited), sent when it
    // changed, to a phone that just said hello, and every LAYOUT_MS anyway
    const lookLayout = now - this.layoutLook >= LAYOUT_CHECK_MS;
    if (lookLayout) this.layoutLook = now;
    const groups = this.groups(), keys = new Set(groups.map((g) => g.key));
    for (const k of this.views.keys()) if (!keys.has(k)) { this.views.delete(k); this.drop((o) => o.view === k); }
    for (const g of groups) this.sendView(g.key, g.rules, g.to, now, lookLayout);
  }
  // Which phones get what (R61-4): one view for all of them, unless guest rules hold and a phone is
  // marked as the host's own; then the host's phones and the guests each get theirs, to each phone.
  private groups(): { key: string; rules: PhoneRules | undefined; to: string[] | null }[] {
    const rules = this.app.show.settings.phones, rids = [...this.seen.keys()];
    const mine = rids.filter((r) => this.mine.has(r));
    if (!rules?.guest || !mine.length) return [{ key: 'all', rules, to: null }];
    const guests = rids.filter((r) => !this.mine.has(r));
    return [{ key: 'mine', rules: rulesOf(rules, true), to: mine }, ...(guests.length ? [{ key: 'guest', rules, to: guests }] : [])];
  }
  private sendView(key: string, rules: PhoneRules | undefined, to: string[] | null, now: number, lookLayout: boolean) {
    let v = this.views.get(key);
    if (!v) { v = newView(); this.views.set(key, v); }
    // (a whole cue list on a page stays on the laptop: the phone has the GO bar for that)
    const pages = this.pages(rules).slice(0, MAX_PAGES).map((p) => ({ ...p, widgets: p.widgets.filter((w) => w.type !== 'cuelist') }));
    const count = !rules?.guest && pages.length ? this.countTile() : null;
    if (lookLayout) {
      const layout = { show: clip(this.app.show.meta.name, 60), pages: pages.map((p, i) => ({ id: p.id, name: clip(p.name, 40), n: p.widgets.length + (i === 0 && count ? 1 : 0) })) };
      const tiles = pages.map((p, i) => [...(i === 0 && count ? [count] : []), ...p.widgets.map((w) => this.still(w, widgetFace(this.app, w, manyLists(p), now)))]);
      const lk = JSON.stringify([layout, tiles]);
      if (lk !== v.layoutKey || now - v.layoutAt > LAYOUT_MS) {
        if (lk !== v.layoutKey) v.v = ++this.v;
        v.layoutKey = lk; v.layoutAt = now;
        this.drop((o) => o.view === key && (o.m.k === 'layout' || o.m.k === 'tiles'));       // an older layout still waiting: this one replaces it
        for (const rid of to ?? [null]) {
          const t = rid ? { to: rid } : {};
          this.queue({ k: 'layout', v: v.v, ...t, ...layout }, key, rid);
          tiles.forEach((list, p) => this.chunks({ k: 'tiles', v: v.v, p, ...t }, list, (part, from) => ({ from, tiles: part }), key, rid));
        }
      }
    }
    // the moving parts, only for the pages the phones are looking at
    const mineNow = to ? new Set(to) : null;
    const watched = new Set([...this.seen.values()].filter((x) => !mineNow || mineNow.has(x.rid)).map((x) => x.page || pages[0]?.id));
    const dyn: [string, DynamicFace][] = [];
    if (count && watched.has(pages[0].id)) dyn.push([COUNT_TILE, this.countMoving()]);
    for (const p of pages) if (watched.has(p.id)) for (const w of p.widgets) if (w.type !== 'label') dyn.push([w.id, moving(widgetFace(this.app, w, manyLists(p), now))]);
    // (bl: the laptop is blind, ar: its machines are armed: the phone says so)
    const head = { k: 'state', v: v.v, bo: this.app.blackout, go: this.goState(), ...(this.app.output !== 'live' ? { bl: 1 } : {}), ...(this.app.sfxArmed ? { ar: 1 } : {}) };
    const sk = JSON.stringify([head, dyn]);
    if (sk !== v.stateKey || now - v.stateAt > BEAT_MS) {
      v.stateKey = sk; v.stateAt = now;
      this.drop((o) => o.view === key && o.m.k === 'state');                               // only the newest state matters
      for (const rid of to ?? [null]) this.chunks({ ...head, ...(rid ? { to: rid } : {}) }, dyn, (part) => ({ d: Object.fromEntries(part) }), key, rid);
    }
  }
  // The timetable's moment on a phone that isn't a guest's (R61-10): its time and how long till then,
  // the last minute in seconds; a tap counts down ten seconds by hand and fires it
  private countTile(): StaticFace | null {
    const entries = (this.app.show.settings.schedule ?? []).filter(validEntry);
    const e = entries.find((x) => x.count);
    if (!e) return null;
    const t = this.app.countTarget()?.entry ?? e;
    return { id: COUNT_TILE, type: 'special', label: clip(`Count down now · ${actionShort(this.app.show, t.do)}`, 60), color: '#ffaa1c', wide: true, holds: false, missing: false };
  }
  private countMoving(): DynamicFace {
    const c = this.app.cdShown, t = this.app.countTarget();
    if (c) return [1, clip(`${c.hand ? 'counting down' : c.name} · ${c.said}`, 60), c.left / 60, -1, ''];
    if (!t) return [0, 'timetable off or paused', -1, -1, ''];
    const d = new Date(t.when), hms = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
    return [0, clip(`at ${hms} · ${inWords(d, new Date())}`, 60), -1, -1, ''];
  }

  private still(w: Widget, f: Face): StaticFace {
    const s: StaticFace = { id: f.id, type: f.type, label: clip(f.label, 60), color: f.color, wide: f.wide, holds: f.holds, missing: f.missing || !!f.inert };   // (a phone shows a locked-out master like a missing one)
    if (f.glyph) s.glyph = f.glyph;
    if (f.risk) s.risk = f.risk;
    if (w.type === 'fog') s.burst = Math.min(w.burst, w.max);
    if (w.type === 'cue') {
      s.swatch = this.swatch(w.list, w.cue);
      const i = this.app.show.cueLists.find((l) => l.id === w.list)?.cues.findIndex((c) => c.id === w.cue) ?? -1;
      if (i >= 0) s.num = cueNum(this.app.show.cueLists.find((l) => l.id === w.list)!, i);
    }
    if (w.type === 'effect') { const dots = this.effectDots(w.effect); if (dots.length) s.swatch = dots; }
    if (w.type === 'special' && w.do === 'tap') s.tap = 1;           // the phone times the taps itself
    // the set list's buttons: a name that stays put while the song plays (Play turning into Pause
    // would send the whole layout again); what moves is in the line under it
    if (w.type === 'song') { s.label = clip(w.label || SONG_STILL[w.do]?.label || 'Song', 60); s.glyph = SONG_STILL[w.do]?.glyph ?? s.glyph; }
    return s;
  }
  // a cue's picture on a phone: its main colours, most used first
  private swatch(list: string, cue: string): string[] {
    const l = this.app.show.cueLists.find((x) => x.id === list);
    const i = l ? l.cues.findIndex((c) => c.id === cue) : -1;
    const look = i >= 0 ? this.app.cueLooksOf.get(list)?.[i] : undefined;
    if (!look) return [];
    const n = new Map<string, number>();
    for (const v of Object.values(look)) {
      if (levelOf(v) < 0.05) continue;                  // (lit by its cells counts as lit)
      // (its colour at full, so a red at 50 % and one at 100 % are one red; a light lit by its cells
      // shows its brightest cell's colour, as on the plan)
      const c = lookColor({ ...(wholeLook(v) ?? v), intensity: 1 }).css;
      n.set(c, (n.get(c) ?? 0) + 1);
    }
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([c]) => c);
  }
  // an effect on a phone: the colours six lights would show at one moment (none for a movement)
  private effectDots(id: string): string[] {
    const e = this.app.show.effects.find((x) => x.id === id), def = e && EFFECT_MAP.get(e.kind);
    if (!e || !def) return [];
    const outs = runEffect(def, { ...paramsOf(e.kind, e.params), look: true }, 6, 0.37);
    const dots = outs.map((o) => {
      if (!o.color && o.intensity === undefined) return '';
      const k = o.intensity ?? 1, c = o.color ?? { r: 1, g: 1, b: 1 };
      return `rgb(${Math.round(c.r * k * 255)},${Math.round(c.g * k * 255)},${Math.round(c.b * k * 255)})`;
    });
    return dots.every(Boolean) ? dots : [];
  }
  private goState() {
    const inScene = (l: CueList, i: number) => { const s = sceneAt(l, i); return s ? `${s.name} · ` : ''; };
    const l = this.app.liveList, st = l ? this.app.status[l.id] : undefined;
    if (!l) return null;
    const now = st?.running ? l.cues[st.at] : undefined;
    // (a cue loaded for the next GO, R36-6, is what's next)
    const li = st?.loaded ? l.cues.findIndex((c) => c.id === st.loaded) : -1;
    const ni = !l.cues.length ? -1 : li >= 0 ? li : !st?.running ? 0 : st.index + 1 < l.cues.length ? st.index + 1 : l.end === 'loop' ? 0 : -1;
    const next = ni >= 0 ? l.cues[ni] : undefined;
    // (the last minute before the timetable's moment: said under Next, R61-10)
    const cd = this.app.cdShown, cdSaid = cd ? `⏱ ${cd.name} in ${cd.said}` : '';
    return {
      // (a play's scenes, the phone's page as it is: the scene before the cue on stage, and before the
      // next cue when it starts a new one, "Scene 4 · 12. Storm")
      list: clip(l.name, 40), now: now ? clip(`${inScene(l, st!.index)}${cueNumber(l, st!.index)}. ${now.name}`, 80) : '',
      next: next ? clip(`${next.scene ? `${next.scene} · ` : ''}${cueNumber(l, ni)}. ${next.name}${li >= 0 ? ' (loaded)' : ''}`, 80) : '',
      note: clip(cdSaid || next?.note || '', 80), canGo: this.stepping() && l.cues.length > 0, canBack: this.stepping() && !!st?.running && st.index > 0, bpm: this.app.bpm,
      ...(this.stepping() ? {} : { step: 0 }), ...(this.app.locked ? { locked: 1 } : {}),
    };
  }

  // Greedy packing under BUDGET: each item's size is measured once.
  private chunks<T>(head: Record<string, unknown>, items: T[], wrap: (part: T[], from: number) => Record<string, unknown>, view = 'all', rid: string | null = null) {
    const base = bytes({ relay: { ...head, ...wrap([], 0), code: this.code, host: 1 } });
    const size = items.map((x) => bytes(x) + 1);
    let from = 0;
    do {                                           // at least one message, even with nothing in it
      let to = from, total = base;
      while (to < items.length && (to === from || total + size[to] <= BUDGET)) total += size[to++];
      this.queue({ ...head, ...wrap(items.slice(from, to), from) }, view, rid);
      from = to;
    } while (from < items.length);
  }
  // Out through the boxes the phones are on, a message per tick: a phone's queue on the box is
  // only 4 deep and also carries the box's own status frames.
  // (`rid`: to that phone only, through its box)
  private queue(m: Record<string, unknown>, view = 'all', rid: string | null = null) {
    const via = [...new Set([...this.seen.values()].filter((x) => !rid || x.rid === rid).map((x) => x.bridge))];
    if (via.length) this.out.push({ m: { ...m, code: this.code, host: 1 }, via, view });
  }
  private drop(which: (o: Out) => boolean) { this.out = this.out.filter((o) => !which(o)); }
  private outAt = -1e9;
  private flush(now: number) {
    if (!this.out.length || now - this.outAt < OUT_GAP_MS) return;
    this.outAt = now;
    const o = this.out.shift()!;
    for (const b of o.via) b.relay(o.m);
  }
  // right away (a bye is the last thing that happens); `all` also drops what's waiting to go out
  private sendNow(m: Record<string, unknown>, all = true) {
    if (all) this.out = [];
    for (const b of new Set([...this.seen.values()].map((x) => x.bridge))) b.relay({ ...m, code: this.code, host: 1 });
  }

  private stepping() { return this.app.livePage?.go !== false; }
  private stepOk(l: CueList, by: number, ...r: [PhoneRules | undefined] | []) {
    const rules = r.length ? r[0] : this.app.show.settings.phones;
    if (!rules?.guest) return true;
    const st = this.app.engine.status(l.id), c = l.cues[(st.running ? st.index : -1) + by] ?? (by > 0 ? l.cues[0] : undefined);
    return !c || !cueMarkOf(this.app.show, c, this.app.showRev);
  }
  // the pages phones get: locked for the service, only the page it was locked on; else the page the
  // show's phone setting names (R41-7, remote/phoneRules.ts), else all of them. On a guest phone
  // without what it may not have (machines, pyro, the masters not ticked)
  // (`r`: one phone's rules, R61-4; none given: the show's)
  private pages(...r: [PhoneRules | undefined] | []): Page[] {
    const rules = r.length ? r[0] : this.app.show.settings.phones;
    const st = this.app.show.settings;
    const lp = this.app.locked ? st.lockPage : undefined, only = lp ? this.app.pages.filter((p) => p.id === lp) : [];
    const picked = !only.length && rules?.page ? this.app.pages.filter((p) => p.id === rules.page) : [];
    const pages = only.length ? only : picked.length ? picked : this.app.pages;
    if (!rules?.guest) return pages;
    return pages.map((p) => ({ ...p, widgets: p.widgets.filter((w) => this.may(w, rules)) }));
  }
  // (a machine: one gated on the wire, a laser, a winch)
  private machine = (id: string) => this.app.isMachineFx(id) || isKinetic(this.app.modeOf(id));
  private may(w: Widget, rules: PhoneRules | undefined) { return phoneMay(rules, w, this.app.show, this.machine, widgetFace(this.app, w).risk); }
  private widget(id: string, rules: PhoneRules | undefined): Widget | undefined {
    for (const p of this.pages(rules)) { const w = p.widgets.find((x) => x.id === id); if (w) return w; }
    return undefined;
  }
  private let(k: string) {
    const h = this.held.get(k);
    if (!h) return;
    this.held.delete(k);
    this.app.fireWidget(h.w, false);
  }
  private releasePhone(rid: string) { for (const [k, h] of this.held) if (h.rid === rid) this.let(k); }
  releaseAll() { for (const k of [...this.held.keys()]) this.let(k); }
  private count(now: number, force = false) {
    for (const [rid, p] of this.seen) if (now - p.at > GONE_MS) { this.releasePhone(rid); this.seen.delete(rid); }
    if (this.seen.size !== this.phones) this.phones = this.seen.size;
    const list = [...this.seen.values()].map(({ rid, dev, since, last }) => ({ rid, dev, since, last, ...(this.mine.has(rid) ? { mine: true } : {}) }));
    if (force || JSON.stringify(list) !== JSON.stringify(this.list)) this.list = list;
  }
}

const manyLists = (p: Page) => new Set(p.widgets.filter((x) => x.type === 'cue').map((x) => (x as { list: string }).list)).size > 1;
const moving = (f: Face): DynamicFace => [f.on ? 1 : 0, clip(f.sub, 60), f.bar ?? -1, f.fader?.v ?? -1, f.fader?.text ?? ''];
