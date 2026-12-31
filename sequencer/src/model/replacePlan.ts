// Several lights swapped for another model at once (the design's generic profiles for the venue's
// four real ones): where each new one goes. Each keeps its own address when the new light's channels
// fit there (with the lights that stay, and the ones placed before it); otherwise the first free run
// of channels on its universe. Or, asked for, all in a row from one address. Pure, to be tested.
export interface Spot { id: string; universe: number; address: number }
// (`absent`: not here tonight, its addresses are free: Replace counted them in the way, R57-4)
export interface Kept { universe: number; address: number; channels: number; absent?: boolean }

const overlaps = (a: number, n: number, b: number, m: number) => a <= b + m - 1 && b <= a + n - 1;

export function planAddresses(swap: readonly Spot[], stay: readonly Kept[], n: number, from?: number): Record<string, number> {
  const used = stay.filter((k) => !k.absent).map((k) => ({ ...k }));
  const free = (u: number, a: number) => a >= 1 && a + n - 1 <= 512 && !used.some((k) => k.universe === u && overlaps(a, n, k.address, k.channels));
  const out: Record<string, number> = {};
  let next = from;
  for (const s of swap) {
    let a = -1;
    if (next !== undefined) { if (free(s.universe, next)) a = next; }
    else if (free(s.universe, s.address)) a = s.address;
    else for (let x = 1; x + n - 1 <= 512; x++) if (free(s.universe, x)) { a = x; break; }
    out[s.id] = a;
    if (a > 0) { used.push({ universe: s.universe, address: a, channels: n }); if (next !== undefined) next = a + n; }
    else if (next !== undefined) next = 513;
  }
  return out;
}
