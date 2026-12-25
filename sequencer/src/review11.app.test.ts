// @vitest-environment happy-dom
// What review 11 ran into: a rehearsal jump firing confetti, Back leaving the house dark, a first
// dance gone after a bar, the dress rehearsal starting at the cue just recorded.
import { describe, expect, it, vi } from 'vitest';
import { freshApp } from './app.harness';

const manual = { mode: 'manual' };
async function theatre() {
  const { app } = await freshApp();
  const s = app.show;
  s.fixtures.push(
    { id: 'a', name: 'Stage', typeId: 'gen-dimmer', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 },
    { id: 'h', name: 'House', typeId: 'gen-dimmer', mode: '', universe: 0, address: 2, x: 0.5, y: 0.9 },
    { id: 'cf', name: 'Confetti', typeId: 'gen-confetti', mode: '', universe: 0, address: 11, x: 0.5, y: 0.1 } as never);
  s.cueLists.push(
    { id: 'H', name: 'House lights', end: 'stop', cues: [{ id: 'h1', name: 'House full', values: { h: { intensity: 1 } }, fade: 0, advance: manual }] },
    { id: 'M', name: 'Confetti', end: 'stop', cues: [{ id: 'm1', name: 'Shot', values: { cf: { confetti: 1 } }, fade: 0, advance: manual }] },
    { id: 'P', name: 'The play', end: 'stop', play: true, cues: [
      { id: 'p0', name: 'Preset', values: { a: { intensity: 0.2 } }, fade: 0, advance: manual, actions: [{ do: 'start', list: 'H' }] },
      { id: 'p1', name: 'Curtain up', values: { a: { intensity: 1 } }, fade: 0, advance: manual, actions: [{ do: 'release', list: 'H' }] },
      { id: 'p2', name: 'Finale', values: { a: { intensity: 1 } }, fade: 0, advance: manual, actions: [{ do: 'start', list: 'M' }] },
    ] } as never);
  app.goList = 'P'; app.currentList = 'P';
  return app;
}
const running = (app: Awaited<ReturnType<typeof theatre>>, id: string) => { const s = app.engine.status(id); return s.running && !s.releasing; };

describe('a jump by hand is for getting there', () => {
  it('jumping to Finale: its look, no confetti; GO into it does fire', async () => {
    const app = await theatre();
    app.jump('P', 2);
    expect(app.engine.status('P').index).toBe(2);
    expect(running(app, 'M')).toBe(false);
    app.jump('P', 1);
    app.go('P');
    expect(running(app, 'M')).toBe(true);
  });
  it('Back to the Preset brings the house lights up again, as a jump does', async () => {
    const app = await theatre();
    app.go('P');                                // Preset: house up
    expect(running(app, 'H')).toBe(true);
    (app as unknown as { lastGo: { at: number } }).lastGo.at = -1e9;
    app.go('P');                                // Curtain up: house out
    expect(running(app, 'H')).toBe(false);
    app.back('P');
    expect(app.engine.status('P').index).toBe(0);
    expect(running(app, 'H')).toBe(true);
  });
});

describe('Auto GO and a look picked by hand', () => {
  it('waits on it until GO', async () => {
    const app = await theatre();
    app.autoGo = 1;
    app.go('P');
    app.jump('P', 1);
    expect(app.autoHeld).toBe(true);
    (app as unknown as { lastGo: { at: number } }).lastGo.at = -1e9;
    app.go('P');
    expect(app.autoHeld).toBe(false);
  });
});

describe('Record in a play that is not running', () => {
  it('the GO bar is told the play was parked by Record', async () => {
    const app = await theatre();
    app.selected = ['a']; app.set({ intensity: 0.5 });
    app.cueSel = ['p1'];
    expect(app.record('P')).toBe(true);
    expect(app.parkedBy).toBe('P');
    app.jump('P', 0);
    expect(app.parkedBy).toBeNull();
  });
});

describe('a show opened from a file', () => {
  // (since R34-8 only when asked: Keep in My fixtures, offered in a warning after the open)
  it('brings its own fixture types into My fixtures when asked', async () => {
    const { app } = await freshApp();
    const store = await import('./store/shows');
    const saved: string[] = [];
    vi.spyOn(store, 'saveMyType').mockImplementation(async (x) => { saved.push(x.id); });
    const t = { id: 'user:strip10', source: 'user', manufacturer: 'Me', model: 'Strip Bar 10', modes: [{ name: '3 ch', channels: [{ attr: 'red' }, { attr: 'green' }, { attr: 'blue' }] }] };
    const show = JSON.parse(JSON.stringify(app.show));
    show.meta.name = 'From the other laptop';
    delete show.meta.id;                       // (another show: not this one with another name)
    show.fixtureTypes = [t];
    show.fixtures = [{ id: 'x', name: 'Bar', typeId: t.id, mode: '3 ch', universe: 0, address: 1, x: 0.5, y: 0.5 }];
    await app.importShow(new File([JSON.stringify(show)], 'other.luxdmx.json', { type: 'application/json' }));
    expect(saved).toEqual([]);
    expect(app.typesOffer.types.map((x: { id: string }) => x.id)).toEqual(['user:strip10']);
    await app.keepFileTypes();
    expect(saved).toEqual(['user:strip10']);
  });
});

describe('a light replaced by another kind', () => {
  it('gets that kind\'s name: a PAR become a flame projector is Flame 1, not PAR 4; a PAR for a PAR keeps its name', async () => {
    const { app } = await freshApp();
    app.show.fixtures.push({ id: 'p4', name: 'PAR 4', typeId: 'gen-rgb', mode: '', universe: 0, address: 10, x: 0.5, y: 0.5 } as never);
    app.show.fixtures.push({ id: 'p5', name: 'PAR 5', typeId: 'gen-rgb', mode: '', universe: 0, address: 13, x: 0.6, y: 0.5 } as never);
    app.replaceLight('p4', app.types.get('gen-flame'), '', 10);
    expect(app.show.fixtures.find((f: { id: string }) => f.id === 'p4').name).toBe('Flame 1');
    app.replaceLight('p5', app.types.get('gen-rgbw'), '', 13);
    expect(app.show.fixtures.find((f: { id: string }) => f.id === 'p5').name).toBe('PAR 5');
  });
});
