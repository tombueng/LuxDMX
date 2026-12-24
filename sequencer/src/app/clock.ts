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
