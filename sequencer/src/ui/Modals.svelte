<script lang="ts">
  import { START_WITH, WELCOMED } from '../store/kept';
  // The big dialogs, one at a time, opened from anywhere (buttons, the command palette, keys).
  // Also the keys that open them: ? for the shortcuts, Ctrl+K for the command palette.
  import ShowManager from './ShowManager.svelte';
  import AddFixtures from './AddFixtures.svelte';
  import EffectLibrary from './EffectLibrary.svelte';
  import Shortcuts from './Shortcuts.svelte';
  import Palette from './Palette.svelte';
  import Question from './Question.svelte';
  import Guide from './Guide.svelte';
  import Monitor from './Monitor.svelte';
  import FogTimer from './FogTimer.svelte';
  import PatchCheck from './PatchCheck.svelte';
  import ReplaceLight from './ReplaceLight.svelte';
  import FixturePatch from './FixturePatch.svelte';
  import SetUpLights from './SetUpLights.svelte';
  import PanTiltFinder from './PanTiltFinder.svelte';
  import PatchMany from './PatchMany.svelte';
  import RemoteDialog from './RemoteDialog.svelte';
  import HandOver from './HandOver.svelte';
  import ScheduleDialog from './ScheduleDialog.svelte';
  import Welcome from './Welcome.svelte';
  import MyLights from './MyLights.svelte';
  import ReplaceMany from './ReplaceMany.svelte';
  import Gallery from './Gallery.svelte';
  import RigCheck from './RigCheck.svelte';
  import BomDialog from './BomDialog.svelte';
  import HouseDesk from './HouseDesk.svelte';
  import Versions from './Versions.svelte';
  import Notes from './Notes.svelte';
  import NoteBox from './NoteBox.svelte';
  import Basics from './Basics.svelte';
  import GuestDialog from './GuestDialog.svelte';
  import FitRig from './FitRig.svelte';
  import PatchCsv from './PatchCsv.svelte';
  import MyFixtures from './MyFixtures.svelte';
  import MyLooks from './MyLooks.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { onMount } from 'svelte';

  const close = () => (ui.modal = null);
  // The welcome comes up by itself when the app opens on a show with nothing in it, once per show
  // (a reload doesn't bring it back; "Get started" on the empty stage does). Never over a locked page,
  // and not when the app opens on the demo or on an empty show by choice (ui/opening.ts).
  onMount(() => {
    if (START_WITH.get() !== 'last') return;
    if (ui.modal || app.show.fixtures.length || app.locked || WELCOMED.get() === app.showId) return;
    ui.modal = 'welcome';
    WELCOMED.set(app.showId);
  });
  function key(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement).tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target as HTMLElement).isContentEditable;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!app.locked) ui.modal = ui.modal === 'palette' ? null : 'palette'; }
    else if (!typing && e.key === '?' && !ui.modal) { e.preventDefault(); ui.modal = 'shortcuts'; }
    // Alt+N: a designer's note at the cue on stage, from anywhere (not while typing, not locked)
    else if (e.code === 'KeyN' && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !typing && !app.locked && !ui.noteBox) { e.preventDefault(); ui.noteBox = { at: app.noteCueNow() }; }
  }
</script>

<svelte:window onkeydown={key} />

{#if ui.modal === 'welcome'}<Welcome onclose={close} />
{:else if ui.modal === 'myLights'}<MyLights onclose={close} />
{:else if ui.modal === 'shows'}<ShowManager onclose={close} />
{:else if ui.modal === 'addFixtures'}<AddFixtures onclose={close} />
{:else if ui.modal === 'gallery'}<Gallery onclose={close} />
{:else if ui.modal === 'effects'}<EffectLibrary onclose={close} onadded={(id) => { ui.fxSel = [id]; app.sideTab = 'effects'; }} />
{:else if ui.modal === 'shortcuts'}<Shortcuts onclose={close} />
{:else if ui.modal === 'palette'}<Palette onclose={close} />
{:else if ui.modal === 'guide'}<Guide onclose={close} />
{:else if ui.modal === 'basics'}<Basics onclose={close} />
{:else if ui.modal === 'guest' && !app.locked}<GuestDialog onclose={close} />
{:else if ui.modal === 'fitRig' && !app.locked}<FitRig onclose={close} />
{:else if ui.modal === 'patchCsv' && !app.locked}<PatchCsv onclose={close} />
{:else if ui.modal === 'myFixtures' && !app.locked}<MyFixtures onclose={close} />
{:else if ui.modal === 'myLooks' && !app.locked}<MyLooks onclose={close} />
{:else if ui.modal === 'monitor'}<Monitor onclose={close} />
{:else if ui.modal === 'fogTimer'}<FogTimer onclose={close} />
{:else if ui.modal === 'patchCheck'}<PatchCheck onclose={close} />
{:else if ui.modal === 'remote'}<RemoteDialog onclose={close} />
{:else if ui.modal === 'handover'}<HandOver onclose={close} />
{:else if ui.modal === 'schedule'}<ScheduleDialog onclose={close} />
{:else if ui.modal === 'bom'}<BomDialog onclose={close} />
{:else if ui.modal === 'versions' && !app.locked}<Versions onclose={close} />
{:else if ui.modal === 'notes' && !app.locked}<Notes onclose={close} />
{:else if ui.modal === 'houseDesk' && !app.locked}<HouseDesk onclose={close} />
<!-- (not on a page locked for the service: scanning and patching from the rig change the show) -->
{:else if ui.modal === 'rig' && !app.locked}<RigCheck onclose={close} />{/if}
{#if ui.patch}<FixturePatch id={ui.patch} onclose={() => { ui.patch = null; ui.patchTab = 'patch'; }} />{/if}
{#if ui.setUp}<SetUpLights ids={ui.setUp} onclose={() => (ui.setUp = null)} />{/if}
{#if ui.panTiltFind}<PanTiltFinder id={ui.panTiltFind} onclose={() => (ui.panTiltFind = null)} />{/if}
{#if ui.replace}<ReplaceLight id={ui.replace} onclose={() => (ui.replace = null)} />{/if}
{#if ui.replaceMany}<ReplaceMany ids={ui.replaceMany} onclose={() => (ui.replaceMany = null)} />{/if}
{#if ui.patchMany}<PatchMany ids={ui.patchMany} onclose={() => (ui.patchMany = null)} />{/if}
{#if ui.noteBox && !app.locked}<NoteBox at={ui.noteBox.at} onclose={() => (ui.noteBox = null)} />{/if}
{#if ui.question}{#key ui.question}<Question />{/key}{/if}
