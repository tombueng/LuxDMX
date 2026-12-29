// LuxDMX Link: a small program on this computer (link/ in this repo) that sends Art-Net and sACN
// to any node, since a web page can't. The page talks to it on ws://127.0.0.1:47920; it connects by
// itself, no popup and no click, and finds the nodes on the network with ArtPoll. (From a page on
// the internet, like the app on GitHub Pages, Chrome first asks whether the site may reach devices
// on the local network: see `access`.) Frames go out as the LuxDMX bridge takes them ('D' frames).
import { Bridge, portsOf } from './bridge';
import { CLAIM_RETRY_MAX_MS, CLAIM_RETRY_MS, due, linkClaim, linkFrame, linkNewEnough, linkPyro, linkRoutes, LINK_PYRO, protoKey, ZERO_FRAMES, type LinkProto, type LinkProtos } from './wire';
import { writeNode } from '../model/pyro';
import type { PortInfo } from '../model/ledCurve';
import type { RdmReply, RdmRequest } from '../rdm/types';

export const LINK = 'link';
const NO_NODES: ReadonlyMap<number, readonly number[]> = new Map();
const NO_PROTOS: LinkProtos = {};
// (dev builds only: an e2e points the app at a Link of its own on another port, so an installed
// Link on this computer is left alone; e2e/pyro.spec.ts. A build for people always uses 47920)
const devLink = import.meta.env?.DEV ? (globalThis as { __luxdmxLink?: unknown }).__luxdmxLink : undefined;
export const LINK_URL = typeof devLink === 'string' && /^ws:\/\/127\.0\.0\.1:\d{2,5}\/ws$/.test(devLink) ? devLink : 'ws://127.0.0.1:47920/ws';
// This page, to Link: its own connection and its output thread's say the same id, so Link's status
// page counts one page (Link 1.2.0 on; an older Link ignores it)
export const PAGE_ID = (() => { try { return crypto.randomUUID(); } catch { return Math.random().toString(36).slice(2); } })();
// (pixelPorts: a LuxDMX box's pixel ports, read by Link 1.4 on from its /pixels.json)
export interface LinkNode { ip: string; short: string; long: string; universes: number[]; pixelPorts?: PortInfo[] }

export class LinkOutput extends Bridge {
  nodes: LinkNode[] = [];
  version = '';
  private sentProto: string | undefined;     // what Link was last told
  private ws: WebSocket | null = null;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private wanted = true;            // reconnect until closed on purpose
  private universes = new Set<number>();
  // What the browser says about this page reaching this computer (Chrome's Local Network Access:
  // 'granted', 'prompt', 'denied'; '' when it doesn't say). Blocked, Link looks as if it weren't
  // running, so the pill asks. Allowed later in the site settings: it connects at once.
  access: PermissionState | '' = '';
  private watching = false;

  // wantedProto: what the show says to send as (it follows Undo and a show switch); wantedProtos:
  // the universes it sends as another protocol (R46-7)
  // pyroUnis: the universes of the show's pyro nodes (sent every frame, unicast to their nodes only)
  // pyroMine: this page sends them (no output thread, and this window holds the pyro lock): only
  // then are they asked for and sent; otherwise nothing of them goes from this socket
  // pyroAt: every pyro node's universe and start addresses, absent ones too (told to Link, so it never
  // sends them but from their holder; zeroed when one is let go)
  constructor(changed: () => void, private wantedProto: () => LinkProto | undefined = () => undefined, private pyroUnis: () => ReadonlySet<number> = () => new Set(), private pyroMine: () => boolean = () => false, private pyroAt: () => ReadonlyMap<number, readonly number[]> = () => NO_NODES, private wantedProtos: () => LinkProtos | undefined = () => undefined) {
    super(LINK, changed);
    this.name = 'This computer (Art-Net / sACN)';
    this.usesWindow = false;
    setTimeout(() => this.open(), 0);
  }
  open() {
    this.wanted = true;
    clearTimeout(this.retry);
    if (this.ws && this.ws.readyState <= 1) return;
    let ws: WebSocket;
    try { ws = new WebSocket(LINK_URL); } catch { this.later(); return; }
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    if (this.state !== 'reconnecting') this.set('opening');
    ws.onmessage = (e) => {
      if (typeof e.data !== 'string') return;
      let m: { type?: string; version?: string; nodes?: LinkNode[]; fps?: Record<string, number> };
      try { m = JSON.parse(e.data); } catch { return; }
      // (a node that answers with no outputs says universes: null)
      const fix = (ns?: LinkNode[]) => (ns ?? []).map((n) => ({ ...n, universes: n.universes ?? [], pixelPorts: portsOf(n.pixelPorts) }));
      if (m.type === 'hello') { this.version = m.version ?? ''; this.nodes = fix(m.nodes); this.sent.clear(); this.claimed.clear(); this.pyroSaid = ''; this.atSent = null; ws.send(JSON.stringify({ type: 'page', id: PAGE_ID })); this.routes(); this.set('ready'); }
      // (Link 1.6: a pyro universe ours, or another connection's; let go by somebody: ask again)
      else if (m.type === 'claim' && typeof (m as { uni?: number }).uni === 'number') {
        const c = m as { uni: number; ok?: boolean; page?: string };
        if (c.ok) { this.claimed.add(c.uni); this.claimOther = false; this.wait = CLAIM_RETRY_MS; } else { this.claimed.delete(c.uni); this.claimOther = c.page !== PAGE_ID; }
        this.changedNow();
      } else if (m.type === 'free') { if (this.pyroAsk().has((m as { uni?: number }).uni ?? -1)) { this.wait = CLAIM_RETRY_MS; this.claimAgain(); } }
      else if (m.type === 'nodes') { this.nodes = fix(m.nodes); this.changedNow(); }
      else if (m.type === 'stats') { this.fps = Math.max(0, ...Object.values(m.fps ?? {}), 0); this.changedNow(); }
      else if (m.type === 'rdm') this.rdmAnswer(m as Parameters<Bridge['rdmAnswer']>[0]);
    };
    ws.onclose = () => { if (this.ws !== ws) return; this.ws = null; this.claimed.clear(); this.set(this.state === 'ready' || this.state === 'reconnecting' ? 'reconnecting' : 'silent'); if (this.state === 'silent') void this.askAccess(); this.later(); };
  }
  private async askAccess() {
    if (typeof navigator === 'undefined' || !navigator.permissions?.query) return;
    // (newer Chrome splits it: this computer is 'loopback-network'; before that one name for both)
    for (const name of ['loopback-network', 'local-network-access']) {
      let s: PermissionStatus;
      try { s = await navigator.permissions.query({ name } as unknown as PermissionDescriptor); } catch { continue; }
      if (!this.watching) { this.watching = true; s.onchange = () => { this.access = s.state; this.changedNow(); if (s.state === 'granted' && this.state !== 'ready') this.open(); }; }
      if (s.state !== this.access) { this.access = s.state; this.changedNow(); }
      return;
    }
  }
  private later() { if (this.wanted) this.retry = setTimeout(() => this.open(), 2500); }
  private changedNow() { this.set(this.state); }
  // (switched off: the held pyro universes' nodes at 0 first, ZERO_FRAMES frames, then the socket shut)
  close() { this.wanted = false; clearTimeout(this.retry); for (const u of this.claimed) this.zeros(u); this.claimed.clear(); this.ws?.close(); this.ws = null; this.set('closed'); }
  owns() { return false; }
  adopt() { /* nothing to adopt: it isn't a window */ }
  // every universe goes to Link; it knows which nodes play which
  wants() { return true; }
  // Art-Net only goes to the nodes that play a universe: one none of them plays reaches nothing.
  // sACN is sent to everyone listening, nodes Link can't see too: it may reach a motor.
  reaches(uni: number) { return this.proto !== 'artnet' || this.nodes.some((n) => n.universes.includes(uni)); }
  // what it sends as: always what the show says now
  get proto(): LinkProto { return this.wantedProto() ?? 'artnet'; }
  get protos(): LinkProtos { return this.wantedProtos() ?? NO_PROTOS; }
  private get protoKey() { return protoKey(this.proto, this.protos); }
  // ---- the pyro universes (Link 1.6.0 on hands each to one connection at a time)
  private claimed = new Set<number>();
  claimOther = false;                       // another window holds one of them
  private askedAt = -1e9;
  private wait = CLAIM_RETRY_MS;      // how long a refused claim waits before it's asked again (doubling)
  private pyroSaid = '';
  private atSent: ReadonlyMap<number, readonly number[]> | null = null;
  // Link too old to be given a pyro universe (it would send it where it shouldn't, PY-13)
  get pyroOld() { return this.state === 'ready' && !linkNewEnough(this.version, LINK_PYRO); }
  // every pyro universe of the show ours at Link (this socket sends them)
  get pyroOk() { return this.state === 'ready' && !this.pyroOld && [...this.pyroUnis()].every((u) => this.claimed.has(u)); }
  private pyroAsk() { return this.pyroMine() && !this.pyroOld ? this.pyroUnis() : new Set<number>(); }
  private routes() {
    if (this.ws?.readyState !== 1) return;
    this.sentProto = this.protoKey;
    const p = this.pyroUnis(), ask = this.pyroAsk();
    this.sentNodes = [...ask].join();
    this.askedAt = performance.now(); this.wait = CLAIM_RETRY_MS;
    // (Link 1.6.1: every pyro node's universe, so it never sends one but from its holder)
    this.atSent = this.pyroAt();
    const ps = linkPyro([...this.atSent.keys()].sort((a, b) => a - b));
    if (ps !== this.pyroSaid) { this.pyroSaid = ps; if (!this.pyroOld) this.ws.send(ps); }
    // (one we hold and let go now: its nodes at 0 first)
    for (const u of this.claimed) if (!ask.has(u)) this.zeros(u);
    // (a pyro universe this socket doesn't send isn't in its routes at all)
    this.ws.send(linkRoutes(new Set([...[...this.universes].filter((u) => !p.has(u)), ...ask]), this.proto, ask, this.protos));
    for (const u of this.claimed) if (!ask.has(u)) this.claimed.delete(u);
  }
  // refused: a claim alone for what isn't ours yet, never all the routes again (PZ-6)
  private claimAgain() {
    if (this.ws?.readyState !== 1) return;
    this.askedAt = performance.now();
    for (const u of this.pyroAsk()) if (!this.claimed.has(u)) this.ws.send(linkClaim(u, this.proto));
  }
  // a held pyro universe about to be let go: its last frame with every node at 0, ZERO_FRAMES times
  private zeros(uni: number) {
    if (!this.claimed.has(uni) || this.ws?.readyState !== 1) return;
    const b = (this.sent.get(uni)?.data ?? new Uint8Array(512)).slice();
    for (const at of this.pyroAt().get(uni) ?? []) writeNode(b, at - 1, false, new Set());
    for (let i = 0; i < ZERO_FRAMES; i++) this.ws.send(linkFrame(uni, b));
    this.sent.set(uni, { data: b, at: performance.now() });
  }
  private sentNodes = '';
  // (true: the frame went to Link)
  send(uni: number, data: Uint8Array, now = performance.now()): boolean {
    if (this.state !== 'ready' || this.ws?.readyState !== 1) return false;
    const p = this.pyroUnis(), ask = this.pyroAsk();
    if (this.protoKey !== this.sentProto || [...ask].join() !== this.sentNodes || this.pyroAt() !== this.atSent) this.routes();       // (Undo, another show, a node patched, the lock)
    else if (ask.size && ![...ask].every((u) => this.claimed.has(u)) && now - this.askedAt > this.wait) { this.claimAgain(); this.wait = Math.min(CLAIM_RETRY_MAX_MS, this.wait * 2); }   // (refused: asked again, a claim alone)
    if (p.has(uni)) {
      // (a pyro node's universe: only while it's ours, every frame, the node wants a steady stream)
      if (!ask.has(uni) || !this.claimed.has(uni)) return false;
      this.universes.add(uni);
      this.sent.set(uni, { data: data.slice(), at: now }); this.ws.send(linkFrame(uni, data));
      return true;
    }
    if (!this.universes.has(uni)) { this.universes.add(uni); this.routes(); }
    if (due(this.sent, uni, data, now)) { this.ws.send(linkFrame(uni, data)); return true; }
    return false;
  }
  relay() { /* phones come through a LuxDMX box's page, not Link */ }
  // RDM over Art-Net: Link asks the nodes (ArtTodRequest, ArtRdm); a Link without it never answers
  rdm(req: RdmRequest, wait = 8000): Promise<RdmReply> {
    if (this.state !== 'ready' || this.ws?.readyState !== 1) return Promise.resolve({ ok: false, error: 'unreachable' });
    const ws = this.ws;
    return this.rdmAsk(req, wait, (id) => ws.send(JSON.stringify({ type: 'rdm', id, ...req })));
  }
}

// ---- getting Link: the right file for this computer
// public/link/ holds the builds and a manifest.json (scripts/build-link.mjs). The app offers the one
// that fits; double-clicked, it installs itself (for this user, no admin), starts at login, and the
// page above finds it by itself.
export type LinkOS = 'windows' | 'macos' | 'linux';
export interface LinkFile { file: string; os: LinkOS; arch: 'amd64' | 'arm64'; size: number; sha256: string; version: string }
export interface LinkManifest { version: string; files: LinkFile[] }
export interface Computer { os: LinkOS | 'other'; arch?: 'amd64' | 'arm64' }

// What the browser says about this computer. uaPlatform and arch are userAgentData's (Chromium:
// 'Windows', 'macOS', 'Linux', ...; 'x86' or 'arm'); without them the user agent string is all there
// is, which never tells an Apple chip from an Intel Mac (so arch stays unknown there).
export function computerFrom(ua: string, uaPlatform = '', arch = '', touchPoints = 0): Computer {
  const p = uaPlatform.toLowerCase();
  const os: Computer['os'] =
    p === 'windows' || (!p && /Windows NT/.test(ua)) ? 'windows'
    : p === 'macos' || (!p && /Macintosh/.test(ua) && touchPoints < 2) ? 'macos'     // (an iPad says Macintosh too)
    : p === 'linux' || (!p && /Linux|X11/.test(ua) && !/Android|CrOS/.test(ua)) ? 'linux'
    : 'other';
  if (os === 'other') return { os };
  if (arch === 'arm') return { os, arch: 'arm64' };
  if (arch === 'x86') return { os, arch: 'amd64' };
  if (os === 'linux') return /aarch64|arm64/i.test(ua) ? { os, arch: 'arm64' } : /x86_64|amd64|x64/i.test(ua) ? { os, arch: 'amd64' } : { os };
  return { os };
}

interface UAData { platform?: string; getHighEntropyValues?(hints: string[]): Promise<{ architecture?: string; bitness?: string }> }
export async function thisComputer(nav: Navigator = navigator): Promise<Computer> {
  const d = (nav as Navigator & { userAgentData?: UAData }).userAgentData;
  let arch = '';
  try { arch = (await d?.getHighEntropyValues?.(['architecture', 'bitness']))?.architecture ?? ''; } catch { /* it doesn't say */ }
  return computerFrom(nav.userAgent, d?.platform ?? '', arch, nav.maxTouchPoints ?? 0);
}

// The file(s) for this computer, and the rest. An unknown Mac or Linux gets both of its files to
// pick from; a Windows PC that doesn't say is nearly always Intel / AMD (ARM is under the others).
export function downloadsFor(m: LinkManifest, c: Computer): { mine: LinkFile[]; others: LinkFile[] } {
  const fits = (f: LinkFile) => f.os === c.os && (c.arch ? f.arch === c.arch : c.os !== 'windows' || f.arch === 'amd64');
  return { mine: m.files.filter(fits), others: m.files.filter((f) => !fits(f)) };
}

export const OS_NAME: Record<LinkOS, string> = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };
export function archName(f: LinkFile) {
  if (f.os === 'macos') return f.arch === 'arm64' ? 'Apple chip (M1 and newer)' : 'Intel';
  if (f.os === 'linux') return f.arch === 'arm64' ? 'ARM 64-bit, Raspberry Pi 4 / 5' : 'PC, Intel / AMD';
  return f.arch === 'arm64' ? 'ARM' : 'Intel / AMD';
}

// The first time, in two lines: none of the builds is signed yet, so each system asks once.
export const FIRST_RUN: Record<LinkOS, string> = {
  windows: 'Open the file. Windows warns about an unknown app the first time: click More info, then Run anyway. (If the browser asks, keep the file.) Then Windows Firewall asks about LuxDMX Link: tick Private networks and Allow. Your home or venue network should be set to Private (Settings, Network & internet): on a Public one the nodes\' answers are blocked and Link finds 0 nodes.',
  macos: 'Open the zip, right-click LuxDMX Link, Open, and Open again (first time only). macOS 15 or newer: try once, then System Settings, Privacy & Security, Open Anyway.',
  linux: 'Make it executable (right-click, Properties, Allow executing as program, or chmod +x in a terminal), then run it.',
};

// The newest Link this app knows of: its own source's version (vite.config.ts), or the downloads'
// manifest when that says newer. A Link that answers with an older one gets an Update on its pill.
export const LINK_BUILT: string = import.meta.env.VITE_LINK_VERSION ?? '';
export function newestLink(m: LinkManifest | null | undefined, built = LINK_BUILT): string {
  const v = m?.version ?? '';
  if (!v) return built;
  if (!built) return v;
  return linkNewEnough(v, built) ? v : built;
}
// Where the downloads always are (a dev copy has none of its own)
export const LINK_DOWNLOADS = 'https://tombueng.github.io/LuxDMX/sequencer/';

let manifest: Promise<LinkManifest | null> | null = null;
// (kept for the page's life; a failed fetch is asked again next time)
export function linkManifest(): Promise<LinkManifest | null> {
  manifest ??= fetch('./link/manifest.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() as Promise<LinkManifest> : null))
    .then((m) => (m && Array.isArray(m.files) && m.files.length ? m : null))
    .catch(() => null)
    .then((m) => { if (!m) manifest = null; return m; });
  return manifest;
}
