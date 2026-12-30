<script lang="ts">
  import { radios } from './radios';
  import { AUTHOR } from '../store/kept';
  import NumField from './NumField.svelte';
  // The knobs of one effect. Plain words first; the finer ones under "More".
  import Icon from './Icon.svelte';
  import EffectPreview from './EffectPreview.svelte';
  import CustomEffectFields from './CustomEffectFields.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { EFFECTS, EFFECT_MAP, PALETTES, paramsOf, type Direction } from '../engine/effects';
  import { knobsOf, type Knob } from '../engine/knobs';
  import { scriptOf } from '../engine/custom';
  import { PackageError, packageOfEffect } from '../addons/package';
  import { previewOf } from '../addons/preview';
  import type { Color } from '../model/types';

  // By id, looked up in the show: the editor changes the show's own object.
  let { id }: { id: string } = $props();
  const fx = $derived(app.show.effects.find((e) => e.id === id)!);
  const def = $derived(EFFECT_MAP.get(fx.kind));
  const p = $derived(paramsOf(fx.kind, fx.params));
  const set = (k: string, v: unknown) => { fx.params = { ...fx.params, [k]: v }; };
  const num = (k: string) => (e: Event) => set(k, +(e.target as HTMLInputElement).value);
  // On the tempo or off it at the same speed: 4 beats at 120 BPM became 4 seconds (twice as slow),
  // the number kept and not the time. Seconds to the nearest beat choice, and back.
  function setTempo(on: boolean) {
    const bpm = app.bpm || 120, sp = Number(fx.params.speed) || 1;
    const speed = on ? BEATS.reduce((a, b) => (Math.abs(b - sp * bpm / 60) < Math.abs(a - sp * bpm / 60) ? b : a), BEATS[0]) : Math.round(sp * 60 / bpm * 100) / 100;
    fx.params = { ...fx.params, tempo: on, speed };
  }
  const BEATS = [0.25, 0.5, 1, 2, 4, 8, 16, 32];
  const DIRS: [Direction, string, string][] = [
    ['forward', '→ Forward', 'Forward'], ['backward', '← Back', 'Backward'], ['bounce', '↔ Bounce', 'There and back'],
    ['in', '→← In', 'From the outside in'], ['out', '←→ Out', 'From the centre out'], ['random', '⤨ Random', 'Random order'],
  ];
  const hex = (c: Color) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
  const fromHex = (h: string): Color => ({ r: parseInt(h.slice(1, 3), 16) / 255, g: parseInt(h.slice(3, 5), 16) / 255, b: parseInt(h.slice(5, 7), 16) / 255 });
  // only the knobs that change this effect (engine/knobs.ts, checked against every effect; an
  // add-on says its own, measured when it was packed)
  const sc = $derived(fx.kind === 'script' ? scriptOf(p.script) : null);
  const STD: Record<string, Knob[]> = { speed: ['speed'], size: ['size'], spread: ['spread'], direction: ['direction'], orientation: ['direction'], blocks: ['blocks'], width: ['width'], range: ['low', 'high'], contrast: ['contrast'], palette: ['colors'] };
  const live = $derived(sc ? new Set<Knob>((sc.uses ?? []).flatMap((u) => STD[u] ?? [])) : knobsOf(fx.kind));
  const own = $derived(sc?.params ?? []);
  const vals = $derived((p.vals ?? {}) as Record<string, unknown>);
  const setVal = (id: string, v: unknown) => set('vals', { ...vals, [id]: v });
  const usesColors = $derived(live.has('colors'));
  const usesContrast = $derived(live.has('contrast'));
  const usesWidth = $derived(live.has('width'));
  // (the order of the lights matters to an effect where they differ: spread, direction or blocks)
  const usesOrder = $derived(live.has('spread') || live.has('direction') || live.has('blocks'));
  // (on a ring or a matrix Back mirrors the picture; the other directions are for rows of lights)
  const dirs = $derived(def?.shape ? DIRS.filter(([d]) => d === 'forward' || d === 'backward') : DIRS);
  const hasBars = $derived((fx.group ? app.show.groups.find((g) => g.id === fx.group)?.fixtures ?? [] : fx.fixtures ?? []).some((id) => app.kinds[id] === 'bar'));
  const pct = (v: number) => Math.round(v * 100);
  // Shared by more than one cue (R55-7): said here, with a copy for the cue being worked on
  const uses = $derived(app.effectCues(id));
  const forCue = $derived.by(() => { void app.cueSel; void app.rev; return uses.length > 1 ? app.effectEditCue(id) : undefined; });
  function makeOwn() {
    const c = forCue;
    if (!c) return;
    // (said from before the copy: after it this editor shows the copy, used once)
    const others = uses.length - 1, was = fx.name;
    const nid = app.effectForCue(id, c.list, c.cue);
    if (!nid) return;
    ui.fxSel = [nid];
    app.toastUndo(`Cue ${c.number} has its own copy now. The other ${others === 1 ? 'cue keeps' : `${others} cues keep`} "${was}"`);
  }
  let more = $state(false);

  // ---- share it as a file (a package: ADDONS.md), with a little animation for the picker
  let sharing = $state(false), author = $state(''), about = $state(''), license = $state('CC-BY-4.0'), shareErr = $state('');
  $effect(() => { if (sharing && !author) { author = AUTHOR.get(); } });
  function share() {
    shareErr = '';
    if (!author.trim()) { shareErr = 'Say who made it'; return; }
    try {
      const pkg = packageOfEffect($state.snapshot(fx) as typeof fx, { author, description: about.trim() || undefined, license });
      pkg.preview = previewOf(pkg);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(pkg, null, 1)], { type: 'application/json' }));
      a.download = `${pkg.id}.luxfx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      AUTHOR.set(author.trim());
      sharing = false;
    } catch (e) { shareErr = e instanceof PackageError ? e.message : `It couldn't be packed: ${e instanceof Error ? e.message : String(e)}`; }
  }
</script>

<!-- (a knob's number to type, in per cent: spread 100 is 1, R55-9; a range input took no typing) -->
{#snippet typed(k: 'size' | 'spread' | 'level' | 'low' | 'high' | 'contrast', name: string, min = 0)}
  <NumField value={pct(p[k])} {min} max={100} label="{name} in per cent" width="3.4em" required onset={(v) => { if (v !== undefined) set(k, Math.round(v) / 100); }} />
{/snippet}
<div class="ed" aria-label="Effect settings">
  <div class="top">
    <EffectPreview kind={fx.kind} params={fx.params} w={250} h={def?.shape ? 110 : def?.category === 'move' ? 64 : 40} bpm={app.bpm} />
  </div>
  {#if uses.length > 1}
    <div class="shared" role="note">Used in {uses.length} cues: {uses.slice(0, 8).map((u) => u.number).join(', ')}{uses.length > 8 ? ', …' : ''}. A change here changes all of them.
      {#if forCue}<button class="sm" onclick={makeOwn}>Make one for cue {forCue.number} only</button>{/if}</div>
  {/if}
  <label class="full">Name <input bind:value={fx.name} aria-label="Effect name" /></label>
  <div class="two">
    <label>Effect <select value={fx.kind} onchange={(e) => (fx.kind = (e.target as HTMLSelectElement).value)} aria-label="Effect kind">
      {#if sc}<option value="script">Add-on: {sc.name}</option>{/if}
      {#each EFFECTS.filter((d) => !d.hidden) as d (d.id)}<option value={d.id}>{d.name}</option>{/each}</select></label>
    <label>Runs on <select value={fx.group ?? ''} aria-label="Runs on" onchange={(e) => {
      const v = (e.target as HTMLSelectElement).value;
      // (nothing selected: it would run on no light at all, quietly; the option is off then anyway)
      if (v === '__sel' && !app.selected.length) { (e.target as HTMLSelectElement).value = fx.group ?? ''; return; }
      if (v === '__sel') { delete fx.group; fx.fixtures = app.show.fixtures.map((f) => f.id).filter((id) => app.selected.includes(id)); }
      else if (v) { fx.group = v; delete fx.fixtures; }
    }}>
      {#if !fx.group}<option value="">{fx.fixtures?.length ?? 0} lights</option>{/if}
      {#each app.show.groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
      <option value="__sel" disabled={!app.selected.length}>the selected lights ({app.selected.length})</option>
    </select></label>
  </div>

  {#if live.has('speed')}
  <div class="knob">
    <span class="lab">Speed</span>
    <!-- (one row of its own across the knob's columns: the beats choice was squeezed to its arrow) -->
    <div class="spd">
    <label class="tempo" title="Follow the show tempo (Tap)"><input type="checkbox" checked={p.tempo} onchange={(e) => setTempo((e.target as HTMLInputElement).checked)} /> tempo</label>
    {#if p.tempo}
      <select value={String(p.speed)} onchange={(e) => set('speed', +(e.target as HTMLSelectElement).value)} aria-label="Beats per cycle">
        {#each BEATS as b (b)}<option value={String(b)}>{b < 1 ? `1/${1 / b} beat` : `${b} beat${b === 1 ? '' : 's'}`}</option>{/each}
        {#if !BEATS.includes(p.speed)}<option value={String(p.speed)}>{p.speed} beats</option>{/if}
      </select>
    {:else}
      <!-- (what it keeps is what it shows: -3 stayed in the field while 0.05 was kept) -->
      <span class="row"><NumField value={p.speed} min={0.05} max={600} step={0.1} required label="Seconds per cycle" width="5em" onset={(v) => { if (v !== undefined) set('speed', v); }} /> s</span>
    {/if}
    <span class="faint">per round{#if p.tempo} · {Math.round(p.speed * 60 / app.bpm * 10) / 10} s at {app.bpm} BPM{/if}</span>
    </div>
  </div>
  {/if}
  <CustomEffectFields {fx} {p} {set} />
  {#each own as q (q.id)}
    {@const v = vals[q.id] ?? q.default}
    {#if q.type === 'number'}
      <label class="knob" title={q.description ?? ''}><span class="lab">{q.name}</span><input type="range" min={q.min ?? 0} max={q.max ?? 1} step={q.step ?? ((q.max ?? 1) - (q.min ?? 0)) / 100} value={Number(v)} aria-label={q.name}
        oninput={(e) => setVal(q.id, +(e.target as HTMLInputElement).value)} /><b>{Math.round(Number(v) * 100) / 100}{q.unit ?? ''}</b></label>
    {:else if q.type === 'choice'}
      <label class="knob" title={q.description ?? ''}><span class="lab">{q.name}</span><select value={String(v)} aria-label={q.name} onchange={(e) => setVal(q.id, (e.target as HTMLSelectElement).value)}>
        {#each q.choices ?? [] as o (o.value)}<option value={o.value}>{o.name}</option>{/each}</select></label>
    {:else if q.type === 'toggle'}
      <label class="check" title={q.description ?? ''}><input type="checkbox" checked={!!v} onchange={(e) => setVal(q.id, (e.target as HTMLInputElement).checked)} /> {q.name}</label>
    {:else if q.type === 'colour'}
      <label class="knob" title={q.description ?? ''}><span class="lab">{q.name}</span><input type="color" value={String(v)} aria-label={q.name} oninput={(e) => setVal(q.id, (e.target as HTMLInputElement).value)} /></label>
    {/if}
  {/each}
  {#if live.has('size')}
    <label class="knob" title={def?.shape ? 'How big the picture is on the ring or matrix' : 'How far it moves, or how deep the colour or brightness swings'}><span class="lab">Size</span><input type="range" min="0" max="1" step="0.01" value={p.size} oninput={num('size')} aria-label="Size" />{@render typed('size', 'Size')}</label>
  {/if}
  {#if live.has('spread')}
    <label class="knob" title={def?.shape ? '0: every ring or matrix the same. 100: each one a step further on' : '0: all lights together. 100: spread evenly, one after the other'}><span class="lab">Spread</span><input type="range" min="0" max="1" step="0.01" value={p.spread} oninput={num('spread')} aria-label="Spread" />{@render typed('spread', 'Spread')}</label>
  {/if}
  {#if usesContrast}
    <label class="knob" title="How hard the light falls between dark and bright. Up: what's dim gets dimmer, what's bright gets brighter. Down: softer, more of it glows."><span class="lab">Contrast</span><input type="range" min="-1" max="1" step="0.01" value={p.contrast} oninput={num('contrast')} aria-label="Contrast" />{@render typed('contrast', 'Contrast', -100)}</label>
  {/if}
  {#if live.has('direction')}
  <div class="knob"><span class="lab">Direction</span>
    <div class="seg" role="radiogroup" use:radios aria-label="Direction">
      {#each dirs as [d, sym, title] (d)}<button role="radio" aria-checked={p.direction === d || (!!def?.shape && d === 'forward' && p.direction !== 'backward')} class:on={p.direction === d || (!!def?.shape && d === 'forward' && p.direction !== 'backward')} {title} aria-label={title} onclick={() => set('direction', d)}>{sym}</button>{/each}
    </div>
  </div>
  {/if}
  {#if usesColors}
    <div class="knob col"><span class="lab">Colours</span>
      <div class="pal">
        {#each p.colors as c, i (i)}
          <span class="pc"><input type="color" value={hex(c)} aria-label="Colour {i + 1}" oninput={(e) => { const cs = [...p.colors]; cs[i] = fromHex((e.target as HTMLInputElement).value); set('colors', cs); }} />
            {#if p.colors.length > 1}<button class="ghost x" aria-label="Remove colour {i + 1}" onclick={() => set('colors', p.colors.filter((_, j) => j !== i))}><Icon name="close" size={10} /></button>{/if}</span>
        {/each}
        {#if p.colors.length < 8}<button class="ghost" onclick={() => set('colors', [...p.colors, { r: 1, g: 1, b: 1 }])} aria-label="Add colour"><Icon name="plus" size={14} /></button>{/if}
      </div>
      <select onchange={(e) => { const v = (e.target as HTMLSelectElement).value; if (v) set('colors', PALETTES[v]); (e.target as HTMLSelectElement).value = ''; }} aria-label="Palette">
        <option value="">palette…</option>{#each Object.keys(PALETTES) as name (name)}<option value={name}>{name}</option>{/each}
      </select>
    </div>
  {/if}
  <label class="knob" title="How much of the effect is mixed over the look underneath: 100% is all effect, 0% is the look alone. Brightness is the lights' own intensity."><span class="lab">Strength</span><input type="range" min="0" max="1" step="0.01" value={p.level} oninput={num('level')} aria-label="Effect level" />{@render typed('level', 'Strength')}</label>

  <button class="ghost morebtn" onclick={() => (more = !more)} aria-expanded={more}>{more ? '▾' : '▸'} More</button>
  {#if more}
    {#if usesOrder}
      <label class="knob" title="Which light comes first: the order of the list, or where they are on the stage"><span class="lab">Order</span>
        <select value={p.order} onchange={(e) => set('order', (e.target as HTMLSelectElement).value)} aria-label="Order">
          <option value="list">as in the list</option><option value="x">left to right on the stage</option>
          <option value="y">back to front</option><option value="centre">from the centre out</option>
        </select></label>
    {/if}
    {#if live.has('blocks')}
      <label class="knob" title="Neighbours that move together: 2 = pairs"><span class="lab">Blocks</span><NumField value={p.blocks} min={1} max={32} required label="Blocks" onset={(v) => { if (v !== undefined) set('blocks', Math.round(v)); }} /></label>
    {/if}
    {#if usesWidth}
      <label class="knob" title="How long each step is on. 0 = one light's worth"><span class="lab">Width</span><input type="range" min="0" max="1" step="0.01" value={p.width} oninput={num('width')} aria-label="Width" /><b>{p.width ? pct(p.width) : 'auto'}</b></label>
    {/if}
    {#if live.has('low')}
      <label class="knob"><span class="lab">Dim to</span><input type="range" min="0" max="1" step="0.01" value={p.low} oninput={num('low')} aria-label="Low" />{@render typed('low', 'Dim to')}</label>
    {/if}
    {#if live.has('high')}
      <label class="knob"><span class="lab">Bright to</span><input type="range" min="0" max="1" step="0.01" value={p.high} oninput={num('high')} aria-label="High" />{@render typed('high', 'Bright to')}</label>
    {/if}
    {#if def?.category !== 'intensity'}
      <label class="check"><input type="checkbox" checked={p.lightUp} onchange={(e) => set('lightUp', (e.target as HTMLInputElement).checked)} /> switch the lights on (otherwise the cue decides how bright)</label>
    {/if}
    {#if hasBars}
      <label class="check"><input type="checkbox" checked={p.pixels} onchange={(e) => set('pixels', (e.target as HTMLInputElement).checked)} /> every pixel of a bar on its own</label>
    {/if}
    <button class="ghost" onclick={() => { fx.params = fx.kind === 'script' ? { ...(sc?.defaults ?? {}), script: p.script, vals: {} } : {}; }}><Icon name="update" />Back to the defaults</button>
    <button class="ghost" onclick={() => (sharing = !sharing)} aria-expanded={sharing} title="Save it as an effect file (.luxfx) that others can import">Share as a file…</button>
    {#if sharing}
      <div class="share" role="group" aria-label="Share as a file">
        <label>Your name <input bind:value={author} aria-label="Your name" maxlength="60" /></label>
        <label>What it is <input bind:value={about} aria-label="What it is" maxlength="300" placeholder={fx.name} /></label>
        <label>Licence <select bind:value={license} aria-label="Licence">
          <option value="CC-BY-4.0">CC BY 4.0 (others may use it, naming you)</option><option value="CC0-1.0">CC0 (anyone, anything)</option><option value="MIT">MIT</option>
        </select></label>
        {#if shareErr}<p class="err small">{shareErr}</p>{/if}
        <button class="primary" onclick={share}>Download the file</button>
      </div>
    {/if}
  {/if}
</div>

<style>
  .ed { border-top: 1px solid var(--line); padding-top: .5rem; display: flex; flex-direction: column; gap: .4rem; font-size: .86rem; }
  .top { display: flex; justify-content: center; }
  .shared { font-size: .8rem; color: var(--warn, #e9b949); display: flex; flex-wrap: wrap; gap: .3rem; align-items: center; }
  label { color: var(--muted); }
  .full { display: flex; flex-direction: column; gap: .15rem; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: .4rem; }
  .two label { display: flex; flex-direction: column; gap: .15rem; } .two select { width: 100%; }
  .knob { display: grid; grid-template-columns: 4.6rem 1fr auto; align-items: center; gap: .35rem; }
  .knob > :global(*:nth-child(n+2)) { min-width: 0; }
  .lab { color: var(--muted); }
  .knob b { width: 2.2rem; text-align: right; font-size: .8rem; color: var(--text); font-weight: 600; }
  .knob input[type=range] { width: 100%; }
  .spd { grid-column: 2 / -1; display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .6rem; }
  .spd select { width: auto; min-width: 7em; }
  .knob:has(.tempo) { grid-template-columns: 4.6rem auto 1fr auto; }
  .tempo { display: inline-flex; gap: .2rem; align-items: center; font-size: .8rem; }
  .seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 2px; grid-column: 2 / 4; }
  .seg button { padding: .15rem 0; font-size: .76rem; }
  .col { grid-template-columns: 4.6rem 1fr; }
  .col select { grid-column: 2; }
  .pal { display: flex; gap: .25rem; flex-wrap: wrap; align-items: center; }
  .pc { position: relative; }
  .pc input { width: 28px; height: 24px; padding: 0; border-radius: 5px; }
  .pc .x { position: absolute; top: -7px; right: -7px; padding: 1px; background: var(--panel2); border-radius: 50%; }
  .check { display: flex; gap: .35rem; align-items: center; font-size: .82rem; }
  .morebtn { align-self: flex-start; }
  .share { display: flex; flex-direction: column; gap: .35rem; border: 1px solid var(--line); border-radius: var(--radius-s); padding: .5rem; }
  .share label { display: flex; flex-direction: column; gap: .1rem; }
  .share input, .share select { width: 100%; }
  .small { margin: 0; font-size: .8rem; } .err { color: var(--pink); }
</style>
