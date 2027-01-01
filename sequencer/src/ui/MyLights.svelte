<script lang="ts">
  import Term from './Term.svelte';
  import { radios } from './radios';
  // "These are my lights": how many PARs, heads and bars, how big the stage, and there's a show to
  // play: the lights placed and addressed, groups, looks, effects, a Live page. At the end the
  // addresses to set on the real ones, and the way on (try the looks, set up the heads).
  import { draws3dFast } from '../perf/gpu';
  import Modal from './Modal.svelte';
  import KeepNote from './KeepNote.svelte';
  import FixtureEditor from './FixtureEditor.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { bestMode, GENERIC, kindOf, modeOf, typeLabel, type FixtureKind } from '../model/library';
  import type { Entry } from '../library/catalog';
  import type { FixtureType } from '../model/types';
  import { fitRig, patchOf, SIZES, SPOT_LABEL, across, type Have, type Spot } from '../content/myRig';
  import ModelFinder from './ModelFinder.svelte';
  import ManualOrder from './ManualOrder.svelte';
  import { leaveStage } from './leave';
  import { startMyRig, type Purpose } from './myRigStart';
  import { setThemUp } from './actions';
  import { MY_LIGHTS } from '../store/kept';
  import { DECK, stageSize } from '../stage3d/geometry';
  import { untrack } from 'svelte';

  let { onclose }: { onclose: () => void } = $props();

  const gen = (id: string) => GENERIC.find((g) => g.id === id)!;
  interface Row { key: string; icon: string; what: string; hint: string; name: string; kinds: FixtureKind[]; types: string[]; spots: Spot[]; max: number;
    count: number; typeId: string; own?: FixtureType; mode: string; spot: Spot; start: number | null; unsure?: boolean }
  const row = (r: Pick<Row, 'key' | 'icon' | 'what' | 'hint' | 'name' | 'kinds' | 'types' | 'spots' | 'max' | 'count'>): Row => ({ ...r, typeId: r.types[0], mode: '', spot: r.spots[0], start: null });
  let rows = $state<Row[]>([
    // (a theatre, a school hall: lamps on a dimmer pack, one channel each. First, so a pack set to 1
    // gets 1 to 12, as packs usually are; they light the front in the looks)
    row({ key: 'dim', icon: 'dimmer', what: 'Dimmer channels', hint: 'Lamps on a dimmer pack (fresnels, profiles, PCs): one channel each', name: 'Dimmer', kinds: ['dimmer'], count: 0, max: 512, spots: ['front', 'back', 'both'], types: ['gen-dimmer'] }),
    row({ key: 'par', icon: 'fixture', what: 'LED PARs', hint: 'Round colour lights, the usual start', name: 'PAR', kinds: ['par'], count: 4, max: 512, spots: ['front', 'back', 'both', 'floor', 'floorfront'],
      
      // (by channel count; colour-first ones too: many cheap PARs' manuals start with "CH1 Red")
      types: ['gen-drgbsms', 'gen-rgb', 'gen-drgb', 'gen-rgbd', 'gen-rgbw', 'gen-drgbw', 'gen-rgbwd', 'gen-drgbws', 'gen-rgbwds', 'gen-rgbwauv', 'gen-rgbdsms', 'gen-rgbwdsm', 'gen-drgbwsms', 'gen-drgbwauvs'] }),
    row({ key: 'head', icon: 'mover', what: 'Moving heads', hint: 'They turn and tilt', name: 'Head', kinds: ['mover'], count: 0, max: 512, spots: ['back', 'front', 'floor', 'floorfront'],
      types: ['gen-mover8', 'gen-mover16', 'gen-wash', 'gen-spotgobo', 'gen-roll'] }),
    row({ key: 'bar', icon: 'bar', what: 'LED bars', hint: 'A row of LEDs you control one by one', name: 'Bar', kinds: ['bar'], count: 0, max: 512, spots: ['floor', 'floorfront', 'back', 'front'],
      types: ['gen-bar8', 'gen-bar12', 'gen-bar16', 'gen-bar24'] }),
    row({ key: 'strobe', icon: 'bolt', what: 'Strobes', hint: 'Flash only. For their own button, never in a look', name: 'Strobe', kinds: ['strobe'], count: 0, max: 512, spots: ['back', 'front'], types: ['gen-strobe'] }),
    // (a laser: never in a look, a button of its own on Live that runs its Sound active, only while armed, R35-1)
    row({ key: 'laser', icon: 'laser', what: 'Lasers', hint: 'A button of their own on Live, never in a look. They only shine while you hold Arm', name: 'Laser', kinds: ['laser'], count: 0, max: 16, spots: ['back', 'front', 'floor'], types: ['gen-laser'] }),
    row({ key: 'fog', icon: 'fog', what: 'Fog or haze', hint: 'Makes the beams show', name: 'Fog', kinds: ['fog'], count: 0, max: 16, spots: ['floor', 'floorfront'], types: ['gen-fog', 'gen-hazer', 'gen-haze1'] }),
  ]);
  let sizeId = $state('medium');
  let size = $state({ ...SIZES[1].size });
  function pickSize(id: string) { const s = SIZES.find((x) => x.id === id)!; sizeId = id; size = { ...s.size }; }
  let name = $state('My show');
  // what it's for: looks for a band (or a party), looks for a DJ (by the music's energy, heads moving,
  // the DJ booth on the 3D stage), or a play with numbered cues and GO
  let purpose = $state<Purpose>('band');
  const forPlay = $derived(purpose === 'play');
  // the last answers back (this browser), kept as they're given
  type Kept = { rows: Partial<Row>[]; sizeId: string; size: typeof size; name: string; forPlay?: boolean; purpose?: Purpose };
  const last = MY_LIGHTS.get() as Kept | null;
  if (last && Array.isArray(last.rows)) {
    for (const r of rows) { const l = last.rows.find((x) => x.key === r.key); if (l) Object.assign(r, { count: Math.max(0, Math.min(r.max, Number(l.count) || 0)), typeId: r.types.includes(l.typeId!) ? l.typeId : r.typeId, own: l.own?.modes?.length ? l.own : undefined, mode: l.own ? l.mode ?? '' : '', spot: r.spots.includes(l.spot!) ? l.spot : r.spot, start: l.start ?? null }); }
    size = stageSize(last.size); sizeId = last.sizeId ?? ''; name = last.name || 'My show'; purpose = last.purpose === 'dj' || last.purpose === 'play' ? last.purpose : last.forPlay ? 'play' : 'band';
  }
  $effect(() => {
    const v = { rows: rows.map((r) => ({ key: r.key, count: r.count, typeId: r.typeId, own: r.own, mode: r.mode, spot: r.spot, start: r.start })), sizeId, size, name, purpose };
    const plain = JSON.parse(JSON.stringify(v));
    untrack(() => MY_LIGHTS.set(plain));
  });
  // a size typed: kept to what a stage can be, said in the field; none of the three any more
  function typed(k: 'w' | 'd' | 'trussY', e: Event) {
    const i = e.target as HTMLInputElement, v = i.valueAsNumber;
    if (Number.isFinite(v)) size = stageSize({ ...size, [k]: v });
    i.value = String(size[k]);
    fits();
  }
  const fits = () => { sizeId = SIZES.find((s) => (['w', 'd', 'trussY', 'riser'] as const).every((k) => s.size[k] === size[k]))?.id ?? ''; };
  // how high they hang over who stands on it
  const over = $derived(Math.round((size.trussY - (size.riser ? DECK : 0)) * 10) / 10);

  const typeOf = (r: Row) => r.own ?? gen(r.typeId);
  const chans = (r: Row) => modeOf(typeOf(r), r.mode)?.channels.length ?? 0;
  // (a hazer is named Hazer, not Fog: R61-11; one with a haze channel and no fog channel)
  const hazerIn = (r: Row) => r.key === 'fog' && !!modeOf(typeOf(r), r.mode)?.channels.some((c) => c.attr === 'haze') && !modeOf(typeOf(r), r.mode)?.channels.some((c) => c.attr === 'fog');
  const nameOf = (r: Row) => (hazerIn(r) ? 'Hazer' : r.name);
  const haves = $derived<Have[]>(rows.filter((r) => r.count > 0).map((r) => ({ type: typeOf(r), mode: r.mode, count: r.count, name: nameOf(r), spot: r.spot, ...(r.start ? { start: r.start } : {}) })));
  const rowsIn = $derived(rows.filter((r) => r.count > 0));
  const patch = $derived(patchOf(haves));
  const total = $derived(patch.lights.length);
  const channels = $derived(patch.lights.reduce((n, l) => n + l.channels, 0));
  const lamps = $derived(rows.some((r) => r.count > 0 && r.key !== 'fog' && r.key !== 'strobe'));
  function step(r: Row, d: number) { r.count = Math.max(0, Math.min(r.max, (r.count || 0) + d)); }

  // the exact model, from the fixture libraries (a head's channels are its maker's own)
  let finding = $state<string | null>(null);
  // (only what can be one: a PAR isn't offered for a head. QLC+'s say nothing about their kind)
  const ONLY: Record<string, string[]> = { head: ['Moving Head', 'Scanner'], strobe: ['Strobe'], fog: ['Smoke', 'Hazer'] };
  const could = (key: string, e: Entry) => !e.categories?.length || (ONLY[key] ? e.categories.some((c) => ONLY[key].includes(c)) : !e.categories.some((c) => ['Moving Head', 'Smoke', 'Hazer'].includes(c)));
  function take(r: Row, t: FixtureType): string | void {
    if (!r.kinds.includes(kindOf(modeOf(t, ''))) && !t.modes.some((m) => r.kinds.includes(kindOf(m)))) return `${t.model} isn't one of ${r.what.toLowerCase()}. Add it later with Add in Program.`;
    r.own = t; r.mode = bestMode(t, (m) => r.kinds.includes(kindOf(m))).name;
  }
  // the manual's own channel list (ui/ManualOrder.svelte): a built-in order goes back to the list
  let ordering = $state<string | null>(null);
  function takeOrder(r: Row, t: FixtureType): string | void {
    if (t.source === 'generic' && r.types.includes(t.id)) { r.own = undefined; r.mode = ''; r.typeId = t.id; ui.toast(`That's "${modeOf(t, '')?.channels.length} · ${t.model}" in the list: picked`); return; }
    return take(r, t);
  }

  // the little picture: seen from the audience, the back on top
  // (a big rig: in rows, on a stage that fits them, R39-7; as content/myRig.ts places them)
  const fit = $derived(fitRig(haves, size));
  const dots = $derived.by(() => {
    const at = { back: 0.16, floor: 0.36, floorfront: 0.66, front: 0.86 };
    const line: Record<keyof typeof at, { r: Row; n: number }[]> = { back: [], floor: [], floorfront: [], front: [] };
    for (const r of rowsIn) if (r.spot === 'both') { const n = Math.ceil(r.count / 2); line.front.push({ r, n }); if (r.count > n) line.back.push({ r, n: r.count - n }); } else line[r.spot].push({ r, n: r.count });
    const R = fit.rows.back + fit.rows.front, step = R > 1 ? 0.7 / (R - 1) : 0;
    const yOf = (l: keyof typeof at, k: number) => l === 'back' ? (R > 1 ? 0.16 + k * step : 0.16) : l === 'front' ? (R > 1 ? 0.86 - k * step : 0.86) : l === 'floor' ? 0.36 + k * 0.06 : 0.66 - k * 0.06;
    return (Object.keys(at) as (keyof typeof at)[]).flatMap((l) => {
      const nr = Math.max(1, fit.rows[l]);
      return Array.from({ length: nr }, (_, k) => {
        const sub = line[l].map((x) => ({ r: x.r, idx: Array.from({ length: x.n }, (_, i) => i).filter((i) => Math.floor((i * nr) / x.n) === k) }));
        const xs = across(sub.map((x) => x.idx.length));
        return sub.flatMap((x, j) => x.idx.map((i, m) => ({ id: `${l}${x.r.key}${i}`, x: xs[j][m], y: yOf(l, k), key: x.r.key })));
      }).flat();
    });
  });
  const H = $derived(Math.max(24, Math.min(70, (92 * size.d) / size.w)));
  const COLOR: Record<string, string> = { par: 'var(--orange)', head: 'var(--cyan)', bar: 'var(--violet)', strobe: '#fff', fog: 'var(--muted)', laser: '#3ddc6a' };

  let made = $state<{ play?: boolean; dj?: boolean; looks: number; lights: typeof patch.lights; heads: string[]; lamps: string[]; unsure: { what: string; ids: string[] }[] } | null>(null), working = $state(false), err = $state('');
  async function make() {
    if (working || !total || !await leaveStage()) return;
    working = true; err = '';
    try {
      const unsureRows = rowsIn.filter((r) => r.unsure && !r.own).map((r) => ({ what: r.what, type: typeOf(r).id }));
      const lights = patch.lights, looks = await startMyRig(haves, size, name, purpose);
      const ids = app.show.fixtures.map((f) => f.id);
      const unsure = unsureRows.map((u) => ({ what: u.what, ids: app.show.fixtures.filter((f) => f.typeId === u.type).map((f) => f.id) })).filter((u) => u.ids.length);
      made = { play: forPlay, dj: purpose === 'dj', looks, lights, heads: ids.filter((i) => app.caps(i).position), lamps: ids.filter((i) => app.kinds[i] !== 'fog' && app.kinds[i] !== 'sfx' && app.kinds[i] !== 'laser'), unsure };
      ui.stage3d = draws3dFast();      // (a computer that draws 3D in software starts in 2D)
    } catch (e) { err = (e as Error).message; } finally { working = false; }
  }
  // Opened on a show that has cues: Make my show is a new show, the cues stay in this one (the teacher
  // who found one more PAR thought "add one" and the play's 25 cues looked gone)
  const cuesHere = $derived(app.show.fixtures.length ? app.show.cueLists.reduce((n, l) => n + l.cues.length, 0) : 0);
  const manyUnis = $derived(new Set((made?.lights ?? patch.lights).map((l) => l.universe)).size > 1);
  // (Connect your box goes there too: it used to leave a first-timer in Program, the looks out of reach)
  function tryLooks() { onclose(); app.view = 'live'; }
  function program() { onclose(); app.view = 'program'; }
  async function copy() {
    const text = made!.lights.map((l) => `${l.name}\t${manyUnis ? `universe ${l.universe}\t` : ''}address ${l.address}\t${l.channels} channels`).join('\n');
    try { await navigator.clipboard.writeText(text); ui.toast('The addresses are copied'); } catch { ui.toast('Copying isn\'t allowed here: select the list and copy it'); }
  }
  // "not sure how many channels": the first of them shows its channels one by one (the channel
  // wizard, at its address), and the layout found goes to all of them
  let finder = $state<{ what: string; ids: string[]; type: FixtureType; at: { universe: number; address: number } } | null>(null);
  function findOut(u: { what: string; ids: string[] }) {
    const f = app.show.fixtures.find((x) => x.id === u.ids[0]), t = f && app.types.get(f.typeId);
    if (!f || !t) return;
    finder = { ...u, type: t, at: { universe: f.universe, address: f.address } };
  }
  function foundOut(id: string) {
    const u = finder;
    if (!u || id === u.type.id) return;
    const t = app.types.get(id);
    for (const f of app.show.fixtures) if (u.ids.includes(f.id)) { f.typeId = id; f.mode = t?.modes[0]?.name ?? f.mode; }
    app.settleCells(u.ids);
    app.markDirty(0);
    if (made) made.unsure = made.unsure.filter((x) => x.what !== u.what);
    ui.toast(`All ${u.ids.length} ${u.what.toLowerCase()} use the channels you found now`, 4000);
  }
  let badStart = $state<string | null>(null);   // (the row whose From address was out of range: said, not just cleared)
</script>

<Modal title={made ? 'Your show is ready' : 'These are my lights'} {onclose} wide top>
  {#if made}
    <div class="done">
      <p class="big">{made.lights.length} light{made.lights.length === 1 ? '' : 's'} in their places{made.play ? `, ${made.looks} looks to start the cues from, and an empty list "The play": set the lights, Record, and each cue gets the next number. On Live, GO and Space play it` : made.looks ? `, ${made.looks} looks to play${made.dj ? ' (calm, medium and big ones: on Live, ♪ and Auto GO with energy go through them by the music, strobes kept to 3 flashes a second: Ctrl+K "strobe" to change it)' : ''}` : ''}. Change anything you like, nothing here is fixed. More of them, or fewer? These are my lights remembers what you said.</p>
      <div class="row go">
        {#if made.play}<button class="primary" onclick={program} data-autofocus><Icon name="plus" />Record the first cue</button>
        {:else}<button class="primary" onclick={tryLooks} data-autofocus><Icon name="play" />{made.looks ? 'Try the looks' : 'To the Live page'}</button>{/if}
        {#if made.heads.length}<button onclick={() => { const h = made!.heads; program(); setThemUp(h); }}><Icon name="mover" />Set up the heads</button>{/if}
        <button onclick={program}>Go on in Program</button>
      </div>
      <KeepNote />
      {#if !app.bridges.length}<p class="box"><Icon name="warn" /><span>The lights get nothing yet: no LuxDMX box is connected.</span> <button onclick={() => { tryLooks(); ui.askBox++; }}><Icon name="link" />Connect your box</button></p>{/if}
      {#each made.unsure as u (u.what)}<p class="box"><Icon name="wizard" /><span>Not sure about the channels of the {u.what.toLowerCase()}? Set the first one to address {app.show.fixtures.find((f) => f.id === u.ids[0])?.address ?? 1}, then it shows you its channels one by one.</span> <button onclick={() => findOut(u)}><Icon name="wizard" />Find out the channels</button></p>{/each}
      <h3>Set these addresses on your lights</h3>
      <p class="faint">On the light's own display, or its little switches. It also has to be in the mode named here, or the one with that many channels.</p>
      <div class="scroll"><table>
        <thead><tr><th>Light</th>{#if manyUnis}<th><Term t="Universe" /></th>{/if}<th><Term t="Address" /></th><th><Term t="Channels" /></th></tr></thead>
        <tbody>{#each made.lights as l (l.name + l.address + l.universe)}<tr><td>{l.name}</td>{#if manyUnis}<td>{l.universe}</td>{/if}<td><b>{l.address}</b></td><td>{l.channels}{#if l.mode} <span class="faint">{l.mode}</span>{/if}</td></tr>{/each}</tbody>
      </table></div>
      <div class="row"><button onclick={() => { program(); ui.modal = 'patchCheck'; }} title="One light at a time at full, with its address and switches: did the right one come on?"><Icon name="sun" />Check them one by one</button>
        <button class="ghost" onclick={() => { if (!app.printPatch()) ui.toast('The browser blocked the new tab: allow popups for this page'); }} title="Addresses and little switches on paper, to take along"><Icon name="printer" />Print</button>
        <button class="ghost" onclick={copy}>Copy the list</button></div>
    </div>
  {:else}
    <div class="two">
      <section class="kinds" aria-label="What you have">
        {#each rows as r (r.key)}
          <div class="kind" class:off={!r.count} role="group" aria-label={r.what}>
            <span class="ic" style:color={COLOR[r.key]}><Icon name={r.icon} size={20} /></span>
            <div class="wh"><b>{r.what}</b><span class="faint">{r.hint}</span></div>
            <div class="step">
              <button onclick={() => step(r, -1)} disabled={!r.count} aria-label="One less: {r.what}">−</button>
              <!-- (counted while typing: on leaving it, the row grew and the next row's + moved from under the click) -->
              <input type="number" min="0" max={r.max} value={r.count} aria-label="How many {r.what}" data-autofocus={r.key === 'par' ? '' : undefined}
                oninput={(e) => { const i = e.target as HTMLInputElement; if (i.value !== '') r.count = Math.max(0, Math.min(r.max, Math.round(i.valueAsNumber) || 0)); }}
                onchange={(e) => { const i = e.target as HTMLInputElement; r.count = Math.max(0, Math.min(r.max, Math.round(i.valueAsNumber) || 0)); i.value = String(r.count); }} />
              <button onclick={() => step(r, 1)} disabled={r.count >= r.max} aria-label="One more: {r.what}">+</button>
            </div>
            {#if r.count}
              <div class="det">
                {#if r.own}
                  <span class="own"><b>{typeLabel(r.own)}</b>
                    {#if r.own.modes.length > 1}<select bind:value={r.mode} aria-label="Mode of the {r.what}">{#each r.own.modes as m (m.name)}<option value={m.name}>{m.name} ({m.channels.length} ch)</option>{/each}</select>{:else}<span class="faint">{chans(r)} channels</span>{/if}
                    {#if r.own.source === 'user' && r.key === 'par'}<button class="ghost link" onclick={() => { finding = null; ordering = ordering === r.key ? null : r.key; }} aria-expanded={ordering === r.key}>change the list</button>{/if}
                    <button class="ghost link" onclick={() => { r.own = undefined; r.mode = ''; ordering = null; }}>another</button></span>
                {:else}
                  <!-- (which kind first, in two words: a hazer left on the list's first entry was a fog machine, R61-11) -->
                  {#if r.key === 'fog'}<span class="kindpick" role="radiogroup" aria-label="Fog machine or hazer">
                    <button role="radio" aria-checked={r.typeId === 'gen-fog'} class:on={r.typeId === 'gen-fog'} onclick={() => (r.typeId = 'gen-fog')}>Fog machine</button>
                    <button role="radio" aria-checked={r.typeId !== 'gen-fog'} class:on={r.typeId !== 'gen-fog'} onclick={() => { if (r.typeId === 'gen-fog') r.typeId = 'gen-hazer'; }}>Hazer</button></span>{/if}
                  <label><Term t="Channels" /> <select bind:value={r.typeId} aria-label="Channels of the {r.what}">{#each r.types as id (id)}<option value={id}>{modeOf(gen(id), '')?.channels.length} · {gen(id).model.replace(/ ?\(\d+ ch[^)]*\)/, '')}</option>{/each}</select></label>
                  <button class="ghost link" onclick={() => { ordering = null; finding = finding === r.key ? null : r.key; }} aria-expanded={finding === r.key}>Find my model</button>
                  {#if r.key === 'par'}<button class="ghost link" onclick={() => { finding = null; ordering = ordering === r.key ? null : r.key; }} aria-expanded={ordering === r.key}>My manual's list is different</button>{/if}
                  <label class="unsure"><input type="checkbox" bind:checked={r.unsure} aria-label="Not sure how many channels the {r.what} have" /> Not sure</label>
                {/if}
                {#if r.spots.length > 1}<label>Where <select bind:value={r.spot} aria-label="Where the {r.what} are">{#each r.spots as s (s)}<option value={s}>{SPOT_LABEL[s]}</option>{/each}</select></label>{/if}
                <label><Term t="From address" /> <input type="number" min="1" max="512" placeholder={String(patch.lights.find((l) => haves[l.have]?.name === nameOf(r))?.address ?? 1)} value={r.start ?? ''} aria-label="First address of the {r.what}"
                  onchange={(e) => { const el = e.target as HTMLInputElement, v = el.valueAsNumber, typed = el.value !== ''; r.start = v >= 1 && v <= 512 ? Math.round(v) : null; el.value = r.start ? String(r.start) : ''; badStart = typed && !r.start ? r.key : badStart === r.key ? null : badStart; }} /></label>
                {#if badStart === r.key}<span class="badaddr">Addresses go from 1 to 512.</span>{/if}
              </div>
              {#if finding === r.key}
                <ModelFinder label="Find the model of the {r.what}" could={(e) => could(r.key, e)} take={(t) => take(r, t)} onclose={() => (finding = null)} instead="Take the one with the same number of channels." />
              {/if}
              {#if ordering === r.key}
                <ManualOrder what={r.what} name={r.name} start={modeOf(typeOf(r), r.mode)?.channels ?? []} onuse={(t) => takeOrder(r, t)} onclose={() => (ordering = null)} />
              {/if}
            {/if}
          </div>
        {/each}
        <p class="faint">The number of channels is on the light's display or in its manual. The manual's list starts differently (CH1 Red, not Dimmer)? <b>My manual's list is different</b> takes it as it is. Can't find out? Tick <b>Not sure</b>: once the show is made, the first one shows you its channels one by one and the rest follow.</p>
      </section>

      <section class="stage" aria-label="The stage">
        <div class="seg" role="radiogroup" use:radios aria-label="How big is the stage">
          {#each SIZES as s (s.id)}<button role="radio" aria-checked={sizeId === s.id} class:on={sizeId === s.id} onclick={() => pickSize(s.id)}><b>{s.name}</b><span>{s.said}</span></button>{/each}
        </div>
        <div class="m">
          <label>Wide <input type="number" min="2" max="40" step="0.5" value={size.w} onchange={(e) => typed('w', e)} aria-label="Stage width in metres" /> m</label>
          <label>deep <input type="number" min="1.5" max="25" step="0.5" value={size.d} onchange={(e) => typed('d', e)} aria-label="Stage depth in metres" /> m</label>
          <label>lights hang at <input type="number" min="2.5" max="15" step="0.1" value={size.trussY} onchange={(e) => typed('trussY', e)} aria-label="Height of the lights in metres" /> m over the floor</label>
          <label><input type="checkbox" checked={size.riser} onchange={(e) => { size.riser = (e.target as HTMLInputElement).checked; fits(); }} /> The stage is raised ({DECK} m)</label>
        </div>
 {#if fit.grew}<p class="warn" data-testid="rig-grew">{total} lights don't fit on {size.w} × {size.d} m{size.trusses ? ` with ${size.trusses} truss${size.trusses === 1 ? '' : 'es'}` : ''}: Make my show puts them in rows on {fit.size.w} × {fit.size.d} m{fit.size.trusses ? `, ${fit.size.trusses} trusses` : ''}. Change the size here if your stage is different.</p>
 {:else if fit.per > 1 && fit.gap < 0.25}<p class="faint" data-testid="rig-tight">The rows are tight: {Math.round(fit.gap * 100)} cm from light to light.</p>{/if}
 {#if over < 2}<p class="warn">That's only {over} m over the stage: people would bump into them.</p>{/if}
        <svg viewBox="0 0 100 {H + 16}" role="img" aria-label="{total} lights on the stage, seen from above">
          <rect x="4" y="5" width="92" height={H} rx="2" fill="var(--panel2)" stroke="var(--line2)" stroke-width=".5" />
          <line x1="4" x2="96" y1={5 + H * 0.16} y2={5 + H * 0.16} stroke="var(--line2)" stroke-width="1.2" /><line x1="4" x2="96" y1={5 + H * 0.86} y2={5 + H * 0.86} stroke="var(--line2)" stroke-width="1.2" />
          {#each dots as d (d.id)}<circle cx={4 + d.x * 92} cy={5 + d.y * H} r={d.key === 'bar' ? 1.5 : 2} fill={COLOR[d.key]} />{/each}
          <text x="50" y={H + 13} text-anchor="middle" font-size="4" fill="var(--muted)">the audience</text>
        </svg>
        <div class="seg" role="radiogroup" use:radios aria-label="What is it for">
          <button role="radio" aria-checked={purpose === 'band'} class:on={purpose === 'band'} onclick={() => (purpose = 'band')}><b>Looks for a band</b><span>or a party: washes, splits, a party look</span></button>
          <button role="radio" aria-checked={purpose === 'dj'} class:on={purpose === 'dj'} onclick={() => (purpose = 'dj')}><b>Looks for a DJ</b><span>heads moving, chases, Auto GO by the music's energy</span></button>
          <button role="radio" aria-checked={forPlay} class:on={forPlay} onclick={() => (purpose = 'play')}><b>A play</b><span>numbered cues, one GO after the other</span></button>
        </div>
        <label class="nm">Name <input type="text" maxlength="60" bind:value={name} aria-label="Name of the show" /></label>
      </section>
    </div>
    {#if patch.clash}<p class="warn" role="alert">{patch.clash}{patch.clash.includes('share') ? '. Give one of the two another address.' : '.'}</p>{/if}
    {#if err}<p class="warn" role="alert">{err}</p>{/if}
    {#if cuesHere && !made}<p class="newshow" role="note">Make my show starts a <b>new show</b>: the {cuesHere} cue{cuesHere === 1 ? '' : 's'} of "{app.show.meta.name}" stay there (under Shows). Just one light more? <button class="ghost sm" onclick={() => (ui.modal = 'addFixtures')}>Add it to this show</button></p>{/if}
    <div class="row foot">
      <span class="faint">{total && !lamps ? 'One PAR, head or bar at least: the looks are made of them' : total ? `${total} light${total === 1 ? '' : 's'}, ${channels} channel${channels === 1 ? '' : 's'}${manyUnis ? ' on two universes or more' : ''}` : 'Say how many you have'}</span>
      <button class="ghost" onclick={() => (ui.modal = 'addFixtures')}>One by one from the library instead</button>
      <button class="primary" disabled={!total || !lamps || working || !!patch.clash} onclick={make}>{working ? 'Making it…' : 'Make my show'}</button>
    </div>
  {/if}
</Modal>
{#if finder}<FixtureEditor type={finder.type} at={finder.at} startWizard notSure onclose={() => (finder = null)} onsaved={foundOut} />{/if}

<style>
  p { margin: 0; } h3 { margin: .6rem 0 0; font-size: 1rem; } .faint { font-size: .84rem; }
  .two { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 1rem 1.2rem; align-items: start; }
  .kinds { display: flex; flex-direction: column; gap: .5rem; }
  .kind { display: grid; grid-template-columns: auto 1fr auto; gap: .4rem .7rem; align-items: center; border: 1px solid var(--line2); border-radius: var(--radius); padding: .5rem .7rem; background: var(--panel2); }
  .kind.off { background: none; border-style: dashed; }
  .ic { display: grid; place-items: center; width: 2rem; height: 2rem; }
  .wh { display: flex; flex-direction: column; min-width: 0; }
  .step { display: flex; align-items: center; gap: .25rem; }
  .step button { width: 2.5rem; height: 2.5rem; font-size: 1.2rem; padding: 0; } .step input { width: 3.2rem; height: 2.5rem; text-align: center; font-size: 1.05rem; }
  .kindpick { display: inline-flex; gap: 0; } .kindpick button { border-radius: 0; } .kindpick button:first-child { border-radius: 6px 0 0 6px; } .kindpick button:last-child { border-radius: 0 6px 6px 0; }
  .kindpick button.on { background: var(--orange); color: var(--on-orange-soft, #2a1a00); }
  .det { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: .4rem .9rem; align-items: center; font-size: .86rem; }
  .det label { display: flex; gap: .35rem; align-items: center; min-width: 0; } .det select { max-width: 15rem; min-width: 0; } .det input { width: 5rem; }
  .own { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; }
  .stage { display: flex; flex-direction: column; gap: .6rem; }
  .seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: .3rem; } .seg button { white-space: normal; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; gap: .1rem; padding: .45rem .55rem; text-align: left; }
  .seg span { font-size: .74rem; color: var(--muted); line-height: 1.25; } .seg .on { border-color: var(--orange); box-shadow: inset 0 0 0 1px var(--orange); }
  .m { display: flex; flex-wrap: wrap; gap: .35rem .8rem; font-size: .86rem; } .m input { width: 4.3rem; }
  svg { width: 100%; display: block; } .nm { display: flex; gap: .5rem; align-items: center; font-size: .9rem; } .nm input { flex: 1; min-width: 0; }
  .foot { justify-content: flex-end; align-items: center; gap: .6rem; margin-top: .9rem; flex-wrap: wrap; } .foot .faint { margin-right: auto; }
  /* Make my show always in sight: the dialog's body scrolls under its foot (1366x768, 1920x1080 at
     150 %: it was under the fold with nothing pointing at it, R42-6) */
  .foot { position: sticky; bottom: -.9rem; z-index: 2; background: var(--panel); padding: .55rem 0 .9rem; margin-bottom: -.9rem; border-top: 1px solid var(--line); box-shadow: 0 -8px 12px -10px #0008; }
  .warn { color: var(--orange); margin-top: .6rem; font-size: .9rem; }
  .link { padding: 0 .2rem; text-decoration: underline; border: 0; background: none; min-height: 0; }
  .done { display: flex; flex-direction: column; gap: .6rem; align-items: flex-start; } .big { font-size: 1.05rem; } .go { gap: .5rem; flex-wrap: wrap; }
  .scroll { max-height: 40vh; overflow: auto; width: 100%; } table { border-collapse: collapse; font-variant-numeric: tabular-nums; } th, td { text-align: left; padding: .25rem 1.4rem .25rem 0; border-bottom: 1px solid var(--line); } th { font-weight: 500; color: var(--muted); font-size: .82rem; }
  .seg .on span { color: var(--on-orange-soft, #2a1a00); }   /* (dark on the orange: the light grey was 1.39:1) */ .det button, .go button { white-space: normal; }
  @media (max-width: 760px) { .two { grid-template-columns: minmax(0, 1fr); } .det select { max-width: 60vw; } }
  .badaddr { color: var(--pink); font-size: .82rem; }
  .unsure { font-size: .82rem; display: inline-flex; gap: .25rem; align-items: center; }
  /* (a finger: the links, the Not sure box and the steppers 44 px, as Apple asks; they were 17 to 38) */
  @media (pointer: coarse) {
    .link { min-height: 44px !important; padding: 0 .4rem; }
    .unsure, .m label:has(input[type=checkbox]) { min-height: 44px !important; padding-right: .3rem; }
    .step button { width: 44px; height: 44px; } .step input { height: 44px; }
    /* (!important: style.css's 38 px rule for fields outweighs a scoped selector) */
    .det select, .det input:not([type=checkbox]), .m input:not([type=checkbox]), .nm input:not([type=checkbox]), .foot button, .go button, .done .row button { min-height: 44px !important; }
    .seg button, .box button, .newshow button { min-height: 44px !important; }
  }
  .newshow { color: var(--orange); margin: .3rem 0; }
</style>
