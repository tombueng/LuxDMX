// The engine's commands the page also sends to the output thread (host.svelte.ts wraps them, thread.ts
// applies them at their own moment): what changes what plays. A renamed engine method fails here.
import type { Engine } from '../engine/engine';

export const COMMANDS = ['go', 'goFromTop', 'back', 'jumpTo', 'holdHere', 'start', 'refresh', 'toggle', 'release', 'stop', 'releaseAll', 'flash', 'alignBeat', 'syncBeats', 'steerBeats', 'releaseFlashes',
  'setMaster', 'wake', 'faderReleased', 'jumpQuiet', 'restore', 'locate', 'actQuiet', 'backdate', 'forget', 'startEffect', 'stopEffect', 'toggleEffect', 'flashEffect', 'takeLiveEffects',
  'giveBackEffects', 'stopAllEffects', 'muteCueEffects', 'handEffect', 'act', 'keepLook', 'letKeptGo', 'loadNext', 'holdFades', 'pyroFire', 'pyroWindow', 'pyroCloseAll', 'pyroForget'] as const satisfies readonly (keyof Engine)[];
export type Command = (typeof COMMANDS)[number];
