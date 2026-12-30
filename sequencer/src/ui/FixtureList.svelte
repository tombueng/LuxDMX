<script lang="ts">
  import { say } from './pointer.svelte';
  // The patch as a list of real objects: icon in its live colour, what it is, where it's patched,
  // how bright it is right now. Select like a file manager, drag to reorder, copy / paste / duplicate.
  import { untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import Hint from './Hint.svelte';
  import Help from './Help.svelte';
  import Lazy from './Lazy.svelte';
  import { lazy } from './lazy.svelte';
  // (the type editor and its channel wizard aren't in the start, R52-5)
  const FixtureEditor = lazy(() => import('./FixtureEditor.svelte'));
  import { app, type CellMaps } from '../app.svelte';
  import { spansOf, widthOfMissing } from '../model/pixelLayout';
  import { KIND_LABEL, channelMap, modeOf, typeLabel } from '../model/library';
  import { PYRO_CHIP, RISK_HINT, RISK_LABEL, riskOf, RISK_SHORT } from '../model/safety';
  import { isPyro } from '../model/pyro';
  import { levelOf, lookColor } from '../engine/cuelook';
  import { ui, listKeys, navKeys, gripDrag, menuKey } from './ui.svelte';
  import { addLights } from './opening';
  import { venueOnStage } from './leave';
  import { fixtureActions, fixtureMenu, setThemUp } from './actions';
  import { viewShown } from './shown.svelte';
  import { fixtureMatches, parseFixtureQuery } from '../model/fixtureFilter';
  import type { FixtureType } from '../model/types';

  let editType = $state<FixtureType | null>(null);
  let editAt = $state<{ universe: number; address: number } | undefined>();
  let anchor = $state<string | null>(null);       // last clicked, for Shift ranges
  let drag = $state<string[] | null>(null);
  let dropAt = $state<{ index: number; after: boolean } | null>(null);

  const width = (id: string) => app.modeOf(id)?.channels.length ?? widthOfMissing(app.show.fixtures.find((f) => f.id === id)?.mode);
  const clash = $derived(app.clashing());
  const pastEnd = $derived(app.pastEnd());              // (its last channels past 512: cut off on the wire)
  const groupsOf = $derived(Object.fromEntries(app.show.fixtures.map((f) => [f.id, app.show.groups.filter((g) => g.fixtures.includes(f.id)).map((g) => g.name).join(', ')])));
  // A big rig gets a filter: by name, type, group, address ("17" finds the light at 17, "2.17" or
  // "u2 17" the one at 17 on universe 2, "u2" all of universe 2) or number ("#17"), model/fixtureFilter.ts
  let filter = $state('');
  const query = $derived(parseFixtureQuery(filter));
  const shown = (f: { id: string; name: string; typeId: string; address: number; universe: number; num?: number }) =>
    fixtureMatches(query, f, width(f.id), () => { const t = app.types.get(f.typeId); return `${f.name} ${t ? typeLabel(t) : ''} ${groupsOf[f.id] ?? ''}`; });
  const oneUni = $derived(new Set(app.show.fixtures.map((f) => f.universe)).size <= 1);
  // Each row's live colour and level (R46-11): taken from the stage 8 times a second, not every
  // frame, and a row is drawn again only when its own swatch changed. 173 rows at 40 to 60 Hz on a
  // big rig was work the eye can't follow in a list; the plan and the 3D still draw every frame.
  // Held while the view is hidden (hundreds of rows redrawn for nobody), caught up when it's shown.
  type Swatch = { css: string; on: boolean; lvl: number };
  const swatches = $state<Record<string, Swatch>>({});
  const viewOn = viewShown();
  const SWATCH_MS = 125;
  function takeSwatches() {
    const st = app.stage;
    for (const f of app.show.fixtures) {
      const l = st[f.id], lc = lookColor(l), on = lc.glow > 0.02, css = on ? lc.css : '', lvl = Math.round(levelOf(l) * 100), was = swatches[f.id];
      if (!was || was.css !== css || was.on !== on || was.lvl !== lvl) swatches[f.id] = { css, on, lvl };
    }
  }
  $effect(() => {
    if (!viewOn()) return;
    void app.show.fixtures.length;
    untrack(takeSwatches);
    const t = setInterval(() => untrack(takeSwatches), SWATCH_MS);
    return () => clearInterval(t);
  });
  const NO_SWATCH: Swatch = { css: '', on: false, lvl: 0 };
  const usage = $derived.by(() => {
    const u = new Map<number, number>();
    for (const f of app.show.fixtures) for (const s of spansOf(f, app.modeOf(f.id))) u.set(s.universe, (u.get(s.universe) ?? 0) + s.count);
    return [...u.entries()].sort((a, b) => a[0] - b[0]);
  });
  // (a big rig's many universes: one line saying how many and which are over-full, the chips on a
  // click, so they never push the lights out of the list)
  const MANY_UNIS = 4;
  // universes no connected box sends (with a box connected at all): their lights stay dark, said on
  // the universe's chip and the lights' addresses (a light typed onto universe 5 was dark without a word)
  const unreached = $derived.by(() => {
    void app.bridgeRev;
    const up = app.bridges.filter((b) => b.state === 'ready');
    return new Set(up.length ? usage.map(([u]) => u).filter((u) => !up.some((b) => b.reaches(u))) : []);
  });
  const overFull = $derived(usage.filter(([, n]) => n > 512).map(([u]) => u));
  const usedChannels = $derived(usage.reduce((a, [, n]) => a + n, 0));

  let listEl = $state<HTMLElement>();
  // A light selected on the stage (2D or 3D; on a big rig often far down this list): the list scrolls
  // to it, so the selection shows here too. Not when the list did the selecting (it's in view).
  $effect(() => {
    const sel = app.selected, id = sel[sel.length - 1];
    if (!id || !listEl) return;
    untrack(() => {
      if (listEl!.contains(document.activeElement)) return;
      listEl!.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
    });
  });
  const nav = navKeys({ ids: () => app.show.fixtures.filter((f) => shown(f)).map((f) => f.id), sel: () => app.selected, set: (ids) => { app.selected = ids; },
    open: (id) => { if (app.selected.length > 1 && app.selected.includes(id)) ui.patchMany = [...app.selected]; else ui.patch = id; }, scope: () => listEl, move: (ids, to) => app.moveFixtures(ids, to) });
  // While filtered, select-all and Shift ranges take the rows you can see, nothing hidden.
  const visible = () => app.show.fixtures.filter((f) => shown(f)).map((f) => f.id);
  const keys = listKeys({ copy: () => copy(), cut: () => cut(), paste: () => paste(), duplicate: () => dup(), del: () => del(), all: () => { app.selected = visible(); } });
  function click(e: MouseEvent, id: string) {
    if (e.shiftKey && anchor && visible().includes(anchor)) {
      const ids = visible(), a = ids.indexOf(anchor), b = ids.indexOf(id);
      app.selected = [...new Set([...app.selected, ...ids.slice(Math.min(a, b), Math.max(a, b) + 1)])];
    } else app.select(id, e.ctrlKey || e.metaKey || ui.addSel);
    anchor = id;
  }
  const { copy, cut, paste, duplicate: dup, remove: del, group } = fixtureActions;
  // ---- venues: the same show on tonight's rig (one pick), saved from the patch as it is now
  const curVenue = $derived(app.show.venues?.find((v) => v.id === app.show.venue));
  const changedV = $derived(!!curVenue && app.venueChanged());
  const nameTaken = (v: string) => (app.show.venues ?? []).some((x) => x.name.trim().toLowerCase() === v.trim().toLowerCase()) ? 'There is a venue with that name: pick it in the menu and save it again, or use another name' : '';
  async function venueMenu(e: MouseEvent) {
    const vs = app.show.venues ?? [];
    ui.openMenu(e, [
      ...vs.map((v) => ({ label: `${v.name}${v.id === app.show.venue ? ' (tonight)' : ''}`, icon: v.id === app.show.venue ? 'check' : 'folder', run: async () => {
        // (patch changes since the venue was saved aren't thrown away without asking)
        if ((v.id !== app.show.venue || changedV) && !(await venueOnStage(v.name))) return;
        if (curVenue && curVenue.id !== v.id && changedV && await ui.confirm(`Save the changes to ${curVenue.name} first?`, `The patch was changed since ${curVenue.name} was saved. Save it, then go to ${v.name}? (Cancel goes without saving; Undo brings the changes back.)`, `Save ${curVenue.name}`, false)) app.saveVenue(curVenue.name, curVenue.id);
        const n = app.useVenue(v.id), over = app.clashing().size, gone = app.venueMissing;
        ui.toast(`${v.name}: every light on its address there${over ? `, but ${over} overlap (the red ones)` : ''}${n ? `. ${n} added since ${n > 1 ? 'weren\'t' : 'wasn\'t'} there: not here tonight (right-click, Here again, and save ${v.name} again to take ${n > 1 ? 'them' : 'it'} in)` : ''}${app.venueMade ? `. ${app.venueMade[0].toUpperCase()}${app.venueMade.slice(1)}` : ''}${app.output === 'blind' ? '. Blind: the stage has the look it had' : ''}`, 7000);
        // (a light whose type there isn't in this show: not sent a layout it doesn't have)
        if (gone.length) ui.warn(`${gone.length === 1 ? gone[0] : `${gone.length} lights`}: ${gone.length === 1 ? 'its' : 'their'} fixture type for ${v.name} isn't in this show, so ${gone.length === 1 ? 'it is' : 'they are'} not here tonight. Give ${gone.length === 1 ? 'it' : 'them'} a type (Replace) and save ${v.name} again.`, 12000);
      } })),
      ...(curVenue ? [{ label: `Save the patch as ${curVenue.name} again`, icon: 'save', run: () => { app.saveVenue(curVenue!.name, curVenue!.id); ui.toast(`${curVenue!.name} saved: every light's address, how it hangs, who's not there, and the focus`); } }] : []),
      { label: vs.length ? 'Save the patch as another venue…' : 'Save the patch as a venue…', icon: 'plus', run: async () => {
        const name = (await ui.ask('Save the patch as a venue', '', { body: 'Every light\'s universe and address, how it hangs, which ones aren\'t there (right-click a light: Not here tonight), the room and the position presets (the focus). Pick the venue here before the gig and the lights go on their addresses.', ok: 'Save the venue', check: nameTaken }))?.trim();
        if (!name) return;
        app.saveVenue(name);
        ui.toast(`${name} saved. Change the patch for the next venue, save that too; then one pick per night.`, 6000);
      } },
      ...(curVenue ? [{ label: `Forget ${curVenue.name}`, icon: 'trash', run: async () => { if (await ui.confirm(`Forget ${curVenue!.name}?`, 'The lights stay where they are now; only the saved venue goes.')) app.forgetVenue(curVenue!.id); } }] : []),
      ...(!app.locked ? [{ label: 'Next to a house desk…', icon: 'sliders', run: () => (ui.modal = 'houseDesk') }] : []),
    ]);
  }
  function menu(e: MouseEvent, id: string) {
    const t = app.types.get(app.show.fixtures.find((x) => x.id === id)!.typeId);
    const items = fixtureMenu(id, [
      { label: t?.source === 'user' ? 'Edit fixture type…' : 'Change the channel layout (a copy)…', icon: 'wizard', run: () => { const f = app.show.fixtures.find((x) => x.id === id); editAt = f ? { universe: f.universe, address: f.address } : undefined; editType = t ?? null; } },
    ]);
    items.splice(items.length - 2, 0, { label: 'Move up', icon: 'up', keys: 'Alt+↑', run: () => moveBy(-1) }, { label: 'Move down', icon: 'down', keys: 'Alt+↓', run: () => moveBy(1) });
    ui.openMenu(e, items);
  }
  // A saved copy of a type: the selected fixtures of the old type use the new one.
  // (more lights of that model than are selected: asked, all of them or only these. Four PARs with a
  // wrong channel order from the library, one fixed, three kept the wrong one, review 15)
  async function retype(id: string, cellMaps?: CellMaps) {
    const old = editType?.id;
    if (!old || old === id) return;
    const t = app.types.get(id), was = app.types.get(old);
    const same = app.show.fixtures.filter((f) => f.typeId === old), picked = same.filter((f) => app.selected.includes(f.id));
    let which = picked;
    if (same.length > picked.length) {
      const c = await ui.choose(`All ${same.length} ${t ? typeLabel(was ?? t) : 'lights of this model'}, or only ${picked.length === 1 ? picked[0].name : `these ${picked.length}`}?`,
        'The new channel layout is saved either way. Lights not given it keep the old one.', `All ${same.length}`, picked.length === 1 ? `Only ${picked[0].name}` : `Only these ${picked.length}`);
      if (c === 'ok') which = same;
    }
    app.checkpoint();
    const moved: string[] = [];
    for (const f of which) {
      const from = modeOf(was, f.mode);
      f.typeId = id; f.mode = t?.modes.find((m) => m.name === f.mode)?.name ?? t?.modes[0]?.name ?? f.mode;
      // (what the cues set by number goes with its channel in the new layout)
      const to = modeOf(t, f.mode);
      if (from && to) app.moveRawOf(f.id, channelMap(from, to));
      moved.push(f.id);
    }
    // (the lights moved to the adjusted copy: their looks follow its cells, like the type's own)
    if (cellMaps) app.remapCells(moved, cellMaps);
    app.settleCells(moved);
    app.markDirty(0);
    ui.toast(`${moved.length === 1 ? app.show.fixtures.find((f) => f.id === moved[0])?.name : `${moved.length} lights`} use${moved.length === 1 ? 's' : ''} the adjusted channels now`);
  }
  function moveBy(d: number) {
    const ids = app.show.fixtures.map((f) => f.id), idx = app.selected.map((x) => ids.indexOf(x));
    const lo = Math.min(...idx), hi = Math.max(...idx);
    if (d < 0 && lo > 0) app.moveFixtures(app.selected, lo - 1);
    else if (d > 0 && hi < ids.length - 1) app.moveFixtures(app.selected, hi + 2);
  }
  function dragStart(e: DragEvent, id: string) {
    if (!app.selected.includes(id)) app.select(id, false);
    drag = [...app.selected];
    e.dataTransfer?.setData('text/plain', 'luxdmx-fixtures');
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  }
  function dragOver(e: DragEvent, index: number) {
    if (!drag) return;
    e.preventDefault();
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    dropAt = { index, after: e.clientY > r.top + r.height / 2 };
  }
  function drop(e: DragEvent) {
    e.preventDefault();
    if (drag && dropAt) app.moveFixtures(drag, dropAt.index + (dropAt.after ? 1 : 0));
    drag = null; dropAt = null;
  }
  // A short panel (a laptop with the interface at 120 % or more: the cues take the bottom half)
  // keeps its rows: the hint goes (it's in the panel's "?" too), or there was no light left to see.
  let flH = $state(0);
  const short = $derived(flH > 0 && flH < 14 * ui.zoom * 26);
</script>

<div class="panel fl" data-marks="show" bind:clientHeight={flH}>
  <div class="row head">
    <h2>Fixtures</h2>
    <span class="chip">{app.show.fixtures.length}</span>
    <span class="grow"></span>
    <Help about="fixtures">
      <p><b>Fixtures</b> are your lights. Add them from the generic types (most cheap PARs fit one), the library of 2400+ fixtures, a GDTF / QLC+ file, or make your own type, even by trying the channels on the real fixture.</p>
      <p>{say('Click to select, Shift for a range, Ctrl for single ones. Drag to reorder: the order is the order effects run in. Right-click for more.')}</p>
    </Help>
    {#if app.show.fixtures.length}<button class="ghost venue" onclick={venueMenu} title="The rig per venue: where each light is at Club Rex, at the town hall, which aren't there. One pick per night." aria-haspopup="menu">{curVenue ? `${curVenue.name}${changedV ? ' (changed)' : ''}` : 'Venue'}</button>{/if}
    <button class="primary" onclick={addLights}><Icon name="plus" />Add</button>
  </div>
  {#if app.show.fixtures.length && !short}<Hint>Your lights: select them here or on the stage, then set them in the programmer.</Hint>{/if}

  <!-- Always there (buttons greyed out without a selection), so the list never jumps under the mouse. -->
  {#if app.show.fixtures.length}
    <div class="toolbar selbar" class:none={!app.selected.length}>
      {#if app.selected.length}<span class="muted">{app.selected.length} selected</span>{/if}<span class="grow"></span>
      <button class="ghost" title={app.selected.length ? 'Set up the selected lights: which one is it, how it hangs, marks, beam size' : 'Set up all the lights: which one is which, how they hang, marks, beam size'} aria-label="Set up lights" onclick={() => setThemUp(app.selected.length ? app.selected : app.show.fixtures.map((f) => f.id))}><Icon name="wizard" /></button>
      <button class="ghost" title="Copy (Ctrl+C)" aria-label="Copy fixtures" onclick={copy} disabled={!app.selected.length}><Icon name="copy" /></button>
      <button class="ghost" title="Cut (Ctrl+X)" aria-label="Cut fixtures" onclick={cut} disabled={!app.selected.length}><Icon name="cut" /></button>
      <button class="ghost" title="Paste (Ctrl+V)" aria-label="Paste fixtures" onclick={paste}><Icon name="paste" /></button>
      <button class="ghost" title="Duplicate (Ctrl+D)" aria-label="Duplicate fixtures" onclick={dup} disabled={!app.selected.length}><Icon name="duplicate" /></button>
      <button class="ghost" title="Make a group" aria-label="Group fixtures" onclick={group} disabled={!app.selected.length}><Icon name="group" /></button>
      <button class="ghost danger" title="Remove (Del)" aria-label="Remove fixtures" onclick={del} disabled={!app.selected.length}><Icon name="trash" /></button>
    </div>
  {/if}

  {#if app.show.fixtures.length === 0}
    <!-- quiet: one way in, the stage's Add lights (four "add" buttons at once on an empty show were a
         jumble); this list's own + Add is up there -->
    <div class="empty">
      <p class="muted">No lights yet: <b>Add</b> brings them in.</p>
    </div>
  {:else}
    {#if app.show.fixtures.length > 12 || filter}
      <input class="filter" data-selects type="search" bind:value={filter} placeholder="Filter: name, type, 2.17 or #5" aria-label="Filter fixtures" />
    {/if}
    <ul class="olist" tabindex="0" role="listbox" aria-label="Fixtures" aria-multiselectable="true" bind:this={listEl}
        aria-activedescendant={app.selected.length && app.show.fixtures.some((f) => f.id === app.selected[app.selected.length - 1] && shown(f)) ? `fixopt-${app.selected[app.selected.length - 1]}` : undefined}
        onkeydown={(e) => { if (menuKey(e, listEl, app.selected[app.selected.length - 1], (p, id) => menu(p as MouseEvent, id))) return; if (!nav(e)) keys(e); }}>
      {#each app.show.fixtures as f, i (f.id)}
        {#if shown(f)}
        {@const sw = swatches[f.id] ?? NO_SWATCH}
        {@const kind = app.kinds[f.id] ?? 'other'}
        {@const t = app.types.get(f.typeId)}
        {@const risk = app.modeOf(f.id)?.laser ? 'hazard' : riskOf(app.modeOf(f.id)?.channels.map((c) => c.attr) ?? [])}
        {@const pyro = isPyro(app.modeOf(f.id))}
        <!-- svelte-ignore a11y_click_events_have_key_events (the listbox handles the keys) -->
        <li class="oitem" class:sel={app.selected.includes(f.id)} class:clash={clash.has(f.id) || pastEnd.has(f.id)} class:absent={!!f.absent} role="option" id="fixopt-{f.id}" aria-selected={app.selected.includes(f.id)} data-id={f.id} data-selects
            class:drop-before={dropAt?.index === i && !dropAt.after} class:drop-after={dropAt?.index === i && dropAt.after}
            draggable="true" ondragstart={(e) => dragStart(e, f.id)} ondragover={(e) => dragOver(e, i)} ondrop={drop}
            ondragend={() => { drag = null; dropAt = null; }}
            onclick={(e) => click(e, f.id)} ondblclick={() => (ui.patch = f.id)} oncontextmenu={(e) => menu(e, f.id)}
            data-fixture={f.name}>
          <span class="grip" aria-hidden="true" onpointerdown={(e) => {
            if (!app.selected.includes(f.id)) app.select(f.id, false);
            const ids = [...app.selected];
            gripDrag(e, { list: () => listEl, over: (index, after) => (dropAt = { index, after }),
              drop: () => { if (dropAt) app.moveFixtures(ids, dropAt.index + (dropAt.after ? 1 : 0)); dropAt = null; }, cancel: () => (dropAt = null) });
          }}><Icon name="grip" size={14} /></span>
          <span class="ico" style="color:{sw.on ? sw.css : 'var(--muted)'};background:{sw.on ? sw.css.replace('rgb', 'rgba').replace(')', ',.16)') : 'transparent'}" title={KIND_LABEL[kind]}>
            <Icon name={kind} size={18} />
          </span>
          {#if f.num}<span class="num" title="Its number: the console and typed commands go by it">{f.num}</span>{/if}
          <span class="txt">
            <span class="nm" title={f.name}>{f.name}</span>
            <span class="faint">{t ? typeLabel(t) : `type missing: ${f.typeId}`}{t && t.modes.length > 1 ? ` · ${f.mode}` : ''}{groupsOf[f.id] ? ` · ${groupsOf[f.id]}` : ''}</span>
          </span>
          <!-- (a type this show doesn't carry: dark, said, with the way to give it one, R50-6) -->
          {#if !t}<button class="chip missing" onclick={(e) => { e.stopPropagation(); ui.replace = f.id; }} title="Its fixture type ({f.typeId}) isn't in this show: it stays dark. Pick what it is, or find it in the library">type missing</button>{/if}
          <!-- (short on the row, so the light's name keeps its room; the whole of it in the title) -->
          <!-- (armed: striped, safe: plain; the top bar says it in words) -->
          <!-- (a pyro node: never "a light, safe to try", R47-9) -->
          {#if pyro}<span class="chip risk hazard pyro" class:armed={app.sfxArmed} aria-label="{PYRO_CHIP.label}{app.sfxArmed ? ', armed' : ', safe'}" title="{PYRO_CHIP.label}: {PYRO_CHIP.hint}{app.sfxArmed ? ' Armed right now.' : ' Safe right now (not armed).'}">{PYRO_CHIP.short}</span>
          {:else if risk !== 'light'}<span class="chip risk {risk}" class:armed={app.sfxArmed && (risk === 'once' || risk === 'hazard')} aria-label="{RISK_LABEL[risk]}{(risk === 'once' || risk === 'hazard') ? (app.sfxArmed ? ', armed' : ', safe') : ''}" title="{RISK_LABEL[risk]}: {RISK_HINT[risk]}{(risk === 'once' || risk === 'hazard') ? (app.sfxArmed ? ' Armed right now.' : ' Safe right now (not armed).') : ''}">{RISK_SHORT[risk]}</span>{/if}
          {#if f.absent}<span class="chip away" title="Not here tonight: kept in every look, nothing goes out to it (right-click: Here again)">not here</span>{/if}
          <span class="chip addr" class:nobox={unreached.has(f.universe)} title={clash.has(f.id) ? 'Overlaps another fixture!' : pastEnd.has(f.id) ? `Its last channels run past 512 and never reach the light: move it to an earlier address or the next universe` : unreached.has(f.universe) ? `No connected box sends universe ${f.universe}: this light stays dark` : `Universe ${f.universe}, DMX ${f.address} to ${f.address + width(f.id) - 1}`}>{#if clash.has(f.id) || pastEnd.has(f.id)}<span aria-hidden="true">⚠ </span>{/if}{oneUni ? f.address : `U${f.universe} · ${f.address}`}</span>
          <span class="lvl" title="Intensity right now"><span style="height:{sw.lvl}%"></span></span>
        </li>
        {/if}
      {/each}
    </ul>
    <div class="usage">
      {#if usage.length <= MANY_UNIS}
        {#each usage as [u, n] (u)}
          <span class="chip" class:orange={n > 512} class:nobox={unreached.has(u)} title={unreached.has(u) ? `No connected box sends universe ${u}: these lights stay dark. A box's output set to ${u}, or the lights on the universe a box sends` : `Channels used on universe ${u}`}>U{u}: {n}/512{unreached.has(u) ? ' · no box' : ''}</span>
        {/each}
      {:else}
        <details class="many">
          <summary title="Channels used on each universe">{usage.length} universes · {usedChannels.toLocaleString('en')} channels{#if overFull.length} · <span class="over">{overFull.map((u) => `U${u}`).join(', ')} over 512</span>{/if}</summary>
          <div class="unis">
            {#each usage as [u, n] (u)}
              <span class="chip" class:orange={n > 512} title="Channels used on universe {u}">U{u}: {n}/512</span>
            {/each}
          </div>
        </details>
      {/if}
      <!-- (lights sharing channels: said down here too, with a way to them: in a long list the row's
           mark was out of sight) -->
      {#if clash.size}<button class="ghost sm clashnote" onclick={() => { app.selected = app.show.fixtures.filter((f) => clash.has(f.id)).map((f) => f.id); }} title="Select the lights whose addresses overlap"><span aria-hidden="true">⚠ </span>{clash.size} overlap{clash.size === 1 ? 's' : ''}</button>{/if}
      {#if pastEnd.size}<button class="ghost sm clashnote" onclick={() => { app.selected = app.show.fixtures.filter((f) => pastEnd.has(f.id)).map((f) => f.id); }} title="Select the lights whose last channels run past 512"><span aria-hidden="true">⚠ </span>{pastEnd.size} past 512</button>{/if}
      <button class="ghost sm check" onclick={() => (ui.modal = 'patchCheck')} title="Light one fixture at a time to check the addresses in the room"><Icon name="sun" size={13} />Check the patch</button>
    </div>
  {/if}
</div>

{#if editType}<Lazy of={FixtureEditor} modal type={editType} at={editAt} onclose={() => (editType = null)} onsaved={retype} />{/if}

<style>
  .fl { display: flex; flex-direction: column; gap: .4rem; min-height: 0; height: 100%; }
  .head { flex-wrap: nowrap; }
  .selbar { padding: .2rem .3rem; background: #ffaa1c0d; border-radius: var(--radius-s); flex-wrap: nowrap; min-height: 2.1rem; }
  .selbar.none { background: none; }
  .selbar .muted { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .olist { overflow: auto; min-height: 0; flex: 1; outline: none; }
  .ico { width: 30px; height: 30px; border-radius: 8px; display: grid; place-items: center; flex: none; transition: background .1s; }
  .txt { display: flex; flex-direction: column; min-width: 0; flex: 1; }
  .nm { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 550; }
  .txt .faint { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .addr { font-variant-numeric: tabular-nums; }
  .clash .addr { color: var(--pink); border-color: var(--pink); }
  .absent { opacity: .55; } .chip.away { border-style: dashed; }
  .chip.missing { color: var(--warm-ink, #ffd27a); border-color: currentColor; cursor: pointer; font: inherit; font-size: .72rem; }
  .clashnote { color: var(--pink); font-weight: 650; }
  .lvl { width: 5px; height: 26px; background: var(--line); border-radius: 3px; display: flex; align-items: flex-end; overflow: hidden; flex: none; }
  .lvl span { width: 100%; background: var(--orange); }
  .check { margin-left: auto; font-size: .78rem; padding: .1rem .4rem; }
  .filter { width: 100%; padding: .3rem .5rem; font-size: .85rem; }
  .usage { display: flex; gap: .3rem; flex-wrap: wrap; align-items: center; }
  .many { flex: 1; min-width: 0; font-size: .78rem; color: var(--muted); }
  .many summary { cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .many .over { color: var(--orange); }
  .many .unis { display: flex; gap: .3rem; flex-wrap: wrap; max-height: 6.4rem; overflow: auto; margin-top: .3rem; }
  .many[open] { flex-basis: 100%; }
  .empty { display: flex; flex-direction: column; align-items: center; text-align: center; gap: .5rem; padding: 1.5rem .5rem; color: var(--muted); }
  .risk { font-size: .7rem; white-space: nowrap; }
  .risk.atmosphere { color: var(--mist-ink, #9fb4c8); }
  .risk.once { color: var(--warm-ink, #e8c44a); border-color: #e8c44a55; }
  .risk.hazard { color: var(--hot-ink, #ff8a5c); border-color: #ff7a1c88; font-weight: 650; }
  /* armed: hazard stripes, not only a colour (filled and outlined in two reds read alike red-green blind) */
  .risk.armed { color: #fff; background: repeating-linear-gradient(135deg, #7a1d0c 0 4px, #b4400f 4px 8px); border-color: #ff7a1c; }
  .num { color: var(--muted); font-variant-numeric: tabular-nums; font-size: .8rem; min-width: 1.6em; text-align: right; flex: none; }
  /* (a shade lighter than the pink: 4.49:1 on the panel was just under what small text needs, R29-12) */
  .chip.nobox { color: var(--pink-ink, #ff5cc8); border-color: var(--pink); }
</style>
