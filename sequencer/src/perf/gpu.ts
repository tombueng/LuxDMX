// Can this computer draw the 3D stage at speed? A software renderer (SwiftShader, llvmpipe: an old
// laptop with no graphics driver, a VM) drew it at 1 frame a second, the output went to 1 a second
// with it and GO took a second. A first show then starts in 2D (the 3D button is right there).
// `luxdmx.seq.gl` ("fast" / "slow") says it outright: for the tests, and for whoever knows better.
import { GL_SAID } from '../store/kept';

const SOFT = /swiftshader|llvmpipe|softpipe|software|basic render/i;
// The graphics' name, read from a context that's there anyway: the 3D stage's own renderer says it
// as it's made (R37-13: a throwaway WebGL context only to read the name took about a second on
// exactly the software renderers this is about, on the first visit's main thread). Only without
// one is a context made to ask, once a page.
let name: string | undefined;
export function rendererIs(gl: WebGLRenderingContext | WebGL2RenderingContext | null | undefined) {
  if (!gl || name !== undefined) return;
  try {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  } catch { /* asked again below, if needed */ }
}
function askedName(): string {
  if (name !== undefined) return name;
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return (name = '');
    rendererIs(gl);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch { name = name ?? '?'; }
  return name ?? '';
}
// Is WebGL drawn in software here (SwiftShader, llvmpipe)? Hundreds of people in a room cost a
// second a frame there (stage3d/rooms.ts, venue.ts). No WebGL at all: no.
export function softwareGL(): boolean { return SOFT.test(askedName()); }

let known: boolean | undefined;
export function draws3dFast(): boolean {
  if (known !== undefined) return known;
  const said = GL_SAID.get();
  if (said) return (known = said === 'fast');
  const n = askedName();
  return (known = n === '?' ? true : !!n && !SOFT.test(n));
}
