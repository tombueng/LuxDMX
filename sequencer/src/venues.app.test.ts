// @vitest-environment happy-dom
// Venues: the same show on another rig. Saved from the patch as it is, one pick per night.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { mendShow } from './model/mend';
import { emptyShow } from './model/format';

describe('venues', () => {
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
