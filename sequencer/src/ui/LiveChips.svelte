<script lang="ts">
  // The chips at the top of a live page: what's going on and what's coming. Blind; a machine moment
  // coming while the machines are safe; the song (play/pause) and whether it sounds here; what's new
  // in the show for this page; the timetable's next change (or that it's off or paused); fog left on
  // by a cue, with a Stop.
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import Icon from './Icon.svelte';
  import { clockOf, isCueAction, songIndex, songName, songsOf } from '../model/timeline';
  import { actionRisk, isGated } from '../model/safety';
  import { machines } from './risk';
  import { inWords, nextUp } from '../model/schedule';
  import { actionShort, actionText } from '../model/actions';
  import { hhmm, pauseItems } from './schedulePause';
  import type { Widget } from '../model/types';
  import { untrack } from 'svelte';
  import { dutyOf } from '../model/fogDuty';
  import { kindOf } from '../app/platform';
  import { pointer } from './pointer.svelte';

  import { askStrobeMax, strobeHzSaid } from './limits';
  import { strobeMaxOf } from '../engine/flashLimit';

  let { narrow, shown, songAt, fresh, freshNames, onaddnew, onsound, strobes = false }: {
    narrow: boolean; shown: boolean; songAt: number; fresh: Widget[]; freshNames: string; onaddnew: () => void; onsound: () => void; strobes?: boolean;
  } = $props();
  // the strobe limit, on a page with something that strobes (R45-2): every show has one (3 a second
  // unless set), a tap changes it; locked or play only it's only said
  const strobeLim = $derived(strobeMaxOf(app.show.settings.strobeMax));

  // The timeline is playing towards a machine moment (confetti, flames, sparks, CO2) while they're
  // safe: said a minute and a half before it comes, so it isn't a surprise that nothing fires (or
  // there's time to arm them)
  const MACHINE_WORD: Record<string, string> = { confetti: 'Confetti', flame: 'Flames', sparks: 'Sparks', co2: 'CO2' };
  // (the machine moments on the timeline, in time order: worked out once per change of the show,
  // from its plain copy. Done on every tick of the song's clock it was 20 ms, 40 times a second on
  // the festival demo, and the page's frame is what fires the timeline's cues)
  const machineMoments = $derived.by(() => {
    const s = app.plain, tl = s?.timeline;
    if (!tl) return [];
    const out: { at: number; what: string }[] = [];
    const machineRisk = machines(s);              // (a machine's own programs fire it too)
    for (const i of tl.items) {
      const d = i.do;
      if (d.do === 'burst') { if (isGated(d.attr)) out.push({ at: i.at, what: MACHINE_WORD[d.attr] ?? d.attr }); continue; }
      if (!isCueAction(d) || !('list' in d)) continue;
      const r = actionRisk(s, d, undefined, machineRisk);
      if (r === 'once' || r === 'hazard') {
        const l = s.cueLists.find((x) => x.id === d.list), c = d.do === 'goto' ? l?.cues.find((x) => x.id === d.cue) : undefined;
        out.push({ at: i.at, what: c?.name ?? l?.name ?? 'A machine' });
      }
    }
    return out.sort((a, b) => a.at - b.at);
  });
  const shotAhead = $derived.by(() => {
    if (!app.timeline.playing || app.sfxArmed || app.output !== 'live') return undefined;
    const next = machineMoments.find((m) => m.at > songAt);
    return next && next.at - songAt <= 90 ? next : undefined;
  });
  const songs = $derived(app.plain ? songsOf(app.plain) : []), cur = $derived(app.plain ? songIndex(app.plain) : 0);
  // (a song whose music isn't on this device, R33-2: marked in the set and on the song's chip)
  const noMusic = (s: (typeof songs)[number], i: number) => {
    if (i === cur) return !!app.timeline.missing && !!s.audio;
    const k = app.timeline.stored;
    return !!k && !!s.audio && !s.audio.catalog && (!s.audio.store || !k.has(s.audio.store));
  };
  const curNoMusic = $derived(!!app.timeline.missing && !!app.show.timeline?.audio && app.timeline.soundHere && !app.timeline.silentAllowed);
  function setMenu(e: MouseEvent) {
    ui.openMenu(e, [{ heading: 'The set: its first look comes on, Play starts it' },
      ...songs.map((s, i) => ({ label: `${i + 1}. ${songName(s, i)}${i === cur ? ' (up now)' : s.skip ? ' (not tonight)' : ''}${noMusic(s, i) ? ' · no music here' : ''}`, icon: i === cur ? 'check' : 'music', run: async () => {
        if (app.timeline.playing && !(await ui.confirm('Another song?', `"${songName(songs[cur], cur)}" is playing. It stops, and "${songName(s, i)}" is up.`, 'Stop it', false))) return;
        app.pickSong(i);
        ui.toast(`Up: ${songName(s, i)}. Its first look is on; Play starts it.`, 3000);
      } }))]);
  }
  // (fog machines on: read while the view is shown)
  const hazing = $derived(shown ? app.hazing : untrack(() => app.hazing));
  const hazeOnly = $derived(hazing.every((id) => app.modeOf(id)?.channels.some((c) => c.attr === 'haze')));   // hazers: say haze
  // the timetable's next change, looked at twice a minute
  let nowMs = $state(Date.now());
  $effect(() => { const t = setInterval(() => (nowMs = Date.now()), 5000); return () => clearInterval(t); });
  // (paused: the first after the pause; off: none, the chip says it's off)
  const schedOff = $derived(!!app.show.settings.scheduleOff && !!app.show.settings.schedule?.length);
  const pausedTill = $derived((void nowMs, app.schedulePausedUntil));
  const upcoming = $derived(app.show.settings.schedule?.length && !schedOff ? nextUp(app.show.settings.schedule, new Date(Math.max(nowMs, pausedTill)), app.place) : undefined);
  // The screen-awake request didn't hold (R42-4): a quiet chip, a tap says what to do about it
  const kind = kindOf();
  const fixIt = kind === 'apple' ? 'turn off auto-lock: Settings, Display & Brightness, Auto-Lock, Never. Keep it plugged in'
    : kind === 'android' ? 'turn off auto-lock: Settings, Display, Screen timeout, the longest. Keep it plugged in'
    : 'set the screen and sleep to Never in the power settings, and keep it plugged in';
  function awakeSaid() {
    const why = ui.awakeFailed === 'none' ? "This browser can't keep the screen awake" : 'The browser said no to keeping the screen awake (battery saver or Low Power Mode?)';
    ui.toast(`${why}: the screen may ${kind === 'desktop' ? 'sleep' : 'lock'} during the show${kind === 'desktop' ? '' : ', and the lights stop with this page'}. For the show, ${fixIt}.`, 12000);
  }
  const upAt = $derived(upcoming ? `${String(upcoming.when.getHours()).padStart(2, '0')}:${String(upcoming.when.getMinutes()).padStart(2, '0')}` : '');
</script>

{#if app.output === 'blind' && app.bridges.length}
  <!-- blind: said here too (on a phone the top bar only has a dot), one tap asks to go on stage -->
  <button class="chip nextup blind" onclick={() => void app.askOnStage()} title="Blind: you see it here, the lights don't get it. Click to send it to the stage.">
    <span class="bdot"></span>Blind{#if !narrow}: only here{/if}</button>
{/if}
{#if ui.awakeFailed}
  <!-- (on a phone just the sign, the bar has no room: its name says it) -->
  <button class="chip awake" data-testid="awake-failed" onclick={awakeSaid} aria-label={narrow ? `Screen may ${kind === 'desktop' ? 'sleep' : 'lock'}` : undefined} title="The screen may {kind === 'desktop' ? 'sleep' : 'lock'} during the show: click for what to do">
    <Icon name="warn" size={14} />{#if !narrow}{kind === 'desktop' ? 'Screen may sleep' : 'Screen may lock: turn off auto-lock'}{/if}</button>
{/if}
{#if shotAhead}
  <!-- a machine moment coming while they're safe -->
  <span class="chip nextup shot" title="It won't fire: the machines are safe. Hold Arm (top right) if it should.">
    <Icon name="warn" size={14} />{shotAhead.what} at {clockOf(shotAhead.at, false)} · safe</span>
{/if}
{#if app.fogCapped}
  <!-- the fog limit holds a machine at 0 (R41-5): a look, a fog timer or a button asked for more -->
  {@const d = dutyOf(app.show.settings.fogDuty)}
  <span class="chip nextup shot fogheld" role="status" title="The fog machines may fog {d ? `${d.on} s in any ${d.per / 60} min` : 'only so long'} (Find anything: Fog limit). Whatever asks for more, a look, a fog timer or a button, gets 0 on the wire until some of that time is free again.">
    <Icon name="warn" size={14} />Fog held: {narrow ? 'limit' : 'at its limit'}</span>
{/if}
{#if app.show.timeline?.items.length}
  <!-- the song show (Timeline): play and pause it from here too -->
  <button class="chip nextup song" class:on={app.timeline.playing} class:nomusic={curNoMusic} onclick={() => app.timeline.toggle()} aria-label={app.timeline.playing ? 'Pause the timeline' : `Play the timeline${curNoMusic ? ' (no music on this device)' : ''}`}
    title="The timeline: {app.timeline.playing ? 'pause' : 'play'} the song and what's on it{curNoMusic ? '. Its music is not on this device: Play asks first' : ''}">
    <Icon name={app.timeline.playing ? 'stop' : curNoMusic ? 'warn' : 'play'} size={14} />{clockOf(songAt, false)}{#if !narrow}<span class="faint">&nbsp;/ {clockOf(app.timeline.duration, false)}</span>{/if}</button>
{/if}
{#if app.tc.state}
  <!-- the song follows MIDI timecode (R40-4): where it is comes from the rig's timecode -->
  {@const s = app.tc.state}
  <span class="chip nextup clockf tcf" class:warn={s !== 'on' && s !== 'located'} role="status" data-tc={s}
    title={s === 'lost' ? 'The timecode stopped: the song stands where it was and goes on when the timecode comes back' : s === 'free' ? 'A gap in the timecode: the song runs on by itself for a second, then stops' : s === 'outside' ? (app.tc.why === 'before' ? 'The timecode is before the set starts (MIDI menu: Timecode start of the set)' : app.tc.why === 'between' ? 'The timecode is between two songs' : 'The timecode is past the last song') : 'The song goes where the playback rig\'s MIDI timecode says'}>
    <Icon name="clock" size={14} />TC {app.tc.shown}{#if s === 'lost'}&nbsp;· stopped{:else if s === 'free'}&nbsp;· freewheel{:else if s === 'outside'}&nbsp;· {app.tc.why === 'before' ? 'before the set' : app.tc.why === 'between' ? 'between songs' : 'after the set'}{/if}</span>
{/if}
{#if app.timeline.hold || app.timeline.relocking}
  <!-- a part held for a vamp (R40-7): a tap lets go -->
  {@const h = app.timeline.hold}
  <button class="chip nextup held" class:on={!!h} onclick={() => app.holdPart()} disabled={!h} aria-label={h ? `Let go of ${h.name || 'the part'}` : 'Going back to the song on the bar'}
    title={h ? (h.light ? 'The lights hold their look while the DAW goes on. Click to go back to the song on the next bar' : 'The part goes round until you let go. Click: on into the next part on the next bar') : 'The lights go back to the song on the next bar'}>
    <Icon name="loop" size={14} />{h ? `Holding ${h.name || clockOf(h.from, false)}${h.light ? ' · lights' : ''}` : 'Back on the bar'}</button>
{/if}
{#if app.timeline.follow && !app.tc.state}
  <!-- the song follows a MIDI clock (R40-1): where it is comes from the DAW's ticks -->
  {@const f = app.timeline.follow}
  <span class="chip nextup clockf" class:warn={f !== 'on'} role="status" data-follow={f}
    title={f === 'lost' ? 'The MIDI clock went quiet: the song waits where the clock left it and goes on with it when it comes back' : f === 'resynced' ? 'The song was somewhere else than the MIDI clock (a loop or a jump in the DAW): it jumped to where the clock is' : 'The song goes where the MIDI clock says, tick by tick: a tempo change, a loop or a stall in the DAW, the lights go with it'}>
    <Icon name="clock" size={14} />{f === 'lost' ? 'Clock lost: waiting' : f === 'resynced' ? 'Re-synced to the clock' : narrow ? 'Clock' : 'Following the clock'}</span>
{/if}
{#if app.recPresses && app.show.timeline}
  <!-- presses go onto the timeline while it plays (R49-1: with no song it runs on its own clock and
       grows with the set): how long and how many, a tap stops it -->
  {@const rec = app.timeline.playing && app.takes.on}
  <button class="chip nextup recp" class:on={app.timeline.playing} onclick={() => app.stopRecording()} aria-label="Stop recording presses"
    title="Rec presses is on: the looks, flashes, Blackout, faders and the tempo you press go onto the timeline where you pressed them. One Ctrl+Z takes the whole take back; on the Timeline a press picked and Del removes just that one. Click to stop.">
    <span class="rdot"></span>{#if rec}Recording presses <span class="rect">{clockOf(Math.max(0, app.timeline.position - app.takes.from), false)}{#if !narrow} · {app.takes.count} press{app.takes.count === 1 ? '' : 'es'}{/if}</span>{:else if app.timeline.playing}Recording presses{:else}Rec presses: play the song{/if}</button>
{:else if !narrow && !pointer.coarse && !app.locked && !app.playOnly && !app.guest.on}
  <!-- Record what I press (R49-1): onto the song, or with no song onto a timeline of its own (small:
       the bar keeps its height; a phone or a touch screen has it in the page's ⋯, big enough for a finger) -->
  <button class="chip nextup recgo" onclick={() => app.recordSet()} aria-label="Record the set"
    title="Record what you press from now on: looks, flashes, Blackout, faders and the tempo land on the timeline where you pressed them. On the song while it plays; with no song of its own the timeline runs on the app's clock and grows as long as the set (DJ or Spotify music, a band). Replay it later from the Timeline.">
    <span class="rdot"></span>Record</button>
{/if}
{#if songs.length > 1}
  <!-- the set: which song is up, and any other one a tap away (Next song only goes forward) -->
  <button class="chip nextup set" onclick={setMenu} aria-haspopup="menu" title="The set list: pick the song that's up"><Icon name="note" size={14} />{cur + 1}/{songs.length}{#if !narrow}&nbsp;{songName(songs[cur], cur)}{/if}</button>
{/if}
{#if app.timeline.playing && app.timeline.noSound}
  <!-- playing, but nothing comes out (a speaker slow to wake, a call, the screen locked): one tap asks for the sound again (R33-3) -->
  <button class="chip nextup nosound" onclick={() => app.timeline.soundOn()} title="The song plays, the lights follow it, but no sound comes out of this device. Tap to bring the sound back">
    <Icon name="warn" size={14} />No sound: tap for Sound on</button>
{/if}
{#if app.show.timeline}
  <!-- the band plays live: no sound out of this device (the song's clock runs on) -->
  <button class="chip nextup sound" class:off={!app.timeline.soundHere} aria-pressed={app.timeline.soundHere} onclick={onsound}
    title={app.timeline.soundHere ? "The song plays out of this device. Click for no sound here (the band plays live): the song's clock runs on" : 'No sound here: the song runs silently (a video of the 3D stage still gets it). Click for sound here'}>
    <Icon name="music" size={14} /><span class:sr-only={narrow}>Sound here</span></button>
{/if}
{#if fresh.length && !app.editPage}
  <!-- the page is behind the show (a look or an effect made since): said, one tap adds them -->
  <button class="chip nextup fresh" onclick={onaddnew} title="New in the show since this page was made: {freshNames}. Click to add them here (Undo takes them back)">
    <Icon name="plus" size={14} />{narrow ? fresh.length : `${fresh.length} new in the show`}</button>
{/if}
{#if schedOff || pausedTill}
  <!-- the timetable switched off or paused (a party tonight): said, so nobody wonders why 18:00 didn't come -->
  <button class="chip nextup paused" onclick={() => (ui.modal = 'schedule')} oncontextmenu={(e) => { e.preventDefault(); if (!app.locked) ui.openMenu(e, pauseItems()); }}
    title={schedOff ? 'The timetable is off (right-click to switch it on)' : `The timetable is paused until ${hhmm(pausedTill)} (right-click to play it again)`}>
    <Icon name="clock" size={14} />{schedOff ? 'Timetable off' : `Paused till ${hhmm(pausedTill)}`}</button>
{:else if upcoming}
  <!-- the timetable's next change, said in clock time (a bar's 21:00, not "14400 s") -->
  <button class="chip nextup" onclick={() => (ui.modal = 'schedule')} oncontextmenu={(e) => { e.preventDefault(); if (!app.locked) ui.openMenu(e, pauseItems()); }} title="The timetable, next: {upAt}{upcoming.entry.sun ? ` (${upcoming.entry.sun === 'set' ? 'sunset' : 'sunrise'})` : ''} {actionText(app.show, upcoming.entry.do)} (right-click to pause it)">
    <Icon name="clock" size={14} />{#if app.cdShown?.id === upcoming.entry.id}<!-- (the last minute in seconds, R61-1) --><span class="cdn">{#if !narrow}{actionShort(app.show, upcoming.entry.do)} · {/if}{app.cdShown.said}</span>{:else if narrow}{upAt}{:else}{actionShort(app.show, upcoming.entry.do)} · {inWords(upcoming.when, new Date(nowMs)).replace(/^at /, '')}{/if}</button>
{/if}
{#if strobes && !narrow}
  {@const said = strobeLim >= 1 ? 'no limit' : strobeLim <= 0 ? 'none' : `≤ ${+(strobeLim * 20).toFixed(1)}/s`}
  {#if app.locked || app.playOnly}<span class="chip nextup strobelim" class:open={strobeLim >= 1} role="status" title="Strobe limit: {strobeHzSaid(app.show.settings.strobeMax)}">Strobe {said}</span>
  {:else}<button class="chip nextup strobelim" class:open={strobeLim >= 1} onclick={() => void askStrobeMax()} aria-label="Strobe limit: {strobeHzSaid(app.show.settings.strobeMax)}. Change it"
    title="No light flashes faster than this, whatever the Drop, a strobe flash or an effect asks ({strobeHzSaid(app.show.settings.strobeMax)}; every show starts at 3 a second, photosensitivity guidance). Click to change it">Strobe {said}</button>{/if}
{/if}
{#if hazing.length}
  <span class="chip haze" title="A fog or haze machine is running from a cue">
    <Icon name="fog" size={14} />{#if !narrow}<span>{hazing.length > 1 ? `${hazing.length} fog machines on` : hazeOnly ? 'Haze on' : 'Fog on'}</span>{/if}
    <button class="stop" onclick={() => { app.stopHaze(); ui.toast(`${hazeOnly ? 'Haze' : 'Fog'} stopped until the next cue that fogs.`, 4000); }}
      aria-label={hazeOnly ? 'Stop the haze' : 'Stop the fog'}>Stop</button></span>
{/if}

<style>
  .chip.haze, .chip.nextup, .chip.awake { font-size: .85rem; min-height: 29px; padding: .2rem .7rem; border-radius: 999px; display: inline-flex; gap: .35rem; align-items: center; background: none; }
  .chip.haze { border: 1px solid var(--orange); color: var(--orange); padding-right: .25rem; }
  .chip.haze .stop { min-height: 0; padding: .1rem .55rem; border-radius: 999px; border: 0; border-left: 1px solid #ffaa1c66; background: #ffaa1c1f; color: var(--orange); font-weight: 650; font-size: .8rem; }
  .chip.nextup { border: 1px solid var(--line2); color: var(--muted); }
  .chip.nextup.paused { border-style: dashed; }
  .chip.nextup.recp { color: var(--hot-ink, #ff6b6b); border-color: #ff6b6b66; } .rdot { width: .55rem; height: .55rem; border-radius: 50%; background: #ff6b6b; display: inline-block; margin-right: .3rem; }
  .chip.nextup.recp.on .rdot { animation: recblink 1s steps(2) infinite; } @keyframes recblink { 50% { opacity: .2; } }
  .chip.nextup.recp .rect { font-variant-numeric: tabular-nums; }
  .chip.nextup.recgo { min-height: 0; padding: .05rem .55rem; font-size: .8rem; align-self: center; }
  .chip.nextup.recgo .rdot { background: #ff6b6b99; }
  .chip.nextup.song { font-variant-numeric: tabular-nums; } .chip.nextup.song.on { color: var(--green); border-color: #45d85c66; }
  /* (its own class, not nextup: "what comes next" is the timetable's and the song's chip) */
  .chip.awake { border: 1px solid color-mix(in srgb, var(--orange) 45%, transparent); color: var(--orange); }
  .chip.nextup.nosound { color: var(--orange); border-color: var(--orange); font-weight: 650; }
  .chip.nextup.song.nomusic { color: var(--orange); border-color: color-mix(in srgb, var(--orange) 45%, transparent); }
  .chip.nextup.sound[aria-pressed='true'] { color: var(--text); }
  .chip.nextup.sound.off { border-style: dashed; text-decoration: line-through; }
  .chip.nextup.strobelim.open { color: var(--orange); border-color: color-mix(in srgb, var(--orange) 45%, transparent); }
  .chip.nextup.fresh { color: var(--accent); border-color: color-mix(in srgb, var(--accent) 45%, transparent); }
  .chip.nextup.blind { color: var(--blue-ink, #9fc0ff); border-color: #6aa2ff66; }
  .chip.nextup.clockf { color: var(--green); border-color: #45d85c66; } .chip.nextup.clockf.warn { color: var(--orange); border-color: color-mix(in srgb, var(--orange) 45%, transparent); }
  .chip.nextup.held { color: #f5a623; border-color: #f5a62366; } .chip.nextup.held:disabled { opacity: .8; }
  .chip.nextup.tcf, .cdn { font-variant-numeric: tabular-nums; }
  .chip.nextup.shot { color: var(--orange); border-color: color-mix(in srgb, var(--orange) 45%, transparent); }
  .bdot { width: .55rem; height: .55rem; border-radius: 50%; background: #5b6676; box-shadow: inset 0 0 0 1px #0006; }
  @media (pointer: coarse) { .chip.haze, .chip.nextup, .chip.awake { min-height: 38px; } .chip.haze { padding-top: 0; padding-bottom: 0; } .chip.haze .stop { min-height: 38px; padding: .2rem .9rem; } }
  @media (pointer: coarse) { .chip.sound { min-height: 36px; } }
</style>
