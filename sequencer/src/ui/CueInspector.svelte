<script lang="ts">
  // a typed time stays in what the field allows (0 to 10 minutes); the field shows what was kept
  import { cueNum, cueNumber, takenBy, setNumber } from '../model/cuenum';
  import { ui } from './ui.svelte';
  import NumField from './NumField.svelte';
  import PyroPick from './PyroPick.svelte';
  import { LEAD_S } from '../model/pyro';
  // Details of the selected cue(s). With several selected, timing changes apply to all of them.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import type { Advance, Cue, CueAction, Values } from '../model/types';
  import { colourWords } from '../model/colourName';
  import { songIndex, songName, songsOf } from '../model/timeline';
  import { lookColor } from '../engine/cuelook';
  import { resolveValues } from '../engine/resolve';

  const list = $derived(app.list);
  const sel = $derived(list?.cues.filter((c) => app.cueSel.includes(c.id)) ?? []);
  const one = $derived(sel.length === 1 ? sel[0] : undefined);
  const presets = $derived(new Map(app.show.presets.map((p) => [p.id, p])));

  function setAll<K extends keyof Cue>(k: K, v: Cue[K]) { for (const c of sel) c[k] = v; }
  function setSpread(v: number | undefined) { for (const c of sel) { if (v && v > 0) c.spread = { ...(c.spread ?? {}), delay: Math.min(600, v) }; else delete c.spread; } }
  // the fade in seconds or in beats (beats: timed at the tempo when the cue comes on; `fade` keeps
  // the same at the show's tempo, for what reads only seconds)
  const inBeats = $derived(sel[0]?.fadeBeats !== undefined);
  const r2 = (v: number) => Math.round(v * 100) / 100;
  function setFade(v: number) {
    for (const c of sel) {
      if (inBeats) { c.fadeBeats = Math.min(256, Math.max(0, v)); c.fade = r2(c.fadeBeats * 60 / app.show.settings.bpm); } else { c.fade = v; delete c.fadeBeats; }
    }
  }
  function fadeUnit(u: string) {
    for (const c of sel) if (u === 'beats') c.fadeBeats = Math.max(0, Math.round(c.fade * app.show.settings.bpm / 60)); else delete c.fadeBeats;
  }
  // colour, position, beam: a time of their own, or (emptied) the fade again
  const FAMILIES = [['color', 'Colour'], ['position', 'Position'], ['beam', 'Beam']] as const;
  function setTime(k: 'color' | 'position' | 'beam', v: number | undefined) {
    for (const c of sel) {
      const t = { ...(c.times ?? {}) };
      if (v === undefined) delete t[k]; else t[k] = Math.min(600, Math.max(0, v));
      if (Object.keys(t).length) c.times = t; else delete c.times;
    }
  }
  function setAdvance(mode: Advance['mode']) {
    for (const c of sel) {
      const t = 'time' in c.advance ? c.advance.time : 'beats' in c.advance ? c.advance.beats : 0;
      c.advance = mode === 'manual' ? { mode } : mode === 'beats' ? { mode, beats: t || 4 } : { mode, time: t || 2 };
    }
  }
  function setAdvVal(v: number) {
    for (const c of sel) {
      if (c.advance.mode === 'beats') c.advance = { mode: 'beats', beats: Math.max(0.25, v) };
      else if (c.advance.mode !== 'manual') c.advance = { mode: c.advance.mode, time: Math.max(0, v) };
    }
  }
  const advVal = (a: Advance) => ('time' in a ? a.time : 'beats' in a ? a.beats : 0);
  function addAction(c: Cue) {
    const other = app.show.cueLists.find((l) => l.id !== list?.id);
    if (!c.actions) c.actions = [];
    c.actions.push(other ? { do: 'start', list: other.id } : { do: 'blackout', on: false });
  }
  function setDo(c: Cue, i: number, d: CueAction['do']) {
    const a = c.actions![i];
    const target = 'list' in a ? a.list : app.show.cueLists.find((l) => l.id !== list?.id)?.id ?? '';
    // (a song: the one that's up, by its place, so moving to another song later doesn't change it)
    const up = songIndex(app.show);
    c.actions![i] = d === 'song' ? (up >= 0 ? { do: 'song', song: up } : { do: 'song' }) : d === 'blackout' ? { do: 'blackout', on: true } : d === 'off' ? { do: 'off' } : d === 'master' ? { do: 'master', list: target, level: 1 }
      : d === 'goto' ? { do: 'goto', list: target, cue: app.show.cueLists.find((l) => l.id === target)?.cues[0]?.id ?? '' } : { do: d, list: target };
  }
  // (a map: a find through the whole rig, three times for each light of the cue, made a GO in a
  // rig of 300 lights stall the page)
  const names = $derived(new Map(app.show.fixtures.map((f) => [f.id, f.name])));
  const fname = (id: string) => names.get(id) ?? '(gone)';
  // "Lights in this cue": the light the arrows are on; what each one does in the cue, said
  let lightAt = $state<string | undefined>();
  const lvlSaid = (i: unknown) => typeof i === 'number' ? (i <= 0 ? 'out' : i >= 1 ? 'full' : `${Math.round(i * 100)} %`) : i && typeof i === 'object' && 'preset' in i ? presets.get((i as { preset: string }).preset)?.name ?? 'a preset' : '';
  const lightSaid = (fid: string, v: Values) => [fname(fid), lvlSaid(v.intensity), colourWords(v.color, app.show.presets)].filter(Boolean).join(', ');
  function takeOut(c: Cue, fid: string) {
    const ids = Object.keys(c.values), i = ids.indexOf(fid);
    delete c.values[fid];
    if (lightAt === fid) lightAt = ids[i + 1] ?? ids[i - 1];
    app.toastUndo(`Took ${fname(fid)} out of this cue`);
  }
  function lightKeys(e: KeyboardEvent, c: Cue) {
    const ids = Object.keys(c.values);
    if (!ids.length) return;
    const i = Math.max(0, lightAt ? ids.indexOf(lightAt) : 0);
    const to = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? Math.min(ids.length - 1, i + 1) : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? Math.max(0, i - 1)
      : e.key === 'Home' ? 0 : e.key === 'End' ? ids.length - 1 : -1;
    if (to >= 0) { e.preventDefault(); e.stopPropagation(); lightAt = ids[to]; document.getElementById(`cuelight-${ids[to]}`)?.scrollIntoView({ block: 'nearest' }); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && lightAt) { e.preventDefault(); e.stopPropagation(); takeOut(c, lightAt); }
  }
</script>

<section class="insp" data-zone aria-label="Cue settings">
  {#if !sel.length}
    <p class="muted">Select a cue to see and change its timing, what happens next, and what it also does when it starts.</p>
  {:else}
    {#if one}
      <div class="row namerow">
        <!-- its number, like the script's (typing one keeps every cue's number from then on) -->
        <input class="cnum" inputmode="decimal" value={list ? cueNumber(list, list.cues.indexOf(one)) : ''} aria-label="Cue number" title="Cue number (20.5 goes between 20 and 21)"
               onchange={(e) => { const el = e.target as HTMLInputElement, v = Number(el.value.replace(',', '.'));
                 if (!list || !(v > 0) || !Number.isFinite(v)) { if (list) el.value = cueNumber(list, list.cues.indexOf(one)); return; }
                 // (it goes where its number says; a number that's taken is said)
                 app.checkpoint(); const bad = setNumber(list, one, v);
                 if (bad) { ui.toast(bad, 5000); el.value = cueNumber(list, list.cues.indexOf(one)); return; }
                 app.engine.players.get(list.id)?.sync(list); app.markDirty(0); }} />
        <input class="title" bind:value={one.name} aria-label="Cue name" />
      </div>
      {#if list}{@const dup = takenBy(list, one, cueNum(list, list.cues.indexOf(one)))}{#if dup}<p class="err small" role="status">"{dup.name}" has this number too.</p>{/if}{/if}
    {:else}
      <b>{sel.length} cues selected</b><span class="faint"> · changes apply to all</span>
    {/if}
    <div class="grid">
      <label>Fade <span><NumField value={inBeats ? sel[0].fadeBeats : sel[0].fade} max={inBeats ? 256 : 600} step={inBeats ? 1 : 0.5} label="Fade" onset={(v) => setFade(v ?? 0)} />
        <select class="unit" value={inBeats ? 'beats' : 's'} onchange={(e) => fadeUnit((e.target as HTMLSelectElement).value)} aria-label="Fade unit" title="Seconds, or beats at the tempo (a fade of 4 beats is one bar, whatever the music's speed)"><option value="s">s</option><option value="beats">beats</option></select></span></label>
      <label>Then <select value={sel[0].advance.mode} onchange={(e) => setAdvance((e.target as HTMLSelectElement).value as Advance['mode'])} aria-label="Next cue">
        <!-- (short: the longest was cut off in the inspector, "next cue N seconds aft…") -->
        <!-- (the number is the field below: no literal "N" in the words) -->
        <option value="manual">wait for GO</option><option value="wait">next, timed from its start</option>
        <option value="follow">next, a while after its fade</option><option value="beats">next after some beats</option></select></label>
      {#if sel[0].advance.mode !== 'manual'}
        <label title={sel[0].advance.mode === 'wait' ? 'Counted from when the cue starts (the fade included)' : sel[0].advance.mode === 'follow' ? 'Counted from when its fade is done' : 'At the tempo (Tap, or follow the music)'}>{sel[0].advance.mode === 'beats' ? 'Beats' : 'Seconds'} <span><NumField value={advVal(sel[0].advance)} min={sel[0].advance.mode === 'follow' ? 0 : sel[0].advance.mode === 'beats' ? 1 : 0.1} max={3600} step={0.5}
             label="Advance time" onset={(v) => { if (v !== undefined) setAdvVal(v); }} /></span></label>
      {/if}
    </div>
    <details>
      <summary class="muted">More timing</summary>
      <div class="grid">
        <label title="Delay: seconds after GO before its fade starts (typed: delay 2, or wait 2, the same here)">Delay <span><NumField value={sel[0].delay ?? 0} max={600} step={0.5} label="Delay" onset={(v) => setAll('delay', v || undefined)} /> s</span></label>
        <!-- (R55-5: the delay fanned across the lights, one after the other, as desks fan their times) -->
        <label title="Spread the delay over the lights: the first starts after the delay, the last this many seconds later, the others evenly between (command line: cue 1 delay 0 thru 2)">Delay spread <span><NumField value={sel[0].spread?.delay ?? 0} max={600} step={0.5} label="Delay spread" onset={(v) => setSpread(v)} /> s</span></label>
        {#if sel[0].spread?.delay}
          <label title="Which light goes first: a group's order (its lights in this cue), then the others in patch order">In the order of <select value={sel[0].spread.group ?? ''} aria-label="Delay spread order"
            onchange={(e) => { const g = (e.target as HTMLSelectElement).value; app.checkpoint(); for (const c of sel) if (c.spread) { if (g) c.spread.group = g; else delete c.spread.group; } app.markDirty(0); }}>
            <option value="">the patch</option>{#each app.show.groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}</select></label>
        {/if}
        <label>Fade out <span><NumField value={sel[0].fadeOut ?? sel[0].fade} max={600} step={0.5} label="Fade out" onset={(v) => setAll('fadeOut', v ?? 0)} /> s</span></label>
        {#each FAMILIES as [k, label] (k)}
          <label>{label} <span><NumField value={sel[0].times?.[k]} max={600} step={0.5} placeholder={String(sel[0].fade)} label="{label} time" onset={(v) => setTime(k, v)} /> s</span></label>
        {/each}
      </div>
      <p class="faint">Delay waits after GO before the fade starts (the command line takes <code>delay</code> or <code>wait</code>, both mean this; on some desks a wait is a time to the next cue: here that's Then). The card and Live's row show it first: <b>1 + 2/6 s</b> is a 1 s delay, then 2 s up and 6 s down. Delay spread fans the delay across the lights: 2 s and the PARs come up one after the other over 2 s, in the patch's order or a group's. Fade out is used for lights getting darker, e.g. a quick blackout but a slow fade up. Colour, Position and Beam can take times of their own (empty: the fade): a colour that changes at once while the heads take 4 s to move.</p>
    </details>
    {#if one}
      <!-- (a play's scenes and acts: a heading over this cue in the list, on Live and on the cue sheet; goto scene 4) -->
      <label title="Name a scene or an act that starts with this cue (Scene 4: The forest, Act 2). It shows as a heading in the cue list, on Live and on the cue sheet; goto scene 4 or Ctrl+K go to it. Empty: no scene starts here">Starts a scene
        <input value={one.scene ?? ''} placeholder="e.g. Scene 4: The forest" maxlength="80" aria-label="Starts a scene"
          onchange={(e) => { const v = (e.target as HTMLInputElement).value.trim().slice(0, 80); app.checkpoint(); if (v && !one.scene) one.block = true; if (v) one.scene = v; else delete one.scene; app.markDirty(0); }} /></label>
      <!-- (a block, R36-3: an edit before it tracks up to it and stops; a new scene gets one) -->
      <label class="chk" title="A block: an Update or a change before this cue tracks up to it and stops there, so this cue and the ones after it keep their look. A cue that starts a scene gets one when the scene is named">
        <input type="checkbox" checked={!!one.block} onchange={(e) => { app.checkpoint(); if ((e.target as HTMLInputElement).checked) one.block = true; else delete one.block; app.markDirty(0); }} />
        Block: tracking stops here</label>
      <label title="The script page this cue is called from: on the cue sheet and its card">Script page
        <input class="page" value={one.page ?? ''} placeholder="e.g. 34" maxlength="20" aria-label="Script page"
          onchange={(e) => { const v = (e.target as HTMLInputElement).value.trim().slice(0, 20); app.checkpoint(); if (v) one.page = v; else delete one.page; app.markDirty(0); }} /></label>
      <label class="note">Note <textarea rows="2" value={one.note ?? ''} oninput={(e) => (one.note = (e.target as HTMLTextAreaElement).value || undefined)} aria-label="Note"></textarea></label>
      <div class="sec">
        <div class="row"><span class="muted">When it starts, also:</span><button class="ghost" onclick={() => addAction(one)}><Icon name="plus" />action</button></div>
        {#each one.actions ?? [] as a, ai (ai)}
          <div class="act">
            <select value={a.do} onchange={(e) => setDo(one, ai, (e.target as HTMLSelectElement).value as CueAction['do'])} aria-label="Action">
              <option value="start">start</option><option value="go">GO on</option><option value="goto">play cue</option><option value="release">fade out</option>
              <option value="stop">stop</option><option value="master">set level of</option><option value="off">everything off</option><option value="blackout">blackout</option><option value="song">play the song</option></select>
            {#if a.do === 'goto'}
              {@const tl = app.show.cueLists.find((l) => l.id === a.list)}
              <select value={a.cue} onchange={(e) => (a.cue = (e.target as HTMLSelectElement).value)} aria-label="Action cue">{#each tl?.cues ?? [] as c, ci (c.id)}<option value={c.id}>{tl ? cueNumber(tl, ci) : ci + 1}. {c.name}</option>{/each}</select>
              <span class="muted">of</span>
              <select value={a.list} aria-label="Action list" onchange={(e) => { a.list = (e.target as HTMLSelectElement).value; a.cue = app.show.cueLists.find((l) => l.id === a.list)?.cues[0]?.id ?? ''; }}>
                {#each app.show.cueLists.filter((l) => l.id !== list?.id) as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</select>
            {:else if 'list' in a}<select bind:value={a.list} aria-label="Action list">{#each app.show.cueLists.filter((l) => l.id !== list?.id) as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</select>{/if}
            {#if a.do === 'master'}<NumField value={Math.round(a.level * 100)} max={100} label="Level" width="3.8em" onset={(v) => (a.level = (v ?? 0) / 100)} />%{/if}
            {#if a.do === 'song'}
              <!-- (a song of the set with its timed cues: from its start or a part, R22-8) -->
              {@const songs = songsOf(app.show)}
              {@const sng = songs[a.song ?? songIndex(app.show)]}
              <select value={a.song ?? -1} onchange={(e) => { const v = +(e.target as HTMLSelectElement).value; if (v < 0) delete a.song; else a.song = v; delete a.part; }} aria-label="Action song">
                <option value={-1}>the one that's up</option>{#each songs as t, si (si)}<option value={si}>{si + 1}. {songName(t, si)}</option>{/each}</select>
              {#if sng?.sections?.length}<span class="muted">from</span>
                <select value={a.part ?? ''} onchange={(e) => { const v = (e.target as HTMLSelectElement).value; if (v) a.part = v; else delete a.part; }} aria-label="Action part">
                  <option value="">its start</option>{#each sng.sections as sec, k (k)}<option value={sec.name}>{sec.name}</option>{/each}</select>{/if}
              {#if !songs.length}<span class="muted">(no song on the Timeline yet)</span>{/if}
            {/if}
            {#if a.do === 'blackout'}<select bind:value={a.on} aria-label="Blackout on or off"><option value={true}>on</option><option value={false}>off</option></select>{/if}
            <button class="ghost" onclick={() => one.actions!.splice(ai, 1)} aria-label="Remove action"><Icon name="close" size={14} /></button>
          </div>
        {/each}
      </div>
      {#if app.pyro.has || one.pyro?.length}
        <!-- pyro (model/pyro.ts): the jacks this cue fires when a GO plays it (or its list follows on
             to it after a GO); never from a jump, Auto GO, a fader or a page button -->
        <div class="sec pyrosec">
          <span class="muted">Pyro: fires when GO plays this cue</span>
          <PyroPick shots={one.pyro ?? []} label="Pyro jacks of this cue" onchange={(s) => { app.checkpoint(); if (s.length) one.pyro = s; else delete one.pyro; app.markDirty(0); }} />
          <!-- (the first cue of a list: the safety goes up with its GO, so its shots need a delay of LEAD_S
               or more, which counts for the lead; a first cue with one fires, R47-8) -->
          {#if one.pyro?.length && list && list.cues.indexOf(one) === 0}
            {#if (one.delay ?? 0) < LEAD_S}<p class="err small" data-testid="pyro-first">The first cue of a list: its pyro is skipped unless the cue waits (the safety goes up with its GO and needs {LEAD_S} s before a shot). Give it a delay of 2 s, or put a cue before it. <button class="ghost sm" onclick={() => { app.checkpoint(); one.delay = 2; app.markDirty(0); }}>Delay 2 s</button></p>
            {:else}<p class="muted small" data-testid="pyro-first">The first cue of a list: its jacks fire {one.delay} s after its GO (the safety goes up with the GO, {LEAD_S} s before a shot).</p>{/if}
          {/if}
        </div>
      {/if}
      <div class="sec">
        <span class="muted" id="cue-lights-lab">Lights in this cue ({Object.keys(one.values).length})</span>
        <!-- one Tab stop, not one Remove button per light (75 in a play's cue: 88 Tabs through the cue
             settings, R29-6): the arrows pick a light, Delete takes it out; each says its level and colour -->
        {#if Object.keys(one.values).length}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div class="fixtures" role="listbox" tabindex="0" aria-labelledby="cue-lights-lab" aria-describedby="cue-lights-how"
             aria-activedescendant={lightAt ? `cuelight-${lightAt}` : undefined} onkeydown={(e) => lightKeys(e, one)} onfocus={() => { if (!lightAt || !(lightAt in one.values)) lightAt = Object.keys(one.values)[0]; }}>
          {#each Object.entries(one.values) as [fid, v] (fid)}
            {@const lc = lookColor(resolveValues(v, fid, presets))}
            <!-- svelte-ignore a11y_click_events_have_key_events (the listbox has the keys) -->
            <span class="fxc" class:at={lightAt === fid} role="option" tabindex="-1" id="cuelight-{fid}" aria-selected={lightAt === fid} aria-label={lightSaid(fid, v)} title={lightSaid(fid, v)} onclick={(e) => { lightAt = fid; ((e.currentTarget as HTMLElement).parentElement as HTMLElement).focus(); }}>
              <span class="sw" style="background:{lc.css}"></span>{fname(fid)}
              <!-- (the mouse's ×: not a button of its own inside the option, Delete is the keyboard's) -->
              <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
              <span class="x" aria-hidden="true" onclick={(e) => { e.stopPropagation(); takeOut(one, fid); }} title="Remove {fname(fid)} from this cue"><Icon name="close" size={12} /></span>
            </span>
          {/each}
        </div>
        <span class="sr-only" id="cue-lights-how">Arrows to pick a light, Delete takes it out of the cue.</span>
        {/if}
      </div>
    {/if}
  {/if}
</section>

<style>
  .insp { width: 270px; flex: none; overflow: auto; border-left: 1px solid var(--line); padding-left: .6rem; display: flex; flex-direction: column; gap: .45rem; font-size: .88rem; }
  .title { font-weight: 650; flex: 1; min-width: 0; }
  .namerow { gap: .4rem; } .small { font-size: .8rem; margin: 0; } .cnum { width: 4.2em; text-align: center; font-weight: 650; font-variant-numeric: tabular-nums; }
  .grid { display: grid; grid-template-columns: minmax(5.5rem, 1fr) minmax(0, 2fr); gap: .4rem; }
  details .grid { grid-template-columns: 1fr 1fr; }
  /* a long "Then" choice must never squeeze the number next to it */
  label select { width: 100%; min-width: 0; text-overflow: ellipsis; }
  label select.unit { width: auto; flex: none; padding-inline: .3rem; }
  label span :global(input) { min-width: 3.4rem; flex: 1; }
  label { display: flex; flex-direction: column; gap: .15rem; color: var(--muted); font-size: .82rem; }
  label span { display: flex; align-items: center; gap: .25rem; color: var(--muted); }
  label :global(input) { width: 100%; }
  .note textarea { resize: vertical; }
  label.chk { flex-direction: row; align-items: center; gap: .4rem; }
  label.chk input { width: auto; }
  input.page { max-width: 8rem; }
  .sec { display: flex; flex-direction: column; gap: .3rem; }
  .act { display: flex; gap: .25rem; align-items: center; flex-wrap: wrap; }
  .fixtures { display: flex; flex-wrap: wrap; gap: .2rem; }
  .fxc { display: inline-flex; align-items: center; gap: .25rem; font-size: .78rem; border: 1px solid var(--line); border-radius: 999px; padding: 0 .1rem 0 .35rem; }
  .sw { width: .6rem; height: .6rem; border-radius: 50%; border: 1px solid #0006; }
  .fxc .x { display: inline-flex; padding: .05rem; border-radius: 50%; color: var(--muted); cursor: pointer; }
  .fxc .x:hover { color: var(--text); background: #ffffff14; }
  .fixtures:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; border-radius: 6px; }
  .fixtures:focus-visible .fxc.at { border-color: var(--accent); background: #ffaa1c22; }
  @media (forced-colors: active) {
    .sw { forced-color-adjust: none; }
    .fixtures:focus-visible .fxc.at { outline: 2px solid Highlight; outline-offset: 1px; }
  }
  @media (max-width: 1100px) { .insp { width: 210px; } }
  @media (max-width: 760px) { .insp { width: auto; border-left: 0; border-top: 1px solid var(--line); padding: .5rem 0 0; } }
</style>
