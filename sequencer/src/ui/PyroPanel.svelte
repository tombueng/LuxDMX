<script lang="ts">
  // The pyro nodes (app/pyro.svelte.ts, model/pyro.ts): each node's jacks J1..J24 by what the node
  // says (no plug, match ok, open, short, fired, unknown), its voltages, its state and anomalies; the
  // safety as it goes out; what would keep the run from firing; and the runs' records (which shots
  // fired, which were skipped and why, which didn't go off). Arming is never done here: the node's
  // own page does that.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { JACK_SAID, JACKS, NODE_STATE_SAID, overlaps, TEST_DELAY, TEST_LIST, type JackState } from '../model/pyro';
  import { notOff, runCount, shotWhy, type PyroRunRecord } from '../model/pyroRuns';
  import { pyroChecklist, type CheckLine } from '../model/pyroCheck';
  import { LINK } from '../output/link';
  import { openPage } from '../app/deviceLinks';
  import { ui } from './ui.svelte';

  let { onclose }: { onclose: () => void } = $props();
  const P = app.pyro;
  let busy = $state(false);
  let picked = $state<string | null>(null);
  const runs = $derived([...(app.show.pyroRuns ?? [])].reverse());
  const live = $derived(Object.values(P.runs));
  // (the run going on first, as it goes; else the last one kept)
  const shown = $derived<PyroRunRecord | null>(runs.find((r) => r.id === picked) ?? live.find((r) => r.id === picked) ?? live[0] ?? P.last ?? runs[0] ?? null);
  const clash = $derived(overlaps(P.nodes));
  // a node's anomalies since the run going on started
  const since = (fid: string, now?: number) => { const a = live.find((r) => r.anomalies?.[fid])?.anomalies?.[fid]; return a && now !== undefined && now > a.from ? now - a.from : 0; };
  const ready = $derived((app.bridgeRev, app.bridges.some((b) => b.state === 'ready')));
  // (a node not found over RDM yet gets the rig scanned for it: pressed at once, the poll now and then, R47-4)
  async function refresh(asked = false) { busy = true; try { await P.ask(asked); } finally { busy = false; } }
  $effect(() => { if (ready && P.has) void refresh(); });
  // (while it's open: asked again every few seconds, the jacks change as matches go in)
  $effect(() => { if (!ready || !P.has) return; const t = setInterval(() => { if (!busy) void refresh(); }, 4000); return () => clearInterval(t); });
  // ---- before any GO: the checklist (model/pyroCheck.ts), live, each line with what to do (R47-3)
  const pyroPage = $derived(app.devicePages.find((d) => d.kind === 'pyro'));
  const check = $derived.by((): CheckLine[] => {
    void app.bridgeRev; void app.rev;
    const link = app.bridges.find((b) => b.host === LINK) as { state?: string; version?: string; claimOther?: boolean } | undefined;
    const shots = [
      ...app.show.cueLists.flatMap((l) => l.cues.flatMap((c, i) => (c.pyro?.length ? [{ where: `${l.name}, cue ${i + 1}${c.name ? ` ${c.name}` : ''}`, first: i === 0, delay: c.delay ?? 0 }] : []))),
      ...(app.show.timeline?.items ?? []).filter((i) => i.do.do === 'pyro' && i.do.shots.length).map((i) => ({ where: `the song at ${i.at.toFixed(1)} s`, first: false, delay: 0 })),
    ];
    return pyroChecklist({
      link: link ? { state: link.state, version: link.version } : undefined,
      otherWindow: P.other || !!link?.claimOther,
      nodes: P.nodes.map((f) => ({ id: f.id, name: f.name, found: !!P.device(f), health: P.health(f), page: !!pyroPage })),
      safety: P.safety, live: app.output === 'live', armed: app.sfxArmed, shots, overlaps: clash,
    });
  });
  const missing = $derived(check.filter((c) => c.state === 'bad').length);
  let testAt = $state<HTMLElement>();
  function act(c: CheckLine) {
    const d = c.act?.do;
    if (d === 'link') { onclose(); ui.askLink++; }
    else if (d === 'ask') void refresh(true);
    else if (d === 'page' && pyroPage) openPage(pyroPage);
    else if (d === 'stage') void app.askOnStage();
    else if (d === 'testcue') { testAt?.scrollIntoView({ block: 'nearest' }); testAt?.querySelector<HTMLElement>('select, button')?.focus(); }
  }
  // ---- "Make a test cue" (R47-8): pick a node and a jack, one list with one cue, the deck on it.
  // It never arms, never goes on stage, never fires: the person holds Arm and presses GO.
  let testNode = $state(''), testJack = $state(1), made = $state('');
  $effect(() => { if (!P.nodes.some((f) => f.id === testNode)) testNode = P.nodes[0]?.id ?? ''; });
  function makeTest() {
    const r = P.testCue(testNode, testJack);
    if (!r) return;
    made = `Made the list "${TEST_LIST}" with one cue: J${testJack} of ${P.name(testNode)} fires ${TEST_DELAY} s after its GO. The deck is on it. Hold Arm, then GO.`;
    ui.toast(`Test cue made: J${testJack} of ${P.name(testNode)}, ${TEST_DELAY} s after the GO. Hold Arm, then GO.`, 9000);
  }
  const v = (mv?: number) => (mv === undefined ? '–' : `${(mv / 1000).toFixed(2)} V`);
  const jackClass = (j: JackState | undefined) => j ?? 'unknown';
  const used = (fid: string) => new Set([...(app.show.cueLists.flatMap((l) => l.cues.flatMap((c) => c.pyro ?? []))), ...(app.show.timeline?.items ?? []).flatMap((i) => (i.do.do === 'pyro' ? i.do.shots : []))].filter((s) => s.fixture === fid).map((s) => s.jack));
</script>

<Modal title="Pyro" wide {onclose}>
  <div class="pyro">
    <div class="bar">
      <span class="safety" class:up={P.safety} role="status" aria-live="polite" data-safety={P.safety ? 'up' : 'down'}>
        <span class="dot"></span>{P.safety ? 'Safety up: the nodes may fire' : 'Safety down: nothing can fire'}</span>
      <button class="ghost" onclick={() => refresh(true)} disabled={busy || !ready} aria-busy={busy}><Icon name="search" />{P.finding ? 'Scanning the rig for the nodes…' : busy ? 'Asking the nodes…' : 'Ask the nodes'}</button>
      <span class="faint note">Arm the nodes in their own page. This app never arms a node: it sends the safety only while you're on stage and Arm is on.</span>
    </div>

    {#if !P.has}
      <p class="hint">No pyro node in the show. Add one with Add fixtures (OpenFireworks Node (24 ch), it starts on universe 100), or patch it from the rig check.</p>
    {:else}
      <section class="check" aria-label="Before the first GO" data-missing={missing}>
        <h3>Before the first GO {#if missing}<span class="warn">{missing} thing{missing > 1 ? 's' : ''} to do</span>{:else}<span class="ok">all set</span>{/if}</h3>
        <ul>
          {#each check as c (c.id)}
            <li class={c.state} data-check={c.id} data-state={c.state}>
              <span class="mark" aria-hidden="true">{c.state === 'ok' ? '✓' : c.state === 'bad' ? '!' : '?'}</span>
              <span><b>{c.text}</b>{#if c.fix && c.state !== 'ok'}<span class="faint">: {c.fix}</span>{/if}</span>
              {#if c.act && c.state !== 'ok'}<button class="ghost sm" onclick={() => act(c)}>{c.act.label}</button>{/if}
            </li>
          {/each}
        </ul>
        <p class="faint how">To fire: a cue's Pyro section (or a test cue below), then on stage hold Arm and press GO. Only a GO fires a jack, never this panel.</p>
      </section>
      <section class="test" aria-label="Try one jack" bind:this={testAt}>
        <h3>Try one jack</h3>
        <p class="faint">Put a test lamp (a small bulb) in the jack first, not a match. This makes a list "{TEST_LIST}" with one cue that fires the jack {TEST_DELAY} s after its GO, and puts the deck on it. It doesn't arm or fire anything.</p>
        <div class="row">
          {#if P.nodes.length > 1}<select bind:value={testNode} aria-label="Test node">{#each P.nodes as f (f.id)}<option value={f.id}>{f.name}</option>{/each}</select>{:else}<span>{P.nodes[0].name}</span>{/if}
          <select bind:value={testJack} aria-label="Test jack">{#each Array.from({ length: JACKS }, (_, i) => i + 1) as j (j)}<option value={j}>J{j}</option>{/each}</select>
          <button class="primary sm" onclick={makeTest}>Make a test cue</button>
        </div>
        {#if made}<p class="made" role="status">{made}</p>{/if}
      </section>
    {/if}

    {#each clash as [x, y] (x + y)}<p class="warns" role="alert">{x} and {y} share channels: the nodes ignore both, neither fires.</p>{/each}
    {#each P.nodes as f (f.id)}
      {@const h = P.health(f)}
      {@const d = P.device(f)}
      {@const mine = used(f.id)}
      <section class="node" aria-label="{f.name}">
        <header>
          <b>{f.name}</b>
          <span class="mono faint">{f.universe}.{f.address}</span>
          {#if h?.state}<span class="state {h.state}">{NODE_STATE_SAID[h.state]}</span>{:else if !d}<span class="state none" title="Not found over RDM yet: Ask the nodes scans the rig for it">not found yet</span>{:else}<span class="state none">no answer</span>{/if}
          {#if h}<span>VSYS {v(h.vsys)}</span><span>VFIRE {v(h.vfire)}</span>{#if h.temp !== undefined}<span>{h.temp} °C</span>{/if}
            {#if h.anomalies}<span class="warn" data-anomalies={h.anomalies}>{h.anomalies} anomal{h.anomalies === 1 ? 'y' : 'ies'} since it started{#if since(f.id, h.anomalies)}, {since(f.id, h.anomalies)} in this run{/if}</span>{/if}
            {#if h.valid !== undefined}<span class="faint">node's safety: {h.valid ? 'valid' : 'not valid'}</span>{/if}{/if}
        </header>
        <div class="jacks" role="list" aria-label="Jacks of {f.name}">
          {#each Array.from({ length: JACKS }, (_, i) => i + 1) as j (j)}
            {@const st = h?.jacks[j - 1]}
            <span class="jack {jackClass(st)}" class:used={mine.has(j)} role="listitem" data-jack={j} data-state={jackClass(st)} title="J{j}: {JACK_SAID[jackClass(st)]}{mine.has(j) ? ' (a cue fires it)' : ''}">J{j}</span>
          {/each}
        </div>
        {#if d?.messages?.length}
          <ul class="msgs">{#each d.messages.slice(-5).reverse() as m (m.n)}<li><span class="faint">{new Date(m.at).toLocaleTimeString()}</span> {m.text || `status ${m.id}`}</li>{/each}</ul>
        {/if}
      </section>
    {/each}
    {#if P.has}
      <p class="legend faint">
        {#each ['none', 'ok', 'open', 'short', 'fired', 'unknown'] as const as k (k)}<span class="jack {k}">{JACK_SAID[k]}</span>{/each}
        <span class="jack used">fired by a cue</span>
      </p>
    {/if}

    {#each live as r (r.id)}
      {#if r.warnings?.length}
        <div class="warns" role="alert"><b>Before {r.name}:</b><ul>{#each r.warnings as w, i (i)}<li>{w}</li>{/each}</ul></div>
      {/if}
    {/each}

    <h3>Runs</h3>
    {#if !runs.length && !live.length}<p class="faint">Nothing played with pyro yet. Each run of a song or a cue list with pyro is kept here (the last 20, with the show).</p>{/if}
    {#if runs.length}
      <div class="runs">
        {#each runs as r (r.id)}
          {@const bad = notOff(r).length}
          <button class="ghost run" class:sel={shown?.id === r.id} onclick={() => (picked = r.id)}>{r.name} <small class="faint">{new Date(r.started).toLocaleString()}</small>{#if bad}<span class="warn">{bad} not off</span>{:else if runCount(r).unknown}<span class="warn">not known</span>{:else}<span class="ok">all fired</span>{/if}</button>
        {/each}
      </div>
    {/if}
    {#if shown}
      <table class="report" aria-label="What the pyro did in {shown.name}">
        <thead><tr><th>Where</th><th>Jack</th><th>What happened</th></tr></thead>
        <tbody>
          {#each shown.shots as s, i (i)}
            <tr class="{s.state} {s.went ?? ''}" data-shot="{s.fixture}:{s.jack}" data-state={s.state}><td>{s.label}</td><td>J{s.jack} of {P.name(s.fixture)}</td><td>{shotWhy(s)}</td></tr>
          {/each}
        </tbody>
      </table>
      {#each Object.entries(shown.anomalies ?? {}) as [fid, a] (fid)}{#if a.to > a.from}<p class="warn">{P.name(fid)} counted {a.to - a.from} anomal{a.to - a.from === 1 ? 'y' : 'ies'} during it (see the node's event log).</p>{/if}{/each}
      <!-- (open when nothing of it went off: the reason is usually in there, R47-7) -->
      {#if shown.warnings?.length}<details class="atstart" open={!shown.shots.some((s) => s.went === 'yes')}><summary>Warnings at its start</summary><ul>{#each shown.warnings as w, i (i)}<li>{w}</li>{/each}</ul></details>{/if}
    {/if}
  </div>
</Modal>

<style>
  .pyro { display: grid; gap: 12px; }
  .bar { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
  .note { font-size: 12px; flex: 1 1 260px; }
  .safety { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; padding: 4px 10px; border-radius: 99px; background: var(--panel2, #222); }
  .safety .dot { width: 10px; height: 10px; border-radius: 50%; background: #3a8; }
  .safety.up .dot { background: #e33; box-shadow: 0 0 6px #e33; }
  .node { border: 1px solid var(--line, #333); border-radius: 8px; padding: 8px 10px; display: grid; gap: 8px; }
  .node header { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; font-size: 13px; }
  .state { padding: 1px 8px; border-radius: 99px; font-weight: 600; font-size: 12px; background: #555; }
  .state.armed { background: #c22; color: #fff; }
  .state.safe { background: #2a6; color: #fff; }
  .state.fault { background: #e80; color: #000; }
  .jacks { display: grid; grid-template-columns: repeat(12, minmax(36px, 1fr)); gap: 4px; }
  .jack { display: inline-block; text-align: center; padding: 4px 0; border-radius: 4px; font-size: 12px; font-weight: 600; background: #444; color: #ddd; border: 2px solid transparent; }
  .legend { display: flex; gap: 6px; flex-wrap: wrap; font-size: 12px; }
  .legend .jack { padding: 2px 8px; }
  .jack.none { background: #333; color: #888; }
  .jack.ok { background: #2a6; color: #fff; }
  .jack.open { background: #e80; color: #000; }
  .jack.short { background: #c22; color: #fff; }
  .jack.fired { background: #456; color: #ccd; text-decoration: line-through; }
  .jack.unknown { background: #555; color: #bbb; }
  .jack.used { border-color: #fc3; }
  .warn { color: #e80; }
  .ok { color: #3a8; }
  .warns { border-left: 3px solid #e80; padding: 4px 10px; font-size: 13px; }
  .warns ul, .msgs { margin: 4px 0 0; padding-left: 18px; font-size: 12px; }
  .runs { display: flex; gap: 6px; flex-wrap: wrap; }
  .run { display: inline-flex; gap: 6px; align-items: baseline; }
  .run.sel { outline: 2px solid var(--accent, #6af); }
  .report { width: 100%; border-collapse: collapse; font-size: 13px; }
  .report td, .report th { text-align: left; padding: 3px 6px; border-bottom: 1px solid var(--line, #333); }
  .report tr.skipped td:last-child, .report tr.no td:last-child { color: #e80; }
  .report tr.yes td:last-child { color: #3a8; }
  h3 { margin: 4px 0 0; font-size: 14px; }
  .check ul { list-style: none; margin: 4px 0; padding: 0; display: grid; gap: 3px; font-size: 13px; }
  .check li { display: flex; gap: 8px; align-items: baseline; }
  .check li .mark { width: 1.1em; text-align: center; font-weight: 700; }
  .check li.ok .mark { color: #3a8; }
  .check li.bad .mark { color: #e80; }
  .check li.later .mark { color: #9ab; }
  .check li button { margin-left: auto; }
  .check h3 span { font-weight: 500; margin-left: 6px; font-size: 12px; }
  .how { font-size: 12px; margin: 2px 0 0; }
  .test .row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .test p { margin: 2px 0 6px; font-size: 12px; }
  .made { color: #3a8; font-size: 13px; }
  .mono { font-family: ui-monospace, monospace; }
</style>
