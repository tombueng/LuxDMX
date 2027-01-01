// The output thread's tap (window.__luxdmx.thread.tapStart, dev build only, R58-F1): every frame it
// worked out, with the song time it was worked out for. Two replays are compared by it, not by wire
// reads timed by the test (record-set.spec, song-determinism.spec).
export type Tap = { at: number; song: number | null; hash: number; ch: Record<number, number[]>; sent: boolean; gate: number; probe?: true };
export type Frame = { song: number; ch: number[]; gate: number; hash: number; probe?: boolean };

// Each of B's frames against A's frames around it, within `w` s of song time either side (the two
// replays' frames fall at other moments, 25 ms apart each): channel by channel inside what A has
// there, give or take a count and how far A's fastest fade moves between its two frames round it (a
// chase stepping on while a fade runs puts a channel on another curve between two of A's frames: B
// on that curve between them isn't off). A step that came late, a look that's another one, a master
// or a flash a frame or more off, is off. A frame where the strobe limit's backstop held a light
// back, on either side, isn't compared (it remembers what went out, by design: engine/flashLimit.ts),
// only counted. Where B is off, and how many were compared.
export function near(a: Frame[], b: Frame[], w = 0.04) {
  const A = [...a].sort((x, y) => x.song - y.song);
  let n = 0, j = 0, gated = 0;
  const off: string[] = [], bad: Frame[] = [];
  for (const f of b) {
    const t = f.song;
    while (j < A.length && A[j].song < t - w) j++;
    const win: Frame[] = [];
    for (let k = j; k < A.length && A[k].song <= t + w; k++) win.push(A[k]);
    const before = win.filter((x) => x.song <= t), after = win.filter((x) => x.song >= t);
    if (!before.length || !after.length || !f.ch.length) continue;
    if (f.gate || win.some((x) => x.gate)) { gated++; continue; }
    n++;
    // (A's fastest fade there, counts a ms: changes up to 0.6 a ms, a full fade in 0.4 s; a step is faster)
    let rate = 0;
    for (let k = 1; k < win.length; k++) {
      const dt = Math.max(1, (win[k].song - win[k - 1].song) * 1000);
      for (let c = 0; c < f.ch.length; c++) { const r = Math.abs(win[k].ch[c] - win[k - 1].ch[c]) / dt; if (r <= 0.6) rate = Math.max(rate, r); }
    }
    const e = 1 + rate * (after[0].song - before.at(-1)!.song) * 1000;
    // (a step between two of A's frames and a fade straight after it, a chase lighting one up as its
    // bar ends and lets go: B on the line of A's two frames after it, or of the two before, isn't off)
    const i = A.indexOf(after[0]), p2 = A[i + 1], q0 = before.at(-1)!, q1 = A[A.indexOf(q0) - 1];
    const line = (x: Frame | undefined, y: Frame | undefined, c: number) => (!x || !y || x.song === y.song ? NaN : x.ch[c] + (y.ch[c] - x.ch[c]) * (t - x.song) / (y.song - x.song));
    const onLine = (v: number, c: number) => Math.abs(v - line(after[0], p2, c)) <= 2 || Math.abs(v - line(q0, q1, c)) <= 2;
    const c = f.ch.findIndex((v, k) => { let lo = Infinity, hi = -Infinity; for (const x of win) { lo = Math.min(lo, x.ch[k]); hi = Math.max(hi, x.ch[k]); } return (v < lo - e || v > hi + e) && !onLine(v, k); });
    if (c >= 0) { off.push(`${t.toFixed(3)} ch ${c + 1}: ${f.ch[c]} (A there ${win.map((x) => x.ch[c]).join(' ')})`); bad.push(f); }
  }
  return { n, off, gated, bad };
}

// R60-2b: what near() can't tell apart, a state shorter than a frame (a blink's dark half starting a
// few ms before a take's strobe flash lets go: in B's frames, between two of A's) from a late step.
// So each frame it flags is held against the same replay played once more with the output thread
// working out a frame at exactly that song time (a probe frame, thread.ts probeFrames): the replay's
// own output for that very moment, not its neighbours. A frame that is what the replay has at its time
// (every channel within a count, or the strobe limit holding on either side) is an edge, not off.
// `replay(probes)` plays it again with probe frames at those song times. Where they're still off,
// and how many were edges.
export async function exactly(flagged: Frame[], replay: (probes: number[]) => Promise<Frame[]>) {
  if (!flagged.length) return { off: [] as string[], edges: 0, missing: 0 };
  const r = (await replay(flagged.map((f) => f.song))).filter((f) => f.probe);
  const off: string[] = [];
  let edges = 0, missing = 0;
  for (const f of flagged) {
    const p = r.find((x) => Math.abs(x.song - f.song) < 1e-4);
    if (!p) { missing++; off.push(`${f.song.toFixed(3)}: no frame for that time in the third replay`); continue; }
    const c = p.gate || f.gate ? -1 : f.ch.findIndex((v, k) => Math.abs(v - p.ch[k]) > 1);
    if (c >= 0) off.push(`${f.song.toFixed(3)} ch ${c + 1}: ${f.ch[c]}, the replay has ${p.ch[c]} at that very time`); else edges++;
  }
  return { off, edges, missing };
}
