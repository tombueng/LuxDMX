<script lang="ts" module>
  import type { Template as T } from '../content/templates';
  let templatesHad: T[] = [];
</script>

<script lang="ts">
  import { askLightsEarly, lightsEarlySaid, askStrobeMax, strobeHzSaid, askProgFade, askFogDuty, askHazeMax, askHazeRoom, askBackTime, backTimeSaid } from './limits';
  import { hazeMaxOf, hazeRoomOf } from '../model/haze';
  import { openPage } from '../app/deviceLinks';
  import { dutyOf } from '../model/fogDuty';
  import { cueNumber } from '../model/cuenum';
  import { scenesOf } from '../model/scenes';
  import { askReady } from './ready';
  import { isPyro } from '../model/pyro';
  import { HOW_TO_FIRE, showCuePyro } from './pyroHelp';
  // Ctrl+K: type a few letters of anything (a light, a group, a preset, an effect, a cue, a
  // template or a command) and press Enter.
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { editUnseen, newUnseen } from './unseen';
  import { leaveStage } from './leave';
  import { songIndex, songName, songsOf } from '../model/timeline';
  import { saidRecorded } from './recorded';
  import type { Template } from '../content/templates';
  import { KIND_LABEL } from '../model/library';
  import { colorsFromPicture, fogTimer, setThemUp } from './actions';
  import { showOff } from './showOff';
  import { keepLookNow } from './keepLook';
  import { sayCantOpen } from './newerFile';

  let { onclose }: { onclose: () => void } = $props();
  // an MVR file picked: a new show from its rig (Shows keeps the one open now)
  function pickMvr() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.mvr,.xml'; inp.setAttribute('aria-label', 'MVR file');
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f || !await leaveStage()) return;
      try { app.sayImported(await app.importShow(f)); } catch (x) { sayCantOpen(x); }
    };
    inp.click();
  }
  // a backup picked: its shows back (one here already is asked about first)
  function pickBackup() {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = '.zip,application/zip'; inp.setAttribute('aria-label', 'Backup file');
    inp.onchange = async () => {
      const f = inp.files?.[0];
      if (!f) return;
      try { await app.restoreBackup(f); } catch (x) { ui.toast(`That isn't a backup that opens here: ${(x as Error).message}`, 6000); }
    };
    inp.click();
  }
  // `find`: extra words it's found by, not shown
  interface Item { label: string; hint: string; icon: string; run: () => unknown; keys?: string; find?: string }
  let q = $state('');
  let cur = $state(0);
  let listEl = $state<HTMLElement>();
  let input = $state<HTMLInputElement>();
  $effect(() => { input?.focus(); });
  // Closed: focus back where it was (Escape left it on the page itself), or, when the command took
  // that away (another view), into the main view, so the keyboard goes on from there.
  const opener = document.activeElement as HTMLElement | null;
  $effect(() => () => {
    requestAnimationFrame(() => {
      const at = document.activeElement;
      if (at && at !== document.body) return;                    // (a dialog the command opened has it)
      const back = opener && opener !== document.body && opener.isConnected && opener.offsetParent !== null ? opener : document.querySelector<HTMLElement>('main.view');
      back?.focus({ preventScroll: true });
    });
  });

  // (the templates' code isn't in the start, R52-5: fetched as the palette opens, a moment later in the list)
  let TEMPLATES = $state.raw<Template[]>(templatesHad);
  $effect(() => { if (!TEMPLATES.length) void import('../content/ringMatrix').then((m) => { templatesHad = m.ALL_TEMPLATES; TEMPLATES = templatesHad; }); });
  const items = $derived.by((): Item[] => {
    const s = app.show, out: Item[] = [];
    const cmd = (label: string, icon: string, run: () => unknown, keys?: string, find?: string) => out.push({ label, hint: '', icon, run, keys, find });
    cmd('These are my lights: a show from what I have…', 'plus', () => (ui.modal = 'myLights'), undefined, 'new show start wizard rig quick how many');
    cmd('Add fixtures…', 'plus', () => (ui.modal = 'addFixtures'), undefined, 'add lights light lamps par patch new');
    cmd('Add an effect…', 'effect', () => (ui.modal = 'effects'));
    if (!app.locked) { if (app.guest.on) cmd('End guest mode: the house version back…', 'unlock', () => void app.guest.end(), undefined, 'guest end house version festival'); else cmd('Guest mode: what a guest may do, a house version to come back to…', 'lock', () => { ui.guestKind = 'guest'; ui.modal = 'guest'; }, undefined, 'guest festival band visiting lighting operator house version restrict permissions'); }
    if (!app.locked && !app.guest.on) cmd('Sunday volunteer: play only (Live only, nothing edited)…', 'lock', () => { ui.guestKind = 'volunteer'; ui.modal = 'guest'; }, undefined, 'sunday volunteer play only church service rota protect lock simple big buttons no editing pastor');
    if (!app.locked && !app.playOnly && app.shows.some((s) => s.id !== app.showId)) cmd('Bring in from another show (lists, effects, Live pages)…', 'download', () => { ui.mergeFrom = ''; ui.modal = 'mergeFrom'; }, undefined, 'merge import band festival lists effects pages chases take over copy from other show');
    if (!app.locked && app.shows.some((s) => s.id !== app.showId && s.fixtures > 0)) cmd("Bring the patch over from another show (a seasonal copy)…", 'link', () => { ui.patchFrom = ''; ui.modal = 'patchFrom'; }, undefined, 'variant copy christmas easter seasonal main show patch sync update addresses fixed take over drift');
    // (handing over between volunteers, R38-8)
    if (!app.locked) cmd(app.rota.name ? `Who's on today: ${app.rota.name}…` : "Who's on today…", 'group', () => void app.rota.ask(), undefined, 'who is on today name volunteer handover rota author versions changed by');
    if (!app.locked && app.show.fixtures.length && app.shows.some((s) => s.id !== app.showId && s.fixtures > 0)) cmd("Play this show on another show's rig (a guest's show on the house lights)…", 'link', () => { ui.fitFrom = ''; ui.modal = 'fitRig'; }, undefined, 'fit map guest house rig patch venue onto lights swap translate import');
    // (first steps for a beginner, R32-10/11)
    cmd('Find my box on the network…', 'link', () => ui.basics('box'), undefined, 'box address ip find network dmx-gateway local wifi setup cannot connect not found');
    cmd('From box to light: cables, terminator, addresses…', 'help', () => ui.basics('wiring'), undefined, 'wiring cable xlr chain terminator address daisy basics how dmx works');
    cmd('Nothing lights up: a checklist…', 'help', () => ui.basics('dark'), undefined, 'dark nothing works no light troubleshoot checklist not working');
    // (from the symptom, R37-6: "my moving head spins when I touch colour" found nothing)
    // (R44-12: someone brought a hardware desk; two controllers on one line flicker)
    cmd('A DMX desk on the same line (two controllers, flicker)…', 'help', () => ui.basics('wiring'), undefined, 'desk hardware desk console controller pult two controllers both at once flicker flickers flickering jumps between y cable splitter merger ibiza showtec 16 channel buttons second source compare');
    cmd('A light does the wrong thing (wrong channels, wrong mode)…', 'help', () => ui.basics('wrong'), undefined, 'wrong channels channel list does something else wrong thing misbehaves moving head spins spinning turns moves when i touch colour color gobo flashes manual is wrong table off by one mode personality dmx chart my light');
    cmd('Words: DMX, universe, mode, channel…', 'help', () => ui.basics('words'), undefined, 'glossary words terms dictionary dmx universe address mode channel fixture cue preset meaning');
    cmd('Next to a house desk: sACN priority, channels it keeps…', 'link', () => (ui.modal = 'houseDesk'), undefined, 'house desk priority sacn merge htp ltp share universe console venue festival');
    // (a guest's laptop takes over the stage: this one lets go of the box entirely, R32-2)
    if (app.handedOver) cmd('Take the box back (fades in from dark)…', 'link', () => void app.takeBack(), undefined, 'take back box resume send again handed over guest changeover');
    else if (!app.locked && app.bridges.some((b) => b.state === 'ready')) cmd('Hand the box over: stop sending, another computer takes the lights', 'link', () => app.handOver(), undefined, 'hand over handover release let go stop sending guest changeover another laptop computer box festival');
    // (pyro, R47-2: someone who wants to fire a jack types fire, pyro, ignite, jack)
    if (app.pyro.has) {
      cmd(`Pyro panel: the nodes' jacks, the checklist, a test cue${app.pyro.safety ? ' (safety up)' : ''}…`, 'warn', () => (ui.modal = 'pyro'), undefined, 'pyro fire fireworks ignite igniter jack jacks openfireworks node arm checklist test cue runs report shot');
      cmd(`How to fire a pyro jack: ${HOW_TO_FIRE.replace(/^To fire: /, '')}`, 'help', () => showCuePyro(), undefined, 'how to fire pyro ignite jack shot fireworks trigger set off');
    } else cmd('Pyro: add an OpenFireworks node first (Add fixtures)…', 'help', () => (ui.modal = 'addFixtures'), undefined, 'pyro fire fireworks ignite igniter jack openfireworks node how to fire');
    // (a device's own page in a new tab: its settings, the pyro fleet's arming)
    for (const d of app.devicePages) out.push({ label: `Open ${d.name}'s page`, hint: d.address, icon: 'external', run: () => openPage(d), find: `web page ui settings browser tab ${d.kind === 'pyro' ? 'pyro arm fireworks' : d.kind === 'node' ? 'art-net node' : 'box luxdmx firmware'}` });
    if (app.show.cueLists.some((l) => l.cues.length)) cmd('Make positions into presets', 'position', () => app.positionsIntoPresets(), undefined, 'focus palette position preset venue refocus pan tilt');
    if (app.show.cueLists.some((l) => l.cues.length)) cmd('Make colours into presets', 'palette', () => app.coloursIntoPresets(), undefined, 'colour color palette preset wheel hard values replace');
    cmd(ui.sun ? 'Bright for the sun: off (the dark screen)' : 'Bright for the sun: light screen, black words, big GO', 'sun', () => ui.setSun(!ui.sun), undefined, 'daylight sunlight outdoor light theme bright contrast white');
    cmd(app.livingRoom ? 'Living room off: full brightness again' : 'Living room: half brightness, slow strobes (trying lights out at home)', 'sun', () => app.setLivingRoom(!app.livingRoom), undefined, 'gentle safe home dim cap limit strobe');
    if (app.show.fixtures.length) cmd('Show it off: a little show on my lights now', 'play', () => void showOff(), undefined, 'demo friend impress try effects party wow');
    cmd('Shows: open, new, templates…', 'folder', () => (ui.modal = 'shows'));
    cmd('Versions of this show: what changed, go back…', 'clock', () => (ui.modal = 'versions'), undefined, 'version history older copy yesterday compare diff changed restore back revert since');
    cmd('Take a note (the designer\'s, at the cue on stage)', 'note', () => (ui.noteBox = { at: app.noteCueNow() }), 'Alt+N', 'note notes designer ld fix later todo run dress tech');
    cmd('Notes: the designer\'s list (tick off, print)…', 'note', () => (ui.modal = 'notes'), undefined, 'notes designer ld list todo print run dress tech session');
    cmd('Keep a version of the show now', 'clock', () => void app.keepVersionNow().then((m) => { if (m) ui.toast('Kept: the show as it is now', 3000); }), undefined, 'version snapshot save copy history');
    // (the welcome has the demo with its music to pick, and the song's progress as it comes down)
    cmd('The big demo show (3D, timeline, 233 lights)…', 'play', () => { ui.welcomeDemos = true; ui.modal = 'welcome'; }, undefined, 'demo presentation festival example welcome start');
    cmd('What the 3D stage draws (gallery)…', 'image', () => (ui.modal = 'gallery'), undefined, 'gallery gobo prism effects showcase previews fixtures 3d');
    cmd('Backup of every show: back up all shows in one .zip', 'download', () => void app.backupAll(), undefined, 'backup back up save all shows zip safe keep everything');
    cmd('Open a backup (bring the shows back)…', 'upload', () => pickBackup(), undefined, 'backup restore open shows zip bring back');
    cmd('Save the show as a file', 'download', () => app.exportShow(), 'Ctrl+Shift+S', 'export download json');
    if (!app.locked && !app.handout) cmd('Save as a class handout (no box, limits locked)…', 'download', () => void app.saveHandout(), undefined, 'class handout lesson school students teacher pin');
    if (app.handout) cmd('End the class handout (teacher\'s PIN)…', 'unlock', () => void app.endHandout(), undefined, 'class handout lesson teacher pin end unlock');
    cmd('Send the show to another device…', 'upload', () => void app.shareShow(), undefined, 'share tablet phone send airdrop nearby mail transfer');
    if (!app.locked && !app.playOnly) cmd('Hand out as a link (QR code)…', 'link', () => (ui.modal = 'showLink'), undefined, 'link qr code class students board url share template');
    cmd('Print a cue sheet', 'printer', () => app.printCueSheet(), undefined, 'paper pdf');
    cmd('Rig costs and parts list (rent or buy, CSV)…', 'grid', () => (ui.modal = 'bom'), undefined, 'costs cost bom parts list price budget estimate rent buy hire quote truss cables crew equipment spreadsheet');
    cmd('Cue sheet as CSV', 'download', () => app.exportCsv(), undefined, 'export spreadsheet excel');
    cmd('Save for QLC+ (.qxw)', 'download', () => app.exportQxw(), undefined, 'export qlcplus workspace');
    if (app.show.fixtures.length) {
      cmd('Export MVR (the rig for Vectorworks, grandMA3, Capture…)', 'download', () => app.exportMvr(), undefined, 'export mvr cad vectorworks grandma3 ma3 capture wysiwyg depence gdtf rig plan my virtual rig');
      cmd('Export DXF plan (CAD drawing from above)', 'download', () => app.exportDxf(), undefined, 'export dxf cad autocad drawing plan top view');
    }
    cmd('Import MVR (a rig from Vectorworks, grandMA3, Capture…)', 'upload', () => pickMvr(), undefined, 'import open mvr cad vectorworks grandma3 ma3 capture wysiwyg gdtf rig plan my virtual rig');
    cmd('Record a cue', 'record', () => saidRecorded(app.record(), 'Recorded', 'Nothing to record'));
    { const l = s.cueLists.find((x) => x.id === app.currentList), c = l?.cues.find((x) => x.id === app.cueSel[app.cueSel.length - 1]);
      if (l && c && !app.unseen) cmd(`Edit "${c.name}" off stage`, 'edit', () => editUnseen(l.id, c.id), undefined, 'change look blind preview without showing it'); }
    if (!app.unseen && !app.locked) cmd('New look off stage (build it blind, the stage goes on)', 'plus', () => newUnseen(), undefined, 'new look blind build prepare next look without showing it busk record off stage');
    cmd('Clear the programmer', 'close', () => app.clearProgrammer());
    // (every view by its name, not just Live and back)
    for (const [v, label, icon] of [['program', 'Program', 'program'], ['live', 'Live', 'live'], ['timeline', 'Timeline', 'music']] as const)
      if (app.view !== v && !(app.locked && v !== 'live')) cmd(`Go to ${label}`, icon, () => (app.view = v));
    if (app.view !== 'console' && !app.locked) cmd('Console: like a lighting desk (command line, faders, encoders)', 'sliders', () => (app.view = 'console'));
    { const rl = app.list ?? app.liveList; if (rl) { const on = app.recordsChanges(rl); cmd(on ? `Record whole looks in ${rl.name} (each touched light as it looks)` : `Record only changes in ${rl.name} (what the programmer holds, as desks do)`, 'record', () => app.setRecordChanges(rl, !on), undefined, 'record mode only changes whole looks tracking track cue only block'); } }
    cmd(app.blackout ? 'Blackout off' : 'Blackout on', 'moon', () => app.setBlackout(!app.blackout));
    cmd(`Lights earlier: ${lightsEarlySaid()} (change)…`, 'clock', () => void askLightsEarly(), undefined, 'latency lead ahead delay late lights early sync kick offset ms music clock timecode');
    cmd(`Strobe limit: ${strobeHzSaid(app.show.settings.strobeMax)} (change)…`, 'sliders', () => void askStrobeMax(), undefined, 'strobe limit maximum photosensitive epilepsy safe slow flicker cap');
    { const d = dutyOf(app.show.settings.fogDuty); cmd(d ? `Fog limit: ${d.on} s in ${d.per / 60} min (change)…` : 'Fog limit: none (change)…', 'sliders', () => void askFogDuty(), undefined, 'fog limit duty cycle smoke detector haze machine seconds per minutes'); }
    cmd(`Haze limit: ${Math.round(hazeMaxOf(app.show.settings.haze) * 100)} % at most (change)…`, 'sliders', () => void askHazeMax(), undefined, 'haze limit hazer level thick smoke detector percent');
    { const r = hazeRoomOf(app.show.settings.haze); cmd(r ? `Haze in a small room: ${r.on} s every ${r.per / 60} min (change)…` : 'Haze in a small room: off, all night (change)…', 'sliders', () => void askHazeRoom(), undefined, 'haze small room living room timer minutes seconds smoke detector indoors flat'); }
    // (a head dragged or a truss shifted: its beams stay on their spots, or move with it)
    cmd(app.show.settings.moveAim === 'with' ? 'Moved heads keep their beams on the same spots (now they move with the light)' : 'Moved heads take their beams with them (now they stay on the same spots)', 'mover',
      () => { app.checkpoint(); if (app.show.settings.moveAim === 'with') delete app.show.settings.moveAim; else app.show.settings.moveAim = 'with'; app.markDirty(0); ui.toast(app.show.settings.moveAim === 'with' ? 'A head you move takes its beams with it' : 'A head you move keeps its beams on the same spots', 3000); },
      undefined, 'move drag truss shift aim beam spot keep follow pivot reference point stay');
    cmd(`Back time: ${backTimeSaid(app.show.settings.backTime)} (change)…`, 'back', () => void askBackTime(), undefined, 'back time wrong go undo previous cue fade as it was backspace seconds');
    cmd(app.show.settings.progFade ? `Programmer fade: ${app.show.settings.progFade} s (change)…` : 'Programmer fade…', 'sliders', () => void askProgFade(), undefined, 'programmer fade time glide clear palette smooth soft change');
    // (the tempo typed in; tapping is the Tap button or N on Live)
    cmd(`Tempo: ${app.show.settings.bpm} BPM (type it in)…`, 'music', () => void setTempo(), undefined, 'tempo bpm speed beat tap clock');
    cmd('Release everything', 'stop', () => app.releaseAll(), undefined, 'release all stop lists fade off');
    if (!app.locked) cmd('Ready for the next performance (everything off, the play before cue 1)…', 'stop', async () => { if (await askReady()) ui.toast(app.readyForShow(), 6000); }, undefined, 'reset next show performance night top start again preset dark clear');
    cmd('Stop all effects', 'stop', () => app.stopAllEffects(), undefined, 'stop effects chase rainbow off');
    // (R49-1: onto the song, or with no song of the show's own onto a timeline that grows with the set)
    if (!app.locked) cmd(app.recPresses ? 'Stop recording presses' : 'Record the set (what you press goes onto the timeline)', 'record', () => { if (app.recPresses) app.stopRecording(); else app.recordSet(); }, undefined, 'record rec presses take busk set dj spotify capture timeline');
    { const set = songsOf(s); if (set.length > 1) set.forEach((t, i) => cmd(`Song ${i + 1}: ${songName(t, i)}${i === songIndex(s) ? ' (up now)' : ''}`, 'music', () => app.pickSong(i), undefined, 'song set list previous next pick')); }
    cmd('Timetable: looks by the clock…', 'clock', () => (ui.modal = 'schedule'), undefined, 'schedule clock time timer opening hours every day evening 21:00 automatic');
    // (a row marked count down: ten seconds by hand, R61-10)
    if ((s.settings.schedule ?? []).some((e) => e.count)) cmd('Count down now (10 s, the timetable\'s moment)', 'clock', () => { const m = app.countDownNow(); if (m) ui.toast(m, 4000); }, undefined, 'count down countdown midnight new year moment now 10 seconds');
    cmd('Phone as a remote…', 'phone', () => (ui.modal = 'remote'), undefined, 'mobile smartphone tablet qr code play from the crowd');
    out.push({ label: 'Make a fog timer…', hint: '', find: 'fog every few minutes automatic repeat loop haze', icon: 'fog', run: () => fogTimer() });
    cmd('Select all lights', 'check', () => app.selectAll());
    // (it makes one, as it says: it only went to the Groups tab; with nothing selected it says so there)
    if (s.fixtures.length) cmd('Groups: make one from the selected lights', 'group', async () => {
      app.view = 'program'; app.sideTab = 'groups';
      if (!app.selected.length) return ui.toast('Select some lights first, then make a group of them');
      const name = await ui.ask('New group', `Group ${app.show.groups.length + 1}`, { ok: 'Make the group' });
      if (name) app.groupFromSelection(name);
    }, undefined, 'group groups make new set');
    // (things that were only on a menu somewhere: "calibrate", "aim", "channels" found nothing)
    const heads = app.selected.filter((x) => app.kinds[x] === 'mover'), movers = app.show.fixtures.filter((f) => app.kinds[f.id] === 'mover').map((f) => f.id);
    const lamps = (app.selected.length ? app.selected : app.show.fixtures.map((f) => f.id)).filter((x) => app.kinds[x] !== 'fog' && app.kinds[x] !== 'sfx' && app.kinds[x] !== 'laser');
    if (lamps.length) cmd(app.selected.length ? `Set up the ${lamps.length > 1 ? `${lamps.length} selected lights` : 'selected light'}…` : 'Set up the lights…', 'wizard', () => setThemUp(lamps), undefined, 'set up setup commission check address blink hang mount beam angle size');
    if (movers.length) cmd(heads.length > 1 ? `Line the ${heads.length} heads up on marks…` : heads.length ? 'Line the head up on marks…' : 'Line the moving heads up on marks…', 'position',
      () => setThemUp(heads.length ? heads : movers, 'marks'), undefined, 'calibrate focus marks pan tilt offset hung where it points aim sync together');
    if (movers.length) cmd('Aim the heads at a spot (3D stage, Aim)', 'position', () => { app.view = 'program'; if (!heads.length) app.selected = movers; ui.stage3d = true; ui.toast('Aim (on the 3D stage\'s toolbar), then click where they should point', 5000); }, undefined, 'aim point target follow spot position');
    if (s.fixtures.length) cmd('All channels of the selected lights', 'grid', () => { app.view = 'program'; if (!app.selected.length) app.selectAll(); ui.progJump = 'pg-all'; }, undefined, 'channels raw dmx values every channel all');
    if (s.fixtures.length) cmd('Make starter looks for this rig (warm, cool, sunset, party...)', 'palette', () => { const n = app.makeStarterLooks(); if (n) { app.view = 'program'; app.toastUndo(`${n} starter looks for your rig`); } });
    // (Live's busker moves, R45-3, R45-8: also where a phone has no K and no room on the GO bar)
    if (s.fixtures.length && !app.locked && !app.playOnly) cmd("Keep what's on stage as a new look", 'plus', () => { app.view = 'live'; keepLookNow(); }, 'K', 'keep save stage look snapshot record live busk');
    if (!app.locked) for (const [q, said] of [[0, 'now'], [4, 'on the next bar'], [1, 'on the next beat']] as const) if (app.lookOn !== q) cmd(`Looks on Live go ${said}`, 'clock', () => { app.setLookOn(q); ui.toast(`Looks pressed on Live go ${said}`, 3000); }, undefined, 'quantize quantise beat bar sync looks press');
    cmd('Undo', 'undo', () => void app.stepAsked(false), 'Ctrl+Z');
    cmd('Redo', 'redo', () => void app.stepAsked(true), 'Ctrl+Shift+Z');
    cmd('DMX output: every channel, live (monitor)', 'grid', () => (ui.modal = 'monitor'));
    cmd('Hand over to somebody else: what plays, the keys, lock it, print it', 'printer', () => (ui.modal = 'handover'), undefined, 'handover stand-in operator replacement card sheet');
    cmd('Print the patch: addresses and DIP switches', 'printer', () => app.printPatch(), undefined, 'dip setup sheet paper');
    cmd('Print the channel hookup by light number', 'printer', () => app.printHookup('number'), undefined, 'hookup theatre paperwork purpose position gel circuit');
    cmd('Print the channel hookup by position', 'printer', () => app.printHookup('position'), undefined, 'hookup theatre paperwork bar');
    cmd('Print the channel hookup by purpose', 'printer', () => app.printHookup('purpose'), undefined, 'hookup theatre paperwork focus');
    cmd('Print a magic sheet: the plan with light numbers and purposes', 'printer', () => app.printMagicSheet(), undefined, 'magic sheet plan theatre paperwork');
    cmd('The patch as a spreadsheet (CSV in and out)', 'grid', () => (ui.modal = 'patchCsv'), undefined, 'csv excel import export patch list spreadsheet');
    cmd('Print the sheet for the client of an installation', 'printer', () => app.printInstallSheet(), undefined, 'install installation client handover hand over power cut timetable contact sheet paper bar shop');
    cmd('My looks: looks kept for every show, put one in…', 'palette', () => (ui.modal = 'myLooks'), undefined, 'my looks library favourite favorite scene keep save reuse other show template look warm');
    if (Object.keys(app.programmer).length) cmd('Keep the programmer as a look in My looks', 'plus', async () => { const n = await ui.ask('Keep the programmer as a look', 'Warm bar'); if (n) app.keepLook(app.programmer, n, 0); }, undefined, 'my looks keep save library programmer');
    cmd('My fixtures: the types kept in this browser…', 'folder', () => (ui.modal = 'myFixtures'), undefined, 'my fixtures types library manage rename delete forget export import share colleague');
    cmd('MIDI controller: use pads and faders (learn them in Live, Edit)', 'live', () => { app.view = 'live'; ui.toast('In Live: MIDI (top) switches it on; Edit, pick a button, Learn, then touch the pad', 6000); });
    cmd('Colours from a picture', 'image', () => colorsFromPicture(), undefined, 'poster photo album cover image palette flyer');
    if (s.fixtures.length) cmd('Check the patch: light one fixture at a time', 'sun', () => (ui.modal = 'patchCheck'), undefined, 'colours wheel gobo pan tilt each part does it do what it should wrong channels');
    // (a pyro node's channels are the protocol's: nothing to find out, R47-10)
    if (app.selected.length === 1 && !isPyro(app.modeOf(app.selected[0]))) { const f = s.fixtures.find((x) => x.id === app.selected[0]); if (f) cmd(`Find out the channels of ${f.name}…`, 'sliders', () => { ui.patchTab = 'channels'; ui.patch = f.id; }, undefined, 'channel list manual what does each channel do try slider dmx chart'); }
    cmd('The rig with RDM: find the real lights, check and fix them against the patch, watch them', 'search', () => (ui.modal = 'rig'), undefined, 'rdm scan discover rig devices health monitor address mode personality identify');
    cmd('Keyboard shortcuts', 'help', () => (ui.modal = 'shortcuts'), '?');
    if (s.cueLists.some((l) => l.cues.length)) cmd('Track sheet: a light\'s level at every cue', 'sliders', () => { ui.trackList = app.list?.id ?? null; ui.modal = 'trackSheet'; }, undefined, 'tracking channel display where does it come from changes next tracked levels');
    // (R51-8: "wait" is a delay here; on some desks it's the time to the next cue)
    cmd("A cue's times: delay (wait), fade up and down, follow", 'help', () => ui.toast('Delay (delay 2, or wait 2: the same): seconds after GO before the fade starts. Time 2/6: up in 2 s, down in 6. Follow 2: the next cue 2 s after this fade is done; Then "next, timed from its start" counts from the GO. Cards and Live rows read 1 + 2/6 s: the delay, then up / down.', 15000), undefined, 'wait delay hang pause before fade split up down time follow timing desk');
    cmd('How it works (a short guide)', 'help', () => (ui.modal = 'guide'));
    cmd(ui.help ? 'Hide the hints' : 'Show the hints again', 'help', () => (ui.help = !ui.help));
    for (const z of [0.8, 0.9, 1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6]) cmd(`Interface size ${Math.round(z * 100)}%`, 'search', () => ui.setZoom(z), undefined, 'zoom bigger smaller text');
    if (app.view === 'live' && !app.locked) cmd('Lock the live page for the show', 'lock', () => { app.lockShow(true); ui.toast('Locked for the show: only playing. Hold the padlock to unlock.', 3000); }, undefined, 'service kiosk safe');
    if (app.view === 'live' && !app.locked) cmd('Lock with a PIN…', 'lock', () => void app.pinLock(), undefined, 'service kiosk staff pin code password safe');
    // (from any view: it found nothing for "staff" outside Live, where the guide sends you to it)
    if (!app.locked) cmd('New page with just the looks (for staff)', 'plus', () => {
      const make = () => window.dispatchEvent(new CustomEvent('luxdmx-looks-page'));
      if (app.view === 'live') make(); else { app.view = 'live'; requestAnimationFrame(() => requestAnimationFrame(make)); }
    }, undefined, 'staff simple moods only');
    for (const f of s.fixtures) out.push({ label: f.name, hint: `${KIND_LABEL[app.kinds[f.id] ?? 'other']} · ${f.universe}.${f.address}`, icon: app.kinds[f.id] ?? 'other',
      run: () => { app.view = 'program'; app.sideTab = 'fixtures'; app.selected = [f.id]; } });
    for (const g of s.groups) out.push({ label: g.name, hint: `Group · ${g.fixtures.length} lights`, icon: 'group', run: () => { app.view = 'program'; app.selectGroup(g.id); } });
    for (const p of s.presets) out.push({ label: p.name, hint: `${({ color: 'colour', position: 'position', intensity: 'intensity', beam: 'beam' } as Record<string, string>)[p.kind] ?? p.kind} preset${app.selected.length ? ' · put on the selection' : ''}`, icon: 'palette',
      run: () => { if (!app.applyPreset(p.id)) ui.toast('Select lights first'); } });
    for (const e of s.effects) out.push({ label: e.name, hint: `Effect · ${app.liveFx.includes(e.id) ? 'stop' : 'start'}`, icon: 'effect', run: () => app.toggleEffect(e.id) });
    // a play's scenes first (Scene 4 jumps to its first cue, quietly like any jump), then every cue,
    // found by its standby note too ("trapdoor" finds the cue whose note says it, review 29)
    for (const l of s.cueLists) for (const sc of scenesOf(l)) out.push({ label: sc.name, hint: `Scene in ${l.name} · go to ${cueNumber(l, sc.at)}. ${l.cues[sc.at].name}`, icon: 'note', find: 'scene act goto',
      run: () => { app.currentList = l.id; app.jump(l.id, sc.at); ui.toast(`${sc.name}: ${cueNumber(l, sc.at)}. ${l.cues[sc.at].name}${app.safeNote(l.id)}`, 3000); } });
    for (const l of s.cueLists) l.cues.forEach((c, i) => out.push({ label: `${cueNumber(l, i)}. ${c.name}`, hint: `Cue in ${l.name} · go${c.note ? ` · ${c.note.length > 40 ? `${c.note.slice(0, 40)}…` : c.note}` : ''}`, icon: 'play', find: c.scene,
      // (a jump said like one typed on Live, R51-6: it went without a word)
      run: () => { app.currentList = l.id; ui.toast(app.jumpSaid(l.id, i), 5000); } }));
    for (const t of TEMPLATES) out.push({ label: `New show: ${t.name}`, hint: 'Template', icon: t.icon, run: async () => { if (await leaveStage()) await app.startShow(t.build()); } });
    return out;
  });
  // Every word of the query has to appear; earlier and word-start matches rank higher.
  const hits = $derived.by(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return items.slice(0, 40);
    const scored: [number, Item][] = [];
    for (const it of items) {
      const text = `${it.label} ${it.hint} ${it.find ?? ''}`.toLowerCase();
      let score = 0, ok = true;
      for (const w of words) {
        const at = text.indexOf(w);
        if (at < 0) { ok = false; break; }
        score += at + (at === 0 || text[at - 1] === ' ' ? 0 : 20) + (it.label.toLowerCase().includes(w) ? 0 : 30);
      }
      if (ok) scored.push([score, it]);
    }
    return scored.sort((a, b) => a[0] - b[0]).slice(0, 40).map(([, it]) => it);
  });
  $effect(() => { void q; cur = 0; });
  function run(it: Item | undefined) { if (!it) return; onclose(); it.run(); }
  function key(e: KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); cur = Math.min(hits.length - 1, cur + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); cur = Math.max(0, cur - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); run(hits[cur]); }
    else if (e.key === 'Escape') { e.preventDefault(); onclose(); }
    else return;
    queueMicrotask(() => listEl?.querySelector('.cur')?.scrollIntoView({ block: 'nearest' }));
  }
  async function setTempo() {
    const v = await ui.ask('Tempo', String(app.show.settings.bpm), { label: 'BPM', ok: 'Set the tempo', digits: true,
      body: 'Beats a minute, for the chases and beat-based cues. On Live, the Tap button (or N) sets it from a few taps.',
      check: (x) => { const n = Number(x); return Number.isFinite(n) && n >= 20 && n <= 300 ? '' : 'From 20 to 300'; } });
    if (v === null) return;
    app.checkpoint(); app.show.settings.bpm = Math.round(Number(v)); app.markDirty(0);
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') onclose(); }} />
<div class="back" role="presentation" onclick={(e) => { if (e.target === e.currentTarget) onclose(); }}>
  <div class="pal" role="dialog" aria-modal="true" aria-label="Find anything">
    <div class="in">
      <Icon name="search" />
      <!-- svelte-ignore a11y_autofocus -->
      <input bind:this={input} bind:value={q} onkeydown={key} autofocus placeholder="Find a light, cue, effect, preset, or a command…" aria-label="Find anything"
             role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant="pal-{cur}" />
      <span class="kbd">Esc</span>
    </div>
    <ul id="palette-list" role="listbox" bind:this={listEl}>
      {#each hits as it, i (i)}
        <!-- the option itself takes the click (no button inside an option); the keys are the search field's -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <li id="pal-{i}" role="option" aria-selected={i === cur} class:cur={i === cur} onclick={() => run(it)} onmousemove={() => (cur = i)}>
          <Icon name={it.icon} /><span class="l">{it.label}</span><span class="h">{it.hint}</span>{#if it.keys}<span class="kbd">{it.keys}</span>{/if}
        </li>
      {:else}
        <li class="none">Nothing found for "{q}".</li>
      {/each}
    </ul>
  </div>
</div>

<style>
  .back { position: fixed; inset: 0; background: #0008; z-index: 70; display: flex; justify-content: center; align-items: flex-start; padding-top: 12vh; }
  .pal { width: min(620px, 94vw); background: var(--panel2); border: 1px solid var(--line2); border-radius: 12px; box-shadow: var(--shadow); overflow: hidden; }
  .in { display: flex; align-items: center; gap: .5rem; padding: .6rem .8rem; border-bottom: 1px solid var(--line); color: var(--muted); }
  .in input { flex: 1; border: 0; background: none; font-size: 1.05rem; padding: .2rem 0; outline: none; }
  ul { list-style: none; margin: 0; padding: .3rem; max-height: 52vh; overflow: auto; }
  li[role="option"] { display: flex; align-items: center; width: 100%; padding: .45rem .55rem; border-radius: 7px; gap: .6rem; cursor: pointer; }
  @media (pointer: coarse) { li[role="option"] { min-height: 44px; } }
  li.cur { background: #ffaa1c1f; }
  .l { font-weight: 550; } .h { color: var(--muted); font-size: .82rem; margin-left: auto; }
  .none { padding: 1rem; color: var(--muted); text-align: center; }
</style>
