<script lang="ts">
  import { how } from '../app/platform';
  import NumField from './NumField.svelte';
  import { SONG_NAME, SPECIAL_NAME } from './widgetFace';
  // Settings of the live control selected in Edit mode.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { enableMidi, learnMidi, bindingLabel, midiSupported } from '../input/midi';
  import { ui } from './ui.svelte';
  import type { ListAction, Widget } from '../model/types';

  let { page, id, onremove, onclose }: { page: string; id: string; onremove: () => void; onclose: () => void } = $props();
  // Looked up in the show, so the edits land in the show's own object.
  const w = $derived(app.show.pages.find((p) => p.id === page)?.widgets.find((x) => x.id === id) as Widget);
  const ACTIONS: [ListAction, string][] = [
    ['go', 'GO: next cue'], ['toggle', 'On / off'], ['flash', 'Flash while held'], ['back', 'Back one cue'],
    ['release', 'Fade out'], ['solo', 'Solo: start it, fade the others out'], ['select', 'Make GO play it (set list)'],
  ];
  const listOf = (id: string) => app.show.cueLists.find((l) => l.id === id);
  // the page's own keys: Space is GO, B Blackout (unless a button takes B); the others' keys
  const RESERVED: Record<string, string> = { ' ': 'GO (Space)', b: 'Blackout (B)' };
  function setKey(v: string) {
    const k = v.slice(-1).toLowerCase();
    if (k) w.key = k; else delete w.key;
    app.markDirty(0);
  }
  function keyDown(e: KeyboardEvent) {
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); setKey(e.key === ' ' ? '' : e.key); (e.target as HTMLInputElement).value = w.key ?? ''; }
    else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); setKey(''); (e.target as HTMLInputElement).value = ''; }
  }
  const clash = $derived.by(() => {
    const k = w?.key?.toLowerCase();
    if (!k) return '';
    const other = app.show.pages.find((p) => p.id === page)?.widgets.find((x) => x.id !== id && x.key?.toLowerCase() === k);
    if (other) return `${k.toUpperCase()} is also ${other.label || 'another button'}'s key here: the first one wins.`;
    return RESERVED[k] ? `${k.toUpperCase()} is ${RESERVED[k]} on this page; this button takes it over.` : '';
  });
  let learning = $state(false);
  async function learn() {
    try { await enableMidi(); } catch (e) { ui.toast((e as Error).message); return; }
    learning = true;
    learnMidi((m) => { learning = false; app.checkpoint(); const lost = app.midiIn.bindWidget(page, w, m); if (lost) ui.toast(`It was on ${lost}: that one doesn't answer it any more`, 5000); });
  }
  $effect(() => () => learnMidi(null));      // stop listening when the editor closes
  const KIND: Record<string, string> = { list: 'Cue list button', cue: 'Look', effect: 'Effect button', fader: 'Fader', group: 'Flash', preset: 'Colour or position', fog: 'Fog', special: 'Button', label: 'Heading', cuelist: 'Cue list', song: 'Song button' };
  // Escape closes it (not while typing a name: there it only leaves the field)
  function esc(e: KeyboardEvent) { if (e.key === 'Escape' && !(e.target as HTMLElement).closest('input, textarea, select') && !document.querySelector('[aria-modal="true"]')) { e.preventDefault(); onclose(); } }
</script>

<svelte:window onkeydown={esc} />
<aside class="we" aria-label="Control settings">
  <div class="row"><h2>{KIND[w.type] ?? 'Control'}{w.label ? `: ${w.label}` : ''}</h2><span class="grow"></span><button class="ghost" onclick={onclose} aria-label="Close settings" title="Close (Esc)"><Icon name="close" /></button></div>
  <label>Label <input bind:value={w.label} placeholder="(automatic)" aria-label="Label" /></label>

  {#if w.type === 'list'}
    <label>Cue list <select bind:value={w.list} aria-label="Cue list">{#each app.show.cueLists as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</select></label>
    <label>Does <select bind:value={w.action} aria-label="Action">{#each ACTIONS as [a, t] (a)}<option value={a}>{t}</option>{/each}</select></label>
  {:else if w.type === 'cue'}
    <label>Cue list <select value={w.list} aria-label="Cue list" onchange={(e) => { w.list = (e.target as HTMLSelectElement).value; w.cue = listOf(w.list)?.cues[0]?.id ?? ''; }}>
      {#each app.show.cueLists as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</select></label>
    <label>Cue <select bind:value={w.cue} aria-label="Cue">{#each listOf(w.list)?.cues ?? [] as c, i (c.id)}<option value={c.id}>{i + 1}. {c.name}</option>{/each}</select></label>
  {:else if w.type === 'effect'}
    <label>Effect <select bind:value={w.effect} aria-label="Effect">{#each app.show.effects as e (e.id)}<option value={e.id}>{e.name}</option>{/each}</select></label>
    <label>Does <select bind:value={w.action} aria-label="Action"><option value="toggle">On / off</option><option value="flash">Flash while held</option></select></label>
  {:else if w.type === 'fader'}
    <label>Controls <select value={w.target === 'list' || w.target === 'effect' || w.target === 'group' ? `${w.target}:${w.ref}` : w.target} aria-label="Fader target" onchange={(e) => {
      const [t, ref] = (e.target as HTMLSelectElement).value.split(':');
      w.target = t as typeof w.target; w.ref = ref;
    }}>
      <option value="grand">Grand master</option><option value="bpm">Tempo</option><option value="fxSpeed">FX speed (every effect)</option><option value="fxSize">FX size (every effect)</option>{#if app.hazers.length || w.target === 'haze'}<option value="haze">Haze level (the hazers, all night)</option>{/if}
      <optgroup label="Cue list level">{#each app.show.cueLists as l (l.id)}<option value="list:{l.id}">{l.name}</option>{/each}</optgroup>
      <optgroup label="Effect level">{#each app.show.effects as e (e.id)}<option value="effect:{e.id}">{e.name}</option>{/each}</optgroup>
      <!-- (a group's level: the dance floor, the shelves; the first fader a bar owner reaches for, and it wasn't there) -->
      {#if app.show.groups.length}<optgroup label="Group level">{#each app.show.groups as g (g.id)}<option value="group:{g.id}">{g.name}</option>{/each}</optgroup>{/if}
    </select></label>
  {:else if w.type === 'fog'}
    <p class="faint">Fog only runs while the button is held, and switches off after the maximum even if it's still held.</p>
    <!-- (the number beside each: a slider alone didn't say how much) -->
    <label>Output <span class="rng"><input type="range" min="0.1" max="1" step="0.05" bind:value={w.level} aria-label="Fog output" /><output>{Math.round((w.level ?? 1) * 100)}%</output></span></label>
    <!-- (emptied, it comes back with the maximum it has: it stayed blank while the button said 60 s) -->
    <label>Maximum (s) <NumField value={w.max} min={1} max={60} required label="Maximum seconds" onset={(v) => { if (v !== undefined) w.max = v; }} /></label>
    <div class="fx">
      {#each app.show.fixtures.filter((f) => app.caps(f.id).fog) as f (f.id)}
        <label class="ck"><input type="checkbox" checked={w.fixtures.includes(f.id)} onchange={(e) => { w.fixtures = (e.target as HTMLInputElement).checked ? [...w.fixtures, f.id] : w.fixtures.filter((x) => x !== f.id); }} />{f.name}</label>
      {:else}<p class="err">No fog or haze machine in the patch.</p>{/each}
    </div>
  {:else if w.type === 'group'}
    <label>Group <select bind:value={w.group} aria-label="Group">{#each app.show.groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}</select></label>
    <label>Level <span class="rng"><input type="range" min="0" max="1" step="0.05" bind:value={w.level} aria-label="Flash level" /><output>{Math.round((w.level ?? 1) * 100)}%</output></span></label>
    <label>Strobe while held <span class="rng"><input type="range" min="0" max="1" step="0.05" value={w.strobe ?? 0} oninput={(e) => (w.strobe = +(e.target as HTMLInputElement).value || undefined)} aria-label="Strobe" /><output>{w.strobe ? `${Math.round(w.strobe * 100)}%` : 'off'}</output></span></label>
    <label class="ck"><input type="checkbox" checked={!!w.white} onchange={(e) => { w.white = (e.target as HTMLInputElement).checked || undefined; }} /> White while held (a blinder), whatever colour they had</label>
  {:else if w.type === 'preset'}
    <label>Preset <select bind:value={w.preset} aria-label="Preset">
      {#each [['color', 'Colours'], ['position', 'Positions'], ['beam', 'Beam'], ['intensity', 'Intensity']] as [k, t] (k)}
        {@const some = app.show.presets.filter((p) => p.kind === k)}
        {#if some.length}<optgroup label={t}>{#each some as p (p.id)}<option value={p.id}>{p.name}</option>{/each}</optgroup>{/if}
      {/each}</select></label>
    <label>On <select value={w.group ?? ''} onchange={(e) => { const g = (e.target as HTMLSelectElement).value; if (g) w.group = g; else delete w.group; }} aria-label="On which lights">
      <option value="">every light that can</option>{#each app.show.groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}</select></label>
    <p class="faint">Stays over whatever look is playing until it's tapped again. Another one for the same lights takes its place.</p>
  {:else if w.type === 'song'}
    <!-- the set list (Timeline): a name that was only the old action's goes with it -->
    <label>Does <select value={w.do} aria-label="Song action" onchange={(e) => { if (w.label === SONG_NAME[w.do]) w.label = undefined; w.do = (e.target as HTMLSelectElement).value as typeof w.do; }}>
      <option value="play">Play / pause the song</option><option value="next">Next song: the next one up, ready to play</option>
      <option value="part">Next part: on the next bar line, on to the song's next part</option>
      <option value="hold">Hold part: the part it's in goes round until pressed again (a vamp)</option></select></label>
    <p class="faint">The songs are the set list on the Timeline. Going to the next song never darkens the stage, and a jump to the next part never fires what it skips.</p>
  {:else if w.type === 'cuelist'}
    <label>Cue list <select bind:value={w.list} aria-label="Cue list">{#each app.show.cueLists as l (l.id)}<option value={l.id}>{l.name}</option>{/each}</select></label>
    <p class="faint">All its cues, with their numbers, fades and notes. In the show a cue is jumped to by holding its row.</p>
  {:else if w.type === 'special'}
    <!-- a name that was only the old action's ("Blackout") goes with it: a blinder must never read Blackout -->
    <label>Does <select value={w.do} aria-label="Special action" onchange={(e) => { if (w.label === SPECIAL_NAME[w.do]) w.label = undefined; w.do = (e.target as HTMLSelectElement).value as typeof w.do; }}>
      <option value="blackout">Blackout on / off</option><option value="releaseAll">Release everything</option>
      <option value="tap">Tap the tempo</option><option value="one">The 1 (press on the first beat of a bar)</option><option value="stopEffects">Stop effects (the cues' own too, until the next cue)</option>
      <option value="blinder">Blinder: every light white while held</option><option value="drop">Drop: white, strobes and a fog burst while held</option><option value="strobe">Strobe: the lights that are on strobe in their own colours while held</option>
      <option value="fadeOut">Fade out to black (and back in on the next press)</option>
      <option value="nextPage">Next page (PageDown does it too)</option><option value="prevPage">Previous page (PageUp)</option>
      <option value="autopilot">Autopilot on / off (the looks by themselves, with the music)</option><option value="energy">The autopilot's energy (by the music, calm, party)</option>
      <option value="haze">Haze on / off (the hazers at their level, all night)</option></select></label>
    {#if w.do === 'drop'}
      <!-- (a strobe hit without smoke: the Drop fogged every time, review 17) -->
      <label class="check"><input type="checkbox" checked={!w.noFog} onchange={(e) => { if ((e.target as HTMLInputElement).checked) delete w.noFog; else w.noFog = true; }} /> With a fog burst</label>
    {/if}
    {#if w.do === 'fadeOut'}
      <label>Over <input type="number" min="0.5" max="60" step="0.5" value={w.seconds ?? 5} aria-label="Fade out time in seconds"
        onchange={(e) => { const v = (e.target as HTMLInputElement).valueAsNumber; if (Number.isFinite(v)) w.seconds = Math.max(0.5, Math.min(60, v)); }} /> s</label>
    {/if}
  {/if}

  {#if w.type !== 'label'}
    <div class="two">
      <!-- (a key pressed in the field is the key, replacing the one there: it took nothing until
           Backspace; and one another button or the page's own keys use is said) -->
      <label>Key <input maxlength="1" value={w.key ?? ''} placeholder="none" aria-label="Keyboard key" onkeydown={keyDown} oninput={(e) => setKey((e.target as HTMLInputElement).value)} /></label>
      {#if clash}<span class="clash" role="status">{clash}</span>{/if}
      {#if w.type === 'fader'}
        <!-- (a page locked for the show greys every level fader; the house lights for the video may stay in reach, review 28) -->
        <label class="ck" title="On a page locked for the show this fader still works (the house lights, a master); every other level fader is greyed there"><input type="checkbox" checked={!!w.whileLocked} onchange={(e) => { app.checkpoint(); if ((e.target as HTMLInputElement).checked) w.whileLocked = true; else delete w.whileLocked; app.markDirty(0); }} /> Works while locked</label>
        {#if w.target === 'fxSpeed'}
          <!-- (FX speed in doublings keeps the chases on the beat; free goes anywhere, off the beat, R41-3) -->
          <label class="ck" title="Unticked it moves in steps, quarter, half, x1, x2, x4, and the tempo effects stay on the beat (back on it by the next bar). Ticked any speed, and the chases fall between the kicks"><input type="checkbox" checked={!!w.free} onchange={(e) => { app.checkpoint(); if ((e.target as HTMLInputElement).checked) w.free = true; else delete w.free; app.markDirty(0); }} /> Any speed (off the beat)</label>
        {/if}
      {:else}
      <label class="ck" title="It fires only when held a moment (tile, key or pad): a foot brushing the pedal or a stray tap doesn't set it off"><input type="checkbox" checked={!!w.hold} onchange={(e) => { app.checkpoint(); if ((e.target as HTMLInputElement).checked) w.hold = true; else delete w.hold; app.markDirty(0); }} /> Hold to fire</label>
      {/if}
      <label title="The button's own colour on this page (not the lights')">Button colour <input type="color" value={w.color ?? '#45d85c'} oninput={(e) => (w.color = (e.target as HTMLInputElement).value)} aria-label="Colour" /></label>
    </div>
    <div class="midi">
      <span class="lab">MIDI</span>
      {#if learning}<span class="learn">move a knob or hit a pad…</span><button class="ghost" onclick={() => { learning = false; learnMidi(null); }}>Cancel</button>
      {:else if w.midi}<span class="chip">{bindingLabel(w.midi)}</span><button class="ghost" onclick={learn}>Learn again</button><button class="ghost" aria-label="Forget MIDI" onclick={() => { delete w.midi; }}><Icon name="close" size={12} /></button>
      {:else}<button onclick={learn} disabled={!midiSupported()} title={midiSupported() ? 'Press, then touch the control on your MIDI controller' : how('midi')}>Learn</button>{/if}
    </div>
    {#if w.type !== 'fader'}<label class="ck"><input type="checkbox" checked={w.size === 2} onchange={(e) => (w.size = (e.target as HTMLInputElement).checked ? 2 : 1)} /> double width</label>{/if}
  {/if}
  <button class="ghost danger" onclick={onremove}><Icon name="trash" />Remove</button>
</aside>

<style>
  .rng { display: flex; align-items: center; gap: .4rem; }
  .rng input { flex: 1; min-width: 0; }
  .rng output { min-width: 2.6em; text-align: right; font-variant-numeric: tabular-nums; font-size: .82rem; color: var(--text); }
  .we { width: 260px; display: flex; flex-direction: column; gap: .45rem; background: var(--panel); border: 0; border-radius: var(--radius); padding: .6rem; font-size: .86rem; }
  .we :global(input:not([type=checkbox]):not([type=color])), .we :global(select) { width: 100%; min-width: 0; }
  .two > :global(*) { min-width: 0; }
  label { display: flex; flex-direction: column; gap: .15rem; color: var(--muted); }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: .4rem; }
  .two input[type=color] { width: 100%; height: 2rem; padding: 0; }
  .ck { flex-direction: row; align-items: center; gap: .35rem; }
  .fx { display: flex; flex-direction: column; gap: .2rem; }
  .midi { display: flex; align-items: center; gap: .35rem; flex-wrap: wrap; }
  .midi .lab { color: var(--muted); width: 2.6rem; }
  .learn { color: var(--orange); font-size: .82rem; animation: blink 1s infinite; }
  @keyframes blink { 50% { opacity: .4; } }
  @media (max-width: 900px) { .we { width: auto; } }
  .clash { color: var(--orange); font-size: .8rem; }
</style>
