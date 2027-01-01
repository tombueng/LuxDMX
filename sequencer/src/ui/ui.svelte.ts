// Small shared UI state: the context menu, toasts, help mode.
export interface MenuItem {
  label?: string;
  icon?: string;
  keys?: string;          // shortcut shown on the right
  disabled?: boolean;
  danger?: boolean;
  sep?: boolean;          // a divider instead of an item
  heading?: string;       // a small section title instead of an item
  // a "− value +" row (the interface size): the menu stays open while it's used
  stepper?: { value: () => string; minus: () => void; plus: () => void; minusOff?: () => boolean; plusOff?: () => boolean; reset?: () => void };
  run?: () => unknown;
  // a link instead of a button (a device's own page): opens in a new tab, middle-click and long press work
  href?: string;
  sub?: string;           // a second, smaller line under the label (an address, a state)
}

export type ModalName = 'welcome' | 'myLights' | 'shows' | 'addFixtures' | 'gallery' | 'effects' | 'shortcuts' | 'palette' | 'guide' | 'monitor' | 'fogTimer' | 'patchCheck' | 'remote' | 'schedule' | 'rig' | 'handover' | 'bom' | 'houseDesk' | 'versions' | 'notes' | 'basics' | 'guest' | 'fitRig' | 'patchCsv' | 'myFixtures' | 'myLooks' | 'patchFrom' | 'mergeFrom' | 'pyro' | 'trackSheet' | 'showLink';
import { DIM, SUN, HINTS, HOLD_UPDATES, STAGE_3D, STAGE_3D_MINE, STAGE_WORDS, ZOOM } from '../store/kept';

class Ui {
  menu = $state<{ x: number; y: number; items: MenuItem[] } | null>(null);
  modal = $state<ModalName | null>(null);   // the one big dialog that's open
  trackList = $state<string | null>(null);    // the list the track sheet opens on (R51-7)
  noteBox = $state<{ at: { list: string; cue: string; label: string } | null } | null>(null);   // a designer's note being taken (ui/NoteBox.svelte)
  boxHints = $state<string[]>([]);            // boxes offered in the add form, a tap fills the address (R43-9)
  learnAsk = $state(0);                       // counts up: Live asks to learn a small controller (a MIDI pad's hint, R45-5)
  askLink = $state(0);                        // counts up: Get LuxDMX Link (or Update) opens (ui/Devices.svelte, R47-5)
  askBox = $state(0);                         // counts up: the boxes' add form opens (ui/Devices.svelte)
  // the screen-awake request (App.svelte, R42-4): 'none' this browser has none, 'refused' it said no
  // (battery saver, Low Power Mode, a Home Screen app on an older iPad); '' it holds or isn't asked
  awakeFailed = $state<'' | 'none' | 'refused'>('');
  welcomeDemos = false;
  intro = $state(false);                      // the short intro over the demo show (ui/Intro.svelte)
  welcomeNew = false;                         // the welcome opened for a new show (Shows, New show…): Empty stage makes one
  addType: string | null = null;
  focus3d = $state(0);                       // when the 3D stage was asked to fly to the selected lights ("Show in 3D")             // Add fixtures opens with this type picked (from the gallery)                      // the welcome opened for its demos: shown, even when folded away
  monitorUni = 0;                            // the universe the DMX monitor opens on
  fogFor: string[] | undefined;              // the machines a fog timer starts with (all when unset)
  patch = $state<string | null>(null);       // the fixture whose patch dialog is open
  surface = $state<string | null>(null);     // the group whose surface dialog is open (ui/SurfaceDialog.svelte, R39-5)
  mountAll = false;      // its Mounting tab opens for the whole selection
  patchTab = $state<'patch' | 'channels' | 'leds' | 'mounting'>('patch');   // the tab it opens on
  // the Channels tab opened to put one channel right (Check the patch's "that's not what it did", R37-6):
  // that light, the channel's index, what it should have done
  patchFix = $state.raw<{ id: string; ch: number; wanted: string } | null>(null);
  // First steps (ui/Basics.svelte, R32-10/11): finding the box, box to light, nothing lights up, the words
  basicsTab = $state<'box' | 'wiring' | 'dark' | 'wrong' | 'words'>('words');
  basicsWord = $state('');                    // the word it opens on (a tooltip's "more")
  versionOpen = $state('');                   // the version whose What changed Versions opens with (the start's "changes since", R38-8)
  guestKind = $state<'volunteer' | 'guest' | ''>('');   // what the guest dialog opens on (R38-9; '' : by the show)
  fitFrom = $state('');
  mergeFrom = $state('');                     // the show Bring in from another show starts on (ui/MergeFrom.svelte, R43-10)
  patchFrom = $state('');                     // the show whose patch Bring the patch over offers (ui/PatchFrom.svelte, R38-10)                       // the show whose rig a guest's show is fitted onto (ui/FitRig.svelte, R32-5)
  replace = $state<string | null>(null);     // a light another one takes the place of (ui/ReplaceLight.svelte)
  patchMany = $state<string[] | null>(null); // ...or the lights patched together
  // what a swap said in a message (the Patch tab, a venue), its lines with Show them (round 60, R58-1)
  swapCheck = $state.raw<{ lines: import('../model/swapFit').SwapLine[]; made: string; stage: boolean } | null>(null);
  replaceMany = $state<string[] | null>(null); // several lights swapped for another model at once (ui/ReplaceMany.svelte)
  setUp = $state<string[] | null>(null);     // the lights in Set up lights (ui/SetUpLights.svelte)
  // (where it was left and which lights lit up: it opens there again)
  patchSeen = $state.raw<{ show: string; seen: Record<string, 'right' | 'nothing' | 'mode'> } | null>(null);   // what Check the patch was told came on (PatchCheck.svelte)
  setUpWas: { show: string; ids: string[]; step: 'light' | 'hang' | 'turn' | 'marks' | 'beam' | 'together'; lit: Record<string, boolean>; done: Record<string, boolean> } | null = null;
  setUpStep: 'light' | 'hang' | 'turn' | 'marks' | 'beam' | 'together' | null = null;   // the step it opens on
  progJump = $state('');
  // a finger has no Shift: with this on, a tap on a light or a group adds it to the selection (or
  // takes it out), as Shift or Ctrl does with a mouse
  addSel = $state(false);
  renameCue = $state<string | null>(null);    // a cue whose name field should open in the cue list
  adding = (e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => e.shiftKey || e.ctrlKey || e.metaKey || this.addSel;                      // a part of the programmer to go to ('pg-all': every channel), from Find anything
  panTiltFind = $state<string | null>(null);  // a light whose pan and tilt channels are being found
  fxSel = $state<string[]>([]);              // selected effects (Effects panel)
  // The thick frame round the selected lights in 3D: shown while the pointer (or the keyboard) is
  // where lights are picked (the stage, the fixture list, groups, the cell picker), faded while it's
  // where their look is worked on (the programmer, effects, presets, cues, a light's patch), so an
  // effect isn't hidden behind it. A new selection shows it again. Places say which they are with
  // data-marks="show" or "hide"; anywhere else leaves it as it is.
  selMarks = $state(true);
  marksFrom(t: EventTarget | null) {
    const z = (t as Element | null)?.closest?.('[data-marks]')?.getAttribute('data-marks');
    if (z === 'show' && !this.selMarks) this.selMarks = true;
    else if (z === 'hide' && this.selMarks) this.selMarks = false;
  }
  zoom = $state(1);                          // UI size, saved per browser
  sun = $state(false);                       // bright for a screen in the sun, saved per browser (R32-7)
  dim = $state(false);                       // the screen dimmed for a dark booth, saved per browser (review 28)
  // the stage in 3D instead of the plan (saved per browser)
  private s3 = $state(STAGE_3D.get());
  get stage3d() { return this.s3; }
  set stage3d(v: boolean) { this.s3 = v; this.s3now = v; STAGE_3D.set(v); }
  // the same, picked by the person (the 2D / 3D buttons): 3D picked by hand is theirs, the demo then
  // opens in 3D even where the app thinks 3D is slow here (R52-1)
  pick3d(v: boolean) { this.stage3d = v; STAGE_3D_MINE.set(v); }
  // the same, plain: what it is now even in a teardown (Svelte gives a teardown the value from before
  // the change that's tearing it down: the 3D stage closing because 2D was picked would read "3D")
  private s3now = this.s3;
  get stage3dNow() { return this.s3now; }
  // What's on stage in words, on screen under the stage (saved per browser, R36-7)
  private sw = $state(STAGE_WORDS.get());
  get stageWords() { return this.sw; }
  set stageWords(v: boolean) { this.sw = v; STAGE_WORDS.set(v); }
  // a video of the 3D stage is being taken (Stage3D.svelte): the layout stays as it is meanwhile, so
  // a window that gets narrower or wider doesn't swap the stage out and end the take
  recording = $state(false);
  // The cue deck showing only some cues (R57-F1: a swap's "Show them"): their ids, what they are in
  // words, the show they're in (another show open: no filter). Show all, or null, ends it.
  cueFilter = $state.raw<{ ids: string[]; says: string; show: string } | null>(null);
  // The question dialog (instead of the browser's prompt / confirm).
  // pin: digits, hidden, the number pad on a tablet; empty: an empty answer counts (not a Cancel)
  // digits: the number pad and big digits, shown (setting a PIN: a typo mustn't lock you out); hint: a line under the field
  // (`check`: what's wrong with what's typed, said in the dialog, which waits for it to be right: it
  // used to close and say so in a toast, the typing lost)
  // updates (src/pwa.ts): staying on this version, and the newer one that's out meanwhile (R27-11)
  holdUpdates = $state(false);
  newVersion = $state('');
  question = $state<{ title: string; body?: string; label?: string; value?: string; ok: string; danger?: boolean; pin?: boolean; digits?: boolean; empty?: boolean; hint?: string; check?: (v: string) => string; other?: string; done: (v: string | null) => void } | null>(null);
  toastText = $state('');
  toastAction = $state<{ label: string; run: () => unknown } | null>(null);
  // The one-line hints at the top of the panels: on until someone hides them (remembered).
  private hintsOn = $state(true);
  get help() { return this.hintsOn; }
  set help(v: boolean) { this.hintsOn = v; HINTS.set(v); }
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  // A context menu at the pointer, or under the button that opened it (so it never covers it).
  openMenu(e: MouseEvent | { clientX: number; clientY: number }, items: MenuItem[]) {
    if ('preventDefault' in e) e.preventDefault();
    let px = e.clientX, py = e.clientY;
    const el = 'currentTarget' in e ? (e.currentTarget as HTMLElement | null) : null;
    if (el && el.tagName === 'BUTTON' && (e as MouseEvent).type === 'click') { const r = el.getBoundingClientRect(); px = r.right - 240; py = r.bottom + 4; }
    const rowH = matchMedia('(pointer: coarse)').matches ? 44 : 32;
    const x = Math.max(8, Math.min(px, window.innerWidth - 290)), y = Math.max(8, Math.min(py, window.innerHeight - rowH * items.length - 20));
    this.menu = { x, y, items };
  }
  closeMenu() { this.menu = null; }
  // Ask for a name. Resolves to the text, or null when cancelled.
  ask(title: string, value = '', o: { label?: string; ok?: string; body?: string; pin?: boolean; digits?: boolean; empty?: boolean; hint?: string; check?: (v: string) => string } = {}): Promise<string | null> {
    this.question?.done(null);                // a question still open counts as cancelled
    return new Promise((done) => (this.question = { title, value, label: o.label ?? 'Name', ok: o.ok ?? 'OK', body: o.body, pin: o.pin, digits: o.digits, empty: o.empty, hint: o.hint, check: o.check, done }));
  }
  // Ask yes or no. Resolves to true for yes.
  confirm(title: string, body: string, ok = 'Delete', danger = true): Promise<boolean> {
    this.question?.done(null);
    return new Promise((done) => (this.question = { title, body, ok, danger, done: (v) => done(v !== null) }));
  }

  // Two ways on, or neither: 'ok', 'other' or null.
  choose(title: string, body: string, ok: string, other: string): Promise<'ok' | 'other' | null> {
    this.question?.done(null);
    return new Promise((done) => (this.question = { title, body, ok, other, done: (v) => done(v === null ? null : v === 'other' ? 'other' : 'ok') }));
  }

  constructor() {
    this.zoom = ZOOM.get();
    this.hintsOn = HINTS.get();
    this.holdUpdates = HOLD_UPDATES.get();
    this.applyZoom();
    this.dim = DIM.get();
    this.sun = !this.dim && SUN.get();
    this.applyDim();
  }
  // Dim for the booth: darker grounds, dimmer words (still easy to read), the pictures and the stage
  // at little more than half: the laptop doesn't glow into the room during the prayer
  setDim(on: boolean) {
    this.dim = on;
    DIM.set(on);
    if (on && this.sun) { this.sun = false; SUN.set(false); }
    this.applyDim();
  }
  // Bright for the sun (R32-7): a light ground, black words, bigger GO; Dim goes off with it
  setSun(on: boolean) {
    this.sun = on;
    SUN.set(on);
    if (on && this.dim) { this.dim = false; DIM.set(false); }
    this.applyDim();
  }
  private applyDim() {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dim', this.dim);
    document.documentElement.classList.toggle('sun', this.sun);
  }
  setZoom(z: number) {
    this.zoom = Math.round(Math.max(0.7, Math.min(1.6, z)) * 100) / 100;
    ZOOM.set(this.zoom);
    this.applyZoom();
  }
  private applyZoom() { if (typeof document !== 'undefined') document.documentElement.style.fontSize = `${87.5 * this.zoom}%`; }
  // A short message at the bottom; with an action (Undo) it stays a little longer.
  // First steps, on one of its pages (help, the box's Add, the connection banner, the patch check)
  basics(tab: 'box' | 'wiring' | 'dark' | 'wrong' | 'words', w = '') { this.basicsTab = tab; this.basicsWord = w; this.modal = 'basics'; }
  toast(text: string, ms = 2200, action?: { label: string; run: () => unknown }) {
    this.toastText = text;
    this.toastAction = action ?? null;
    if (action) this.lastAction = { text, action, at: Date.now() };
    clearTimeout(this.toastTimer);
    this.toastMs = action ? Math.max(ms, 6000) : ms;
    if (!this.toastHeld) this.toastTimer = setTimeout(() => this.toastGone(), this.toastMs);
  }
  private toastMs = 2200;
  private toastGone() { this.toastText = ''; this.toastAction = null; }
  // The pointer over the message or the focus in it (R36-5, WCAG 2.2.1): it stays while it's being
  // read or reached; let go, it goes a few seconds later.
  private toastHeld = false;
  holdToast(on: boolean) {
    if (on === this.toastHeld) return;
    this.toastHeld = on;
    clearTimeout(this.toastTimer);
    if (!on && this.toastText) this.toastTimer = setTimeout(() => this.toastGone(), Math.max(3000, Math.min(this.toastMs, 6000)));
    for (const t of this.warnTimers.values()) clearTimeout(t);
    this.warnTimers.clear();
    if (!on) for (const w of this.warns) { const id = w.id; this.warnTimers.set(id, setTimeout(() => this.dropWarn(id), 6000)); }
  }
  // The last message that had a button (Cue only, Undo, Keep it running): Alt+M brings it back for a
  // while after it went, with the focus on its button (R36-5: it was gone in 6 s, 76 Tabs away).
  private lastAction: { text: string; action: { label: string; run: () => unknown }; at: number } | null = null;
  messageAction(): boolean {
    const el = () => document.querySelector<HTMLElement>('.toast .tw button.primary, .toast .tr button');
    if (!el()) {
      const w = this.warns.find((x) => x.action);
      const l = this.lastAction;
      if (!w && !(l && Date.now() - l.at < 60000)) return false;
      if (!w && l) { this.toastText = l.text; this.toastAction = l.action; }
    }
    this.holdToast(true);
    queueMicrotask(() => requestAnimationFrame(() => el()?.focus()));
    return true;
  }
  // A warning (the DMX output broke, a MIDI controller unplugged, an effect left out): in its own row
  // above the ordinary message, announced at once (role=alert), and no ordinary toast that follows
  // takes its place (a "Saved" a second later wiped "The DMX output hit a problem"). A few at most,
  // the newest last; the same text again just stays longer. Gone after `ms`, or with its button.
  warns = $state<{ id: number; text: string; action: { label: string; run: () => unknown } | null }[]>([]);
  private warnTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private warnN = 0;
  warn(text: string, ms = 8000, action?: { label: string; run: () => unknown }) {
    const same = this.warns.find((w) => w.text === text);
    if (same) this.dropWarn(same.id);
    const id = ++this.warnN;
    this.warns = [...this.warns, { id, text, action: action ?? null }].slice(-3);
    for (const k of [...this.warnTimers.keys()]) if (!this.warns.some((w) => w.id === k)) { clearTimeout(this.warnTimers.get(k)); this.warnTimers.delete(k); }
    if (!this.toastHeld) this.warnTimers.set(id, setTimeout(() => this.dropWarn(id), action ? Math.max(ms, 6000) : ms));
  }
  dropWarn(id: number) {
    clearTimeout(this.warnTimers.get(id)); this.warnTimers.delete(id);
    this.warns = this.warns.filter((w) => w.id !== id);
  }
  // what the messages say now, warnings first (tests, and anything that reads them)
  get said() { return [...this.warns.map((w) => w.text), this.toastText].filter(Boolean).join(' | '); }
  // a message that isn't true any more goes at once (one starting with `prefix`; '' every ordinary
  // one, warnings only by their own words)
  untoast(prefix: string) {
    if (prefix) for (const w of this.warns) if (w.text.startsWith(prefix)) this.dropWarn(w.id);
    if (!this.toastText.startsWith(prefix)) return;
    clearTimeout(this.toastTimer); this.toastText = ''; this.toastAction = null;
    if (this.lastAction?.text.startsWith(prefix)) this.lastAction = null;
  }
}
export const ui = new Ui();

const mod = (e: KeyboardEvent) => e.ctrlKey || e.metaKey;
// Is the focus on something typed into (a text or number field, a list to pick from by letter)? A
// fader, a checkbox or a colour well takes no letters: the page's keys (R records, F full, Space GO)
// work there too. R after touching the programmer's fader did nothing at all.
const NO_TEXT = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file', 'image']);
export const typesText = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el?.tagName) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  return el.tagName === 'INPUT' && !NO_TEXT.has((el as HTMLInputElement).type);
};
// Space where nothing is typed with it: a pick list that's shut (Chrome opened it on Space: GO did
// nothing on the call) and a number field (the GO bar's tempo, a fade) hand Space to GO.
export const spaceTypes = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el?.tagName || el.tagName === 'SELECT') return false;
  if (el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'number') return false;
  return typesText(el);
};
// A dialog is open: page-wide keys (GO, intensity, live buttons) leave it alone, its keys are its own.
export const dialogOpen = () => typeof document !== 'undefined' && !!document.querySelector('[aria-modal="true"]');
// Space is GO everywhere, except on the few controls that need it themselves (a menu item, the
// padlock being held, a DIP switch, a group button), and never as a held key's repeat (holding
// Space must not play through a list). Someone getting around with Tab gets the usual too: Space
// presses the button, tab or switch they tabbed to. A click or a tap puts it back to GO (a mouse
// on Blackout, then Space, is GO, not Blackout again).
let tabbing = false;
// Focus that falls to the page itself (the button you were on went away: Record's bar once the cue
// is in, Back at the first cue, a command that changed the view) made the next Tab start again at
// the top bar, or leave the page. Tab picks up in the part of the app it was in instead: its
// first control (Shift+Tab: its last), else the main view's.
const TABBABLE = 'button:not([disabled]), [href], input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const ZONE = '[role="dialog"], [role="menu"], .panel, .strip, .deck, main.view, .top';
let lastZone: Element | null = null;
// The parts F6 hops between: the top bar, then the shown view's own parts (labelled side panels and
// sections, panels, the GO strip, the cue deck and its settings), the outermost of each, in page
// order, plus a few marked to count on their own inside another (data-zone: the cue settings in the
// deck). A view without any is one part.
const PANE = '.top, main.view, [data-zone], aside[aria-label], section[aria-label], .panel, .strip, .deck';
const paneFocus = new WeakMap<Element, HTMLElement>();
function panes(): HTMLElement[] {
  const top = document.querySelector<HTMLElement>('.top');
  const view = document.querySelector<HTMLElement>('main.view');
  const shown = view?.querySelector<HTMLElement>(':scope > .pane:not([hidden])') ?? view;
  if (!shown) return top ? [top] : [];
  const inner = [...shown.querySelectorAll<HTMLElement>('[data-zone], aside[aria-label], section[aria-label], .panel, .strip, .deck')]
    .filter((el) => el.offsetParent !== null && (el.hasAttribute('data-zone') || !el.parentElement?.closest('[data-zone], aside[aria-label], section[aria-label], .panel, .strip, .deck')));
  // (the message box, while it has a button: Cue only, Undo, R36-5; last, after the view's parts)
  const msg = document.querySelector<HTMLElement>('.toast:not(.empty)');
  const withMsg = msg?.querySelector('button') ? [msg] : [];
  return [...(top ? [top] : []), ...(inner.length ? inner : [view!]), ...withMsg];
}
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    tabbing = true;
    const at = document.activeElement;
    if ((at && at !== document.body) || !lastZone) return;             // (a page just opened: Tab as usual, from the top)
    // (only what can take the focus: a hidden view's pane is inert but still laid out, and the Program
    // pane's first tab, behind Live, took the Tab and never the focus: Tab stuck on the page)
    const can = (el: HTMLElement) => el.offsetParent !== null && !el.closest('[inert], [hidden], [aria-hidden="true"]');
    const pick = (z: Element | null) => { const all = [...(z?.querySelectorAll<HTMLElement>(TABBABLE) ?? [])].filter(can); return e.shiftKey ? all[all.length - 1] : all[0]; };
    const zone = lastZone.isConnected && !lastZone.closest('[inert], [hidden]') ? lastZone : null;
    const to = pick(zone) ?? pick(document.querySelector('main.view'));
    if (!to) return;                                                   // (nothing: the browser's own Tab)
    e.preventDefault(); to.focus();
  }, true);
  window.addEventListener('focusin', (e) => {
    const t = e.target as HTMLElement;
    lastZone = t.closest?.(ZONE) ?? lastZone;
    // (every part it's in, up to the first one that counts on its own inside another: a field in the
    // cue settings is where you were in the settings, not in the deck round them)
    for (let z = t.closest?.(PANE) ?? null; z; z = z.hasAttribute('data-zone') ? null : z.parentElement?.closest(PANE) ?? null) paneFocus.set(z, t);
  }, true);
  // F6 / Shift+F6: on to the next part of the page (the top bar, the lists, the stage, the programmer,
  // the cues, the cue's settings...) and back, as desktop programs do: holding Tab through a part
  // you don't want took a hundred presses (R29-6). Lands where you last were in that part, else on
  // its first control.
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'F6' || e.ctrlKey || e.altKey || e.metaKey || dialogOpen()) return;
    const ps = panes();
    if (!ps.length) return;
    e.preventDefault();
    const at = document.activeElement;
    // (the innermost part an element is in: nested parts come after theirs)
    const home = (el: Element) => { let k = -1; ps.forEach((p, j) => { if (p.contains(el)) k = j; }); return k; };
    // (on the view itself, as after a view tab was clicked: before its first part)
    const i = at && at.matches('main.view') && !ps.includes(at as HTMLElement) ? 0 : at ? home(at) : -1;
    const can = (el: HTMLElement) => el.isConnected && el.offsetParent !== null && el.tabIndex >= 0 && !el.closest('[inert], [hidden], [aria-hidden="true"]');
    for (let n = 1; n <= ps.length; n++) {
      const k = ((i < 0 ? (e.shiftKey ? 0 : -1) : i) + (e.shiftKey ? -n : n) + ps.length * 2) % ps.length, p = ps[k];
      const was = paneFocus.get(p);
      // (what you were on, if it's still a Tab stop there: else the part's first one of its own)
      const own = [...p.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => can(el) && home(el) === k);
      const to = was && can(was) && home(was) === k ? was : own[0];
      if (to) { tabbing = true; to.focus(); return; }
    }
  }, true);
  window.addEventListener('pointerdown', () => { tabbing = false; }, true);
}
// A key with Ctrl, Alt or Cmd is a shortcut, not something typed: except the characters AltGr gives
// (Ctrl+Alt on Windows: @ € { on a German keyboard) and Option on a Mac (@ is Option+L there), which
// were swallowed ("@50" typed on the console lost its @).
export const isShortcut = (e: KeyboardEvent) => e.metaKey || ((e.ctrlKey || e.altKey)
  && !(e.key.length === 1 && (e.getModifierState?.('AltGraph') || (e.ctrlKey && e.altKey) || (e.altKey && !e.ctrlKey && !/^[a-z0-9]$/i.test(e.key)))));
const PRESSABLE = 'button, summary, a[href], [role="tab"], [role="button"], [role="switch"], [role="checkbox"], [role="menuitem"], input[type="checkbox"], input[type="radio"]';
// On Live (R36-1) Space is GO and only GO, wherever the focus is: tabbed onto Blackout, an effect,
// Release or a message's button, Space mid-scene blacked out the stage or started the strobe, and a
// screen reader user is always "tabbing". Enter presses the focused control there. The padlock, a
// menu and a dialog keep their own Space. LiveView switches it on while Live is the view (not in Edit).
export const liveSpace = { on: false };
export const spaceIsGo = (e: KeyboardEvent) => e.code === 'Space' && !e.repeat
  && !(e.target as HTMLElement).closest?.('.ctx, .lockbtn, .dip, .gp .main, [data-own-space]')
  && !(tabbing && !liveSpace.on && (e.target as HTMLElement).matches?.(PRESSABLE));
// A key aimed at a control inside a list row (a DIP switch, a "DIP switches" toggle, a button in
// an edit row) is that control's, not the list's: Backspace on a switch mustn't delete the light.
const insideControl = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement;
  return t !== e.currentTarget && !!t.closest?.('button, summary, a, [contenteditable]');
};
// Keyboard shortcuts for a list of objects, bound on the list itself (so they only act while
// that list has focus): copy, cut, paste, duplicate, delete, select all.
export function listKeys(h: { copy?: () => unknown; cut?: () => unknown; paste?: () => unknown; duplicate?: () => unknown; del?: () => unknown; all?: () => unknown }) {
  return (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || insideControl(e)) return;
    const k = e.key.toLowerCase();
    let f: (() => unknown) | undefined;
    if (mod(e) && k === 'c') f = h.copy;
    else if (mod(e) && k === 'x') f = h.cut;
    else if (mod(e) && k === 'v') f = h.paste;
    else if (mod(e) && k === 'd') f = h.duplicate;
    else if (mod(e) && k === 'a') f = h.all;
    else if (k === 'delete' || k === 'backspace') f = h.del;
    if (f) { e.preventDefault(); e.stopPropagation(); f(); }
  };
}

// Arrow keys in a list of objects: Up/Down (or Left/Right) move the selection, Shift extends it,
// Alt moves the selected items themselves, Home/End jump, Enter opens, Escape clears. Returns true
// when it used the key.
export function navKeys(o: {
  ids: () => string[]; sel: () => string[]; set: (ids: string[]) => void;
  open?: (id: string) => void; horizontal?: boolean; scope?: () => HTMLElement | undefined;
  move?: (ids: string[], to: number) => void;
}) {
  let anchor: string | null = null;
  return (e: KeyboardEvent): boolean => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.ctrlKey || e.metaKey || insideControl(e)) return false;
    const ids = o.ids(), sel = o.sel();
    if (!ids.length) return false;
    const cur = sel.length ? ids.indexOf(sel[sel.length - 1]) : -1;
    const prev = o.horizontal ? 'ArrowLeft' : 'ArrowUp', next = o.horizontal ? 'ArrowRight' : 'ArrowDown';
    if (e.altKey) {
      if (!o.move || !sel.length || (e.key !== prev && e.key !== next)) return false;
      e.preventDefault();
      const idx = sel.map((id) => ids.indexOf(id)).filter((i) => i >= 0);
      const lo = Math.min(...idx), hi = Math.max(...idx);
      if (e.key === prev && lo > 0) o.move(sel, lo - 1);
      else if (e.key === next && hi < ids.length - 1) o.move(sel, hi + 2);
      return true;
    }
    let to = -1;
    if (e.key === prev) to = Math.max(0, cur - 1);
    else if (e.key === next) to = Math.min(ids.length - 1, cur + 1);
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = ids.length - 1;
    else if (e.key === 'Enter' && cur >= 0 && o.open) { e.preventDefault(); o.open(ids[cur]); return true; }
    else if (e.key === 'Escape' && sel.length) { e.preventDefault(); o.set([]); return true; }
    else return false;
    e.preventDefault();
    if (e.shiftKey) {
      if (!anchor || !ids.includes(anchor)) anchor = cur >= 0 ? ids[cur] : ids[to];
      const a = ids.indexOf(anchor);
      // The range from the anchor, with the cursor last (the last selected item is the cursor).
      o.set([...ids.slice(Math.min(a, to), Math.max(a, to) + 1).filter((x) => x !== ids[to]), ids[to]]);
    } else { anchor = ids[to]; o.set([ids[to]]); }
    // Keep the new item in view.
    queueMicrotask(() => o.scope?.()?.querySelector(`[data-id="${CSS.escape(ids[to])}"]`)?.scrollIntoView({ block: 'nearest' }));
    return true;
  };
}

// Close a popover with Esc or a click (or tap) outside it. Use: <div use:dismiss={() => (open = false)}>
export function dismiss(node: HTMLElement, close: () => void) {
  let fn = close;
  const down = (e: PointerEvent) => { if (!node.contains(e.target as Node) && !(e.target as HTMLElement).closest?.('[data-popover-toggle]')) fn(); };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); fn(); } };
  setTimeout(() => window.addEventListener('pointerdown', down, true));
  window.addEventListener('keydown', key, true);
  return {
    update(c: () => void) { fn = c; },
    destroy() { window.removeEventListener('pointerdown', down, true); window.removeEventListener('keydown', key, true); },
  };
}

// Reorder a list by dragging an item's grip with a finger or a pen (the browser's drag and drop
// only works with a mouse). Call from the grip's pointerdown; reports where it would land.
export function gripDrag(e: PointerEvent, o: { list: () => HTMLElement | undefined; over: (index: number, after: boolean) => void; drop: () => void; cancel: () => void }) {
  if (e.pointerType === 'mouse') return false;          // the mouse uses normal drag and drop
  e.preventDefault(); e.stopPropagation();
  const grip = e.currentTarget as HTMLElement;
  grip.setPointerCapture(e.pointerId);
  const items = () => [...(o.list()?.querySelectorAll<HTMLElement>('[data-id]') ?? [])];
  const move = (ev: PointerEvent) => {
    const list = items();
    let best = -1, after = false;
    for (let i = 0; i < list.length; i++) {
      const r = list[i].getBoundingClientRect();
      if (ev.clientY >= r.top && ev.clientY <= r.bottom) { best = i; after = ev.clientY > r.top + r.height / 2; break; }
      if (ev.clientY > r.bottom) { best = i; after = true; }
    }
    if (best >= 0) o.over(best, after);
  };
  const up = () => { cleanup(); o.drop(); };
  const cancel = () => { cleanup(); o.cancel(); };
  const cleanup = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', cancel); };
  grip.addEventListener('pointermove', move);
  grip.addEventListener('pointerup', up);
  grip.addEventListener('pointercancel', cancel);
  return true;
}

// Inline rename fields: focused with the text selected, so typing replaces the name.
export function focusSelect(node: HTMLInputElement) { queueMicrotask(() => { node.focus(); node.select(); }); }

// The context menu from the keyboard: the Menu key or Shift+F10 on a list opens the menu of its
// current item, placed at that item.
export function menuKey(e: KeyboardEvent, scope: HTMLElement | undefined, id: string | undefined, open: (ev: { clientX: number; clientY: number }, id: string) => void) {
  if (!(e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) || !id) return false;
  e.preventDefault();
  const el = scope?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
  const r = el?.getBoundingClientRect();
  open({ clientX: r ? r.left + 24 : 100, clientY: r ? r.bottom - 4 : 100 }, id);
  return true;
}

// A row of tabs the way the pattern goes: one Tab stop (the tab that's on), the arrows (and Home,
// End) go to the next one and open it.
export function tablist(node: HTMLElement) {
  const tabs = () => [...node.querySelectorAll<HTMLElement>('[role="tab"]')].filter((t) => !t.hasAttribute('disabled'));
  const sync = () => { const ts = tabs(), cur = ts.find((t) => t.getAttribute('aria-selected') === 'true') ?? ts[0]; for (const t of ts) t.tabIndex = t === cur ? 0 : -1; };
  const key = (e: KeyboardEvent) => {
    const ts = tabs(), i = ts.indexOf(document.activeElement as HTMLElement);
    if (i < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    const j = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % ts.length : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (i - 1 + ts.length) % ts.length
      : e.key === 'Home' ? 0 : e.key === 'End' ? ts.length - 1 : -1;
    if (j < 0) return;
    e.preventDefault(); e.stopPropagation();
    ts[j].focus(); ts[j].click();
  };
  const mo = new MutationObserver(sync);
  mo.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-selected', 'disabled'] });
  sync();
  node.addEventListener('keydown', key);
  return { destroy() { mo.disconnect(); node.removeEventListener('keydown', key); } };
}

// A row of like controls (group chips, the selection buttons, the colour swatches, a toolbar) as one
// Tab stop, not one per button (163 Tabs went round the Program view, R29-6): the arrows (and Home,
// End) move along, Tab goes on to the next part. The stop is the one last used, else the one that's
// on (pressed or current), else the first. Use: <div role="toolbar" aria-label="..." use:roving>
export function roving(node: HTMLElement, sel = 'button') {
  let last: HTMLElement | null = null;
  // (not by what's laid out: a row hidden by the layout and shown again has no mutation to sync on)
  const items = () => [...node.querySelectorAll<HTMLElement>(sel)].filter((b) => !b.hasAttribute('disabled'));
  const all = () => [...node.querySelectorAll<HTMLElement>(sel)];
  const sync = () => {
    const its = items();
    const cur = (last && its.includes(last) ? last : null) ?? its.find((b) => b.getAttribute('aria-pressed') === 'true' || b.getAttribute('aria-current') === 'true' || b.getAttribute('aria-checked') === 'true') ?? its[0];
    for (const b of all()) { const t = b === cur ? 0 : -1; if (b.tabIndex !== t) b.tabIndex = t; }
  };
  const key = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const its = items(), i = its.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    const j = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? Math.min(its.length - 1, i + 1) : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? Math.max(0, i - 1)
      : e.key === 'Home' ? 0 : e.key === 'End' ? its.length - 1 : -1;
    if (j < 0) return;
    e.preventDefault(); e.stopPropagation();
    its[j].focus();
  };
  const focus = (e: FocusEvent) => { const t = (e.target as HTMLElement).closest?.(sel) as HTMLElement | null; if (t && node.contains(t)) { last = t; sync(); } };
  const mo = new MutationObserver(() => sync());
  mo.observe(node, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-pressed', 'aria-current', 'disabled', 'hidden'] });
  sync();
  node.addEventListener('keydown', key);
  node.addEventListener('focusin', focus);
  return { destroy() { mo.disconnect(); node.removeEventListener('keydown', key); node.removeEventListener('focusin', focus); } };
}

// A 0..1 slider read out as a percentage ("70 %", not "0.7"): use:asPercent={value}
export function asPercent(el: HTMLInputElement, v: number | undefined) {
  const set = (x: number | undefined) => el.setAttribute('aria-valuetext', `${Math.round((x ?? +el.value) * 100)} %`);
  set(v);
  return { update: set };
}

// While a take or a render runs: the dev server holds its hot updates (vite.config.ts, one reload
// after), and leaving or reloading the page asks first (the browser's own "Leave site?")
if (typeof window !== 'undefined') {
  const tab = Math.random().toString(36).slice(2);
  $effect.root(() => {
    $effect(() => { const on = ui.recording; if (import.meta.hot) import.meta.hot.send('luxdmx:busy', { id: tab, on }); });
  });
  window.addEventListener('beforeunload', (e) => { if (ui.recording) { e.preventDefault(); e.returnValue = ''; } });
}
