// @vitest-environment happy-dom
// Round 32, batch B (review 32: a festival stage with guests, and a first-timer from zero). A show
// opened from the Shows list asks about the boxes like a file does; guest mode and the pinned house
// version; a guest's show fitted onto the house rig; the sun scheme; finding the box; the words.
import { describe, expect, it, vi } from 'vitest';
import { freshApp, smallShow } from './app.harness';

// (no IndexedDB here: the shows "stored" in this browser are a map the Shows list reads from)
const stored = new Map<string, string>();
vi.mock('./store/shows', async (orig) => ({ ...(await orig<typeof import('./store/shows')>()), readShow: async (id: string) => stored.get(id) }));

// what the app says, as it says it
async function said() {
  const { ui } = await import('./ui/ui.svelte');
  const out: string[] = [];
  vi.spyOn(ui, 'toast').mockImplementation(((m: string) => { out.push(m); }) as never);
  vi.spyOn(ui, 'warn').mockImplementation(((m: string) => { out.push(`WARN ${m}`); }) as never);
  return { ui, out };
}

describe('a show from the Shows list that names other boxes asks, like a file', () => {
  it('Keep my boxes: the box here stays and the show plays on it; Use the show\'s lets go of it', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.outputs.devices = [{ host: 'box' }];
    const box = app.bridges[0];
    box.close = vi.fn();
    const g = JSON.parse(app.fileText());
    g.meta.name = 'Guest DJ'; g.meta.id = 'show-guest'; g.outputs.devices = [{ host: '192.168.77.7' }];
    stored.set('sg', JSON.stringify(g));
    const { ui, out } = await said();
    const asked: string[] = [];
    vi.spyOn(ui, 'choose').mockImplementation((async (t: string) => { asked.push(t); return 'ok'; }) as never);
    await app.openShow('sg');
    expect(asked).toEqual(['The file names other boxes']);
    expect(box.close).not.toHaveBeenCalled();
    expect(app.show.meta.name).toBe('Guest DJ');
    expect(app.show.outputs.devices.map((d: { host: string }) => d.host)).toEqual(['box']);
    expect(app.bridges).toEqual([box]);
    expect(out.join('\n')).toMatch(/Opened "Guest DJ" on box \(the file's box 192\.168\.77\.7 left out\)/);
  });
  it('Use the file\'s: the box here goes', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.outputs.devices = [{ host: 'box' }];
    const box = app.bridges[0];
    box.close = vi.fn();
    const g = JSON.parse(app.fileText());
    g.meta.name = 'Guest DJ'; g.meta.id = 'show-guest'; g.outputs.devices = [{ host: '192.168.77.7' }];
    stored.set('sg', JSON.stringify(g));
    const { ui } = await said();
    vi.spyOn(ui, 'choose').mockImplementation((async () => 'other') as never);
    await app.openShow('sg');
    expect(box.close).toHaveBeenCalled();
    expect(app.bridges.map((b: { host: string }) => b.host)).toEqual(['192.168.77.7']);
  });
});

describe('R32-7 bright for the sun', () => {
  it('kept per browser, never with Dim, the class on the page', async () => {
    await freshApp();
    const { ui } = await import('./ui/ui.svelte');
    const { SUN, DIM } = await import('./store/kept');
    ui.setDim(true);
    ui.setSun(true);
    expect([ui.sun, ui.dim, SUN.get(), DIM.get()]).toEqual([true, false, true, false]);
    expect(document.documentElement.classList.contains('sun')).toBe(true);
    expect(document.documentElement.classList.contains('dim')).toBe(false);
    ui.setDim(true);
    expect([ui.sun, ui.dim, SUN.get()]).toEqual([false, true, false]);
    expect(document.documentElement.classList.contains('sun')).toBe(false);
    ui.setDim(false);
  });
});

describe('R32-11 the words and "nothing lights up"', () => {
  it('a word by its other names; every word short enough for a tooltip', async () => {
    const { WORDS, word } = await import('./content/basics');
    expect(word('universes')?.term).toBe('Universe');
    expect(word('DMX address')?.term).toBe('Address');
    expect(word('From address')?.term).toBe('Address');
    expect(word('channels')?.term).toBe('Channel');
    expect(word('nonsense')).toBeUndefined();
    for (const w of WORDS) expect(w.short.length, w.term).toBeLessThan(200);
    expect(WORDS.map((w) => w.term)).toEqual([...WORDS.map((w) => w.term)].sort((a, b) => a.localeCompare(b)));
    // (the words named in the review: all there)
    for (const t of ['DMX', 'Address', 'Universe', 'Mode', 'Channel', 'Fixture', 'Cue', 'Preset', 'Terminator']) expect(word(t), t).toBeTruthy();
  });
  it('what the app can see, each wrong one with its fix', async () => {
    const { app } = await freshApp({ output: 'blind' });
    const { darkChecks } = await import('./ui/darkCheck');
    const bad = () => darkChecks(app as never).filter((c) => !c.ok).map((c) => c.id);
    expect(bad()).toEqual(['patch', 'out']);
    smallShow(app);
    app.grandMaster = 0;
    expect(bad()).toEqual(['out', 'master']);
    darkChecks(app as never).find((c) => c.id === 'master')!.fix!.run();
    expect(app.grandMaster).toBe(1);
    app.setBlackout(true);
    expect(darkChecks(app as never).find((c) => c.id === 'master')).toMatchObject({ ok: false, text: 'Blackout is on' });
    app.setBlackout(false);
    // a box that doesn't play the lights' universe
    app.bridges[0].wants = (u: number) => u === 3;
    expect(darkChecks(app as never).find((c) => c.id === 'uni')).toMatchObject({ ok: false, text: expect.stringContaining('No box plays universe 0') });
    app.bridges[0].wants = () => true;
    // no box at all
    app.bridges[0].state = 'closed';
    expect(darkChecks(app as never).find((c) => c.id === 'box')).toMatchObject({ ok: false, fix: { label: 'Connect' } });
  });
});
