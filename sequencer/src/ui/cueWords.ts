// A cue's "then" in a few characters and in words (the deck's cards, R51-5 moved here from CueDeck)
import type { Advance } from '../model/types';

export const advShort = (a: Advance) => a.mode === 'manual' ? 'GO' : a.mode === 'wait' ? `auto ${a.time} s` : a.mode === 'follow' ? (a.time ? `then ${a.time} s` : 'follows') : `${a.beats} beats`;
export const advTitle = (a: Advance) => a.mode === 'manual' ? 'Waits for GO' : a.mode === 'wait' ? `Next cue ${a.time} s after this one starts`
  : a.mode === 'follow' ? (a.time ? `Next cue ${a.time} s after the fade` : 'The next cue follows by itself when the fade is done') : `Next cue after ${a.beats} beats`;

// what a card does when it's clicked, dragged, renamed (the deck's, one object for every card)
export interface CardHands {
  click(e: MouseEvent, id: string): void; menu(e: MouseEvent, id: string, i: number): void; jump(i: number): void;
  dragStart(e: DragEvent, id: string): void; dragOver(e: DragEvent, i: number): void; drop(e: DragEvent): void; dragEnd(): void; dragLeave(id: string): void;
  rename(id: string | null): void; named(id: string, name: string): void; refocus(): void;
}
