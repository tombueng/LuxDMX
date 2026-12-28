// A MIDI controller: its notes and controls on the live page's buttons and faders (the ones that
// learned them), and on the console's faders with soft takeover. The app hands its MIDI here.
import type { app as theApp } from '../app.svelte';
import { bindingOf, sameBinding, type MidiBinding, type MidiMsg } from '../input/midi';

// A note this soft isn't a press: pad crosstalk, a key bed brushed, an e-drum bleeding (one at
// velocity 1 put the blinders on at full)
export const SOFTEST = 10 / 127;
import type { Widget } from '../model/types';
import { ui } from '../ui/ui.svelte';
import { faderValue } from '../ui/widgetFace';
import { pageWith } from './pageFor';

type App = typeof theApp;

export class MidiIn {
  constructor(private app: App) {}
  // What each MIDI control is holding down right now (by the control, not by the button: a button
  // removed or re-learned while held is still released when the pad comes up).
  private pressed = new Map<string, Widget[]>();
  private from = new Map<string, string | undefined>();     // (the device a held pad or button is on)
  // A MIDI note or control: the controls on the live page on screen (or the first page) that
  // learned it. Faders follow a knob or fader; buttons press on note on (or CC above half).
  take(m: MidiMsg) {
    const key = `${m.kind}:${m.ch}:${m.num}`;
    // the console's faders on MIDI controls: they move wherever you are (a desk's faders do), not
    // while the show is locked for the service
    const cm = (this.app.show.settings.consoleMidi ?? []).filter((b) => sameBinding(b.midi, m));
    if (cm.length && !this.app.locked) for (const b of cm) this.toConsole(b.to, m);
    if (cm.length) return;
    if (m.kind === 'note' && m.value > 0 && m.value < SOFTEST) return;
    const page0 = this.pageFor(m);
    // a program change (a foot switch): a press and its let-go at once
    // (a program change has no hold: press and let go in one)
    // (or, switched on and learned on no button, it picks song n + 1 of the set, R40-3)
    if (m.kind === 'pc' && !(page0?.widgets ?? []).some((w) => sameBinding(w.midi, m)) && this.app.pcPicksSong(m)) return;
    if (m.kind === 'pc') { for (const w of page0?.widgets ?? []) if (sameBinding(w.midi, m) && w.type !== 'fader') { this.app.fireWidget(w, true, true, m.at); this.app.fireWidget(w, false, true); } this.hint(m, page0); return; }
    const down = m.value > 0.5 || (m.kind === 'note' && m.value > 0);
    if (!down) {
      for (const w of this.pressed.get(key) ?? []) this.app.fireWidget(w, false);
      this.pressed.delete(key);
    }
    const page = page0;
    if (down) this.hint(m, page);
    for (const w of page?.widgets ?? []) {
      if (!sameBinding(w.midi, m)) continue;
      if (w.type === 'fader') { this.toFader(w, m); continue; }
      if (down && !this.pressed.get(key)?.some((x) => x.id === w.id)) {
        // a copy: a button edited while the pad is down still lets go of what it pressed
        this.pressed.set(key, [...(this.pressed.get(key) ?? []), $state.snapshot(w) as Widget]); this.from.set(key, m.dev);
        this.app.fireWidget(w, true, false, m.at);     // (the message's own time: Tap times the tempo by it)
      }
    }
  }
  // a pad nothing listens to: said once (a keyboard solo on the same input nagged every 8 s), and not
  // for a device nothing was learned from (the stage piano isn't a controller)
  // The page a control plays: the one on screen (or the first), and when nothing there has it, the
  // first other page that does, as a desk's fixed buttons (a pedal learned for Next song on the main
  // page went dead on a Ballads page)
  private pageFor(m: MidiMsg) {
    return pageWith(this.app.pages, this.app.page, (w) => sameBinding(w.midi, m));
  }
  private hinted = false;
  private hint(m: MidiMsg, page: { widgets: Widget[] } | undefined) {
    if (this.hinted || (page?.widgets ?? []).some((w) => sameBinding(w.midi, m))) return;
    const any = this.app.show.pages.some((p) => p.widgets.some((w) => w.midi));
    if (m.dev && any && !this.app.show.pages.some((p) => p.widgets.some((w) => w.midi && (!w.midi.dev || w.midi.dev === m.dev)))) return;
    this.hinted = true;
    // (it points to Learn: the whole controller in a minute, R45-5)
    ui.toast(`${m.kind === 'note' ? 'Pad' : m.kind === 'pc' ? 'Program' : 'Control'} ${m.num} isn't on a button of this page yet. Learn puts your pads and knobs on GO, Blackout, the looks and the Master in a minute (or Edit, pick a button, Learn, touch it)`, 8000, { label: 'Learn…', run: () => { if (this.app.view !== 'live') this.app.view = 'live'; ui.learnAsk++; } });
  }
  // A console fader on a MIDI control. A fader or knob takes over only once it reaches where the
  // fader is (soft takeover: a controller sending its positions when plugged in, or after a bank
  // change, doesn't jump the level or start a list). A pad is a flash: full while held, back to
  // where it was when let go, never longer than a held flash may stay.
  private at = new Map<string, number>();          // (a control's last value, by fader, until it's taken over)
  private held = new Map<string, number>();        // (a pad held: the fader's value before)
  private toConsole(to: string, m: MidiMsg) {
    if (m.kind === 'note') {
      const key = `midi:${to}`;
      if (m.value > 0) { if (!this.held.has(to)) { this.held.set(to, this.app.consoleLevel(to)); this.from.set(key, m.dev); this.app.consoleFader(to, 1); this.app.capHold(key, true, () => this.letGo(to)); } }
      else if (this.held.has(to)) { this.letGo(to); this.app.capHold(key, false, () => {}); }
      return;
    }
    const now = this.app.consoleLevel(to), was = this.at.get(to);
    // (taken over: it moves the fader; not yet: only once it's within a step of it, or crosses it)
    if (was !== undefined && Number.isNaN(was)) { this.app.consoleFader(to, m.value); return; }
    const near = Math.abs(m.value - now) <= 0.04, crossed = was !== undefined && (was - now) * (m.value - now) <= 0;
    if (near || crossed) { this.at.set(to, NaN); this.app.consoleFader(to, m.value); }
    else this.at.set(to, m.value);
  }
  // A live page's fader takes over the same way (the master at 100 % on screen, the hardware fader at
  // the bottom: the first touch put the stage at 2 %)
  private wAt = new Map<string, number>();
  private wSet = new Map<string, number>();     // (where it put the fader last)
  private toFader(w: Widget, m: MidiMsg) {
    if (m.kind === 'note') { this.app.setFader(w, m.value > 0 ? 1 : 0); return; }
    const now = faderValue(this.app, w, true);
    // (moved since from somewhere else, the mouse, the phone, a cue: it takes over again first; a knock
    // of the hardware fader put the master from 100 % to 2 %, review 16)
    const set = this.wSet.get(w.id);
    if (set !== undefined && Math.abs(set - now) > 0.01) { this.wAt.delete(w.id); this.wSet.delete(w.id); }
    const was = this.wAt.get(w.id);
    if (was !== undefined && Number.isNaN(was)) { this.app.setFader(w, m.value); this.wSet.set(w.id, faderValue(this.app, w, true)); return; }
    const near = Math.abs(m.value - now) <= 0.04, crossed = was !== undefined && (was - now) * (m.value - now) <= 0;
    if (near || crossed) { this.wAt.set(w.id, NaN); if (this.app.pickupAt?.id === w.id) this.app.pickupAt = null; this.app.setFader(w, m.value); this.wSet.set(w.id, faderValue(this.app, w, true)); }
    else { this.wAt.set(w.id, m.value); this.app.pickupAt = { id: w.id, v: m.value }; }
  }
  private letGo(to: string) { const v = this.held.get(to); this.held.delete(to); if (v !== undefined) this.app.consoleFader(to, v); }
  // A live page's button or fader learns a control: one control, one job, so whatever else had it
  // on this page or on the console lets go of it (the console would take it first, and the button
  // never heard it). Returns what lost it, to say so.
  bindWidget(pageId: string, w: Widget, m: MidiBinding): string | undefined {
    const at = { ...m, value: 0 };
    let lost: string | undefined;
    for (const o of this.app.show.pages.find((p) => p.id === pageId)?.widgets ?? []) if (o.id !== w.id && sameBinding(o.midi, at)) { delete o.midi; lost = o.label || 'another button here'; }
    const con = this.app.show.settings.consoleMidi ?? [];
    if (con.some((b) => sameBinding(b.midi, at))) {
      const keep = con.filter((b) => !sameBinding(b.midi, at));
      if (keep.length) this.app.show.settings.consoleMidi = keep; else delete this.app.show.settings.consoleMidi;
      lost ??= 'a console fader';
    }
    w.midi = bindingOf(m);
    // (it picks up from where the fader is on screen; learned right there, it has already)
    const v = (m as Partial<MidiMsg>).value;
    if (w.type === 'fader' && typeof v === 'number' && Math.abs(v - faderValue(this.app, w, true)) <= 0.04) { this.wAt.set(w.id, NaN); this.wSet.set(w.id, faderValue(this.app, w, true)); } else { this.wAt.delete(w.id); this.wSet.delete(w.id); }
    return lost;
  }
  // a console fader learns a control (one control, one fader: either one's old pairing goes)
  bind(to: string, midi: MidiBinding) {
    this.app.checkpoint();
    this.at.set(to, NaN);                  // (learned by moving it: it's where you put it)
    const keep = (this.app.show.settings.consoleMidi ?? []).filter((b) => b.to !== to && !sameBinding(b.midi, { ...midi, value: 0 }));
    this.app.show.settings.consoleMidi = [...keep, { to, midi: bindingOf(midi) }];
  }
  unbind(to: string) {
    const was = this.app.show.settings.consoleMidi ?? [];
    if (!was.some((b) => b.to === to)) return;
    this.app.checkpoint();
    const keep = was.filter((b) => b.to !== to);
    if (keep.length) this.app.show.settings.consoleMidi = keep; else delete this.app.show.settings.consoleMidi;
  }
  // A controller went away: let go of everything it held (only it: a flash held on the pads stays
  // when the foot pedal's cable comes out, review 16; held from no known device: let go too).
  releaseAll(gone?: string[]) {
    const its = (key: string) => !gone || !this.from.get(key) || gone.includes(this.from.get(key)!);
    for (const [key, ws] of [...this.pressed]) if (its(key)) { for (const w of ws) this.app.fireWidget(w, false); this.pressed.delete(key); this.from.delete(key); }
    // (pads held on console faders let go too; faders take over again by reaching where they are)
    for (const to of [...this.held.keys()]) if (its(`midi:${to}`)) { this.letGo(to); this.app.capHold(`midi:${to}`, false, () => {}); this.from.delete(`midi:${to}`); }
    this.at.clear();
    this.wAt.clear(); this.wSet.clear();
  }
}
