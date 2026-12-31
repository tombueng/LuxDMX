// Review 57's rig (review57/rig.ts): a show programmed on the designer's lights, before the rental
// company swapped them. Used by e2e/rental-swap.spec.ts and src/rental-swap.app.test.ts.
const R = (from: number, to: number, label: string, extra: Record<string, unknown> = {}) => ({ from, to, label, ...extra });
const ch = (name: string, attr: string, extra: Record<string, unknown> = {}) => ({ name, attr, ...extra });

// the designer's spot: 8-bit, 540/270, wheel and gobos in this order
export const SPOT_A = {
  id: 'user-acme-spot575', manufacturer: 'Acme', model: 'Spot 575', source: 'user',
  physical: { panDeg: 540, tiltDeg: 270 },
  modes: [{ name: '11ch', channels: [
    ch('Pan', 'pan', { default: 128 }), ch('Tilt', 'tilt', { default: 128 }), ch('Speed', 'speed'),
    ch('Colour', 'colorWheel', { ranges: [R(0, 9, 'Open', { kind: 'open', color: '#ffffff' }), R(10, 19, 'Red', { kind: 'slot', color: '#ff0000' }), R(20, 29, 'Blue', { kind: 'slot', color: '#0000ff' }), R(30, 39, 'Green', { kind: 'slot', color: '#00ff00' }), R(40, 49, 'Yellow', { kind: 'slot', color: '#ffff00' }), R(50, 59, 'Magenta', { kind: 'slot', color: '#ff00ff' }), R(60, 69, 'Cyan', { kind: 'slot', color: '#00ffff' }), R(70, 79, 'Orange', { kind: 'slot', color: '#ff8000' })] }),
    ch('Gobo', 'gobo', { ranges: [R(0, 9, 'Open', { kind: 'open' }), R(10, 19, 'Dots', { kind: 'slot' }), R(20, 29, 'Star', { kind: 'slot' }), R(30, 39, 'Ring', { kind: 'slot' }), R(40, 49, 'Triangle', { kind: 'slot' }), R(50, 59, 'Breakup', { kind: 'slot' })] }),
    ch('Gobo rotation', 'goboRotation'), ch('Prism', 'prism'),
    ch('Shutter', 'shutter', { ranges: [R(0, 19, 'Closed', { kind: 'closed' }), R(20, 24, 'Open', { kind: 'open' }), R(25, 250, 'Strobe', { kind: 'strobe' }), R(251, 255, 'Open', { kind: 'open' })] }),
    ch('Dimmer', 'intensity'), ch('Focus', 'focus'), ch('Control', 'control'),
  ] }],
};
// the rental spot: 16-bit, 630/265, another wheel order (no magenta, no orange), other gobos
export const SPOT_B = {
  id: 'user-other-spot630', manufacturer: 'Other', model: 'Spot 630', source: 'user',
  physical: { panDeg: 630, tiltDeg: 265 },
  modes: [{ name: '16ch', channels: [
    ch('Dimmer', 'intensity'),
    ch('Shutter', 'shutter', { ranges: [R(0, 31, 'Closed', { kind: 'closed' }), R(32, 63, 'Open', { kind: 'open' }), R(64, 95, 'Strobe', { kind: 'strobe' }), R(96, 255, 'Open', { kind: 'open' })] }),
    ch('Pan', 'pan', { default: 128 }), ch('Pan fine', 'pan', { fine: true }), ch('Tilt', 'tilt', { default: 128 }), ch('Tilt fine', 'tilt', { fine: true }), ch('Speed', 'speed'),
    ch('Colour', 'colorWheel', { ranges: [R(0, 7, 'Open', { kind: 'open', color: '#ffffff' }), R(8, 15, 'Yellow', { kind: 'slot', color: '#ffff00' }), R(16, 23, 'Cyan', { kind: 'slot', color: '#00ffff' }), R(24, 31, 'Red', { kind: 'slot', color: '#ff0000' }), R(32, 39, 'Green', { kind: 'slot', color: '#00ff00' }), R(40, 47, 'Blue', { kind: 'slot', color: '#0000ff' }), R(48, 55, 'UV', { kind: 'slot', color: '#8000ff' }), R(56, 63, 'CTO', { kind: 'slot', color: '#ffb070' })] }),
    ch('Gobo', 'gobo', { ranges: [R(0, 7, 'Open', { kind: 'open' }), R(8, 15, 'Star', { kind: 'slot' }), R(16, 23, 'Breakup', { kind: 'slot' }), R(24, 31, 'Dots', { kind: 'slot' }), R(32, 39, 'Cone', { kind: 'slot' }), R(40, 47, 'Flower', { kind: 'slot' }), R(48, 55, 'Ring', { kind: 'slot' })] }),
    ch('Gobo rotation', 'goboRotation'), ch('Prism', 'prism'), ch('Focus', 'focus'), ch('Zoom', 'zoom'), ch('Frost', 'frost'), ch('Control', 'control'), ch('Reserved', 'raw'),
  ] }],
};
// the PAR: the show was programmed in 4ch; the rental ones come in 8ch. The 4ch mode in the
// file has a channel order bug (the real light is Dimmer, R, G, B; the file says R, G, B, Dimmer)
export const PAR = {
  id: 'user-acme-par', manufacturer: 'Acme', model: 'Par 18', source: 'user',
  modes: [
    { name: '4ch', channels: [ch('Red', 'red'), ch('Green', 'green'), ch('Blue', 'blue'), ch('Dimmer', 'intensity')] },
    { name: '8ch', channels: [ch('Dimmer', 'intensity'), ch('Red', 'red'), ch('Green', 'green'), ch('Blue', 'blue'), ch('White', 'white'), ch('Strobe', 'strobe'), ch('Mode', 'control'), ch('Program speed', 'raw')] },
  ],
};

export function buildShow(nCues = 60) {
  const fixtures: any[] = [];
  for (let i = 0; i < 8; i++) fixtures.push({ id: `p${i + 1}`, name: `PAR ${i + 1}`, typeId: PAR.id, mode: '4ch', universe: 0, address: 1 + i * 4, x: 0.1 + i * 0.11, y: 0.8, num: i + 1 });
  for (let i = 0; i < 8; i++) fixtures.push({ id: `s${i + 1}`, name: `Spot ${i + 1}`, typeId: SPOT_A.id, mode: '11ch', universe: 0, address: 33 + i * 11, x: 0.1 + i * 0.11, y: 0.3, num: 11 + i });
  const spots = fixtures.filter((f) => f.id.startsWith('s')).map((f) => f.id), pars = fixtures.filter((f) => f.id.startsWith('p')).map((f) => f.id);
  const groups = [
    { id: 'gS', name: 'Spots', fixtures: spots, num: 1 },
    { id: 'gP', name: 'PARs', fixtures: pars, num: 2 },
    { id: 'gSL', name: 'Spots left', fixtures: spots.slice(0, 4), num: 3 },
    { id: 'gSR', name: 'Spots right', fixtures: spots.slice(4), num: 4 },
  ];
  const per = (f: (i: number) => Record<string, unknown>) => Object.fromEntries(spots.map((id, i) => [id, f(i)]));
  const presets = [
    { id: 'pCenter', name: 'Center', kind: 'position', values: { pan: 0.5, tilt: 0.65 } },
    { id: 'pAud', name: 'Audience', kind: 'position', values: {}, perFixture: per((i) => ({ pan: +(0.35 + i * 0.04).toFixed(3), tilt: 0.8 })) },
    { id: 'pDrum', name: 'Drums', kind: 'position', values: {}, perFixture: per((i) => ({ pan: +(0.58 + (i % 4) * 0.02).toFixed(3), tilt: 0.56 })) },
    { id: 'pFarL', name: 'Far left', kind: 'position', values: { pan: 0.12, tilt: 0.6 } },
    { id: 'cRed', name: 'Red', kind: 'color', values: { color: { r: 1, g: 0, b: 0 } } },
    { id: 'cBlue', name: 'Blue', kind: 'color', values: { color: { r: 0, g: 0, b: 1 } } },
    { id: 'cMag', name: 'Magenta', kind: 'color', values: { color: { r: 1, g: 0, b: 1 } } },
    { id: 'cOra', name: 'Orange', kind: 'color', values: { color: { r: 1, g: 0.5, b: 0 } } },
    // a gobo preset: Star on the designer's spot (slot 2 of 6 = 0.4)
    { id: 'bStar', name: 'Star', kind: 'beam', values: { gobo: 0.4 } },
  ];
  const effects = [
    { id: 'eCircle', name: 'Spots circle', kind: 'circle', group: 'gS', params: { size: 0.2, speed: 4 } },
    { id: 'eSweep', name: 'Spots sweep', kind: 'pan', group: 'gS', params: { size: 0.3, speed: 8 } },
    { id: 'eChase', name: 'PAR chase', kind: 'chase', group: 'gP', params: { speed: 2 } },
  ];
  const posRefs = ['pCenter', 'pAud', 'pDrum', 'pFarL'];
  const colRefs = ['cRed', 'cBlue', 'cMag', 'cOra'];
  const hardCols = [{ r: 0, g: 1, b: 0 }, { r: 1, g: 1, b: 0 }, { r: 0, g: 1, b: 1 }, { r: 1, g: 0, b: 1 }, { r: 1, g: 0.5, b: 0 }];
  const gobos = [0, 0.2, 0.4, 0.6, 0.8, 1];    // Open, Dots, Star, Ring, Triangle, Breakup on the designer's spot
  const parCols = [{ r: 1, g: 0, b: 0 }, { r: 0, g: 0, b: 1 }, { r: 1, g: 1, b: 1 }, { r: 1, g: 0.4, b: 0 }, { r: 0.6, g: 0, b: 1 }];
  const cues: any[] = [];
  for (let n = 1; n <= nCues; n++) {
    const values: Record<string, any> = {};
    spots.forEach((id, i) => {
      const v: any = { intensity: 0.8 };
      if (n % 3 === 0) { v.pan = +(0.3 + ((n + i) % 8) * 0.05).toFixed(3); v.tilt = +(0.55 + (i % 3) * 0.05).toFixed(3); }
      else v.pan = v.tilt = { preset: posRefs[n % 4] };
      v.color = n % 2 ? { preset: colRefs[n % 4] } : hardCols[n % 5];
      if (n % 4 === 1) v.gobo = { preset: 'bStar' }; else v.gobo = gobos[n % 6];
      if (n % 10 === 0) v.raw = { 10: 200 };      // the Control channel by number (a lamp macro the designer used)
      values[id] = v;
    });
    pars.forEach((id, i) => { values[id] = { intensity: 0.7, color: parCols[(n + i) % 5] }; });
    cues.push({ id: `c${n}`, name: `Cue ${n}`, values, fade: 0, advance: { mode: 'manual' }, ...(n % 6 === 0 ? { effects: ['eCircle'] } : {}), ...(n % 9 === 0 ? { effects: ['eChase'] } : {}) });
  }
  const pages = [{ id: 'pg1', name: 'Busk', widgets: [
    { id: 'w1', type: 'preset', preset: 'pAud', group: 'gS' },
    { id: 'w2', type: 'preset', preset: 'cMag', group: 'gS' },
    { id: 'w3', type: 'effect', effect: 'eCircle', action: 'toggle' },
    { id: 'w4', type: 'group', group: 'gP', level: 1 },
    { id: 'w5', type: 'fader', target: 'group', ref: 'gS' },
  ] }];
  const timeline = { duration: 240, bpm: 120, items: cues.slice(0, 20).map((c, i) => ({ id: `t${i}`, at: i * 10, lane: 'list:L1', do: { do: 'goto', list: 'L1', cue: c.id } })) };
  return {
    format: 'luxdmx-show', formatVersion: '1.1.0', minReaderVersion: '1.0.0', requiredFeatures: [],
    meta: { name: 'Rental swap' },
    fixtureTypes: [SPOT_A, SPOT_B, PAR],
    fixtures, groups, presets,
    cueLists: [{ id: 'L1', name: 'Show', cues }],
    effects, pages, outputs: { devices: [] }, settings: { bpm: 120 }, extensions: {}, timeline,
  };
}
