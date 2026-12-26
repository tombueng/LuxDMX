<script lang="ts">
  // The jacks a pyro cue or a Timeline pyro moment fires (model/pyro.ts PyroShot): a node, then its
  // J1..J24 as toggles; several jacks, several nodes at once. Each jack shows what the node said it
  // is (match ok, open, ...) when it has been asked (the Pyro panel, or a scan).
  import { app } from '../app.svelte';
  import { JACK_SAID, JACKS, cleanShots, jackUses, type PyroShot } from '../model/pyro';

  let { shots, onchange, label = 'Pyro' }: { shots: PyroShot[]; onchange: (s: PyroShot[]) => void; label?: string } = $props();
  const nodes = $derived(app.pyro.nodes);
  let node = $state<string>('');
  $effect(() => { if (!nodes.some((f) => f.id === node)) node = shots[0]?.fixture && nodes.some((f) => f.id === shots[0].fixture) ? shots[0].fixture : nodes[0]?.id ?? ''; });
  const on = (j: number) => shots.some((s) => s.fixture === node && s.jack === j);
  function toggle(j: number) {
    const next = on(j) ? shots.filter((s) => !(s.fixture === node && s.jack === j)) : [...shots, { fixture: node, jack: j }];
    onchange(cleanShots(next));
  }
  const health = $derived.by(() => { const f = nodes.find((x) => x.id === node); return f ? app.pyro.health(f) : undefined; });
  const others = $derived(shots.filter((s) => s.fixture !== node));
  // (a jack this pick fires that another cue or moment fires too: it fires once a run, warned here)
  const twice = $derived.by(() => { void app.rev; const u = jackUses(app.show); return shots.map((s) => u.get(`${s.fixture}:${s.jack}`)).filter((x) => !!x); });
  const twiceHere = (j: number) => twice.some((u) => u.fixture === node && u.jack === j);
</script>

<div class="pick" role="group" aria-label={label}>
  {#if !nodes.length}
    <span class="muted">No pyro node in the show (Add fixtures: OpenFireworks Node).</span>
  {:else}
    {#if nodes.length > 1}
      <select bind:value={node} aria-label="Pyro node">{#each nodes as f (f.id)}<option value={f.id}>{f.name}</option>{/each}</select>
    {:else}<span class="muted">{nodes[0].name}</span>{/if}
    <div class="jacks">
      {#each Array.from({ length: JACKS }, (_, i) => i + 1) as j (j)}
        {@const st = health?.jacks[j - 1]}
        <button type="button" class="jack {st ?? ''}" class:on={on(j)} class:twice={twiceHere(j)} aria-pressed={on(j)} onclick={() => toggle(j)} title="J{j}{st ? `: ${JACK_SAID[st]}` : ''}{twiceHere(j) ? ': on another cue or moment too' : ''}">J{j}</button>
      {/each}
    </div>
    {#each twice as u (`${u.fixture}:${u.jack}`)}
      <p class="warn" role="status">J{u.jack} of {app.pyro.name(u.fixture)} is used {u.where.length} times ({u.where.slice(0, 3).join('; ')}{u.where.length > 3 ? '; …' : ''}): a jack fires once a run, the others are skipped.</p>
    {/each}
    {#if others.length}<span class="muted">and {others.length} jack{others.length > 1 ? 's' : ''} of {[...new Set(others.map((s) => app.pyro.name(s.fixture)))].join(', ')}</span>{/if}
  {/if}
</div>

<style>
  .pick { display: grid; gap: 6px; }
  .jacks { display: grid; grid-template-columns: repeat(8, 1fr); gap: 3px; }
  .jack { padding: 3px 0; font-size: 11px; font-weight: 600; border-radius: 4px; border: 2px solid transparent; background: #3a3a3a; color: #ccc; min-width: 0; }
  .jack.ok { border-color: #2a6; }
  .jack.open, .jack.short { border-color: #e80; }
  .jack.fired { text-decoration: line-through; }
  .jack.on { background: #c22; color: #fff; }
  .jack.twice { outline: 2px dashed #fc3; outline-offset: -2px; }
  .warn { margin: 0; font-size: 12px; color: #fc3; }
</style>
