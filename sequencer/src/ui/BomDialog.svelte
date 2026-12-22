<script lang="ts">
  import { radios } from './radios';
  // Rig costs and parts list: what the show's rig takes (lights, truss and rigging, cables, crew),
  // with rough pro prices to rent or to buy (model/bom.ts). Prices and quantities can be typed over
  // (each row on its own: a light type's price is that type's), a row ticked as your own (listed,
  // costs nothing); all kept with the show. Out as CSV, copied for a spreadsheet, or printed.
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { BOM_GROUPS, DEFAULT_DAYS, DEFAULT_RATE, basePrice, bomOf, bomTable, bomTotals, priceOf, rowQty, rowTotal, type BomOwn, type BomRow } from '../model/bom';
  import { bomSheetHtml, eur } from '../export/bomsheet';

  let { onclose }: { onclose: () => void } = $props();
  const kept = app.show.settings.bom;
  let mode = $state<'rent' | 'buy'>(kept?.buy ? 'buy' : 'rent');
  let days = $state(kept?.days ?? DEFAULT_DAYS);
  let rate = $state(kept?.rate ?? DEFAULT_RATE);
  const okDays = $derived(Number.isFinite(days) && days >= 1 ? Math.min(365, Math.round(days)) : DEFAULT_DAYS);
  const okRate = $derived(Number.isFinite(rate) && rate >= 0 ? Math.min(1000, rate) : DEFAULT_RATE);
  const bom = $derived(bomOf(app.show, { rate: okRate }));
  const totals = $derived(bomTotals(bom.rows, mode, okDays));
  const own = $derived(app.show.settings.bomPrices ?? {});

  // (kept with the show, so it opens the same next time; no undo step for a view of the list)
  function keep() {
    const b = { ...(okDays !== DEFAULT_DAYS ? { days: okDays } : {}), ...(okRate !== DEFAULT_RATE ? { rate: okRate } : {}), ...(mode === 'buy' ? { buy: true as const } : {}) };
    const was = JSON.stringify(app.show.settings.bom ?? {});
    if (JSON.stringify(b) === was) return;
    if (Object.keys(b).length) app.show.settings.bom = b; else delete app.show.settings.bom;
    app.markDirty(0);
  }
  function setMode(m: 'rent' | 'buy') { mode = m; keep(); }

  // the show's own entry for a row (by its id), changed by `fn`: an empty one goes
  function edit(r: BomRow, fn: (p: BomOwn) => void) {
    app.checkpoint();
    const all = { ...(app.show.settings.bomPrices ?? {}) }, p = { ...all[r.id] };
    fn(p);
    if (Object.keys(p).length) all[r.id] = p; else delete all[r.id];
    if (Object.keys(all).length) app.show.settings.bomPrices = all; else delete app.show.settings.bomPrices;
    app.markDirty(0);
  }
  // a price typed over: the show's own from now on, for this row only (the crew's: the hourly rate).
  // The estimate again (or the class's price an older show gave it): the row's own goes.
  function setPrice(r: BomRow, v: number) {
    if (!Number.isFinite(v) || v < 0) return;
    if (r.group === 'crew') { rate = v; keep(); return; }
    const k = mode, base = r.id !== r.key ? priceOf(r.key, own)[k] : basePrice(r.key)?.[k];
    edit(r, (p) => { if (base !== undefined && Math.abs(v - base) < 1e-9) delete p[k]; else p[k] = Math.min(1e6, v); });
  }
  // a quantity of its own (two spare cables); the worked-out one again: that goes
  function setQty(r: BomRow, v: number) {
    if (!Number.isFinite(v) || v < 0) return;
    const q = Math.min(1e5, Math.round(v * 10) / 10), auto = r.auto ?? r.qty;
    edit(r, (p) => { if (Math.abs(q - auto) < 1e-9) delete p.qty; else p.qty = q; });
  }
  // yours: listed, nothing to pay for it
  function setOwn(r: BomRow, on: boolean) { edit(r, (p) => { if (on) p.own = true; else delete p.own; }); }
  function defaults() {
    app.checkpoint();
    delete app.show.settings.bomPrices;
    app.markDirty(0);
    ui.toast('The parts list is the estimate again');
  }
  const ownPrice = (r: BomRow) => r.group !== 'crew' && (own[r.id]?.[mode] !== undefined || own[r.key]?.[mode] !== undefined);
  const unitOf = (r: BomRow) => (r.group === 'crew' ? r.rent : mode === 'rent' ? r.rent : r.buy);
  const qty = (v: number) => v.toLocaleString(undefined, { maximumFractionDigits: 1 });

  // ---- out: CSV (as this browser writes numbers: a German one gets ; and 2,50), copied, printed
  const decimal = (1.5).toLocaleString().includes(',') ? ',' as const : '.' as const;
  const fileName = () => (app.show.meta.name || 'show').replace(/[^\p{L}\p{N}_-]+/gu, '_');
  function csv() {
    const text = bomTable(bom, mode, okDays, decimal === ',' ? ';' : ',', decimal);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' }));
    a.download = `${fileName()}-rig-costs.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(bomTable(bom, mode, okDays, '\t', decimal)); ui.toast('Copied: paste it into a spreadsheet'); }
    catch { ui.toast('Copying isn\'t allowed here: use CSV instead'); }
  }
  function print() {
    const w = window.open('', '_blank');
    if (!w) { ui.toast('The browser blocked the new tab: allow popups for this page'); return; }
    w.document.write(bomSheetHtml(app.show, bom, mode, okDays, okRate));
    w.document.close();
  }
</script>

<Modal title="Rig costs and parts list" {onclose} wide>
  <div class="bom">
    <p class="est" role="note"><Icon name="note" /><span><b>An estimate</b>, not a quote: rough net prices of professional gear (touring grade heads, F34 truss, pro cables) in EUR, and the crew's hours worked out from the rig. Click a price or a quantity to put in your own; tick <b>Own</b> for what you have already.</span></p>
    {#if !bom.rows.length}
      <p class="empty">No lights in this show yet: add some, and their parts list shows up here.</p>
    {:else}
      <div class="ctl">
        <div class="seg" role="radiogroup" use:radios aria-label="Rent or buy">
          <button role="radio" aria-checked={mode === 'rent'} class:on={mode === 'rent'} onclick={() => setMode('rent')}>Rent</button>
          <button role="radio" aria-checked={mode === 'buy'} class:on={mode === 'buy'} onclick={() => setMode('buy')}>Buy</button>
        </div>
        <label>{mode === 'rent' ? 'Days' : 'Show days'} <input type="number" min="1" max="365" step="1" bind:value={days} onchange={keep} aria-label="Days" /></label>
        <label>Crew € / hour <input type="number" min="0" max="1000" step="1" bind:value={rate} onchange={keep} aria-label="Crew rate an hour" /></label>
        <span class="sum" aria-live="polite">
          <span>Equipment <b data-total="equipment">{eur(totals.equipment)}</b></span>
          <span>Crew <b data-total="crew">{eur(totals.crew)}</b></span>
          <span class="all">Total <b data-total="total">{eur(totals.total)}</b></span>
        </span>
      </div>
      <p class="faint facts">{bom.metres.truss ? `${bom.metres.truss} m of truss, ` : ''}{bom.metres.dmx} m of DMX and {bom.metres.power} m of power cable, {bom.universes} universe{bom.universes === 1 ? '' : 's'}, {bom.feeds} power feed{bom.feeds === 1 ? '' : 's'}, {bom.hung} light{bom.hung === 1 ? '' : 's'} hung.
        {mode === 'rent' ? `Rent: the day rate times ${okDays} day${okDays === 1 ? '' : 's'} (rental houses often do a week for 3 or 4 days' price).` : 'Buy: what it costs once; the operator still for every show day.'}</p>
      {#each bom.notes as n (n)}<p class="faint facts">{n}</p>{/each}
      <div class="scroll">
        <table aria-label="Parts list">
          <thead><tr><th>Item</th><th class="c">Own</th><th class="n">Quantity</th><th class="n">{mode === 'rent' ? 'Rent a day' : 'Buy each'}</th><th class="n">Total</th></tr></thead>
          {#each BOM_GROUPS as g (g.id)}
            {@const rows = bom.rows.filter((r) => r.group === g.id)}
            {#if rows.length}
              <tbody data-group={g.id}>
                <tr class="g"><th scope="rowgroup" colspan="4">{g.label}</th><td class="n"><b>{eur(totals[g.id])}</b></td></tr>
                {#each rows as r (r.group + r.id + r.item)}
                  <tr data-key={r.key} data-id={r.id} class:mine={r.own}>
                    <td>{r.item}{#if r.own}<span class="tag">own</span>{/if}{#if r.note}<small>{r.note}</small>{/if}</td>
                    <td class="c">{#if r.group !== 'crew'}<input type="checkbox" checked={!!r.own} aria-label="Own {r.item}" title="You have it: listed, costs nothing" onchange={(e) => setOwn(r, (e.currentTarget as HTMLInputElement).checked)} />{/if}</td>
                    <td class="n">{#if r.key === 'crew.op'}{qty(rowQty(r, okDays))} h{:else}<span class="pr" class:own={r.auto !== undefined} title={r.auto !== undefined ? `Your own quantity (worked out: ${qty(r.auto)})` : 'Worked out from the rig: type your own'}><input type="number" min="0" step={r.unit === 'h' ? 0.5 : 1} value={r.qty} aria-label="Quantity of {r.item}" onchange={(e) => setQty(r, Number((e.currentTarget as HTMLInputElement).value))} /></span>{r.unit === 'h' ? ' h' : ''}{/if}</td>
                    <td class="n"><span class="pr" class:own={ownPrice(r)} title={ownPrice(r) ? 'Your own price' : r.group === 'crew' ? 'The crew rate an hour' : 'The estimate: type your own'}>
                      <input type="number" min="0" step="any" value={unitOf(r)} aria-label="Price of {r.item}" onchange={(e) => setPrice(r, Number((e.currentTarget as HTMLInputElement).value))} /> €</span>{#if r.group === 'crew'}<span class="faint"> /h</span>{/if}</td>
                    <td class="n">{eur(rowTotal(r, mode, okDays))}</td>
                  </tr>
                {/each}
              </tbody>
            {/if}
          {/each}
        </table>
      </div>
      <div class="row out">
        <button onclick={csv}><Icon name="download" />CSV</button>
        <button onclick={() => void copy()}><Icon name="copy" />Copy</button>
        <button onclick={print}><Icon name="printer" />Print</button>
        <span style="flex:1"></span>
        {#if Object.keys(own).length}<button class="ghost" onclick={defaults}>Back to the estimate</button>{/if}
      </div>
    {/if}
  </div>
</Modal>

<style>
  .bom { display: flex; flex-direction: column; gap: .5rem; }
  .est { display: flex; gap: .5rem; align-items: flex-start; margin: 0; padding: .5rem .6rem; border: 1px solid var(--line2); border-radius: var(--radius-s); background: var(--panel2); color: var(--muted); font-size: .86rem; }
  .est b { color: var(--text); }
  .empty { color: var(--muted); }
  .ctl { display: flex; flex-wrap: wrap; gap: .6rem 1rem; align-items: center; }
  .ctl label { display: flex; align-items: center; gap: .4rem; color: var(--muted); font-size: .88rem; }
  .ctl input { width: 5rem; }
  .seg { display: flex; gap: .25rem; } .seg .on { border-color: var(--orange); box-shadow: inset 0 0 0 1px var(--orange); color: var(--text); }
  .sum { margin-left: auto; display: flex; gap: 1rem; flex-wrap: wrap; color: var(--muted); font-size: .88rem; font-variant-numeric: tabular-nums; }
  .sum b { color: var(--text); } .sum .all b { color: var(--orange); font-size: 1.05rem; }
  .facts { margin: 0; font-size: .82rem; }
  .scroll { max-height: 52vh; overflow: auto; border: 1px solid var(--line); border-radius: var(--radius-s); }
  table { border-collapse: collapse; width: 100%; font-variant-numeric: tabular-nums; }
  th, td { text-align: left; padding: .28rem .6rem; border-bottom: 1px solid var(--line); vertical-align: middle; }
  thead th { position: sticky; top: 0; background: var(--panel2); font-weight: 500; color: var(--muted); font-size: .82rem; z-index: 1; }
  tr.g th, tr.g td { background: #ffffff08; color: var(--text); padding-top: .5rem; }
  td small { display: block; color: var(--muted); font-size: .76rem; }
  .n { text-align: right; white-space: nowrap; }
  .pr input { width: 5.5rem; text-align: right; padding: .12rem .3rem; }
  .pr.own input { border-color: var(--orange); }
  .c { text-align: center; width: 1%; }
  .tag { margin-left: .4rem; padding: 0 .35rem; border: 1px solid var(--line2); border-radius: var(--radius-s); color: var(--muted); font-size: .72rem; }
  tr.mine td:last-child { color: var(--muted); }
  .out { display: flex; gap: .4rem; flex-wrap: wrap; align-items: center; }
</style>
