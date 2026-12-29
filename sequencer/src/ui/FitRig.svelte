<script lang="ts">
  // Play this show on the rig here (R32-5): a guest's show fitted onto the house show's lights. The
  // table proposes which house light each of the guest's plays (model/fitRig.ts: by name, kind and
  // place) and can be changed; beside each, what that house light can't do of the guest's looks.
  // Fit it: app.fitToRig, one Undo. Offered when a show file opens over a show with lights, and from
  // Shows and Ctrl+K.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { readShow } from '../store/shows';
  import { parseShow } from '../model/format';
  import { KIND_LABEL, kindOf, modeOf } from '../model/library';
  import { fitLights, fitLosses, proposeFit } from '../model/fitRig';
  import type { Show } from '../model/types';

  let { onclose }: { onclose: () => void } = $props();
  const others = $derived(app.shows.filter((s) => s.id !== app.showId && s.fixtures > 0));
  let from = $state(ui.fitFrom && app.shows.some((s) => s.id === ui.fitFrom) ? ui.fitFrom : (app.guest.state?.house !== app.showId && app.guest.state?.house) || '');
  $effect(() => { if (!from && others.length) from = [...others].sort((a, b) => b.modified.localeCompare(a.modified))[0].id; });
  let house = $state.raw<Show | null>(null);
  let err = $state('');
  let map = $state<Record<string, string>>({});
  let addRest = $state(true);
  // the lights left out: not here tonight (kept, with their looks) or taken out of the show (asked)
  let takeOut = $state(false);
  const typeOf = (s: Show | null, id: string) => s?.fixtureTypes.find((t) => t.id === id) ?? app.types.get(id);
  $effect(() => {
    const id = from;
    house = null; err = '';
    if (!id) return;
    void readShow(id).then((t) => {
      if (id !== from) return;
      if (!t) { err = 'That show is gone from this browser.'; return; }
      try { house = parseShow(t); } catch (e) { err = `That show can't be read: ${(e as Error).message}`; return; }
      map = proposeFit(fitLights(app.show, (x) => app.types.get(x)), fitLights(house, (x) => typeOf(house, x)));
    }, () => { err = "This browser's store can't be read."; });
  });
  const kindSaid = (s: Show | null, f: { typeId: string; mode: string }) => KIND_LABEL[kindOf(modeOf(typeOf(s, f.typeId), f.mode))];
  const hf = (id: string) => house?.fixtures.find((f) => f.id === id);
  function pick(gid: string, hid: string) {
    const m = { ...map };
    // (one house light plays one of the guest's: picked here, it leaves the row that had it)
    if (hid) for (const k of Object.keys(m)) if (m[k] === hid) m[k] = '';
    m[gid] = hid;
    map = m;
  }
  const carried = $derived(app.show.fixtures.filter((f) => map[f.id] && hf(map[f.id])).length);
  const rest = $derived(house ? house.fixtures.filter((h) => !Object.values(map).includes(h.id)).length : 0);
  const leftOut = $derived(app.show.fixtures.filter((f) => !(map[f.id] && hf(map[f.id]))));
  async function fit() {
    if (!house) return;
    const name = app.shows.find((s) => s.id === from)?.name ?? 'the house show';
    if (takeOut && leftOut.length && !(await ui.confirm(`Take ${leftOut.length === 1 ? leftOut[0].name : `${leftOut.length} lights`} out of the show?`, `${leftOut.map((f) => f.name).slice(0, 6).join(', ')}${leftOut.length > 6 ? ', …' : ''} go${leftOut.length === 1 ? 'es' : ''} from "${app.show.meta.name}" with ${leftOut.length === 1 ? 'its' : 'their'} part of every look. Your patch is kept as a venue all the same, but these lights aren't in it any more. Not here tonight keeps them.`, 'Take them out'))) return;
    const r = app.fitToRig(house, map, addRest, takeOut ? 'remove' : 'absent');
    ui.toast(`On the rig of "${name}": ${r.carried} light${r.carried === 1 ? '' : 's'} carried over${r.added ? `, ${r.added} of the house's added (dark in these looks)` : ''}${r.left.length ? `. ${takeOut ? 'Taken out' : 'Not here tonight'}: ${r.left.join(', ')}` : ''}${r.lost.length ? `. Can't be carried over: ${r.lost.join('; ')}` : ''}${r.made ? `. ${r.made[0].toUpperCase()}${r.made.slice(1)}` : ''}. Your own patch is the venue ${r.home.name}, this one ${r.there.name}: Fixtures, Venue switches.`, 15000, { label: `Back to ${r.home.name}`, run: () => backHome(r.home) });
    onclose();
  }
  function backHome(h: { id: string; name: string }) {
    if (!app.show.venues?.some((v) => v.id === h.id)) return;
    app.useVenue(h.id);
    ui.toast(`${h.name}: your own patch again, every light as it was${app.output === 'blind' ? '. Blind: the stage has the look it had' : ''}`, 6000);
  }
</script>

<Modal title="Play this show on the rig here" {onclose} wide>
  <p class="muted">The lights of “{app.show.meta.name}” onto the lights of another show here (the house's): each takes that light's type, mode, address and place, and its looks go with it as far as the light can do them.</p>
  {#if !others.length}
    <p>No other show here has lights. Open the house show once (Shows), then this one again.</p>
  {:else}
    <label class="from">The rig of <select bind:value={from} aria-label="The show whose rig this one goes onto">{#each others as s (s.id)}<option value={s.id}>{s.name} ({s.fixtures} lights)</option>{/each}</select></label>
    {#if err}<p class="err" role="alert">{err}</p>{/if}
    {#if house}
      <table class="map" aria-label="Which light plays which">
        <thead><tr><th>This show's light</th><th>plays on the house's</th><th>Can't be carried over</th></tr></thead>
        <tbody>
          {#each app.show.fixtures as f (f.id)}
            {@const h = map[f.id] ? hf(map[f.id]) : undefined}
            {@const miss = fitLosses(app.show, f, h, h ? typeOf(house, h.typeId) : undefined)}
            <tr class:out={!h}>
              <td><b>{f.name}</b> <span class="faint">{kindSaid(null, f)}</span></td>
              <td><select value={map[f.id] ?? ''} onchange={(e) => pick(f.id, (e.target as HTMLSelectElement).value)} aria-label="House light for {f.name}">
                <option value="">(left out)</option>
                {#each house.fixtures as x (x.id)}<option value={x.id}>{x.name} · {kindSaid(house, x)} · {x.universe}.{x.address}</option>{/each}
              </select></td>
              <td class="miss">{#if !h}{takeOut ? 'taken out, its looks go with it' : 'not here tonight, kept'}{:else if miss.length}{miss.join(', ')}{:else}<span class="ok"><Icon name="check" size={13} />all of it</span>{/if}</td>
            </tr>
          {/each}
        </tbody>
      </table>
      <label class="ck"><input type="checkbox" bind:checked={addRest} /> The house's other {rest} light{rest === 1 ? '' : 's'} come in too (dark in these looks), so the patch is the house's</label>
      {#if leftOut.length}<label class="ck"><input type="checkbox" bind:checked={takeOut} /> Take the {leftOut.length} light{leftOut.length === 1 ? '' : 's'} left out out of the show (else they're not here tonight, kept with their looks)</label>{/if}
      <p class="faint">{carried} of {app.show.fixtures.length} carried over. Positions go over by their angle for a head with another range; a colour on a light without one is lost. Your own patch is kept as a venue first, so going back is one pick. One Undo takes it all back.</p>
      <div class="row"><button class="primary" onclick={fit} disabled={!carried}><Icon name="check" />Fit it</button><button class="ghost" onclick={onclose}>Cancel</button></div>
    {:else if !err}<p class="faint">Reading the house show…</p>{/if}
  {/if}
</Modal>

<style>
  .from { display: flex; gap: .5rem; align-items: center; margin: .4rem 0; }
  .map { width: 100%; border-collapse: collapse; margin: .4rem 0; font-size: .9rem; }
  .map th { text-align: left; font-weight: 650; color: var(--muted); padding: .2rem .4rem; border-bottom: 1px solid var(--line); }
  .map td { padding: .2rem .4rem; border-bottom: 1px solid var(--line); vertical-align: middle; }
  .map select { max-width: 22rem; }
  .map tr.out td:first-child b { color: var(--muted); }
  .miss { color: var(--warm-ink, #ffd27a); font-size: .84rem; }
  .ok { color: var(--green); display: inline-flex; gap: .2rem; align-items: center; }
  .ck { display: flex; gap: .45rem; align-items: center; margin: .3rem 0; }
  .err { color: var(--pink); }
  .row { display: flex; gap: .4rem; }
</style>
