<script module lang="ts">
  import type * as T from 'three';
  // The heavy part of the 3D world outlives the view that shows it. Program, Timeline and Live each
  // have a stage; going from one to the next hands the world on (the graphics context with every
  // shader built, the room, the band and the crowd, the rig), it isn't built again on every tab.
  // Switched to 2D it goes back to the graphics chip; one nobody takes up again goes after 3 minutes.
  export interface KeptWorld {
    renderer: T.WebGLRenderer; canvas: HTMLCanvasElement; scene: T.Scene; camera: T.PerspectiveCamera; wash: T.SpotLight[];
    venue: ReturnType<typeof import('./venue').buildVenue>; rig: import('./rig').Rig; particles: import('./particles').Particles;
    builtRoom: string; builtAct: 'band' | 'dj' | 'none'; shape: string | null; free: () => void;
    // your own venue model in its scene (and which stored file it is): read once per world
    custom: T.Object3D | null; customFor: string;
  }
  let kept: KeptWorld | null = null, keptTimer: ReturnType<typeof setTimeout> | undefined;
  // stages up now, and one that started while another was still up, waiting for its world (the
  // next view can start before the last one has closed)
  let alive = 0, waiting: ((w: KeptWorld | null) => void) | null = null;
  function park(w: KeptWorld) {
    if (waiting) { const f = waiting; waiting = null; f(w); return; }
    if (kept) kept.free();
    kept = w;
    clearTimeout(keptTimer);
    keptTimer = setTimeout(() => { kept?.free(); kept = null; }, 180_000);
  }
  function takeKept() { const w = kept; kept = null; clearTimeout(keptTimer); return w; }
  // (and how many venue models were read from their files, all stages together)
  let modelReads = 0;
  export const countModelRead = () => ++modelReads;
  export const modelReadCount = () => modelReads;
  // (for the e2e, in development only: whether a world is waiting, and one let go now as after its 3 minutes)
  export const keptHooks = import.meta.env.DEV ? { waiting: () => !!kept, free: () => { clearTimeout(keptTimer); kept?.free(); kept = null; } } : null;
</script>

<script lang="ts">
  import { how } from '../app/platform';
  import { AMBIENT_3D, CAM_3D, GLOW_3D, HAZE_3D, RENDER_OPTS, SCREENS_LIVE, SEL_PANEL_OPEN, SPILL_3D, VIDEO_SIZE } from '../store/kept';
  // The stage in 3D: the venue, the lights as they are right now (beams in the haze, pools on the
  // deck, moving heads turning), the effect machines' confetti, bubbles, flames and sparks. Drag to
  // look around; click a light to select it (the same selection as the 2D stage). Move and Turn
  // put a light where it really hangs (it snaps onto a truss or the deck); Aim points the selected
  // moving heads at the spot you click. Loaded only when opened (three.js is big).
  import { getContext, onDestroy, tick, untrack } from 'svelte';
  import * as THREE from 'three';
  import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
  import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
  import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
  import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
  import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
  import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
  import { ExposureMeter } from './exposure';
  import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
  import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
  import { getModel, putModel } from '../store/audio';
  import type { VenueModel } from '../model/types';
  import { app, newId } from '../app.svelte';
  import { load } from '../perf/load.svelte';
  import { ui, dismiss, dialogOpen } from '../ui/ui.svelte';
  import Icon from '../ui/Icon.svelte';
  import { canRecord, clock, extOf, FPS, megabytes, pickFormat, saveVideo, stutterNote, tallFov, Take, takeSize, VIDEO_SIZES, videoBits, videoName, type VideoSize } from './recorder';
  import { ATLAS_CELLS, ATLAS_SIZE, drawAtlas, GOBOS } from './gobos';
  import { loadGoboFonts } from './goboFonts';
  import { boardReach, calMarks, mountSpot, MOUNT_REACH, restAt } from '../model/fixtureSetup';
  import { footprint, reachTo, trussLines, type Miss } from '../model/aimHelp';
  import { spotOf } from '../model/keepAim';
  import { fromWire, type Rig as LineRig } from '../model/lineUp';
  import { buildVenue } from './venue';
  import { frameTook, rendererIs } from '../perf/gpu';
  import { OwnRig, middleOf } from './ownRig';
  import { DrawnCamera } from './drawnCamera';
  import { carriedBy, connectedSet, continueTruss, cornersOf, deckSize, freeEnd, hungOn, lowestDrop, moveRig, moveSet, setCentre, towersForEnds, trussTurn, turnSet, newDeck, newTower, newTruss, orderAlong, resizeRig, seqAfter, shifted, snapDeck, snapEnds, snapTurn, spreadAlong, towersUnder, trussLen, turnRig, unheld, withDeckSize, DECK_HEIGHTS, DECK_SIZES, TRUSS_LENGTHS, TURN_SNAP, type RigDeck, type RigPiece, type RigTruss } from '../model/rigPieces';
  import { Rig, type RigFixture } from './rig';
  import { rigFixtureFull } from './rigOf';
  import { Particles } from './particles';
  import { MirrorDots, type Ball } from './mirrorBall';
  import { aimRot, beamDir, calibrate, faceBand, groundAt, hitFloor, pivotOf, toWorld, DECK, onDeck, roomFor, showDecks, showRoom, showWalls, hitRoom, stageSize, STAGE_SIZE, TRUSS_HANG, W, worldToPlan, type Room, type RoomId, type Rot, type V3, type ViewKey } from './geometry';
  import { CAM_MODES, castOf, direct, isCamMode, LENS, newMemory, partAt, shotOfLights, trussOf, type CamMode, type Cast, type Part } from './director';
  import { sectionStarts } from '../timeline/beat';
  import { mountThem } from '../ui/actions';
  import { spanOf, type Timeline } from '../model/timeline';
  import type { Fixture, Resolved, Show, Values } from '../model/types';
  import { AUDIO_CODECS, ChunkFile, CODEC_NAMES, frameCount, RENDER_FPS, RENDER_ORDER, RENDER_SIZES, renderBits, renderName, timeLeft, tooBig, VIDEO_CODECS, type CardLimits, type RenderFps, type RenderSize } from '../render/offline';
  import { ShowAt } from '../render/showAt';
  import { mixSong } from '../render/audio';

  let { readonly = false }: { readonly?: boolean } = $props();
  let host = $state<HTMLDivElement>();
  let cvHost = $state<HTMLDivElement>();
  let canvas = $state<HTMLCanvasElement>();
  type Mode = 'select' | 'move' | 'turn' | 'aim' | 'calib' | 'measure';
  let mode = $state<Mode>('select');
  // the glow round bright lights and the haze in the air: two sliders, kept per browser
  let glow = $state(GLOW_3D.get());
  let hazeAmt = $state(HAZE_3D.get());
  // the LED screens beside the stage show the Broadcast camera live (off: the band's name, painted)
  let liveScreens = $state(SCREENS_LIVE.get());
  function setLiveScreens(on: boolean) { liveScreens = on; SCREENS_LIVE.set(on); }
  // the room's own light (the night sky, the house, reflections): how much of the venue you see
  // besides your lights. On a curve like the eye's (most of the slider is the dark end); 1 is a
  // little more than it always had, it starts at about a third of that
  let ambient = $state(AMBIENT_3D.get());
  // how much your lights light up the room round them (the band, the deck, the walls, the haze's
  // glow): 1 as it always was, 0 only their beams and the light where they land
  let spill = $state(SPILL_3D.get());
  const ambLight = (s: number) => 1.25 * Math.pow(s, 2.2);
  let hemi: THREE.HemisphereLight | undefined, keyLight: THREE.DirectionalLight | undefined;
  let houseOf: THREE.Object3D | undefined, houseMats: THREE.MeshBasicMaterial[] = [];
  const lightest = (ms: THREE.MeshBasicMaterial[]) => (ms.length ? Math.max(...ms.map((m) => Math.max(m.color.r, m.color.g, m.color.b))) : null);
  let full = $state(false);

  // the built-in room: the big stage in a hall, or a small club / pub (geometry.ts ROOMS)
  const room = $derived(roomFor(app.show.settings.stage3d));
  // your own truss and towers (model/rigPieces.ts): drawn by ownRig; one of them selected at a time,
  // apart from the lights (selecting one lets go of the other)
  const rigNow = $derived(app.show.settings.stage3d?.rig ?? []);
  let pieceSel = $state<string | null>(null);
  // more than one piece at once: a whole structure (double-click a piece, or its panel's "Whole
  // structure": model/rigPieces.ts connectedSet), or pieces Shift+clicked onto the selection. The
  // gizmo moves and turns them all together. Empty: just pieceSel (it's always one of them).
  let pieceMulti = $state<string[]>([]);
  const pieceSet = $derived(pieceMulti.length > 1 ? pieceMulti : pieceSel ? [pieceSel] : []);
  // a truss lit up while its entry in the lights' "Hang on truss…" list is under the pointer
  let hoverTruss = $state<string | null>(null);
  // "Pick lights to hang…" on the selected truss: clicks on lights toggle them in pickIds (not the
  // selection, that would let go of the truss); Done spreads them on it
  let pickFor = $state<string | null>(null);
  let pickIds = $state<string[]>([]);
  const ownRig = new OwnRig();
  // every light as the 3D stage needs it (rebuilt when the lights, their types or places change)
  // (a light without a 3D place of its own goes where its plan position puts it in this room)
  const fixtures = $derived.by((): RigFixture[] => app.show.fixtures.map((f) => rigFixtureFull(f, app.modeOf(f.id), app.kinds[f.id] ?? 'other', app.types.get(f.typeId), room)));
  // (what the winches hold on the wire is only asked for with winches in the rig: every light, every frame)
  const hasWinch = $derived(fixtures.some((f) => !!f.winch));

  // The gobo patterns, drawn once for the page into one texture (gobos.ts), with the symbol fonts
  // that come with the app (until they're in, the beams have no gobos)
  let goboAtlas: { canvas: HTMLCanvasElement; tex: THREE.CanvasTexture; empty: string[] } | null = null;
  async function makeGobos() {
    if (goboAtlas) return goboAtlas;
    await loadGoboFonts();
    const canvas = document.createElement('canvas');
    drawAtlas(canvas);
    // (a pattern that drew nothing: said by the tests, not hidden)
    const c = canvas.getContext('2d', { willReadFrequently: true })!, empty: string[] = [];
    GOBOS.forEach((g, i) => {
      const d = c.getImageData((i % ATLAS_CELLS) * ATLAS_SIZE, Math.floor(i / ATLAS_CELLS) * ATLAS_SIZE, ATLAS_SIZE, ATLAS_SIZE).data;
      let lit = 0;
      for (let k = 0; k < d.length; k += 4) if (d[k] > 128) lit++;
      if (lit < ATLAS_SIZE * ATLAS_SIZE * 0.01) empty.push(g.id);
    });
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    return (goboAtlas = { canvas, tex, empty });
  }

  let renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, controls: OrbitControls, gizmo: TransformControls;
  let composer: EffectComposer, bloom: UnrealBloomPass;
  let rig: Rig, particles: Particles, venue: ReturnType<typeof buildVenue>;
  let wash: THREE.SpotLight[] = [];
  let crowdLamp: THREE.SpotLight | undefined, crowdLevel = 0;
  const audCol = new THREE.Color();
  const deckFront = () => room.deck.z1;          // (the stage's front edge, where the crowd light hangs)
  const roomNow = () => room;
  // the mirror balls: the show's own on their DMX motors, else the room's (its ball and chain hidden
  // while one of the show's hangs, so there are never two)
  function ballsNow(): Ball[] {
    const own = rig.mirrorBalls, room = (venue as { mirrorBalls?: Ball[] }).mirrorBalls ?? [];
    for (const b of room) if (b.holder) b.holder.visible = !own.length;
    return own.length ? own : app.show.settings.stage3d?.hideVenue ? [] : room;
  }
  let mirrorDots: MirrorDots | undefined;
  // (the air is never pure black: a hall has some light in it, even between looks)
  const DARK = new THREE.Color(0x07090d), fogCol = new THREE.Color();
  const overlay = new THREE.Scene();       // drawn after the glow: the gizmo, the Measure line
  // (about once a second: the eye's adapting is slow anyway, and each read costs the page a moment)
  let meter: ExposureMeter | undefined;
  // the middle brightness the exposure aims for (a dark venue: low key; measured so the Front view
  // of the demo sits at about the exposure it always had)
  const EXPOSURE_KEY = 0.024;
  const proxy = new THREE.Object3D();
  let raf = 0, last = performance.now(), haze = 0.45, smokeIn = 0;

  // the camera views (where each one is depends on the room: geometry.ts ROOMS)
  const VIEWS: Record<ViewKey, string> = { front: 'Front', foh: 'FOH', side: 'Side', top: 'Top', band: 'From the stage' };
  let camSaved = 0;
  // (which room it was in: a new show's stage isn't looked at from the spot of the last one's)
  const camRoom = () => `${app.show.settings.stage3d?.room ?? 'hall'}:${room.walls.x}:${room.walls.z1}:${room.D}`;
  function keepCam() {
    const now = performance.now();
    if (now - camSaved < 250) return;
    camSaved = now;
    CAM_3D.set({ p: camera.position.toArray().map((v) => +v.toFixed(3)), t: controls.target.toArray().map((v) => +v.toFixed(3)), cam: camMode, pick: camPick, room: camRoom() });
  }
  // ---- views saved with the show: where the camera is now, by a name; one Undo each
  async function saveView() {
    const n = await ui.ask('Save this view', `View ${(app.show.settings.stage3d?.views?.length ?? 0) + 1}`, { ok: 'Save the view', body: 'Where the camera is now, kept with the show (for the client: their table, the bride\'s view). Camera moves, Your views, and a click goes back to it.' });
    if (!n?.trim()) return;
    app.checkpoint();
    if (!app.show.settings.stage3d) app.show.settings.stage3d = {};
    const s3 = app.show.settings.stage3d;
    const r3 = (v: THREE.Vector3) => v.toArray().map((x) => +x.toFixed(3)) as [number, number, number];
    s3.views = [...(s3.views ?? []).filter((v) => v.name !== n.trim()), { name: n.trim().slice(0, 60), p: r3(camera.position), t: r3(controls.target) }];
    app.markDirty(0);
    ui.toast(`Saved the view "${n.trim()}"`, 2500);
  }
  function goSaved(v: { p: [number, number, number]; t: [number, number, number] }) {
    camMode = null; lensBack();
    fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(...v.p), t1: new THREE.Vector3(...v.t), at: performance.now(), dur: 700 };
  }
  function dropView(i: number) {
    const s3 = app.show.settings.stage3d;
    if (!s3?.views) return;
    app.checkpoint();
    const keep = s3.views.filter((_, k) => k !== i);
    if (keep.length) s3.views = keep; else delete s3.views;
    app.markDirty(0);
  }
  function view(k: ViewKey) {
    const v = room.views[k]; camMode = null; lensBack();
    camera.position.set(...v.pos); controls.target.set(...v.at); controls.update();
  }

  // ---- the camera moves (director.ts): Tour, and five crews filming the show (Broadcast, Crane,
  // Steadicam, Drone, Band cam). The button starts and stops the one picked; grabbing the stage
  // (a drag, the wheel, a pinch) stops it, a click on a light doesn't. Kept in this tab with the camera.
  let camMode = $state<CamMode | null>(null);     // the one running (null: the camera is yours)
  let camPick = $state<CamMode>('tour');          // the one the button starts
  let camMenu = $state(false);
  const picked = $derived(CAM_MODES.find((m) => m.id === camPick) ?? CAM_MODES[0]);
  let crewMem = newMemory(), grabbing = false, grabFrom: { p: THREE.Vector3; t: THREE.Vector3 } | null = null;
  function startCam(m: CamMode) { camPick = m; camMode = m; crewMem = newMemory(); camMenu = false; camSaved = 0; if (controls) keepCam(); }
  function stopCam() { if (!camMode) return; camMode = null; lensBack(); camSaved = 0; keepCam(); }

  // ---- the camera to the selected lights ("Selected", a light's menu: Show in 3D): it flies there
  // in a moment, far enough back to see them all; grabbing the stage stops it
  let fly: { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; at: number; dur: number } | null = null;
  function focusSel(ids: string[] = app.selected) {
    const fs = fixtures.filter((f) => ids.includes(f.id));
    if (!fs.length || !controls) return false;
    stopCam();
    // (where it goes: director.ts, worked out from the room and the lights alone)
    const { pos, at } = shotOfLights(room, fs, camera.fov);
    fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(pos.x, pos.y, pos.z), t1: new THREE.Vector3(at.x, at.y, at.z), at: performance.now(), dur: 700 };
    return true;
  }
  // asked from elsewhere (a light's menu): once the stage and its lights are there
  let focusSeen = 0;
  $effect(() => {
    const at = ui.focus3d;
    if (!at || at === focusSeen || Date.now() - at > 5000) return;
    // (after the room is built: building it puts the camera at the front)
    // (every built view's stage hears it, only the one on screen goes: the others give up when this one
    // went away, a newer ask came, or after a while; they used to wait, and flew to whatever was
    // picked when shown minutes later, or kept asking for good once gone)
    const go = () => {
      if (gone || ui.focus3d !== at || Date.now() - at > 15000) return;
      if (!controls || !fixtures.length || !holding || builtRoom !== (room.key ?? room.id)) return void setTimeout(go, 100);
      focusSeen = at; requestAnimationFrame(() => focusSel());
    };
    untrack(go);
  });
  // the list of moves (opened from the keys: onto the one running, or the first)
  function openMoves(e: MouseEvent) {
    camMenu = !camMenu;
    if (camMenu && e.detail === 0) void tick().then(() => host?.querySelector<HTMLElement>('.cammoves button.on, .cammoves button')?.focus());
  }
  function closeMoves() { const inside = !!document.activeElement?.closest('.cammoves'); camMenu = false; if (inside) host?.querySelector<HTMLElement>('.caret')?.focus(); }
  // (a grab moves the camera from where the crew had it: more than a nudge, and the crew stops)
  function grabbed() {
    if (!camMode || !grabbing || !grabFrom) return;
    const d = Math.max(0.5, grabFrom.p.distanceTo(grabFrom.t));
    if (camera.position.distanceTo(grabFrom.p) > 0.035 * d || controls.target.distanceTo(grabFrom.t) > 0.035 * d) stopCam();
  }
  // a shot's lens is given against the normal one; resize() sets the normal one (a tall screen and a
  // take have their own), and it comes back when the crew stops
  let lensBase = 0, lensSet = 0;
  function lens(fov: number) {
    if (!lensBase || Math.abs(camera.fov - lensSet) > 1e-6) lensBase = camera.fov;
    const f = (2 * Math.atan((Math.tan((fov * RD) / 2) * Math.tan((lensBase * RD) / 2)) / Math.tan((LENS * RD) / 2))) / RD;
    if (Math.abs(f - camera.fov) > 1e-4) { camera.fov = f; camera.updateProjectionMatrix(); }
    lensSet = camera.fov;
  }
  function lensBack() {
    if (lensBase && camera && Math.abs(camera.fov - lensSet) < 1e-6 && camera.fov !== lensBase) { camera.fov = lensBase; camera.updateProjectionMatrix(); }
    lensBase = 0; lensSet = 0;
  }
  // who's where for the crews (the room's band or DJ, the lights as they're placed now), and the
  // song's parts while the timeline plays
  let cast: Cast | null = null, castFor: unknown = null, castRoom = '';
  function castNow(r: Room): Cast {
    if (!cast || castFor !== fixtures || castRoom !== r.id) { castFor = fixtures; castRoom = r.id; cast = castOf(r.id, fixtures.map((f) => ({ p: f.p, kind: f.look }))); }
    return cast;
  }
  let parts: Part[] = [], partsFor: unknown = null;
  function partNow(tl: Timeline | undefined): Part | null {
    if (!tl || !app.timeline.playing) return null;
    const src = tl.sections?.length ? tl.sections : tl.demo && !tl.audio ? 'demo' : null;
    if (src !== partsFor) { partsFor = src; parts = src === 'demo' ? sectionStarts() : src ? [...src].sort((a, b) => a.at - b.at) : []; }
    return partAt(parts, app.timeline.position);
  }
  // The screens' live picture, like a real show's: what the Broadcast crew films (its own crew, so
  // it cuts on the bar lines whatever your camera does), drawn small, a dozen or so times a second,
  // into one of two pictures while the screens show the other (never the one being drawn). Not at
  // the lowest drawing quality (the painted name instead), nor in a room without screens.
  let pointScale = 400;
  let feed: { cam: THREE.PerspectiveCamera; rt: THREE.WebGLRenderTarget[]; i: number; mem: ReturnType<typeof newMemory>; at: number; frames: number; shot: string } | null = null;
  function feedFrame(t: number, energy: number, frameDt = 1 / 60) {
    const scr = venue.screens;
    if (!scr) return;
    scr.still = load.level < 1;
    if (!liveScreens || load.level < 1) { if (scr.mat.map !== scr.painted) scr.mat.map = scr.painted; return; }
    if (!feed) {
      const mk = () => new THREE.WebGLRenderTarget(512, 288, { type: THREE.HalfFloatType });
      feed = { cam: new THREE.PerspectiveCamera(30, 16 / 9, 0.05, 300), rt: [mk(), mk()], i: 0, mem: newMemory(), at: -1, frames: 0, shot: '' };
    }
    // (a dozen times a second; less on a computer that draws slowly: never more than every fourth frame)
    if (t - feed.at < Math.max(load.level >= 2 ? 1 / 15 : 1 / 8, 4 * frameDt) && t >= feed.at) return;
    feed.at = t;
    const r = room, s = direct('broadcast', r, { t, beat: app.engine.beatCount, energy, part: partNow(app.show.timeline) }, castNow(r), feed.mem), c = feed.cam;
    c.position.set(s.pos.x, s.pos.y, s.pos.z); c.up.set(0, 1, 0); c.lookAt(s.at.x, s.at.y, s.at.z);
    if (s.roll) c.rotateZ(s.roll * RD);
    if (c.fov !== s.fov) { c.fov = s.fov; c.updateProjectionMatrix(); }
    const target = feed.rt[feed.i];
    // (the confetti, sparks and fog the size they are in this small picture)
    particles.setScale(target.height * 0.9);
    renderer.setRenderTarget(target); renderer.render(scene, c); renderer.setRenderTarget(null);
    particles.setScale(pointScale);
    scr.mat.map = target.texture; feed.i ^= 1; feed.frames++; feed.shot = s.cam;
  }
  function feedFree() {
    if (venue?.screens) venue.screens.mat.map = venue.screens.painted;
    for (const rt of feed?.rt ?? []) rt.dispose();
    feed = null;
  }

  // this frame's shot: where the crew has the camera, what it looks at, its lens and roll
  function shoot(t: number, energy: number) {
    const r = room;
    const s = direct(camMode!, r, { t, beat: app.engine.beatCount, energy, part: partNow(app.show.timeline) }, castNow(r), crewMem);
    camera.position.set(s.pos.x, s.pos.y, s.pos.z); controls.target.set(s.at.x, s.at.y, s.at.z);
    camera.up.set(0, 1, 0); camera.lookAt(controls.target);
    if (s.roll) camera.rotateZ(s.roll * RD);
    lens(s.fov);
  }

  // Each view keeps its stage while another view is shown (App.svelte): only the stage on screen
  // has the world and draws. One in a hidden view hands the world on and stops (no frames, no
  // resizes, no listeners on the canvas); its own parts (controls, gizmo, glow passes) wait for it
  // to be shown again. Outside a view (no 'view-shown' context) a stage is always shown.
  const viewShown = getContext<(() => boolean) | undefined>('view-shown');
  const shownNow = $derived(viewShown ? viewShown() : true);
  let ro: ResizeObserver | undefined, gone = false;
  // active: shown (holding the world, or about to get it). holding: has it now; the effects that
  // change the world only run then, and run again when it comes back (the lights, the room, the
  // model may have changed while another view had it)
  let active = false, holding = $state(false), madeFor: THREE.WebGLRenderer | null = null, rigFor: RigFixture[] | null = null;
  // (shown: once its elements are there, see the markup)
  $effect(() => { const on = shownNow && !!host && !!cvHost; untrack(() => (on ? activate() : release())); });
  function activate() {
    if (active || gone) return;
    active = true; alive++;
    const k = takeKept();
    if (k || alive === 1) { start(k); return; }
    // another view's stage still has the world, on its way out: it comes in a moment
    const hand = (w: KeptWorld | null) => { clearTimeout(timer); if (active && !gone) start(w); else if (w) park(w); };
    const timer = setTimeout(() => { if (waiting === hand) waiting = null; if (active && !holding) start(null); }, 400);
    waiting = hand;
  }
  function start(k: KeptWorld | null) {
    if (gone || !active || holding) { if (k) park(k); return; }
    if (k) ({ renderer, canvas, scene, camera, wash, venue, rig, particles, builtRoom, builtAct, shape, custom, customFor } = k);
    else build();
    cvHost!.appendChild(canvas!);
    hemi = scene.getObjectByName('ambient:sky') as THREE.HemisphereLight | undefined;
    keyLight = scene.getObjectByName('ambient:key') as THREE.DirectionalLight | undefined;
    canvas!.setAttribute('aria-label', 'The stage in 3D: drag to look around, click a light to select it');
    canvas!.addEventListener('pointerdown', pdown); canvas!.addEventListener('pointerup', pup); canvas!.addEventListener('dblclick', dbl);
    // (this stage's own parts: made once, woken up again when it's shown again; a world built
    // anew, after the last one went back to the graphics chip, gets new ones)
    if (madeFor !== renderer) {
      // (a world built anew after this stage held an older one: what it looked up in that one, the
      // crowd light, the mirror ball's dots, the GPU timer, is looked up again; the model goes in)
      if (madeFor) { dropParts(); crowdLamp = undefined; mirrorDots = undefined; gpuExt = undefined; gpuQ = []; }
      setup(); madeFor = renderer;
    } else wake();
    // (the lights now: a world handed on has the last view's; a late start missed the first round)
    untrack(() => { const list = fixtures, sig = sigOf(list); rigFor = list; if (sig !== shape) { shape = sig; rig.build(list); } else rig.place(list); });
    holding = true;
    ro = new ResizeObserver(resize); ro.observe(host!); resize();
    raf = requestAnimationFrame(frame);
  }
  // shown again: the camera where the last view left it, the sliders as they're kept now
  function wake() {
    controls.connect(); gizmo.connect();
    scene.add(proxy); scene.add(ownRig.group); scene.add(footGroup);
    lensBase = 0; lensSet = 0;
    restoreCam();
    glow = GLOW_3D.get(); hazeAmt = HAZE_3D.get(); ambient = AMBIENT_3D.get(); spill = SPILL_3D.get();
    liveScreens = SCREENS_LIVE.get();
    composer.setPixelRatio(renderer.getPixelRatio());
    meter?.hold();
    if (import.meta.env.DEV) (window as unknown as { __stage3d: unknown }).__stage3d = devHook;
  }
  // its view hidden: the world goes on to the view shown now (or waits for it)
  function release() {
    if (!active) return;
    active = false; alive--;
    if (!holding) return;                    // (still waiting for it: it's passed on when it comes)
    if (take) void stopRecording(true, true); // (a take running: saved as it is)
    if (rendering) renderStop = true;         // (a render: stopped, nothing saved)
    camSaved = 0; keepCam();
    cancelAnimationFrame(raf); clearInterval(hiddenDraw); hiddenDraw = 0;
    ro?.disconnect(); ro = undefined;
    gizmo.detach(); controls.disconnect(); gizmo.disconnect(); offDocument(controls);
    if (import.meta.env.DEV && (window as unknown as { __stage3d?: unknown }).__stage3d === devHook) delete (window as unknown as { __stage3d?: unknown }).__stage3d;
    feedFree();
    freeTargets();
    handOn(true);
  }
  // its picture buffers back to the graphics card while it's hidden (two frames with depth and the
  // glow's chain: about 190 MB for a big panel on a sharp screen, 25 for a small one, kept by every
  // view that ever showed the 3D). Drawn into again, three makes them anew.
  function freeTargets() {
    composer?.renderTarget1.dispose(); composer?.renderTarget2.dispose();
    if (bloom) { for (const r of [...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical, bloom.renderTargetBright]) r.dispose(); }
  }
  // the world leaves this stage: on to the next one (3D still on), or back to the graphics chip
  function handOn(keep: boolean) {
    holding = false;
    canvas?.removeEventListener('pointerdown', pdown); canvas?.removeEventListener('pointerup', pup); canvas?.removeEventListener('dblclick', dbl);
    scene.remove(proxy); scene.remove(ownRig.group); scene.remove(footGroup);
    const s = scene, r = renderer;
    const freeAll = () => { free(s); (s.environment as THREE.Texture | null)?.dispose(); r.dispose(); r.forceContextLoss(); };
    if (keep) { canvas?.remove(); canvas?.classList.remove('take'); park({ renderer, canvas: canvas!, scene, camera, wash, venue, rig, particles, builtRoom, builtAct, shape, custom, customFor, free: freeAll }); }
    else freeAll();
  }
  // OrbitControls listens for Ctrl on the canvas's root node, and lets go of it on the root node it
  // finds then: once Svelte has taken the stage out of the page that's the stage itself, not the
  // document, and the document's listener stayed, holding the controls, this stage and its whole
  // world (about 11 MB every 2D/3D switch). Taken off the document by hand.
  function offDocument(c: OrbitControls) {
    const h = c as unknown as { _interceptControlDown?: EventListener; _interceptControlUp?: EventListener };
    if (h._interceptControlDown) document.removeEventListener('keydown', h._interceptControlDown, { capture: true });
    if (h._interceptControlUp) document.removeEventListener('keyup', h._interceptControlUp, { capture: true });
  }
  // this stage's own parts, for good
  function dropParts() {
    gizmo?.detach(); gizmo?.dispose(); controls?.dispose(); if (controls) offDocument(controls);
    if (gizmo) overlay.remove(gizmo.getHelper());
    composer?.dispose(); bloom?.dispose(); meter?.dispose(); meter = undefined;
  }
  // the world, built (the first 3D stage, or the last one went back to the graphics chip)
  function build() {
    canvas = document.createElement('canvas');
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    rendererIs(renderer.getContext());       // (the room asks whether it's software GL: this context says, no other made, R37-13)
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x040507);
    scene.fog = new THREE.FogExp2(0x040507, 0.018);
    camera = new THREE.PerspectiveCamera(42, 1, 0.25, 400);
    drawnCam.drawn = false;      // (a new camera: picked from as it is until it's drawn)
    // reflections for the metal and glass (a soft room, dimmed: it's a dark venue)
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.28;
    pm.dispose();
    const sky = new THREE.HemisphereLight(0x7f8ca6, 0x0b0b0e, 0.35); sky.name = 'ambient:sky'; scene.add(sky);
    const key = new THREE.DirectionalLight(0xa8b4cc, 0.35); key.name = 'ambient:key'; key.position.set(-8, 14, 18); scene.add(key);
    // three washes over the deck, coloured by what the lights do on each side (the band and the
    // backdrop take the show's colours; hundreds of real lights would be far too slow)
    wash = [-1, 0, 1].map((s) => { const l = new THREE.SpotLight(0xffffff, 0, 40, 0.55, 0.6, 1.2); l.position.set(s * 5, 11, 7); l.target.position.set(s * 3.5, DECK, -0.5); scene.add(l, l.target); return l; });
    // and one over the crowd from the front of the stage: what points at the audience (blinders, a
    // PAR turned out) lights them, in its colour (the washes only ever lit the deck: a blinder hit
    // was a white line at the stage's edge and a crowd in the dark)
    { const l = new THREE.SpotLight(0xffffff, 0, 60, 1.0, 0.75, 1.0); l.name = 'crowd light'; scene.add(l, l.target); }
    // what a mirror ball throws round the room (mirrorBall.ts)
    scene.add(new MirrorDots().group);
    venue = buildVenue({ room: room.id, band: bandShown, act, custom: room }); builtRoom = room.key ?? room.id; builtAct = act; showRoom(room);
    scene.add(venue.group);
    // (a new rig: built for the lights, whatever this stage's last world had: with that one's
    // signature still here it was only placed, never built, and threw on every frame)
    rig = new Rig(); scene.add(rig.group); shape = null;
    custom = null; customFor = ''; customLoading = '';      // (a new world: no model in it yet)
    { const r = rig; void makeGobos().then((a) => { if (rig === r) r.setGobos(a.tex); }); }
    particles = new Particles(); scene.add(particles.group);
  }
  // what each stage has of its own: the camera controls, the gizmo, the glow
  function setup() {
    controls = new OrbitControls(camera, canvas!);
    controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 0.4; controls.maxDistance = 120;
    // (the wheel or a pinch zooms towards what you point at: right up to a light or the band)
    controls.zoomToCursor = true;
    gizmo = new TransformControls(camera, canvas!);
    gizmo.setSize(1.15);
    gizmo.addEventListener('dragging-changed', (e) => {
      const on = (e as unknown as { value: boolean }).value;
      controls.enabled = !on;
      // (one undo step for the whole drag: no saves half-way through it)
      // (a piece of your truss: it and what hangs on it, see pieceGrab)
      if (on && gizmoOn === 'piece' && pieceSel) { pieceGrab(pieceSel, gizmo.mode === 'rotate' ? 'turn' : 'move', pieceMulti.length > 1 ? [...pieceMulti] : undefined); return; }
      if (!on && pieceDrag) { pieceDrop(); return; }
      if (on) { app.checkpoint(); app.holdUndo = true; grab(); } else { app.holdUndo = false; if (gizmo.mode === 'translate') snapAll(); dragStart = null; app.markDirty(0); app.lightsMoved(movedFrom); movedFrom = []; }
    });
    gizmo.addEventListener('objectChange', () => (pieceDrag ? pieceMoved(shiftHeld) : moved()));
    overlay.add(gizmo.getHelper());
    overlay.add(measGroup); overlay.add(missGroup);
    scene.add(proxy); scene.add(ownRig.group); scene.add(footGroup);
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    meter = new ExposureMeter(45);
    composer.addPass(meter);
    bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), glow, 0.4, 0.62);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
    restoreCam();
    controls.addEventListener('change', keepCam);
    controls.addEventListener('start', () => { grabbing = true; fly = null; grabFrom = { p: camera.position.clone(), t: controls.target.clone() }; });
    controls.addEventListener('end', () => { grabbing = false; grabFrom = null; });
    controls.addEventListener('change', grabbed);
    // for the tests (dev only): what can't be read off the pixels (the shown stage's)
    if (import.meta.env.DEV) (window as unknown as { __stage3d: unknown }).__stage3d = devHook = {
      stats: () => ({ fixtures: fixtures.length, beams: rig.beamCount, particles: particles.count, fog: particles.fog, drawn: drawnFrames, crowdLight: crowdLevel }),
      // a band member's right hand (the band stands still without music)
      band: () => (venue as { band?: { handAt: (s: 'L' | 'R') => THREE.Vector3 }[] }).band?.[1]?.handAt('R').toArray() ?? null,
      // the screens: the live camera's picture on them (and how many it has drawn, its last shot)
      screens: () => venue.screens ? { live: venue.screens.mat.map !== venue.screens.painted, frames: feed?.frames ?? 0, shot: feed?.shot ?? '' } : null,
      cam: () => ({ p: camera.position.toArray(), t: controls.target.toArray() }),
      screenOfPoint: (p: V3) => { const v = new THREE.Vector3(p.x, p.y, p.z).project(drawnCam.of(camera)), r = canvas!.getBoundingClientRect(); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }; },
      screenOf: (id: string) => { const f = fixtures.find((x) => x.id === id)!; const v = new THREE.Vector3(f.p.x, f.p.y, f.p.z).project(drawnCam.of(camera)), r = canvas!.getBoundingClientRect(); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }; },
      aimError: (p: V3) => Math.max(0, ...fixtures.filter((f) => f.kind === 'mover' && app.selected.includes(f.id)).map((f) => {
        // (from the head's pivot, where the beam really turns from)
        // (how far p is from the beam's line: on the deck, on the cyc or on a wall alike)
        const v = app.stageNow[f.id], d = beamDir(typeof v?.pan === 'number' ? v.pan : 0.5, typeof v?.tilt === 'number' ? v.tilt : 0.5, f.rot, f.optics), o = pivotOf(f.p, f.rot);
        const w = { x: p.x - o.x, y: p.y - o.y, z: p.z - o.z }, t = w.x * d.x + w.y * d.y + w.z * d.z;
        return Math.hypot(w.x - d.x * t, w.y - d.y * t, w.z - d.z * t);
      })),
      // the scene as the bloom gets it (linear light, before tone mapping), in full floats: NaN and
      // values past what the half-float buffers hold (65504) turn into black blocks after the blur
      hdr: (w = 480) => {
        const h = Math.max(1, Math.round(w / Math.max(0.1, camera.aspect)));
        const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType });
        renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null);
        // (the exposure meter's background read may have left a pixel buffer bound: then this read
        // would silently give zeros)
        const gl = renderer.getContext() as WebGL2RenderingContext;
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        const px = new Float32Array(w * h * 4); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); rt.dispose();
        let nan = 0, over = 0, max = 0, sum = 0;
        for (let i = 0; i < px.length; i++) { const v = px[i]; if (v !== v) nan++; else if (v > 65504) over++; else { if (v > max) max = v; if ((i & 3) !== 3) sum += v; } }
        // (mean: the picture's average light, red, green and blue alike: how dark a dark stage is)
        return { nan, over, max, mean: sum / (w * h * 3), pixels: w * h };
      },
      internals: { THREE, renderer, scene, camera, controls, composer, bloom, view, meter, overlay, gizmo },
      flying: () => !!fly,
      measure: () => (meas ? { a: { ...meas.a }, b: meas.b ? { ...meas.b } : undefined, said: measSaid } : null),
      // the room and its people, what the band's banners show; the take running (its frame count)
      venue: () => ({ room: venue.room, key: builtRoom, crowd: venue.crowdCount, group: venue.group.uuid, band: venue.bandInfo(), deck: { ...room.deck }, truss: room.truss.map((t) => ({ ...t })) }),
      where: (id: string) => { const f = fixtures.find((x) => x.id === id); return f ? { ...f.p } : null; },
      // your own truss: the pieces, the one selected, where one's middle is on screen; moveRig moves
      // one by d as the gizmo's drag does (the same grab, move and let go: what hangs on it goes along)
      rig: () => ({ pieces: $state.snapshot(rigNow), sel: pieceSel, set: [...pieceSet], lit: hoverTruss, picking: pickFor ? [...pickIds] : null, drawn: ownRig.pieceCount, corners: cornersOf(rigNow), cornersDrawn: ownRig.cornerCount }),
      screenOfPiece: (id: string) => { const p = rigNow.find((r) => r.id === id); if (!p) return null; const v = middleOf(p).project(drawnCam.of(camera)), r = canvas!.getBoundingClientRect(); return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height }; },
      moveRig: (id: string, d: V3) => shiftPiece(id, d),
      // turnRig turns one by deg about its middle as the gizmo's Turn drag does (snapped to 15° unless
      // free, as with Shift held); length, height and spreading lights as the panels do them
      turnRig: (id: string, deg: number, free = false) => turnPiece(id, deg, free),
      // a whole structure: select it as a double-click does; the selected set moved / turned as the
      // gizmo's drag does (the same grab, move and let go)
      lastClick: () => lastClick,
      selectPiece: (id: string) => { if (!rigNow.some((r) => r.id === id)) return false; app.selectNone(); pieceSel = id; pieceMulti = []; return true; },
      selectStructure: (id: string) => selectStructure(id),
      togglePiece: (id: string) => togglePiece(id),
      moveSel: (d: V3) => shiftSet(d),
      turnSel: (deg: number, free = false) => turnSetBy(deg, free),
      // picking lights to hang on the selected truss: a click on a light, as in 3D
      pickLight: (id: string) => { if (!pickFor) return false; pickIds = pickIds.includes(id) ? pickIds.filter((x) => x !== id) : [...pickIds, id]; return true; },
      // the stage kit: a truss on at the selected one's free end, a deck, a deck's size and height
      continueTruss: (id: string, turn: 'left' | 'straight' | 'right') => continueAt(id, turn),
      addDeck: () => addDeck(),
      setDeckSize: (id: string, w: number, d: number) => setDeckSize(id, w, d),
      setDeckHeight: (id: string, h: number) => setDeckHeight(id, h),
      setLength: (id: string, len: number) => setLength(id, len),
      setHeight: (id: string, h: number) => setHeight(id, h),
      spreadOn: (id: string, ids?: string[]) => spreadOn(id, ids ?? [...app.selected]),
      take: () => take,
      // a moving head where its motors are (degrees), and the haze the beams get now
      head: (id: string) => rig.headOf(id),
      marks: () => rig.marksNow(),
      // the aim helpers: point the selection at a spot (as a click there does), who couldn't; where a
      // head's beam lands for what's on the wire (pan/tilt 0..1 as the motors get them); the footprints
      aimSpot: (p: V3, name = 'Spot') => aimSpot(p, name),
      misses: () => $state.snapshot(misses),
      spotOfWire: (id: string, w: { pan: number; tilt: number }) => { const f = app.show.fixtures.find((x) => x.id === id); return f ? spotOf(f, lineRig(), fromWire(f, w)) : null; },
      footprints: () => ({ on: footOn, shown: footGroup.visible, count: footFill.count, list: footList.map((x) => ({ ...x, c: { ...x.c } })), ms: footRuns ? footMs / footRuns : 0, runs: footRuns }),
      spill: () => ({ spill, washes: wash.map((w) => w.intensity) }),
      gobo: (id: string) => rig.goboOf(id),
      beam: (id: string) => rig.beamOf(id),
      bar: (id: string) => rig.barOf(id),
      barSize: (id: string) => rig.barSizeOf(id),
      fixedSize: (id: string) => rig.fixedSizeOf(id),
      winch: (id: string) => rig.winchOf(id),
      gobos: () => (goboAtlas ? { count: GOBOS.length, empty: [...goboAtlas.empty], size: goboAtlas.canvas.width } : null),
      rendering: () => (rendering ? { ...rendering } : null),
      // (the last render's sound: how long, and how loud its first two seconds are, RMS)
      lastMix: () => lastMix,
      // (the next renders at this size instead of the panel's: a test of the sound or the camera
      // needn't encode 1080p in software, R37-9; null: the panel's again)
      renderAt: (w: number | null, h = 0) => { testSize = w ? { w, h } : null; },
      // (the next renders settle for this many seconds instead of SETTLE: 4K drawn in software takes
      // seconds a frame, and the 50 frames of the settle are what made that test take 10 minutes under
      // load, R60-F1; null: SETTLE again)
      renderSettle: (s: number | null) => { testSettle = s; },
      // (where the light landed in the last frame: on the floor and the deck, or on walls)
      pools: () => ({ walls: rig?.wallPools ?? 0 }),
      // (how the toolbar fits: its tier by the width, and how many steps smaller it had to go)
      toolsFit: () => ({ tier, squeeze, over: toolsEl ? toolsEl.scrollWidth - toolsEl.clientWidth : 0, overWas: [...overWas] }),
      // (the lit lights of the last frame: where each shines from and to, how wide and bright)
      // the stage machinery: each curtain's and fly bar's motor, how far it has got (m) of its travel
      parts: () => ({ lamp: !!crowdLamp && crowdLamp.parent === scene, dots: !!mirrorDots && mirrorDots.group.parent === scene, meter: !!meter && (!meter.context || meter.context === renderer.getContext()) }),
      model: () => ({ reads: modelReadCount(), inScene: !!custom && custom.parent === scene, id: custom?.uuid ?? null, geometries: renderer.info.memory.geometries }),
      mirror: () => ({ dots: mirrorDots?.lastDots ?? 0, hit: mirrorDots?.lastHit ?? [], spin: ballsNow().map((b) => +b.obj.rotation.y.toFixed(3)), tilt: ballsNow().map((b) => +b.obj.rotation.x.toFixed(4)),
        // (where it's turned on screen: its matrix, which a frozen ball never updates whatever its rotation says)
        drawn: ballsNow().map((b) => +Math.atan2(b.obj.matrixWorld.elements[8], b.obj.matrixWorld.elements[10]).toFixed(3)) }),
      machinery: () => fixtures.filter((f) => f.cloth).map((f) => ({ name: f.name, look: f.look, at: rig.winchOf(f.id) ?? 0, travel: f.winch?.travel ?? 0, picture: f.cloth?.picture })),
      looks: () => fixtures.map((f) => ({ name: f.name, look: f.look, profile: f.profile?.name ?? null })),
      lit: () => (rig?.lit ?? []).map((l) => ({ key: l.key, p: l.p.toArray().map((v) => +v.toFixed(2)), d: l.d.toArray().map((v) => +v.toFixed(2)), deg: Math.round(l.deg), level: +l.level.toFixed(2) })),
      haze: () => haze,
      ambient: () => ({ sky: hemi?.intensity, key: keyLight?.intensity, env: scene.environmentIntensity, walls: lightest(houseMats.filter((m) => m.userData.houseLeast === undefined)), glass: lightest(houseMats.filter((m) => m.userData.houseLeast !== undefined)) }),
    };
  }
  let devHook: unknown;
  // the camera where it was in this tab (a reload, back from 2D, or as the last view left it): not
  // back at the front
  function restoreCam() {
    const cam = CAM_3D.get() as { p?: number[]; t?: number[]; tour?: boolean; cam?: unknown; pick?: unknown; room?: string } | null;
    if (cam && (!cam.room || cam.room === camRoom()) && cam.p?.length === 3 && cam.t?.length === 3 && [...cam.p, ...cam.t].every(Number.isFinite)) {
      camera.position.set(cam.p[0], cam.p[1], cam.p[2]); controls.target.set(cam.t[0], cam.t[1], cam.t[2]); controls.update();
      // (and the camera move that was running, and the one picked)
      camMode = isCamMode(cam.cam) ? cam.cam : cam.tour ? 'tour' : null;
      if (isCamMode(cam.pick)) camPick = cam.pick; else if (camMode) camPick = camMode;
    } else view('front');
  }
  // closing the 3D stage gives the graphics chip everything back (a fresh one opens next time)
  onDestroy(() => {
    gone = true;
    if (active) { active = false; alive--; }
    ro?.disconnect();
    if (take) void stopRecording(true, true);        // (a take running: saved as it is)
    if (rendering) renderStop = true;
    if (holding && camera && controls) { camSaved = 0; keepCam(); }
    cancelAnimationFrame(raf);
    dropParts();
    ownRig.dispose();
    if (import.meta.env.DEV && (window as unknown as { __stage3d?: unknown }).__stage3d === devHook) delete (window as unknown as { __stage3d?: unknown }).__stage3d;
    if (holding) { feedFree(); handOn(ui.stage3dNow); }
    // (3D switched off with the world parked by a view's stage that went away first: given back)
    else if (!ui.stage3dNow && alive === 0 && kept) { kept.free(); kept = null; clearTimeout(keptTimer); }
  });

  // what's under o goes back to the graphics chip: geometry, materials, their pictures
  function free(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh || (o as THREE.Points).isPoints) {
        m.geometry?.dispose();
        for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) {
          // (cached canvas textures too: three uploads them again for the next stage)
          for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
          mat.dispose();
        }
        if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
      }
    });
  }

  const sizeNow = new THREE.Vector2();
  // (whether the stage has room to be seen: from the resize observer, not asked every frame, which
  // made the browser lay the page out again each time)
  let visible = true;
  function resize() {
    if (!host || !renderer || !holding) return;
    // (a take keeps its own size whatever the window does meanwhile: see record())
    const w = takeSz?.w ?? host.clientWidth, h = takeSz?.h ?? host.clientHeight;
    // (hidden, or folded away: it measures nothing; the canvas keeps its size for when it's back)
    visible = w >= 2 && h >= 2;
    if (!visible) return;
    // (the same size again, e.g. the observer's first call: the canvas isn't made anew)
    const pr = renderer.getPixelRatio();
    renderer.getSize(sizeNow);
    if (sizeNow.x !== w || sizeNow.y !== h || canvas!.width !== Math.floor(w * pr) || canvas!.height !== Math.floor(h * pr)) { renderer.setSize(w, h, false); meter?.hold(); }
    composer.setSize(w, h); camera.aspect = w / Math.max(1, h);
    // (a tall screen sees as much of the stage across as a wide one: the views are made for 16:9)
    // (only a really tall one: a panel a bit narrower than wide keeps the normal lens and its zoom)
    camera.fov = takeFov ?? (camera.aspect < 0.85 ? Math.min(62, 42 * Math.pow(0.85 / camera.aspect, 0.5)) : 42);
    camera.updateProjectionMatrix();
    pointScale = h * 0.9 * renderer.getPixelRatio();
    particles.setScale(pointScale);     // (point sizes are in device pixels)
  }

  // Rebuilt when lights come or go (or change type); only moved when they move (dragging a dozen
  // lights mustn't rebuild every mesh 60 times a second)
  let shape: string | null = null;      // (null: never built, also for no lights at all)
  // (a take of another shape: the canvas letterboxed, see the styles)
  // (a take's or a render's size, not the window's: shown whole, not stretched to the window; a
  // 4K render was drawn twice as wide as it is)
  $effect(() => { canvas?.classList.toggle('take', !!take || !!rendering); });
  // (light lands on the room's walls while the room is there to see: with your own venue model alone, not)
  $effect(() => showWalls(!app.show.settings.stage3d?.hideVenue));
  const sigOf = (list: RigFixture[]) => list.map((f) => `${f.id}:${f.kind}:${f.cells}:${f.sfx ?? ''}:${f.look}`).join();
  $effect(() => {
    // (only the stage holding the world; shown again, it catches up with what changed meanwhile)
    if (!holding) return;
    const list = fixtures, sig = sigOf(list);
    if (!rig) return;
    untrack(() => { if (list === rigFor) return; rigFor = list; if (sig !== shape) { shape = sig; rig.build(list); } else rig.place(list); });
  });
  // your truss as it is now (and which piece is selected); a piece that went (Undo, Delete) is let go
  $effect(() => {
    const list = rigNow, sel = pieceSel, sig = JSON.stringify(list), lit = new Set([...pieceSet, ...(hoverTruss ? [hoverTruss] : [])]);
    if (sel && !list.some((r) => r.id === sel)) { untrack(() => (pieceSel = null)); return; }
    if (!holding) return;
    untrack(() => { void sig; ownRig.set(list, lit); showDecks(list); });
  });
  // (the set: only pieces that are still there, and only while pieceSel is one of them; another piece
  // selected on its own lets go of it. Pick mode ends when its truss isn't the one selected any more)
  $effect(() => {
    const sel = pieceSel, ids = new Set(rigNow.map((r) => r.id));
    untrack(() => {
      if (pieceMulti.length && (!sel || !pieceMulti.includes(sel))) pieceMulti = [];
      else if (pieceMulti.some((id) => !ids.has(id))) pieceMulti = pieceMulti.filter((id) => ids.has(id));
      if (pickFor && pickFor !== sel) { pickFor = null; pickIds = []; }
    });
  });
  // (a light selected: the piece is let go; and a readonly stage never holds one)
  $effect(() => { if (app.selected.length || readonly) untrack(() => (pieceSel = null)); });
  // The gizmo sits at the middle of the selection: Move moves them all, Turn turns each one in its
  // place by the same amount (ten PARs tipped 10° more), one at a time it's that light's own.
  // A piece of your truss selected: the gizmo moves it (Select or Move), with what hangs on it.
  let gizmoOn: 'lights' | 'piece' = 'lights';
  $effect(() => {
    // (only while this stage has the world; on it again when it's shown again)
    if (!holding) return;
    const sel = app.selected, m = mode, piece = pieceSel ? rigNow.find((r) => r.id === pieceSel) : undefined, pieceAt = piece ? JSON.stringify(piece) : '';
    const multi = pieceMulti.length > 1 ? pieceMulti : [], multiAt = multi.length ? JSON.stringify(rigNow.filter((r) => multi.includes(r.id))) : '';
    // (and wherever they are now: after Hang, Reset or Undo it sits on them, not where they were)
    const where = fixtures.filter((x) => sel.includes(x.id)).map((f) => `${f.p.x},${f.p.y},${f.p.z},${f.rot.yaw},${f.rot.pitch},${f.rot.roll}`).join();
    untrack(() => {
      void where; void pieceAt; void multiAt;
      if (!gizmo || dragStart || pieceDrag) return;
      // (a whole structure: the gizmo on its middle; Turn goes round that, 15° steps (a quarter with a deck in it))
      if (multi.length && (m === 'select' || m === 'move' || m === 'turn') && !readonly) {
        gizmoOn = 'piece';
        proxy.position.copy(setMiddle(multi)); proxy.quaternion.identity();
        gizmo.setMode(m === 'turn' ? 'rotate' : 'translate'); gizmo.setSpace('world'); gizmo.setTranslationSnap(0.05);
        gizmo.setRotationSnap(setHasDeck(multi) ? Math.PI / 2 : shiftHeld ? null : TURN_SNAP * RD);
        gizmo.showX = gizmo.showZ = m !== 'turn'; gizmo.showY = true;
        gizmo.attach(proxy);
        return;
      }
      if (piece && (m === 'select' || m === 'move' || m === 'turn') && !readonly) {
        gizmoOn = 'piece';
        // (Turn: a truss goes round its middle about the vertical, the one ring; a tower doesn't turn)
        // (a deck: quarter turns; it slides over the floor, its height is its legs')
        if (m === 'turn' && piece.kind === 'tower') { gizmo.detach(); return; }
        proxy.position.copy(middleOf(piece)); proxy.quaternion.identity();
        gizmo.setMode(m === 'turn' ? 'rotate' : 'translate'); gizmo.setSpace('world'); gizmo.setTranslationSnap(0.05);
        gizmo.setRotationSnap(piece.kind === 'deck' ? Math.PI / 2 : shiftHeld ? null : TURN_SNAP * RD);
        gizmo.showX = gizmo.showZ = m !== 'turn'; gizmo.showY = m === 'turn' || piece.kind !== 'deck';
        gizmo.attach(proxy);
        return;
      }
      gizmoOn = 'lights';
      gizmo.showX = gizmo.showY = gizmo.showZ = true;
      const fs = (m === 'move' || m === 'turn') && !readonly ? fixtures.filter((x) => sel.includes(x.id)) : [];
      if (!fs.length) { gizmo.detach(); return; }
      const c = fs.reduce((a, f) => a.add(new THREE.Vector3(f.p.x, f.p.y, f.p.z)), new THREE.Vector3()).divideScalar(fs.length);
      proxy.position.copy(c);
      if (fs.length === 1) proxy.quaternion.copy(quatOf(fs[0].rot)); else proxy.quaternion.identity();
      gizmo.setMode(m === 'move' ? 'translate' : 'rotate');
      gizmo.setSpace(fs.length === 1 ? 'local' : 'world');
      gizmo.setTranslationSnap(0.05); gizmo.setRotationSnap(Math.PI / 72);
      gizmo.attach(proxy);
    });
  });
  const RD = Math.PI / 180;
  const quatOf = (r: Rot) => new THREE.Quaternion().setFromEuler(new THREE.Euler(r.pitch * RD, r.yaw * RD, r.roll * RD, 'YXZ'));
  const rotOf = (q: THREE.Quaternion): Rot => { const e = new THREE.Euler().setFromQuaternion(q, 'YXZ'); return { yaw: Math.round(e.y / RD * 10) / 10, pitch: Math.round(e.x / RD * 10) / 10, roll: Math.round(e.z / RD * 10) / 10 }; };
  const r1 = (v: number) => Math.round(v * 100) / 100 + 0;      // (+ 0: no -0 in the show file)
  let dragStart: { p: THREE.Vector3; q: THREE.Quaternion; items: { id: string; p: V3; q: THREE.Quaternion }[] } | null = null;
  let movedFrom: Fixture[] = [];   // the lights as they were when the drag began (their beams: app.lightsMoved)
  function grab() {
    movedFrom = $state.snapshot(app.show.fixtures.filter((f) => app.selected.includes(f.id))) as Fixture[];
    dragStart = { p: proxy.position.clone(), q: proxy.quaternion.clone(), items: fixtures.filter((f) => app.selected.includes(f.id)).map((f) => ({ id: f.id, p: { ...f.p }, q: quatOf(f.rot) })) };
  }
  // the gizmo moved or turned: every light in the selection follows (and its plan position too)
  function moved() {
    if (!dragStart) return;
    const d = proxy.position.clone().sub(dragStart.p), qd = proxy.quaternion.clone().multiply(dragStart.q.clone().invert());
    for (const it of dragStart.items) {
      const f = app.show.fixtures.find((x) => x.id === it.id);
      if (!f) continue;
      if (gizmo.mode === 'translate') { f.p3 = { x: r1(it.p.x + d.x), y: r1(Math.max(0, it.p.y + d.y)), z: r1(it.p.z + d.z) }; const pl = worldToPlan(f.p3.x, f.p3.z, room); f.x = pl.x; f.y = pl.y; }
      else { f.p3 ??= { ...it.p }; f.rot = rotOf(qd.clone().multiply(it.q)); }
    }
  }
  // let go close to a truss: they hang on it; close to the deck or the floor: they stand on it
  // (a ring or a matrix on its lower edge); anywhere else they stay where they were let go
  function snapAll() {
    for (const id of app.selected) {
      const f = app.show.fixtures.find((x) => x.id === id), r = fixtures.find((x) => x.id === id);
      if (!f?.p3) continue;
      const rot = f.rot ?? r?.rot ?? { yaw: 0, pitch: 0, roll: 0 };
      const rest = restAt(f.p3, app.kinds[f.id] ?? 'other', r?.shape ? boardReach(r.shape, r.size!, rot) : undefined, room, rigNow);
      if (rest.on === 'air') continue;
      f.p3 = { x: r1(rest.p.x), y: Math.round(rest.p.y * 1000) / 1000, z: r1(rest.p.z) };
      if (app.kinds[f.id] === 'mover' && f.rot) {
        // (a head on the truss hangs; one off it stands on its base, not upside down in the floor)
        if (rest.on === 'truss' && Math.abs(f.rot.roll) < 90) f.rot = { ...f.rot, roll: 180 };
        if (rest.on !== 'truss' && Math.abs(f.rot.roll) >= 90) f.rot = { ...f.rot, roll: 0 };
      }
    }
  }

  // ---- your own truss: add, move (with what hangs on it), delete
  // A truss dragged: every light hanging on it when the drag began goes along by as much (and the
  // towers under its ends); let go, the heads' beams stay on their spots or go with it
  // (app.lightsMoved, the show's pick). One undo step for the drag.
  // A truss turned (Turn): it goes round its middle about the vertical, what hangs on it goes round
  // with it (each light's yaw turned by as much), its towers too; 15° steps, Shift held: free.
  // A whole structure (or pieces picked with Shift) dragged or turned: `ids` all of them, every light
  // on any of them along (model/rigPieces.ts moveSet, turnSet round the set's middle); one undo step.
  let pieceDrag: { id: string; ids?: string[]; how: 'move' | 'turn'; from: THREE.Vector3; start: Parameters<typeof turnRig>[3]; rots: Map<string, Rot>; exact?: boolean } | null = null;
  let shiftHeld = false;
  // the middle of a set of pieces, where the gizmo sits (over the floor: half way up its highest piece)
  function setMiddle(ids: string[]) {
    const c = setCentre(rigNow, ids), ps = rigNow.filter((r) => ids.includes(r.id));
    const top = Math.max(0, ...ps.map((p) => middleOf(p).y));
    return new THREE.Vector3(c.x, top, c.z);
  }
  const setHasDeck = (ids: string[]) => rigNow.some((r) => r.kind === 'deck' && ids.includes(r.id));
  function pieceGrab(id: string, how: 'move' | 'turn' = 'move', ids?: string[]) {
    const rig = $state.snapshot(rigNow) as RigPiece[], p = rig.find((r) => r.id === id);
    if (!p) return;
    app.checkpoint(); app.holdUndo = true;
    const lights = fixtures.map((f) => ({ id: f.id, p: { ...f.p }, yaw: f.rot.yaw }));
    const hung = ids ? [...new Set(rig.filter((r) => ids.includes(r.id)).flatMap((r) => carriedBy(r, lights)))] : carriedBy(p, lights);
    movedFrom = $state.snapshot(app.show.fixtures.filter((f) => hung.includes(f.id))) as Fixture[];
    pieceDrag = { id, ids, how, from: proxy.position.clone(), start: { rig, lights, hung, towers: !ids && p.kind === 'truss' ? towersUnder(p, rig) : [] }, rots: new Map(fixtures.filter((f) => hung.includes(f.id)).map((f) => [f.id, { ...f.rot }])) };
  }
  // the lights a move or turn took along: where they are now (a turn: their yaw too)
  function placeCarried(lights: { id: string; p3: V3; yaw?: number }[]) {
    for (const l of lights) {
      const f = app.show.fixtures.find((x) => x.id === l.id), rot = pieceDrag!.rots.get(l.id);
      if (!f) continue;
      f.p3 = l.p3;
      // (its turn kept as it is: one without its own would be turned again for its new place)
      if (l.yaw !== undefined && rot) f.rot = { ...rot, yaw: l.yaw }; else f.rot ??= rot;
      const pl = worldToPlan(l.p3.x, l.p3.z, room); f.x = pl.x; f.y = pl.y;
    }
  }
  function pieceMoved(free = false) {
    if (!pieceDrag || !app.show.settings.stage3d) return;
    if (pieceDrag.ids) {
      const ids = pieceDrag.ids;
      if (pieceDrag.how === 'turn') {
        const raw = new THREE.Euler().setFromQuaternion(proxy.quaternion, 'YXZ').y / RD;
        const deg = setHasDeck(ids) ? snapTurn(Math.round(raw / 90) * 90, true) : snapTurn(raw, free);
        const r = turnSet(rigNow, ids, deg, pieceDrag.start);
        app.show.settings.stage3d.rig = r.rig; placeCarried(r.lights);
        return;
      }
      const d = proxy.position.clone().sub(pieceDrag.from);
      d.y = Math.max(d.y, lowestDrop(pieceDrag.start.rig, ids));
      const r = moveSet(rigNow, ids, { x: d.x, y: d.y, z: d.z }, pieceDrag.start);
      app.show.settings.stage3d.rig = r.rig; placeCarried(r.lights);
      return;
    }
    if (pieceDrag.how === 'turn') {
      const deg = snapTurn(new THREE.Euler().setFromQuaternion(proxy.quaternion, 'YXZ').y / RD, free);
      const r = turnRig(rigNow, pieceDrag.id, deg, pieceDrag.start);
      app.show.settings.stage3d.rig = r.rig;
      for (const l of r.lights) {
        const f = app.show.fixtures.find((x) => x.id === l.id), rot = pieceDrag.rots.get(l.id);
        if (!f || !rot) continue;
        f.p3 = l.p3; f.rot = { ...rot, yaw: l.yaw };
        const pl = worldToPlan(l.p3.x, l.p3.z, room); f.x = pl.x; f.y = pl.y;
      }
      return;
    }
    const d = proxy.position.clone().sub(pieceDrag.from), p = pieceDrag.start.rig.find((r) => r.id === pieceDrag!.id)!;
    // (not into the floor: a truss's low end stays half a metre up, a tower at least that tall, a
    // deck on its shortest legs)
    if (p.kind === 'deck') d.y = Math.max(d.y, DECK_HEIGHTS[0] - p.h);
    else d.y = Math.max(d.y, 0.5 - (p.kind === 'truss' ? Math.min(p.a.y, p.b.y) : p.h));
    // (a truss end near another's snaps onto it: a corner there; a deck's edge butts onto its neighbour's;
    // not for numbers typed in: those are where it goes)
    if (pieceDrag.exact) { /* as typed */ }
    else if (p.kind === 'truss') {
      const s = snapEnds(shifted(p, d) as RigTruss, pieceDrag.start.rig, pieceDrag.start.towers);
      if (s) d.add(new THREE.Vector3(s.x, s.y, s.z));
    } else if (p.kind === 'deck') {
      const m = shifted(p, d) as RigDeck, at = snapDeck(m, pieceDrag.start.rig);
      d.x += at.x - m.at.x; d.z += at.z - m.at.z;
    }
    const r = moveRig(rigNow, pieceDrag.id, { x: d.x, y: d.y, z: d.z }, pieceDrag.start);
    app.show.settings.stage3d.rig = r.rig;
    placeCarried(r.lights);
  }
  function pieceDrop() {
    // (the pieces as they were when it began: a deck that moved or went up, the old spots on it there)
    const was = pieceDrag?.start.rig;
    app.holdUndo = false; pieceDrag = null; app.markDirty(0);
    app.lightsMoved(movedFrom, was); movedFrom = [];
  }
  // a piece moved by d / a truss turned by deg in one go, through the drag's own grab, move and let go
  // (`exact`: numbers typed in, no snapping onto the next truss's end or deck's edge)
  function shiftPiece(id: string, d: V3, exact = false) {
    const p = rigNow.find((r) => r.id === id);
    if (!p) return false;
    app.selectNone(); pieceSel = id; proxy.position.copy(middleOf(p)); proxy.quaternion.identity();
    pieceGrab(id, 'move'); if (pieceDrag) pieceDrag.exact = exact;
    proxy.position.add(new THREE.Vector3(d.x, d.y, d.z)); pieceMoved(); pieceDrop();
    return true;
  }
  // the selected set (a whole structure) moved by d / turned by deg in one go, as the gizmo's drag does
  function shiftSet(d: V3) {
    const ids = pieceMulti.length > 1 && pieceSel ? [...pieceMulti] : [];
    if (!ids.length) return false;
    proxy.position.copy(setMiddle(ids)); proxy.quaternion.identity();
    pieceGrab(pieceSel!, 'move', ids); proxy.position.add(new THREE.Vector3(d.x, d.y, d.z)); pieceMoved(); pieceDrop();
    return true;
  }
  function turnSetBy(deg: number, free = false) {
    const ids = pieceMulti.length > 1 && pieceSel ? [...pieceMulti] : [];
    if (!ids.length) return false;
    proxy.position.copy(setMiddle(ids)); proxy.quaternion.identity();
    pieceGrab(pieceSel!, 'turn', ids); proxy.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), deg * RD); pieceMoved(free); pieceDrop();
    proxy.quaternion.identity();
    return true;
  }
  // Whole structure: everything joined to the piece (model/rigPieces.ts connectedSet), all selected
  function selectStructure(id: string) {
    const ids = connectedSet(rigNow, id);
    if (!ids.length) return [];
    app.selectNone(); pieceSel = id; pieceMulti = ids.length > 1 ? ids : [];
    return ids;
  }
  // Shift+click on a piece: on to the selection, or off it again
  function togglePiece(id: string) {
    const now = pieceSet;
    app.selectNone();
    if (!now.includes(id)) { pieceMulti = [...now, id]; pieceSel = id; return; }
    const left = now.filter((x) => x !== id);
    pieceMulti = left.length > 1 ? left : [];
    pieceSel = left.length ? left[left.length - 1] : null;
  }
  function turnPiece(id: string, deg: number, free = false) {
    const p = rigNow.find((r) => r.id === id);
    if (!p || p.kind === 'tower') return false;
    app.selectNone(); pieceSel = id; proxy.position.copy(middleOf(p)); proxy.quaternion.identity();
    pieceGrab(id, 'turn'); proxy.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), deg * RD); pieceMoved(free); pieceDrop();
    proxy.quaternion.identity();
    return true;
  }
  // the truss's bottom chord (its lower end) this high: it and what hangs on it go up or down
  function setHeight(id: string, h: number) {
    const p = rigNow.find((r) => r.id === id);
    if (p?.kind !== 'truss' || !Number.isFinite(h)) return false;
    return shiftPiece(id, { x: 0, y: Math.max(0.5, Math.min(room.ceiling - 0.3, h)) - Math.min(p.a.y, p.b.y), z: 0 });
  }
  // another standard length, its middle kept (model/rigPieces.ts resizeRig: its towers go to the new
  // ends; lights that would be past an end are spread out along it)
  function setLength(id: string, len: number) {
    const p = rigNow.find((r) => r.id === id);
    if (p?.kind !== 'truss' || !app.show.settings.stage3d || !(len >= 0.5)) return false;
    const r = resizeRig($state.snapshot(rigNow) as RigPiece[], id, len, fixtures.map((f) => ({ id: f.id, p: { ...f.p } })));
    const ids = r.lights.map((l) => l.id), before = $state.snapshot(app.show.fixtures.filter((f) => ids.includes(f.id))) as Fixture[];
    const wasRig = $state.snapshot(rigNow) as RigPiece[];
    app.checkpoint();
    app.show.settings.stage3d.rig = r.rig;
    for (const l of r.lights) {
      const f = app.show.fixtures.find((x) => x.id === l.id), fr = fixtures.find((x) => x.id === l.id);
      if (!f) continue;
      f.p3 = l.p3; f.rot ??= fr ? { ...fr.rot } : undefined;
      const pl = worldToPlan(l.p3.x, l.p3.z, room); f.x = pl.x; f.y = pl.y;
    }
    app.markDirty(0);
    app.lightsMoved(before, wasRig);
    return true;
  }
  // Lights put on a truss: evenly along it (in the order they come along it, the outer two a quarter
  // metre in from its ends), hung under it as Hang does (a head upside down, a PAR pointing down, a
  // ring by its top, a machine on top, level, towards the band). Their beams: app.lightsMoved.
  function spreadOn(id: string, ids: string[]) {
    const t = rigNow.find((r): r is RigTruss => r.id === id && r.kind === 'truss');
    const list = t ? orderAlong(t, fixtures.filter((f) => ids.includes(f.id))) : [];
    if (!t || !list.length) return 0;
    const before = $state.snapshot(app.show.fixtures.filter((f) => ids.includes(f.id))) as Fixture[];
    app.checkpoint();
    const pts = spreadAlong(t, list.length);
    list.forEach((r, i) => {
      const f = app.show.fixtures.find((x) => x.id === r.id), q = pts[i];
      if (!f) return;
      if (r.fog || r.sfx) { f.p3 = { x: q.x, y: r1(q.y + 0.2), z: q.z }; f.rot = { yaw: faceBand(f.p3), pitch: 0, roll: 0 }; }
      else if (r.shape) { f.p3 = { x: q.x, y: Math.round((q.y - 0.08 - boardReach(r.shape, r.size!, r.rot).above) * 1000) / 1000, z: q.z }; f.rot = { ...r.rot }; }
      else {
        f.p3 = { x: q.x, y: r1(q.y - TRUSS_HANG), z: q.z };
        f.rot = r.kind === 'mover' ? { ...r.rot, roll: Math.abs(r.rot.roll) < 90 ? 180 : r.rot.roll } : { ...r.rot, roll: 0, pitch: Math.max(110, r.rot.pitch) };
      }
      const pl = worldToPlan(f.p3.x, f.p3.z, room); f.x = pl.x; f.y = pl.y;
    });
    app.markDirty(0);
    app.lightsMoved(before);
    return list.length;
  }
  // the lights already on the selected truss, spread out evenly on it again
  const respread = (t: RigTruss) => spreadOn(t.id, hungOn(t, fixtures.map((f) => ({ id: f.id, p: f.p }))));
  // "Pick lights to hang…": clicks on lights pick them (the truss stays selected); Done spreads them on it
  function startPick(id: string) { pickFor = id; pickIds = []; }
  function donePick() {
    const id = pickFor, ids = [...pickIds];
    pickFor = null; pickIds = [];
    return id && ids.length ? spreadOn(id, ids) : 0;
  }
  // "Towers under both ends": a tower under each end that has none (its top at the truss's top)
  function towersBoth(id: string) {
    const add = towersForEnds($state.snapshot(rigNow) as RigPiece[], id, rigSeq());
    if (!add.length) return 0;
    app.checkpoint();
    putRig([...rigNow, ...add], id);
    return add.length;
  }
  // Pieces by numbers: X and Z of its middle (a tower's place), its turn (a truss: which way it runs;
  // a deck: 0 or 90), a tower's height (its top). Through the drag's own path: what's on it goes along
  // and keeps its aim (app.lightsMoved); no snapping onto the next piece, it goes where it's typed.
  function setPieceAt(id: string, k: 'x' | 'z' | 'turn' | 'h', v: number) {
    const p = rigNow.find((r) => r.id === id);
    if (!p || !Number.isFinite(v)) return false;
    if (k === 'turn') {
      if (p.kind === 'tower') return false;
      const now = p.kind === 'truss' ? trussTurn(p) : p.d > p.w + 0.005 ? 90 : 0;
      const want = p.kind === 'deck' ? Math.round(v / 90) * 90 : v, d = snapTurn(want - now, true);
      return d === 0 ? true : turnPiece(id, d, true);
    }
    if (k === 'h') return p.kind === 'tower' ? shiftPiece(id, { x: 0, y: Math.max(0.5, Math.min(room.ceiling, v)) - p.h, z: 0 }, true) : false;
    const m = middleOf(p), lim = 200, w = Math.max(-lim, Math.min(lim, v));
    return shiftPiece(id, { x: k === 'x' ? w - m.x : 0, y: 0, z: k === 'z' ? w - m.z : 0 }, true);
  }
  // the stage's front edge (the room's deck; a room without one: the front of the plan's area)
  const stageFront = () => (room.deck.x > 0 ? room.deck.z1 : room.zc + room.D / 2);
  // how far a point is from it, in words ("2.0 m behind the front")
  function fromFront(z: number) {
    const d = stageFront() - z;
    return Math.abs(d) < 0.15 ? 'over the stage front' : d > 0 ? `${d.toFixed(1)} m behind the front` : `${(-d).toFixed(1)} m in front of the stage`;
  }
  // where a new piece goes: over the middle of the deck (the room's middle without one), a metre
  // under the room's lowest truss (clear of it), at least 2.5 m over what's under it
  function newHeight() {
    const ground = room.deck.x > 0 ? DECK : 0, low = room.truss.length ? Math.min(...room.truss.map((t) => t.y)) - 1 : ground + 4;
    return Math.max(ground + 2.5, Math.min(room.ceiling - 0.8, low));
  }
  const stageMiddle = () => (room.deck.x > 0 ? (room.deck.z0 + room.deck.z1) / 2 : room.zc);
  // (the ids handed out so far are kept, so a piece deleted doesn't give its id to the next one)
  const rigSeq = () => app.show.settings.stage3d?.rigSeq;
  function putRig(list: RigPiece[], sel: string | null) {
    const seq = seqAfter(list, rigSeq());
    app.show.settings.stage3d = { ...app.show.settings.stage3d, rig: list.length ? list : undefined, rigSeq: Object.keys(seq).length ? seq : undefined };
    app.selectNone(); pieceSel = sel;
    app.markDirty(0);
  }
  function addTruss() {
    app.checkpoint();
    const t = newTruss(rigNow, newHeight(), stageMiddle(), 4, rigSeq());
    putRig([...rigNow, t], t.id);
    if (mode !== 'select' && mode !== 'move') mode = 'move';
  }
  // "Add truss at its end": one as long, on from the selected truss's free end, a quarter left or
  // right or straight on; selected, so the next click goes on from its end (a square in 4 clicks)
  function continueAt(id: string, turn: 'left' | 'straight' | 'right') {
    const t = continueTruss($state.snapshot(rigNow) as RigPiece[], id, turn, rigSeq());
    if (!t) return false;
    app.checkpoint();
    putRig([...rigNow, t], t.id);
    return true;
  }
  // A stage deck: 2 x 1 m on 0.4 m legs, on the floor in front of the room's stage (its middle
  // without one); another one butts on to the right of the last
  function addDeck() {
    app.checkpoint();
    const z = room.deck.x > 0 ? room.deck.z1 + 1.5 : room.zc;
    const d = newDeck(rigNow, 0, z, undefined, undefined, rigSeq());
    putRig([...rigNow, d], d.id);
    if (mode !== 'select' && mode !== 'move') mode = 'move';
    return d.id;
  }
  // a deck's size (as turned as it was) and its legs' height (what stands on it goes up or down)
  function setDeckSize(id: string, w: number, d: number) {
    const p = rigNow.find((r): r is RigDeck => r.id === id && r.kind === 'deck');
    if (!p || !app.show.settings.stage3d || !(w > 0 && d > 0)) return false;
    app.checkpoint();
    app.show.settings.stage3d.rig = rigNow.map((r) => r.id === id ? withDeckSize(p, { w, d }) : r);
    app.markDirty(0);
    return true;
  }
  function setDeckHeight(id: string, h: number) {
    const p = rigNow.find((r) => r.id === id);
    if (p?.kind !== 'deck' || !Number.isFinite(h)) return false;
    return shiftPiece(id, { x: 0, y: Math.max(DECK_HEIGHTS[0], Math.min(2, h)) - p.h, z: 0 });
  }
  function addTower() {
    app.checkpoint();
    const under = rigNow.find((r): r is RigTruss => r.id === pieceSel && r.kind === 'truss');
    const t = newTower(rigNow, under, 0, stageMiddle(), newHeight() + 0.3, rigSeq());
    putRig([...rigNow, t], under ? under.id : t.id);
  }
  // Delete: a truss with lights on it asks first, take them down too (deleted as the lights' own
  // Delete does: out of their groups, cues and presets) or leave them where they are, in the air.
  // Either way one Undo puts it all back.
  async function removePiece(id: string) {
    const p = rigNow.find((r) => r.id === id);
    if (!p) return;
    if (p.kind === 'deck') {
      // (a deck: what stood on it comes down onto what's under it, the floor most likely)
      const on = carriedBy(p, fixtures.map((f) => ({ id: f.id, p: f.p }))), rest = rigNow.filter((r) => r.id !== id);
      app.checkpoint();
      for (const fid of on) {
        const f = app.show.fixtures.find((x) => x.id === fid), r = fixtures.find((x) => x.id === fid);
        if (!f || !r) continue;
        f.p3 = { ...r.p, y: r1(Math.max(groundAt(r.p.x, r.p.z, room, rest), r.p.y - p.h + groundAt(r.p.x, r.p.z, room, rest))) };
        f.rot ??= { ...r.rot };
      }
      putRig(rest, null);
      return;
    }
    const hung = p.kind === 'truss' ? hungOn(p, fixtures.map((f) => ({ id: f.id, p: f.p }))) : [];
    if (!hung.length) { app.checkpoint(); putRig(rigNow.filter((r) => r.id !== id), null); return; }
    const n = hung.length, them = n === 1 ? 'it' : 'them';
    const a = await ui.choose(`${n === 1 ? '1 light hangs' : `${n} lights hang`} on it`,
      `Take ${them} down too, or leave ${them} where ${n === 1 ? 'it is' : 'they are'}? Taken down, ${n === 1 ? 'it\'s' : 'they\'re'} deleted, out of the groups, cues and presets too (Undo brings it all back).`,
      `Take ${them} down`, `Leave ${them} there`);
    if (!a || !rigNow.some((r) => r.id === id)) return;
    if (a === 'ok') {
      // (the lights first: their delete marks the step, the truss goes in the same one)
      const r = app.removeFixtures(hung);
      putRig(rigNow.filter((x) => x.id !== id), null);
      app.toastUndo(`Took the truss down with ${n === 1 ? '1 light' : `${n} lights`}${r.cues ? ` (${n > 1 ? 'they were' : 'it was'} in ${r.cues} cue${r.cues > 1 ? 's' : ''})` : ''}`);
    } else { app.checkpoint(); putRig(rigNow.filter((x) => x.id !== id), null); }
  }
  const selPiece = $derived(pieceSel ? rigNow.find((r) => r.id === pieceSel) : undefined);
  const pieceName = (p: RigPiece) => p.kind === 'truss' ? `Truss, ${(Math.hypot(p.b.x - p.a.x, p.b.y - p.a.y, p.b.z - p.a.z)).toFixed(1)} m` : p.kind === 'deck' ? `Deck, ${deckSize(p)?.label ?? `${p.w} x ${p.d} m`}, ${p.h.toFixed(1)} m high` : `Tower, ${p.h.toFixed(1)} m`;
  const deckOn = $derived(selPiece?.kind === 'deck' ? carriedBy(selPiece, fixtures.map((f) => ({ id: f.id, p: f.p }))).length : 0);
  const selFree = $derived(selPiece?.kind === 'truss' ? freeEnd(selPiece, rigNow) : undefined);
  // how many pieces the selected one's whole structure has (1: it's on its own); an end of it with no tower
  const selStructure = $derived(selPiece ? connectedSet(rigNow, selPiece.id).length : 0);
  const towersMissing = $derived(selPiece?.kind === 'truss' && towersForEnds(rigNow, selPiece.id).length > 0);
  // the set selected: what it is ("4 trusses, 4 towers") and how many lights are on it
  let hangOpen = $state(false);
  $effect(() => { if (!app.selected.length) untrack(() => { hangOpen = false; hoverTruss = null; }); });
  const setName = $derived.by(() => {
    const ps = rigNow.filter((r) => pieceMulti.includes(r.id)), n = (k: string) => ps.filter((p) => p.kind === k).length;
    return [['truss', 'truss', 'trusses'], ['tower', 'tower', 'towers'], ['deck', 'deck', 'decks']].filter(([k]) => n(k)).map(([k, one, many]) => `${n(k)} ${n(k) === 1 ? one : many}`).join(', ');
  });
  const setOn = $derived.by(() => {
    if (pieceMulti.length < 2) return 0;
    const ls = fixtures.map((f) => ({ id: f.id, p: f.p }));
    return new Set(rigNow.filter((r) => pieceMulti.includes(r.id)).flatMap((r) => carriedBy(r, ls))).size;
  });
  const lenLabel = (v: number) => `${Math.round(v * 100) / 100} m`;
  // a truss by its name in a list, and where it is (truss2 → "Truss 2, 4 m, over the stage front, 5.5 m
  // up"; off the middle across the stage, its X too: two side by side would read the same)
  const trussLabel = (t: RigTruss) => {
    const mx = (t.a.x + t.b.x) / 2, mz = (t.a.z + t.b.z) / 2, y = Math.min(t.a.y, t.b.y);
    return `${t.id.replace(/^truss(\d+)$/, 'Truss $1')}, ${lenLabel(trussLen(t))}, ${fromFront(mz)}${Math.abs(mx) >= 0.5 ? `, X ${mx.toFixed(1)}` : ''}, ${y.toFixed(1)} m up`;
  };
  const ownTrusses = $derived(rigNow.filter((r): r is RigTruss => r.kind === 'truss'));
  // (what holds it up: nothing under it or its frame, or one of its ends on nothing; model/rigPieces.ts unheld)
  const selUnheld = $derived.by(() => {
    const t = selPiece?.kind === 'truss' ? selPiece : undefined, f = t && unheld(rigNow).find((x) => x.ids.includes(t.id));
    if (!t || !f) return undefined;
    return f.none ? 'none' as const : f.points.some((q) => [t.a, t.b].some((e) => Math.hypot(e.x - q.x, e.y - q.y, e.z - q.z) <= 0.05)) ? 'end' as const : undefined;
  });
  const hungCount = $derived(selPiece?.kind === 'truss' ? hungOn(selPiece, fixtures.map((f) => ({ id: f.id, p: f.p }))).length : 0);

  // ---- the selection's numbers: one value for all of them, or "mixed"; − / + moves each one
  type Field = 'x' | 'y' | 'z' | 'yaw' | 'pitch' | 'roll';
  const FIELDS: [Field, string, number][] = [['x', 'X m', 0.1], ['y', 'Height m', 0.1], ['z', 'Z m', 0.1], ['yaw', 'Turn °', 5], ['pitch', 'Tip °', 5], ['roll', 'Roll °', 5]];
  const selFx = $derived(fixtures.filter((f) => app.selected.includes(f.id)));
  const valOf = (f: RigFixture, k: Field) => (k === 'x' || k === 'y' || k === 'z' ? f.p[k] : f.rot[k]);
  function common(k: Field) {
    if (!selFx.length) return '';
    const v = valOf(selFx[0], k);
    return selFx.every((f) => Math.abs(valOf(f, k) - v) < 0.005) ? String(k === 'x' || k === 'y' || k === 'z' ? r1(v) : Math.round(v * 10) / 10) : '';
  }
  // (each of these moves lights by hand: their beams stay on their spots or go with them, the
  // show's pick, as after a drag: app.lightsMoved with the lights as they were)
  const snapOf = (ids: readonly string[]) => $state.snapshot(app.show.fixtures.filter((f) => ids.includes(f.id))) as Fixture[];
  function setEach(k: Field, fn: (v: number) => number) {
    const before = snapOf(selFx.map((r) => r.id));
    app.checkpoint();
    for (const r of selFx) {
      const f = app.show.fixtures.find((x) => x.id === r.id);
      if (!f) continue;
      const p = { ...r.p }, rot = { ...r.rot };
      if (k === 'x' || k === 'y' || k === 'z') p[k] = r1(k === 'y' ? Math.max(0, fn(p[k])) : fn(p[k])); else rot[k] = Math.round(fn(rot[k]) * 10) / 10;
      f.p3 = p; f.rot = rot;
      const pl = worldToPlan(p.x, p.z, room); f.x = pl.x; f.y = pl.y;
    }
    app.markDirty(0);
    app.lightsMoved(before);
  }
  // in a row: spread evenly between the outermost two (across the stage), all at the same height
  function spread() {
    if (selFx.length < 3) return;
    const s = [...selFx].sort((a, b) => a.p.x - b.p.x), a = s[0].p, b = s[s.length - 1].p;
    const before = snapOf(s.map((r) => r.id));
    app.checkpoint();
    s.forEach((r, i) => { const f = app.show.fixtures.find((x) => x.id === r.id); if (!f) return; const t = i / (s.length - 1); f.p3 = { x: r1(a.x + (b.x - a.x) * t), y: r1(a.y + (b.y - a.y) * t), z: r1(a.z + (b.z - a.z) * t) }; f.rot ??= { ...r.rot }; const pl = worldToPlan(f.p3.x, f.p3.z, room); f.x = pl.x; f.y = pl.y; });
    app.markDirty(0);
    app.lightsMoved(before);
  }
  // The selection, mounted a way (keeps where it is across the stage): hung under the nearest truss
  // (yours or the room's), standing on the deck under it (or the nearest one), on the floor in
  // front of the stage's front edge (model/fixtureSetup.ts mountSpot). Nothing in reach to hang it
  // on or stand it on (your own stage without trusses or decks, an MVR import): it stays, a toast
  // says why.
  function mount(how: 'hang' | 'deck' | 'floor') {
    const ids = [...app.selected], before = snapOf(ids);
    const pieces = $state.snapshot(rigNow) as RigPiece[];
    let missed = 0, done = 0;
    app.checkpoint();
    for (const id of ids) {
      const f = app.show.fixtures.find((x) => x.id === id), r = fixtures.find((x) => x.id === id);
      if (!f || !r) continue;
      const at = mountSpot(how, r.p, room, pieces);
      if (!at) { missed++; continue; }
      const q = at.p, mover = r.kind === 'mover', machine = !!(r.fog || r.sfx);
      done++;
      // machines stand level, their nozzle towards the band (hung: on the truss, still level)
      if (machine) {
        f.p3 = { x: r1(q.x), y: r1(how === 'hang' ? q.y + 0.2 : q.y), z: r1(q.z) };
        f.rot = { yaw: faceBand(f.p3), pitch: 0, roll: 0 };
      } else if (r.shape) {
        // (a ring or a matrix keeps facing the way it does, on its lower edge or hung by its top)
        const reach = boardReach(r.shape, r.size!, r.rot);
        f.p3 = { x: r1(q.x), y: Math.round((how === 'hang' ? q.y - 0.08 - reach.above : q.y + reach.below) * 1000) / 1000, z: r1(q.z) };
        f.rot = { ...r.rot };
      } else {
        f.rot = how === 'hang' ? (mover ? { yaw: 0, pitch: 0, roll: 180 } : { ...r.rot, roll: 0, pitch: Math.max(110, r.rot.pitch) }) : mover ? { yaw: 0, pitch: 0, roll: 0 } : { yaw: 0, pitch: how === 'deck' ? 30 : 40, roll: 0 };
        f.p3 = { x: r1(q.x), y: r1(how === 'hang' ? q.y - TRUSS_HANG : q.y), z: r1(q.z) };
      }
      const pl = worldToPlan(f.p3.x, f.p3.z, room); f.x = pl.x; f.y = pl.y;
    }
    if (missed) {
      const what = how === 'hang' ? `No truss within ${MOUNT_REACH} m to hang ${missed === 1 ? 'it' : 'them'} on` : `No deck within ${MOUNT_REACH} m to stand ${missed === 1 ? 'it' : 'them'} on`;
      ui.toast(done ? `${what}: ${missed} of the lights stayed where ${missed === 1 ? 'it was' : 'they were'}` : `${what}: add one in Venue, or move ${missed === 1 ? 'it' : 'them'} by hand`, 6000);
    }
    if (!done) return;
    app.markDirty(0);
    app.lightsMoved(before);
  }
  function resetPlace() {
    const before = snapOf(app.selected);
    app.checkpoint();
    for (const id of app.selected) { const f = app.show.fixtures.find((x) => x.id === id); if (f) { delete f.p3; delete f.rot; } }
    app.markDirty(0);
    app.lightsMoved(before);
  }

  // ---- clicks: select a light, or aim the selected heads at a spot
  // (from the camera as the last frame drew it, R54-2: drawnCamera.ts)
  const drawnCam = new DrawnCamera();
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let down: { x: number; y: number } | null = null;
  function at(e: PointerEvent) { const r = shown(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, drawnCam.of(camera)); }
  function pdown(e: PointerEvent) { down = { x: e.clientX, y: e.clientY }; }
  // (dev only, for the tests: what the last click's ray hit)
  let lastClick: { n: number; light: string | null; piece: string | null; shift: boolean; skipped?: boolean } | null = null, clickN = 0;
  // a double-click on a piece of your truss: the whole structure it's part of
  function dbl(e: MouseEvent) {
    if (readonly || pickFor || !(mode === 'select' || mode === 'move' || mode === 'turn') || gizmo?.dragging) return;
    const r = shown(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, drawnCam.of(camera));
    if (rig.pick(ray)) return;
    const pc = ownRig.pick(ray);
    if (pc) selectStructure(pc.id);
  }
  function pup(e: PointerEvent) {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5 || e.button !== 0 || gizmo.dragging) { if (import.meta.env.DEV) lastClick = { n: ++clickN, light: null, piece: null, shift: e.shiftKey, skipped: true }; down = null; return; }
    down = null;
    at(e);
    if (mode === 'aim' && !readonly) { aim(); return; }
    if (mode === 'calib' && !readonly) { calib(); return; }
    if (mode === 'measure') { measure(); return; }
    if (readonly) return;                  // (a Live page or the timeline's picture: looking, not picking lights)
    const id = rig.pick(ray);
    if (import.meta.env.DEV) lastClick = { n: ++clickN, light: id ?? null, piece: ownRig.pick(ray)?.id ?? null, shift: e.shiftKey };
    // (picking lights to hang on the selected truss: a click on one puts it on the list or takes it off)
    if (pickFor) { if (id) pickIds = pickIds.includes(id) ? pickIds.filter((x) => x !== id) : [...pickIds, id]; return; }
    if (id) { pieceSel = null; app.select(id, e.shiftKey || e.ctrlKey || e.metaKey); return; }
    // (a piece of your truss: selected on its own, the gizmo on it; Shift: on to the ones selected, or off)
    const pc = mode === 'select' || mode === 'move' || mode === 'turn' ? ownRig.pick(ray) : undefined;
    if (pc && e.shiftKey) { togglePiece(pc.id); return; }
    if (pc) { app.selectNone(); pieceSel = pc.id; pieceMulti = []; return; }
    // (a Shift+click that missed keeps the pieces selected: it was meant to add one)
    if (!e.shiftKey) pieceSel = null;
    if (!e.shiftKey && mode === 'select') app.selectNone();
  }
  // where the click meets the deck (or the floor in front of it)
  // (the first thing in the room the click's ray meets: the deck, the floor, a wall, the ceiling, the
  // theatre's cyc or the cinema's screen; a gobo is focused on the cyc as on the deck. `on`: what)
  let spotOn = '';
  const surfaceOf = (h: V3 & { n: V3 }) => h.n.y > 0.5 ? (h.y > 0.01 ? (onDeck(h.x, h.z, room) ? 'the deck' : 'the seats') : 'the floor') : h.n.y < -0.5 ? 'the ceiling'
    : (room.screens ?? []).some((s) => Math.abs(h.z - s.z) < 0.02 && h.n.z > 0.5) ? (room.id === 'cinema' ? 'the screen' : 'the cyc') : 'the wall';
  function spot(): V3 | undefined {
    const o = ray.ray.origin, d = ray.ray.direction;
    const h = hitRoom({ x: o.x, y: o.y, z: o.z }, { x: d.x, y: d.y, z: d.z }, room);
    if (h) { spotOn = surfaceOf(h); return { x: h.x, y: h.y, z: h.z }; }
    const hit = (y: number) => { const t = (y - o.y) / d.y; return t > 0 ? o.clone().addScaledVector(d, t) : undefined; };
    let p = hit(DECK);
    if (!p || !onDeck(p.x, p.z, room)) p = hit(0);
    spotOn = p && p.y > 0.01 ? 'the deck' : 'the floor';
    return p ? { x: p.x, y: p.y, z: p.z } : undefined;
  }
  // ---- Measure: two clicks (the deck, the floor, a light) and how far apart they are, how far
  // across and how far up; one light on its own: how high it hangs, where its beam lands, how wide
  // it is there. A third click starts again; Esc or another tool clears it. The line and its dots
  // are drawn over everything (the overlay), the numbers in a label that follows the line's middle.
  type MPoint = { p: V3; what: string; id?: string };
  let meas = $state<{ a: MPoint; b?: MPoint } | null>(null);
  let measLabel = $state<HTMLDivElement>();
  const measGroup = new THREE.Group();
  const measMat = new THREE.LineBasicMaterial({ color: 0xffaa1c, depthTest: false, toneMapped: false });
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xffaa1c, depthTest: false, toneMapped: false });
  const m2 = (x: number) => `${x.toFixed(2)} m`;
  function measurePick(): MPoint | undefined {
    const id = rig.pick(ray), f = id ? fixtures.find((x) => x.id === id) : undefined;
    if (f) return { p: pivotOf(f.p, f.rot), what: f.name, id: f.id };
    const p = spot();
    return p ? { p, what: spotOn } : undefined;
  }
  function measure() {
    const m = measurePick();
    if (!m) return;
    meas = !meas || meas.b ? { a: m } : { a: meas.a, b: m };
  }
  // a light's throw: where its beam lands now, how far, how wide there
  function throwOf(id: string) {
    const f = fixtures.find((x) => x.id === id);
    if (!f || f.sfx || f.fog) return null;
    const v = app.stageNow[f.id], piv = pivotOf(f.p, f.rot);
    const d = f.kind === 'mover' ? beamDir(typeof v?.pan === 'number' ? v.pan : 0.5, typeof v?.tilt === 'number' ? v.tilt : 0.5, f.rot, f.optics) : toWorld({ x: 0, y: 1, z: 0 }, f.rot);
    // (wherever it lands: a boom's beam across the stage on the far wall, a ground row's on the cyc)
    const hit = hitRoom(piv, d, room);
    if (!hit) return null;
    const L = Math.hypot(hit.x - piv.x, hit.y - piv.y, hit.z - piv.z), deg = rig.beamOf(f.id) ?? f.beam?.[0] ?? 25;
    return { L, w: 2 * L * Math.tan((deg / 2) * (Math.PI / 180)), on: surfaceOf(hit), hit };
  }
  const measSaid = $derived.by(() => {
    if (!meas) return null;
    const { a, b } = meas;
    if (!b) {
      if (!a.id) return { big: a.p.y > 0.01 ? `On the deck, ${m2(a.p.y)} up` : 'On the floor', small: 'Click a second point.' };
      // (its height as the Height field has it: where it hangs or stands, from the floor; and above
      // the deck when it's over it. The beam's numbers from where it turns, the pivot.)
      const f = fixtures.find((x) => x.id === a.id), hp = f?.p ?? a.p, g = groundAt(hp.x, hp.z, room, rigNow), th = throwOf(a.id);
      const where = hp.y - g < 0.05 ? (g > 0.01 ? `on the deck, ${m2(hp.y)} up` : 'on the floor') : g > 0.01 ? `${m2(hp.y)} up, ${m2(hp.y - g)} above the deck` : `${m2(hp.y)} above the floor`;
      return { big: `${a.what}: ${where}`, small: th ? `Its beam reaches ${th.on} ${m2(th.L)} away, ${m2(th.w)} wide there. Click a second point.` : 'Click a second point.' };
    }
    const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, dz = b.p.z - a.p.z;
    return { big: m2(Math.hypot(dx, dy, dz)), small: `${a.what} to ${b.what}: ${m2(Math.hypot(dx, dz))} across, ${m2(Math.abs(dy))} ${dy >= 0 ? 'up' : 'down'}` };
  });
  $effect(() => {
    const m = meas;
    untrack(() => {
      for (const c of [...measGroup.children]) { measGroup.remove(c); (c as THREE.Mesh).geometry?.dispose(); }
      if (!m) return;
      const pts = [m.a, ...(m.b ? [m.b] : [])].map((x) => new THREE.Vector3(x.p.x, x.p.y, x.p.z));
      for (const q of pts) { const d = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), dotMat); d.position.copy(q); d.renderOrder = 10; measGroup.add(d); }
      if (pts.length === 2) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), measMat); l.renderOrder = 10; measGroup.add(l); }
    });
  });
  $effect(() => { if (mode !== 'measure') untrack(() => (meas = null)); });
  // (the label at the line's middle, or by the first point; every frame, as the camera moves)
  function placeMeasLabel() {
    if (!measLabel || !meas || !canvas) return;
    const a = meas.a.p, b = meas.b?.p ?? a;
    const v = new THREE.Vector3((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2).project(camera);
    const r = canvas.getBoundingClientRect(), host0 = measLabel.offsetParent?.getBoundingClientRect() ?? r;
    const x = r.left - host0.left + ((v.x + 1) / 2) * r.width, y = r.top - host0.top + ((1 - v.y) / 2) * r.height;
    measLabel.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -130%)`;
    measLabel.style.visibility = v.z < 1 ? 'visible' : 'hidden';
  }

  // Calibrate: the real head points at a spot (moved there with the pan/tilt pad); a click on that
  // spot here works out its offsets, so the 3D stage and Aim agree with the room from then on
  function calib() {
    const p = spot(), f = fixtures.find((x) => x.kind === 'mover' && x.id === app.selected[0]), fx = app.show.fixtures.find((x) => x.id === f?.id);
    if (!p || !f || !fx || app.selected.length !== 1) { ui.toast('Select one moving head first'); return; }
    const v = app.stageNow[f.id];
    const c = calibrate(f.p, f.rot, p, typeof v?.pan === 'number' ? v.pan : 0.5, typeof v?.tilt === 'number' ? v.tilt : 0.5, f.optics);
    app.checkpoint();
    fx.panOffset = Math.round(c.panOffset); fx.tiltOffset = Math.round(c.tiltOffset);
    if (!fx.panOffset) delete fx.panOffset; if (!fx.tiltOffset) delete fx.tiltOffset;
    app.markDirty(0);
    mode = 'select';
    ui.toast(`${fx.name} calibrated: pan offset ${Math.round(c.panOffset)}°, tilt ${Math.round(c.tiltOffset)}°. Aim points it right now.`, 5000);
  }
  function aim() {
    const p = spot();
    if (p) aimSpot(p, `Spot ${p.x.toFixed(1)} / ${p.z.toFixed(1)}`);
  }
  // ---- Aim helpers: point the selected lights at a spot (a click, or a mark of the show's), say
  // which heads can't get there and why (past their pan/tilt range, a truss in the way of the beam)
  // with a red ring on them, and keep it as a position preset if wanted
  const marksNow = $derived(app.show.settings.marks?.length ? app.show.settings.marks : calMarks(room));
  // (the heads as the line-up knows them: what it measured on the marks counts, as for every cue)
  function lineRig(): LineRig {
    const all = app.show.fixtures;
    return { fixtures: all, typeOf: (id) => app.types.get(all.find((f) => f.id === id)?.typeId ?? ''), kindOf: (id) => app.kinds[id] ?? 'other', room, marks: marksNow, pieces: rigNow };
  }
  // (what's in the way: the room's truss where it's drawn, and your own pieces)
  const trussNow = $derived(trussLines(app.show.settings.stage3d?.hideVenue ? [] : trussOf(room), rigNow));
  let lastAim = $state<{ name: string; mark?: string; ids: string[] } | null>(null);
  let misses = $state<{ id: string; name: string; why: Miss }[]>([]);
  const num01 = (v: unknown, d = 0.5) => (typeof v === 'number' ? v : d);
  const names = (l: { name: string }[]) => (l.length <= 3 ? l.map((x) => x.name).join(', ') : `${l.slice(0, 3).map((x) => x.name).join(', ')} and ${l.length - 3} more`);
  function aimSpot(p: V3, name: string, mark?: string) {
    // moving heads by pan and tilt (the programmer, Record keeps it); fixed lights are turned to
    // face it (where they hang: the show keeps it)
    const sel = fixtures.filter((f) => app.selected.includes(f.id) && !f.sfx && !f.fog);
    if (!sel.length) { ui.toast('Select lights first, then click where they should point'); return; }
    const movers = sel.filter((f) => f.kind === 'mover'), fixed = sel.filter((f) => f.kind !== 'mover');
    const lr = lineRig(), out: { id: string; name: string; why: Miss }[] = [], aimed: string[] = [];
    for (const f of movers) {
      const fx = app.show.fixtures.find((x) => x.id === f.id);
      if (!fx) continue;
      const now = app.stageNow[f.id];
      const q = reachTo(fx, lr, p, { pan: num01(now?.pan), tilt: num01(now?.tilt) }, trussNow);
      if (q.v) { app.programmer[f.id] = { ...app.programmer[f.id], pan: q.v.pan, tilt: q.v.tilt }; aimed.push(f.id); }
      if (q.miss) out.push({ id: f.id, name: fx.name, why: q.miss });
    }
    misses = out;
    lastAim = aimed.length ? { name, mark, ids: aimed } : null;
    if (fixed.length) {
      app.checkpoint();
      for (const r of fixed) { const f = app.show.fixtures.find((x) => x.id === r.id); if (f) { f.p3 = { ...r.p }; f.rot = aimRot(r.p, p); } }
      app.markDirty(0);
    }
    // (dark heads come on to be seen; on stage at half, not snapping to full in front of whoever is there)
    const onStage = app.output === 'live';
    const lit = aimed.length ? app.lightUpIfDark(aimed, onStage ? 0.5 : 1) : 0;
    const range = out.filter((m) => m.why === 'range'), truss = out.filter((m) => m.why === 'truss'), ok = aimed.length - truss.length;
    const said = [movers.length && ok ? `${ok} moving head${ok === 1 ? '' : 's'} pointed ${mark ? `at ${name}` : 'there'} (Record keeps it)` : '', lit ? `${lit} of them were dark: on at ${onStage ? 'half' : 'full'} to see it` : '',
      fixed.length ? `${fixed.length} light${fixed.length === 1 ? '' : 's'} turned to face it` : '',
      range.length ? `${names(range)} can't reach it (past ${range.length === 1 ? 'its' : 'their'} pan/tilt range)` : '',
      truss.length ? `${names(truss)}: the truss is in the way (pointed there anyway)` : ''].filter(Boolean).join('; ');
    ui.toast(said || 'Nothing to point', out.length ? 7000 : 4000);
  }
  function aimMark(id: string) {
    const m = marksNow.find((x) => x.id === id);
    if (m) aimSpot(m.p, m.name, m.id);
  }
  // the heads just aimed, as a position preset (each head its own pan and tilt); on a mark it's the
  // mark's preset and stays right when the heads are lined up again (lineUp.ts refreshMarkPresets).
  // The programmer then holds the preset, so Record keeps the preset, not the numbers.
  function saveAimPreset() {
    const a = lastAim;
    if (!a) return;
    const per: Record<string, Values> = {};
    for (const id of a.ids) { const v = app.programmer[id]; if (typeof v?.pan === 'number' && typeof v?.tilt === 'number') per[id] = { pan: v.pan, tilt: v.tilt }; }
    const ids = Object.keys(per);
    if (!ids.length) { ui.toast('Aim first: then it can be kept'); return; }
    app.checkpoint();
    let p = a.mark ? app.show.presets.find((x) => x.kind === 'position' && x.mark === a.mark) : undefined;
    if (p) p.perFixture = { ...(p.perFixture ?? {}), ...per };
    else {
      let name = a.name, k = 2;
      while (app.show.presets.some((x) => x.name === name)) name = `${a.name} ${k++}`;
      app.show.presets.push({ id: newId('p'), name, kind: 'position', values: { ...per[ids[0]] }, perFixture: per, ...(a.mark ? { mark: a.mark } : {}) });
      p = app.show.presets[app.show.presets.length - 1];
    }
    for (const id of ids) app.programmer[id] = { ...app.programmer[id], pan: { preset: p.id }, tilt: { preset: p.id } };
    app.markDirty(0);
    lastAim = null;
    ui.toast(`Position preset "${p.name}": ${ids.length} head${ids.length === 1 ? '' : 's'}`, 4000);
  }
  // (another tool or another selection: the rings and the offer go)
  $effect(() => { void mode; void app.selected.length; untrack(() => { if (mode !== 'aim' || (lastAim && !lastAim.ids.every((id) => app.selected.includes(id)))) { misses = []; lastAim = null; } }); });
  // the red rings round the heads that can't get there (over everything, like Measure's line)
  const missGroup = new THREE.Group();
  const missGeo = new THREE.TorusGeometry(0.38, 0.045, 8, 32), missMat = new THREE.MeshBasicMaterial({ color: 0xff3b3b, depthTest: false, toneMapped: false });
  $effect(() => {
    const ids = misses.map((m) => m.id), list = fixtures;
    untrack(() => {
      missGroup.clear();
      for (const id of ids) {
        const f = list.find((x) => x.id === id);
        if (!f) continue;
        const o = pivotOf(f.p, f.rot);
        for (const ax of [0, 1]) { const r = new THREE.Mesh(missGeo, missMat); r.position.set(o.x, o.y, o.z); if (ax) r.rotation.x = Math.PI / 2; r.renderOrder = 11; missGroup.add(r); }
      }
    });
  });

  // ---- Footprints: every lit light's pool on the floor (the deck where it's over the deck), from
  // where it is, which way it points and how wide its beam is now (its zoom), see-through in the
  // light's colour, so the coverage and the gaps show. Worked out a few times a second (not every
  // frame), into one instanced disc and one instanced rim: two draws whatever the rig.
  let footOn = $state(false);
  const FOOT_MAX = 256, FOOT_EVERY = 250;
  const footGroup = new THREE.Group();
  const footFill = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), FOOT_MAX);
  const footRim = new THREE.InstancedMesh(new THREE.RingGeometry(0.965, 1, 64).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), FOOT_MAX);
  for (const m of [footFill, footRim]) { m.count = 0; m.frustumCulled = false; m.renderOrder = 2; m.setColorAt(0, new THREE.Color()); footGroup.add(m); }
  footGroup.visible = false;
  let footAt = -1e9, footMs = 0, footRuns = 0, footList: { key: number; c: V3; a: number; b: number; open?: boolean }[] = [];
  const fM = new THREE.Matrix4(), fQ = new THREE.Quaternion(), fP = new THREE.Vector3(), fS = new THREE.Vector3(), fC = new THREE.Color(), UPY = new THREE.Vector3(0, 1, 0);
  function updateFootprints() {
    const t0 = performance.now();
    let n = 0;
    footList = [];
    for (const l of rig.lit) {
      if (n >= FOOT_MAX || l.level < 0.03 || l.deg > 120) continue;
      const from = { x: l.p.x, y: l.p.y, z: l.p.z }, d = { x: l.d.x, y: l.d.y, z: l.d.z };
      const hit = hitFloor(from, d, room);
      if (!hit) continue;
      const f = footprint(from, d, l.deg, hit.y + 0.015, 30);
      if (!f) continue;
      fM.compose(fP.set(f.c.x, f.c.y, f.c.z), fQ.setFromAxisAngle(UPY, f.yaw), fS.set(f.b, 1, f.a));
      footFill.setMatrixAt(n, fM); footRim.setMatrixAt(n, fM);
      const k = Math.max(l.c.r, l.c.g, l.c.b, 1e-3);
      fC.setRGB(l.c.r / k, l.c.g / k, l.c.b / k);
      footFill.setColorAt(n, fC); footRim.setColorAt(n, fC);
      footList.push({ key: l.key, c: f.c, a: f.a, b: f.b, ...(f.open ? { open: true } : {}) });
      n++;
    }
    for (const m of [footFill, footRim]) { m.count = n; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    footMs += performance.now() - t0; footRuns++;
  }

  // ---- your own venue: a .glb (or a .gltf with everything inside) from a file, kept in this
  // browser; its size, height and turn by hand; the built-in stage can go
  let venuePanel = $state(false);
  let modelFile = $state<HTMLInputElement>();
  // (the model in this stage's world, which stored file it is, and one being read now)
  let custom: THREE.Object3D | null = null, customFor = '', customLoading = '';
  let freshModel: { store: string; scene: THREE.Object3D } | null = null;
  function dropModel() { if (custom) { scene.remove(custom); free(custom); } custom = null; customFor = ''; }
  const vm = $derived(app.show.settings.stage3d?.model);
  async function loadModel(f: File) {
    try {
      const buf = await f.arrayBuffer();
      const g = await new GLTFLoader().parseAsync(buf, '');
      countModelRead();
      // fitted: standing on the floor, its middle at the stage's, metres (a model in millimetres
      // or centimetres comes in far too big: scaled down)
      const b = new THREE.Box3().setFromObject(g.scene), size = b.getSize(new THREE.Vector3()), big = Math.max(size.x, size.y, size.z);
      const scale = big > 2000 ? 0.001 : big > 300 ? 0.01 : 1;
      const key = `${app.showId}:${f.name}`;
      try { await putModel(key, f); } catch { /* shown now; another time it asks again */ }
      // (the one just read goes in as it is: not read again from the store, and a file loaded again
      // under the same name replaces the old one)
      freshModel = { store: key, scene: g.scene };
      app.checkpoint();
      app.show.settings.stage3d = { ...app.show.settings.stage3d, model: { name: f.name, store: key, scale, x: r1(-(b.min.x + b.max.x) / 2 * scale), y: r1(-b.min.y * scale), z: r1(-(b.min.z + b.max.z) / 2 * scale), yaw: 0 } };
      app.markDirty(0);
      ui.toast(`"${f.name}" is in the 3D stage${scale !== 1 ? ` (scaled ${scale}: it looked like ${scale === 0.001 ? 'millimetres' : 'centimetres'})` : ''}`, 5000);
    } catch (e) { ui.toast(`That model doesn't open here (${(e as Error).message.slice(0, 80)}). A .glb works best.`, 6000); }
  }
  function setModel(k: keyof Omit<VenueModel, 'name' | 'store'>, v: number) {
    const m = app.show.settings.stage3d?.model;
    if (!m || !Number.isFinite(v)) return;
    app.checkpoint(); m[k] = v; app.markDirty(0);
  }
  function removeModel() { app.checkpoint(); if (app.show.settings.stage3d) delete app.show.settings.stage3d.model; app.markDirty(0); }
  // what the "built-in" box hides, said for the room shown (in the church that's the whole church,
  // not a band and a truss)
  type RoomPick = 'hall' | 'pub' | 'club' | 'party' | 'truss' | 'custom' | 'cinema' | 'bar' | 'theatre' | 'church' | 'ballroom';
  // the rooms in the Venue panel, in its order: the button, what it is (its tooltip)
  const ROOMS_PICKED: { id: RoomPick; label: string; title: string }[] = [
    { id: 'hall', label: 'Big stage', title: 'A big stage in a hall: truss, LED walls, a few hundred people' },
    { id: 'club', label: 'Club', title: 'A club: a DJ booth on a stage, LED strips round it, a dance floor with a bar and a mirror ball' },
    { id: 'party', label: 'Party', title: 'No stage: a square of truss over the crowd on four legs, speakers in the corners, the DJ on the floor' },
    { id: 'pub', label: 'Small club / pub', title: 'A small club or pub: a small stage under a low ceiling, a bar at the back, a few dozen people. Lights you placed by hand stay where you put them; Reset puts them on its rig.' },
    { id: 'bar', label: 'Bar', title: 'A bar: a long counter with a back bar of bottles and a mirror, stools with people, tables, a little dance floor with a mirror ball' },
    { id: 'theatre', label: 'Theatre', title: 'A theatre: a proscenium stage with its house curtain and a cyclorama, lighting bars over it, stalls and a balcony with an audience' },
    { id: 'cinema', label: 'Cinema', title: 'A big cinema: the screen between red curtains, a stage in front of it, raked rows of seats with an audience' },
    { id: 'church', label: 'Church', title: 'A church: the chancel with the altar, the cross and the choir, pews down the nave with the congregation, stained glass' },
    { id: 'ballroom', label: 'Ballroom', title: 'A ballroom for a wedding: draped walls for the uplights, round tables with the guests, a parquet dance floor, the head table, the cake, chandeliers' },
    { id: 'truss', label: 'Test truss', title: 'An empty room with one truss on two towers: for trying lights out' },
    { id: 'custom', label: 'Your stage', title: 'Your own stage at its real size: its width and depth, a riser or not, how many trusses and how high' },
  ];
  const BUILT: Partial<Record<RoomId, string>> = {
    hall: 'The built-in stage (band, truss, crowd)', pub: 'The built-in club (stage, band, people)', club: 'The club itself (DJ, booth, crowd)',
    party: 'The party room itself (DJ, crowd)', truss: 'The test truss\'s room', custom: 'The built-in stage (riser, trusses, crowd)',
    cinema: 'The cinema itself (screen, seats, people)', bar: 'The bar itself (counter, people)', theatre: 'The theatre itself (stage, seats, people)',
    church: 'The church itself (walls, pews, people)', ballroom: 'The ballroom itself (tables, dancers)',
  };
  function setHideVenue(h: boolean) { app.checkpoint(); app.show.settings.stage3d = { ...app.show.settings.stage3d, hideVenue: h || undefined }; app.markDirty(0); }
  // the built-in room: the big stage, or a small club / pub (kept with the show)
  function setRoom(id: RoomPick) {
    if (room.id === id) return;
    const s3 = app.show.settings.stage3d;
    app.checkpoint(); app.show.settings.stage3d = { ...s3, room: id === 'hall' ? undefined : id, ...(id === 'custom' && !s3?.size ? { size: { ...STAGE_SIZE } } : {}) }; app.markDirty(0);
    sayOutside();
  }
  // (lights keep their places when the room changes: those that now hang outside it, through its
  // ceiling or its walls, are said, with how to bring them in)
  function sayOutside() {
    const r = roomFor(app.show.settings.stage3d);
    const out = app.show.fixtures.filter((f) => f.p3 && (f.p3.y > r.ceiling + 0.05 || Math.abs(f.p3.x) > r.walls.x + 0.05 || f.p3.z < r.walls.z0 - 0.05 || f.p3.z > r.walls.z1 + 0.05));
    if (out.length) ui.toast(`${out.length} light${out.length === 1 ? '' : 's'} hang${out.length === 1 ? 's' : ''} outside this room (where the last one had ${out.length === 1 ? 'it' : 'them'}). To hang ${out.length === 1 ? 'it' : 'them'} here: select ${out.length === 1 ? 'it' : 'them'}, then Reset in the lights' panel.`, 9000);
  }
  // your own stage's size: each field as it's set (the room is built again for it)
  const size = $derived(stageSize(app.show.settings.stage3d?.size));
  function setSize(k: keyof typeof STAGE_SIZE, v: number | boolean) {
    if (typeof v === 'number' && !Number.isFinite(v)) return;
    const s3 = app.show.settings.stage3d;
    app.checkpoint(); app.show.settings.stage3d = { ...s3, room: 'custom', size: stageSize({ ...s3?.size, [k]: v }) }; app.markDirty(0);
    sayOutside();
  }
  // the band's name on the banners, screens and kick drum (kept with the show; empty: their
  // picture). While typing the banners follow a moment later; Enter or leaving the field keeps it.
  let bandTimer = 0;
  function previewBand(v: string) { clearTimeout(bandTimer); bandTimer = window.setTimeout(() => venue?.setBand(v.slice(0, 60)), 250); }
  function setBandName(v: string) {
    clearTimeout(bandTimer);
    const name = v.trim().slice(0, 60);
    if ((app.show.settings.bandName ?? '') === name) { venue?.setBand(name); return; }
    app.checkpoint();
    if (name) app.show.settings.bandName = name; else delete app.show.settings.bandName;
    app.markDirty(0);
  }
  // a show with another room: that room is built (and the camera goes to its front view); another
  // name: only the banners are painted again
  let builtRoom = '';
  // who is on the stage (settings.stage3d.act): the band, a DJ at the booth, or nobody (a play, a
  // service, a premiere: the banners and screens show the show's own name then)
  const act = $derived(app.show.settings.stage3d?.act ?? 'band');
  const bandShown = $derived(app.show.settings.bandName || (act !== 'band' ? app.show.meta.name : ''));
  let builtAct: 'band' | 'dj' | 'none' = 'band';
  $effect(() => {
    const r = room, a = act;
    if (!holding) return;
    untrack(() => {
      if (!scene || !venue || ((r.key ?? r.id) === builtRoom && a === builtAct)) return;
      // (the camera to the front only for another room: the band going or coming leaves it where it is)
      const newRoom = (r.key ?? r.id) !== builtRoom;
      scene.remove(venue.group); free(venue.group);
      venue = buildVenue({ room: r.id, band: bandShown, act: a, custom: r });
      venue.group.visible = !app.show.settings.stage3d?.hideVenue;
      scene.add(venue.group); builtRoom = r.key ?? r.id; builtAct = a; showRoom(r);
      if (newRoom) view('front');
    });
  });
  $effect(() => { const n = bandShown; if (holding) untrack(() => venue?.setBand(n)); });
  // the model in the scene: loaded once per file, placed every time the numbers change
  $effect(() => {
    const m = vm, hide = !!app.show.settings.stage3d?.hideVenue;
    if (!holding) return;
    untrack(() => {
      if (venue) venue.group.visible = !hide;
      if (!scene) return;
      // (removed or another file: the one there goes back to the graphics chip, it used to stay)
      if (!m) { dropModel(); return; }
      const placeIt = () => { if (!custom) return; custom.scale.setScalar(m.scale); custom.position.set(m.x, m.y, m.z); custom.rotation.y = (m.yaw * Math.PI) / 180; };
      if (freshModel?.store === m.store) {
        const g = freshModel.scene;
        freshModel = null; customLoading = '';
        dropModel(); custom = g; customFor = m.store; scene.add(custom); placeIt();
        return;
      }
      // (in this world already, read by whichever view had it: read once per world, not per view)
      if (customFor === m.store) { placeIt(); return; }
      if (customLoading === m.store) return;
      customLoading = m.store;
      const into = scene;
      void getModel(m.store).then(async (blob) => {
        if (!blob) { customLoading = ''; ui.toast(`"${m.name}" isn't in this browser: load it again (3D, Venue)`, 5000); return; }
        const g = await new GLTFLoader().parseAsync(await blob.arrayBuffer(), '');
        countModelRead();
        // (another file picked meanwhile, or the world went on to another view: not for this one,
        // the view holding it reads it into its own world)
        if (customLoading !== m.store || !holding || scene !== into) { free(g.scene); if (customLoading === m.store) customLoading = ''; return; }
        customLoading = '';
        dropModel();
        custom = g.scene; customFor = m.store; scene.add(custom); placeIt();
      }).catch(() => { customLoading = ''; ui.toast(`"${m.name}" didn't open`); });
    });
  });

  // ---- every frame
  const sideCol = [new THREE.Color(), new THREE.Color(), new THREE.Color()];
  // ---- quality (perf/load.svelte.ts): the DMX output comes first; drawing gives way. High: full
  // sharpness, glow, every frame; Medium: a little less sharp on a high-density screen, 30 frames a
  // second; Low: no glow, 20 a second. Never fewer pixels than the screen has: a blurred stage was
  // the first thing anyone noticed, frames and glow are what can go. A take keeps every frame.
  const RATIO = [1, 1.5, 2], EVERY = [1000 / 21, 1000 / 31, 0];
  // (puffs of fog that look again which beams they're in, a frame: Low, Medium, High)
  const FOG_LIT = [250, 500, 800];
  let drawnAt = 0, drawnFrames = 0;
  function quality() {
    if (taking) return;
    const want = Math.min(RATIO[load.level], window.devicePixelRatio || 1);
    if (Math.abs(want - renderer.getPixelRatio()) < 0.01) return;
    renderer.setPixelRatio(want); composer.setPixelRatio(want); resize();
  }
  // the graphics card's time per frame, where the browser can measure it (a timer query)
  let gpuExt: { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number } | null | undefined, gpuQ: WebGLQuery[] = [];
  function gpuBegin(): WebGLQuery | null {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (gpuExt === undefined) gpuExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!gpuExt || gpuQ.length > 2) return null;
    const q = gl.createQuery();
    if (q) gl.beginQuery(gpuExt.TIME_ELAPSED_EXT, q);
    return q;
  }
  function gpuEnd(q: WebGLQuery | null) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (q && gpuExt) { gl.endQuery(gpuExt.TIME_ELAPSED_EXT); gpuQ.push(q); }
    while (gpuQ.length && gl.getQueryParameter(gpuQ[0], gl.QUERY_RESULT_AVAILABLE)) {
      const done = gpuQ.shift()!;
      if (gpuExt && !gl.getParameter(gpuExt.GPU_DISJOINT_EXT)) load.gpuTime(gl.getQueryParameter(done, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(done);
    }
  }
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    // (a render draws its own frames, on its own clock: see renderVideo)
    if (src) return;
    draw(now);
  }
  // What a render draws instead of the live show: its own show's look at its moment (render/showAt.ts)
  let src: { drawn: Record<string, Resolved>; stage: Record<string, Resolved>; beats: number; music: boolean } | null = null;
  function draw(now: number) {
    // (a take goes on drawing: in a hidden tab a timer calls this, see hiddenTake())
    if ((document.hidden && !taking) || !host?.isConnected) return;
    // (folded away to nothing, e.g. the timeline's picture on a phone: nothing to draw)
    if (!canvas || (!taking && !visible)) { last = now; return; }
    // (fewer frames a second at a lower quality, when the governor says the output needs the time)
    if (!taking && now - drawnAt < EVERY[load.level]) return;
    // (the time since the last frame drawn: what the 3D stage gets here, for the next start, R52-2)
    const gap = drawnAt ? now - drawnAt : 0;
    drawnAt = now; drawnFrames++;
    app.drew3d = performance.now();
    const work0 = performance.now();
    quality();
    const real = Math.min(0.5, (now - last) / 1000), dt = Math.min(0.1, real); last = now;
    const t = now / 1000;
    // (a Live page's or the timeline's stage is for looking: no selection on it, as on the plan)
    const sel = readonly || src ? new Set<string>() : new Set(pickFor ? pickIds : app.selected);
    rig.marks = ui.selMarks ? 1 : 0;
    // haze: a base so beams show, more while a fog or haze machine runs
    let smoke = 0;
    const machines = [];
    for (const f of fixtures) {
      const v = (src?.stage ?? app.stageNow)[f.id];
      if (f.fog) {
        const s = Math.max(typeof v?.fog === 'number' ? v.fog : 0, typeof v?.haze === 'number' ? v.haze : 0); smoke = Math.max(smoke, s);
        // out of its nozzle (the machine's front), along the floor; a hazer's fine haze rises
        const fr = new THREE.Vector3(0, 0, 1).applyQuaternion(quatOf(f.rot));
        machines.push({ e: { id: `${f.id}:fog`, kind: 'fog' as const, x: f.p.x, y: f.p.y, z: f.p.z, dir: { x: fr.x, y: fr.y, z: fr.z }, haze: f.hazer }, v: s });
      }
      if (f.sfx) machines.push({ e: { id: `${f.id}:${f.sfx}`, kind: f.sfx, x: f.p.x, y: f.p.y, z: f.p.z }, v: typeof (v as Record<string, unknown> | undefined)?.[f.sfx] === 'number' ? (v as Record<string, number>)[f.sfx] : 0 });
    }
    // (the room fills with fog while the machines run and clears over minutes: the beams show more
    // everywhere; the Haze slider stays in charge, the fog raises it by up to half again. The slider
    // acts at once, the machines' smoke comes in slowly; up to 1.5, so the whole slider counts in a
    // foggy room too, not just its bottom half)
    const room = Math.min(1.5, particles.fogginess);
    smokeIn += (smoke - smokeIn) * Math.min(1, dt * 0.8);
    haze = Math.min(1.5, hazeAmt * (0.9 + 0.5 * room) + 0.08 * Math.max(room, 0.5 * smokeIn));
    (scene.fog as THREE.FogExp2).density = 0.005 + 0.016 * haze;
    // (a winch live and not armed: where the wire holds it, not where the show would send it)
    const held = src || !hasWinch ? null : app.winchesHeld();
    rig.winchWire = held ? (id) => held.get(id) : undefined;
    rig.update(src?.drawn ?? app.drawnNow, t, haze, sel);
    // (the footprints: a few times a second, never in a video)
    footGroup.visible = footOn && !src && !taking;
    if (footGroup.visible && now - footAt >= FOOT_EVERY) { footAt = now; updateFootprints(); }
    particles.light(rig.lit, FOG_LIT[load.level]);
    // (the machines' output follows the clock, not the frame rate: a slow computer gets the same fog
    // and confetti, in steps of at most 0.1 s)
    for (let left = real; left > 1e-4; left -= 0.1) particles.step(Math.min(0.1, left), machines);
    // the washes take the colour of the lights on their third of the stage
    let energy = 0;
    sideCol.forEach((c) => c.setRGB(0, 0, 0));
    const lv = [0, 0, 0];
    for (const l of rig.lit) { const s = l.p.x < -W / 6 ? 0 : l.p.x > W / 6 ? 2 : 1; sideCol[s].r += l.c.r * l.level; sideCol[s].g += l.c.g * l.level; sideCol[s].b += l.c.b * l.level; lv[s] += l.level; energy += l.level; }
    wash.forEach((w, i) => { const n = Math.max(1e-3, lv[i]); w.color.setRGB(sideCol[i].r / n, sideCol[i].g / n, sideCol[i].b / n); w.intensity = Math.min(1, lv[i] / 4) * 140 * spill; });
    // the mirror balls' dots round the room, from the lights on them (none with the room hidden)
    mirrorDots ??= scene.getObjectByName('mirror dots')?.userData.dots as MirrorDots | undefined;
    mirrorDots?.update(ballsNow(), rig.lit, roomNow(), haze);
    // (the lights turned out to the audience: their level and colour on the crowd light)
    crowdLamp ??= scene.getObjectByName('crowd light') as THREE.SpotLight | undefined;
    if (crowdLamp) {
      let aud = 0; audCol.setRGB(0, 0, 0);
      for (const l of rig.lit) if (l.d.z > 0.4 && l.d.y > -0.75) { aud += l.level; audCol.r += l.c.r * l.level; audCol.g += l.c.g * l.level; audCol.b += l.c.b * l.level; }
      const z1 = deckFront();
      crowdLamp.position.set(0, DECK + 2.5, z1 + 0.5); crowdLamp.target.position.set(0, 1.2, z1 + 10);
      if (aud > 1e-3) crowdLamp.color.setRGB(audCol.r / aud, audCol.g / aud, audCol.b / aud);
      crowdLamp.intensity = Math.min(1, aud / 3) * 320 * (0.4 + 0.6 * spill);
      crowdLevel = crowdLamp.intensity;
    }
    energy = Math.min(1, energy / Math.max(4, fixtures.length * 0.4));
    const all = sideCol[0].clone().add(sideCol[1]).add(sideCol[2]).multiplyScalar(1 / Math.max(1e-3, lv[0] + lv[1] + lv[2]));
    // (music: the song playing on the timeline, inside the song, or the microphone hearing a beat;
    // without it the band and the DJ stand still)
    const tl = app.timeline, music = src ? src.music : (tl.playing && tl.position >= 0 && tl.position < tl.duration) || (app.music.on && app.music.bpm > 0 && !app.music.silent);
    venue.animate(t, src?.beats ?? app.engine.beatCount, energy, lv[0] + lv[1] + lv[2] > 0.01 ? all : new THREE.Color(0x6a40ff), music);
    const sp = 0.25 + 0.75 * spill;
    particles.ambient(all.r * energy * sp, all.g * energy * sp, all.b * energy * sp);
    // a foggy room glows in the colour of the light in it
    const tint = 0.045 * Math.min(1, room) * Math.min(1, energy * 2.5) * sp;
    fogCol.copy(DARK).add(sideCol[0].clone().add(sideCol[1]).add(sideCol[2]).multiplyScalar(tint / Math.max(1e-3, lv[0] + lv[1] + lv[2])));
    (scene.fog as THREE.FogExp2).color.copy(fogCol); (scene.background as THREE.Color).copy(fogCol);
    // the camera: a crew moving it (held still while you grab the stage), or yours
    // (the controls glide out a drag frame by frame: as many steps as 60 frames a second would take,
    // so on a slow computer the camera stops as soon as on a fast one, not seconds later)
    if (fly) {
      const k = Math.min(1, (performance.now() - fly.at) / fly.dur), e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      camera.position.lerpVectors(fly.p0, fly.p1, e); controls.target.lerpVectors(fly.t0, fly.t1, e);
      if (k >= 1) fly = null;
    }
    if (!camMode) { const steps = Math.max(1, Math.min(30, Math.round(real * 60))); for (let i = 0; i < steps; i++) controls.update(); }
    else if (!grabbing) shoot(t, energy);
    feedFrame(t, energy, real);
    // the near plane follows the zoom: close up nothing in front of the lens is cut off, far out the
    // depth stays precise (no flicker between surfaces)
    const nearAt = Math.min(0.25, Math.max(0.03, camera.position.distanceTo(controls.target) * 0.08));
    if (Math.abs(camera.near - nearAt) > 0.004) { camera.near = nearAt; camera.updateProjectionMatrix(); }
    bloom.strength = glow;
    // the room's own light, by the Ambient slider (1.25 times what it always had at the top)
    const amb = ambLight(ambient);
    if (hemi) hemi.intensity = 0.35 * amb;
    // the house's unlit walls and ceilings (gear.ts `house`): near black at the default, black at 0
    if (houseOf !== venue.group) { houseOf = venue.group; houseMats = []; venue.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m?.userData?.house !== undefined && !houseMats.includes(m)) houseMats.push(m); }); }
    // (at the top of the slider as the room always looked; the default near black)
    const hk = Math.pow(amb / 1.25, 3);
    for (const m of houseMats) { const f = m.userData.houseLeast ?? 0; m.color.setHex(m.userData.house).multiplyScalar(f + (1 - f) * hk); }
    if (keyLight) keyLight.intensity = 0.35 * amb;
    scene.environmentIntensity = 0.28 * amb;
    // exposure like a camera's: down when looking into the lights, up a little for a dark look (less
    // with less room light: lifting a dark room is what makes it look lit)
    renderer.toneMappingExposure += (meter!.target(EXPOSURE_KEY, 0.12, 1.05 + 0.35 * Math.min(1, amb)) - renderer.toneMappingExposure) * Math.min(1, dt * 1.2);
    const q = gpuBegin();
    if (glow > 0.02 && (load.level > 0 || taking)) composer.render(); else renderer.render(scene, camera);
    // the gizmo on top, after the glow (inside it, a bright look washed it out)
    // (not in a render: the video is the show, not the tools)
    if (!src) { renderer.autoClear = false; renderer.clearDepth(); renderer.render(overlay, camera); renderer.autoClear = true; placeMeasLabel(); }
    drawnCam.keep(camera);
    gpuEnd(q);
    if (taking) take?.frame(now);          // (a take running: this frame into the video, see recorder.ts)
    if (!src) load.did(performance.now() - work0);   // (a render's slow frames aren't the screen's load)
    if (!src && !taking && gap > 0 && gap < 1000) frameTook(drawnFrames, Math.max(gap, performance.now() - work0));
  }

  async function fullscreen() {
    // (an iPhone, an older iPad: no full screen for a page at all; said with the way that works, R42-9)
    if (!document.fullscreenElement && typeof host?.requestFullscreen !== 'function') { ui.toast(how('fullscreen'), 9000); return; }
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await host!.requestFullscreen(); } catch { ui.toast(how('fullscreen'), 9000); }
  }
  $effect(() => { GLOW_3D.set(glow); HAZE_3D.set(hazeAmt); AMBIENT_3D.set(ambient); SPILL_3D.set(spill); });
  const pickedName = $derived(app.selected.length === 1 ? app.show.fixtures.find((f) => f.id === app.selected[0])?.name : app.selected.length ? `${app.selected.length} lights` : '');

  // ---- a video of the stage with its sound (the timeline's song or the demo beat): Record starts a
  // take, the REC chip counts, Stop saves the file. A 1080p take draws at 1920 x 1080 while it
  // runs (letterboxed here) and goes back to the window's size after; a 9:16 one (phones: Reels,
  // Stories) at 1080 x 1920, with a lens wide enough across for the band and the lights.
  let videoSize = $state<VideoSize>(VIDEO_SIZES.find((s) => s === VIDEO_SIZE.get()) ?? '1080p');
  $effect(() => { VIDEO_SIZE.set(videoSize); });
  const recordable = canRecord();
  // (a browser that only makes WebM, like Firefox: Instagram and many phones want MP4)
  const webmOnly = recordable && (() => { try { return pickFormat((t) => MediaRecorder.isTypeSupported(t))?.ext === 'webm'; } catch { return false; } })();
  const WEBM_NOTE = 'This browser records WebM. Instagram and many phones want MP4: Chrome, Edge and Safari record MP4 (or convert the file).';
  const SIZE_SAYS: Record<VideoSize, string> = { '1080p': '1920 x 1080', vertical: '1080 x 1920, for phones', shown: 'as shown' };
  let take = $state.raw<Take | null>(null);
  let taking = false;                     // (the same for the frame loop: no reactive read every frame)
  let takeSz: { w: number; h: number } | null = null, takePr = 1, takeShow = '', takeKind: VideoSize = '1080p';
  let takeFov: number | null = null;      // (a tall take's own lens, see fitTall)
  let recSecs = $state(0), recTimer = 0, hiddenDraw = 0;
  function record() {
    if (take || !renderer || !canvas || !host) return;
    if (!recordable) { ui.toast('This browser can\'t record video here. Chrome, Edge, Firefox and Safari can.', 6000); return; }
    more = false;
    const audio = app.timeline.audioStream();
    const format = pickFormat((t) => MediaRecorder.isTypeSupported(t), !!audio);
    if (!format) { ui.toast('This browser can\'t record video here. Chrome, Edge, Firefox and Safari can.', 6000); return; }
    // the take's own size: drawn at it (pixel ratio 1) until Stop
    takePr = renderer.getPixelRatio(); takeKind = videoSize;
    takeSz = takeSize(videoSize, host.clientWidth, host.clientHeight, takePr);
    takeFov = fitTall(takeSz.w, takeSz.h);
    renderer.setPixelRatio(1); composer.setPixelRatio(1); resize();
    try {
      take = new Take({ canvas, audio, format, videoBits: videoBits(takeSz.w, takeSz.h),
        onError: (m) => { ui.toast(`The recording stopped (${m}). What it had is saved.`, 6000); void stopRecording(); } });
    } catch (e) { sizeBack(); ui.toast(`This browser won't record the stage (${(e as Error).message.slice(0, 80)})`, 6000); return; }
    taking = true; recSecs = 0; takeShow = app.show.meta.name;
    // (the layout holds still while it records: a window crossing a size doesn't swap the stage out)
    ui.recording = true;
    recTimer = window.setInterval(() => { recSecs = Math.floor(take?.seconds ?? 0); }, 250);
  }
  // ---- Render: a video drawn frame by frame on the show's own clock (render/), not recorded as it
  // plays. 4K and 8K at whatever speed this computer manages, never a dropped or doubled frame. The
  // song (from its start, or from the playhead) or the look as it is for a while; the sound mixed
  // from the song's file. The live show isn't touched: the render runs its own copy of the show,
  // nothing goes out from it, the box keeps getting what it got. While it runs this stage shows the
  // frames being drawn.
  type ROpts = { size: RenderSize; fps: RenderFps; what: 'song' | 'here' | 'look'; seconds: number; programmer: boolean };
  // (1080p and 10 s: 4K and 30 s took minutes and ~130 MB for a first try)
  const R_DEFAULT: ROpts = { size: '1080p', fps: 30, what: 'song', seconds: 10, programmer: false };
  let rView = $state('');              // a saved view to render from ('' where the camera is now)
  let rOpts = $state<ROpts>((() => {
    const v = { ...R_DEFAULT, ...RENDER_OPTS.get() } as ROpts;
    if (!RENDER_ORDER.includes(v.size)) v.size = R_DEFAULT.size;
    if (!RENDER_FPS.includes(v.fps)) v.fps = R_DEFAULT.fps;
    if (!['song', 'here', 'look'].includes(v.what)) v.what = 'song';
    v.seconds = Math.max(1, Math.min(3600, Math.round(+v.seconds || 10)));
    return v;
  })());
  $effect(() => { RENDER_OPTS.set({ ...rOpts }); });
  let renderPanel = $state(false);
  const progHeld = $derived(Object.values(app.programmer).some((v) => v && Object.keys(v).length));
  let rendering = $state<{ k: number; n: number; left?: number; codec: string; label: string; phase: 'sound' | 'frames' | 'saving' } | null>(null);
  let renderStop = false;
  let lastMix: { secs: number; rms: number } | null = null;
  let testSize: { w: number; h: number } | null = null;        // (dev only: __stage3d.renderAt)
  let testSettle: number | null = null;                          // (dev only: __stage3d.renderSettle)
  // how loud a sound's first `secs` are (RMS over its channels)
  function rmsOf(b: AudioBuffer, secs: number) {
    const n = Math.min(b.length, Math.round(secs * b.sampleRate));
    let sum = 0;
    for (let c = 0; c < b.numberOfChannels; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) sum += d[i] * d[i]; }
    return n ? Math.sqrt(sum / (n * b.numberOfChannels)) : 0;
  }
  const renderable = typeof VideoEncoder !== 'undefined';
  // the song on the timeline (a file or the demo beat): Render can take it from its start
  const songThere = $derived(!!app.show.timeline && (!!app.show.timeline.demo || !!app.show.timeline.audio));
  // (seconds of video, for the panel's estimate)
  const renderSecs = $derived.by(() => {
    if (rOpts.what === 'look' || !songThere) return rOpts.seconds;
    const span = spanOf(app.show.timeline);
    if (rOpts.what === 'here') { const at = Math.max(span.from, app.timeline.position); return Math.max(0, Math.min(span.to, at + rOpts.seconds) - at); }
    return Math.max(0, span.to - span.from);
  });
  function cardLimits(): CardLimits {
    const gl = renderer.getContext();
    const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
    return { renderbuffer: gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), viewport: [vp[0], vp[1]], texture: gl.getParameter(gl.MAX_TEXTURE_SIZE) };
  }
  // a pause for the page (the progress shows, Cancel is heard) that a hidden tab doesn't slow down
  const breathe = () => new Promise<void>((r) => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });
  // drawn before the first frame and thrown away: fades, the heads' motors and the haze settle
  const SETTLE = 2;
  async function renderVideo() {
    if (rendering || take || !renderer || !canvas || !host) return;
    renderPanel = false;
    if (!renderable) { ui.toast('This browser can\'t render video (no WebCodecs). Chrome, Edge and Safari can.', 7000); return; }
    // (from a saved view: the camera set there first, no flight in the first frames)
    const sv = rView ? app.show.settings.stage3d?.views?.find((v) => v.name === rView) : undefined;
    if (sv) { fly = null; camMode = null; lensBack(); camera.position.set(...sv.p); controls.target.set(...sv.t); controls.update(); }
    const o = $state.snapshot(rOpts) as ROpts, size = (import.meta.env.DEV && testSize) ? { ...RENDER_SIZES[o.size], ...testSize } : RENDER_SIZES[o.size];
    const big = tooBig(size.w, size.h, cardLimits(), size.label);
    if (big) { ui.toast(big, 9000); return; }
    const tl = app.show.timeline ? ($state.snapshot(app.show.timeline) as Timeline) : undefined;
    const song = o.what !== 'look' && songThere && tl;
    const span = spanOf(tl);
    const from = song ? (o.what === 'here' ? Math.max(span.from, Math.min(span.to - 0.5, app.timeline.position)) : span.from) : 0;
    // (from the playhead: for the seconds asked, up to the song's end; a short clip with its sound
    // could only be had as the look as it is, which has none)
    const to = song ? (o.what === 'here' ? Math.min(span.to, from + o.seconds) : span.to) : o.seconds;
    const settle = (import.meta.env.DEV && testSettle !== null) ? testSettle : SETTLE;
    const n = frameCount(to - from, o.fps), name = renderName(app.show.meta.name, o.size, new Date());
    // where it goes: asked first where the browser can (Chrome, Edge), so an 8K file goes straight
    // to disk; else it's kept as it's made and saved at the end
    let handle: FileSystemFileHandle | undefined;
    const picker = (window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<FileSystemFileHandle> }).showSaveFilePicker;
    if (picker) {
      try { handle = await picker({ suggestedName: name, types: [{ description: 'MP4 video', accept: { 'video/mp4': ['.mp4'] } }] }); }
      catch (e) { if ((e as DOMException)?.name === 'AbortError') return; handle = undefined; }
    }
    const bits = renderBits(size.w, size.h, o.fps);
    let mb: typeof import('mediabunny');
    try { mb = await import('mediabunny'); } catch { ui.toast('The video maker didn\'t load (offline and never used here before?). Try again online.', 8000); return; }
    const codec = await mb.getFirstEncodableVideoCodec([...VIDEO_CODECS], { width: size.w, height: size.h, bitrate: bits, frameRate: o.fps }).catch(() => null);
    if (!codec) { ui.toast(`This browser can't encode ${size.label} video here (none of H.264, HEVC, AV1 or VP9 at ${size.w} x ${size.h}). Try a smaller size, or Chrome or Edge.`, 10000); return; }
    renderStop = false;
    rendering = { k: 0, n, codec: CODEC_NAMES[codec], label: size.label, phase: 'sound' };
    ui.recording = true;                   // (the layout holds still meanwhile, as for a take)
    const started = performance.now();
    let output: InstanceType<typeof mb.Output> | undefined, file: ChunkFile | undefined;
    let lost = false;
    const onLost = () => { lost = true; renderStop = true; };
    canvas.addEventListener('webglcontextlost', onLost);
    try {
      // the sound: the song from the render's start to its end, at full, and the crowd as you hear it
      // (its volume, or none when it's switched off)
      let mix: AudioBuffer | undefined;
      const P = app.timeline, crowd = tl?.crowd?.length && P.crowdOn ? { items: tl.crowd, volume: P.crowdVolume } : undefined;
      if (song) { try { await P.prepare(); mix = await mixSong({ song: P.song, demo: !!tl.demo, from, to, crowd }); } catch { mix = undefined; } }
      lastMix = mix ? { secs: mix.duration, rms: rmsOf(mix, 2) } : null;
      if (renderStop) throw new Error('stopped');
      file = handle ? undefined : new ChunkFile();
      const writable = (handle ? await handle.createWritable() : file!.writable()) as WritableStream;
      output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: false }), target: new mb.StreamTarget(writable, { chunked: true }) });
      const video = new mb.CanvasSource(canvas, { codec, bitrate: bits, keyFrameInterval: 2, latencyMode: 'quality' });
      output.addVideoTrack(video, { frameRate: o.fps });
      let sound: InstanceType<typeof mb.AudioBufferSource> | undefined, soundCodec = '';
      if (mix) {
        const ac = await mb.getFirstEncodableAudioCodec([...AUDIO_CODECS], { numberOfChannels: 2, sampleRate: mix.sampleRate, bitrate: 256e3 }).catch(() => null);
        if (ac) { sound = new mb.AudioBufferSource({ codec: ac, bitrate: 256e3 }); output.addAudioTrack(sound); soundCodec = CODEC_NAMES[ac]; }
      }
      await output.start();
      // (the sound goes in as the pictures do: the file takes them side by side)
      const soundIn = sound && mix ? sound.add(mix).then(() => sound!.close()) : Promise.resolve();
      // the stage at the video's size, drawn by this loop instead of the screen's
      const show = $state.snapshot(app.show) as Show;
      const at = new ShowAt({ show, burstValues: (a) => app.burstValues(a), shown: (st, fr) => app.ledShown(st, fr) },
        app.renderStart(o.programmer), from - settle, song ? tl : undefined, song && o.what === 'song');
      takePr = renderer.getPixelRatio(); takeSz = { w: size.w, h: size.h }; takeFov = fitTall(size.w, size.h);
      renderer.setPixelRatio(1); composer.setPixelRatio(1); resize();
      taking = true;
      // (the stage's clock goes on from now: the frames before the video start right after the last shown one)
      const base = performance.now() + settle * 1000;
      const drawAt = (secs: number) => {
        const m = at.step(secs);
        src = { drawn: m.drawn, stage: m.stage, beats: m.beats, music: !!song && secs >= 0 && secs < (tl?.duration ?? 0) };
        draw(base + (secs - from) * 1000);
      };
      for (let s = from - settle; s < from - 1e-6; s += 1 / o.fps) drawAt(s);
      rendering.phase = 'frames';
      for (let k = 0; k < n; k++) {
        if (renderStop) break;
        drawAt(from + k / o.fps);
        await video.add(k / o.fps, 1 / o.fps);
        rendering.k = k + 1;
        if ((k & 7) === 7 || k === n - 1) rendering.left = timeLeft(k + 1, n, performance.now() - started);
        await breathe();
      }
      if (renderStop) throw new Error(lost ? 'lost' : 'stopped');
      rendering.phase = 'saving';
      video.close();
      await soundIn;
      await output.finalize();
      const secs = n / o.fps, bytes = file?.size;
      if (file) saveVideo(file.blob('video/mp4'), name);
      ui.toast(`Saved "${handle?.name ?? name}" (${size.label}, ${o.fps} frames a second, ${clock(secs)}, ${CODEC_NAMES[codec]}${soundCodec ? ` with ${soundCodec} sound` : ', no sound'}${bytes ? `, ${megabytes(bytes)} MB` : ''}; rendered in ${clock((performance.now() - started) / 1000)})`, 9000);
    } catch (e) {
      try { await output?.cancel(); } catch { /* gone already */ }
      const why = (e as Error)?.message;
      if (why === 'stopped') ui.toast('Render stopped. Nothing saved.', 5000);
      else if (why === 'lost' || lost) ui.toast(`The graphics card gave up at ${size.label} (out of memory?). Try a smaller size, close other tabs, or another computer.`, 10000);
      else ui.toast(`The render stopped (${String(why ?? e).slice(0, 120)}). Nothing saved.`, 9000);
    } finally {
      canvas?.removeEventListener('webglcontextlost', onLost);
      src = null; taking = false; rendering = null; ui.recording = false;
      // (the render's frames ran on the video's clock, ahead of the real one: the live view would
      // wait for the real clock to catch up, seconds of black)
      drawnAt = 0;
      if (!gone) { sizeBack(); last = performance.now(); }
    }
  }

  // closing: the 3D stage is going away (no size to go back to); save: the file, or only stop
  async function stopRecording(save = true, closing = false) {
    const t = take;
    if (!t) return;
    take = null; taking = false; ui.recording = false;
    clearInterval(recTimer); clearInterval(hiddenDraw); hiddenDraw = 0;
    const file = t.stop(), secs = t.seconds;
    // (choppy: fewer frames drawn a second than a video needs, said with what to try)
    const choppy = secs >= 2 ? stutterNote(t.drawnFps, takeKind) : undefined;
    if (!closing) sizeBack();
    if (!save) return;
    const blob = await file;
    if (!blob.size) { ui.toast('Nothing was recorded (too short, or the browser gave nothing back)', 5000); return; }
    const name = videoName(takeShow, t.startedAt, extOf(blob.type || t.mime));
    saveVideo(blob, name);
    ui.toast(`Saved "${name}" (${clock(secs)}, ${megabytes(blob.size)} MB)${choppy ? `. ${choppy}` : ''}`, choppy ? 10000 : 5000);
  }
  // A tall take's lens: wide enough across for the band (where it stands in this room) and the lights,
  // seen from where the camera is now; null for a wide take (the views are made for those)
  function fitTall(w: number, h: number): number | null {
    if (h <= w) return null;
    camera.updateMatrixWorld();
    const inv = camera.matrixWorldInverse, pts: THREE.Vector3[] = [], b = room.band, a = w / h;
    for (const x of [-b.x, b.x]) for (const y of [DECK, DECK + 2.3]) for (const z of [b.z0, b.z1]) pts.push(new THREE.Vector3(x, y, z).applyMatrix4(inv));
    for (const f of fixtures) pts.push(new THREE.Vector3(f.p.x, f.p.y, f.p.z).applyMatrix4(inv));
    return tallFov(a, pts, Math.min(62, 42 * Math.pow(0.85 / a, 0.5)));
  }
  // A still picture (a PNG at the render panel's size) of the stage as it is now: the deliverable for a
  // proposal, without rendering a video. One frame drawn at that size, then the view comes back.
  let picturing = $state(false);
  async function savePicture() {
    if (!renderer || !canvas || rendering || take || picturing) return;
    const size = RENDER_SIZES[rOpts.size];
    picturing = true;
    takePr = renderer.getPixelRatio(); takeSz = { w: size.w, h: size.h }; takeFov = fitTall(size.w, size.h);
    renderer.setPixelRatio(1); composer.setPixelRatio(1); resize();
    taking = true;
    let blob: Blob | null = null;
    try {
      // (a few frames: the bloom and the haze settle at the new size)
      for (let i = 0; i < 3; i++) draw(performance.now());
      blob = await new Promise<Blob | null>((res) => canvas!.toBlob(res, 'image/png'));
    } catch { blob = null; } finally {
      taking = false; drawnAt = 0; sizeBack(); last = performance.now(); picturing = false;
    }
    if (!blob?.size) { ui.toast(`No picture came back at ${size.label} (the graphics card too small?). Try a smaller size.`, 6000); return; }
    const name = videoName(app.show.meta.name || 'Show', new Date(), 'png');
    saveVideo(blob, name);
    ui.toast(`Saved "${name}" (${size.w} x ${size.h})`, 4000);
  }
  function sizeBack() {
    takeSz = null; takeFov = null;
    if (!renderer) return;
    renderer.setPixelRatio(takePr); composer.setPixelRatio(takePr); resize();
  }
  // a hidden tab gets no animation frames: while a take runs a timer draws instead (one frame
  // waiting at a time, so the loop carries on as one when the tab comes back)
  function hiddenTake() {
    clearInterval(hiddenDraw); hiddenDraw = 0;
    if (document.hidden && taking) hiddenDraw = window.setInterval(() => { cancelAnimationFrame(raf); frame(performance.now()); }, 1000 / FPS);
  }
  // where the picture is in the canvas element (a take of another shape sits letterboxed in it)
  function shown() {
    const r = canvas!.getBoundingClientRect();
    if (!takeSz) return r;
    const k = Math.min(r.width / takeSz.w, r.height / takeSz.h), w = takeSz.w * k, h = takeSz.h * k;
    return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, width: w, height: h };
  }

  // ---- the toolbar on one row: what doesn't fit goes into More (⋯), on a phone the camera too
  let hostW = $state(1200);
  // (measured: everything is about 1070 px wide; the camera, click tools, Venue, Record and More
  // about 670; on a phone the click tools, Record and More about 270)
  // (the WebM note next to Record takes about 60 px more)
  // (wide: every tool on one row, the camera moves and the Haze/Glow/Ambient sliders too)
  // (mid needs room for the cameras, Select/Move/Turn/Aim, Venue, Record, Render and ⋯ in one row:
  // ~780 px where you can edit, less where the stage is only watched)
  // (the camera and Venue stay on the toolbar on a laptop: there Record and Render are their
  // symbols, their words from 900 px; the mid toolbar needs ~690 px then, it was ~945 with them)
  // (by the width first; then, when the toolbar still doesn't fit in one row, a step smaller at a
  // time: wide -> mid, then without the words, then Measure into More, then narrow. Measured, not
  // guessed: a button more in the toolbar (Selected, Measure) pushed Render and More off its end)
  const baseTier = $derived(hostW >= (webmOnly ? 1240 : 1195) ? 'wide' : hostW >= (readonly ? 600 : 700) ? 'mid' : 'narrow');
  let squeeze = $state(0), toolsEl = $state<HTMLDivElement>();
  // (the steps after the width's own tier: wide has one more, mid -> narrow comes last)
  const step = $derived(baseTier === 'wide' ? squeeze - 1 : baseTier === 'mid' ? squeeze : 3);
  const tier = $derived(baseTier === 'narrow' || step >= 3 ? 'narrow' : baseTier === 'wide' && squeeze === 0 ? 'wide' : 'mid');
  const words = $derived(hostW >= 900 && !(tier === 'mid' && step >= 1));
  const measureInMore = $derived(tier === 'narrow' || (tier === 'mid' && step >= 2));
  $effect(() => { void hostW; untrack(() => { squeeze = 0; overWas = []; }); });
  let overWas: number[] = [];               // (how much didn't fit at each step: for tests)
  $effect(() => {
    void tier; void words; void mode; void app.selected.length; void squeeze;
    const t = toolsEl;
    if (!t) return;
    void tick().then(() => { const over = t.scrollWidth - t.clientWidth; overWas[squeeze] = over; if (over > 1 && squeeze < (baseTier === 'wide' ? 4 : 3)) squeeze++; });
  });
  let more = $state(false);
  let venueBtn = $state<HTMLButtonElement>(), moreBtn = $state<HTMLButtonElement>(), venueEl = $state<HTMLDivElement>();
  // (from More, which closes: the keys go on in the panel, not lost on the page)
  function openVenue(fromMore: boolean) {
    venuePanel = true; more = false;
    if (fromMore) void tick().then(() => venueEl?.querySelector<HTMLElement>('button.load')?.focus());
  }
  function closeVenue() { venuePanel = false; (venueBtn ?? moreBtn)?.focus(); }
  // (Shift held while turning a truss: free, no 15° steps)
  function shiftKey(e: KeyboardEvent) {
    if (shiftHeld === e.shiftKey) return;
    shiftHeld = e.shiftKey;
    const deck = pieceMulti.length > 1 ? setHasDeck(pieceMulti) : selPiece?.kind === 'deck';
    if (gizmo && gizmoOn === 'piece' && gizmo.mode === 'rotate' && !deck) gizmo.setRotationSnap(shiftHeld ? null : TURN_SNAP * RD);
  }
  function keys(e: KeyboardEvent) {
    shiftKey(e);
    if (e.key === 'Escape' && venuePanel && shownNow && !dialogOpen()) { e.preventDefault(); closeVenue(); }
    // (a piece of your truss selected: Delete takes it away, Escape lets go of it; not while typing)
    const typing = (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]');
    if (pieceSel && shownNow && !readonly && !dialogOpen() && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // (several selected: Delete leaves them be, one at a time is safer; Escape ends picking lights first)
      if ((e.key === 'Delete' || e.key === 'Backspace') && pieceMulti.length < 2 && !pickFor) { e.preventDefault(); void removePiece(pieceSel); }
      else if (e.key === 'Escape' && !venuePanel) { e.preventDefault(); if (pickFor) { pickFor = null; pickIds = []; } else pieceSel = null; }
    }
    else if (e.key === 'Escape' && mode === 'measure' && meas && shownNow && !dialogOpen()) { e.preventDefault(); meas = null; }
  }
  // the selection's panel folds to its name (kept per browser)
  let selOpen = $state(SEL_PANEL_OPEN.get());
  function foldSel() { selOpen = !selOpen; SEL_PANEL_OPEN.set(selOpen); }
</script>

<svelte:document onfullscreenchange={() => { full = !!document.fullscreenElement; queueMicrotask(resize); }} onvisibilitychange={hiddenTake} />
<!-- (leaving the page ends a take cleanly; there's no time left to save it) -->
<svelte:window onkeydown={keys} onkeyup={shiftKey} onblur={() => { shiftHeld = false; }} onpagehide={() => { if (take) void stopRecording(false, true); }} />

<!-- the tools that sit in the toolbar when there's room, in More (⋯) when there isn't -->
{#snippet cameraSeg()}
  <div class="seg" role="group" aria-label="Camera">
    {#each Object.entries(VIEWS) as [k, label] (k)}<button class="ghost" onclick={() => { view(k as ViewKey); more = false; }}>{label}</button>{/each}
    {#if !readonly}<button class="ghost" onclick={() => { focusSel(); more = false; }} disabled={!app.selected.length} title={app.selected.length ? `The camera to the ${app.selected.length === 1 ? 'selected light' : `${app.selected.length} selected lights`}` : 'Select lights first: the camera goes to them'}>Selected</button>{/if}
    <button class="ghost" class:on={!!camMode} aria-pressed={!!camMode} onclick={() => (camMode ? stopCam() : startCam(camPick))} title={camMode ? `${picked.says}. Click or drag the stage to stop` : picked.says}>{picked.name}</button>
    <button class="ghost caret" data-popover-toggle class:on={camMenu} aria-expanded={camMenu} aria-controls="cam-moves" aria-label="Pick a camera move" title="How the camera moves by itself: Tour, Broadcast, Crane, Steadicam, Drone, Band cam" onclick={openMoves}><Icon name="down" size={12} /></button>
  </div>
  {#if camMenu && tier === 'narrow'}{@render camMoves()}{/if}
{/snippet}
{#snippet camMoves()}
  <div class="cammoves" id="cam-moves" role="group" aria-label="Camera moves" use:dismiss={closeMoves}>
    {#each CAM_MODES as m (m.id)}
      <button class="ghost" class:on={camMode === m.id} aria-pressed={camMode === m.id} title={m.says} onclick={() => { startCam(m.id); more = false; }}><b>{m.name}</b><span>{m.line}</span></button>
    {/each}
    <!-- views saved with the show ("From table 12"): a click goes there, kept in the show file -->
    <div class="myviews" role="group" aria-label="Your views">
      <b class="faint">Your views</b>
      {#each app.show.settings.stage3d?.views ?? [] as v, i (i)}
        <span class="myview"><button class="ghost" onclick={() => { goSaved(v); camMenu = false; more = false; }} title="The camera to {v.name}">{v.name}</button>{#if !readonly}<button class="ghost x" onclick={() => dropView(i)} aria-label="Forget the view {v.name}" title="Forget it">×</button>{/if}</span>
      {/each}
      {#if !readonly}<button class="ghost" onclick={() => void saveView()}>Save this view…</button>{/if}
    </div>
  </div>
{/snippet}
{#snippet looks()}
  <label class="slide" title="How much haze is in the air: how much of the beams you see (the fog and haze machines add to it)">Haze <input type="range" min="0" max="1" step="0.05" bind:value={hazeAmt} aria-label="Haze in the air" /></label>
  <label class="slide" title="The glow round bright lenses (0: none; it costs a little speed)">Glow <input type="range" min="0" max="0.8" step="0.05" bind:value={glow} aria-label="Glow" /></label>
  <label class="slide" title="The room's own light besides your lights (the sky, the house, reflections): 0 is a dark venue where only your lights show anything">Ambient <input type="range" min="0" max="1" step="0.01" bind:value={ambient} aria-label="Ambient light" /></label>
  <label class="slide" title="How much your lights light up the room round them (the band, the deck, the walls, the haze's glow): 0 only their beams and where they land, full as bright as a real rig's spill gets">Spill <input type="range" min="0" max="1" step="0.05" bind:value={spill} aria-label="Spill from your lights" /></label>
{/snippet}
{#snippet sizePick()}
  <label class="slide" title="How big the video is: 1080p is 1920 x 1080 whatever the window, 9:16 is 1080 x 1920 for phones (Reels, Stories), As shown is the 3D stage as it is on the screen">{#if tier !== 'wide'}Video{/if}
    <select bind:value={videoSize} disabled={!!take} aria-label="Video size"><option value="1080p">1080p</option><option value="vertical">9:16</option><option value="shown">As shown</option></select></label>
  <!-- (on the wide toolbar the sliders have its room: Record's own title says it) -->
  {#if webmOnly && tier !== 'wide'}<span class="webm" role="note" aria-label="WebM only" title={WEBM_NOTE}>WebM</span>{/if}
{/snippet}
{#snippet fullBtn(text: boolean)}
  <button class="ghost" onclick={fullscreen} aria-label={full ? 'Leave full screen' : 'Full screen'} title="Full screen (for a presentation)"><Icon name={full ? 'close' : 'eye'} />{#if text}{full ? 'Leave full screen' : 'Full screen'}{/if}</button>
{/snippet}

<!-- (only while its view is shown: a hidden view's stage keeps its parts and its state, not its
     page elements; folded away it measures 0, the toolbar keeps the layout it had) -->
{#if shownNow}
<div class="s3" class:narrow={tier === 'narrow'} bind:this={host} bind:clientWidth={() => hostW, (v) => { if (v > 0) hostW = v; }}>
  <!-- the canvas comes from the world (built here, or handed on from the last view: see the top) -->
  <!-- (the picture's words are under What's on stage, R36-7) -->
  <div class="cv" bind:this={cvHost} role="img" aria-label="The stage in 3D: in words under What's on stage" aria-describedby="stage-said"></div>
  {#if meas && measSaid}<div class="meas" bind:this={measLabel} role="status"><b>{measSaid.big}</b><span>{measSaid.small}</span></div>{/if}
  <div class="top">
    <div class="tools" class:tight={tier === 'mid' && step >= 1} role="toolbar" aria-label="3D stage" bind:this={toolsEl}>
      {#if tier !== 'narrow'}{@render cameraSeg()}{/if}
      {#if !readonly}
        <div class="seg" role="group" aria-label="What a click does">
          <button class="ghost" class:on={mode === 'select'} aria-pressed={mode === 'select'} onclick={() => (mode = 'select')} title="Click a light to select it (Shift adds)">Select</button>
          <button class="ghost" class:on={mode === 'move'} aria-pressed={mode === 'move'} onclick={() => (mode = 'move')} title="Drag the arrows to move the selected light; let go near a truss and it hangs on it">Move</button>
          <button class="ghost" class:on={mode === 'turn'} aria-pressed={mode === 'turn'} onclick={() => (mode = 'turn')} title="Drag the rings to turn the selected light">Turn</button>
          <button class="ghost" class:on={mode === 'aim'} aria-pressed={mode === 'aim'} onclick={() => (mode = 'aim')} title="Click on the stage: the selected moving heads point there">Aim</button>
          {#if !measureInMore}<button class="ghost" class:on={mode === 'measure'} aria-pressed={mode === 'measure'} onclick={() => (mode = 'measure')} title="Click two points (the deck, the floor, a light): how far apart they are. One light: how high it hangs and where its beam lands">Measure</button>{/if}
          {#if app.selected.length === 1 && app.kinds[app.selected[0]] === 'mover'}
            <button class="ghost" class:on={mode === 'calib'} aria-pressed={mode === 'calib'} onclick={() => (mode = 'calib')} title="Point the real head at a spot on the stage (the pan/tilt pad), then click that spot here: the 3D stage and Aim match the room">Calibrate</button>
          {/if}
        </div>
      {/if}
      <span class="grow"></span>
      {#if tier !== 'narrow' && !readonly}<button class="ghost" bind:this={venueBtn} class:on={venuePanel} aria-expanded={venuePanel} onclick={() => (venuePanel ? closeVenue() : openVenue(false))} title="Your own venue as a 3D model (.glb), or the built-in stage">Venue</button>{/if}
      <!-- (the sliders in one box on the toolbar: one frame round all four, room for the rest) -->
      {#if tier === 'wide'}<div class="slides" role="group" aria-label="How the stage looks">{@render looks()}</div>{/if}
      {#if take}
        <div class="seg recseg" role="group" aria-label="Recording">
          <span class="rec" role="timer" aria-label="Recording: {clock(recSecs)}"><span class="dot"></span>REC {clock(recSecs)}</span>
          <button class="ghost" onclick={() => void stopRecording()} aria-label="Stop and save the video" title="Stop recording and save the video file"><Icon name="stop" size={14} />{#if tier !== 'narrow' && words}Stop{/if}</button>
        </div>
      {:else}
        <button class="ghost recbtn" class:off={!recordable} onclick={record} aria-label="Record a video"
          title={recordable ? `Record a video of the 3D stage with the song (${SIZE_SAYS[videoSize]}); Stop saves it${webmOnly ? `. ${WEBM_NOTE}` : ''}` : 'This browser can\'t record video here'}><Icon name="record" size={14} />{#if tier === 'mid' && words}Record{/if}</button>
      {/if}
      {#if rendering}
        <div class="seg recseg" role="group" aria-label="Rendering">
          <span class="rec rend" role="status" aria-label="Rendering {rendering.label}: {rendering.k} of {rendering.n} frames">{rendering.label}
            {rendering.phase === 'sound' ? 'sound…' : rendering.phase === 'saving' ? 'saving…' : `${Math.floor((rendering.k / rendering.n) * 100)} %`}{#if rendering.phase === 'frames' && rendering.left !== undefined}{' '}· {clock(rendering.left)} left{/if}</span>
          <!-- (always with its word: during a render it's the one button that matters) -->
          <button class="ghost stoprend" onclick={() => (renderStop = true)} aria-label="Stop rendering" title="Stop the render (nothing is saved)"><Icon name="stop" size={14} />Stop</button>
        </div>
      {:else if !take}
        <button class="ghost" data-popover-toggle class:on={renderPanel} aria-expanded={renderPanel} class:off={!renderable} onclick={() => (renderPanel = !renderPanel)} aria-label="Render a video"
          title={renderable ? 'Render a video frame by frame: up to 8K, never a dropped frame (slower than real time)' : 'This browser can\'t render video here'}><Icon name="film" size={14} />{#if tier !== 'narrow' && tier !== 'wide' && words}Render{/if}</button>
      {/if}
      {#if tier === 'wide'}
        {@render sizePick()}{@render fullBtn(false)}
      {:else}
        <button class="ghost" bind:this={moreBtn} data-popover-toggle class:on={more} aria-expanded={more} aria-label="More" title="More: {tier === 'narrow' ? 'camera, ' : ''}haze, glow, {readonly || tier !== 'narrow' ? '' : 'venue, '}video size, full screen" onclick={() => (more = !more)}><Icon name="more" /></button>
      {/if}
    </div>
    {#if camMenu && tier !== 'narrow'}{@render camMoves()}{/if}
    {#if more && tier !== 'wide'}
      <div class="more" role="group" aria-label="More for the 3D stage" use:dismiss={() => { const inside = !!document.activeElement?.closest('.more'); more = false; if (inside) moreBtn?.focus(); }}>
        {#if tier === 'narrow'}{@render cameraSeg()}{/if}
        <div class="row">{@render looks()}</div>
        <div class="row">
          {#if !readonly && tier === 'narrow'}<button class="ghost" onclick={() => openVenue(true)} title="Your own venue as a 3D model (.glb), or the built-in stage">Venue…</button>{/if}
          {@render sizePick()}
          {@render fullBtn(true)}
        </div>
        <!-- (when the tools row has no room for Measure: it's here) -->
        {#if measureInMore && !readonly}<div class="row"><button class="ghost" class:on={mode === 'measure'} aria-pressed={mode === 'measure'} onclick={() => { mode = 'measure'; more = false; }}>Measure</button></div>{/if}
        <!-- (the gallery of what this stage draws: every kind of light and machine, live) -->
        <div class="row"><button class="ghost" onclick={() => { more = false; ui.modal = 'gallery'; }}><Icon name="image" size={14} />What the 3D stage draws (gallery)</button></div>
      </div>
    {/if}
    {#if renderPanel && !rendering}
      <div class="venue rpanel" role="group" aria-label="Render a video" use:dismiss={() => (renderPanel = false)}>
        <div class="vhead"><b>Render a video</b><button class="ghost x" onclick={() => (renderPanel = false)} aria-label="Close the render panel" title="Close (Esc)"><Icon name="close" size={14} /></button></div>
        <div class="seg rooms" role="group" aria-label="Video size">
          {#each RENDER_ORDER as k (k)}<button class="ghost" class:on={rOpts.size === k} aria-pressed={rOpts.size === k} onclick={() => (rOpts.size = k)} title={RENDER_SIZES[k].says}>{RENDER_SIZES[k].label}</button>{/each}
        </div>
        <label class="fld"><span>Frames a second</span>
          <select bind:value={rOpts.fps} aria-label="Frames a second">{#each RENDER_FPS as f (f)}<option value={f}>{f}</option>{/each}</select></label>
        {#if app.show.settings.stage3d?.views?.length}
          <label class="fld"><span>From</span>
            <select bind:value={rView} aria-label="Render from">
              <option value="">where the camera is now</option>
              {#each app.show.settings.stage3d.views as v (v.name)}<option value={v.name}>the view {v.name}</option>{/each}
            </select></label>
        {/if}
        <div class="what" role="radiogroup" aria-label="What to render">
          {#if songThere}
            <label class="ck"><input type="radio" name="rwhat" value="song" bind:group={rOpts.what} /> The song, from its start</label>
            <label class="ck"><input type="radio" name="rwhat" value="here" bind:group={rOpts.what} /> The song, from the playhead ({clock(Math.max(0, app.timeline.position))})</label>
          {/if}
          <label class="ck"><input type="radio" name="rwhat" value="look" checked={rOpts.what === 'look' || !songThere} onchange={() => (rOpts.what = 'look')} /> The look as it is, no sound{songThere ? '' : ' (no song on the timeline)'}</label>
          {#if rOpts.what !== 'song' || !songThere}
            <label class="ck secs">For <input type="number" min="1" max="3600" bind:value={rOpts.seconds} aria-label="Seconds to render" onkeydown={(e) => e.stopPropagation()} /> s{rOpts.what === 'here' && songThere ? ", at most to the song's end" : ''}</label>
          {/if}
        </div>
        <label class="ck"><input type="checkbox" bind:checked={rOpts.programmer} /> With what's in the programmer</label>
        <!-- (previs is set in the programmer and not recorded yet: without it the video was a dark room) -->
        {#if !rOpts.programmer && progHeld}<p class="warnnote">What you set and haven't recorded isn't in it: the video shows what the cues play{app.show.cueLists.some((l) => l.cues.length) ? '' : ', and nothing is recorded, so it would be dark'}. <button class="ghost sm" onclick={() => (rOpts.programmer = true)}>Put it in</button></p>{/if}
        <p class="faint note">{clock(renderSecs)} of video, about {megabytes((renderBits(RENDER_SIZES[rOpts.size].w, RENDER_SIZES[rOpts.size].h, rOpts.fps) + 256e3) * renderSecs / 8)} MB.
          Drawn frame by frame: slower than real time at 4K and 8K, but never a dropped frame. Nothing goes out to the lights from it; the show here goes on as it is.</p>
        <div class="row"><button class="load" onclick={() => void renderVideo()} disabled={!renderable}>Render {RENDER_SIZES[rOpts.size].label}</button>
          <!-- (one picture of the stage as it is now, at this size: for a proposal or the client) -->
          <button class="ghost" onclick={() => void savePicture()} disabled={picturing} title="A PNG of the stage as it is now, at {RENDER_SIZES[rOpts.size].w} x {RENDER_SIZES[rOpts.size].h}">Save a picture</button></div>
      </div>
    {/if}
    {#if venuePanel && !readonly}
      <div class="venue" role="group" aria-label="The venue" bind:this={venueEl}>
        <div class="vhead"><b>Venue</b><button class="ghost x" onclick={closeVenue} aria-label="Close the venue panel" title="Close (Esc)"><Icon name="close" size={14} /></button></div>
        <div class="seg rooms" role="group" aria-label="Room">
          <!-- (concerts and parties, then the rooms people sit in, then the test truss and your own) -->
          {#each ROOMS_PICKED as r (r.id)}<button class="ghost" class:on={room.id === r.id} aria-pressed={room.id === r.id} onclick={() => setRoom(r.id)} title={r.title}>{r.label}</button>{/each}
        </div>
        {#if room.id === 'custom'}
          <!-- (each as it's set: the room is built again; the plan's width and depth are these too) -->
          <div class="size" role="group" aria-label="Your stage's size">
            <label class="fld"><span>Width m</span><input type="number" min="2" max="40" step="0.5" value={size.w} aria-label="Stage width (m)" onchange={(e) => setSize('w', (e.target as HTMLInputElement).valueAsNumber)} onkeydown={(e) => e.stopPropagation()} /></label>
            <label class="fld"><span>Depth m</span><input type="number" min="1.5" max="25" step="0.5" value={size.d} aria-label="Stage depth (m)" onchange={(e) => setSize('d', (e.target as HTMLInputElement).valueAsNumber)} onkeydown={(e) => e.stopPropagation()} /></label>
            <label class="fld"><span>Truss m</span><input type="number" min="2.5" max="15" step="0.1" value={size.trussY} aria-label="Truss height (m, its underside above the floor)" title="Its underside above the floor" onchange={(e) => setSize('trussY', (e.target as HTMLInputElement).valueAsNumber)} onkeydown={(e) => e.stopPropagation()} /></label>
            <label class="fld"><span>Trusses</span><input type="number" min="0" max="4" step="1" value={size.trusses} aria-label="Trusses over the stage" onchange={(e) => setSize('trusses', (e.target as HTMLInputElement).valueAsNumber)} onkeydown={(e) => e.stopPropagation()} /></label>
            <label class="ck"><input type="checkbox" checked={size.riser} onchange={(e) => setSize('riser', (e.target as HTMLInputElement).checked)} /> On a riser ({DECK} m up); off: on the floor</label>
          </div>
        {/if}
        <!-- your own truss and towers, on top of the room's (model/rigPieces.ts) -->
        <div class="ownrig" role="group" aria-label="Your own truss">
          <span class="faint">Your truss and decks{rigNow.length ? `: ${rigNow.length} ${rigNow.length === 1 ? 'piece' : 'pieces'}` : ''}</span>
          <button class="ghost" onclick={addTruss} title="A 4 m straight truss over the middle of the stage: click it to select it, drag the arrows to move it (what hangs on it goes along)">Add truss</button>
          <button class="ghost" onclick={addTower} title="A ground support tower: under the selected truss's free end, or in the middle of the stage">Add tower</button>
          <button class="ghost" onclick={addDeck} title="A 2 x 1 m stage deck on 0.4 m legs: another one butts on next to the last; drag it and its edges snap to its neighbours'">Add deck</button>
        </div>
        <label class="fld bandname"><span>Band name (on the banners and screens)</span>
          <input type="text" maxlength="60" value={app.show.settings.bandName ?? ''} placeholder="Empty: the band's picture" aria-label="Band name"
            oninput={(e) => previewBand((e.target as HTMLInputElement).value)} onchange={(e) => setBandName((e.target as HTMLInputElement).value)} onkeydown={(e) => { e.stopPropagation(); if (e.key === 'Enter') setBandName((e.target as HTMLInputElement).value); }} /></label>
        <input type="file" accept=".glb,.gltf,model/gltf-binary,model/gltf+json" hidden bind:this={modelFile} onchange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''; if (f) void loadModel(f); }} />
        <button class="load" onclick={() => modelFile?.click()}>{vm ? 'Another model…' : 'Load a 3D model (.glb)…'}</button>
        {#if vm}
          <span class="faint name" title={vm.name}>{vm.name}</span>
          {#each [['scale', 'Size ×', 0.1], ['x', 'X m', 0.1], ['y', 'Height m', 0.1], ['z', 'Z m', 0.1], ['yaw', 'Turn °', 5]] as const as [k, label, step] (k)}
            <label class="fld"><span>{label}</span><input type="number" step={step} value={vm[k]} aria-label="Model {label}" onchange={(e) => setModel(k, (e.target as HTMLInputElement).valueAsNumber)} onkeydown={(e) => e.stopPropagation()} /></label>
          {/each}
          <button class="ghost" onclick={removeModel}>Remove it</button>
        {/if}
        <label class="ck"><input type="checkbox" checked={!app.show.settings.stage3d?.hideVenue} onchange={(e) => setHideVenue(!(e.target as HTMLInputElement).checked)} /> {BUILT[room.id] ?? 'The built-in stage'}</label>
        {#if room.id === 'hall' || room.id === 'pub'}<label class="ck" title="Like a real show's screens: what a TV director's cameras film, live (off: the band's name)"><input type="checkbox" checked={liveScreens} onchange={(e) => setLiveScreens((e.target as HTMLInputElement).checked)} /> The live camera on the screens</label>{/if}
      </div>
    {/if}
    <!-- (up here, under the toolbar: never over the selection's numbers at the bottom) -->
    {#if mode === 'aim' && !readonly}<p class="aimhint">Click on the stage: the selected moving heads point there.</p>{/if}
    <!-- the aim helpers: the beams' footprints on the floor; with Aim, a mark of the show's to point
         at, keeping it as a position preset, and which heads can't get there -->
    {#if !readonly && (mode === 'select' || mode === 'move' || mode === 'turn' || mode === 'aim')}
      <div class="aimbar" role="group" aria-label="Aim helpers">
        <button class="ghost" class:on={footOn} aria-pressed={footOn} onclick={() => { footOn = !footOn; footAt = -1e9; }} title="Where every lit light's beam lands on the floor, from its zoom: see the coverage and the gaps">Footprints</button>
        {#if mode === 'aim'}
          <select aria-label="Aim at mark" title="Point the selected lights at one of the stage's marks" value="" onchange={(e) => { const el = e.target as HTMLSelectElement, id = el.value; el.value = ''; if (id) aimMark(id); }} onkeydown={(e) => e.stopPropagation()}>
            <option value="">Aim at mark…</option>
            {#each marksNow as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
          </select>
          {#if lastAim}<button class="ghost" onclick={saveAimPreset} title="Keep where they point now as a position preset ({lastAim.name}): each head its own pan and tilt">Save as position preset</button>{/if}
        {/if}
        {#if misses.length}
          <span class="miss" role="status">{#each misses as m, i (m.id)}{i ? ', ' : ''}<b>{m.name}</b> {m.why === 'range' ? "can't reach it" : 'truss in the way'}{/each}</span>
        {/if}
      </div>
    {/if}
    {#if mode === 'calib' && !readonly}<p class="aimhint">Point the real head at a spot on the stage (pan/tilt pad), then click that spot here.</p>{/if}
    {#if mode === 'measure' && !meas}<p class="aimhint">Click two points: the deck, the floor, a wall or a light. One light alone: its height and its beam.</p>{/if}
  </div>
  {#if !readonly && app.selected.length}
    <div class="sel" class:folded={!selOpen} role="group" aria-label="The selected lights">
      <div class="row1">
        <button class="ghost fold" onclick={foldSel} aria-expanded={selOpen} title={selOpen ? 'Fold this away' : 'Where they are and how they\'re turned'}><Icon name={selOpen ? 'down' : 'up'} size={13} /><b>{pickedName}</b></button>
        {#if selOpen}
          <button class="ghost" onclick={() => mount('hang')} title="On the nearest truss, hanging">Hang</button>
          <button class="ghost" onclick={() => mount('deck')} title="Standing on the deck">On the deck</button>
          <button class="ghost" onclick={() => mount('floor')} title="On the floor in front of the stage">In front</button>
          {#if selFx.length > 2}<button class="ghost" onclick={spread} title="Evenly between the outermost two">Spread</button>{/if}
          {#if ownTrusses.length}
            <!-- (onto one of your own trusses: spread evenly along it, hung under it; the list's entry
                 under the pointer lights its truss up in 3D) -->
            <button class="ghost" aria-expanded={hangOpen} onclick={() => { hangOpen = !hangOpen; hoverTruss = null; }} title="Spread them evenly along one of your trusses, hung under it (the outer two a quarter metre in from its ends)">Hang on truss…</button>
          {/if}
          <button class="ghost" onclick={() => mountThem(app.selected[0])} title="Place and turn them: in a row, an arc, a circle, on a truss; all pointed the same way, at a mark or fanned out; pan, tilt, beam and brightness">Place…</button>
          <button class="ghost" onclick={resetPlace} title="Back to where the plan puts them">Reset</button>
        {/if}
      </div>
      {#if selOpen && hangOpen && ownTrusses.length}
        <div class="fields hanglist" role="group" aria-label="Hang on truss">
          {#each ownTrusses as t (t.id)}
            <button class="ghost" onmouseenter={() => (hoverTruss = t.id)} onmouseleave={() => (hoverTruss = null)} onfocus={() => (hoverTruss = t.id)} onblur={() => (hoverTruss = null)}
              onclick={() => { hangOpen = false; hoverTruss = null; spreadOn(t.id, [...app.selected]); }}>{trussLabel(t)}</button>
          {/each}
        </div>
      {/if}
      <!-- one value for all of them (empty: they differ), or − / + to move each one by a step -->
      {#if selOpen}
      <div class="fields">
        {#each FIELDS as [k, label, step] (k)}
          <label class="fld"><span>{label}</span>
            <span class="nud">
              <button class="ghost" onclick={() => setEach(k, (v) => v - step)} aria-label="{label} less">−</button>
              <input type="number" step={step} value={common(k)} placeholder="mixed" aria-label={label}
                onchange={(e) => { const v = (e.target as HTMLInputElement).valueAsNumber; if (Number.isFinite(v)) setEach(k, () => v); }}
                onkeydown={(e) => e.stopPropagation()} />
              <button class="ghost" onclick={() => setEach(k, (v) => v + step)} aria-label="{label} more">+</button>
            </span></label>
        {/each}
      </div>
      {/if}
    </div>
  {/if}
  {#if !readonly && pieceMulti.length > 1}
    <!-- (a whole structure, or pieces picked with Shift: moved and turned together) -->
    <div class="sel" role="group" aria-label="The selected structure">
      <div class="row1">
        <b>{setName}</b>
        <span class="faint">{setOn === 0 ? 'nothing on them' : setOn === 1 ? '1 light on them' : `${setOn} lights on them`}</span>
        <button class="ghost" onclick={() => (pieceMulti = [])} title="Back to the one you clicked first, on its own">Just this one</button>
      </div>
      {#if mode === 'turn'}<span class="faint hint">Drag the ring to turn them all round their middle ({setHasDeck(pieceMulti) ? 'a quarter at a time, there\'s a deck in it' : '15° steps, Shift held: free'}): what's on them turns with them.</span>
      {:else if mode === 'select' || mode === 'move'}<span class="faint hint">Drag the arrows to move them all: what hangs or stands on them goes along. Shift+click a piece to add it or take it off.</span>{/if}
    </div>
  {:else if !readonly && selPiece}
    {@const mid = middleOf(selPiece)}
    <div class="sel" role="group" aria-label={selPiece.kind === 'deck' ? 'The selected deck' : 'The selected truss'}>
      <div class="row1">
        <b>{pieceName(selPiece)}</b>
        {#if selPiece.kind === 'truss'}<span class="faint">{hungCount === 0 ? 'nothing on it' : hungCount === 1 ? '1 light on it' : `${hungCount} lights on it`}</span>{/if}
        {#if selPiece.kind === 'truss' && hungCount > 1}<button class="ghost" onclick={() => respread(selPiece as RigTruss)} title="The lights on it evenly along it, the outer two a quarter metre in from its ends">Spread them out</button>{/if}
        {#if selPiece.kind === 'truss' && selUnheld}<span class="hint unheld" title="No tower under {selUnheld === 'none' ? 'it or anything it is joined to' : 'one of its ends'}: the parts list counts chain hoists for it. A tower under it stands it on the floor.">{selUnheld === 'none' ? 'nothing holds it up' : 'an end on nothing'}</span>{/if}
        {#if selPiece.kind === 'truss'}<button class="ghost" onclick={addTower} title="A ground support tower under its free end">Tower under it</button>{/if}
        {#if selPiece.kind === 'deck'}<span class="faint">{deckOn === 0 ? 'nothing on it' : deckOn === 1 ? '1 light on it' : `${deckOn} lights on it`}</span>
          <button class="ghost" onclick={() => turnPiece(selPiece.id, 90)} title="A quarter turn round its middle (what stands on it turns along)">Turn 90°</button>{/if}
        {#if selStructure > 1}<button class="ghost" onclick={() => selectStructure(selPiece.id)} title="Everything joined to it ({selStructure} pieces: trusses joined at the corners, the towers under them, decks butted on): moved and turned together. Double-click a piece does it too.">Whole structure</button>{/if}
        <button class="ghost" onclick={() => void removePiece(selPiece.id)} title="Take it away (Delete); with lights on it, it asks whether they come down too">Delete</button>
      </div>
      {#if selPiece.kind === 'truss'}
        <div class="fields" role="group" aria-label="Build on it">
          {#if towersMissing}<button class="ghost" onclick={() => towersBoth(selPiece.id)} title="A ground support tower under each end that has none, its top at the truss's top">Towers under both ends</button>{/if}
          {#if pickFor === selPiece.id}
            <span class="faint" role="status">Click lights to pick them: {pickIds.length === 1 ? '1 picked' : `${pickIds.length} picked`}</span>
            <button class="ghost" onclick={donePick} disabled={!pickIds.length} title="Spread the picked lights evenly along it, hung under it (their looks keep their spots)">Done</button>
            <button class="ghost" onclick={() => { pickFor = null; pickIds = []; }}>Cancel</button>
          {:else}
            <button class="ghost" onclick={() => startPick(selPiece.id)} title="Click the lights in 3D to hang on it (the truss stays selected), then Done: they're spread evenly along it">Pick lights to hang…</button>
          {/if}
        </div>
      {/if}
      <!-- (by numbers: its middle's X and Z, its turn; a tower's height. What's on it goes along;
           in the row of its other fields, so the panel stays low over the stage) -->
      {#snippet whereAt()}
        <span class="where" role="group" aria-label="Where it is">
        <label class="fld"><span>X m</span>
          <input type="number" step="0.1" value={Math.round(mid.x * 100) / 100} aria-label="X (m)" title="Across the stage (its middle; 0 the middle of the stage)"
            onchange={(e) => setPieceAt(selPiece.id, 'x', (e.target as HTMLInputElement).valueAsNumber)} onkeydown={(e) => e.stopPropagation()} /></label>
        <label class="fld"><span>Z m</span>
          <input type="number" step="0.1" value={Math.round(mid.z * 100) / 100} aria-label="Z (m)" title="Front to back (its middle; more is nearer the audience)"
            onchange={(e) => setPieceAt(selPiece.id, 'z', (e.target as HTMLInputElement).valueAsNumber)} onkeydown={(e) => e.stopPropagation()} /></label>
        {#if selPiece.kind === 'tower'}
          <label class="fld"><span>Height m</span>
            <input type="number" min="0.5" step="0.1" value={selPiece.h} aria-label="Tower height (m)" title="Its top over the floor"
              onchange={(e) => setPieceAt(selPiece.id, 'h', (e.target as HTMLInputElement).valueAsNumber)} onkeydown={(e) => e.stopPropagation()} /></label>
        {:else}
          <label class="fld"><span>Turn °</span>
            <input type="number" step={selPiece.kind === 'deck' ? 90 : 15} value={selPiece.kind === 'truss' ? trussTurn(selPiece) : selPiece.d > selPiece.w + 0.005 ? 90 : 0} aria-label="Turn (°)"
              title={selPiece.kind === 'deck' ? 'A quarter at a time: 0 or 90' : 'Which way it runs, seen from above: 0 across the stage, 90 front to back'}
              onchange={(e) => setPieceAt(selPiece.id, 'turn', (e.target as HTMLInputElement).valueAsNumber)} onkeydown={(e) => e.stopPropagation()} /></label>
        {/if}
        <span class="faint hint front">{fromFront(mid.z)}</span>
        </span>
      {/snippet}
      {#if selPiece.kind === 'tower'}<div class="fields">{@render whereAt()}</div>{/if}
      {#if selPiece.kind === 'truss' && selFree}
        <!-- (on from its free end: a square frame is Add truss and three clicks here) -->
        <div class="fields" role="group" aria-label="Add truss at its end">
          <span class="faint">Add truss at its end:</span>
          <button class="ghost" onclick={() => continueAt(selPiece.id, 'left')} aria-label="Add truss at its end, to the left" title="As long as this one, a quarter turn to the left (from above, going out along it), a corner block between">↰ Left</button>
          <button class="ghost" onclick={() => continueAt(selPiece.id, 'straight')} aria-label="Add truss at its end, straight on" title="As long as this one, straight on, joined end to end">↑ Straight</button>
          <button class="ghost" onclick={() => continueAt(selPiece.id, 'right')} aria-label="Add truss at its end, to the right" title="As long as this one, a quarter turn to the right, a corner block between">↱ Right</button>
        </div>
      {/if}
      {#if selPiece.kind === 'deck'}
        {@const sz = deckSize(selPiece)}
        <div class="fields">
          <label class="fld"><span>Size</span>
            <select value={sz ? sz.label : ''} aria-label="Deck size" title="Standard deck plates; it keeps its middle and which way it's turned"
              onchange={(e) => { const z = DECK_SIZES.find((x) => x.label === (e.target as HTMLSelectElement).value); if (z) setDeckSize(selPiece.id, z.w, z.d); }}>
              {#if !sz}<option value="">{selPiece.w} x {selPiece.d} m</option>{/if}
              {#each DECK_SIZES as z (z.label)}<option value={z.label}>{z.label}</option>{/each}
            </select></label>
          <label class="fld"><span>Height</span>
            <select value={String(selPiece.h)} aria-label="Deck height" title="Its legs: the top this high over the floor (what stands on it goes up or down)"
              onchange={(e) => setDeckHeight(selPiece.id, +(e.target as HTMLSelectElement).value)}>
              {#if !DECK_HEIGHTS.includes(selPiece.h)}<option value={String(selPiece.h)}>{selPiece.h} m</option>{/if}
              {#each DECK_HEIGHTS as v (v)}<option value={String(v)}>{v} m</option>{/each}
            </select></label>
          {@render whereAt()}
        </div>
      {/if}
      {#if selPiece.kind === 'truss'}
        {@const len = trussLen(selPiece)}
        <div class="fields">
          <!-- (the standard F34 lengths; it keeps its middle) -->
          <label class="fld"><span>Length</span>
            <select value={String(Math.round(len * 100) / 100)} aria-label="Truss length" title="Standard F34 lengths; it keeps its middle, its towers go to the new ends"
              onchange={(e) => setLength(selPiece.id, +(e.target as HTMLSelectElement).value)}>
              {#if !TRUSS_LENGTHS.some((v) => Math.abs(v - len) < 0.005)}<option value={String(Math.round(len * 100) / 100)}>{lenLabel(len)}</option>{/if}
              {#each TRUSS_LENGTHS as v (v)}<option value={String(v)}>{lenLabel(v)}</option>{/each}
            </select></label>
          <label class="fld"><span>Height m</span>
            <input type="number" min="0.5" step="0.1" value={Math.round(Math.min(selPiece.a.y, selPiece.b.y) * 100) / 100} aria-label="Truss height (m)" title="Its bottom chord over the floor: what hangs on it goes up or down with it"
              onchange={(e) => setHeight(selPiece.id, (e.target as HTMLInputElement).valueAsNumber)} onkeydown={(e) => e.stopPropagation()} /></label>
          {@render whereAt()}
        </div>
      {/if}
      {#if mode === 'select' || mode === 'move'}<span class="faint hint">Drag the arrows to move it{selPiece.kind === 'truss' ? ': what hangs on it goes along, an end let go near another truss\'s end joins it' : selPiece.kind === 'deck' ? ': what stands on it goes along, its edges snap to the decks next to it' : ''}.</span>{/if}
      {#if mode === 'turn'}<span class="faint hint">{selPiece.kind === 'truss' ? 'Drag the ring to turn it round its middle (15° steps, Shift held: free): what hangs on it turns with it.' : selPiece.kind === 'deck' ? 'Drag the ring to turn it a quarter at a time: what stands on it turns with it.' : "A tower doesn't turn: Select or Move moves it."}</span>{/if}
    </div>
  {/if}
</div>
{/if}

<style>
  .s3 { position: relative; flex: 1; min-height: 0; border-radius: var(--radius-s); overflow: hidden; background: #040507; }
  .meas { position: absolute; left: 0; top: 0; z-index: 4; pointer-events: none; display: flex; flex-direction: column; align-items: center; gap: .05rem; max-width: 22rem;
          background: #0b0f15e6; border: 1px solid var(--accent); border-radius: var(--radius-s); padding: .25rem .6rem; text-align: center; visibility: hidden; }
  .meas b { color: var(--accent); font-size: 1.05rem; font-variant-numeric: tabular-nums; }
  .meas span { color: var(--text); font-size: .78rem; }
  .cv { display: contents; }
  .cv :global(canvas) { display: block; width: 100%; height: 100%; touch-action: none; }
  /* a take of another shape than the window: shown whole, with bars */
  .cv :global(canvas.take) { object-fit: contain; }
  /* the toolbar and what opens under it, one under the other: a panel never covers the toolbar */
  .top { position: absolute; left: .4rem; right: .4rem; top: .4rem; max-height: calc(100% - .8rem); display: flex; flex-direction: column; align-items: flex-start; gap: .4rem; pointer-events: none; }
  /* one row; what doesn't fit scrolls sideways (the gaps let clicks through to the stage) */
  .tools { align-self: stretch; display: flex; gap: .4rem; align-items: center; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; padding: 2px; margin: -2px; pointer-events: none; }
  .tools::-webkit-scrollbar { display: none; }
  /* (the hints are words only: a click on them goes through to the stage under them, a light behind
     the Measure hint was out of reach) */
  .tools > *, .more, .venue, .sel { pointer-events: auto; }
  /* (an open panel above the selected lights' box: on a short 3D view the box lay over Render's
     button, and a click on it hit the box) */
  .venue { position: relative; z-index: 3; }
  .tools > * { flex: none; }
  .tools > .grow { flex: 1; pointer-events: none; }
  .seg { display: inline-flex; background: #0b0f15cc; border: 1px solid var(--line); border-radius: 8px; padding: 2px; backdrop-filter: blur(4px); }
  .seg button, .tools > button, .more .row > button { font-size: .8rem; padding: .2rem .55rem; }
  /* (a step smaller when it didn't fit: closer together before anything goes into More) */
  .tools.tight :global(.seg button), .tools.tight > button { padding: .2rem .4rem; }
  .tools.tight { gap: .3rem; }
  .tools > button, .more .row > button { background: #0b0f15cc; border: 1px solid var(--line); }
  .slide { display: inline-flex; align-items: center; gap: .3rem; font-size: .78rem; color: var(--muted); background: #0b0f15cc; border: 1px solid var(--line); border-radius: 8px; padding: .1rem .35rem; }
  .slide input { width: 4.2rem; }
  /* on the toolbar: the four sliders share one frame, a little narrower (so Record, Render and the
     video size fit the one row too) */
  .slides { display: inline-flex; align-items: center; gap: .3rem; background: #0b0f15cc; border: 1px solid var(--line); border-radius: 8px; padding: .1rem .45rem; }
  .slides .slide { background: none; border: 0; padding: 0; gap: .25rem; }
  /* (twice as wide where the row has room; where it hasn't they give way down to half that before
     the toolbar has to put anything into More) */
  .tools > .slides { flex: 0 1 auto; min-width: 0; }
  .slides .slide { min-width: 0; }
  .slides .slide input { width: 4.4rem; min-width: 2.2rem; flex: 0 1 4.4rem; }
  .slide select { font-size: .78rem; padding: .05rem .2rem; background: transparent; border-color: transparent; }
  /* Record: a red dot; while it records, the red REC chip with the time and Stop */
  .recbtn :global(svg) { color: #ff4d55; fill: #ff4d55; }
  .recbtn.off { opacity: .6; }
  .recseg { align-items: center; gap: 2px; }
  .rec { display: inline-flex; align-items: center; gap: .35rem; padding: .15rem .55rem; border-radius: 6px; background: #d4202a; color: #fff; font-size: .78rem; font-weight: 700; letter-spacing: .04em; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .rec .dot { width: .5rem; height: .5rem; border-radius: 50%; background: #fff; animation: blink 1s steps(2, jump-none) infinite; }
  @keyframes blink { 50% { opacity: .3; } }
  @media (prefers-reduced-motion: reduce) { .rec .dot { animation: none; } }
  /* the camera moves: a short list under the toolbar (in More on a phone), each with what it does */
  .seg .caret { padding: .2rem .3rem; }
  .cammoves { position: relative; z-index: 3; pointer-events: auto; align-self: flex-start; max-width: min(19rem, 100%); min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: 2px; background: #0b0f15ee; border: 1px solid var(--line); border-radius: 8px; padding: .3rem; backdrop-filter: blur(6px); }
  .cammoves button { display: flex; flex-direction: column; align-items: flex-start; text-align: left; gap: 0; font-size: .8rem; padding: .25rem .55rem; }
  .cammoves button span { font-size: .72rem; color: var(--muted); font-weight: 400; }
  .more { align-self: flex-end; max-width: 100%; min-height: 0; overflow: auto; display: flex; flex-direction: column; gap: .4rem; background: #0b0f15ee; border: 1px solid var(--line); border-radius: 8px; padding: .45rem; backdrop-filter: blur(6px); }
  .more .row { display: flex; flex-wrap: wrap; gap: .4rem; align-items: center; }
  .more .seg { flex-wrap: wrap; align-self: flex-start; }
  .venue { align-self: flex-end; width: min(22rem, 100%); min-height: 0; overflow: auto; display: flex; flex-wrap: wrap; gap: .4rem; align-items: flex-end; background: #0b0f15ee; border: 1px solid var(--line); border-radius: 8px; padding: .5rem; backdrop-filter: blur(6px); }
  .vhead { flex: 1 1 100%; display: flex; align-items: center; justify-content: space-between; font-size: .85rem; }
  .vhead .x { padding: .1rem .3rem; }
  .venue .name { flex: 1 1 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .venue .fld input { width: 4.6em; padding: .1rem .25rem; font-size: .8rem; min-height: 0; }
  .venue .ck { flex: 1 1 100%; font-size: .8rem; display: flex; gap: .35rem; align-items: center; }
  .venue .size { flex: 1 1 100%; display: flex; flex-wrap: wrap; gap: .35rem .6rem; align-items: end; padding: .35rem 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .venue .rooms { flex: 1 1 100%; flex-wrap: wrap; }   /* (six rooms: two rows, never wider than the panel) */
  .venue .rooms button { flex: 1 1 30%; font-size: .8rem; padding: .2rem .5rem; }
  .venue .bandname { flex: 1 1 100%; }
  .venue .ownrig { flex: 1 1 100%; display: flex; flex-wrap: wrap; gap: .35rem; align-items: center; padding-bottom: .35rem; border-bottom: 1px solid var(--line); }
  .venue .ownrig .faint { flex: 1 1 auto; font-size: .8rem; }
  .venue .ownrig button { font-size: .8rem; padding: .2rem .5rem; }
  .sel .hint { font-size: .75rem; }
  .sel .unheld { color: var(--orange); }
  .sel .where { display: flex; gap: .45rem; flex-wrap: wrap; }
  .sel .front { align-self: flex-end; padding-bottom: .2rem; }
  .sel .fld > input[type='number'] { width: 4.6em; padding: .1rem .25rem; font-size: .8rem; min-height: 0; }
  .rpanel .what { flex: 1 1 100%; display: flex; flex-direction: column; gap: .2rem; }
  .rpanel .what input[type=number] { width: 4.2em; padding: .05rem .25rem; font-size: .8rem; min-height: 0; }
  .rpanel .what .secs { padding-left: 1.4rem; }
  .rpanel .note { flex: 1 1 100%; margin: 0; font-size: .76rem; line-height: 1.35; }
  .rpanel .load { flex: 1 1 100%; }
  .rend { background: #2a5bd7; }
  .stoprend { border-color: #d4202a; color: #ff8a8f; }
  .venue .bandname input { width: 100%; font-size: .85rem; padding: .2rem .4rem; }
  /* a browser that only records WebM: said next to Record (the full sentence is its tooltip) */
  .webm { font-size: .72rem; color: var(--muted); background: #0b0f15cc; border: 1px dashed var(--line); border-radius: 6px; padding: .1rem .4rem; white-space: nowrap; cursor: help; }
  .grow { flex: 1; }
  .sel { position: absolute; left: .4rem; bottom: .4rem; max-width: calc(100% - .8rem); display: flex; flex-direction: column; gap: .3rem; background: #0b0f15e6; border: 1px solid var(--line); border-radius: 8px; padding: .35rem .5rem; backdrop-filter: blur(6px); }
  .sel.folded { padding: .2rem .3rem; }
  .row1 { display: flex; gap: .3rem; align-items: center; flex-wrap: wrap; }
  .sel .fold { gap: .3rem; padding-left: .3rem; }
  .fields { display: flex; gap: .45rem; flex-wrap: wrap; }
  .fld { display: flex; flex-direction: column; gap: .1rem; font-size: .7rem; color: var(--muted); }
  .nud { display: inline-flex; align-items: center; }
  /* (no spinner arrows: − and + are next to it, and "mixed" fits) */
  .nud input { width: 5em; padding: .1rem .25rem; font-size: .8rem; min-height: 0; text-align: right; appearance: textfield; -moz-appearance: textfield; }
  .nud input::-webkit-inner-spin-button, .nud input::-webkit-outer-spin-button { -webkit-appearance: none; margin: 0; }
  .nud input::placeholder { color: var(--faint); font-style: italic; }
  .sel b { font-size: .85rem; }
  .sel button { font-size: .8rem; padding: .15rem .5rem; }
  .sel select { font-size: .8rem; padding: .15rem .3rem; }
  .sel .nud button { min-width: 28px; min-height: 28px; padding: 0 .35rem; font-size: .95rem; }
  /* a phone: the panel's two rows scroll sideways instead of piling up over the stage */
  .narrow .sel:not(.folded) { right: .4rem; }
  .narrow .row1, .narrow .fields { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  .narrow .row1 > *, .narrow .fields > * { flex: none; }
  @media (pointer: coarse) {
    .sel .nud button, .sel .nud input { min-height: 44px; }
    .sel .nud button { min-width: 40px; }
  }
  .aimbar { display: flex; flex-wrap: wrap; gap: .3rem; align-items: center; pointer-events: none; max-width: 100%; }
  .aimbar > * { pointer-events: auto; }
  .aimbar > button, .aimbar > select { font-size: .78rem; padding: .15rem .5rem; background: #0b0f15cc; border: 1px solid var(--line); }
  .aimbar > button.on { border-color: var(--accent); color: var(--accent); }
  .aimbar .miss { background: #2a0b0bd9; border: 1px solid #ff3b3b; color: #ffb3b3; border-radius: 999px; padding: .15rem .6rem; font-size: .78rem; }
  .aimhint { align-self: center; max-width: 100%; margin: 0; background: #0b0f15d9; border: 1px solid var(--accent); color: var(--accent); border-radius: 999px; padding: .25rem .8rem; font-size: .85rem; text-align: center; }
  .s3:fullscreen { border-radius: 0; }
  .rpanel .warnnote { margin: .3rem 0; font-size: .82rem; color: var(--accent); }
  .myviews { display: flex; flex-wrap: wrap; gap: .25rem; align-items: center; border-top: 1px solid var(--line); padding-top: .35rem; margin-top: .2rem; }
  .myview { display: inline-flex; }
  .myview .x { padding: 0 .35rem; }
</style>
