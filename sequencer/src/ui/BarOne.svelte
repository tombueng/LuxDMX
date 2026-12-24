<script lang="ts">
  // The beat in the bar, 1-2-3-4, and the button that says where the 1 is: pressed on the 1 (best:
  // where a new part starts), bars and Auto GO's changes count from there. Who said where the 1 is
  // shows in its look: the DJ or a MIDI clock (sure), the music's guess (how sure), nobody (dashed).
  import { app } from '../app.svelte';

  const WHY: Record<string, string> = { drop: 'the drop', breakdown: 'where the breakdown began', start: 'the music starting', accent: 'the accents on the 1' };
  const title = $derived(app.tempoSource === 'song' ? 'The bars of the song playing (its own 1).'
    : app.oneBy === 'hand' ? 'The 1 is where you pressed it. Press again on a 1 any time: bars and Auto GO count from it.'
    : app.oneBy === 'clock' ? 'The 1 comes from the MIDI clock (its Start and song position).'
    : app.oneBy === 'music' ? `The 1 guessed from ${WHY[app.oneWhy] ?? 'the music'} (${Math.round(app.oneSure * 100)} % sure). Wrong? Press here on a 1.`
    : 'Where is the 1? Press here on the first beat of a bar (best where a new part starts): bars and Auto GO count from it.');
  const look = $derived(app.tempoSource === 'song' ? 'song' : app.oneBy === 'music' && app.oneSure < 0.5 ? 'unsure' : app.oneBy || 'none');
</script>

<button class="one ghost" data-one={look} aria-label="This is the 1" {title}
  onpointerdown={(e) => { e.preventDefault(); app.setOne(e.timeStamp / 1000); }} onclick={(e) => { if (!e.detail) app.setOne(); }}>
  {#each [0, 1, 2, 3] as i (i)}<span class:cur={app.barBeat === i} class:first={i === 0}>{i + 1}</span>{/each}
</button>

<style>
  .one { display: inline-flex; align-items: center; gap: 1px; padding: .2rem .3rem; touch-action: manipulation; font-variant-numeric: tabular-nums; }
  .one span { width: 1.05em; text-align: center; font-size: .74rem; border-radius: 3px; color: var(--muted); line-height: 1.35; }
  .one span.cur { background: var(--line2); color: var(--text); }
  .one span.cur.first { background: var(--green); color: var(--on-green); font-weight: 700; }
  .one[data-one='none'] span.cur.first, .one[data-one='unsure'] span.cur.first { background: transparent; color: var(--green); box-shadow: inset 0 0 0 1px var(--green); }
  .one[data-one='none'] { border-style: dashed; }
</style>
