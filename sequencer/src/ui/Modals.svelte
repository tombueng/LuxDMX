<script lang="ts">
  import { START_WITH, WELCOMED } from '../store/kept';
  // The big dialogs, one at a time, opened from anywhere (buttons, the command palette, keys).
  // Also the keys that open them: ? for the shortcuts, Ctrl+K for the command palette.
  import Question from './Question.svelte';
  import Palette from './Palette.svelte';     // (typed into the moment Ctrl+K opens it: in the start)
  // (each fetched when it's first opened, or in a quiet moment before that: ui/lazy.svelte.ts, R37-7)
  import Lazy from './Lazy.svelte';
  import { lazy } from './lazy.svelte';
  const L = {
    ShowManager: lazy(() => import('./ShowManager.svelte')),
    AddFixtures: lazy(() => import('./AddFixtures.svelte')),
    EffectLibrary: lazy(() => import('./EffectLibrary.svelte')),
    Shortcuts: lazy(() => import('./Shortcuts.svelte')),
    Guide: lazy(() => import('./Guide.svelte')),
    Monitor: lazy(() => import('./Monitor.svelte')),
    FogTimer: lazy(() => import('./FogTimer.svelte')),
    PatchCheck: lazy(() => import('./PatchCheck.svelte')),
    ReplaceLight: lazy(() => import('./ReplaceLight.svelte')),
    FixturePatch: lazy(() => import('./FixturePatch.svelte')),
    SetUpLights: lazy(() => import('./SetUpLights.svelte')),
    PanTiltFinder: lazy(() => import('./PanTiltFinder.svelte')),
    PatchMany: lazy(() => import('./PatchMany.svelte')),
    RemoteDialog: lazy(() => import('./RemoteDialog.svelte')),
    HandOver: lazy(() => import('./HandOver.svelte')),
    ScheduleDialog: lazy(() => import('./ScheduleDialog.svelte')),
    Welcome: lazy(() => import('./Welcome.svelte')),
    MyLights: lazy(() => import('./MyLights.svelte')),
    ReplaceMany: lazy(() => import('./ReplaceMany.svelte')),
    SwapCheck: lazy(() => import('./SwapCheck.svelte')),
    Gallery: lazy(() => import('./Gallery.svelte')),
    RigCheck: lazy(() => import('./RigCheck.svelte')),
    PyroPanel: lazy(() => import('./PyroPanel.svelte')),
    BomDialog: lazy(() => import('./BomDialog.svelte')),
    HouseDesk: lazy(() => import('./HouseDesk.svelte')),
    Versions: lazy(() => import('./Versions.svelte')),
    Notes: lazy(() => import('./Notes.svelte')),
    NoteBox: lazy(() => import('./NoteBox.svelte')),
    Basics: lazy(() => import('./Basics.svelte')),
    GuestDialog: lazy(() => import('./GuestDialog.svelte')),
    FitRig: lazy(() => import('./FitRig.svelte')),
    PatchCsv: lazy(() => import('./PatchCsv.svelte')),
    MyFixtures: lazy(() => import('./MyFixtures.svelte')),
    MyLooks: lazy(() => import('./MyLooks.svelte')),
    PatchFrom: lazy(() => import('./PatchFrom.svelte')),
    MergeFrom: lazy(() => import('./MergeFrom.svelte')),
    ShowLink: lazy(() => import('./ShowLink.svelte')),
    SurfaceDialog: lazy(() => import('./SurfaceDialog.svelte')),
    TrackSheet: lazy(() => import('./TrackSheet.svelte')),
  };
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
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!app.locked && !app.playOnly) ui.modal = ui.modal === 'palette' ? null : 'palette'; }
    else if (!typing && e.key === '?' && !ui.modal) { e.preventDefault(); ui.modal = 'shortcuts'; }
    // Alt+N: a designer's note at the cue on stage, from anywhere (not while typing, not locked)
    else if (e.code === 'KeyN' && e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !typing && !app.locked && !app.playOnly && !ui.noteBox) { e.preventDefault(); ui.noteBox = { at: app.noteCueNow() }; }
  }
</script>

<svelte:window onkeydown={key} />

{#if ui.modal === 'welcome'}<Lazy of={L.Welcome} modal onclose={close} />
{:else if ui.modal === 'myLights'}<Lazy of={L.MyLights} modal onclose={close} />
{:else if ui.modal === 'shows'}<Lazy of={L.ShowManager} modal onclose={close} />
{:else if ui.modal === 'addFixtures'}<Lazy of={L.AddFixtures} modal onclose={close} />
{:else if ui.modal === 'gallery'}<Lazy of={L.Gallery} modal onclose={close} />
{:else if ui.modal === 'effects'}<Lazy of={L.EffectLibrary} modal onclose={close} onadded={(id: string) => { ui.fxSel = [id]; app.sideTab = 'effects'; }} />
{:else if ui.modal === 'shortcuts'}<Lazy of={L.Shortcuts} modal onclose={close} />
{:else if ui.modal === 'palette'}<Palette onclose={close} />
{:else if ui.modal === 'guide'}<Lazy of={L.Guide} modal onclose={close} />
{:else if ui.modal === 'basics'}<Lazy of={L.Basics} modal onclose={close} />
{:else if ui.modal === 'guest' && !app.locked}<Lazy of={L.GuestDialog} modal onclose={close} />
{:else if ui.modal === 'patchFrom' && !app.locked && !app.playOnly}<Lazy of={L.PatchFrom} modal onclose={close} />
{:else if ui.modal === 'mergeFrom' && !app.locked && !app.playOnly}<Lazy of={L.MergeFrom} modal onclose={close} />
{:else if ui.modal === 'showLink'}<Lazy of={L.ShowLink} modal onclose={close} />
{:else if ui.modal === 'fitRig' && !app.locked}<Lazy of={L.FitRig} modal onclose={close} />
{:else if ui.modal === 'patchCsv' && !app.locked}<Lazy of={L.PatchCsv} modal onclose={close} />
{:else if ui.modal === 'myFixtures' && !app.locked}<Lazy of={L.MyFixtures} modal onclose={close} />
{:else if ui.modal === 'myLooks' && !app.locked}<Lazy of={L.MyLooks} modal onclose={close} />
{:else if ui.modal === 'monitor'}<Lazy of={L.Monitor} modal onclose={close} />
{:else if ui.modal === 'fogTimer'}<Lazy of={L.FogTimer} modal onclose={close} />
{:else if ui.modal === 'trackSheet'}<Lazy of={L.TrackSheet} modal onclose={close} />
{:else if ui.modal === 'patchCheck'}<Lazy of={L.PatchCheck} modal onclose={close} />
{:else if ui.modal === 'remote'}<Lazy of={L.RemoteDialog} modal onclose={close} />
{:else if ui.modal === 'handover'}<Lazy of={L.HandOver} modal onclose={close} />
{:else if ui.modal === 'schedule'}<Lazy of={L.ScheduleDialog} modal onclose={close} />
{:else if ui.modal === 'bom'}<Lazy of={L.BomDialog} modal onclose={close} />
{:else if ui.modal === 'versions' && !app.locked && !app.playOnly}<Lazy of={L.Versions} modal onclose={close} />
{:else if ui.modal === 'notes' && !app.locked}<Lazy of={L.Notes} modal onclose={close} />
{:else if ui.modal === 'houseDesk' && !app.locked}<Lazy of={L.HouseDesk} modal onclose={close} />
<!-- (not on a page locked for the service: scanning and patching from the rig change the show) -->
{:else if ui.modal === 'rig' && !app.locked}<Lazy of={L.RigCheck} modal onclose={close} />
{:else if ui.modal === 'pyro'}<Lazy of={L.PyroPanel} modal onclose={close} />{/if}
{#if ui.patch}<Lazy of={L.FixturePatch} modal id={ui.patch} onclose={() => { ui.patch = null; ui.patchTab = 'patch'; }} />{/if}
{#if ui.surface && !app.locked}<Lazy of={L.SurfaceDialog} modal id={ui.surface} onclose={() => (ui.surface = null)} />{/if}
{#if ui.setUp}<Lazy of={L.SetUpLights} modal ids={ui.setUp} onclose={() => (ui.setUp = null)} />{/if}
{#if ui.panTiltFind}<Lazy of={L.PanTiltFinder} modal id={ui.panTiltFind} onclose={() => (ui.panTiltFind = null)} />{/if}
{#if ui.replace}<Lazy of={L.ReplaceLight} modal id={ui.replace} onclose={() => (ui.replace = null)} />{/if}
{#if ui.swapCheck}<Lazy of={L.SwapCheck} modal said={ui.swapCheck} onclose={() => (ui.swapCheck = null)} />{/if}
{#if ui.replaceMany}<Lazy of={L.ReplaceMany} modal ids={ui.replaceMany} onclose={() => (ui.replaceMany = null)} />{/if}
{#if ui.patchMany}<Lazy of={L.PatchMany} modal ids={ui.patchMany} onclose={() => (ui.patchMany = null)} />{/if}
{#if ui.noteBox && !app.locked}<Lazy of={L.NoteBox} modal at={ui.noteBox.at} onclose={() => (ui.noteBox = null)} />{/if}
{#if ui.question}{#key ui.question}<Question />{/key}{/if}
