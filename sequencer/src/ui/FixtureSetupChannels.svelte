<script lang="ts">
  // A light's mode, channel by channel (the patch dialog's Channels tab), to hold next to the DMX
  // table in its manual and to try on the real light: every channel has a slider that sends that
  // value (in the programmer, so Blind and the machines' arming apply as everywhere), and what a
  // channel does can be changed right here, for all lights of the type or only for this one (a copy
  // of the type). A ring or a matrix shows one pixel's channels, standing for all of them. Its other
  // modes say plainly what picking one does: the channel count, and which lights after it move.
  import { onDestroy, onMount, tick } from 'svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { ATTR_GROUPS, ATTR_LABEL } from './attrs';
  import { channelRows, modeChange, type PatchedLight } from '../model/fixtureSetup';
  import { channelAt, isSplit } from '../model/pixelLayout';
  import type { Channel, ChannelAttr } from '../model/types';
  import { respan } from '../model/library';

  let { id }: { id: string } = $props();
  const f = $derived(app.show.fixtures.find((x) => x.id === id));
  const t = $derived(f ? app.types.get(f.typeId) : undefined);
  const m = $derived(app.modeOf(id));
  const patched = $derived(app.show.fixtures.map((x): PatchedLight => ({ id: x.id, name: x.name, universe: x.universe, address: x.address, channels: app.modeOf(x.id)?.channels.length ?? 1 })));
  const others = $derived(t && m ? t.modes.filter((x) => x.name !== m.name).map((x) => ({ mode: x, c: modeChange(patched, id, x.channels.length) })) : []);
  const same = $derived(f ? app.show.fixtures.filter((x) => x.typeId === f.typeId).map((x) => x.id) : []);
  const plural = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'}`;

  // ---- editing: a copy of the mode's channels until it's saved
  let draft = $state<Channel[] | null>(null);
  const chans = $derived(draft ?? m?.channels ?? []);
  const dirty = $derived(!!draft && !!m && JSON.stringify($state.snapshot(draft)) !== JSON.stringify(m.channels));
  function edit() { if (m) draft = JSON.parse(JSON.stringify(m.channels)); }
  function cancel() { draft = null; openRanges = null; fixing = null; }
  // Opened to put one channel right (Check the patch: "that's not what it did", R37-6): editing at
  // once, that channel's row marked and its "Does" in focus, said what it should have done
  let fixing = $state<{ ch: number; wanted: string } | null>(null);
  onMount(() => {
    const fx = ui.patchFix;
    if (!fx || fx.id !== id) return;
    ui.patchFix = null;
    edit();
    fixing = { ch: fx.ch, wanted: fx.wanted };
    void tick().then(() => {
      const sel = document.querySelector<HTMLSelectElement>(`.chan tr[data-ch="${fx.ch + 1}"] select`);
      sel?.scrollIntoView({ block: 'center' }); sel?.focus();
    });
  });

  // ---- a ring or a matrix: each pixel has the same channels, so one pixel stands for all of them
  const cellOf = $derived(chans.map((c) => c.cell));
  const cells = $derived(cellOf.reduce<number>((a, c) => Math.max(a, (c ?? -1) + 1), 0));
  const pixels = $derived(cells > 1 && !!m?.layout);
  // the channel indexes of each pixel, and the k-th channel of every pixel
  const perCell = $derived.by(() => { const out: number[][] = Array.from({ length: cells }, () => []); cellOf.forEach((c, i) => { if (c !== undefined) out[c]?.push(i); }); return out; });
  const kth = (k: number) => perCell.map((list) => list[k]).filter((i) => i !== undefined);
  // the rows shown: [the channel, the channels it stands for]
  const rows = $derived.by((): { i: number; all: number[] }[] => {
    if (!pixels) return chans.map((_, i) => ({ i, all: [i] }));
    const out: { i: number; all: number[] }[] = [];
    chans.forEach((c, i) => { if (c.cell === undefined) out.push({ i, all: [i] }); });
    (perCell[0] ?? []).forEach((i, k) => out.push({ i, all: kth(k) }));
    return out.sort((a, b) => a.i - b.i);
  });
  const fineOf = $derived(m && f ? channelRows({ ...m, channels: chans }, f.address).map((r) => r.fineOf) : []);
  // (on a pixel, the name without its number: "Red 1" stands for every pixel's red)
  const plain = (c: Channel) => (pixels && c.cell !== undefined ? c.name.replace(/\s*\d+$/, '') : c.name);

  const labelOf = (attr: ChannelAttr) => (ATTR_LABEL[attr] ?? attr).split(' (')[0];
  function setAttr(all: number[], attr: ChannelAttr) {
    if (!draft) return;
    const label = labelOf(attr);
    for (const i of all) {
      const c = draft[i];
      if (!c) continue;
      // (a name that only said what it did says the new thing: "Red" made green is "Green")
      const said = c.name === labelOf(c.attr);
      c.attr = attr;
      if (pixels && c.cell !== undefined) c.name = `${label} ${c.cell + 1}`;
      else if (said) c.name = label;
    }
  }
  function setName(all: number[], name: string) {
    if (!draft) return;
    for (const i of all) { const c = draft[i]; if (c) c.name = pixels && c.cell !== undefined ? `${name} ${c.cell + 1}` : name; }
  }
  function setDefault(all: number[], v: number) {
    if (!draft) return;
    for (const i of all) { const c = draft[i]; if (!c) continue; if (Number.isFinite(v) && v > 0) c.default = Math.min(255, Math.round(v)); else delete c.default; }
  }
  function setFine(i: number, on: boolean) { if (draft?.[i]) { if (on) draft[i].fine = true; else delete draft[i].fine; } }
  let openRanges = $state<number | null>(null);
  // the part of the channel it will use with these ranges, as Save works it out (R44-1)
  function spanNow(c: Channel, was?: Channel): [number, number] | undefined {
    const x = JSON.parse(JSON.stringify($state.snapshot(c))) as Channel;
    respan(x, was);
    return x.span;
  }
  function addRange(c: Channel) {
    const last = c.ranges?.[c.ranges.length - 1];
    if (!c.ranges) c.ranges = [];
    c.ranges.push({ from: last ? Math.min(255, last.to + 1) : 0, to: 255, label: 'Range', kind: 'other' });
  }

  // saved for every light of this type (a type of your own changes in place, any other becomes a
  // copy the lights use), or for this light only (always a copy)
  function save(only: boolean) {
    if (!t || !m || !f || !draft) return;
    const channels = JSON.parse(JSON.stringify($state.snapshot(draft))) as Channel[];
    for (const c of channels) {
      if (c.ranges) c.ranges = c.ranges.filter((r) => r.to >= r.from).map((r) => ({ ...r, from: Math.max(0, Math.min(255, r.from)), to: Math.max(0, Math.min(255, r.to)) }));
      if (c.ranges && !c.ranges.length) delete c.ranges;
    }
    app.toastUndo(app.changeChannels(id, channels, only));
    draft = null; openRanges = null; fixing = null;
  }
  // Changes not saved when it goes (Done, the dialog closed, another tab): saved, for all the lights
  // of the type as Save does (Undo takes them back). "Throw the changes away" is how to drop them.
  onDestroy(() => { if (dirty) save(false); });

  // ---- trying it: a value per channel on the real light, held until let go
  const live = (i: number) => { if (!f) return 0; const w = channelAt(f, m, i); return app.frames.get(w.universe)?.[w.at] ?? 0; };
  const held = (i: number) => app.programmer[id]?.raw?.[String(i)];
  const heldAny = $derived(Object.keys(app.programmer[id]?.raw ?? {}).length > 0);
  const send = (all: number[], v: number | undefined) => app.setRawOf(id, all.map((i) => [i, v]));
  function allTo(what: 'default' | 'zero' | 'full') {
    if (!m) return;
    app.setRawOf(id, m.channels.map((c, i) => [i, what === 'default' ? c.default ?? 0 : what === 'zero' ? 0 : 255]));
  }
  function letGoAll() { if (!m) return; app.setRawOf(id, m.channels.map((_, i) => [i, undefined])); }
  const machine = $derived(!!f && (app.caps(id).fog || app.caps(id).sfx));

  function use(name: string, moves: { id: string; to: number }[]) {
    if (!f) return;
    const said = app.setMode(f.id, name, moves, true);
    app.toastUndo(`${f.name} now in ${name}${moves.length ? `; ${moves.length} light${moves.length === 1 ? '' : 's'} after it moved up` : ''}${said ? `. ${said}` : ''}`);
  }
  const num = (e: Event) => (e.target as HTMLInputElement).valueAsNumber;
  const where = (i: number) => { if (!f) return ''; const w = channelAt(f, m, i); return isSplit(f, m) ? `${w.universe}.${w.at + 1}` : `${w.at + 1}`; };
</script>

{#if f && m}
  <div class="chan">
    <p class="sum"><b>{m.name}</b>: {plural(m.channels.length, 'channel')}, {m.channels.length > 1 && !isSplit(f, m) ? `addresses ${f.address} to ${f.address + m.channels.length - 1}` : `address ${f.address}`} (universe {f.universe}){isSplit(f, m) ? `, over ${new Set(m.channels.map((_, i) => channelAt(f, m, i).universe)).size} universes` : ''}.
      <span class="faint">Check it against the DMX table in the light's manual (the light must be set to the same mode). Every slider sends to the real light.</span></p>

    <div class="bar">
      <span class="faint">Try:</span>
      <button onclick={() => allTo('default')} title="Every channel to its default">All to default</button>
      <button onclick={() => allTo('zero')} title="Every channel to 0">All to 0</button>
      <button onclick={() => allTo('full')} title="Every channel to 255 (machines only fire while armed)">All full</button>
      <button onclick={letGoAll} disabled={!heldAny} title="Give every channel back to the show">Let go of all</button>
      <span class="grow"></span>
      {#if !draft}<button onclick={edit} title="Change what each channel does, its name, its default and its named ranges">Change what the channels do…</button>{/if}
    </div>
    {#if heldAny && app.output === 'blind'}
      <p class="note" role="status">Blind: nothing new goes out, the light keeps its look.
        <button class="ghost link" onclick={() => app.askOnStage()}>Go on stage</button></p>
    {/if}
    {#if machine}<p class="faint small">A machine's fire channels only go out while the machines are armed.</p>{/if}
    <!-- (a light the profile says doesn't move, with channels enough to: a plain RDM profile, a file that got it wrong) -->
    {#if !app.caps(id).position && !app.caps(id).fog && !machine && m.channels.length >= 4}<p class="faint small">Does it move? <button class="ghost link" onclick={() => (ui.panTiltFind = id)}>Find pan and tilt…</button></p>{/if}
    {#if pixels}<p class="faint small">{plural(cells, 'pixel')} with the same channels: each row stands for that channel on every pixel, and its slider sets all of them.</p>{/if}

    {#if draft && fixing}
      <p class="fixnote" role="note">Channel {fixing.ch + 1} should be {fixing.wanted}, and the light did something else. Move its slider under <b>Try</b> to see what it really does, then pick that under <b>Does</b> (a channel that's off by one: check the ones next to it too). Then Save{t?.source === 'user' ? '' : ': your lights get a copy of the type with it, the library\'s own stays as it was'}.</p>
    {/if}
    <div class="tw">
      <table aria-label="The channels of {m.name}">
        <thead><tr><th scope="col">Ch</th><th scope="col">DMX</th><th scope="col">Name</th><th scope="col">Does</th>{#if draft}<th scope="col" title="Low byte of a 16-bit pair">Fine</th>{/if}<th scope="col">Default</th><th scope="col">Slots / ranges</th><th scope="col">Try</th></tr></thead>
        <tbody>
          {#each rows as r (r.i)}
            {@const c = chans[r.i]}
            {@const h = held(r.i)}
            <tr class:fine={!!fineOf[r.i]} class:held={h !== undefined} class:fix={fixing?.ch === r.i} data-ch={r.i + 1}>
              <td class="n">{r.i + 1}{#if r.all.length > 1}<small class="faint"> ×{r.all.length}</small>{/if}</td>
              <td class="n">{where(r.i)}</td>
              {#if draft}
                <td><input value={plain(c)} aria-label="Channel {r.i + 1} name" onchange={(e) => setName(r.all, (e.target as HTMLInputElement).value)} /></td>
                <td><select value={c.attr} aria-label="Channel {r.i + 1} does" onchange={(e) => setAttr(r.all, (e.target as HTMLSelectElement).value as ChannelAttr)}>
                  {#each ATTR_GROUPS as g (g.label)}<optgroup label={g.label}>{#each g.attrs as [a, l] (a)}<option value={a}>{l}</option>{/each}</optgroup>{/each}
                </select></td>
                <td><input type="checkbox" checked={!!c.fine} aria-label="Channel {r.i + 1} is the fine one" onchange={(e) => setFine(r.i, (e.target as HTMLInputElement).checked)} disabled={r.all.length > 1} /></td>
                <td><input class="num" type="number" min="0" max="255" value={c.default ?? 0} aria-label="Channel {r.i + 1} default" onchange={(e) => setDefault(r.all, num(e))} /></td>
                <td><button class="ghost rg" onclick={() => (openRanges = openRanges === r.i ? null : r.i)} aria-expanded={openRanges === r.i} disabled={r.all.length > 1}>{c.ranges?.length ? `${c.ranges.length} named` : 'add'}</button></td>
              {:else}
                <td>{plain(c)}</td>
                <td>{#if fineOf[r.i]}fine, with channel {fineOf[r.i]} (16 bit){:else}{ATTR_LABEL[c.attr] ?? c.attr}{/if}{#if c.span}<small class="faint"> (uses {c.span[0]} to {c.span[1]})</small>{/if}</td>
                <td class="n">{c.default ?? 0}</td>
                <td><div class="rg">{#each c.ranges ?? [] as g, gi (gi)}<button class="slot ghost" title="Send {g.from} to {g.to} (the middle)" onclick={() => send(r.all, Math.round((g.from + g.to) / 2))}>{#if g.color}<i style="background:{g.color}"></i>{/if}{g.label || '…'} <small class="faint">{g.from}–{g.to}</small></button>{/each}</div></td>
              {/if}
              <!-- (the cell stays a table cell: its row lines up; the flex row is inside) -->
              <td><div class="try">
                <input type="range" min="0" max="255" value={h ?? live(r.i)} aria-label="{plain(c)} value" oninput={(e) => send(r.all, num(e))} />
                <input class="v" type="number" min="0" max="255" value={h ?? live(r.i)} aria-label="{plain(c)} DMX value" onchange={(e) => { const v = num(e); if (Number.isFinite(v)) send(r.all, v); }} />
                <button class="x ghost" title="Give this channel back to the show" aria-label="Let go of {plain(c)}" disabled={h === undefined} onclick={() => send(r.all, undefined)}>×</button>
              </div></td>
            </tr>
            {#if draft && openRanges === r.i}
              <tr class="ranges"><td></td><td colspan="7">
                {#each c.ranges ?? [] as g, gi (gi)}
                  <div class="range">
                    <input type="number" min="0" max="255" bind:value={g.from} aria-label="From" /> – <input type="number" min="0" max="255" bind:value={g.to} aria-label="To" />
                    <input class="lbl" bind:value={g.label} aria-label="Range name" />
                    <select bind:value={g.kind} aria-label="Range kind">
                      <option value="other">other</option><option value="open">shutter open</option><option value="closed">shutter closed</option>
                      <option value="strobe">strobe</option><option value="slot">wheel slot</option>
                    </select>
                    {#if g.kind === 'slot'}<input type="color" value={g.color ?? '#ffffff'} aria-label="Slot colour" oninput={(e) => (g.color = (e.target as HTMLInputElement).value)} />{/if}
                    <button class="x ghost" onclick={() => c.ranges!.splice(gi, 1)} aria-label="Remove range">×</button>
                  </div>
                {/each}
                <button onclick={() => addRange(c)}>+ Range</button>
                {#if c.ranges?.length || c.span}
                  {@const sp = spanNow(c, m?.channels[r.i])}
                  {#if sp}<small class="faint span-now">Uses {sp[0]} to {sp[1]} of the channel (full sends {sp[1]})</small>{/if}
                {/if}
              </td></tr>
            {/if}
          {/each}
        </tbody>
      </table>
    </div>

    {#if draft}
      <div class="bar save" role="group" aria-label="Save the channels">
        {#if dirty}
          <button class="primary" onclick={() => save(false)}>{same.length > 1 ? `Save for all ${same.length} lights of this type` : t?.source === 'user' ? 'Save it to the type' : 'Save'}</button>
          {#if same.length > 1}<button onclick={() => save(true)}>Only for {f.name}</button>{/if}
        {:else}<span class="faint">Change a name, what a channel does, a default or a range: Save shows up here.</span>{/if}
        <!-- ("Done" is the dialog's own button: this one only leaves the editing) -->
        <button class="ghost" onclick={cancel}>{dirty ? 'Throw the changes away' : 'Stop editing'}</button>
      </div>
      <p class="faint small">{t?.source === 'user' ? 'This type is your own: saving for all changes it for every light that uses it.' : 'A type from the library stays as it is: the lights get a copy with your changes.'} Adding or removing channels: Change the channel layout in the fixture list's menu.</p>
    {/if}

    {#if others.length}
      <h3>Its other modes</h3>
      <ul class="modes">
        {#each others as o (o.mode.name)}
          {@const c = o.c}
          <li>
            <span class="mn"><b>{o.mode.name}</b> <span class="faint">{plural(o.mode.channels.length, 'channel')}</span></span>
            <span class="what">
              {#if c.delta === 0}The same number of channels: the addresses stay.
              {:else if c.delta < 0}{plural(-c.delta, 'channel')} fewer: it uses {f.address} to {c.end}{#if c.freed}, {c.freed[0]} to {c.freed[1]} come free{/if}.
              {:else}{plural(c.delta, 'channel')} more: it uses {f.address} to {c.end}.
                {#if c.past}<span class="err">{plural(c.past, 'channel')} past 512, the end of the universe.</span>{/if}
                {#if c.moves.length}It would run into {c.moves[0].name}: {c.moves.map((mv) => `${mv.name} ${mv.from} → ${mv.to}`).join(', ')} (set them on the lights too).{/if}
                {#if c.stuck}<span class="err">{c.stuck} would then run past 512.</span>{/if}
              {/if}
            </span>
            <span class="acts">
              <button onclick={() => use(o.mode.name, [])}>Use it</button>
              {#if c.moves.length && !c.stuck}<button class="primary" onclick={() => use(o.mode.name, c.moves)}>Use it, move the {plural(c.moves.length, 'light')} after it</button>{/if}
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
{/if}

<style>
  .chan { display: flex; flex-direction: column; gap: .6rem; }
  .sum { margin: 0; }
  .bar { display: flex; gap: .3rem; align-items: center; flex-wrap: wrap; }
  .bar button { padding: .2rem .6rem; font-size: .85rem; }
  .bar .grow { flex: 1; }
  .tw { max-height: 52vh; overflow: auto; border: 1px solid var(--line); border-radius: var(--radius-s); }
  table { width: 100%; border-collapse: collapse; font-size: .85rem; }
  th { position: sticky; top: 0; z-index: 1; background: var(--panel2); text-align: left; color: var(--muted); font-weight: 600; padding: .3rem .5rem; }
  td { padding: .25rem .5rem; border-top: 1px solid var(--line); vertical-align: middle; }
  td.n { font-variant-numeric: tabular-nums; text-align: right; width: 3em; white-space: nowrap; }
  td > input:not([type=checkbox]):not([type=range]):not([type=number]), td > select { min-width: 0; width: 100%; }
  /* (a byte, 0 to 255, whole next to the spin arrows) */
  .num, .try .v, .range input[type=number] { width: calc(3ch + 2.9em); min-width: calc(3ch + 2.9em); padding-inline: .3rem; }
  tr.fine td { color: var(--muted); }
  tr.held { background: #ffaa1c14; }
  tr.fix { outline: 2px solid var(--orange); outline-offset: -2px; }
  .fixnote { margin: 0 0 .5rem; padding: .45rem .6rem; border-left: 3px solid var(--orange); background: color-mix(in srgb, var(--orange) 10%, transparent); border-radius: var(--radius-s); }
  .rg { display: flex; flex-wrap: wrap; gap: .2rem .4rem; }
  .slot { white-space: nowrap; padding: .05rem .3rem; font-size: .8rem; min-height: 0; }
  .slot i { display: inline-block; width: .75em; height: .75em; border-radius: 50%; margin-right: .25em; vertical-align: -.05em; border: 1px solid #fff4; }
  .try { display: flex; align-items: center; gap: .3rem; min-width: 13rem; }
  .try input[type=range] { flex: 1; min-width: 6rem; accent-color: var(--orange); padding: 0; }
  .x { border: 0; background: none; color: var(--muted); padding: 0 .3rem; min-width: 0; }
  .range { display: flex; gap: .3rem; align-items: center; margin: .15rem 0; }
  .range .lbl { flex: 1; min-width: 0; }
  .save { border-top: 1px solid var(--line); padding-top: .5rem; }
  .small { margin: 0; font-size: .8rem; }
  .note { margin: 0; font-size: .85rem; color: var(--orange); }
  .link { padding: 0; color: var(--accent); text-decoration: underline; font-size: inherit; min-height: 0; min-width: 0; }
  h3 { margin: .3rem 0 0; font-size: .82rem; color: var(--muted); text-transform: uppercase; letter-spacing: .04em; }
  .modes { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: .4rem; }
  .modes li { display: grid; grid-template-columns: minmax(8em, auto) 1fr auto; gap: .6rem; align-items: center; border: 1px solid var(--line); border-radius: var(--radius-s); padding: .4rem .6rem; }
  @media (max-width: 640px) { .modes li { grid-template-columns: 1fr; } }
  .what { font-size: .85rem; }
  .acts { display: flex; gap: .3rem; flex-wrap: wrap; justify-content: flex-end; }
  .err { color: var(--orange); }
</style>
