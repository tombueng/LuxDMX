// @vitest-environment happy-dom
// A reload of an armed show says it made the machines safe, and that notice stays while the resume
// says where the song was picked up (S-1: the resume's toast took the one ordinary slot and the
// safety notice was gone before anybody could read it).
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

describe('the reload made the machines safe', () => {
  it('said as a warning, still there after the resume\'s own message', async () => {
    const { app } = await freshApp();
    const { ui } = await import('./ui/ui.svelte');
    const { resumePlayback } = await import('./app/resume.svelte');
    app.show.fixtures.push({ id: 'C', name: 'Confetti', typeId: 'gen-confetti', mode: '', universe: 0, address: 1, x: 0.5, y: 0.5 } as any);
    app.checkpoint();
    expect(app.gatedMachines.length).toBeGreaterThan(0);
    app.wasArmed = true;
    resumePlayback(app as any);
    ui.toast('Picked up where it was: "Song 1" stopped at 0:02', 6000);   // (what the resume says right after)
    await Promise.resolve();
    expect(ui.said).toContain('The reload made the machines safe');
    expect(ui.said).toContain('Picked up where it was');
  });
});
