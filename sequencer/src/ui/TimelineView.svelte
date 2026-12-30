<script lang="ts">
  // The timeline: a song (a file you drop in, or a demo song) and what happens on it. Drag a cue,
  // an effect or a moment (confetti, flames, a strobe hit...) from the left onto the tracks, or tap
  // it to put it at the playhead; drag what's placed to move it (it snaps to the beat), the end of
  // an effect bar to make it longer. Play runs the show on the song's clock, in Live and 3D too.
  // The show can start before the song (an intro, the walk-on) and go on after it (the cheer, the
  // house lights): those spans sit left and right of the song on the ruler, shaded and named; the
  // song's parts and beat grid only over the song. The crowd's sound has a track of its own.
  import { onDestroy, setContext, untrack } from 'svelte';
  import Icon from './Icon.svelte';
  import Help from './Help.svelte';
  import TimelineSongPicker from './TimelineSongPicker.svelte';
  import TimelinePalette from './TimelinePalette.svelte';
  import TimelineSetList from './TimelineSetList.svelte';
  import { burstLabel, crowdLabel, DT, type Chip } from './timeline/chips';
  import { Songs } from './timeline/songs.svelte';
  import StageView from './StageView.svelte';
  import { app, newId } from '../app.svelte';
  import { ui, dialogOpen, asPercent, spaceIsGo } from './ui.svelte';
  import { lightIt, litWay } from './lightIt';
  import { cueNumber } from '../model/cuenum';
  import { isFogTimer } from '../model/library';
  import { isMachineList } from '../content/busking';
  import { cueMarkOf, listMarkOf, MARK_SHORT } from './risk';
  import TimelineCurves from './TimelineCurves.svelte';
  import TimelineLengths from './TimelineLengths.svelte';
  import TimelineLevel from './TimelineLevel.svelte';
  import { CURVE_KNOBS } from '../model/timeline';
  import { LIVE_KNOBS } from '../engine/knobs';
  import { addSong, removeSong, AROUND_MAX, CHEER_MAX, clockOf, songIndex, songName, songsOf, spanOf, type CrowdAction, type CrowdItem, type TimelineAction, type TimelineItem, type TimelineSection } from '../model/timeline';
  import { sectionStarts } from '../timeline/beat';
  import { CATALOG } from '../timeline/catalog';
  import { progressSaid } from '../timeline/songPicker';
  import { gridOfSong, peaksPath as wavePath } from '../timeline/ruler';
  import { wavePathOf } from '../timeline/peaks';
  import { beatLenAt, bpmAt, fadeOfItem, saneBpm, snapSong, stepBeats } from '../model/tempomap';
  import { clockFine, parseWhen } from '../timeline/when';
  import { cueFade } from '../engine/player';
  import { SNAPS } from '../store/kept';
  import TimelineSync from './TimelineSync.svelte';
  import { creditOf } from '../timeline/download';
  import type { SongAnalysis } from '../timeline/analyze';
  import { SURE } from '../timeline/analyzeRate';
  import { analyzeAudio } from '../timeline/songAnalysis';
  import { findMusic } from './findMusic';
  import { missingText } from '../timeline/missing';
  import PyroPick from './PyroPick.svelte';
  import { shotsSaid, LEAD_S } from '../model/pyro';

  const P = app.timeline;
  // App.svelte keeps this view while another is shown. Hidden, it rests: the stage isn't drawn
  // (the 3D one hands its world on), the tracks don't follow the playhead (hidden they measure 0
  // wide: the last width is kept, so the scale and the scroll are as they were when it's back),
  // the keys are the shown view's.
  const shown = $derived(app.view === 'timeline');
  setContext('view-shown', () => app.view === 'timeline');
  // where the playhead is drawn: hidden, it holds still (no update every frame for nobody)
  const at = $derived.by(() => (shown ? P.position : untrack(() => P.position)));
  // A first visit draws the frame (the song, the transport, the ruler) at once, the cues to place
  // and what's on the tracks a moment later, in a task of their own once the frame is on screen
  let built = $state(false);
  $effect(() => { const id = requestAnimationFrame(() => setTimeout(() => (built = true))); return () => cancelAnimationFrame(id); });
  // (the song made ready when the view is built and when another one comes in; untracked: what
  // prepare reads made it run again on every play, pause and edit of the time around the song)
  $effect(() => { void app.show.timeline?.audio?.store; void app.show.timeline?.demo; untrack(() => void P.prepare()); });

  const tl = $derived(app.show.timeline);
  const songLen = $derived(tl?.duration ?? 0);                                  // (what the player says too)
  // A song file in which no steady beat was found has no tempo (R33-7): its grid and Snap go by
  // time, never the show's 120 BPM, and it says so. Anything else without a tempo of its own (an
  // empty timeline, a file from before) is on the show's.
  const noBeat = $derived(!!tl?.audio && !saneBpm(tl.bpm));
  const song = $derived(tl && !noBeat && !saneBpm(tl.bpm) ? { ...tl, bpm: app.show.settings.bpm } : tl);
  // a beat and a bar where the playhead is (each part at its own tempo; no beat: half a second, 2 s)
  const beatHere = $derived(beatLenAt(song, P.position) || 0.5);
  const barS = $derived(beatHere * 4);
  // (a take still recording: its presses are drawn on the track as they come, before they're in the show, R49-6)
  const items = $derived.by(() => { const its = tl?.items ?? []; return app.takes.on && app.takes.count ? [...its, ...app.takes.items] : its; });
  const crowd = $derived(tl?.crowd ?? []);
  // the show's span on the song's clock: from the start of the time before the song to the end of
  // the time after it (the song itself is 0 to its length)
  const span = $derived(spanOf(tl ? { duration: tl.duration, lead: tl.lead, tail: tl.tail } : { duration: 240 }));
  // (not the fog timers, nor the machines' own shot lists: those are buttons, not looks)
  const lists = $derived(app.show.cueLists.filter((l) => !isFogTimer(l) && !isMachineList(l, app.isMachineFx)));
  // one lane per list that's on the timeline or could be, then effects, then moments
  // A track opened (the ▸ by its name) shows what's on it in more detail, a thinner row each: the
  // Effects track a row for each knob its effects have (their values over the bars), a list's track
  // its level over the song, the Moments track how long each one lasts
  let opened = $state<Record<string, boolean>>({});
  const fxBars = $derived(items.filter((i) => i.lane === 'fx' && i.len !== undefined && i.do.do === 'effect' && i.do.on));
  const fxKnobs = $derived(CURVE_KNOBS.filter((k) => fxBars.some((i) => { const e = app.show.effects.find((x) => x.id === (i.do as { effect: string }).effect); return !!e && (LIVE_KNOBS[e.kind] ?? CURVE_KNOBS).includes(k as never); })));
  const moments = $derived(items.filter((i) => i.lane === 'special' && i.do.do === 'burst'));
  const rowsOf = (id: string): string[] => (id === 'fx' ? (fxBars.length ? fxKnobs : []) : id.startsWith('list:') ? ['level'] : id === 'special' && moments.length ? ['how long'] : []);
  const OPENER: Record<string, { label: string; tip: string }> = {
    fx: { label: "the effects' knobs", tip: "The effects' knobs over time: speed, size and the rest, as lines and curves under the bars" },
    special: { label: "the moments' lengths", tip: 'How long each moment lasts: drag the end of its bar' },
  };
  const openerOf = (ln: { id: string; name: string }) => OPENER[ln.id] ?? { label: `the level of ${ln.name}`, tip: `The level of ${ln.name} over the song: put points on the line to bring it down and up (it scales the list's fader)` };
  const lanes = $derived([...lists.map((l) => ({ id: `list:${l.id}`, name: l.name, color: l.color ?? '#45d85c' })),
    { id: 'fx', name: 'Effects', color: '#ffaa1c' }, { id: 'crowd', name: 'Crowd', color: '#7fc8ff' }, { id: 'special', name: 'Moments', color: '#f33abc' },
    // (a take's faders and tempo get tracks of their own, only when it has some, R49-2)
    ...(items.some((i) => i.lane === 'faders') ? [{ id: 'faders', name: 'Faders', color: '#b38cff' }] : []),
    ...(items.some((i) => i.lane === 'tempo') ? [{ id: 'tempo', name: 'Tempo', color: '#9ad0ff' }] : [])]);

  // ---- scale and scrolling
  let tracks = $state<HTMLDivElement>();
  let width = $state(800);
  let pps = $state(0);                       // pixels a second (0: fit the song)
  // what the view shows: the song with its time around it, and anything placed further out (a
  // shorter song put in afterwards leaves cues after its end: Fit still shows them)
  const shownTo = $derived(Math.max(span.to, ...(tl?.items ?? []).map((i) => i.at + (i.len ?? 0) + 1)));
  // (32 px kept at the end: a thing placed at the very end still shows a bit of its name)
  // (a phone: never under 6 px a second, R33-11. A 4 minute piece fitted into 250 px was a second a
  // pixel, a finger landed seconds off: it scrolls instead)
  const fit = $derived(Math.max(width < 500 ? 6 : 2, (width - 40) / Math.max(10, shownTo - span.from)));
  // Another song, shorter than where things were placed: say so, and offer to bring them in (they'd
  // never fire: the show's ending, its "all off", would be lost after the song)
  let lastDur = -1, lastShow = '';
  $effect(() => {
    const d = tl?.duration ?? 0, show = app.showId;
    if (show === lastShow && lastDur > 0 && d > 0 && d < lastDur && tl) {
      const end = d + (tl.tail ?? 0), past = tl.items.filter((i) => i.at > end);
      if (past.length) ui.toast(`${past.length} thing${past.length === 1 ? ' is' : 's are'} placed after the end of this song (${clockOf(end, false)}): ${past.length === 1 ? 'it' : 'they'} won't play`, 10000, {
        label: 'Move them to the end', run: () => {
          app.checkpoint();
          const last = Math.max(...past.map((i) => i.at + (i.len ?? 0))), by = Math.max(0, end - 0.5) - last;
          for (const i of past) i.at = Math.max(0, i.at + by);
          app.markDirty(0);
        } });
    }
    lastDur = d; lastShow = show;
  });
  const scale = $derived(pps || fit);
  // (the ruler starts where the show does: before the song's 0 when there's time before it)
  const x = (t: number) => (t - span.from) * scale;
  const inSpan = (t: number) => Math.max(span.from, Math.min(span.to, t));
  const tAt = (clientX: number) => { const r = tracks!.getBoundingClientRect(); return inSpan((clientX - r.left + tracks!.scrollLeft) / scale + span.from); };
  // Snap, kept per song in this browser (R33-7): a song without a beat starts on time (a tenth of a
  // second), never on a beat grid it hasn't got
  type SnapTo = 'bar' | 'beat' | 'sec' | 'off';
  const songKey = $derived(tl ? tl.audio?.store ?? (tl.demo ? 'demo' : tl.id ?? songName(tl)) : '');
  let snapPick = $state<SnapTo | null>(null);
  let snapFor = '';
  $effect.pre(() => { const k = songKey; if (k !== snapFor) { snapFor = k; const v = SNAPS.get()[k]; snapPick = v === 'bar' || v === 'beat' || v === 'sec' || v === 'off' ? v : null; } });
  const snapTo = $derived<SnapTo>(snapPick === null ? (noBeat ? 'sec' : 'beat') : noBeat && (snapPick === 'bar' || snapPick === 'beat') ? 'sec' : snapPick);
  function setSnap(v: SnapTo) {
    snapPick = v;
    if (!songKey) return;
    const all = { ...SNAPS.get(), [songKey]: v }, keys = Object.keys(all);
    // (the last 300 songs: a school's whole year is a few dozen)
    for (const k of keys.slice(0, Math.max(0, keys.length - 300))) delete all[k];
    SNAPS.set(all);
  }
  const sn = (t: number, free = false) => {
    const song = songLen;
    if (free || snapTo === 'off') return inSpan(Math.round(t * 20) / 20);
    // the song's start and end close by (8 px) win, then a part of the song: cues land right on
    // the chorus, the drop...
    for (const edge of [0, song]) if ((span.from < 0 || span.to > song) && Math.abs(edge - t) * scale < 8) return edge;
    // (before and after the song there's no beat: half seconds)
    if (t < 0 || t > song) return inSpan(Math.round(t * 2) / 2);
    const near = sections.find((s) => Math.abs(s.at - t) * scale < 8);
    if (near) return near.at;
    if (snapTo === 'sec') return Math.min(song, Math.max(0, Math.round(t * 10) / 10));
    return Math.min(song, snapSong(snapTl, t, snapTo === 'bar' ? 4 : 1));
  };
  // (the grid Snap goes by: the song's tempo (each part's), none for a song without a beat)
  const snapTl = $derived(noBeat ? undefined : song);
  // the grid: bars (and beats when there's room), through the song's tempo changes; a song without a
  // beat: seconds
  const grid = $derived(gridOfSong(snapTl, songLen, scale));
  // the song's parts: the demo beat's own, the ones a demo song came with, the ones found in a song
  // file of your own, or set by hand
  const sections = $derived.by((): { name: string; at: number; end: number; energy?: number; bpm?: number }[] => {
    if (!tl) return [];
    if (tl.demo && !tl.audio && !tl.sections?.length) return sectionStarts();
    const s = tl.sections ?? [], d = songLen;
    return s.map((x, i) => ({ name: x.name, at: x.at, end: Math.max(x.at, s[i + 1]?.at ?? d), energy: x.energy, ...(saneBpm(x.bpm) ? { bpm: x.bpm } : {}) }));
  });
  // (zoomed right in, a hit can be put on to the hundredth: 2000 px a second, R33-6)
  const MAX_PPS = 2000;
  function zoom(f: number, at?: number) {
    const anchor = at ?? (tracks ? tracks.scrollLeft + tracks.clientWidth / 2 : 0), t = anchor / scale;
    pps = Math.max(2, Math.min(MAX_PPS, scale * f));
    queueMicrotask(() => { if (tracks) { tracks.scrollLeft = t * scale - (anchor - tracks.scrollLeft); viewLeft = tracks.scrollLeft; } });
  }
  // the time before and after the song (seconds): what's placed there can't be cut off by it.
  // Hands back what it is now (the field shows that).
  function setAround(k: 'lead' | 'tail', v: number): number {
    const T = app.timeline.ensure(), song = T.duration;
    let s = Math.round(Math.max(0, Math.min(AROUND_MAX, Number.isFinite(v) ? v : 0)));
    const at = [...T.items.map((i) => i.at + (k === 'tail' ? i.len ?? 0 : 0)), ...(T.crowd ?? []).map((i) => i.at + (k === 'tail' ? i.len ?? 0 : 0))];
    const need = k === 'lead' ? Math.ceil(Math.max(0, ...at.map((a) => -a))) : Math.ceil(Math.max(0, ...at.map((a) => a - song)));
    if (s < need) { ui.toast(`Something is placed ${k === 'lead' ? `${need} s before the song` : `${need} s after it`}: move it or remove it first`, 4500); s = need; }
    if (s === (T[k] ?? 0)) return s;
    app.checkpoint();
    if (s) T[k] = s; else delete T[k];
    if (k === 'lead' && !P.playing && P.position < -s) P.seek(-s);
    if (k === 'tail' && !P.playing && P.position > song + s) P.seek(song + s);
    app.markDirty(0);
    return s;
  }
  // The wheel zooms, round the pointer (a trackpad's pinch too, gently); sideways (Shift, or a
  // trackpad swiped across) it scrolls, as the browser does it
  function wheel(e: WheelEvent) {
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || !e.deltaY) return;
    e.preventDefault();
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoom(Math.exp(-Math.max(-300, Math.min(300, px)) * 0.0022), e.clientX - tracks!.getBoundingClientRect().left + tracks!.scrollLeft);
  }
  // follow the playhead while it plays (from what's known: reading the scroll position each frame
  // would make the browser lay the page out again every frame)
  let scrolled = 0;
  // where the tracks are scrolled to, for the waveform drawn at the zoom's resolution (R33-6): only
  // the stretch in view and a screen either side, worked out again a screen further on
  let viewLeft = $state(0);
  const waveChunk = $derived(Math.floor(viewLeft / Math.max(200, width)));
  const wave = $derived.by(() => {
    const f = P.fine, d = P.duration || 0;
    if (!f || !d) return null;
    const w = Math.max(200, width), a = Math.max(0, (waveChunk - 1) * w / scale + span.from), b = Math.min(d, (waveChunk + 3) * w / scale + span.from);
    if (b <= a) return { left: 0, right: 0, path: '' };
    return { left: a, right: b, path: wavePathOf(f, a, b, scale) };
  });
  // ---- by finger (R33-11): two fingers pinch to zoom round them and pan the song; one finger on an
  // empty track scrolls along it (the lanes scroll up and down as ever)
  const fingers = new Map<number, { x: number; y: number }>();
  let pinch: { d: number; pps: number; mid: number; left: number } | null = null;
  let swipe: { id: number; x: number; left: number } | null = null;
  function fingerDown(e: PointerEvent) {
    if (e.pointerType !== 'touch' || !tracks) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) {
      // (the first finger's drag or scrub is dropped: two fingers are for the view)
      if (drag?.moved) { sortCrowd(); app.markDirty(0); }
      drag = null; swipe = null;
      if (scrubbing) { scrubbing = false; scrubEnd(); }
      const [a, b] = [...fingers.values()], r = tracks.getBoundingClientRect();
      pinch = { d: Math.max(20, Math.abs(a.x - b.x)), pps: scale, mid: (a.x + b.x) / 2 - r.left, left: tracks.scrollLeft };
      e.stopPropagation();
    } else if (fingers.size === 1 && !(e.target as Element).closest('.it, .playhead, .ruler, .sub')) {
      swipe = { id: e.pointerId, x: e.clientX, left: tracks.scrollLeft };
    }
  }
  function fingerMove(e: PointerEvent) {
    if (e.pointerType !== 'touch' || !tracks || !fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && fingers.size >= 2) {
      e.stopPropagation(); e.preventDefault();
      const [a, b] = [...fingers.values()], r = tracks.getBoundingClientRect(), mid = (a.x + b.x) / 2 - r.left;
      const k = Math.max(2, Math.min(MAX_PPS, pinch.pps * Math.max(20, Math.abs(a.x - b.x)) / pinch.d));
      // (the time that was under the fingers' middle stays under it, wherever they've moved)
      const t = (pinch.left + pinch.mid) / pinch.pps;
      pps = k;
      const left = Math.max(0, t * k - mid);
      queueMicrotask(() => { if (tracks) { tracks.scrollLeft = left; viewLeft = scrolled = tracks.scrollLeft; } });
    } else if (swipe && swipe.id === e.pointerId) {
      tracks.scrollLeft = swipe.left - (e.clientX - swipe.x);
    }
  }
  function fingerUp(e: PointerEvent) {
    if (e.pointerType !== 'touch') return;
    fingers.delete(e.pointerId);
    if (fingers.size < 2) pinch = null;
    if (swipe?.id === e.pointerId) swipe = null;
  }
  $effect(() => {
    if (!shown) return;
    const px = x(at);
    if (!P.playing || !tracks) return;
    if (px > scrolled + width - 60 || px < scrolled) { tracks.scrollLeft = scrolled = Math.max(0, px - 80); }
  });
  // the time before and after the song, on the ruler and behind the tracks
  const around = $derived.by(() => {
    const song = songLen, out: { cls: string; name: string; from: number; to: number }[] = [];
    if (span.from < 0) out.push({ cls: 'lead', name: 'Before the song', from: span.from, to: 0 });
    // (no song yet: there's no "after" it, the whole ruler said so)
    if (song > 0 && shownTo > song) out.push({ cls: 'tail', name: 'After the song', from: song, to: shownTo });
    return out;
  });

  // ---- what's on it
  const labelOf = (i: Placed) => {
    if (isCrowd(i)) return crowdLabel(i.do);
    const a = i.do;
    if (a.do === 'goto') { const l = app.show.cueLists.find((x) => x.id === a.list), k = l?.cues.findIndex((c) => c.id === a.cue) ?? -1; return l && k >= 0 ? `${cueNumber(l, k)}. ${l.cues[k].name}` : '(gone)'; }
    if (a.do === 'effect') return app.show.effects.find((e) => e.id === a.effect)?.name ?? '(gone)';
    if (a.do === 'burst') return burstLabel(a.attr);
    if (a.do === 'pyro') return `Pyro: ${shotsSaid(a.shots, (id) => app.pyro.name(id))}`;
    if (a.do === 'blackout') return a.on ? 'Blackout' : 'Blackout off';
    if (a.do === 'off') return 'Everything off';
    if (a.do === 'release') return 'Fade out';
    if (a.do === 'master') return `${app.show.cueLists.find((x) => x.id === a.list)?.name ?? 'List'} ${Math.round(a.level * 100)} %`;
    // (a take's hands, R49-2)
    if (a.do === 'fader') {
      const g = a.fader.startsWith('group:') ? app.show.groups.find((x) => x.id === a.fader.slice(6))?.name ?? '(gone)' : '';
      const name = a.fader === 'grand' ? 'Master' : a.fader === 'fxSpeed' ? 'FX speed' : a.fader === 'fxSize' ? 'FX size' : a.fader === 'haze' ? 'Haze' : g;
      const v = a.fader === 'fxSpeed' || a.fader === 'fxSize' ? `x${+a.v.toFixed(2)}` : `${Math.round(a.v * 100)} %`;
      return `${name} ${v}${a.fade ? ` over ${+a.fade.toFixed(1)} s` : ''}`;
    }
    if (a.do === 'flash') return a.group ? `Flash ${app.show.groups.find((x) => x.id === a.group)?.name ?? '(gone)'}` : a.list ? `Flash ${app.show.cueLists.find((x) => x.id === a.list)?.name ?? '(gone)'}` : 'Strobe';
    if (a.do === 'tempo') return `${+a.bpm.toFixed(1)} BPM`;
    return a.do;
  };
  let sel = $state<string | null>(null);
  function place(a: TimelineAction, at: number, lane: string, len?: number) {
    const t = app.timeline.ensure();
    app.checkpoint();
    const sp = spanOf(t), at2 = Math.max(sp.from, Math.min(sp.to, at));
    // (an effect bar ends by the end of the show: it would never be switched off after it)
    const it: TimelineItem = { id: newId('t'), at: at2, lane, do: a, ...(len ? { len: Math.max(0.5, Math.min(len, sp.to - at2)) } : {}) };
    t.items = [...t.items, it];
    if (!app.show.timeline!.audio && !app.show.timeline!.demo && at2 <= t.duration) t.duration = Math.max(t.duration, at2 + 16);
    sel = it.id;
    app.markDirty(0);
  }
  // a crowd moment (its own track: the crowd's sound, model/timeline.ts)
  function placeCrowd(a: CrowdAction, at: number, len: number) {
    const t = app.timeline.ensure();
    app.checkpoint();
    const sp = spanOf(t), at2 = Math.max(sp.from, Math.min(sp.to, at));
    const it: CrowdItem = { id: newId('c'), at: at2, do: { ...a }, len: Math.max(a.do === 'cheer' ? 0.5 : 0, Math.min(len, a.do === 'cheer' ? CHEER_MAX : 60)) };
    t.crowd = [...(t.crowd ?? []), it].sort((x, y) => x.at - y.at);
    sel = it.id;
    app.markDirty(0);
  }
  // a palette chip dropped or tapped onto the tracks (timeline/chips.ts says what each is)
  function chipAt(c: Chip, at: number) {
    const bar = barS;
    if (c.kind === 'cue') place({ do: 'goto', list: c.list, cue: c.cue }, at, `list:${c.list}`);
    // (an effect runs to the end of the part of the song it lands in, the chorus it's for, not a
    // fixed 8 bars that stopped short of it; a song without parts: 8 bars)
    else if (c.kind === 'fx') {
      const part = sections.find((x) => x.at <= at + 0.05 && at < x.end - 0.05);
      place({ do: 'effect', effect: c.effect, on: true }, at, 'fx', part && part.end - at > 0.5 ? part.end - at : bar * 8);
    }
    else if (c.kind === 'burst') place({ do: 'burst', attr: c.attr, seconds: c.s }, at, 'special');
    else if (c.kind === 'crowd') placeCrowd(c.a, at, c.len);
    else place(c.a, at, 'special');
  }
  // A tap on a chip: at the playhead, or, when its lane already has something there (the last tap),
  // a bar after it, so taps in a row go one after the other instead of on top of each other
  function tapChip(c: Chip) {
    const bar = barS, lane = c.kind === 'cue' ? `list:${c.list}` : c.kind === 'fx' ? 'fx' : c.kind === 'crowd' ? null : 'special';
    const taken = (t: number) => (lane === null ? (tl?.crowd ?? []).some((i) => Math.abs(i.at - t) < 0.05) : (tl?.items ?? []).some((i) => i.lane === lane && Math.abs(i.at - t) < 0.05));
    let at = sn(P.position);
    for (let k = 0; k < 64 && taken(at); k++) at = sn(at + bar);
    chipAt(c, at);
  }
  // anything on the tracks (a crowd moment has no lane of its own in the file: it's the crowd's)
  type Placed = TimelineItem | (CrowdItem & { lane?: undefined });
  const placed = (id: string): Placed | undefined => tl?.items.find((i) => i.id === id) ?? tl?.crowd?.find((i) => i.id === id);
  const isCrowd = (it: Placed): it is CrowdItem => it.do.do === 'crowd' || it.do.do === 'cheer';
  let dropAt = $state<number | null>(null);
  function over(e: DragEvent) { if (e.dataTransfer?.types.includes(DT) || e.dataTransfer?.types.includes('Files')) { e.preventDefault(); dropAt = sn(tAt(e.clientX), e.altKey); } }
  async function drop(e: DragEvent) {
    e.preventDefault();
    const at = sn(tAt(e.clientX), e.altKey); dropAt = null;
    const f = e.dataTransfer?.files?.[0];
    if (f && f.type.startsWith('audio/')) { await loadSong(f); return; }
    const raw = e.dataTransfer?.getData(DT);
    if (raw) chipAt(JSON.parse(raw) as Chip, at);
  }

  // how long a placed thing can be: a crowd change from an instant to a minute, a cheer up to
  // CHEER_MAX, anything else half a second or more; never past the end of the show
  function lenFor(it: Placed, len: number) {
    const crowdy = isCrowd(it), max = crowdy ? (it.do.do === 'cheer' ? CHEER_MAX : 60) : Infinity, least = crowdy && it.do.do !== 'cheer' ? 0 : 0.5;
    return Math.max(least, Math.min(max, span.to - it.at, len));
  }
  // (the crowd's track stays in time order)
  function sortCrowd() { if (tl?.crowd?.some((x, i, a) => i && x.at < a[i - 1].at)) tl.crowd = [...tl.crowd].sort((a, b) => a.at - b.at); }
  // dragging what's placed (and the end of an effect bar, a crowd change or a cheer)
  let drag: { id: string; dx: number; end: boolean; moved: boolean } | null = null;
  function itemDown(e: PointerEvent, it: Placed, end = false) {
    if (e.button !== 0) return;
    e.stopPropagation();
    sel = it.id;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag = { id: it.id, dx: tAt(e.clientX) - (end ? it.at + (it.len ?? 0) : it.at), end, moved: false };
  }
  function itemMove(e: PointerEvent) {
    if (!drag || !tl) return;
    const it = placed(drag.id);
    if (!it) return;
    if (!drag.moved) { app.checkpoint(); drag.moved = true; }
    const t = sn(tAt(e.clientX) - drag.dx, e.altKey);
    if (drag.end) it.len = lenFor(it, t - it.at);
    else { it.at = inSpan(t); if (it.len !== undefined) it.len = lenFor(it, it.len); }
  }
  // The keyboard's way to move one (there was none): arrows, a beat (with Shift a bar; a bar each
  // when it snaps to bars; half a second with snap off or outside the song, a tenth by time on a song
  // without a beat). Each part at its own tempo: a beat in the adagio is a slower one.
  // (with Alt, a bar's (or a crowd change's) end instead: longer or shorter by the same step)
  // Fine steps for a hit (R33-6): , and . move it 10 ms, with Shift a frame (1/40 s, the show's tick)
  function itemKey(e: KeyboardEvent, id: string) {
    if (!tl || e.ctrlKey || e.metaKey) return;
    if ((e.code === 'Comma' || e.code === 'Period') && !e.altKey) {
      e.preventDefault(); e.stopPropagation();
      nudge(id, (e.shiftKey ? FRAME : 0.01) * (e.code === 'Period' ? 1 : -1));
      return;
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const it = placed(id);
    if (!it || (e.altKey && it.len === undefined)) return;
    e.preventDefault(); e.stopPropagation();
    const dir = e.key === 'ArrowRight' ? 1 : -1;
    if (e.altKey) {
      const beat = beatLenAt(snapTl, it.at + it.len!) || 0.5;
      app.checkpoint();
      it.len = lenFor(it, Math.round((it.len! + beat * (snapTo === 'bar' || e.shiftKey ? 4 : 1) * dir) * 1000) / 1000);
      sortCrowd(); app.markDirty(0);
      return;
    }
    moveBy(id, 'beat', dir, e.shiftKey);
  }
  const FRAME = 1 / 40;
  // one step of a kind ('beat': a beat, or a bar with Shift or Snap to the bar; on the song's grid)
  function moveBy(id: string, kind: 'beat' | 'frame' | 'ms', dir: number, bar = false) {
    const it = placed(id);
    if (!it) return;
    if (kind !== 'beat') { nudge(id, (kind === 'frame' ? FRAME : 0.01) * dir); return; }
    const inSong = it.at >= 0 && it.at <= songLen && snapTo !== 'off';
    const to = !inSong ? it.at + 0.5 * dir : snapTo === 'sec' ? it.at + 0.1 * dir : stepBeats(snapTl, it.at, dir, snapTo === 'bar' || bar ? 4 : 1);
    putAt(it, to);
  }
  // a fine step, never snapped (the hit is where it is)
  function nudge(id: string, by: number) { const it = placed(id); if (it) putAt(it, it.at + by); }
  function putAt(it: Placed, to: number) {
    app.checkpoint();
    it.at = inSpan(Math.round(to * 1000) / 1000);
    if (it.len !== undefined) it.len = lenFor(it, it.len);
    sortCrowd();
    app.markDirty(0);
  }
  // A time typed for it (R33-6): 1:23.45, 83.45s, or bar.beat on a song with a beat
  async function typeAt(it: Placed) {
    const v = await ui.ask('Put it at', clockFine(it.at), { label: 'When', ok: 'Put it there', hint: snapTl ? '1:23.45 (minutes:seconds), 83.45s, or 17.3 for bar 17, beat 3' : '1:23.45 (minutes:seconds) or 83.45s',
      check: (x) => { const r = parseWhen(x, snapTl); return 'why' in r ? r.why || 'Type a time' : r.t < span.from - 1e-6 || r.t > span.to + 1e-6 ? `That's outside the show (${clockOf(span.from, false)} to ${clockOf(span.to, false)})` : ''; } });
    if (v === null) return;
    const r = parseWhen(v, snapTl);
    if ('t' in r && placed(it.id)) putAt(it, r.t);
  }
  function itemUp() {
    if (drag?.moved) { sortCrowd(); app.markDirty(0); }
    drag = null;
  }
  function remove(id: string) {
    if (!tl) return;
    app.checkpoint();
    tl.items = tl.items.filter((i) => i.id !== id);
    if (tl.crowd?.some((i) => i.id === id)) { const k = tl.crowd.filter((i) => i.id !== id); if (k.length) tl.crowd = k; else delete tl.crowd; }
    if (sel === id) sel = null;
    app.markDirty(0);
  }
  // a crowd moment louder or softer (a quarter at a time)
  function crowdLevel(it: CrowdItem, d: number) {
    app.checkpoint();
    it.do.level = Math.round(Math.max(0, Math.min(1, it.do.level + d)) * 100) / 100;
    app.markDirty(0);
  }
  // a cue here: its look worked on in Program, with the song standing where the cue comes
  function changeLook(it: TimelineItem) {
    if (it.do.do !== 'goto') return;
    const { list, cue } = it.do;
    // (the fade done: at the cue's own moment the stage still shows the look before)
    if (P.playing) P.toggle();
    jump(Math.min(it.at + (fadeOfItem(snapTl, it) ?? ownFade(it)) + 0.05, (stays.get(it.id) ?? Infinity) - 0.05));
    app.currentList = list; app.cueSel = [cue]; app.view = 'program';
    const c = app.show.cueLists.find((l) => l.id === list)?.cues.find((x) => x.id === cue);
    ui.toast(`"${c?.name ?? 'The look'}" is on stage: select lights, change them, then Update. It changes wherever the song plays it`, 9000, { label: 'Back to the song', run: () => (app.view = 'timeline') });
  }
  // how long it fades in here: the look's own time, or one for this spot (0: at once, on the drop),
  // in seconds or in counts at the song's tempo there ("over 8 counts", R33-8)
  const FADES = [0, 0.2, 0.4, 0.8, 1.5, 2, 3, 5, 8, 12];
  const COUNTS = [0, 1, 2, 4, 8, 16, 32];
  const cueOf = (it: TimelineItem) => { const a = it.do; return a.do === 'goto' ? app.show.cueLists.find((l) => l.id === a.list)?.cues.find((c) => c.id === a.cue) : undefined; };
  // (the look's own: a fade in beats is its seconds at the tempo where it's placed)
  const ownFade = (it: TimelineItem) => { const c = cueOf(it); return c ? cueFade(c, bpmAt(snapTl, it.at)) : 0; };
  const secs = (v: number) => `${Math.round(v * 10) / 10} s`;
  const countsSaid = (n: number, bpm: number | undefined) => `${n} count${n === 1 ? '' : 's'}${bpm ? ` (${secs((n * 60) / bpm)})` : ''}`;
  function fadeSaid(it: TimelineItem) {
    if (it.do.do !== 'goto') return '';
    const a = it.do, bpm = bpmAt(snapTl, it.at);
    if (a.fadeBeats !== undefined) return a.fadeBeats ? `${countsSaid(a.fadeBeats, bpm)} here` : 'at once';
    if (a.fade !== undefined) return a.fade ? `${a.fade} s here` : 'at once';
    const c = cueOf(it);
    return c?.fadeBeats !== undefined && bpm ? countsSaid(c.fadeBeats, bpm) : secs(ownFade(it));
  }
  function setFade(it: TimelineItem, d: number) {
    if (it.do.do !== 'goto') return;
    app.checkpoint();
    const now = fadeOfItem(snapTl, it) ?? ownFade(it);
    delete it.do.fadeBeats;
    if (!d) delete it.do.fade;
    else it.do.fade = d > 0 ? FADES.find((f) => f > now + 1e-6) ?? FADES[FADES.length - 1] : [...FADES].reverse().find((f) => f < now - 1e-6) ?? 0;
    app.markDirty(0);
  }
  // in counts: 1, 2, 4, 8, 16, 32 (0: at once); `fade` keeps the same in seconds at the tempo there
  function setCounts(it: TimelineItem, d: number) {
    const bpm = bpmAt(snapTl, it.at);
    if (it.do.do !== 'goto' || !bpm) return;
    app.checkpoint();
    const now = it.do.fadeBeats ?? ((fadeOfItem(snapTl, it) ?? ownFade(it)) * bpm) / 60;
    const n = d > 0 ? COUNTS.find((k) => k > now + 1e-6) ?? COUNTS[COUNTS.length - 1] : [...COUNTS].reverse().find((k) => k < now - 1e-6) ?? 0;
    if (n) { it.do.fadeBeats = n; it.do.fade = Math.round(((n * 60) / bpm) * 1000) / 1000; } else { delete it.do.fadeBeats; it.do.fade = 0; }
    app.markDirty(0);
  }
  const countsNow = (it: TimelineItem) => { const a = it.do, bpm = bpmAt(snapTl, it.at); if (a.do !== 'goto' || !bpm) return ''; const n = a.fadeBeats ?? Math.round(((fadeOfItem(snapTl, it) ?? ownFade(it)) * bpm) / 60 * 10) / 10; return a.fadeBeats !== undefined ? fadeSaid(it) : `≈ ${countsSaid(n, undefined)}`; };
  // until when each look stays: to the list's next one (drawn under the cues: between two of them it
  // looked as if nothing was on)
  const stays = $derived.by(() => {
    const out = new Map<string, number>(), next = new Map<string, number>(), its = tl?.items ?? [];
    for (const i of [...its].sort((a, b) => b.at - a.at)) {
      if (i.do.do === 'off') { for (const l of lists) next.set(l.id, i.at); continue; }
      if (i.do.do !== 'goto' && i.do.do !== 'release') continue;
      if (i.do.do === 'goto') out.set(i.id, next.get(i.do.list) ?? shownTo);
      next.set(i.do.list, i.at);
    }
    return out;
  });
  function itemMenu(e: MouseEvent, it: Placed) {
    e.preventDefault(); sel = it.id;
    const goto = !isCrowd(it) && it.do.do === 'goto', ti = it as TimelineItem;
    const beat = snapTo === 'sec' || snapTo === 'off' || it.at < 0 || it.at > songLen ? 'Nudge 0.1 s' : snapTo === 'bar' ? 'Nudge a bar' : 'Nudge a beat';
    ui.openMenu(e, [
      { label: `Go to ${clockOf(it.at)}`, icon: 'play', run: () => jump(it.at) },
      // (exactly on the hit, R33-6: typed, or in fine steps; a finger has no keys)
      { label: `At ${clockFine(it.at)}…`, icon: 'clock', run: () => typeAt(it) },
      { stepper: { value: () => clockFine(placed(it.id)?.at ?? it.at), minus: () => nudge(it.id, -0.01), plus: () => nudge(it.id, 0.01) }, label: 'Nudge 10 ms' },
      { stepper: { value: () => clockFine(placed(it.id)?.at ?? it.at), minus: () => nudge(it.id, -FRAME), plus: () => nudge(it.id, FRAME) }, label: 'Nudge a frame' },
      { stepper: { value: () => clockFine(placed(it.id)?.at ?? it.at), minus: () => moveBy(it.id, 'beat', -1), plus: () => moveBy(it.id, 'beat', 1) }, label: beat },
      ...(goto ? [{ label: 'Change this look', icon: 'edit', run: () => changeLook(ti) },
        { stepper: { value: () => fadeSaid(ti), minus: () => setFade(ti, -1), plus: () => setFade(ti, 1), reset: () => setFade(ti, 0) }, label: 'Fades in' },
        ...(bpmAt(snapTl, it.at) ? [{ stepper: { value: () => countsNow(ti), minus: () => setCounts(ti, -1), plus: () => setCounts(ti, 1), reset: () => setFade(ti, 0) }, label: 'Fades in counts' }] : [])] : []),
      ...(isCrowd(it) ? [{ stepper: { value: () => `${Math.round(it.do.level * 100)} %`, minus: () => crowdLevel(it, -0.25), plus: () => crowdLevel(it, 0.25),
        minusOff: () => it.do.level <= 0, plusOff: () => it.do.level >= 1 }, label: 'How loud' }] : []),
      { label: 'Duplicate at the playhead', icon: 'duplicate', run: () => (isCrowd(it) ? placeCrowd(structuredClone($state.snapshot(it.do)) as CrowdAction, sn(P.position), it.len ?? 0)
        : place(structuredClone($state.snapshot(it.do)) as TimelineAction, sn(P.position), it.lane, it.len)) },
      { sep: true },
      { label: 'Remove', icon: 'trash', danger: true, keys: 'Del', run: () => remove(it.id) },
    ]);
  }
  // ---- going through the song is a scrub: the stage is the show at that point, the same from
  // before and from after (cues as far into their fades, effects at their step, a strobe or a blinder
  // that's going on). No machine fires: confetti, flames, sparks, CO2 and fog show in the pictures
  // only. Playing before, it plays on from where it's let go (what's placed right there doesn't fire).
  let scrubT = 0;
  function scrubTo(t: number) { scrubT = inSpan(t); P.scrub(scrubT); }
  function scrubEnd() { P.scrubEnd(scrubT); }
  // a jump (a key, a click on a part of the song, Go to): a scrub that's over at once
  function jump(t: number) { P.scrubStart(); scrubTo(t); scrubEnd(); }
  // A right-click on the playhead is for what's under it (a part's name, an item): it caught them
  function underPlayhead(e: MouseEvent) {
    const under = document.elementsFromPoint(e.clientX, e.clientY).find((el) => !el.classList.contains('playhead'));
    if (!under) return;
    e.preventDefault();
    under.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY }));
  }
  // dragging the playhead (anywhere along it) or on the ruler
  let scrubbing = $state(false);
  let toldScrub = false;
  function scrubDown(e: PointerEvent, ruler = false) {
    if (e.button !== 0) return;
    e.stopPropagation(); e.preventDefault();
    scrubbing = true;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    // on stage, the real lights follow the drag (never a machine): said the first time
    if (app.output === 'live' && app.bridges.length && !toldScrub) {
      toldScrub = true;
      ui.toast('On stage: the real lights and heads follow the playhead as you drag (confetti, flames, sparks, CO2 and fog bursts never fire). Blind (top right) lets you look around without them.', 9000);
    }
    P.scrubStart();
    scrubTo(ruler ? sn(tAt(e.clientX), true) : tAt(e.clientX));
  }
  function scrubMove(e: PointerEvent) { if (scrubbing) scrubTo(tAt(e.clientX)); }
  function scrubUp() { if (!scrubbing) return; scrubbing = false; scrubEnd(); }
  // moments that fire a machine (a hazard on the tracks), and confetti (once: it's gone after);
  // a cue on the tracks that fires them is marked the same (model/safety.ts)
  const HAZARD = new Set(['flame', 'co2', 'sparks']);
  // (a cue's or a list's mark worked out once per change of the show, ui/risk.ts: worked out
  // afresh for every item on every draw, the demo's timeline took a second and a half to open)
  const markOf = (i: Placed) => {
    if (isCrowd(i)) return '';
    const a = i.do;
    if (a.do === 'burst') return HAZARD.has(a.attr) ? 'hazard' : a.attr === 'confetti' ? 'once' : '';
    if (a.do === 'pyro') return a.shots.length ? 'pyro' : '';
    if (a.do !== 'goto' && a.do !== 'start' && a.do !== 'go') return '';
    const l = app.show.cueLists.find((x) => x.id === a.list), c = a.do === 'goto' ? l?.cues.find((x) => x.id === a.cue) : undefined;
    return c ? cueMarkOf(app.show, c, app.showRev) : l && a.do !== 'goto' ? listMarkOf(app.show, l, app.showRev) : '';
  };

  // ---- the song
  let fileIn = $state<HTMLInputElement>();
  // A file of your own: the last song's tempo, first downbeat and parts aren't this one's, so they go
  // at once, and what's found in the sound comes on (its own undo step) a moment later. The same file
  // loaded again for a song this browser didn't have keeps what the song has.
  let finding = $state('');                 // the song whose tempo is being found
  async function loadSong(f: File, say = true): Promise<boolean> {
    // (a song whose music isn't here: the file is its music, whatever it's called now, R33-4)
    if (P.missing && tl?.audio) { const ok = await findMusic(f, say); if (ok) pps = 0; return ok; }
    const forShow = app.showId;
    let buf: AudioBuffer;
    try { buf = await P.loadFile(f, app.showId, true); } catch { ui.toast(`"${f.name}" doesn't play here (an mp3, wav, ogg or m4a does)`, 4000); return false; }
    pps = 0;
    const t = app.show.timeline, store = t?.audio?.store;
    // (the very recording it had, loaded again: what the song has stays)
    if (!t || P.kept) { if (say) ui.toast(`"${f.name}" is the song now (${clockOf(P.duration, false)})`); return true; }
    finding = f.name;
    let a: SongAnalysis | null = null;
    try { a = await analyzeAudio(buf); } catch { /* said below */ }
    if (finding === f.name) finding = '';
    // (still this song: not another file, another show or an undo meanwhile)
    const now = app.show.timeline;
    if (app.showId !== forShow || !now || now.audio?.store !== store) return true;
    if (!a) { if (say) ui.toast(`"${f.name}" is the song now. Its tempo couldn't be worked out here: type it (BPM) or tap it.`, 7000); return true; }
    app.checkpoint();
    // (a tempo or parts set by hand meanwhile stay)
    if (a.bpm && now.bpm === undefined) { now.bpm = a.bpm; now.offset = a.offset; }
    if (a.sections.length && !now.sections?.length) now.sections = a.sections.map((x) => ({ ...x }));
    app.markDirty(0);
    if (say) ui.toast(foundText(a), a.doubt ? 9000 : 6000);
    return true;
  }
  // Several files picked at once (a whole set): the first is this song's, each other one a new song
  // at the end of the set, in the order they came; then the first one is up again, and one button
  // lights them all.
  let many = $state('');                    // "2 of 5" while they come in
  async function loadMany(files: File[]) {
    if (files.length < 2) { if (files[0]) void loadSong(files[0]); return; }
    // (in the order of their names: a set numbered 01, 02, … comes in as numbered)
    files = [...files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const forShow = app.showId, first = Math.max(0, songIndex(app.show)), made: number[] = [];
    songsDl.stop();
    for (const [k, f] of files.entries()) {
      if (app.showId !== forShow) break;
      many = `${k + 1} of ${files.length}`;
      if (k) {
        app.checkpoint();
        addSong(app.show, { duration: 240, bpm: app.show.settings.bpm, items: [] });
        app.pickSong(songsOf(app.show).length - 1);
        pps = 0; sel = null;
      }
      const ok = await loadSong(f, false);
      if (ok) made.push(Math.max(0, songIndex(app.show)));
      else if (k) { removeSong(app.show, songIndex(app.show)); app.markDirty(0); }
    }
    many = '';
    if (app.showId !== forShow) return;
    app.pickSong(first); pps = 0; sel = null;
    const doubt = made.filter((i) => !(songsOf(app.show)[i]?.sections?.length)).length;
    ui.toast(`${made.length} song${made.length === 1 ? '' : 's'} in the set, in the order of their names${doubt ? ` (${doubt} without parts found: check their tempo)` : ''}. Nothing is lit on them yet.`, 9000,
      { label: 'Light them all', run: () => void lightAll(made) });
  }
  async function lightAll(which: number[]) {
    const back = Math.max(0, songIndex(app.show)), forShow = app.showId;
    for (const i of which) {
      if (app.showId !== forShow || !songsOf(app.show)[i]) break;
      app.pickSong(i);
      await lightIt(undefined, i);
    }
    if (app.showId === forShow) { app.pickSong(back); pps = 0; sel = null; }
  }
  // what was found, in a few words
  function foundText(a: SongAnalysis) {
    const bpm = Math.round(a.bpm * 10) / 10, first = `first beat at ${clockOf(a.offset)}`;
    if (!a.bpm) return 'No steady beat found in this song: type its tempo (BPM) or tap it, and add parts with P.';
    if (a.confidence < SURE) {
      const why = a.doubt === 'double' ? `it may be twice as fast, ${Math.round(bpm * 2)} BPM` : a.doubt === 'tempo' ? 'it could be another tempo' : "the beat isn't clear or steady";
      return `About ${bpm} BPM, ${first}. Not sure (${why}), so no parts: check the tempo (BPM or Tap) and add parts with P.`;
    }
    const n = a.sections.length;
    return `${bpm} BPM, ${first}, ${n ? `${n} part${n === 1 ? '' : 's'} found: check them on the ruler` : 'no parts found: P adds one at the playhead'}.${bpm >= 130 ? ' Feels half as fast? ½ beside BPM.' : ''}`;
  }

  // ½ and ×2 beside BPM: the beat stays where it was (the first downbeat too), only every other one
  // counts, or one more in between
  function tempoTimes(k: number) {
    const t = app.timeline.ensure(), v = Math.round((t.bpm ?? app.show.settings.bpm) * k * 10) / 10;
    if (!(v >= 40 && v <= 240)) { ui.toast(`${v} BPM is out of reach (40 to 240)`); return; }
    app.checkpoint(); t.bpm = v;
    // (the parts with a tempo of their own: the same, so the changes stay changes)
    for (const x of t.sections ?? []) if (saneBpm(x.bpm)) x.bpm = Math.max(20, Math.min(300, Math.round(x.bpm * k * 10) / 10));
    app.markDirty(0);
    ui.toast(`${v} BPM now`, 2500);
  }
  // A part with a tempo of its own (R33-7): from its start on the grid, Snap, fades in counts, Next
  // part's beat and the effects go at it. The first part's is the song's own (the BPM field). Empty:
  // the tempo before it goes on.
  async function partTempo(at: number) {
    const T = app.timeline.ensure(), s0 = sections.find((x) => x.at === at);
    if (!s0) return;
    const first = at <= (T.offset ?? 0) + 0.05;
    const now = first ? T.bpm : sections.find((x) => x.at === at)?.bpm;
    const v = await ui.ask(`Tempo from "${s0.name}" on`, now ? String(now) : '', { label: 'BPM', ok: 'Set', empty: !first,
      hint: first ? "The song's tempo at its start" : 'Leave it empty for the tempo before it',
      check: (x) => (!x.trim() && !first) || (Number(x.replace(',', '.')) >= 40 && Number(x.replace(',', '.')) <= 240) ? '' : '40 to 240 BPM' });
    if (v === null) return;
    const n = Math.round(Number(v.replace(',', '.')) * 10) / 10;
    app.checkpoint();
    if (first) { if (n) T.bpm = n; app.markDirty(0); return; }
    const p = ownParts().find((x) => x.at === at);
    if (p) { if (v.trim() && n) p.bpm = n; else delete p.bpm; }
    app.markDirty(0);
    ui.toast(v.trim() ? `${n} BPM from "${s0.name}" on` : `"${s0.name}" goes on at the tempo before it`, 3500);
  }
  // ---- the song's parts by hand: P (or Add a part) starts one at the bar line nearest the playhead,
  // named after the one before it ("Chorus 2"); on the ruler a double-click renames one, a right-click
  // removes it
  const baseName = (n: string) => n.replace(/\s+\d+$/, '');
  // the parts as the show keeps them (the demo beat's own become the song's to change)
  function ownParts(): TimelineSection[] {
    const t = app.timeline.ensure();
    if (!t.sections?.length && t.demo && !t.audio) t.sections = sectionStarts().map((x) => ({ name: x.name, at: x.at, ...(x.energy !== undefined ? { energy: x.energy } : {}) }));
    // (set, then read back: the list as the show has it, not the plain one assigned; Svelte warned)
    if (!t.sections) t.sections = [];
    return t.sections;
  }
  function nextName(list: TimelineSection[], base: string) {
    let n = 0;
    for (const s of list) if (baseName(s.name) === base) n = Math.max(n, Number(/\s(\d+)$/.exec(s.name)?.[1] ?? 1));
    return n ? `${base} ${n + 1}` : base;
  }
  function addPart(t = P.position) {
    const T = app.timeline.ensure(), bar = (beatLenAt(snapTl, t) || 0.5) * 4;
    let at = Math.round(snapSong(snapTl, t, 4) * 100) / 100;
    if (at >= T.duration - 0.05) at = Math.max(0, Math.round((at - bar) * 100) / 100);
    const cur = app.show.timeline?.sections?.length ? app.show.timeline.sections : sections.map((x) => ({ name: x.name, at: x.at }));
    const same = cur.find((x) => Math.abs(x.at - at) < 0.05);
    if (same) { ui.toast(`"${same.name}" already starts there (${clockOf(at)})`, 3500); return; }
    app.checkpoint();
    const list = ownParts(), before = [...list].filter((x) => x.at < at).pop();
    const add: TimelineSection[] = [];
    if (before) add.push({ name: nextName(list, baseName(before.name)), at, ...(before.energy !== undefined ? { energy: before.energy } : {}) });
    else if (at <= (T.offset ?? 0) + bar + 0.05) add.push({ name: nextName(list, 'Intro'), at });
    // (nothing before it: the start of the song gets an intro, so every moment is in a part)
    else add.push({ name: nextName(list, 'Intro'), at: 0 }, { name: nextName(list, 'Verse'), at });
    T.sections = [...list, ...add].sort((a, b) => a.at - b.at);
    app.markDirty(0);
    const made = add[add.length - 1];
    ui.toast(`"${made.name}" starts at ${clockOf(at)}. Double-click it on the ruler to rename it, right-click to remove it.`, 4500);
  }
  async function renamePart(at: number) {
    const s = sections.find((x) => x.at === at);
    if (!s) return;
    const n = await ui.ask('Rename the part', s.name);
    if (n === null || !n.trim() || n.trim() === s.name) return;
    app.checkpoint();
    const p = ownParts().find((x) => x.at === at);
    if (p) p.name = n.trim().slice(0, 40);
    app.markDirty(0);
  }
  function removePart(at: number) {
    const s = sections.find((x) => x.at === at);
    if (!s) return;
    app.checkpoint();
    const T = app.timeline.ensure();
    T.sections = ownParts().filter((x) => x.at !== at);
    app.markDirty(0);
    app.toastUndo(`"${s.name}" is gone (the part before it runs on)`);
  }
  // A part's start moved to the playhead (on the bar, as a new part is): there was no way to
  // move one but removing it and adding it again
  function movePart(at: number) {
    const to = Math.round(snapSong(snapTl, P.position, 4) * 100) / 100;
    const list = ownParts(), s = list.find((x) => x.at === at);
    if (!s || Math.abs(s.at - to) < 0.05) return;
    const other = list.find((x) => x !== s && Math.abs(x.at - to) < 0.05);
    if (other) { ui.toast(`"${other.name}" already starts there (${clockOf(to)})`, 3500); return; }
    app.checkpoint();
    s.at = to;
    list.sort((a, b) => a.at - b.at);
    app.markDirty(0);
  }
  function partMenu(e: MouseEvent, s: { name: string; at: number; end: number; bpm?: number }) {
    e.preventDefault(); e.stopPropagation();
    ui.openMenu(e, [
      { label: `Go to ${s.name}`, icon: 'play', run: () => jump(s.at) },
      { label: 'Rename…', icon: 'edit', run: () => renamePart(s.at) },
      { label: `Move it to the playhead (${clockOf(P.position, false)})`, icon: 'right', disabled: Math.abs(P.position - s.at) < 0.05, run: () => movePart(s.at) },
      ...(noBeat ? [] : [{ label: `Tempo from here… (${s.at <= (tl?.offset ?? 0) + 0.05 ? song?.bpm ?? '' : s.bpm ?? 'as before'}${s.bpm || s.at <= (tl?.offset ?? 0) + 0.05 ? ' BPM' : ''})`, icon: 'clock', run: () => partTempo(s.at) }]),
      looping(s) ? { label: 'Stop looping it', icon: 'loop', keys: 'L', run: () => (P.loop = null) } : { label: 'Loop this part', icon: 'loop', keys: 'L', run: () => loopPart(s) },
      { sep: true },
      { label: 'Remove this part', icon: 'trash', danger: true, run: () => removePart(s.at) },
    ]);
  }
  // Loop a part: it plays from its start, over and over, until stopped (L again, its chip's ×)
  const looping = (s: { at: number; end: number }) => !!P.loop && Math.abs(P.loop.from - s.at) < 1e-3 && Math.abs(P.loop.to - s.end) < 1e-3;
  function loopPart(s: { name: string; at: number; end: number }) {
    P.loop = { name: s.name, from: s.at, to: s.end };
    jump(s.at);
    if (!P.playing) void P.play(false);
  }
  // L: the part the playhead is in, looped (or not any more)
  function loopHere() {
    const t = P.position, s = sections.find((x) => t >= x.at - 1e-3 && t < x.end) ?? sections.find((x) => x.at >= t);
    if (P.loop) { P.loop = null; return; }
    if (!s) { ui.toast('No parts on this song to loop: add one with P or + Part', 4000); return; }
    loopPart(s);
  }
  function rulerMenu(e: MouseEvent) {
    e.preventDefault();
    const t = tAt(e.clientX);
    ui.openMenu(e, [{ label: 'Add a part here', icon: 'plus', keys: 'P', run: () => addPart(t) }]);
  }

  // ---- demo songs: the demo beat (made here) and real songs, downloaded when picked (the picker
  // and the downloads: TimelineSongPicker, timeline/songs.svelte.ts)
  let picking = $state(false);
  const songsDl = new Songs();
  onDestroy(() => songsDl.dispose());
  const dl = $derived(songsDl.dl);
  const missingSong = $derived(P.missing && tl?.audio?.catalog ? CATALOG.find((s) => s.id === tl.audio!.catalog) : undefined);
  // the credit the song's licence asks for, under the waveform while it's the song
  const credit = $derived.by(() => {
    const a = tl?.audio;
    if (!a?.catalog && !a?.credit) return null;
    const s = CATALOG.find((x) => x.id === a.catalog);
    return { text: a.credit ?? (s ? creditOf(s) : ''), s };
  });

  function closePicker() { songsDl.hush(); picking = false; }
  // another view shown: a short listen stops, the song picker closes (as when this view went away)
  $effect(() => { if (!shown) untrack(closePicker); });

  // ---- the set list (TimelineSetList): which song of it is on the tracks, said above the lanes
  const songs = $derived(songsOf(app.show));
  const cur = $derived(songIndex(app.show));

  // ---- keys: Space plays and pauses, Home to the start, Del removes, arrows step a bar, P a part
  function keys(e: KeyboardEvent) {
    if (app.view !== 'timeline' || dialogOpen()) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    const bar = barS;
    // (Space on a button the mouse last pressed is the show's too: the welcome hands the focus back
    // to the show's name, and Space must pause the song, not open the shows. Tabbed to, the button's)
    if (e.code === 'Space') { if (spaceIsGo(e)) { e.preventDefault(); P.toggle(); } else if (e.repeat) e.preventDefault(); }
    else if (e.key === 'Home') { e.preventDefault(); jump(P.start); }
    else if (e.key === 'End') { e.preventDefault(); jump(P.end); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); remove(sel); }
    else if (e.key === 'ArrowRight' && !e.altKey) { e.preventDefault(); jump(P.position + bar); }
    else if (e.key === 'ArrowLeft' && !e.altKey) { e.preventDefault(); jump(P.position - bar); }
    else if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) { e.preventDefault(); addPart(); }
    else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) { e.preventDefault(); if (app.recPresses) app.stopRecording(); else app.setRecPresses(true); }
    else if (e.key.toLowerCase() === 'l' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat) { e.preventDefault(); loopHere(); }
  }
  const peaksPath = $derived(wavePath(P.peaks, (P.duration || 1) * scale));
</script>

<svelte:window onkeydown={keys} />

<div class="tlv">
  <aside class="pal" aria-label="What can go on the timeline">
    <div class="row head"><h2>Timeline</h2>
      <Help label="About the timeline">
        <p>A song and what happens on it: drag a cue, an effect or a moment onto the tracks (or tap it: it goes where the playhead is). Drag what's placed to move it; it snaps to the beat (Alt: free). An effect bar's end makes it longer.</p>
        <p>Play runs the show on the song: cues, effects and moments happen when the song gets there, in Live and on the 3D stage too. A click on the ruler jumps there, and the stage is as it would be at that point.</p>
        <p>Demo songs: real songs with vocals, free to use under their Creative Commons licences, downloaded when you pick one; or the demo beat made in the app. Their parts (intro, verse, chorus, drop...) show on the ruler: a click on one goes there, and cues snap to them.</p>
        <p>A song file of your own: its tempo, first downbeat and parts are found from the sound (check them: BPM, and the parts on the ruler). P or <b>+ Part</b> starts a part at the bar line nearest the playhead; on the ruler a double-click renames a part, a right-click removes it.</p>
        <p>Before and after the song: give the show time before the song starts (an intro, the band walking on) and after it ends (the cheer, the house lights up). Things go there like anywhere else; Play from the start begins at the very start, and the song comes in at its own 0:00.</p>
        <p>The crowd: Chatter, Cheering, Roar and Quiet change how the crowd sounds from there on, over the length of the bar; a Cheer! swells up and dies away. Right-click one for how loud. The crowd's own volume sits next to the song's.</p>
        <p>Space plays and pauses, Home goes back to the very start, the arrows a bar, P adds a part, L loops the part the playhead is in (right-click a part: Loop this part; L again or its chip's × stops it), R arms Record presses (then the looks you press on Live while the song plays land on it where you pressed them), Del removes what's selected, on a cue , and . nudge it 10 ms (Shift: a frame), the wheel zooms (Shift+wheel scrolls sideways; on a touch screen two fingers pinch and pan). Sync puts the lights later than a late speaker. A song stays in this browser; the show file only names it.</p>
        <p>A gig: put every song in the set list, in order, each with its own file and cues (the lights, cues and effects are the whole set's). On Live, Next song gets the next one ready without the lights going dark, and Play from the start comes in on the first downbeat.</p>
      </Help>
    </div>
    <TimelineSetList {lists} onswitch={() => { pps = 0; sel = null; }} onstop={() => songsDl.stop()} />
    <div class="song">
      <button onclick={() => fileIn?.click()}><Icon name="music" />{tl?.audio ? 'Another song…' : 'Load a song…'}</button>
      <button class="ghost" class:on={(tl?.demo && !tl.audio) || !!tl?.audio?.catalog} onclick={() => (picking = true)} title="Real songs with vocals (free to use), or the demo beat">Demo songs…</button>
      <input type="file" accept="audio/*" multiple hidden bind:this={fileIn} onchange={(e) => { const fs = [...((e.target as HTMLInputElement).files ?? [])]; (e.target as HTMLInputElement).value = ''; void loadMany(fs); }} />{#if many}<span class="faint small" role="status">Loading song {many}…</span>{/if}
      {#if dl}<p class="dl" role="status"><progress max={dl.total || undefined} value={dl.total ? dl.got : undefined} aria-label="Downloading {dl.title}"></progress><span>{dl.title} {progressSaid(dl)}</span><button class="ghost" onclick={() => songsDl.cancel()}>Cancel</button></p>{/if}
      {#if finding}<p class="dl" role="status"><progress aria-label="Finding the tempo of {finding}"></progress><span>Finding the tempo and parts…</span></p>{/if}
      {#if P.missing}<p class="err">{#if missingSong}"{P.missing}" isn't on this device: <button class="ghost again" onclick={() => songsDl.take(missingSong)}>download it again</button>{:else}{missingText(P.missing, P.missingWhy, tl?.audio?.duration)} <button class="ghost again" onclick={() => fileIn?.click()}>Find the music…</button>{/if}</p>{/if}
    </div>
    {#if songLen > 0}
      {@const way = litWay()}
      <button class="lightit" class:primary={!tl?.items.length} disabled={!!finding} onclick={() => lightIt(sections, way === undefined ? undefined : way + 1)}
        title="Your looks on the song's parts: quiet ones on the intro and the breaks, big ones on the choruses. Machines and smoke are left to you"><Icon name="effect" />{way === undefined ? 'Light this song for me' : 'Light it another way'}</button>
    {/if}
    <div class="around" title="Time for the show before the song starts (an intro, the walk-on) and after it ends (the cheer, the house lights)">
      <label>Before the song <input type="number" min="0" max={AROUND_MAX} step="1" value={tl?.lead ?? 0} aria-label="Seconds before the song"
        onchange={(e) => { const el = e.target as HTMLInputElement; el.value = String(setAround('lead', el.valueAsNumber)); }} /> s</label>
      <label>After it <input type="number" min="0" max={AROUND_MAX} step="1" value={tl?.tail ?? 0} aria-label="Seconds after the song"
        onchange={(e) => { const el = e.target as HTMLInputElement; el.value = String(setAround('tail', el.valueAsNumber)); }} /> s</label>
    </div>
    <TimelinePalette {lists} {built} ontap={tapChip} />
  </aside>

  <section class="main" data-zone>
    <div class="preview">{#if shown || ui.stage3d}<StageView compact readonly />{/if}</div>
    <div class="transport" role="toolbar" aria-label="Transport">
      <button class="ghost" onclick={() => jump(P.start)} aria-label="Back to the start" title="Back to the start (Home)"><Icon name="back" /></button>
      <button class="primary play" onclick={() => P.toggle()} aria-label={P.playing ? 'Pause' : 'Play'} title="Play / pause (Space)"><Icon name={P.playing ? 'stop' : 'play'} />{P.playing ? 'Pause' : 'Play'}</button>
      <!-- (a narrow screen, Split View: the top bar has no room for Blackout, so it's here, by Play, R48-2) -->
      <button class="tbo" class:on={app.blackout} aria-pressed={app.blackout} onclick={(e) => app.pressBlackout(e.timeStamp)} title="Blackout: every light off, until you press it again">Blackout</button>
      <span class="clock" role="timer" aria-label="Position">{clockOf(at)} <span class="faint">/ {clockOf(songLen || span.to, false)}</span></span>
      <!-- (a found tempo has its tenth: shown whole, as the top bar shows it while the song plays) -->
      <!-- (no beat found: empty, not the show's 120 it doesn't have, R33-7) -->
      <label class="bpm" title={tl?.sections?.some((x) => saneBpm(x.bpm)) ? "The song's tempo at its start; parts with a tempo of their own show it on the ruler (right-click a part: Tempo from here)" : undefined}>BPM <input type="number" min="40" max="240" step="0.1" value={noBeat ? '' : Math.round((song?.bpm ?? app.show.settings.bpm) * 10) / 10} placeholder={noBeat ? 'none' : undefined} aria-label="Timeline BPM"
        onchange={(e) => { const v = (e.target as HTMLInputElement).valueAsNumber; if (v >= 40 && v <= 240) { app.checkpoint(); app.timeline.ensure().bpm = v; app.markDirty(0); } }} /></label>
      <!-- (a found tempo can be twice or half the felt one: a slow song with fast hi-hats; one tap puts it right) -->
      <span class="octave"><button class="ghost" onclick={() => tempoTimes(0.5)} aria-label="Half the tempo" title="Half the tempo: the song feels half as fast as this">½</button><button class="ghost" onclick={() => tempoTimes(2)} aria-label="Twice the tempo" title="Twice the tempo">×2</button></span>
      <span class="vol"><button class="ghost snd" class:off={!P.soundHere} aria-pressed={P.soundHere} onclick={() => P.setSoundHere(!P.soundHere)} aria-label="Sound here"
        title={P.soundHere ? "The song plays out of this device. Click for no sound here (a band playing live): the song's clock runs on" : 'No sound here: the song runs silently (a video of the 3D stage still gets it). Click for sound here'}><Icon name="music" size={14} /></button><input
        type="range" min="0" max="1" step="0.05" value={P.volume} use:asPercent={P.volume} oninput={(e) => P.setVolume(+(e.target as HTMLInputElement).value)} aria-label="Volume" title="How loud the song is (this browser)" /></span>
      <TimelineSync />
      {#if crowd.length}<span class="vol crowdvol"><button class="ghost snd" class:off={!P.crowdOn} aria-pressed={P.crowdOn} onclick={() => P.setCrowd(P.crowdVolume, !P.crowdOn)} aria-label="Crowd sound"
        title={P.crowdOn ? 'The crowd cheers along with the song. Click to leave it out' : 'No crowd sound. Click to hear the crowd again'}>Crowd</button><input
        type="range" min="0" max="1" step="0.05" value={P.crowdVolume} use:asPercent={P.crowdVolume} oninput={(e) => P.setCrowd(+(e.target as HTMLInputElement).value, true)} aria-label="Crowd volume" title="How loud the crowd is against the song (this browser)" /></span>{/if}
      <label>Snap <select value={snapTo} onchange={(e) => setSnap((e.target as HTMLSelectElement).value as SnapTo)} aria-label="Snap"><option value="bar" disabled={noBeat}>to the bar</option><option value="beat" disabled={noBeat}>to the beat</option><option value="sec">to 0.1 s</option><option value="off">off</option></select></label>
      {#if noBeat}<span class="chip nobeat" role="status" title="No steady beat was found in this song, so there's no beat grid: the ruler shows seconds and cues snap to a tenth of a second. Type its tempo in BPM if it has one">No beat: by time</span>{/if}
      <button class="ghost recp" class:on={app.recPresses} aria-pressed={app.recPresses} onclick={() => { if (app.recPresses) app.stopRecording(); else app.setRecPresses(true); }} aria-label="Record presses"
        title="Record presses (R): while the song plays, what you press goes onto it where you pressed it: looks (tiles, keys, pads, Ctrl+K, GO), flashes, Strobe, Blinder and Drop, effects on and off, Blackout, Release all, every fader and the tempo. A song-less timeline runs on its own clock and grows with the take. One Ctrl+Z takes a whole take back; Del removes one press"><span class="rdot"></span>Rec presses</button>
      <button class="ghost" onclick={() => addPart()} aria-label="Add a part here" title="A new part of the song starts at the bar line nearest the playhead (P)"><Icon name="plus" size={14} />Part</button>
      <span class="grow"></span>
      {#if P.loop}<span class="chip looping" role="status"><Icon name="loop" size={13} />Looping {P.loop.name}<button class="ghost x" onclick={() => (P.loop = null)} aria-label="Stop looping {P.loop.name}" title="Stop looping (L)">×</button></span>{/if}
      <span class="chip armed" class:on={app.sfxArmed} title="Moments only fire while playing forward; confetti, flames, sparks and CO2 only with the machines armed (the button at the top)">{app.sfxArmed ? 'Machines armed' : 'Machines safe'}</span>
      {#if tl?.audio}<span class="faint name" title={tl.audio.name}>♪ {tl.audio.name}</span>{:else if tl?.demo}<span class="faint name">♪ demo beat</span>{:else if P.coming?.show === app.showId}<span class="faint name coming" role="status">♪ "{P.coming.title}" coming down…</span>{/if}
      <button class="ghost" onclick={() => zoom(0.8)} aria-label="Zoom out"><Icon name="search" size={14} />−</button>
      <button class="ghost" onclick={() => (pps = 0)} title="The whole song">Fit</button>
      <button class="ghost" onclick={() => zoom(1.25)} aria-label="Zoom in"><Icon name="search" size={14} />+</button>
    </div>
    <div class="board">
      <div class="names">
        <div class="nr" title={songs.length > 1 ? `Song ${cur + 1} of ${songs.length}: ${songName(tl, cur)}` : undefined}>{songs.length > 1 ? `${cur + 1}. ${songName(tl, cur)}` : 'Song'}</div>
        {#each lanes as ln (ln.id)}
          {@const rows = rowsOf(ln.id)}
          {#if rows.length}
            {@const o = openerOf(ln)}
            {@const on = !!opened[ln.id]}
            <div class="nl" style="--c:{ln.color}" title={ln.name}><button class="ghost open" aria-expanded={on} onclick={() => (opened[ln.id] = !on)} aria-label="{on ? 'Close' : 'Open'} {o.label}" title={o.tip}>{on ? '▾' : '▸'}</button>{ln.name}</div>
            {#if on}{#each rows as k (k)}<div class="nl sub" style="--c:{ln.color}">{k}</div>{/each}{/if}
          {:else}<div class="nl" style="--c:{ln.color}" title={ln.name}>{ln.name}</div>{/if}
        {/each}
      </div>
      <!-- svelte-ignore a11y_no_static_element_interactions (drops from the palette; every item is a button of its own) -->
      <div class="tracks" bind:this={tracks} bind:clientWidth={() => width, (v) => { if (v > 0) width = v; }} onscroll={() => (viewLeft = scrolled = tracks!.scrollLeft)} ondragover={over} ondragleave={() => (dropAt = null)} ondrop={drop} onwheel={wheel}
        onpointerdowncapture={fingerDown} onpointermovecapture={fingerMove} onpointerupcapture={fingerUp} onpointercancelcapture={fingerUp}>
        <!-- (fitted: exactly the view's width, nothing to scroll) -->
        <div class="inner" style="width:{Math.max(width, x(shownTo) + (pps ? 40 : 0))}px">
          {#each around as a (a.cls)}<span class="shade {a.cls}" style="left:{x(a.from)}px;width:{x(a.to) - x(a.from)}px" aria-hidden="true"></span>{/each}
          <!-- svelte-ignore a11y_no_static_element_interactions (the transport and the arrow keys do the same) -->
          <div class="ruler" onpointerdown={(e) => scrubDown(e, true)} onpointermove={scrubMove} onpointerup={scrubUp} onpointercancel={scrubUp} oncontextmenu={rulerMenu}>
            {#each around as a (a.cls)}
              <button class="span {a.cls}" style="left:{x(a.from)}px;width:{Math.max(6, x(a.to) - x(a.from) - 1)}px" onpointerdown={(e) => e.stopPropagation()} onclick={() => jump(a.from)}
                title="{a.name}: {clockOf(a.from, false)} to {clockOf(a.to, false)}. Click to go there." aria-label="Go to {a.name} ({clockOf(a.from, false)})">{a.name}</button>
            {/each}
            {#each grid as g (g.t)}<span class="tick" class:bar={g.bar} style="left:{x(g.t)}px">{#if g.label}{g.text ?? g.n}{/if}</span>{/each}
            {#each sections as s, i (s.at)}
              <button class="sec" style="left:{x(s.at)}px;width:{Math.max(6, (s.end - s.at) * scale - 1)}px;--mix:{Math.round(8 + (s.energy ?? (i % 2 ? 0.25 : 0.5)) * 30)}%"
                onpointerdown={(e) => e.stopPropagation()} onclick={() => jump(s.at)} ondblclick={() => renamePart(s.at)} oncontextmenu={(e) => partMenu(e, s)}
                title="{s.name}: {clockOf(s.at, false)} to {clockOf(s.end, false)}{s.bpm ? `, ${s.bpm} BPM from here` : ''}. Click to go there, double-click to rename, right-click for more." aria-label="Go to {s.name} ({clockOf(s.at, false)})">{s.name}{#if s.bpm}<span class="sbpm"> {s.bpm} BPM</span>{/if}</button>
            {/each}
            {#if P.loop}<span class="loopband" style="left:{x(P.loop.from)}px;width:{Math.max(6, (P.loop.to - P.loop.from) * scale)}px" aria-hidden="true"></span>{/if}
            {#if wave}<svg class="wave fine" style="left:{x(wave.left)}px" width={Math.max(1, (wave.right - wave.left) * scale)} height="44" aria-hidden="true" data-level={P.fine?.levelFor(scale)}><path d={wave.path} /></svg>
            {:else}<svg class="wave" style="left:{x(0)}px" width={(P.duration || 240) * scale} height="44" aria-hidden="true"><path d={peaksPath} /></svg>{/if}
          </div>
          {#each lanes as ln (ln.id)}
            <div class="lane" style="--c:{ln.color}">
              {#each built ? (ln.id === 'crowd' ? crowd : items.filter((i) => i.lane === ln.id)) : [] as it (it.id)}
                {@const mark = markOf(it)}
                {@const label = labelOf(it)}
                {@const till = stays.get(it.id)}
                {#if till !== undefined}<span class="stays" style="left:{x(it.at)}px;width:{Math.max(0, x(till) - x(it.at) - 2)}px" aria-hidden="true"></span>{/if}
                <button class="it" class:bar={it.len !== undefined} class:sel={sel === it.id} style="left:{x(it.at)}px;{it.len !== undefined ? `width:${Math.max(10, it.len * scale)}px` : `max-width:min(18rem, ${Math.max(till !== undefined && till < shownTo ? 14 : 28, (till !== undefined && till < shownTo ? x(till) : Math.max(width, x(shownTo))) - x(it.at) - 2)}px)`}"
                  onpointerdown={(e) => itemDown(e, it)} onpointermove={itemMove} onpointerup={itemUp} oncontextmenu={(e) => itemMenu(e, it)} onkeydown={(e) => itemKey(e, it.id)}
                  ondblclick={() => { if (!isCrowd(it) && it.do.do === 'goto') changeLook(it); }}
                  aria-label="{label} at {clockOf(it.at)}{mark ? `, ${MARK_SHORT[mark]}` : ''}"
                  title="{label} at {clockOf(it.at)}{mark ? ` (${MARK_SHORT[mark]})` : ''}: drag (or the arrow keys) to move{it.len !== undefined ? ', its end (or Alt+arrows) for its length' : ''}, right-click for more">
                  {#if mark === 'hazard' || mark === 'pyro'}<span class="mark hazard" class:pyro={mark === 'pyro'} aria-hidden="true"><Icon name="warn" size={12} /></span>{:else if mark === 'once'}<span class="mark once" aria-hidden="true">1×</span>{:else if mark === 'winch'}<span class="mark winch" aria-hidden="true">⇅</span>{/if}
                  <span class="t">{label}</span>
                  {#if it.len !== undefined}<!-- svelte-ignore a11y_no_static_element_interactions -->
                    <span class="end" onpointerdown={(e) => itemDown(e, it, true)}></span>{/if}
                </button>
              {/each}
            </div>
            {#if opened[ln.id] && built && tl}
              {#if ln.id === 'fx'}
                {#each fxBars.length ? fxKnobs : [] as k (k)}<div class="lane sub" style="--c:{ln.color}"><TimelineCurves knob={k} bars={fxBars} {x} {scale} /></div>{/each}
              {:else if ln.id === 'special'}
                {#if moments.length}<div class="lane sub" style="--c:{ln.color}"><TimelineLengths items={moments} {x} {scale} {labelOf} /></div>{/if}
              {:else if ln.id.startsWith('list:')}
                <div class="lane sub" style="--c:{ln.color}"><TimelineLevel list={ln.id.slice(5)} name={ln.name} {x} {span} {sn} beat={barS / 4} playhead={at} /></div>
              {/if}
            {/if}
          {/each}
          {#if dropAt !== null}<span class="drop" style="left:{x(dropAt)}px"></span>{/if}
          <!-- svelte-ignore a11y_no_static_element_interactions (Home, End and the arrows move it from the keyboard) -->
          <span class="playhead" class:held={scrubbing} style="left:{x(at)}px" oncontextmenu={underPlayhead} onpointerdown={(e) => scrubDown(e)} onpointermove={scrubMove} onpointerup={scrubUp} onpointercancel={scrubUp}
            title="Drag to go through the song: the looks follow, nothing fires"></span>
        </div>
      </div>
    </div>
    {#if sel}{@const pi = tl?.items.find((i) => i.id === sel && i.do.do === 'pyro')}{#if pi && pi.do.do === 'pyro'}
      {@const pa = pi.do}
      <!-- the selected pyro moment's jacks (model/pyro.ts): fired only while the song plays into it -->
      <div class="pyroedit" aria-label="Pyro moment at {clockOf(pi.at)}">
        <b>Pyro at {clockOf(pi.at)}</b>
        <PyroPick shots={pa.shots} label="Jacks of the pyro moment" onchange={(s) => { if (!s.length) return; app.checkpoint(); pa.shots = s; app.markDirty(0); }} />
        <p class="faint">Fires only while the song plays into it, on stage with Arm on; never from a jump, a scrub or a resume (those count as skipped). The safety goes up {LEAD_S} s before it, so give it that much song after Play.</p>
      </div>
    {/if}{/if}
    {#if credit}<p class="credit">♪ {credit.text}{#if credit.s} · <a href={credit.s.licenseUrl} target="_blank" rel="noopener noreferrer">the licence</a> · <a href={credit.s.page} target="_blank" rel="noopener noreferrer">where it's from</a>{/if}</p>{/if}
    <!-- (with no cues there's nothing in the list to drag: it said so all the same) -->
    {#if !items.length && !lists.some((l) => l.cues.length)}<p class="hint empty">No cues yet: record some in Program, then put them on the tracks here. <button class="ghost link" onclick={() => (app.view = 'program')}>Go to Program</button></p>
    {:else if !items.length}<p class="hint empty">Drag a cue from the list onto the tracks (or tap it), pick a song or a demo song, and press Play.</p>{/if}
  </section>
</div>

{#if picking}<TimelineSongPicker songs={songsDl} onclose={closePicker} onpicked={() => { picking = false; pps = 0; }} />{/if}

<style>
  .tbo { display: none; font-weight: 650; touch-action: manipulation; }
  .tbo.on { background: var(--pink); border-color: var(--pink); color: var(--on-pink); }
  @container app (max-width: 54.29rem) { .tbo { display: inline-flex; } }
  .pyroedit { display: grid; gap: .3rem; padding: .4rem .55rem; border: 1px solid #f33abc66; border-radius: var(--radius); background: var(--panel); max-width: 34rem; }
  .stays { position: absolute; top: 50%; height: 4px; margin-top: -2px; border-radius: 2px; background: var(--c); opacity: .35; pointer-events: none; }
  .lightit { width: 100%; }
  .tlv { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(200px, 250px) minmax(0, 1fr); gap: .55rem; padding: .55rem; }
  .pal { overflow: auto; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); padding: .55rem; display: flex; flex-direction: column; gap: .35rem; }
  .song { display: flex; gap: .35rem; flex-wrap: wrap; }
  /* the set list: one row a song, the one on the tracks marked */
  .snd.off { color: var(--faint); text-decoration: line-through; }
  .vol .snd { min-height: 0; padding: .15rem .3rem; }
  .chip { cursor: grab; font-size: .8rem; padding: .15rem .5rem; border-radius: 999px; border: 1px solid var(--line2); background: var(--panel2); color: var(--text); min-height: 0;
    max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  /* the time before and after the song: two small fields under the song */
  .around { display: flex; flex-wrap: wrap; gap: .2rem .6rem; font-size: .8rem; color: var(--muted); }
  .around label { display: inline-flex; align-items: center; gap: .3rem; }
  /* (600, the most, whole next to the spin arrows) */
  .around input { width: calc(3ch + 3em); font-size: .8rem; padding-inline: .3rem; }
  .main { min-width: 0; min-height: 0; display: grid; grid-template-rows: minmax(140px, 1fr) auto minmax(160px, auto) auto; gap: .45rem; }
  .preview { min-height: 0; display: flex; overflow: hidden; }      /* (never over the transport) */
  .preview :global(.stage-wrap) { flex: 1; }
  .transport { display: flex; align-items: center; gap: .45rem; flex-wrap: wrap; background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); padding: .35rem .5rem; }
  /* (one row on a laptop: the song's name gets shorter, then the volumes. In rem of the app's width,
     not px of the window: at 140 % interface size a 1366 px laptop is narrower than that, and the
     row ran past the edge with Fit and Zoom in off the screen) */
  @container app (min-width: 95.72rem) {
    .transport { flex-wrap: nowrap; min-width: 0; }
    .transport > :global(*) { flex-shrink: 0; }
    .transport > .name { flex-shrink: 1; min-width: 2rem; }
  }
  @container app (min-width: 95.72rem) and (max-width: 107.14rem) { .vol input { width: 4.5rem; } }
  .play { min-width: 6.5rem; }
  .clock { font-variant-numeric: tabular-nums; font-weight: 700; font-size: 1.05rem; }
  .bpm input { width: 5.4em; }
  .octave { display: inline-flex; } .octave button { padding: .15rem .4rem; min-width: 0; }
  .vol { display: inline-flex; align-items: center; gap: .3rem; } .vol input { width: 6rem; }
  .name { max-width: 14rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .grow { flex: 1; }
  .board { display: grid; grid-template-columns: 7.5rem minmax(0, 1fr); background: var(--panel); border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; }
  /* many lanes on a short screen: they scroll, the stage picture and the transport keep their room */
  .board { max-height: 52vh; overflow-y: auto; }
  .names { border-right: 1px solid var(--line); }
  .nr { height: 78px; display: flex; align-items: flex-end; padding: .3rem .5rem; color: var(--muted); font-size: .8rem; border-bottom: 1px solid var(--line); overflow: hidden; overflow-wrap: anywhere; }
  .nl { height: 38px; line-height: 37px; padding: 0 .5rem; font-size: .82rem; border-bottom: 1px solid var(--line); border-left: 3px solid var(--c); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .tracks { overflow-x: auto; overflow-y: hidden; position: relative; }
  .inner { position: relative; }
  .ruler { height: 78px; position: relative; border-bottom: 1px solid var(--line); cursor: text; background: var(--ruler-bg, #0b0f15); }
  .tick { position: absolute; top: 0; height: 12px; border-left: 1px solid #2a313c; font-size: .66rem; color: var(--faint); padding-left: 2px; }
  .tick.bar { height: 16px; border-left-color: #3b4450; }
  /* the song's parts: a band under the bar numbers, stronger where it's louder; a click goes there */
  .sec { position: absolute; top: 15px; height: 16px; min-height: 0; display: block; padding: 0 4px; border: 0; border-left: 2px solid var(--accent); border-radius: 0;
    background: color-mix(in srgb, var(--accent) var(--mix), #0b0f15); color: var(--text); font-size: .66rem; line-height: 16px; text-align: left;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer; z-index: 1; }
  .sec:hover { filter: brightness(1.3); }
  .sec .sbpm { color: var(--cyan); font-weight: 600; }
  .chip.nobeat { cursor: default; color: var(--muted); border-style: dashed; }
  /* the part that loops: a band under its name on the ruler, and its chip in the transport */
  .loopband { position: absolute; top: 31px; height: 4px; background: var(--cyan); border-radius: 2px; pointer-events: none; }
  .chip.looping { display: inline-flex; align-items: center; gap: .3rem; color: var(--cyan); border-color: var(--cyan); cursor: default; }
  .chip.looping .x { padding: 0 .3rem; min-height: 0; line-height: 1; font-size: 1rem; }
  .wave { position: absolute; left: 0; top: 32px; pointer-events: none; }
  /* before and after the song: hatched, named on the ruler, faintly behind the tracks */
  .span { position: absolute; top: 15px; height: 16px; min-height: 0; display: block; padding: 0 4px; border: 0; border-radius: 0; z-index: 1; cursor: pointer;
    background: repeating-linear-gradient(135deg, #ffffff14 0 5px, transparent 5px 10px), #151b25; color: var(--muted); font-size: .66rem; line-height: 16px;
    text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .span.lead { border-right: 2px solid var(--muted); text-align: right; } .span.tail { border-left: 2px solid var(--muted); }
  .span:hover { color: var(--text); }
  .shade { position: absolute; top: 0; bottom: 0; pointer-events: none; background: repeating-linear-gradient(135deg, #ffffff08 0 8px, transparent 8px 16px), #0000001f; }
  .vol .snd:not(:has(svg)) { font-size: .78rem; }
  .wave path { fill: #6aa2ff55; stroke: #6aa2ff; stroke-width: .5; }
  .lane { height: 38px; position: relative; border-bottom: 1px solid var(--line); background: repeating-linear-gradient(90deg, transparent 0 1px, transparent 1px 100%); }
  /* (a track opened: a thinner row each under it, named in small type) */
  .lane.sub { height: 34px; background: #ffffff05; }
  .nl.sub { height: 34px; line-height: 33px; padding-left: 1.6rem; font-size: .74rem; color: var(--muted); border-left-style: dotted; }
  .nl .open { padding: 0 .25rem; margin-right: .2rem; font-size: .8rem; min-height: 0; line-height: 1; }
  .it { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; position: absolute; top: 5px; height: 28px; transform: translateX(-1px); min-width: 0; max-width: 18rem; padding: 0 .45rem 0 .5rem; border-radius: 6px; border: 1px solid var(--c);
    background: color-mix(in srgb, var(--c) 22%, var(--panel2)); color: var(--text); font-size: .74rem; display: flex; align-items: center; cursor: grab; touch-action: none; overflow: hidden; }
  .it::before { content: ''; position: absolute; left: -1px; top: -5px; bottom: -5px; width: 2px; background: var(--c); }
  .it.bar { max-width: none; }
  .it.sel { outline: 2px solid var(--accent); outline-offset: 1px; z-index: 2; }
  .it .t { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; }
  .end { position: absolute; right: 0; top: 0; bottom: 0; width: 8px; cursor: ew-resize; background: color-mix(in srgb, var(--c) 50%, transparent); }
  /* (not .head: the palette's heading row is a .head too, and became this line down the whole page) */
  .playhead { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--green); box-shadow: 0 0 8px #45d85c88; z-index: 3; cursor: ew-resize; touch-action: none; }
  /* a grab wider than the line, all the way down over the lanes */
  .playhead::before { content: ''; position: absolute; top: 0; bottom: 0; left: -7px; width: 16px; }
  .playhead.held, .playhead:hover { box-shadow: 0 0 0 1px #45d85c66, 0 0 12px #45d85caa; }
  .mark { flex: none; display: inline-flex; align-items: center; margin-right: .25rem; pointer-events: none; }
  .mark.hazard, .mark.winch { color: var(--orange); }
  .mark.once { font-size: .64rem; font-weight: 700; padding: 0 .2rem; border-radius: 3px; background: #ffffff1c; }
  .recp .rdot { width: .55rem; height: .55rem; border-radius: 50%; background: var(--muted, #888); display: inline-block; margin-right: .3rem; }
  .recp.on { color: var(--hot-ink, #ff6b6b); border-color: #ff6b6b88; } .recp.on .rdot { background: #ff6b6b; }
  .armed.on { color: var(--pink); border-color: #f33abc88; background: #f33abc1a; }
  .drop { position: absolute; top: 0; bottom: 0; width: 2px; background: var(--accent); pointer-events: none; }
  .empty { margin: 0; }
  .err { color: var(--pink); font-size: .82rem; margin: .2rem 0 0; }
  .dl { display: flex; align-items: center; gap: .4rem; margin: .2rem 0 0; font-size: .8rem; color: var(--muted); flex-basis: 100%; }
  .dl progress { flex: 1; max-width: 12rem; accent-color: var(--accent); }
  .song .dl span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .again { padding: 0 .2rem; color: var(--accent); text-decoration: underline; }
  .credit { margin: 0; font-size: .8rem; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .credit a { color: var(--muted); }
  @media (max-width: 760px) {
    .tlv { grid-template-columns: 1fr; grid-template-rows: auto minmax(0, 1fr); }
    .pal { max-height: 30vh; }
    .preview { display: none; }
    .main { grid-template-rows: auto minmax(160px, 1fr) auto; }
  }
  /* (a tablet: the level openers were 38x13 px, the tempo halves 24 wide, Sound here 20 high) */
  @media (pointer: coarse) { .nl .open, .octave button, .vol .snd { min-height: 36px; min-width: 36px; } }
  /* (a finger: the song's parts and the time around it 44 px high on a taller ruler, R33-11; they
     were 16 px. The tracks take one finger along them, two to zoom and pan) */
  @media (pointer: coarse) {
    .ruler, .nr { height: 106px; }
    .sec, .span { height: 44px; line-height: 44px; font-size: .74rem; }
    .loopband { top: 59px; }
    .wave { top: 61px; }
    .tracks { touch-action: pan-y; }
  }
</style>
