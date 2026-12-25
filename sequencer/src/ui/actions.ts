// Fixture actions shared by the fixture list, the stage and the command palette: each one does
// its thing on the selection and says so (with Undo where something went away).
import { app } from '../app.svelte';
import { ui, type MenuItem } from './ui.svelte';
import { typeLabel } from '../model/library';
import { renumber } from '../model/numbers';

const n = (k: number, what = 'fixture') => `${k} ${what}${k > 1 ? 's' : ''}`;
// (copies of lights still in the show: they can do what those do in every look, one click)
const along = () => {
  const from = Object.values(app.pastedFrom);
  if (!from.length || !app.show.cueLists.some((l) => l.cues.some((q) => from.some((id) => q.values[id])))) return undefined;
  const one = app.show.fixtures.find((f) => f.id === from[0])?.name;
  return { label: new Set(from).size === 1 ? `Do what ${one} does` : 'Do what the originals do', run: () => { const c = app.pasteAlong(); ui.toast(`In ${c} look${c === 1 ? '' : 's'} now (Ctrl+Z takes it back)`); } };
};
export const fixtureActions = {
  async copy() { const k = await app.copyFixtures(); if (k) ui.toast(`Copied ${n(k)}`); },
  async cut() { const k = await app.cutFixtures(); if (k) app.toastUndo(`Cut ${n(k)}. Paste puts them back, Undo too.`); },
  async paste() { const k = await app.pasteFixtures(); ui.toast(k ? `Pasted ${n(k)} at free addresses${app.pasteNote}` : 'Nothing to paste', 8000, along()); },
  async duplicate() { if (await app.copyFixtures()) { const k = await app.pasteFixtures(); ui.toast(k ? `Duplicated ${n(k)}${app.pasteNote}` : 'No room for another one', 8000, along()); } },
  remove() {
    const k = app.selected.length;
    if (!k) return;
    const r = app.removeFixtures();
    const also = [r.cues ? `${k > 1 ? 'they were' : 'it was'} in ${r.cues} cue${r.cues > 1 ? 's' : ''}` : '', r.groups ? `${r.groups} empty group${r.groups > 1 ? 's' : ''} went too` : '',
      r.lists.length ? `the list${r.lists.length > 1 ? 's' : ''} only for ${k > 1 ? 'them' : 'it'} went too (${r.lists.join(', ')})` : '',
      r.also ? `${r.also} with nothing left to work on went too` : ''].filter(Boolean).join('; ');
    app.toastUndo(`Removed ${n(k)}${also ? ` (${also})` : ''}`);
  },
  async group() {
    const name = await ui.ask('New group', `Group ${app.show.groups.length + 1}`, { ok: 'Make the group' });
    if (name) { app.groupFromSelection(name); ui.toast(`Group "${name}" made`); }
  },
  // numbers for the selection, from one you type on (in list order: 101, 102, ...)
  async number() {
    const ids = app.show.fixtures.map((f) => f.id).filter((id) => app.selected.includes(id));
    if (!ids.length) return;
    const first = app.show.fixtures.find((f) => f.id === ids[0])?.num ?? 1;
    const v = await ui.ask(ids.length > 1 ? `Number the ${ids.length} lights from` : 'Its number', String(first), { label: 'Number', ok: 'Number', digits: true, check: (s) => (/^\d+$/.test(s) && +s >= 1 ? '' : 'A whole number from 1'), hint: ids.length > 1 ? 'They get this one and the ones after it, in the order of the list.' : 'What the console and typed commands go by.' });
    if (v === null) return;
    app.checkpoint();
    const why = renumber(app.show.fixtures, ids, Math.round(Number(v)));
    if (why) { ui.toast(why, 6000); return; }
    app.markDirty(0);
    app.toastUndo(ids.length > 1 ? `Numbered ${v} to ${Math.round(Number(v)) + ids.length - 1}` : `Number ${v}`);
  },
  selectSameType(id: string) {
    const f = app.show.fixtures.find((x) => x.id === id);
    if (f) app.selected = app.show.fixtures.filter((x) => x.typeId === f.typeId).map((x) => x.id);
  },
};

// Set up lights (ui/SetUpLights.svelte), on a step of it when one is said
export function setThemUp(ids: string[], step: typeof ui.setUpStep = null) {
  if (!ids.some((x) => app.kinds[x] && app.kinds[x] !== 'fog' && app.kinds[x] !== 'sfx' && app.kinds[x] !== 'laser')) { ui.toast('Nothing to set up here: smoke and the machines only need their address'); return; }
  ui.setUpStep = step; ui.setUp = [...ids];
}
// How they're mounted, for the whole selection when it's more than one (the patch dialog's Mounting tab)
export function mountThem(id: string) { ui.mountAll = app.selected.length > 1; ui.patchTab = 'mounting'; ui.patch = id; }

// The menu for a fixture (right-click in the list or on the stage). `extra` goes on top.
export function fixtureMenu(id: string, extra: MenuItem[] = []): MenuItem[] {
  if (!app.selected.includes(id)) app.select(id, false);
  const f = app.show.fixtures.find((x) => x.id === id)!;
  const t = app.types.get(f.typeId);
  const fog = app.caps(id).fog;
  return [
    app.selected.length > 1
      ? { label: `Patch the ${app.selected.length} selected…`, icon: 'edit', keys: 'Enter', run: () => (ui.patchMany = [...app.selected]) }
      : { label: 'Name, address, mode…', icon: 'edit', keys: 'Enter', run: () => { ui.patchTab = 'patch'; ui.patch = id; } },
    { label: app.selected.length > 1 ? `${f.name} broken? Another light in its place…` : 'Broken? Another light in its place…', icon: 'update', run: () => (ui.replace = id) },
    // (another venue tonight: the DJ's own PARs stay in every look, get nothing, free their addresses)
    ...((() => { const sel = app.selected.includes(id) ? app.selected : [id], away = sel.filter((x) => app.show.fixtures.find((g) => g.id === x)?.absent).length, n = sel.length;
      return [away === n
        ? { label: n > 1 ? `The ${n} selected are here again` : 'Here again', icon: 'check', run: () => { app.setAbsent(sel, false); ui.toast(n > 1 ? `${n} lights are back: they get their looks again` : `${f.name} is back: it gets its looks again`); } }
        : { label: n > 1 ? `The ${n} selected: not here tonight` : 'Not here tonight', icon: 'eye', run: () => { app.setAbsent(sel, true); ui.toast(`${n > 1 ? `${n} lights` : f.name}: not here tonight. Kept in every look, nothing goes out to ${n > 1 ? 'them' : 'it'}, ${n > 1 ? 'their addresses are' : 'its address is'} free. "Here again" brings ${n > 1 ? 'them' : 'it'} back.`, 7000); } }]; })()),
    // (the design's profiles for the venue's real lights: one pick for all of them)
    ...(app.selected.length > 1 ? [{ label: `Replace the ${app.selected.length} selected with…`, icon: 'update', run: () => (ui.replaceMany = [...app.selected]) }] : []),
    // (the 3D stage opens, the camera flies to them)
    { label: app.selected.length > 1 ? `Show the ${app.selected.length} selected in 3D` : 'Show it in 3D', icon: 'eye', run: () => { ui.stage3d = true; ui.focus3d = Date.now(); } },
    // (does it light up, how it hangs, steered onto marks, its beam, all together)
    ...((() => { const n = app.selected.filter((x) => app.kinds[x] !== 'fog' && app.kinds[x] !== 'sfx' && app.kinds[x] !== 'laser' && !app.caps(x).fog).length; return n && !fog ? [{ label: n > 1 ? `Set up the ${n} lights…` : 'Set it up…', icon: 'wizard', run: () => setThemUp(app.selected) } as MenuItem] : []; })()),
    ...((() => { const heads = app.selected.filter((x) => app.kinds[x] === 'mover'); return heads.length && app.kinds[id] === 'mover' ? [{ label: 'Line up on marks…', icon: 'position', run: () => setThemUp(heads, 'marks') } as MenuItem] : []; })()),
    // (how it hangs and points, in 3D with just these lights: for the selection too)
    ...(app.selected.length > 1 || app.kinds[id] === 'mover' || app.kinds[id] === 'par' || app.kinds[id] === 'strobe' ? [{ label: app.selected.length > 1 ? `Mounting of the ${app.selected.length} selected…` : 'Mounting…', icon: 'position', run: () => mountThem(id) } as MenuItem] : []),
    // (a light that may move but whose profile doesn't say how: channels nobody named)
    // (a plain profile: most of its channels unnamed; not a fog machine or a PAR with a macro channel)
    ...((() => { const c = app.caps(id), chs = app.modeOf(id)?.channels ?? [], raw = chs.filter((x) => x.attr === 'raw').length;
      return !c.position && !c.fog && raw >= 2 && raw * 2 >= chs.length; })()
      ? [{ label: 'Find pan and tilt…', icon: 'position', run: () => (ui.panTiltFind = id) } as MenuItem] : []),
    ...extra,
    ...(fog ? [{ label: 'Make a fog timer for it…', icon: 'fog', run: () => fogTimer([id]) } as MenuItem] : []),
    { label: `Select all ${t ? typeLabel(t) : 'like it'} (${app.show.fixtures.filter((x) => x.typeId === f.typeId).length})`, icon: 'check', run: () => fixtureActions.selectSameType(id) },
    { label: app.selected.length > 1 ? `Number the ${app.selected.length} from…` : `Number (now ${f.num ?? '–'})…`, icon: 'edit', run: () => void fixtureActions.number() },
    { sep: true },
    { label: 'Copy', icon: 'copy', keys: 'Ctrl+C', run: fixtureActions.copy },
    { label: 'Cut', icon: 'cut', keys: 'Ctrl+X', run: fixtureActions.cut },
    { label: 'Paste', icon: 'paste', keys: 'Ctrl+V', run: fixtureActions.paste },
    { label: 'Duplicate', icon: 'duplicate', keys: 'Ctrl+D', run: fixtureActions.duplicate },
    { label: 'Make a group from the selection', icon: 'group', run: fixtureActions.group },
    { sep: true },
    { label: 'Remove', icon: 'trash', keys: 'Del', danger: true, run: fixtureActions.remove },
  ];
}

// A fog timer: one small dialog (how often, how long, which machines).
export function fogTimer(fixtures?: string[]) {
  if (!app.show.fixtures.some((f) => app.caps(f.id).fog)) { ui.toast('There is no fog or haze machine in the patch'); return; }
  ui.fogFor = fixtures;
  ui.modal = 'fogTimer';
}

// Colours from a picture (a poster, an album cover, a photo of the room): pick it, they become
// colour presets; with lights selected the message offers a colour fade through them.
export function colorsFromPicture(file?: File) {
  const run = async (f: File) => {
    if (!f.type.startsWith('image/')) return ui.toast('That is not a picture');
    try {
      const cols = await app.colorsFromPicture(f, f.name);
      if (!cols.length) return ui.toast('No clear colours in that picture');
      const base = f.name.replace(/\.[^.]+$/, '').slice(0, 18) || 'Picture';
      // the lights selected now: by the time the button is pressed the selection may have moved on
      const ids = app.selected.filter((id) => app.caps(id).color);
      ui.toast(`${cols.length} colours from "${f.name}" are colour presets now (Ctrl+Z takes them away)`, 8000,
        ids.length ? { label: 'Fade through them on the selection', run: () => {
          app.selected = ids.filter((id) => app.show.fixtures.some((x) => x.id === id));
          if (app.selected.length) app.colorFadeWith(cols, `${base} colours`);
        } } : undefined);
    } catch { ui.toast("Couldn't read that picture"); }
  };
  if (file) return run(file);
  const input = document.createElement('input');
  input.type = 'file'; input.accept = 'image/*';
  input.onchange = () => { const f = input.files?.[0]; if (f) run(f); };
  input.click();
}
