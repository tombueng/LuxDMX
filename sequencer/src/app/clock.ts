// The page's frame clock (app.svelte.ts startClock): the source of the Worker that keeps its time,
// and the rest a frame earns the page. The Worker posts a tick; the page answers with the rest it
// wants once its frame is done; the next tick comes on the beat (`period` ms after the last one), but
// not before that rest is over. No answer (a lost message): the next tick after 2 s all the same.
export function clockSource(period: number): string {
  return `let due = -1e9, t = 0;
const go = () => { due = performance.now(); postMessage(0); clearTimeout(t); t = setTimeout(go, 2000); };
onmessage = (e) => { const now = performance.now(), at = Math.max(due + ${period}, now + (+e.data || 0)); clearTimeout(t); t = setTimeout(go, Math.max(0, at - now)); };
go();`;
}
// After a frame of `ms`: a quick one, none; a slow one, half its time (at most 100 ms) for the page's
// timers, clicks and keys before the next.
export const restAfter = (ms: number) => (ms > 15 ? Math.min(100, ms / 2) : 0);

// The cue engine's clock, in seconds: the page's own, plus whatever a test moved it on by. Only an
// e2e moves it (window.__luxdmxClock.skip, exposed in a dev build like __luxdmx: e2e/README.md), so a
// 10 s fade or a 5 s follow is over at once instead of after a fixed sleep. The output thread gets the
// same shift, so the wire and the page agree. In a show it's never moved: performance.now().
let shift = 0;
export const engineNow = () => performance.now() / 1000 + shift;
export const engineShift = () => shift;
export function moveEngineClock(seconds: number) { if (Number.isFinite(seconds) && seconds > 0) shift += seconds; return shift; }

// The wall clock (Date.now(), ms) as the song's sleep check reads it (R40-10, timeline/player.svelte.ts
// slept): a real OS sleep stops the page's clocks while the wall clock goes on. An e2e can't put
// the machine to sleep, so it moves this on instead (window.__luxdmxClock.sleep, dev build only):
// the same jump of the wall clock against the page's. In a show it's never moved.
let wallShift = 0;
export const wallNow = () => Date.now() + wallShift;
export function moveWallClock(seconds: number) { if (Number.isFinite(seconds) && seconds > 0) wallShift += seconds * 1000; return wallShift / 1000; }
// How far the wall clock ran ahead of a clock of the page's between two looks, when it's a sleep:
// at least SLEPT_S (a busy page or a stalled frame never gets near it), less than half a day (a
// wall clock set by hand). Seconds, or 0. Pure: the tests give it both clocks.
export const SLEPT_S = 2;
export function sleptFor(wallMs: number, wasWallMs: number, local: number, wasLocal: number): number {
  const lost = (wallMs - wasWallMs) / 1000 - (local - wasLocal);
  return lost >= SLEPT_S && lost < 12 * 3600 ? lost : 0;
}
