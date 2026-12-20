// Can this computer draw the 3D stage at speed? A software renderer (SwiftShader, llvmpipe: an old
// laptop with no graphics driver, a VM) drew it at 1 frame a second, the output went to 1 a second
// with it and GO took a second. A first show then starts in 2D (the 3D button is right there).
// `luxdmx.seq.gl` ("fast" / "slow") says it outright: for the tests, and for whoever knows better.
import { GL_SAID } from '../store/kept';
let known: boolean | undefined;
export function draws3dFast(): boolean {
  if (known !== undefined) return known;
  const said = GL_SAID.get();
  if (said) return (known = said === 'fast');
  try {
    const c = document.createElement('canvas');
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null;
    if (!gl) return (known = false);
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return (known = !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name));
  } catch { return (known = true); }
}
