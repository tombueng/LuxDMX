<script lang="ts">
  // The timeline's set list: the songs of the gig in one show, in order. The one picked is on the
  // tracks (and up next in Live); the patch, the cues, the effects and the pages are the whole set's.
  // Its own settings: a count-in, the look between songs. On the day (R27-9): a song can be not tonight
  // (kept with its cues, Next song passes over it), the set dragged into another order, and orders
  // saved by name ("Tuesday set") to pick again. `onswitch`: another song is on the tracks
  // (the view fits it and lets go of what was picked); `onstop`: a listen or a download stops.
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import Icon from './Icon.svelte';
  import { cueNumber } from '../model/cuenum';
  import type { CueList } from '../model/types';
  import { addSong, clockOf, duplicateSong, forgetOrder, moveSong, removeSong, saveOrder, setOptions, skipSong, songIndex, songName, songsOf, useOrder } from '../model/timeline';
  import { newId } from '../app.svelte';

  let { lists, onswitch, onstop }: { lists: CueList[]; onswitch: () => void; onstop: () => void } = $props();

  const songs = $derived(songsOf(app.show));
  const cur = $derived(songIndex(app.show));
  // picking one: stopped at its start, its first look on the stage (never dark, see app.pickSong)
  async function pickSong(i: number) {
    if (i === cur) return;
    // (looking for another one while one plays: it stopped the music and the lights in the middle of it)
    if (app.timeline.playing && !(await ui.confirm('Another song?', `"${songName(songs[cur], cur)}" is playing. It stops, and "${songName(songs[i], i)}" is up.`, 'Stop it', false))) return;
    onstop(); app.pickSong(i); onswitch(); }
  function newSong() {
    onstop();
    app.checkpoint();
    addSong(app.show, { duration: 240, bpm: app.show.settings.bpm, items: [] });
    app.pickSong(songsOf(app.show).length - 1);
    app.markDirty(0); onswitch();
    ui.toast('A new song at the end of the set: load its file or pick a demo song, then put cues on it', 4500);
  }
  function moveTo(from: number, to: number) {
    if (to < 0 || to >= songs.length) return;
    app.checkpoint(); moveSong(app.show, from, to); app.markDirty(0);
    queueMicrotask(() => document.querySelectorAll<HTMLElement>('.tlv .setlist .pick')[to]?.focus());
  }
  async function renameSong(i: number) {
    const n = await ui.ask('Rename the song', songName(songs[i], i));
    if (n === null) return;
    const t = songsOf(app.show)[i];
    if (!t) return;
    app.checkpoint();
    if (n.trim()) t.name = n.trim().slice(0, 80); else delete t.name;
    app.markDirty(0);
  }
  async function dropSong(i: number) {
    const t = songs[i], name = songName(t, i);
    if (!t || songs.length < 2) return;
    // (its cues aren't thrown away without a word: not tonight keeps them, R27-9)
    if (t.items.length) {
      const how = await ui.choose(`Remove "${name}" from the set?`, `Its ${t.items.length === 1 ? 'one cue or moment goes' : `${t.items.length} cues and moments go`} with it (Undo brings it back). Only not playing it tonight? Not tonight keeps it in the set with everything on it, and Next song passes over it.`, 'Remove', 'Not tonight');
      if (how === 'other') { setSkip(i, true); return; }
      if (how !== 'ok') return;
    }
    const up = i === songIndex(app.show);
    app.checkpoint();
    removeSong(app.show, i);
    app.markDirty(0);
    if (up) { app.pickSong(songIndex(app.show)); onswitch(); }
    app.toastUndo(`"${name}" is out of the set`);
  }
  // the same piece again later (an encore, the finale): a copy right after it, the same music
  function duplicate(i: number) {
    const t = songs[i];
    if (!t) return;
    const name = `${songName(t, i)} (again)`;
    app.checkpoint();
    const k = duplicateSong(app.show, i, newId, name);
    app.markDirty(0);
    app.toastUndo(`"${name}" is in the set after it, with its cues, parts and tempo and the same music. Drag it to where it's danced again`);
    queueMicrotask(() => document.querySelectorAll<HTMLElement>('.tlv .setlist .pick')[k]?.focus());
  }
  function setSkip(i: number, on: boolean) {
    const t = songs[i];
    if (!t || !!t.skip === on) return;
    app.checkpoint(); skipSong(app.show, i, on); app.markDirty(0);
    ui.toast(on ? `"${songName(t, i)}" is not tonight: it keeps its place and its cues, Next song passes over it` : `"${songName(t, i)}" is played tonight again`, 4000);
  }
  // dragged to another place
  let drag = $state<number | null>(null), over = $state<number | null>(null);
  function dropOn(to: number) { const from = drag; drag = null; over = null; if (from !== null && from !== to) moveTo(from, to); }
  // saved orders
  const orders = $derived(app.show.setlist?.orders ?? []);
  async function saveAs() {
    const n = (await ui.ask('Save this order', '', { body: 'The songs played tonight, in this order (the ones not tonight are left out). Pick it again for the next show like it.', ok: 'Save the order' }))?.trim();
    if (!n) return;
    app.checkpoint(); saveOrder(app.show, n, newId); app.markDirty(0);
    ui.toast(`Order "${n.slice(0, 60)}" saved: ${songs.filter((t) => !t.skip).length} songs`, 3500);
  }
  async function pickOrder(name: string) {
    if (!name) return;
    if (app.timeline.playing && !(await ui.confirm('Another order?', 'A song is playing. It keeps playing; the set around it changes.', 'Change the order', false))) return;
    app.checkpoint(); const gone = useOrder(app.show, name); app.markDirty(0);
    ui.toast(`Order "${name}": ${songs.filter((t) => !t.skip).length} songs tonight, the others not tonight${gone ? ` (${gone} of its songs aren't in the set any more)` : ''}`, 5000);
  }
  function orderMenu(e: MouseEvent) {
    ui.openMenu(e, [
      { label: 'Save this order…', icon: 'save', run: saveAs },
      ...(orders.length ? [{ sep: true } as const] : []),
      ...orders.map((o) => ({ label: `Forget "${o.name}"`, icon: 'trash' as const, run: () => { app.checkpoint(); forgetOrder(app.show, o.name); app.markDirty(0); app.toastUndo(`Order "${o.name}" forgotten`); } })),
    ]);
  }
  function songMenu(e: MouseEvent, i: number) {
    ui.openMenu(e, [
      { label: 'Rename…', icon: 'edit', run: () => renameSong(i) },
      { label: 'Duplicate (danced again later)', icon: 'copy', run: () => duplicate(i) },
      songs[i]?.skip ? { label: 'Tonight again', icon: 'play', run: () => setSkip(i, false) } : { label: 'Not tonight', icon: 'stop', disabled: i === cur && songs.every((t, k) => k === i || t.skip), run: () => setSkip(i, true) },
      { label: 'Earlier in the set', icon: 'up', keys: 'Alt+↑', disabled: i === 0, run: () => moveTo(i, i - 1) },
      { label: 'Later in the set', icon: 'down', keys: 'Alt+↓', disabled: i >= songs.length - 1, run: () => moveTo(i, i + 1) },
      { sep: true },
      { label: 'Remove from the set', icon: 'trash', danger: true, disabled: songs.length < 2, run: () => dropSong(i) },
    ]);
  }
  // the set's own settings: a count-in, the look between songs
  const between = $derived(app.show.setlist?.between ? JSON.stringify([app.show.setlist.between.list, app.show.setlist.between.cue]) : '');
  function setBetween(v: string) {
    app.checkpoint();
    const [list, cue] = v ? (JSON.parse(v) as [string, string]) : ['', ''];
    setOptions(app.show, { between: v ? { list, cue } : null });
    app.markDirty(0);
  }
  function setCountIn(v: number) { app.checkpoint(); setOptions(app.show, { countIn: v || null }); app.markDirty(0); }
</script>

<section class="set" aria-label="Set list">
  <h3>Set list</h3>
  {#if songs.length}
    <ol class="setlist">
      {#each songs as s, i (s)}
        <li class:cur={i === cur} class:skip={!!s.skip} class:over={over === i && drag !== i} draggable="true"
          ondragstart={(e) => { drag = i; e.dataTransfer?.setData('text/plain', String(i)); if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'; }}
          ondragover={(e) => { if (drag !== null) { e.preventDefault(); over = i; } }} ondragleave={() => { if (over === i) over = null; }}
          ondrop={(e) => { e.preventDefault(); dropOn(i); }} ondragend={() => { drag = null; over = null; }}>
          <button class="pick" aria-current={i === cur ? 'true' : undefined} onclick={() => pickSong(i)} oncontextmenu={(e) => songMenu(e, i)} ondblclick={() => renameSong(i)}
            onkeydown={(e) => { if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); moveTo(i, i + (e.key === 'ArrowUp' ? -1 : 1)); } }}
            title={i === cur ? 'On the tracks now. Double-click to rename, right-click for more' : 'Show this one (it is up next in Live). Double-click to rename, right-click for more'}>
            <span class="n">{i + 1}</span><span class="nm">{songName(s, i)}</span>{#if s.skip}<span class="tag">not tonight</span>{/if}{#if s.duration}<span class="faint len">{clockOf(s.duration, false)}</span>{/if}</button>
          <button class="ghost more" onclick={(e) => songMenu(e, i)} aria-label="More for {songName(s, i)}" title="Rename, not tonight, move, remove"><Icon name="more" size={14} /></button>
        </li>
      {/each}
    </ol>
  {/if}
  <button class="ghost add" onclick={newSong} title="A song at the end of the set, with its own file and cues"><Icon name="plus" size={14} />Add a song</button>
  {#if songs.length > 1}
    <div class="opt orders">
      <label class="grow">Order <select value="" aria-label="Saved set orders" onchange={(e) => { const el = e.target as HTMLSelectElement; void pickOrder(el.value); el.value = ''; }}>
        <option value="">{orders.length ? 'pick a saved order…' : 'none saved yet'}</option>
        {#each orders as o (o.name)}<option value={o.name}>{o.name} ({o.songs.length})</option>{/each}
      </select></label>
      <button class="ghost more" onclick={orderMenu} aria-label="Save or forget set orders" title="Save this order (Tuesday set, Festival 45 min), forget one"><Icon name="more" size={14} /></button>
    </div>
  {/if}
  {#if songs.length}
    <label class="opt">Count-in <select value={app.show.setlist?.countIn ?? 0} aria-label="Count-in" onchange={(e) => setCountIn(+(e.target as HTMLSelectElement).value)}>
      <option value={0}>none</option><option value={1}>1 bar of clicks</option></select></label>
    <label class="opt">Between songs <select value={between} aria-label="Between songs" onchange={(e) => setBetween((e.target as HTMLSelectElement).value)}>
      <option value="">the last look stays</option>
      {#each lists as l (l.id)}<optgroup label={l.name}>{#each l.cues as c, k (c.id)}<option value={JSON.stringify([l.id, c.id])}>{cueNumber(l, k)}. {c.name}</option>{/each}</optgroup>{/each}
    </select></label>
  {/if}
</section>

<style>
  .set { display: flex; flex-direction: column; gap: .25rem; }
  h3 { margin: .2rem 0 0; font-size: .74rem; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
  .setlist { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: .2rem; }
  .setlist li { display: flex; align-items: stretch; gap: .15rem; }
  .setlist .pick { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: .4rem; justify-content: flex-start; padding: .25rem .45rem; border-radius: var(--radius-s);
    border: 1px solid var(--line); background: var(--panel2); color: var(--text); text-align: left; font-size: .84rem; }
  .setlist .cur .pick { border-color: var(--green); background: #45d85c14; }
  .setlist .n { color: var(--muted); font-variant-numeric: tabular-nums; min-width: 1.1em; }
  .setlist .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .setlist .len { font-size: .74rem; font-variant-numeric: tabular-nums; }
  .setlist .more, .orders .more { padding: 0 .3rem; min-height: 0; }
  .setlist .skip .pick { opacity: .55; border-style: dashed; }
  .setlist .skip .nm { text-decoration: line-through; }
  .setlist .tag { font-size: .7rem; color: var(--muted); border: 1px solid var(--line); border-radius: 999px; padding: 0 .35rem; white-space: nowrap; }
  .setlist li.over .pick { box-shadow: inset 0 2px 0 var(--accent); }
  .orders label { display: flex; align-items: center; gap: .4rem; min-width: 0; }
  .orders .grow { flex: 1; }
  .set .add { align-self: flex-start; font-size: .82rem; }
  .set .opt { display: flex; align-items: center; gap: .4rem; font-size: .8rem; color: var(--muted); }
  .set .opt select { flex: 1; min-width: 0; font-size: .8rem; }
</style>
