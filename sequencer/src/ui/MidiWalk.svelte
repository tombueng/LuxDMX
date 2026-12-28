<script lang="ts">
  // Learn the page: every button and fader of the live page in turn waits for its pad, knob or
  // fader (the tile it's about is lit up on the page), so a controller is set up in a minute
  // instead of select, Learn, touch, for each. One Undo takes all of it back.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { bindingLabel, bindingOf, learnMidi, midiCanLight, type MidiBinding, type MidiMsg } from '../input/midi';
  import { PAD_LIGHTS } from '../store/kept';
  import { padLights } from './padLights';
  import { answers, learnable, newSeen, nextStep, see } from './midiWalk';
  import { widgetFace } from './widgetFace';
  import { ui } from './ui.svelte';

  // `only`: these controls, in this order (a small controller's pads, then its knobs, R45-5)
  let { page, names, only, at = $bindable(), onclose }: { page: string; names: string[]; only?: string[]; at: string | null; onclose: () => void } = $props();
  const all = $derived.by(() => {
    const ws = learnable(app.show.pages.find((p) => p.id === page)?.widgets ?? []);
    return only ? only.map((id) => ws.find((w) => w.id === id)).filter((w) => !!w) : ws;
  });
  const seen = newSeen();
  const pads = $derived(only ? all.filter((x) => x.type !== 'fader').length : 0);
  let i = $state(0), why = $state(''), done = $state(0), lights = $state(PAD_LIGHTS.get());
  const given: { id: string; midi: MidiBinding }[] = [];
  const w = $derived(all[i]);
  const name = $derived(w ? widgetFace(app, w).label : '');
  $effect(() => { at = w?.id ?? null; if (w) document.querySelector(`.live .grid [data-widget="${CSS.escape(w.id)}"]`)?.scrollIntoView({ block: 'nearest' }); });
  $effect(() => { const me = w; if (me) wait(); return () => learnMidi(null); });
  let changed = false;
  // (saved a moment later: while it's being taken down, what changed last still reads as it was)
  $effect(() => () => { if (changed) { app.holdUndo = false; app.markDirty(0); } });
  function wait() { learnMidi(take); }
  function take(m: MidiMsg) {
    const me = all[i];
    if (!me) return;
    see(seen, m);
    const a = answers(me, m, given.map((g) => g.midi), seen);
    if (!a.ok) { if (a.why) why = a.why; wait(); return; }
    if (!changed) { app.checkpoint(); app.holdUndo = changed = true; }   // (one undo step, however long it takes)
    app.midiIn.bindWidget(page, me, m);
    app.markDirty(0);
    given.push({ id: me.id, midi: bindingOf(m) });
    done++;
    next();
  }
  function next() {
    why = ''; nextStep(seen);
    if (i < all.length - 1) { i++; return; }
    finish();
  }
  // Back: the control before gets another go (what it was given counts as free again)
  function back() { why = ''; nextStep(seen); i--; const id = all[i].id, k = given.findIndex((g) => g.id === id); if (k >= 0) { given.splice(k, 1); done--; } }
  function finish() {
    ui.toast(done ? `${done} of ${all.length} on ${names[0] ?? 'the controller'} now. Try them` : 'Nothing learned', 5000);
    onclose();
  }
  function esc(e: KeyboardEvent) { if (e.key === 'Escape' && !document.querySelector('[aria-modal="true"]')) { e.preventDefault(); finish(); } }
</script>

<svelte:window onkeydown={esc} />
<section class="walk" aria-label="Learn the page">
  <Icon name="live" size={16} />
  {#if !names.length}<span role="status">Plug the controller in: it's found by itself.</span>
  {:else if w}
    <span role="status"><span class="faint">{i + 1} of {all.length}</span> {w.type === 'fader' ? `${only ? `Knob ${i - pads + 1}: turn it for` : 'Move the fader or knob for'}` : `${only ? `Pad ${i + 1}: touch it for` : 'Touch the pad for'}`} <b>{name}</b>{#if w.midi} <span class="faint">(now {bindingLabel(w.midi)})</span>{/if}{#if why}<span class="why">{why}</span>{/if}</span>
  {:else}<span>Nothing on this page to learn: add a button first.</span>{/if}
  <span class="grow"></span>
  {#if midiCanLight()}<label class="ck" title="The pads light up while their button is on"><input type="checkbox" checked={lights} onchange={(e) => { lights = (e.target as HTMLInputElement).checked; padLights(lights); }} /> Light the pads</label>{/if}
  <button class="ghost" onclick={back} disabled={i === 0}>Back</button>
  <button onclick={next} disabled={!w}>Skip</button>
  <button class="primary" onclick={finish}>Done</button>
</section>

<style>
  .walk { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem .6rem; padding: .5rem .7rem; border-radius: var(--radius); border: 1px solid var(--accent); background: color-mix(in srgb, var(--accent) 12%, transparent); }
  .grow { flex: 1; }
  .why { margin-left: .6rem; color: var(--warm-ink, #ffaa1c); }
  .ck { display: flex; align-items: center; gap: .35rem; }
</style>
