// @vitest-environment happy-dom
// R37-13: whether the graphics are software is read from the 3D stage's own context; no throwaway
// WebGL context (about a second on SwiftShader / llvmpipe, on the first visit's main thread)
import { afterEach, describe, expect, it, vi } from 'vitest';

const ctx = (name: string) => ({ getExtension: (e: string) => (e === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 1 } : null), getParameter: () => name, RENDERER: 2 }) as unknown as WebGL2RenderingContext;
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

describe('the graphics\' name', () => {
  it('from the renderer that exists: no canvas made to ask', async () => {
    vi.resetModules();
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    const g = await import('./gpu');
    g.rendererIs(ctx('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)'));
    expect(g.softwareGL()).toBe(true);
    expect(g.draws3dFast()).toBe(false);
    expect(spy).not.toHaveBeenCalled();
  });
  it('a real graphics chip: fast, not software', async () => {
    vi.resetModules();
    const g = await import('./gpu');
    g.rendererIs(ctx('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)'));
    expect([g.softwareGL(), g.draws3dFast()]).toEqual([false, true]);
  });
  it('without one: asked once a page, by a context of its own', async () => {
    vi.resetModules();
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    const g = await import('./gpu');
    g.softwareGL(); g.softwareGL(); g.draws3dFast();
    expect(spy.mock.calls.filter((c) => String(c[0]) === 'webgl2').length).toBeLessThanOrEqual(1);
  });
});

// R52-2: weak chips that draw 3D but take the computer with them start new shows in 2D too (a hint,
// never a lock), and what the 3D stage measured here counts for the next start
describe('weak graphics (R52-2)', () => {
  const ctxWith = (name: string, maxTex = 16384) => ({ getExtension: (e: string) => (e === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 1 } : null),
    getParameter: (p: number) => (p === 0x0d33 ? maxTex : name), RENDERER: 2, MAX_TEXTURE_SIZE: 0x0d33 }) as unknown as WebGL2RenderingContext;
  it('a Pi, cheap tablets, old Intel: weak; ordinary chips: not', async () => {
    const { weakName } = await import('./gpu');
    for (const n of ['V3D 4.2', 'ANGLE (Broadcom, V3D 4.2, OpenGL ES 3.1)', 'VideoCore IV HW', 'Mali-400 MP', 'Mali-450 MP', 'Mali-T720', 'Mali-T760', 'Mali-G52', 'Mali-G31',
      'Adreno (TM) 306', 'Adreno (TM) 506', 'Adreno (TM) 610', 'PowerVR Rogue GE8320', 'Intel(R) HD Graphics 4000', 'ANGLE (Intel, Intel(R) HD Graphics 3000 Direct3D11 vs_5_0 ps_5_0, D3D11)',
      'Mesa DRI Intel(R) HD Graphics (BYT)', 'Intel(R) HD Graphics', 'Intel(R) HD Graphics 500', 'Mesa DRI Intel(R) Ivybridge Mobile', 'Intel GMA 950',
      // (R63-9: the usual school Chromebooks)
      'Mesa Intel(R) UHD Graphics 600 (GLK 2)', 'Mesa Intel(R) UHD Graphics 605 (GLK 3)', 'ANGLE (Intel, Mesa Intel(R) UHD Graphics (JSL), OpenGL ES 3.2)', 'Mali-G72', 'ANGLE (ARM, Mali-G72 MP3, OpenGL ES 3.2)', 'Mali-G76', 'PowerVR Rogue GX6250'])
      expect(weakName(n), n).toBe(true);
    for (const n of ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)', 'Intel(R) HD Graphics 620', 'Intel(R) UHD Graphics 630', 'Intel(R) Iris(R) Xe Graphics', 'Apple M1', 'Mali-G78', 'Mali-G610',
      'Adreno (TM) 650', 'AMD Radeon RX 6600', 'ANGLE (Intel, Intel(R) HD Graphics 5500 Direct3D11)', 'Intel(R) UHD Graphics 620', 'Intel(R) UHD Graphics 770', 'Mali-G710'])
      expect(weakName(n), n).toBe(false);
  });
  it('a weak name, or a chip from long ago (textures under 4096), starts in 2D', async () => {
    vi.resetModules();
    let g = await import('./gpu');
    g.rendererIs(ctxWith('Mali-G52 MC2'));
    expect([g.softwareGL(), g.draws3dFast()]).toEqual([false, false]);
    vi.resetModules();
    g = await import('./gpu');
    g.rendererIs(ctxWith('Some Chip 9000', 2048));
    expect(g.draws3dFast()).toBe(false);
  });
  it('said outright still wins: luxdmx.seq.gl "fast" on a weak chip is fast', async () => {
    vi.resetModules();
    localStorage.setItem('luxdmx.seq.gl', JSON.stringify({ v: 1, data: 'fast' }));
    const g = await import('./gpu');
    g.rendererIs(ctxWith('V3D 4.2'));
    expect(g.draws3dFast()).toBe(true);
  });
  it('the 3D stage\'s own frames: slow ones make the next start 2D, quick ones 3D; one judgement a page', async () => {
    vi.resetModules();
    let g = await import('./gpu');
    for (let n = 1; n <= 100; n++) g.frameTook(n, n < 20 ? 20 : 140);      // (under 10 frames a second, the first ones not counted)
    expect(localStorage.getItem('luxdmx.seq.glseen')).toBe(JSON.stringify({ v: 1, data: 'slow' }));
    vi.resetModules();
    g = await import('./gpu');
    g.rendererIs(ctxWith('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060)'));
    expect(g.draws3dFast()).toBe(false);                                     // (measured slow here: that counts first)
    g.forgetGpu();
    for (let n = 1; n <= 100; n++) g.frameTook(n, 16);
    expect(localStorage.getItem('luxdmx.seq.glseen')).toBe(JSON.stringify({ v: 1, data: 'fast' }));
    for (let n = 1; n <= 100; n++) g.frameTook(n, 500);                      // (judged once a page)
    expect(localStorage.getItem('luxdmx.seq.glseen')).toBe(JSON.stringify({ v: 1, data: 'fast' }));
    expect(g.draws3dFast()).toBe(true);
  });
  it('in between (40-100 ms): nothing remembered', async () => {
    vi.resetModules();
    const g = await import('./gpu');
    for (let n = 1; n <= 100; n++) g.frameTook(n, 60);
    expect(localStorage.getItem('luxdmx.seq.glseen')).toBeNull();
  });
});
