// @vitest-environment happy-dom
// A stage nobody plays on (a play, a service, a premiere): the hall without the band, its drum kit
// and backline, an audience standing calmly (no flags, nobody on shoulders, no phones or fists in
// the air), and the banners showing the show's name. The templates for those ask for it.
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildVenue, type Venue } from './venue';
import { buildCrowd } from './crowd';
import { TEMPLATES } from '../content/templates';
import { upgrade } from '../model/format';

const meshes = (g: THREE.Object3D) => { let n = 0; g.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; }); return n; };

describe('a stage without the band', () => {
  it('has no band, no drum mics, no strummers, and fewer things on it; the band\'s stage has them', () => {
    const band = buildVenue({ room: 'hall', crowd: 30 }) as Venue, none = buildVenue({ room: 'hall', crowd: 30, act: 'none' }) as Venue;
    expect(band.band.length).toBeGreaterThan(3);
    expect(none.band).toEqual([]);
    expect(none.drumMics).toEqual([]);
    expect(none.strummers).toEqual([]);
    expect(none.mics).toEqual([]);
    expect(meshes(none.group)).toBeLessThan(meshes(band.group));
  }, 60_000);   // (two whole halls built)
  it('puts the name it is given on the banners and the screens', () => {
    const v = buildVenue({ room: 'hall', crowd: 30, act: 'none', band: 'Sunday service' }) as Venue;
    const info = v.bandInfo();
    expect(info.name).toBe('Sunday service');
    expect(info.surfaces.find((s) => s.what === 'screens')?.shows).toBe('SUNDAY SERVICE');
  }, 60_000);
  it('a calm audience: nobody with a phone, a fist or a hand in the air', () => {
    const area = { z0: 2, z1: 12, spread: () => 6, keepOut: () => false, flags: 0, riders: 0 };
    const calm = buildCrowd(200, { ...area, calm: true }), wild = buildCrowd(200, area);
    const lifted = (c: ReturnType<typeof buildCrowd>) => c.fans.filter((f) => [f.arms.L, f.arms.R].some((a) => ['up', 'wave', 'fist', 'phone'].includes(a))).length;
    expect(lifted(calm)).toBe(0);
    expect(lifted(wild)).toBeGreaterThan(40);
  });
});

describe('the templates nobody plays in', () => {
  it('theatre, church and cinema ask for a stage without the band; they and the bar are in their own rooms', () => {
    const of = (name: string) => TEMPLATES.find((t) => t.name === name)!.build().settings.stage3d;
    for (const n of ['Theatre', 'Church', 'Cinema']) expect(of(n)?.act, n).toBe('none');
    expect(of('Bar')?.room).toBe('bar');
    expect(of('Cinema')?.room).toBe('cinema');
    expect(of('Theatre')?.room).toBe('theatre');
    expect(of('Church')?.room).toBe('church');
    expect(of('Band')?.act).toBeUndefined();
  });
  it('the file: an act it doesn\'t know is left out', () => {
    const s = upgrade({ format: 'luxdmx-show', version: '1.2.0', name: 'x', settings: { bpm: 120, stage3d: { act: 'ghosts', room: 'hall' } } });
    expect(s.settings.stage3d).toEqual({ room: 'hall' });
    const t = upgrade({ format: 'luxdmx-show', version: '1.2.0', name: 'x', settings: { bpm: 120, stage3d: { act: 'none' } } });
    expect(t.settings.stage3d?.act).toBe('none');
  });
});

describe('your own stage for a show nobody plays in', () => {
  it('a service on your stage gets a calm audience (no phones, no fists, nobody on shoulders); a gig a lively one', async () => {
    const { customRoom } = await import('./geometry');
    const custom = customRoom({ w: 12, d: 8, trussY: 7, trusses: 3, riser: true });
    const lifted = (v: ReturnType<typeof buildVenue>) => v.crowd!.fans.filter((f) => [f.arms.L, f.arms.R].some((a) => ['up', 'wave', 'fist', 'phone'].includes(a))).length;
    const calm = buildVenue({ room: 'custom', custom, crowd: 120, act: 'none' }), wild = buildVenue({ room: 'custom', custom, crowd: 120 });
    expect(lifted(calm)).toBe(0);
    expect(lifted(wild)).toBeGreaterThan(20);
  }, 60_000);
});

describe('your own stage for a DJ (review 26)', () => {
  it('the DJ at the booth in the middle, no band, the booth with the show\'s name, a lively crowd', async () => {
    const { customRoom, boothOn } = await import('./geometry');
    const custom = customRoom({ w: 6, d: 4, trussY: 3.5, trusses: 2, riser: true });
    const dj = buildVenue({ room: 'custom', custom, crowd: 60, act: 'dj', band: 'Saturday' }), band = buildVenue({ room: 'custom', custom, crowd: 60 });
    expect(dj.dj).toBeDefined();
    expect(dj.band ?? []).toEqual([]);
    expect(band.band!.length).toBeGreaterThan(0);
    expect(band.dj).toBeUndefined();
    expect(dj.bandInfo().surfaces.map((s) => s.what)).toEqual(['booth']);
    const at = boothOn(custom);
    expect(at.booth.y).toBeGreaterThan(0);                                   // on the deck
    expect(Math.abs(at.booth.z) < custom.D / 2).toBe(true);
    const lifted = dj.crowd!.fans.filter((f) => [f.arms.L, f.arms.R].some((a) => ['up', 'wave', 'fist', 'phone'].includes(a))).length;
    expect(lifted).toBeGreaterThan(5);
  }, 60_000);
});
