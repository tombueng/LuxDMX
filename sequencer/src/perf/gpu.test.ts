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
