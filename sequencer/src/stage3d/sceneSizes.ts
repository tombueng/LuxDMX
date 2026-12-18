// The scenes' sizes (scenes.ts builds them; content/scenePlaces.ts puts the templates' lights in
// them): pure numbers, no three.js, so the templates can use them.

// (its numbers, for the template's places too: where the screen, the rows and the walls are)
// (a big premiere house: a 22 m screen, 22 rows rising steeply to the projection booth)
export const CINEMA = {
  screenZ: -4.2, screenW: 22, screenH: 9.2, screenY: 3.6,
  rows: 22, rowZ0: 5.8, rowD: 1.1, rowRise: 0.34,
  aisles: [-7.5, 7.5], wallX: 16, backZ: 36, ceiling: 16,
  // the stage's truss in front of the screen and the bar over the front rows
  stageTruss: { z: 1.2, y: 12 }, foh: { z: 9, y: 13.5 }, deck: { x: 11, z0: -4.0, z1: 2.2 },
  // the screen's curtain: its track over the screen, the cloth down to the stage
  curtain: { z: -3.65, w: 23.6 },
};
// the height of the floor at z (the stalls, then the rows rising to the back)
export function cinemaFloor(z: number) {
  const r = Math.floor((z - CINEMA.rowZ0) / CINEMA.rowD);
  return r < 0 ? 0 : Math.min(CINEMA.rows, r + 1) * CINEMA.rowRise;
}

export const BAR = {
  counterZ: -2.3, counterX: 6, counterH: 1.12, backZ: -4.35, shelves: [1.35, 1.8, 2.25, 2.7],
  dance: { x: 3.6, z0: 2.6, z1: 7.2 }, ball: { x: -3.2, y: 3.2, z: 3.6 }, rail: 3.55, ceiling: 3.9,
};

// a theatre, an opera house's stage: a 26 m wide, 14.5 m high proscenium opening (z 2.2), the stage
// 22 m deep behind it with wide wings, its apron in front; the stalls rising gently, a balcony over
// their back half; a fly tower over it all (the grid at 32 m), so a drop flies out of sight above
// the opening and its electrics hang above the opening's top, masked by it
export const THEATRE = {
  arch: { z: 2.2, w: 26, h: 14.5 }, stage: { x: 20, z0: -20, z1: 3.6 }, cycZ: -19.3, cyc: { w: 32, h: 19 },
  stalls: { z0: 5, rows: 18, d: 1.0, rise: 0.16 }, balcony: { z0: 17.5, y: 5.6, rows: 9, d: 1.05, rise: 0.38 },
  wallX: 21, backZ: 28.5, ceiling: 32,
  // the electrics over the stage (front to back) and the two front-of-house bars over the stalls
  electrics: [{ z: 0.8, y: 16.6 }, { z: -5, y: 16.6 }, { z: -10.5, y: 17.2 }, { z: -16, y: 17.8 }], foh: { z: 12, y: 16 }, foh2: { z: 8, y: 15 },
  // the booms in the wings (either side), the black legs masking them
  booms: { x: 15.5, z: [-15, -9.5, -4, 1.0] }, legs: [-4, -9.5, -15],
  // the house curtain just behind the proscenium, flown out up into the tower; the fly bars with the
  // painted drops upstage, behind where the actors play and in front of the cyc's bar, hung from the
  // grid under the roof; a drop flown in stands on the deck
  curtainZ: 1.45, flys: [-11.8, -12.9, -14.0, -15.1], drop: { w: 30, h: 15.5 },
};
// the floor of the stalls at z (gently raked)
export function theatreFloor(z: number) {
  const s = THEATRE.stalls, r = Math.floor((z - s.z0) / s.d);
  return r < 0 ? 0 : Math.min(s.rows, r + 1) * s.rise;
}

// a church: the chancel raised at the east end (the deck), the altar on it, the nave's pews to the
// west door; stained glass along the walls
export const CHURCH = {
  chancel: { x: 6, z0: -7.4, z1: -1.2 }, altarZ: -5.6, lecternX: -4.2,
  pews: { z0: 1.0, rows: 18, d: 1.05, blocks: [[-7.4, -1.3], [1.3, 7.4]] as [number, number][] },
  wallX: 9, backZ: 22, ceiling: 13, windows: [1.5, 6, 10.5, 15, 19.5],
};

// a ballroom for a wedding: draped walls (for the uplights), round tables round a parquet dance
// floor, the head table along the back wall with the cake beside it and the DJ on the other side,
// chandeliers; two ceiling pipes over the dance floor for the moving lights
export const BALLROOM = {
  wallX: 11, z0: -6, z1: 20, ceiling: 6.5,
  dance: { x: 4, z0: 3, z1: 10 },
  head: { z: -3.6, w: 8 },
  cake: { x: 7.4, z: -3.4 }, dj: { x: -7.4, z: -3.6 },
  tables: [[-7.8, 0.5], [-7.8, 4.5], [-7.8, 8.5], [-7.8, 12.5], [7.8, 0.5], [7.8, 4.5], [7.8, 8.5], [7.8, 12.5], [-4, 14], [0, 14], [4, 14], [-2, 17.5], [2, 17.5]] as [number, number][],
  chandeliers: [[-5, 6.5], [5, 6.5], [0, 12.6]] as [number, number][],
  pipeY: 6.1, pipes: [3.0, 10.0],
};

// Where the band and what's theirs stand, by room: on the big stage as they always did; in the pub
// closer together on the smaller deck (the same people and instruments, real sizes). x, z on the
// deck; the riser [x, z, width, depth]; the players' cables run past `cableZ` to `cableEnd`.
// (venue.ts builds them there; director.ts's crews film the people there)
type XZ = [number, number];
export interface BandLayout { riser: [number, number, number, number]; kit: XZ; mic: XZ; guitar: XZ; bass: XZ; keys: XZ; cableZ: number; cableEnd: XZ; without?: ('drums' | 'guitar' | 'bass' | 'keys')[] }
export const LAYOUT: Record<'hall' | 'pub', BandLayout> = {
  hall: { riser: [0, -2.6, 3.4, 2.6], kit: [0, -2.4], mic: [0, 2.0], guitar: [-3.6, 1.2], bass: [3.6, 1.2], keys: [-4.6, -1.6], cableZ: -1.4, cableEnd: [0.8, -1.9] },
  pub: { riser: [0, -0.35, 2.8, 2.2], kit: [0, -0.15], mic: [0, 2.7], guitar: [-2.5, 2.1], bass: [2.5, 2.1], keys: [-3.15, -0.8], cableZ: 0.9, cableEnd: [1.7, -0.6] },
};

// The band on a stage of your own, `w` by `d` metres round its middle: the drums at the back, the
// singer in front with room for the wedge, the guitar and the bass either side of them, the keys
// behind the guitar. Who has no room stays at home: on a 4 x 3 m corner it's the singer and a guitar.
export function bandOn(w: number, d: number): BandLayout {
  const half = w / 2, back = -d / 2, front = d / 2, without: NonNullable<BandLayout['without']> = [];
  const drums = w >= 4.5 && d >= 3.9, riserZ = back + 1.2, mic = Math.min(front - 1.75, drums ? riserZ + 3.6 : back + 2.6);
  // (the two beside the singer: their amps 1.6 m behind them and 0.6 m further out, all on the stage)
  const x = Math.min(half - 1.05, drums ? 3.2 : 2.2), z = Math.max(back + 1.95, mic - 0.6);
  if (!drums) without.push('drums');
  if (x < 0.9) without.push('guitar');
  if (w < 5.5) without.push('bass');
  // (the keys between the riser and the guitar's amp, behind the guitar)
  const keysX = 2.25, keysZ = Math.max(back + 0.8, Math.min(riserZ, z - 1.85));
  if (!drums || x < 2.7 || d < 5) without.push('keys');
  return { riser: [0, riserZ, 2.8, 2.2], kit: [0, riserZ + 0.2], mic: [0, mic], guitar: [-x, z], bass: [x, z], keys: [-keysX, keysZ],
    cableZ: drums ? riserZ + 1.3 : back + 0.5, cableEnd: [drums ? 1.65 : 0.3, drums ? riserZ + 0.5 : back + 0.35], ...(without.length ? { without } : {}) };
}
