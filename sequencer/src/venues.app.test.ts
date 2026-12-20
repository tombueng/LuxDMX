// @vitest-environment happy-dom
// Venues: the same show on another rig. Saved from the patch as it is, one pick per night.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { mendShow } from './model/mend';
import { emptyShow } from './model/format';

describe('venues', () => {
  it('club (pixel bar) -> hall (house PAR) -> club again: the bar\'s cell looks and the head\'s raw channel are back (review 13)', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'b', name: 'Bar 1', typeId: 'gen-bar8', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as never);
    app.show.fixtures.push({ id: 'h', name: 'Head 1', typeId: 'gen-mover8', mode: '', universe: 0, address: 40, x: 0.5, y: 0.5 } as never);
    app.show.cueLists.push({ id: 'L', name: 'Show', end: 'stop', cues: [{ id: 'q1', name: 'Rainbow bar', fade: 0, advance: { mode: 'manual' },
      values: { b: { intensity: 1, cells: { 0: { color: { r: 1, g: 0, b: 0 } }, 7: { color: { r: 0, g: 0, b: 1 } } } }, h: { intensity: 1, raw: { 6: 200 } } } }] } as never);
    app.checkpoint();
    const club = app.saveVenue('Club');
    app.changeType('b', 'gen-drgb');           // the hall has a plain PAR where the bar hangs
    app.changeType('h', 'gen-mover16');        // and 16-bit heads
    app.saveVenue('Hall');
    const hall = app.show.venue;
    app.useVenue(club);
    // at the club the cue is programmed again (the bar's cells, the head's raw channel), then a gig at the hall
    let v = app.show.cueLists[0].cues[0].values;
    v.b.cells = { 0: { color: { r: 1, g: 0, b: 0 } }, 7: { color: { r: 0, g: 0, b: 1 } } };
    v.h.raw = { 6: 200 };
    app.checkpoint();
    app.useVenue(hall);
    app.useVenue(club);                         // back home: same bar, same heads as when the cue was made
    v = app.show.cueLists[0].cues[0].values;
    expect(app.show.fixtures.find((f: { id: string }) => f.id === 'b').typeId).toBe('gen-bar8');
    expect(Object.keys(v.b.cells ?? {})).toEqual(['0', '7']);   // the bar's own cells, as recorded
    expect(v.h.raw).toEqual({ 6: 200 });                        // the head's gobo-shake channel
  });
  it('keeps each light\'s model: back at the club the heads are the 8-channel ones again', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'h', name: 'Head 1', typeId: 'gen-mover8', mode: '', universe: 0, address: 29, x: 0.5, y: 0.5 } as never);
    const club = app.saveVenue('Club A');
    app.changeType('h', 'gen-mover16');
    const fx = () => app.show.fixtures.find((f: { id: string }) => f.id === 'h')!;
    expect(fx().typeId).toBe('gen-mover16');
    expect(app.venueChanged()).toBe(true);               // (another model is a change)
    const hall = app.saveVenue('Hall B');
    app.useVenue(club);
    expect(fx().typeId).toBe('gen-mover8');
    app.useVenue(hall);
    expect(fx().typeId).toBe('gen-mover16');
    expect(app.venueChanged()).toBe(false);
  });
  it('saves where each light is and who is not there; picking one puts them back; new lights stay', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'a', name: 'A', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.3, y: 0.5 } as never);
    app.show.fixtures.push({ id: 'b', name: 'B', typeId: 'gen-dimmer', mode: '', universe: 0, address: 2, x: 0.6, y: 0.5 } as never);
    const rex = app.saveVenue('Club Rex');
    const fx = (id: string) => app.show.fixtures.find((f: { id: string }) => f.id === id)!;
    fx('a').address = 10; fx('b').absent = true;
    const hall = app.saveVenue('Town hall');
    app.show.fixtures.push({ id: 'c', name: 'C', typeId: 'gen-dimmer', mode: '', universe: 0, address: 50, x: 0.5, y: 0.5 } as never);
    expect(app.venueChanged()).toBe(true);              // C isn't in the town hall
    expect(app.useVenue(rex)).toBe(1);                 // C came after: not at Club Rex
    expect(fx('c').absent).toBe(true);
    expect(app.venueChanged()).toBe(false);
    fx('a').address = 3;
    expect(app.venueChanged()).toBe(true);
    fx('a').address = 1;
    expect([fx('a').address, fx('b').absent, app.show.venue]).toEqual([1, undefined, rex]);
    app.useVenue(hall);
    expect([fx('a').address, fx('b').absent]).toEqual([10, true]);
    app.undo();
    expect([fx('a').address, fx('b').absent]).toEqual([1, undefined]);
    app.forgetVenue(rex);
    expect(app.show.venues!.map((v: { name: string }) => v.name)).toEqual(['Town hall']);
  });
  it('a broken venue is mended, not a crash', () => {
    const notes: string[] = [];
    const s = mendShow({ fixtures: [], groups: [], presets: [], cueLists: [], effects: [], pages: [], outputs: { devices: [] }, settings: {}, venues: [{ id: 'v', name: 'X', patch: { a: { u: 0, a: 700 }, b: { u: 1, a: 5, absent: 'yes' } } }, 7], venue: 'gone' }, notes, emptyShow()) as never as { venues: { patch: Record<string, unknown> }[]; venue?: string };
    expect(s.venues.length).toBe(1);
    expect(s.venues[0].patch).toEqual({ b: { u: 1, a: 5 } });
    expect(s.venue).toBeUndefined();
    expect(notes.length).toBeGreaterThan(0);
  });
});
