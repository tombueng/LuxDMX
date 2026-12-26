// Guest mode (R32-4): between full access and the locked staff page. The house operator says what a
// guest at the house laptop may do (busk always; record their own cues and lists; patch; the boxes;
// the house's lists; the safety settings), the house show as it is now is kept as a named, pinned
// version (pinned: never pushed out by the guests' edits), and End guest puts it back in one step
// (one Undo), on stage as it was. A PIN, like the lock's, keeps a guest from ending it.
//
// What a guest may not change is put back as the house had it whenever it changes (the step's
// check, app.checkpoint): the patch (which lights, their type, mode, universe and address), the
// boxes and their outputs, the house's lists (those there when the guest came), the safety settings
// (strobe limit, fog limit, the lock's PIN, the timetable). The boxes and the lock's PIN are also
// refused where they're set, so nothing flickers there. A guest's own show (their file) is theirs:
// only the boxes stay the house's there.
//
// Play only, the Sunday volunteer (R38-9): the same machinery with nothing allowed but playing, set up
// by the person in charge with the same PIN. Live only (the other views, Edit, Record, the palette
// out of reach), no show deleted, renamed, imported or replaced from Shows, big buttons, a line on
// Live that says who to ask. Nothing is kept or put back: what a volunteer can't change stays as it
// was before each change (the show's text before it), on whichever show is open.
import type { Show } from '../model/types';
import { GUEST, type GuestKept } from '../store/kept';
import { readVersion } from '../store/versions';
import { pinHash, pinMatches } from '../model/pin';
import { ui } from '../ui/ui.svelte';
import { versionWhen } from './versions.svelte';
import type { app as theApp } from '../app.svelte';

type App = typeof theApp;
export type GuestRules = GuestKept['rules'];
export const GUEST_DEFAULT: GuestRules = { record: true, patch: false, boxes: false, lists: false, safety: false };
// what's said when a guest tried one of them
const SAID: Record<keyof GuestRules, string> = { patch: 'the patch stays as the house has it', boxes: 'the boxes stay as the house set them', lists: "the house's lists stay as they are", safety: 'the safety settings stay as the house set them', record: 'the cue lists stay as they are' };
// ...and for the Sunday volunteer (play only, R38-9): no house, nothing of theirs
const SAID_PLAY: Record<keyof GuestRules, string> = { patch: 'the patch stays as it is', boxes: 'the boxes stay as they are', lists: 'the cue lists stay as they are', safety: 'the safety settings stay as they are', record: 'nothing is recorded, the cue lists stay as they are' };
const SAFETY = ['strobeMax', 'fogDuty', 'lockPin', 'schedule', 'scheduleOff', 'schedulePause'] as const;

export class Guest {
  state = $state<GuestKept | null>(GUEST.get());
  private base: Show | null = null;                 // the house show as it was pinned (read from its version)
  private loading: Promise<void> | null = null;
  // the house version isn't in this browser any more (cleared, or a private window's memory-only
  // versions after a reload, R38-4): the show as it is guarded from now on, and End always ends
  missing = $state(false);
  constructor(private app: App) {}
  get on() { return !!this.state; }
  // the Sunday volunteer's play only (R38-9)
  get playOnly() { return this.state?.kind === 'volunteer'; }
  // how a refusal starts and ends: "Guest mode: … The house operator ends guest mode (…)" or
  // "Play only: … Ask Tom for changes."
  word() { return this.playOnly ? 'Play only' : 'Guest mode'; }
  endHow() { return this.playOnly ? (this.state?.boss ? `Ask ${this.state.boss} for changes.` : 'Ask the person in charge for changes.') : 'The house operator ends guest mode (the padlock on Live, or the Guest chip at the top).'; }
  // the house show of guest mode (it can't be deleted, renamed or replaced while a guest is on, R38-3)
  isHouse(id: string) { return !!this.state && this.state.house === id; }
  refuseHouse(id: string, what: string): boolean {
    // (play only: no show is changed from Shows, R38-9)
    if (this.playOnly) { ui.toast(`Play only: shows can't be ${what} here. ${this.endHow()}`, 6000); return true; }
    if (!this.isHouse(id)) return false;
    ui.toast(`Guest mode: the house show "${this.state!.houseName}" can't be ${what}. ${this.endHow()}`, 6000);
    return true;
  }
  // nothing comes in from a file or a backup while it's play only
  refuseImport(): boolean {
    if (!this.playOnly) return false;
    ui.toast(`Play only: no shows or backups are opened here. ${this.endHow()}`, 6000);
    return true;
  }
  private said(what: keyof GuestRules) { return (this.playOnly ? SAID_PLAY : SAID)[what]; }
  // a guest may do this (no guest: everything)
  may(what: keyof GuestRules) { return !this.state || this.state.rules[what]; }
  // ...and if not, it's said where it was tried
  refuse(what: keyof GuestRules): boolean {
    if (this.may(what)) return false;
    ui.toast(`${this.word()}: ${this.said(what)}. ${this.endHow()}`, 5000);
    return true;
  }
  // the house show as pinned, read once (after a reload from its version)
  load(): Promise<void> {
    const g = this.state;
    if (!g || this.base || g.kind === 'volunteer') return Promise.resolve();
    this.loading ??= readVersion(g.version).catch(() => undefined).then((t) => {
      if (this.state?.version !== g.version) return;
      if (t) { this.base = JSON.parse(t) as Show; this.missing = false; return; }
      this.missing = true;
      ui.warn(`Guest mode is on, but the house version "${g.label}" isn't in this browser any more (the browser cleared it). The show as it is now is what guest mode protects; End guest mode with the PIN puts nothing back.`, 20000);
    }).finally(() => { this.loading = null; });
    return this.loading;
  }

  // Start: the house show as it is now kept as the house version (pinned, named), the rules kept, a
  // list of the guest's own made current (Record goes there, not into the house's), and the undo
  // starts here (a guest's Ctrl+Z doesn't go back into the house's work).
  async start(rules: GuestRules, label: string, pin: string, reuse?: string): Promise<boolean> {
    const app = this.app;
    if (app.locked) { ui.toast('Unlock the page first'); return false; }
    app.checkpoint();
    const text = app.lastSnap;
    // (versions only in memory, a private window: the house version is gone with a reload, R38-4)
    if (app.versions.memoryOnly) ui.warn("This browser keeps versions only while the page is open (a private window?): after a reload guest mode can't put the house show back. Save the show as a file first (Shows, Save as file).", 12000);
    let version = reuse ?? '';
    if (version) await app.versions.pin(version, true, label);
    else {
      const m = await app.versions.keep(app.showId, text, 'house', label, true);
      if (!m) { ui.warn("Couldn't keep the house version: this browser's storage is full or blocked. Save the show as a file first (Shows, Save as file).", 10000); return false; }
      version = m.id;
    }
    const base = reuse ? await readVersion(reuse).then((t) => (t ? JSON.parse(t) as Show : null)).catch(() => null) : JSON.parse(text) as Show;
    if (!base) { ui.warn('That house version is gone from this browser', 6000); return false; }
    const g: GuestKept = { house: app.showId, houseName: app.show.meta.name, version, label, rules: { ...rules }, lists: base.cueLists.map((l) => l.id), at: new Date().toISOString(), ...(pin ? { pin: pinHash(pin) } : {}) };
    this.base = base; this.missing = false;
    this.state = g; GUEST.set(g);
    if (rules.record) {
      const mine = app.show.cueLists.find((l) => l.name === 'Guest' && !g.lists.includes(l.id)) ?? app.newList('Guest');
      app.currentList = mine.id;
      app.checkpoint();
    }
    app.forgetUndo();
    ui.toast(`Guest mode: ${this.canSay()}. "${label}" is kept to come back to: End guest mode puts it back.`, 9000);
    return true;
  }
  // Play only for the Sunday volunteer (R38-9): set up by the person in charge, `boss` is who to ask
  // for changes (optional), the PIN ends it. Live only from now on, also after a restart.
  startVolunteer(boss: string, pin: string): boolean {
    const app = this.app;
    if (app.locked) { ui.toast('Unlock the page first'); return false; }
    app.checkpoint();
    const base = JSON.parse(app.lastSnap) as Show;
    const b = boss.trim().slice(0, 40);
    const g: GuestKept = { kind: 'volunteer', house: app.showId, houseName: app.show.meta.name, version: '', label: 'Play only', rules: { record: false, patch: false, boxes: false, lists: false, safety: false }, lists: base.cueLists.map((l) => l.id), at: new Date().toISOString(), ...(b ? { boss: b } : {}), ...(pin ? { pin: pinHash(pin) } : {}) };
    this.base = null; this.missing = false;
    this.state = g; GUEST.set(g);
    app.editPage = false;
    app.view = 'live';
    app.forgetUndo();
    ui.toast(`Play only: Live, GO and the looks, nothing in the show can be changed here.${pin ? ' The PIN ends it.' : ''}`, 7000);
    return true;
  }
  // what the guest may do, said in a line
  canSay(g = this.state) {
    if (!g) return '';
    if (g.kind === 'volunteer') return 'play only: Live, GO and the looks; no recording, no patch, no shows changed or opened from files';
    const may = ['busk', ...(g.rules.record ? ['record their own cues'] : []), ...(g.rules.patch ? ['patch'] : []), ...(g.rules.lists ? ["change the house's lists"] : []), ...(g.rules.boxes ? ['change the boxes'] : []), ...(g.rules.safety ? ['change the safety settings'] : [])];
    const not = [...(!g.rules.patch ? ['patch'] : []), ...(!g.rules.lists ? ["the house's lists"] : []), ...(!g.rules.boxes ? ['boxes'] : []), ...(!g.rules.safety ? ['safety'] : [])];
    return `the guest can ${may.length > 1 ? `${may.slice(0, -1).join(', ')} and ${may[may.length - 1]}` : may[0]}${not.length ? `, not ${not.join(', ')}` : ''}`;
  }

  // The step's check: the show's text after a change, with what a guest may not change put back as
  // the house had it. Null when nothing had to be (or there's no guest, or it's not the house show).
  guard(json: string): { json: string; said: string[] } | null {
    const g = this.state;
    if (!g) return null;
    // (play only: on any show, what can't be changed stays as it was before this change, R38-9)
    if (g.kind === 'volunteer') { if (this.app.lastSnap) this.base = JSON.parse(this.app.lastSnap) as Show; }
    else if (this.app.showId !== g.house) return null;
    // (the house version gone: the show as it was before this change is the house's from now on,
    // so the guard stays on, R38-4)
    if (!this.base && this.missing && this.app.lastSnap) this.base = JSON.parse(this.app.lastSnap) as Show;
    const base = this.base;
    if (!base) return null;
    const s = JSON.parse(json) as Show, said: string[] = [];
    if (!g.rules.patch) {
      const key = (f: Show['fixtures'][number]) => `${f.id}|${f.typeId}|${f.mode}|${f.universe}|${f.address}`;
      if (s.fixtures.map(key).join('\n') !== base.fixtures.map(key).join('\n')) {
        const now = new Map(s.fixtures.map((f) => [f.id, f]));
        s.fixtures = base.fixtures.map((b) => { const f = now.get(b.id); return f ? { ...f, typeId: b.typeId, mode: b.mode, universe: b.universe, address: b.address } : b; });
        said.push(this.said('patch'));
      }
      if (JSON.stringify(s.fixtureTypes) !== JSON.stringify(base.fixtureTypes)) { s.fixtureTypes = base.fixtureTypes; if (!said.includes(this.said('patch'))) said.push(this.said('patch')); }
    }
    if (!g.rules.boxes && JSON.stringify(s.outputs) !== JSON.stringify(base.outputs)) {
      // (the boxes connected now stay: a show file's own were already left out, R32-3)
      s.outputs = { ...base.outputs, devices: this.app.show.outputs.devices.length ? JSON.parse(JSON.stringify(this.app.show.outputs.devices)) : base.outputs.devices };
      if (JSON.stringify(s.outputs) !== JSON.stringify(JSON.parse(json).outputs)) said.push(this.said('boxes'));
    }
    if (!g.rules.record) {
      if (JSON.stringify(s.cueLists) !== JSON.stringify(base.cueLists)) { s.cueLists = base.cueLists; said.push(this.said('record')); }
    } else if (!g.rules.lists) {
      let changed = false;
      const lists = s.cueLists.filter((l) => !g.lists.includes(l.id));
      // (the house's in their places, as they were; the guest's own after them)
      const house = base.cueLists.filter((l) => g.lists.includes(l.id));
      for (const l of house) { const now = s.cueLists.find((x) => x.id === l.id); if (!now || JSON.stringify(now) !== JSON.stringify(l)) changed = true; }
      if (s.cueLists.slice(0, house.length).map((l) => l.id).join() !== house.map((l) => l.id).join()) changed = true;
      if (changed) { s.cueLists = [...house, ...lists]; said.push(this.said('lists')); }
    }
    if (!g.rules.safety) {
      let changed = false;
      const st = s.settings as Record<string, unknown>, bs = base.settings as Record<string, unknown>;
      for (const k of SAFETY) if (JSON.stringify(st[k]) !== JSON.stringify(bs[k])) { changed = true; if (bs[k] === undefined) delete st[k]; else st[k] = bs[k]; }
      if (changed) said.push(this.said('safety'));
    }
    return said.length ? { json: JSON.stringify(s), said } : null;
  }

  // End: the PIN (when there is one), back to the house show, the house version put back (one Undo,
  // the guest's show kept in Versions as "Before going back"), on stage as it was.
  async end(): Promise<boolean> {
    const g = this.state, app = this.app;
    if (!g) return true;
    const vol = g.kind === 'volunteer';
    if (g.pin) {
      const pin = vol ? await ui.ask('End play only', '', { label: 'PIN', ok: 'End play only', digits: true, pin: true, body: 'For the person in charge: the PIN set when play only was switched on.' })
        : await ui.ask('End guest mode', '', { label: 'PIN', ok: 'End guest mode', digits: true, pin: true, body: `The house PIN puts "${g.label}" back.` });
      if (pin === null) return false;
      if (!pinMatches(g.pin, pin)) { ui.toast(vol ? "That isn't the PIN: play only goes on" : 'That isn\'t the PIN: guest mode goes on', 4000); return false; }
    }
    // (play only: nothing to put back, the show is as it was)
    if (vol) { this.clear(); ui.toast('Play only ended: the show can be changed again', 5000); return true; }
    if (app.showId !== g.house) {
      if (!app.shows.some((s) => s.id === g.house)) { ui.warn(`The house show "${g.houseName}" is gone from this browser: guest mode ends, nothing to put back`, 10000); this.clear(); return true; }
      await app.openShow(g.house);
    }
    // (the house version isn't here any more: guest mode ends all the same, the show stays as it is,
    // R38-4; before, End said "That version is gone" and guest mode went on for good)
    const text = await readVersion(g.version).catch(() => undefined);
    if (!text) {
      ui.warn(`Guest mode ended. The house version "${g.label}" isn't in this browser any more (the browser cleared it), so nothing was put back: the show stays as it is now.`, 15000);
      this.clear();
      return true;
    }
    // (Undo of the end: the guest's show again, and guest mode with it)
    const was = g;
    const ok = await app.restoreVersion(g.version, (kept) => `Guest mode ended: back to "${g.label}" (pinned ${versionWhen(g.at)}). ${kept ? "The guest's show is kept in Versions" : "The guest's show couldn't be kept in Versions (the storage is full)"}; Undo takes this back`,
      () => { this.state = was; GUEST.set(was); this.base = null; void this.load(); }, true);
    if (!ok) return false;
    this.clear();
    return true;
  }
  clear() { this.state = null; this.base = null; this.missing = false; GUEST.set(null); }
}

export const guestPinOk = (v: string) => (!v ? '' : /\D/.test(v) ? 'Digits only' : v.length < 3 || v.length > 8 ? 'A PIN is 3 to 8 digits' : '');
