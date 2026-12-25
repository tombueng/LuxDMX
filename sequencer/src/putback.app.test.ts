// @vitest-environment happy-dom
// A wrong press on Live: the stage goes back to how it was before it, whatever the press was.
import { describe, expect, it } from 'vitest';
import { freshApp } from './app.harness';

async function rig() {
  const { app } = await freshApp(), { buildDemo } = await import('./content/demo');
  app.replaceShow(buildDemo()); app.show.settings.backTime = 0.5; app.checkpoint();   // (half a second, as before R36-2: out() waits 0.7 s)
  const [a, b] = app.show.fixtures.filter((f: { id: string }) => app.caps(f.id).color && app.caps(f.id).intensity).map((f: { id: string }) => f.id);
  const on = (r: number, g: number, bl: number) => ({ intensity: 1, color: { r, g, b: bl } });
  const l = app.newList('Moods');
  const cue = (id: string, values: object) => ({ id, name: id, values, fade: 0, advance: { mode: 'manual' } });
  l.cues.push(cue('red', { [a]: on(1, 0, 0) }), cue('blue', { [b]: on(0, 0, 1) }), cue('green', { [a]: on(0, 1, 0), [b]: on(0, 1, 0) }));
  app.checkpoint();
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const out = async () => { await wait(700); app.frame(); const look = app.engine.tick().look; return [a, b].map((id) => { const x = look[id]; return !x || (x.intensity ?? 0) < 0.01 ? 'off' : [x.color.r, x.color.g, x.color.b].map(Math.round).join(''); }).join(' '); };
  const tap = (c: string) => app.fireWidget({ id: 'w', type: 'cue', list: l.id, cue: c }, true);
  return { app, l: l.id, out, tap };
}

describe('back as it was before', () => {
  it('a wrong look: the two looks that were on together come back, then step by step', async () => {
    const { app, out, tap } = await rig();
    expect(app.canPutBack).toBe(false);
    tap('red'); tap('blue');
    const both = await out();
    tap('green'); const wrong = await out();
    expect(wrong).not.toBe(both);
    app.putBack(); expect(await out()).toBe(both);
    app.putBack(); expect((await out()).split(' ')[1]).not.toBe('001');
  }, 60000);
  it('Release all, blackout, an effect and the master: each put right with one press; Ctrl+Z has nothing to do with it', async () => {
    const { app, l, out, tap } = await rig();
    tap('green'); const was = await out(), show = JSON.stringify(app.show);
    app.autoGo = 4; app.releaseAll(); expect(app.autoGo).toBe(0);
    app.putBack(); expect(await out()).toBe(was); expect(app.autoGo).toBe(4); app.autoGo = 0;
    app.fireWidget({ id: 'x', type: 'special', do: 'blackout' }, true); expect(app.blackout).toBe(true);
    app.putBack(); expect(app.blackout).toBe(false);
    const fx = app.show.effects.find((e: { id: string }) => !app.firesMachines(e)).id;
    app.toggleEffect(fx); expect(app.engine.liveEffects()).toContain(fx);
    app.putBack(); await out(); expect(app.engine.liveEffects()).not.toContain(fx);
    expect(app.engine.status(l)).toMatchObject({ running: true, releasing: false, cue: 'green' });
    expect(JSON.stringify(app.show)).toBe(show);
  }, 60000);
  it('an effect on flames, confetti or sparks never starts again from it', async () => {
    const { app, tap } = await rig();
    const jet = app.show.fixtures.find((f: { id: string }) => app.isMachineFx(f.id));
    expect(jet).toBeTruthy();
    const fx = { ...JSON.parse(JSON.stringify(app.show.effects[0])), id: 'jets', name: 'Jets', group: undefined, fixtures: [jet.id] };
    app.show.effects.push(fx); app.checkpoint();
    app.engine.startEffect('jets'); tap('red');
    app.stopAllEffects(); app.putBack();
    expect(app.engine.status(app.show.cueLists.at(-1).id).cue).toBe('red');
    expect(app.engine.liveEffects()).toEqual([]);
  }, 60000);
  it('another show: nothing of the old one to go back to', async () => {
    const { app, tap } = await rig();
    tap('red'); expect(app.canPutBack).toBe(true);
    app.replaceShow(JSON.parse(JSON.stringify(app.show))); expect(app.canPutBack).toBe(false);
  }, 60000);
});
