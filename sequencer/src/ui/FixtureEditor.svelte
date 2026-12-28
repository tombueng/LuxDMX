<script lang="ts">
  // Make or adjust a fixture type: the channel table from the manual, or found live with the wizard.
  import { untrack } from 'svelte';
  import Modal from './Modal.svelte';
  import { ui } from './ui.svelte';
  import Icon from './Icon.svelte';
  import ChannelWizard from './ChannelWizard.svelte';
  import { app, newId, type CellMaps, type TypeEdits } from '../app.svelte';
  import { ATTR_GROUPS, ATTR_LABEL } from './attrs';
  import { CELL_PATTERNS, cellBlock, cellRuns, layoutProblem, nextCell, patternChannels, repeatRows, shapeFrom } from '../model/cellBlock';
  import { layoutCells, layoutWords } from '../model/pixelLayout';
  import { startFrom, STARTS, startTypes } from '../model/typeCheck';
  import { slotColour, spanFromRanges, typeLabel } from '../model/library';
  import type { Channel, FixtureType } from '../model/types';

  // `at`: where a light of this type is patched (the wizard tries it there)
  // (`notSure`: the wizard's words for someone who doesn't know how many channels it has)
  let { type, at, onclose, onsaved, startWizard = false, notSure = false }: { type?: FixtureType; at?: { universe: number; address: number }; onclose: () => void; onsaved: (id: string, cellMaps?: CellMaps, tried?: { universe: number; address: number }) => void; startWizard?: boolean; notSure?: boolean } = $props();
  // where each cell of a mode went (runs taken out move the later ones down): the looks follow
  const moved = new WeakMap<object, Map<number, number | null>>();

  // Edit a copy. Built-in and library types become your own type when changed, so the original
  // stays what it was.
  const fresh = (): FixtureType => ({ id: newId('user:'), manufacturer: 'My fixtures', model: 'New fixture', source: 'user',
    modes: [{ name: 'Mode 1', channels: [] }] });
  // A copy, taken once when the editor opens.
  let t = $state<FixtureType>(untrack(() => {
    if (!type) return fresh();
    const c: FixtureType = JSON.parse(JSON.stringify(type));
    if (type.source !== 'user') { c.id = newId('user:'); c.source = 'user'; c.model = `${type.model} (edited)`; }
    return c;
  }));
  // (each mode's name and each channel's place when it opened: what was renamed or moved goes to the
  // app, so its lights keep their mode and their cues' channels set by number stay on their channel)
  const openedAs = untrack(() => new Map<object, { name: string; ch: Map<object, number> }>(t.modes.map((m) => [m, { name: m.name, ch: new Map(m.channels.map((c, k) => [c, k])) }])));
  // (what it opened with: closing with changes asks first)
  const opened = untrack(() => JSON.stringify($state.snapshot(t)));
  const asks = async () => wizard || JSON.stringify($state.snapshot(t)) === opened || await ui.confirm(`Throw away the changes to ${t.model || 'this fixture type'}?`, 'The channels and names you set here go. Save keeps them.', 'Throw away');
  let mi = $state(0);
  const mode = $derived(t.modes[mi]);
  let openRanges = $state<number | null>(null);
  let wizard = $state(untrack(() => startWizard));   // (straight to the wizard: "I'm not sure how many channels")
  let err = $state('');
  // (where the wizard tried it on the real light: handed on with Save, so Add patches it there, R44-7)
  let tried = $state<{ universe: number; address: number } | undefined>(undefined);

  // ---- a usual layout to start from: its channels in place of the mode's (what was there: one click back)
  let before = $state<{ mi: number; channels: Channel[] } | null>(null);
  function startWith(id: string) {
    const s = startFrom(id);
    if (!s) return;
    before = mode.channels.length ? { mi, channels: $state.snapshot(mode.channels) as Channel[] } : null;
    mode.channels = s.channels; delete mode.layout;
    if (/^(Mode \d+|\d+ ch)$/.test(mode.name)) mode.name = `${s.channels.length} ch`;
    if (s.physical) t.physical = { ...s.physical, ...t.physical };
    openRanges = null; openRuns = new Set();
  }
  const startName = (s: FixtureType) => (/\bch\b/.test(typeLabel(s)) ? typeLabel(s) : `${typeLabel(s)} (${s.modes[0].channels.length} ch)`);
  // ---- the light itself: how far it turns, how wide its beam is (from the data sheet)
  const moves = $derived(t.modes.some((m) => m.channels.some((c) => c.attr === 'pan' || c.attr === 'tilt')));
  function setDeg(k: 'panDeg' | 'tiltDeg', v: number) { const p = { ...t.physical }; if (v >= 1 && v <= 1080) p[k] = Math.round(v); else delete p[k]; t.physical = p; }
  function setBeam(i: 0 | 1, v: number) {
    const p = { ...t.physical }, b: (number | undefined)[] = [p.beamDeg?.[0], p.beamDeg?.[1]];
    b[i] = v >= 0.5 && v <= 180 ? v : undefined;
    const lo = b[0] ?? b[1], hi = b[1] ?? b[0];
    if (lo === undefined || hi === undefined) delete p.beamDeg; else p.beamDeg = [Math.min(lo, hi), Math.max(lo, hi)];
    t.physical = p;
  }
  const num = (e: Event) => (e.target as HTMLInputElement).valueAsNumber;
  function setLaser(on: boolean) { for (const m of t.modes) { if (on) m.laser = true; else delete m.laser; } }
  // a channel still called "Channel 3" takes the name of what it does ("Red")
  function named(c: Channel) { if (/^Channel \d+$/.test(c.name) && c.attr !== 'raw') c.name = (ATTR_LABEL[c.attr] ?? c.name).split(' (')[0]; }
  function addChannel() { mode.channels.push({ name: `Channel ${mode.channels.length + 1}`, attr: 'raw' }); }
  function move(i: number, d: number) {
    const j = i + d;
    if (j < 0 || j >= mode.channels.length) return;
    const c = mode.channels; [c[i], c[j]] = [c[j], c[i]];
  }
  // (lights in that mode: said first, by name; they go to the mode most like it on Save)
  async function dropMode() {
    const was = openedAs.get(mode)?.name, using = was === undefined ? [] : app.show.fixtures.filter((f) => f.typeId === t.id && f.mode === was);
    if (using.length && !(await ui.confirm(`${using.length === 1 ? using[0].name : `${using.length} lights (${using.slice(0, 3).map((f) => f.name).join(', ')}${using.length > 3 ? '…' : ''})`} ${using.length === 1 ? 'is' : 'are'} in ${mode.name}. Delete it anyway?`,
      'They go to the mode most like it when you save, and the addresses after them may need a look.', 'Delete mode'))) return;
    t.modes.splice(mi, 1); mi = 0;
  }
  function addMode() { t.modes.push({ name: `Mode ${t.modes.length + 1}`, channels: [], ...(t.modes.some((m) => m.laser) ? { laser: true as const } : {}) }); mi = t.modes.length - 1; }
  function addRange(c: Channel) {
    const last = c.ranges?.[c.ranges.length - 1];
    if (!c.ranges) c.ranges = [];
    // (on a wheel a range is a slot: a colour wheel's slot gets its colour from its name when it's typed)
    const wheel = c.attr === 'colorWheel' || c.attr === 'gobo' || c.attr === 'gobo2';
    c.ranges.push({ from: last ? Math.min(255, last.to + 1) : 0, to: 255, label: wheel ? 'Slot' : 'Range', kind: wheel ? 'slot' : 'other' });
  }
  // ---- cells: a block of channels again for every LED, ring or lamp (a pixel head in one go)
  let cellsOpen = $state(false);
  let cellFrom = $state<'pattern' | 'rows'>('pattern');
  let pattern = $state('rgbw');
  let rowA = $state(1), rowB = $state(4);
  let cellCount = $state(8);
  let shapeKind = $state<'none' | 'rings' | 'matrix'>('none');
  let ringText = $state(''), shapeCols = $state(8), shapeRows = $state(8);
  const per = $derived(cellFrom === 'pattern' ? patternChannels(pattern).length : Math.abs(rowB - rowA) + 1);
  // cells the mode will have once the block is in (rows turned into a cell count as the first one)
  const cellsAfter = $derived.by(() => {
    if (cellFrom === 'pattern') return nextCell(mode.channels) + Math.max(0, cellCount | 0);
    const lo = Math.min(rowA, rowB) - 1, hi = Math.max(rowA, rowB) - 1;
    return nextCell(mode.channels.filter((_, i) => i < lo || i > hi)) + Math.max(0, cellCount | 0);
  });
  const shape = $derived(shapeFrom(shapeKind, ringText, shapeCols, shapeRows));
  const cellErr = $derived(
    !(cellCount >= 1 && cellCount <= 4096 && Number.isInteger(cellCount)) ? 'How many cells? 1 to 4096.'
    : cellFrom === 'rows' && (Math.min(rowA, rowB) < 1 || Math.max(rowA, rowB) > mode.channels.length) ? `The rows are 1 to ${mode.channels.length}.`
    : shapeKind !== 'none' && !shape ? (shapeKind === 'rings' ? 'Say how many LEDs each ring has, in the order the data runs through them (like 1, 6, 12, 18).' : 'Give it columns and rows.')
    : shape && layoutCells(shape) !== cellsAfter ? `That shape has ${layoutCells(shape)} LEDs, the light will have ${cellsAfter} cells: set How many cells to ${layoutCells(shape)}, or change the rings.` : '');
  function addCells() {
    if (cellErr) return;
    const n = cellCount | 0;
    mode.channels = cellFrom === 'pattern'
      ? [...mode.channels, ...cellBlock(patternChannels(pattern), n, nextCell(mode.channels))]
      : repeatRows(mode.channels, rowA - 1, rowB - 1, n);
    if (shape) mode.layout = shape;
    cellsOpen = false;
  }
  // long runs of cell channels show as one line until opened (a 244-row block)
  const runs = $derived(cellRuns(mode.channels).filter((r) => r.cells > 2));
  let openRuns = $state<Set<number>>(new Set());
  const runAt = (i: number) => runs.find((r) => i >= r.from && i <= r.to);
  const shown = (i: number) => { const r = runAt(i); return !r || openRuns.has(r.from); };
  function toggleRun(from: number) { const s = new Set(openRuns); if (s.has(from)) s.delete(from); else s.add(from); openRuns = s; }
  // (the cells after it move up: cell numbers stay without gaps)
  function removeRun(from: number, to: number) {
    const before = [...new Set(mode.channels.filter((c) => c.cell !== undefined).map((c) => c.cell!))];
    mode.channels.splice(from, to - from + 1);
    const used = [...new Set(mode.channels.filter((c) => c.cell !== undefined).map((c) => c.cell!))].sort((a, b) => a - b);
    const to0 = new Map(used.map((c, i) => [c, i]));
    for (const c of mode.channels) if (c.cell !== undefined) c.cell = to0.get(c.cell);
    // (composed with the runs taken out before: original cell -> where it is now)
    const key = mode;
    const m = moved.get(key) ?? new Map(before.map((c) => [c, c]));
    for (const [o, now] of m) m.set(o, now === null ? null : to0.get(now) ?? null);
    moved.set(key, m);
    if (mode.layout && nextCell(mode.channels) !== layoutCells(mode.layout)) delete mode.layout;
    openRuns = new Set(); openRanges = null;
  }

  // (a note from the last Save goes as soon as what it's about is put right: a name typed, a channel added)
  $effect(() => {
    if (!err) return;
    const named = !!t.model.trim(), filled = t.modes.every((m) => m.channels.length > 0), apart = new Set(t.modes.map((m) => m.name)).size === t.modes.length;
    if ((err === 'Give it a name.' && named) || (err === 'Every mode needs at least one channel.' && filled) || (err === 'Two modes have the same name.' && apart)) err = '';
  });
  function save() {
    err = '';
    if (!t.model.trim()) { err = 'Give it a name.'; return; }
    if (t.modes.some((m) => !m.channels.length)) { err = 'Every mode needs at least one channel.'; return; }
    if (new Set(t.modes.map((m) => m.name)).size !== t.modes.length) { err = 'Two modes have the same name.'; return; }
    const bad = t.modes.map(layoutProblem).find(Boolean);
    if (bad) { err = bad; return; }
    for (const m of t.modes) for (const c of m.channels) if (c.ranges && !c.ranges.length) delete c.ranges;
    // ("0-127 dimmer, 128-255 strobe": the dimmer uses its part only, so full isn't a strobe)
    for (const m of t.modes) for (const c of m.channels) { const sp = spanFromRanges(c); if (sp) c.span = sp; }
    // (only the cells that moved or went: per mode, by its name)
    const cellMaps: CellMaps = {};
    for (const m of t.modes) { const mv = moved.get(m); if (mv) { const out: Record<string, number | null> = {}; for (const [o, n] of mv) if (n !== o) out[o] = n; if (Object.keys(out).length) cellMaps[m.name] = out; } }
    const maps = Object.keys(cellMaps).length ? cellMaps : undefined;
    const edits: TypeEdits = { names: {}, channels: {} };
    for (const m of t.modes) {
      const o = openedAs.get(m);
      if (!o) continue;
      if (o.name !== m.name) edits.names![o.name] = m.name;
      const map: Record<number, number | null> = {};
      o.ch.forEach((k) => { map[k] = null; });
      m.channels.forEach((c, k) => { const was = o.ch.get(c); if (was !== undefined) map[was] = k; });
      if (Object.entries(map).some(([a, b]) => +a !== b)) edits.channels![o.name] = map;
    }
    app.saveType($state.snapshot(t) as FixtureType, maps, edits);
    onsaved(t.id, maps, tried);
    onclose();
  }
</script>

{#if wizard}
  <ChannelWizard onclose={() => (wizard = false)} count={mode.channels.length || 8} guess={$state.snapshot(mode.channels) as Channel[]} universe={at?.universe ?? 0} address={at?.address ?? 1} {notSure}
                 onfinish={(chs, where) => { mode.channels = chs; if (where) tried = where; }} />
{:else}
  <Modal title={t.source === 'user' && type?.source === 'user' ? 'Edit fixture type' : type ? 'Adjust a copy' : 'New fixture type'} {onclose} {asks} wide>
    <div class="row">
      <label>Manufacturer <input bind:value={t.manufacturer} /></label>
      <label>Model <input bind:value={t.model} aria-label="Model" /></label>
    </div>
    <div class="row modes">
      {#each t.modes as m, i (i)}<button class:cur={i === mi} onclick={() => (mi = i)}>{m.name} <span class="faint">{m.channels.length} ch</span></button>{/each}
      <button onclick={addMode}><Icon name="plus" size={14} />Mode</button>
    </div>
    <div class="row">
      <label>Mode name <input bind:value={mode.name} style="width:10em" aria-label="Mode name" /></label>
      <button onclick={() => (wizard = true)} title="Try each channel on the real fixture and say what it does">{mode.channels.length ? 'Check them on the fixture…' : 'Find the channels on the fixture…'}</button>
      {@render starts()}
      {#if before?.mi === mi}<button class="ghost" onclick={() => { mode.channels = before!.channels; before = null; }}>Put my channels back</button>{/if}
      {#if t.modes.length > 1}<button class="x" onclick={dropMode}>Delete mode</button>{/if}
    </div>

    <table>
      <thead><tr><th>#</th><th class="nm">Name</th><th>What it does</th><th title="Fine: the second channel of a 16-bit pair (the low byte), e.g. Pan fine">Fine</th><th title="Default: the value it sends when nothing sets it">Rests at</th><th title="Named value ranges: gobo slots, strobe, shutter open">Named values</th><th title="Cell: which LED, ring or lamp of a pixel light it belongs to; empty for the whole light">LED no.</th><th><span class="sr-only">Move or remove</span></th></tr></thead>
      <tbody>
        {#each mode.channels as c, i (i)}
          {@const run = runAt(i)}
          {#if run && i === run.from}
            <tr class="run">
              <td class="muted">{run.from + 1}–{run.to + 1}</td>
              <td colspan="6"><button class="ghost rg" onclick={() => toggleRun(run.from)} aria-expanded={openRuns.has(run.from)}>
                <Icon name={openRuns.has(run.from) ? 'down' : 'right'} size={12} /><b>Cells {run.first + 1} to {run.last + 1}</b>&nbsp;<span class="muted">{run.per.join(', ')} each, {run.to - run.from + 1} channels</span></button></td>
              <td class="tools"><button class="ghost x danger" onclick={() => removeRun(run.from, run.to)} title="Remove these cells" aria-label="Remove cells {run.first + 1} to {run.last + 1}"><Icon name="trash" size={14} /></button></td>
            </tr>
          {/if}
          {#if shown(i)}
          <tr>
            <td class="muted">{i + 1}</td>
            <td><input bind:value={c.name} aria-label="Channel {i + 1} name" /></td>
            <td><select bind:value={c.attr} aria-label="Channel {i + 1} function" onchange={() => named(c)}>
              {#each ATTR_GROUPS as g (g.label)}<optgroup label={g.label}>{#each g.attrs as [a, l] (a)}<option value={a}>{l}</option>{/each}</optgroup>{/each}
            </select></td>
            <td><label class="ck"><input type="checkbox" checked={!!c.fine} aria-label="Channel {i + 1} is the fine one" onchange={(e) => (c.fine = (e.target as HTMLInputElement).checked || undefined)} /></label></td>
            <td><input type="number" min="0" max="255" value={c.default ?? 0} aria-label="Channel {i + 1} default" oninput={(e) => (c.default = +(e.target as HTMLInputElement).value || undefined)} style="width:4.2em" /></td>
            <td><button class="ghost rg" onclick={() => (openRanges = openRanges === i ? null : i)} aria-expanded={openRanges === i}
                        title="Named value ranges: gobo slots, strobe, shutter open...">{c.ranges?.length ? `${c.ranges.length} named` : 'add'}<Icon name={openRanges === i ? 'down' : 'right'} size={12} /></button></td>
            <td><input type="number" min="1" max="4096" value={c.cell === undefined ? '' : c.cell + 1} placeholder="–" style="width:4.2em" aria-label="Channel {i + 1} cell"
                       oninput={(e) => { const v = (e.target as HTMLInputElement).value; c.cell = v === '' || +v < 1 ? undefined : Math.min(4096, Math.floor(+v)) - 1; }} /></td>
            <td class="tools"><button class="ghost x" onclick={() => move(i, -1)} disabled={i === 0} title="Move up" aria-label="Move channel {i + 1} up"><Icon name="up" size={14} /></button><button class="ghost x" onclick={() => move(i, 1)} disabled={i === mode.channels.length - 1} title="Move down" aria-label="Move channel {i + 1} down"><Icon name="down" size={14} /></button>
              <button class="ghost x danger" onclick={() => mode.channels.splice(i, 1)} title="Remove this channel" aria-label="Remove channel {i + 1}"><Icon name="trash" size={14} /></button></td>
          </tr>
          {/if}
          {#if openRanges === i}
            <tr><td></td><td colspan="7">
              {#each c.ranges ?? [] as r, ri (ri)}
                <div class="range row">
                  <input type="number" min="0" max="255" bind:value={r.from} style="width:4em" /> – <input type="number" min="0" max="255" bind:value={r.to} style="width:4em" />
                  <input bind:value={r.label} style="flex:1" onchange={() => { if (c.attr === 'colorWheel' && r.kind === 'slot' && !r.color) { const col = slotColour(r.label); if (col) r.color = col; } }} />
                  <select bind:value={r.kind}>
                    <option value="other">other</option><option value="open">shutter open</option><option value="closed">shutter closed</option>
                    <option value="strobe">strobe</option><option value="slot">wheel slot</option>
                  </select>
                  {#if r.kind === 'slot'}<input type="color" value={r.color ?? '#ffffff'} oninput={(e) => (r.color = (e.target as HTMLInputElement).value)} />{/if}
                  <button class="ghost x" onclick={() => c.ranges!.splice(ri, 1)} title="Remove this range" aria-label="Remove range"><Icon name="close" size={12} /></button>
                </div>
              {/each}
              <button onclick={() => addRange(c)}><Icon name="plus" size={14} />Range</button>
            </td></tr>
          {/if}
        {/each}
      </tbody>
    </table>
    {#if mode.channels.length}
      <!-- (the headings' help in words, not only in hover titles: a finger never sees those) -->
      <p class="cols faint"><b>Fine</b>: ticked on the second channel of a pair that moves in finer steps (16-bit, like Pan fine). <b>Rests at</b>: what it sends when nothing sets it. <b>Named values</b>: the parts of one channel (gobos, strobe, open). <b>LED no.</b>: which LED, ring or lamp of a pixel light; empty for the whole light.</p>
    {/if}
    {#if mode.layout}
      <p class="shape faint">Shape: {mode.layout.kind === 'rings' ? `rings of ${mode.layout.rings.join(', ')}` : `a grid of ${mode.layout.cols} × ${mode.layout.rows}`} ({layoutCells(mode.layout)} LEDs). {layoutWords(mode.layout)}. <button class="ghost x" onclick={() => delete mode.layout} title="No shape: the cells in a row">remove</button></p>
    {/if}
    {#if cellsOpen}
      <section class="cellsbox" aria-label="Add cells">
        <p><b>Cells</b>: the same few channels again for every LED, ring or lamp of a pixel light. The manual's table usually shows them once ("channels 22 to 25: LED 1 red, green, blue, white") and says how many.</p>
        <div class="opt"><label><input type="radio" bind:group={cellFrom} value="pattern" /> New channels per cell</label>
          <select bind:value={pattern} aria-label="Channels per cell" disabled={cellFrom !== 'pattern'}>{#each CELL_PATTERNS as p (p.id)}<option value={p.id}>{p.label}</option>{/each}</select></div>
        <div class="opt"><label><input type="radio" bind:group={cellFrom} value="rows" disabled={!mode.channels.length} /> Rows of the table</label>
          <input type="number" min="1" max={mode.channels.length} bind:value={rowA} style="width:4.2em" aria-label="First row of the cell" disabled={cellFrom !== 'rows'} /> to
          <input type="number" min="1" max={mode.channels.length} bind:value={rowB} style="width:4.2em" aria-label="Last row of the cell" disabled={cellFrom !== 'rows'} /> <span class="muted">are the first cell</span></div>
        <div class="row">
          <label>How many cells <input type="number" min="1" max="4096" bind:value={cellCount} style="width:5em" aria-label="How many cells" /></label>
          <label>Shape <select bind:value={shapeKind} aria-label="Shape">
            <option value="none">none (in a row)</option><option value="rings">rings</option><option value="matrix">a grid</option></select></label>
          {#if shapeKind === 'rings'}<label>LEDs per ring <input bind:value={ringText} placeholder="1, 6, 12, 18" aria-label="LEDs per ring" style="width:10em" /></label>{/if}
          {#if shapeKind === 'matrix'}<label>Columns <input type="number" min="1" bind:value={shapeCols} style="width:4em" /></label><label>Rows <input type="number" min="1" bind:value={shapeRows} style="width:4em" /></label>{/if}
        </div>
        <div class="row">
          {#if cellErr}<span class="err">{cellErr}</span>{:else}<span class="faint">{cellCount} × {per} = {(cellCount | 0) * per} channels{cellFrom === 'rows' ? ` (the ${per} rows included)` : ''}, cells {cellsAfter - (cellCount | 0) + 1} to {cellsAfter}</span>{/if}
          <span style="flex:1"></span>
          <button onclick={() => (cellsOpen = false)}>Cancel</button>
          <button class="primary" onclick={addCells} disabled={!!cellErr}>Add {cellCount | 0} cells</button>
        </div>
      </section>
    {/if}
    {#if !mode.channels.length}
      <div class="start">
        <p><b>No channels yet.</b> Three ways to get them:</p>
        <ol>
          <li><b>Start from a usual layout</b> with the same number of channels ("Start from" above), then check it on the fixture: each channel is tried, you say it's right or what it is instead.</li>
          <li><b>Find them on the fixture</b>: patch it, then the app turns each channel up in turn and you say what the light did. No manual needed.</li>
          <li><b>From the manual</b>: add a channel per row of its DMX table and pick what each does. A pixel head's LEDs (the same few channels again and again) come in one go with <b>+ Cells</b>.</li>
        </ol>
        <button class="primary" onclick={() => (wizard = true)}>Find the channels on the fixture…</button>
      </div>
    {/if}
    {#if mode.channels.length}
      <div class="row phys" role="group" aria-label="The light itself">
        {#if moves}
          <label title="How far it pans from 0 to 255, from the data sheet">Pan ° <input type="number" min="1" max="1080" value={t.physical?.panDeg ?? ''} placeholder="540" aria-label="Pan range" onchange={(e) => setDeg('panDeg', num(e))} /></label>
          <label title="How far it tilts from 0 to 255">Tilt ° <input type="number" min="1" max="1080" value={t.physical?.tiltDeg ?? ''} placeholder="270" aria-label="Tilt range" onchange={(e) => setDeg('tiltDeg', num(e))} /></label>
        {/if}
        <label title="The beam's opening angle, narrowest and widest (the same twice without a zoom)">Beam ° <input type="number" min="0.5" max="180" step="0.5" value={t.physical?.beamDeg?.[0] ?? ''} placeholder="?" aria-label="Beam, narrowest" onchange={(e) => setBeam(0, num(e))} /> to <input type="number" min="0.5" max="180" step="0.5" value={t.physical?.beamDeg?.[1] ?? ''} placeholder="?" aria-label="Beam, widest" onchange={(e) => setBeam(1, num(e))} /></label>
        <span class="faint">From the data sheet, for the 3D stage. Not there? A patched light's Mounting tab measures the beam and checks which way it turns.</span>
      </div>
      <!-- (a laser: every mode says so; it waits for Arm like the machines, R35-1) -->
      <div class="row phys" role="group" aria-label="Laser">
        <label title="A laser waits for Arm like a flame or a confetti cannon, and Blackout puts its mode to off"><input type="checkbox" checked={t.modes.some((m) => m.laser)} onchange={(e) => setLaser((e.target as HTMLInputElement).checked)} /> It's a laser</label>
        <span class="faint">Then it only shines while the machines are armed, and Blackout, the grand master at 0 and Blind put its mode to off.</span>
      </div>
    {/if}
    <div class="row foot">
      <button onclick={addChannel}>+ Channel</button>
      <button onclick={() => { cellsOpen = !cellsOpen; if (mode.channels.length) { rowA = Math.max(1, mode.channels.length - 3); rowB = mode.channels.length; } }} aria-expanded={cellsOpen}
              title="The same channels again for every LED, ring or lamp (pixel heads, bars, blinders)">+ Cells…</button>
      <span style="flex:1"></span>
      {#if err}<span class="err">{err}</span>{/if}
      <button onclick={onclose}>Cancel</button>
      <button class="primary" onclick={save}>Save type</button>
    </div>
  </Modal>
{/if}

{#snippet starts()}
  <select aria-label="Start from a usual layout" value="" onchange={(e) => { const el = e.target as HTMLSelectElement; startWith(el.value); el.value = ''; }}>
    <option value="">Start from…</option>
    {#each STARTS as g (g.label)}<optgroup label={g.label}>{#each startTypes(g.ids) as s (s.id)}<option value={s.id}>{startName(s)}</option>{/each}</optgroup>{/each}
  </select>
{/snippet}

<style>
  .phys { font-size: .88rem; gap: .4rem 1rem; flex-wrap: wrap; } .phys input { width: 4.6em; }
  label { color: var(--muted); font-size: .9rem; display: inline-flex; gap: .4rem; align-items: center; }
  .modes { margin: .6rem 0 .3rem; } .modes .cur { border-color: var(--green); }
  table { width: 100%; border-collapse: collapse; margin: .5rem 0; font-size: .9rem; }
  th { text-align: left; color: var(--muted); font-weight: normal; padding: .2rem; }
  td { padding: .15rem .2rem; } td input:not([type=checkbox]) { width: 100%; }
  .tools { white-space: nowrap; }
  .x { border: 0; background: none; color: var(--muted); padding: .1rem .3rem; }
  .range { margin: .15rem 0; }
  .foot { margin-top: .4rem; }
  .err { color: var(--pink); }
  .run td { background: #ffffff06; }
  .run .rg { display: inline-flex; align-items: center; gap: .3rem; }
  .cellsbox { border: 1px solid var(--line2); border-radius: var(--radius); padding: .6rem .8rem; margin: .4rem 0; display: flex; flex-direction: column; gap: .45rem; }
  .cellsbox p { margin: 0; color: var(--muted); font-size: .88rem; }
  .opt { display: flex; gap: .4rem; align-items: center; flex-wrap: wrap; }
  .shape { margin: .2rem 0; font-size: .85rem; }
  .start { border: 1px dashed var(--line2); border-radius: var(--radius); padding: .7rem .9rem; margin: .4rem 0; color: var(--muted); }
  .start ol { margin: .3rem 0 .6rem; padding-left: 1.2rem; }
  .cols { margin: .1rem 0 .3rem; font-size: .8rem; line-height: 1.35; } .cols b { color: var(--text); font-weight: 600; }
  /* (the name gets its room: the select beside it took it, "Re", "Gr" on an iPad held upright) */
  td input[aria-label$=" name"] { min-width: 7.5em; } td select { width: 100%; min-width: 6em; }
  @media (max-width: 900px) { th.nm { width: 30%; } table { font-size: .86rem; } .tools .x { padding: .1rem .15rem; } }
  /* (a finger: the Fine box in a 44 px cell, the arrows and the bin 44, the fields 44 high) */
  @media (pointer: coarse) {
    .ck { width: 44px; height: 44px; justify-content: center; } .ck input { width: 26px; height: 26px; margin: 0; }
    /* (!important: style.css's 38 px rule for fields outweighs a scoped selector) */
    td input:not([type=checkbox]), td select, td button, .foot button, .row button, .row select, .row input:not([type=checkbox]), .phys input:not([type=checkbox]), .modes button { min-height: 44px !important; }
    .tools .x, .range .x { min-width: 44px; min-height: 44px !important; }
    .phys label:has(> input[type=checkbox]) { min-height: 44px; display: inline-flex; align-items: center; gap: .4rem; }
    .range input:not([type=checkbox]), .range select, .range button, .cellsbox input:not([type=checkbox]):not([type=radio]), .cellsbox select, .cellsbox button { min-height: 44px !important; }
  }
</style>
