<script lang="ts">
  import { untrack } from 'svelte';
  import { cueNumber } from '../model/cuenum';
  import type { CueList } from '../model/types';
  import { askReady } from './ready';
  // The part of the live view that never moves: GO for a cue list, what's on now and what's
  // next, Release and Blackout. Big enough to hit in the dark.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import AutoLooks from './AutoLooks.svelte';
  import BarOne from './BarOne.svelte';
  // what the music does, said on the energy button
  const SAID: Record<string, string> = { none: 'listening for it', groove: 'the groove', breakdown: 'a breakdown, calm looks, slower', build: 'a build, quicker', drop: 'the drop, big looks, quicker' };
  import { autoCount, autoNext } from '../model/autoGo';
  import { isFogTimer, isPlay } from '../model/library';
  import { holdRelease } from './holdRelease';
  import { cueEntry } from './cueEntry.svelte';
  import { isMachineList } from '../content/busking';
  import { goSaid } from '../model/cueSaid';

  // the songs to pick for GO: not the fog timers
  const BO_HOLD = 400;
  const stepping = $derived(app.livePage?.go !== false);
  let boArm = $state(0), boFired = false;
  function boStop() { if (boArm) { clearTimeout(boArm); boArm = 0; } }
  // (not the fog timers, nor the machines' own shot lists: those are buttons, not looks)
  const lists = $derived(app.show.cueLists.filter((l) => !isFogTimer(l) && !isMachineList(l, app.isMachineFx)));
  const list = $derived(app.liveList);
  // A play: Release wants holding (a tap went dark in front of the audience), Auto GO and Tap are
  // a band's things (one wrong pick and the play ran itself every bar)
  const play = $derived(!!list && isPlay(list));
  const rel = holdRelease(() => play, () => { if (list) app.release(list.id); });
  const st = $derived(list ? app.status[list.id] : undefined);
  const now = $derived(st?.running ? list?.cues[st.at] : undefined);
  // In a play, another list on over it (a kid tapped Looks: every cue after came out at 85 % or more,
  // and nothing said why): said here, with its own Release. House lights over the play are meant.
  // (a song playing, started by a cue of the play or by hand: its lists are meant too, R22-8)
  const songLists = $derived(app.timeline.playing ? new Set((app.show.timeline?.items ?? []).flatMap((i) => ('list' in i.do ? [i.do.list] : []))) : new Set<string>());
  const over = $derived(play && list ? lists.filter((l) => l.id !== list.id && (l.priority ?? 'normal') !== 'high' && !songLists.has(l.id) && app.status[l.id]?.running && !app.status[l.id]?.releasing) : []);
  // (recorded to the end, then Live: GO at the last cue does nothing; back to cue 1 without Release's blackout)
  const atEnd = $derived(!!list && !!st?.running && list.cues.length > 1 && st.index > 0 && ((list.end === 'stop' && st.index >= list.cues.length - 1) || app.parkedBy === list.id));
  const next = $derived.by(() => {
    if (!list?.cues.length) return undefined;
    // (Auto GO on: what it plays next, which may be further on)
    if (app.autoGo > 0) { const i = autoNext(list, st?.running && !st.releasing ? st.index : -1); return i >= 0 ? list.cues[i] : undefined; }
    // (a cue loaded for the next GO, R36-6)
    const ld = st?.loaded ? list.cues.find((c) => c.id === st.loaded) : undefined;
    if (ld) return ld;
    if (!st?.running) return list.cues[0];
    const i = st.index + 1 < list.cues.length ? st.index + 1 : list.end === 'loop' ? 0 : -1;
    return i >= 0 ? list.cues[i] : undefined;
  });
  // Said to a screen reader (R36-4), once per change of the cue on stage: after a press (GO, Back, a
  // jump) the cue, the next one with its standby, and whether it follows by itself; a cue that came
  // by itself (a follow) just its number and name. The words on the bar are no live region any more
  // (each GO read "Now" only, and the next cue never).
  let said = $state(''), saidKey = '', saidSeq = -1, saidShow = untrack(() => app.showId);
  $effect(() => {
    const key = list && st?.running && !st.releasing ? `${list.id}:${st.at}:${st.stamp}` : list ? `${list.id}:off` : '';
    const seq = app.pressSeq;
    if (key === saidKey) return;
    const first = saidKey === '';
    saidKey = key;
    // (another show: what was said about the last one goes, "Now 40. Searchlights." from the demo
    // stayed in the region in a show of 4 PARs, R42-8)
    if (app.showId !== saidShow) { saidShow = app.showId; said = ''; if (!first) return; }
    if (first || !list) return;                        // (opening Live says nothing)
    const num = (c: typeof now) => (c ? cueNumber(list, list.cues.indexOf(c)) : '');
    if (!now) { said = st?.releasing ? `${list.name} fades out.` : ''; return; }
    if (seq !== saidSeq && stepping) { saidSeq = seq; said = goSaid({ num: num(now), cue: now }, next ? { num: num(next), cue: next } : undefined, !!st?.holding); }
    else said = `Now ${num(now)}. ${now.name}.`;
  });
  // which cue GO plays next, picked from a menu (R36-6; a finger can't right-click a row): the stage
  // stays as it is; picking the loaded one again goes back to the one after
  const loaded = $derived(!!st?.loaded && next?.id === st.loaded);
  function pickNext(e: MouseEvent) {
    if (!list) return;
    const l = list, on = st?.running ? st.index : -1;
    ui.openMenu(e, l.cues.map((c, i) => ({ label: `${cueNumber(l, i)}. ${c.name}${i === on ? ' (on stage)' : ''}${c.id === st?.loaded ? ' ✓' : ''}`, run: () => { const r = app.loadNext(l.id, i); ui.toast(r.said, 5000); } })));
  }
  // Picked with the mouse or a finger: the keyboard goes back to the page (the look keys, Space and B
  // were dead until something else was clicked). With the arrow keys it stays in the field.
  let picking = $state(false);
  let byHand = false;
  const picked = () => { byHand = true; };
  const letGo = (e: Event) => { if (byHand) (e.target as HTMLElement).blur(); byHand = false; };
  // the autopilot's button: on (the first look if nothing plays, ♪ when it can listen) or off, said
  async function autopilot() { const m = await app.setAutopilot(!app.autopilot); if (m) ui.toast(m, 5000); }
  async function readyAsk() { if (await askReady()) ui.toast(app.readyForShow(), 6000); }
  // From the top: the play to its cue 1, and what else still plays said, with one tap to let it go
  // (the bubble machine's list ran on after it, review 29)
  function fromTop(l: CueList) {
    app.jump(l.id, 0);
    const others = app.othersOn(l.id), at = `${l.name} from the top: ${cueNumber(l, 0)}. ${l.cues[0].name}`;
    if (!others.length) { ui.toast(at, 2500); return; }
    ui.toast(`${at}. Still on: ${others.map((x) => x.name).join(', ')}`, 8000, { label: others.length > 1 ? 'Stop them' : 'Stop it', run: () => app.releaseOthers(l.id) });
  }
</script>

{#if list}
  <div class="strip" class:looks={!stepping} role="region" aria-label="Playback">
    <h2 class="sr-only">Playback</h2>
    <!-- a staff page of looks is tapped, not stepped through: no GO into "All off", no Next, no Auto GO -->
    {#if stepping}
    <button class="go" onclick={(e) => app.go(list.id, 'go', e.timeStamp)} disabled={!list.cues.length} title="Next cue in {list.name} (Space)" aria-keyshortcuts="Space">
      <span class="gol">GO <Icon name="play" size={20} /></span><span class="gon">{list.name}</span></button>
    <button class="back" onclick={() => app.back(list.id)} disabled={!st?.running || st.index <= 0} title="Previous cue" aria-label="Back"><Icon name="back" size={18} /></button>
    <!-- Hold (R36-11): the running fades stand still; again and they go on, GO goes to the next cue from there -->
    {#if play || app.fadesHeld}<button class="hold" class:on={app.fadesHeld} aria-pressed={app.fadesHeld} onclick={() => { const r = app.holdFades(); ui.toast(r.said, 4000); }} aria-keyshortcuts="H"
      title={app.fadesHeld ? 'Held: the fades stand where they are. Hold (H) again and they go on; GO goes to the next cue from here' : 'Hold the running fades where they are (H). Hold again and they go on'}><Icon name="pause" size={16} /><span class="hl">Hold</span></button>{/if}
    {#if !app.locked || app.canPutBack}<button class="before" onclick={() => app.putBack()} disabled={!app.canPutBack || app.timeline.playing} title="A wrong press? The stage back to how it was before it (Backspace; again: back to this one, the last two in turn)" aria-label="As it was before"><Icon name="undo" size={18} /></button>{/if}
    {/if}
    <div class="info">
      <div class="lst">
        {#if lists.length > 1}
          <select value={list.id} onpointerdown={picked} onchange={(e) => { app.chooseLiveList((e.target as HTMLSelectElement).value); letGo(e); }} aria-label="Cue list for GO">
            {#each lists as l (l.id)}<option value={l.id}>{l.name}</option>{/each}
          </select>
        {:else}<span class="muted">{list.name}</span>{/if}
      </div>
      <!-- (said once per change of cue, R36-4: Now, Next with its standby, follows by itself) -->
      <div class="sr-only" role="status" data-testid="go-said">{said}</div>
      <div class="now" title={now ? `${cueNumber(list, st!.index)}. ${now.name}` : undefined}><span class="faint">Now</span> <b>{now ? `${cueNumber(list, st!.index)}. ${now.name}` : '(nothing)'}</b>{#if now?.page}<span class="pg" title="Script page {now.page}"> p. {now.page}</span>{/if}</div>
      <!-- (a staff page: a wrong look pressed, what was on before, and the way back next to it) -->
      {#if !stepping && app.beforeSaid}<div class="nxt was" data-testid="before"><span class="faint">Before</span> {app.beforeSaid}</div>{/if}
      {#if stepping}<div class="nxt" class:end={atEnd} title={next ? `${cueNumber(list, list.cues.indexOf(next))}. ${next.name}` : undefined}><span class="faint">Next</span> {next ? `${cueNumber(list, list.cues.indexOf(next))}. ${next.name}` : 'end of the list'}{#if next?.page}<span class="pg" title="Script page {next.page}"> p. {next.page}</span>{/if}{#if atEnd}<button class="ghost sm top" onclick={() => fromTop(list)} title="Programmed to the end? Cue 1 with its fade, no blackout first. Other lists that play stay on (it says which); for a performance: Next performance">From the top</button>{#if !app.locked}<button class="ghost sm top" onclick={() => void readyAsk()} title="Ready for the next performance: everything off and dark, every other list stopped, the masters full, this list waits before its cue 1 (asked first)">Next performance…</button>{/if}{/if}{#if loaded}{' '}<span class="auto-next loaded" title="Loaded by hand: GO plays it, whatever comes before it. Pick it again to go back to the cue after the one on stage">loaded</span>{/if}{#if next && now && now.advance.mode !== 'manual'}{' '}{#if st?.holding}<span class="auto-next holding" title="Jumped onto by hand: it stays here. GO plays on to the next cue.">held here, GO plays on</span>{:else}<span class="auto-next">goes by itself</span>{/if}{/if}</div>{/if}
      {#if stepping && play && list.cues.length > 1}<button class="ghost sm pick" onclick={pickNext} aria-haspopup="menu" title="Pick the cue GO plays next (the stage stays as it is). On the command line: next 14">{loaded ? 'Next: loaded…' : 'Pick next…'}</button>{/if}
      <!-- the next cue's note is the standby ("when the lamp goes off"): its own line, readable in a dark booth -->
      {#if next?.note}<div class="standby" title={next.note}>{next.note}</div>{/if}
      <!-- "Go to cue 47" typed on Live (R51-6): what's typed, in sight, until Enter or Esc -->
      {#if cueEntry.text && play}<div class="entry" role="status" data-testid="cue-entry"><span class="faint">Go to cue</span> <b>{cueEntry.text}</b><span class="caret" aria-hidden="true"></span> <span class="faint">Enter goes there (quietly), Esc lets go</span></div>{/if}
      <!-- (a play in Blackout: what GO does then, R51-3) -->
      {#if stepping && play && app.blackout && next}<div class="boline" role="note">Blackout on: GO ends it, {cueNumber(list, list.cues.indexOf(next))} comes up over its fade</div>{/if}
      {#each over as l (l.id)}{@const c = l.cues[app.status[l.id]?.at ?? -1]}<div class="over" role="status">Also on over the play: <b>{l.name}</b>{c ? ` (${c.name})` : ''} <button class="ghost sm" onclick={() => app.release(l.id)} aria-label="Let go of {l.name}">Let go</button></div>{/each}
      {#if st?.running}<div class="bar"><span style="width:{(st.progress ?? 0) * 100}%"></span></div>{/if}
    </div>
    {#if !app.locked && stepping}<button onclick={rel.click} onpointerdown={rel.down} onpointerup={rel.up} onpointerleave={rel.leave} disabled={!st?.running} title={play ? 'Hold to fade the play out' : 'Fade this list out'}>Release</button>{/if}
    {#if stepping && ((!app.locked && !play) || app.autoGo > 0)}
    <!-- The autopilot (R35-4): one button, Auto GO by the music's energy when ♪ listens, on its own
         tempo when it can't; how often and which energy next to it once it runs -->
    <div class="auto" class:on={app.autoGo > 0} role="group" aria-label="Autopilot" title="The looks change by themselves on the beat (with ♪ they follow the music, else the show's tempo)">
      <button class="ghost ap" aria-pressed={app.autoGo > 0} onclick={() => void autopilot()} title={app.autoGo > 0 ? 'Autopilot on: tap to stop it (the look stays)' : 'Autopilot: one tap and the looks change by themselves, following the music when ♪ can listen'}><Icon name="loop" size={15} />Autopilot</button>
      <select value={String(app.autoGo)} onpointerdown={picked} onchange={(e) => { app.autoGo = +(e.target as HTMLSelectElement).value; app.autoHeld = false; letGo(e); }} aria-label="Auto GO">
        <option value="0">off</option>{#each [1, 2, 4, 8, 16, 32] as b (b)}<option value={String(b)}>every {b} bar{b > 1 ? 's' : ''}</option>{/each}
      </select>
      {#if app.autoGo > 0 && app.autoYield}<span class="held" role="status" title="The timetable started {app.show.cueLists.find((l) => l.id === app.autoYield)?.name ?? 'a list'}: the Autopilot waits until it ends. GO goes on now.">waits</span>
      {:else if app.autoGo > 0 && app.autoHeld}<span class="held" role="status" title="A look picked by hand: Auto GO waits on it. GO goes on.">waits</span>{/if}
      {#if app.autoGo > 0 && !app.locked}<select class="energy" class:on={app.moodNow !== 'steady'} value={app.moodNow} onpointerdown={picked} onchange={(e) => { app.setMood((e.target as HTMLSelectElement).value as 'music'); if (app.moodNow === 'music' && !app.music.on) ui.toast('By the music needs ♪ (follow the music). Until it listens, every look in turn', 4000); letGo(e); }} aria-label="Energy"
        title={app.moodNow === 'music' ? `By the music's energy (♪): ${app.music.on ? SAID[app.music.section] : 'once ♪ listens'}. Every ${app.autoEvery} bar${app.autoEvery === 1 ? '' : 's'} now.` : app.moodNow === 'calm' ? 'Calm: only the calm looks, half as often (dinner)' : app.moodNow === 'big' ? 'Party: the big looks, twice as often' : 'Every look it plays in turn, at the same pace'}>
        <option value="music">by the music{app.moodNow === 'music' && app.music.on && app.music.section !== 'none' ? ` · ${app.music.section}` : ''}</option><option value="steady">every look in turn</option><option value="calm">calm</option><option value="big">party</option></select>{/if}
      {#if app.autoGo > 0 && !app.locked && list.cues.length > 1}<button class="ghost which" onclick={() => (picking = true)} aria-label="Which looks it plays: {autoCount(list)} of {list.cues.length}" title="Which looks it goes through">{autoCount(list) === list.cues.length ? 'all' : `${autoCount(list)} of ${list.cues.length}`}</button>{/if}
    </div>
    {/if}
    <!-- (a phone: the page's own Tap is two screens down, and the tempo is what Auto GO and the chases go by) -->
    {#if !app.locked && stepping && !play}<button class="tap" onpointerdown={(e) => { e.preventDefault(); app.tap(e.timeStamp / 1000); }} onclick={(e) => { if (!e.detail) app.tap(); }} aria-label="Tap the tempo, now {Math.round(app.bpm)} BPM{app.midiBpm !== null ? ' from the MIDI clock' : ''}" title={app.midiBpm !== null ? 'The tempo comes from the MIDI clock (a tap does nothing while it runs)' : undefined}>{app.midiBpm !== null ? 'Clock' : 'Tap'} <b>{Math.round(app.bpm)}</b></button>{/if}
    {#if stepping && !play && !app.locked}<BarOne />{/if}
    <!-- (a look pressed goes now, or waits for the next beat or bar line of this clock, R45-8) -->
    {#if !play && !app.locked}<button class="ghost lookon" class:on={app.lookOn > 0} aria-pressed={app.lookOn > 0} aria-label="Looks: {app.lookOn === 4 ? 'on the bar' : app.lookOn === 1 ? 'on the beat' : 'now'}" onclick={() => app.setLookOn(app.lookOn === 0 ? 4 : app.lookOn === 4 ? 1 : 0)} title="When a look pressed goes: now, on the next bar line (the 1 of the bar: BarOne sets it) or on the next beat. Pressed again while it waits, it doesn't (Ctrl+K: looks)">{app.lookOn === 4 ? 'On the bar' : app.lookOn === 1 ? 'On the beat' : 'Now'}</button>{/if}
    <span class="grow"></span>
    {#if !stepping}<button class="before big" onclick={() => app.putBack()} disabled={!app.canPutBack || app.timeline.playing} title="A wrong look pressed? The stage back to how it was before it (Backspace). The show doesn't change."><Icon name="undo" size={18} /> As it was</button>{/if}
    {@render bo()}
  </div>
{:else}
  <!-- no cue list yet: Blackout still has to be here (it's the only one in Live) -->
  <div class="strip" role="group" aria-label="Playback">
    <span class="faint empty">{app.show.cueLists.length ? 'Only fog timers so far' : 'No cues yet'}: select lights in Program, set them, press Record, and GO plays them here.
      {#if !app.locked && !app.playOnly}<button class="ghost link" onclick={() => (app.view = 'program')}>Go to Program</button>{#if app.show.fixtures.length}<button class="ghost link starters" onclick={() => { const n = app.makeStarterLooks(); ui.toast(n ? `Made ${n} starter looks for your lights: 1 to 0 play them, P runs the Autopilot, M follows the music. Undo takes them back` : 'No lights it could make looks for (only fog, machines or lasers)', 8000); }} title="Ten looks made for the lights you have (moving heads aim and move in some), one tap each">Make starter looks</button>{/if}{/if}</span>
    <span class="grow"></span>
    {@render bo()}
  </div>
{/if}

{#if picking}<AutoLooks onclose={() => (picking = false)} />{/if}

<!-- Blackout. On a page locked for the service it takes holding a moment to switch on (a stray tap
     behind the bar mustn't take the room dark); off is always one tap. -->
{#snippet bo()}
  <button class="bo" class:on={app.blackout} aria-pressed={app.blackout} class:arming={boArm > 0} style="--hold:{BO_HOLD}ms" data-no-longpress title={app.locked ? 'Hold to black out, tap to come back' : 'Blackout (B)'} aria-keyshortcuts="B"
    onclick={() => { if (boFired) { boFired = false; return; }       // (the click that ends a hold that fired, or a key handled below)
      if (!app.locked || app.blackout) app.pressBlackout(); else ui.toast('Hold Blackout a moment to black out', 2500); }}
    onpointerdown={() => { boFired = false; if (app.locked && !app.blackout) { boArm = setTimeout(() => { boArm = 0; boFired = true; app.setBlackout(true); }, BO_HOLD) as unknown as number; } }}
    onpointerup={boStop} onpointerleave={boStop} onpointercancel={boStop}
    onkeydown={(e) => {
      if (!app.locked || e.key !== 'Enter') return;
      // locked: held Enter blacks out, a press brings it back; a key's repeat does nothing (Space
      // is GO on Live, also here, R36-1)
      e.preventDefault(); e.stopPropagation(); boFired = true;
      if (e.repeat || boArm) return;
      if (app.blackout) app.setBlackout(false);
      else boArm = setTimeout(() => { boArm = 0; app.setBlackout(true); }, BO_HOLD) as unknown as number;
    }}
    onkeyup={boStop}>Blackout{#if app.locked && !app.blackout}<small class="holdnote">hold</small>{/if}</button>
{/snippet}

<style>
  .strip { display: flex; align-items: stretch; gap: .5rem; padding: .45rem; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); }
  .go { background: var(--green); border-color: var(--green); color: var(--on-green); font-weight: 800; font-size: 1.25rem; padding: .3rem 1.4rem; min-width: 8rem; letter-spacing: .03em; flex-direction: column; gap: 0; }
  .gol { display: inline-flex; align-items: center; gap: .35rem; }
  .gon { font-size: .76rem; font-weight: 600; letter-spacing: 0; opacity: .75; max-width: 9rem; overflow: hidden; text-overflow: ellipsis; }
  .go:hover:not(:disabled) { background: #5be070; }
  :global(html.dim) .go:hover:not(:disabled) { background: #4cbb5e; }
  :global(html.dim) .gon { opacity: 1; }
  /* (bright for the sun: GO and Blackout bigger, the list's name at full on the deep green, R32-7) */
  :global(html.sun) .go { font-size: 1.6rem; padding: .45rem 1.9rem; min-width: 10rem; }
  :global(html.sun) .go:hover:not(:disabled) { background: #08561b; }
  :global(html.sun) .gon { opacity: 1; font-size: .84rem; }
  :global(html.sun) .bo { font-size: 1.1rem; padding: .5rem 1.3rem; border-width: 2px; }        /* (the darker green of the booth: the list's name at full, it stays readable) */
  .back, .before { padding: .4rem .8rem; }
  .hold { padding: .4rem .7rem; gap: .3rem; font-weight: 650; }
  .hold.on { background: var(--orange); border-color: var(--orange); color: #111; }
  .lookon { padding: .4rem .55rem; font-size: .8rem; white-space: nowrap; }
  @media (max-width: 700px) { .lookon { display: none; } }
  .lookon.on { border-color: var(--accent); color: var(--accent); }
  @media (max-width: 700px) { .hold .hl { display: none; } }
  @media (forced-colors: active) { .hold.on { forced-color-adjust: none; background: Mark; color: MarkText; border: 3px solid MarkText; } }
  .before.big { min-width: 7.5rem; justify-content: center; gap: .35rem; font-weight: 600; }
  .pg { color: var(--muted); font-size: .85em; }
  .entry { margin-top: .2rem; padding: .15rem .5rem; border: 1px solid var(--accent); border-radius: 6px; font-size: .95rem; width: fit-content; }
  .entry b { font: 700 1.1rem ui-monospace, monospace; }
  .caret { display: inline-block; width: .5em; height: 1em; margin-left: 1px; vertical-align: -.1em; background: var(--accent); animation: blink 1s steps(1) infinite; }
  @keyframes blink { 50% { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .caret { animation: none; } }
  .boline { font-size: .8rem; color: var(--pink, var(--orange)); }
  /* (one width whatever the cues are called: Release and Auto GO after it stay where the hand is, a
     long name is cut short with …, the whole name in its tooltip) */
  .info { display: grid; grid-template-columns: auto 1fr; grid-template-rows: auto auto auto; column-gap: .8rem; align-items: center; min-width: 0; position: relative; padding-bottom: .3rem; flex: 0 1 auto; width: clamp(16rem, 30vw, 26rem); }
  .lst { grid-row: 1 / 3; } .lst select { max-width: 11rem; }
  .now, .nxt { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .now b { font-size: 1.02rem; }
  .bar { grid-column: 1 / -1; height: 3px; background: var(--line); border-radius: 2px; overflow: hidden; }
  .bar span { display: block; height: 100%; background: var(--green); }
  .tap { display: none; touch-action: manipulation; font-variant-numeric: tabular-nums; }
  .bo { font-weight: 650; padding: .4rem 1rem; }
  .auto { display: inline-flex; align-items: center; gap: .35rem; font-size: .8rem; color: var(--muted); border: 1px solid var(--line); border-radius: var(--radius-s); padding: 0 .3rem 0 .5rem; }
  .auto.on { border-color: var(--green); color: var(--green); }
  .which { padding: .1rem .4rem; min-height: 0; align-self: stretch; text-decoration: underline; color: inherit; }
  .energy { border: 0; background: none; padding: .2rem; color: inherit; font-size: .78rem; }
  .energy.on { color: var(--green); }
  .ap { padding: .1rem .45rem; min-height: 0; align-self: stretch; color: inherit; font-weight: 650; gap: .3rem; }
  .auto.on .ap { color: var(--green); }
  .auto select { border: 0; background: none; padding: .2rem; }
  .bo.on { background: var(--pink); border-color: var(--pink); color: var(--on-pink); }
  /* An iPad held upright (up to 900 px): what's on and what's next on a row of their own under the
     buttons, whole; squeezed between Looks and Release they read "No…" and "Nex…" (R48-8) */
  @media (max-width: 900px) {
    .strip { flex-wrap: wrap; }
    .info { order: 5; flex: 1 1 100%; width: auto; }
  }
  /* Phones: GO, Back and Blackout on the first row, what's on and the rest on the second. */
  @media (max-width: 700px) {
    .strip { flex-wrap: wrap; }
    .go { min-width: 0; flex: 1; }
    .info { order: 5; flex: 1 1 100%; width: auto; grid-template-columns: auto 1fr; }
    .lst { grid-row: auto; } .lst select { max-width: 7rem; }
    /* (Next on a line of its own: what comes on the next GO is what a phone at the show needs most) */
    .nxt { grid-column: 1 / -1; }
    .grow { display: none; }
    .auto { order: 6; } .tap { order: 7; display: inline-flex; flex: 1; justify-content: center; }
  }
  .standby { grid-column: 2; color: var(--orange); font-size: .95rem; line-height: 1.25; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; }
  .auto-next { font-size: .75rem; color: var(--cyan); border: 1px solid currentColor; border-radius: 999px; padding: 0 .4rem; margin-left: .2rem; }
  .auto-next.holding { color: var(--orange); }
  .auto-next.loaded { color: var(--orange); font-weight: 700; }
  .pick { grid-column: 2; justify-self: start; padding: 0 .45rem; min-height: 0; font-size: .78rem; }
  .empty { align-self: center; font-size: .85rem; padding-left: .3rem; }
  .bo { position: relative; overflow: hidden; }
  /* (on a locked page it takes a hold: said on the button, a tap did nothing visible) */
  .holdnote { display: block; font-size: .62rem; font-weight: 600; text-transform: uppercase; letter-spacing: .06em; opacity: .75; line-height: 1; margin-top: .1rem; }
  .bo.arming::after { content: ''; position: absolute; left: 0; bottom: 0; height: 3px; width: 100%; background: var(--pink); transform-origin: left; animation: arm var(--hold) linear forwards; }
  @keyframes arm { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  /* a staff page of looks: what's on, big, and Blackout taking the room the GO had on a phone */
  .strip.looks .now { font-size: 1.15rem; }
  @media (max-width: 560px) { .strip.looks .bo { flex: 1; } }
  .top { margin-left: .4rem; padding: 0 .45rem; }
  /* (at the end of the list: From the top and Next performance on their own line if they must, never cut off) */
  .nxt.end { white-space: normal; overflow: visible; display: flex; flex-wrap: wrap; align-items: center; gap: .2rem .35rem; }
  .auto .held { font-size: .8em; color: var(--orange, orange); margin-left: .3rem; }
  .over { grid-column: 1 / -1; color: var(--orange); font-size: .85rem; display: flex; align-items: center; gap: .4rem; flex-wrap: wrap; }
  /* (High Contrast: Blackout on can't be a pink fill: the system's Mark colour and a heavy frame, R29-2) */
  @media (forced-colors: active) { .bar span, .bo.arming::after { forced-color-adjust: none; background: Highlight; } .bo.arming::after { height: 6px; } }
  @media (forced-colors: active) { .bo.on { forced-color-adjust: none; background: Mark; color: MarkText; border: 3px solid MarkText; outline: 3px solid Mark; outline-offset: 1px; font-weight: 800; text-decoration: none; } }
</style>
