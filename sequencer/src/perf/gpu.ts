// Can this computer draw the 3D stage at speed? A software renderer (SwiftShader, llvmpipe: an old
// laptop with no graphics driver, a VM) drew it at 1 frame a second, the output went to 1 a second
// with it and GO took a second. A first show then starts in 2D (the 3D button is right there).
// `luxdmx.seq.gl` ("fast" / "slow") says it outright: for the tests, and for whoever knows better.
import { GL_SAID, GL_SEEN } from '../store/kept';

const SOFT = /swiftshader|llvmpipe|softpipe|software|basic render/i;
// Chips that draw the 3D stage, but slowly enough to take the computer with them (R52-2): a
// Raspberry Pi's (V3D, VideoCore), cheap tablets' (Mali-400/450, Mali-T6xx..T8xx, Mali-G31/G51/G52,
// older Adreno, PowerVR), Intel's older built-in ones (HD Graphics up to 4000, the Atom/Celeron ones,
// GMA), and the usual school Chromebooks' (R63-9: UHD Graphics 600/605 and the N4500's "UHD Graphics (JSL)",
// Mali-G72/G76 in MediaTek ones, PowerVR Rogue GX6250). A hint for where a new show starts, never a
// lock: the 3D button is always there, and the 3D stage draws as it does everywhere once it's on.
const WEAK = /\bV3D\b|VideoCore|Mali-[34]\d\d\b|Mali-T[678]\d\d|Mali-G(31|51|52|72|76)\b|Adreno \(TM\) ([2-4]\d\d|50\d|51\d|610)\b|PowerVR (SGX|Rogue GE8|Rogue GX6)|UHD Graphics 60[05]\b|UHD Graphics \(JSL\)|GMA \d|Ironlake|Sandybridge|Sandy Bridge|Ivybridge|Ivy Bridge|Bay ?Trail|\(BYT\)/i;
export function weakName(n: string): boolean {
  if (WEAK.test(n)) return true;
  // Intel HD Graphics: no number (the first ones, Bay Trail), 2000..4000, the Atom/Celeron 400/405/500/505
  const hd = /Intel(?:\(R\))? HD Graphics(?: (\d{3,4}))?/i.exec(n);
  if (!hd) return false;
  if (!hd[1]) return true;
  const k = +hd[1];
  return (k >= 2000 && k <= 4000) || k === 400 || k === 405 || k === 500 || k === 505;
}
// (the biggest texture a chip takes: under 4096 is a chip from long ago, a Pi 3's VideoCore IV says 2048)
let maxTex = 0;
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
    maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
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

// Where a new show (the demo, a template, My lights) starts: in 3D only where it's drawn at speed.
// Said outright wins (`luxdmx.seq.gl`); then what the 3D stage measured here before (GL_SEEN, see
// frameTook); then the chip's name: software, or one of the weak ones, starts in 2D.
let known: boolean | undefined;
export function draws3dFast(): boolean {
  if (known !== undefined) return known;
  const said = GL_SAID.get();
  if (said) return (known = said === 'fast');
  const seen = GL_SEEN.get();
  if (seen) return (known = seen === 'fast');
  const n = askedName();
  if (n === '?') return (known = true);
  return (known = !!n && !SOFT.test(n) && !weakName(n) && !(maxTex > 0 && maxTex < 4096));
}
// What the 3D stage's own frames took here (R52-2), remembered for the next start: the typical one of
// its first few dozen frames (from one frame to the next, or the drawing itself if that's more) over
// 100 ms (under 10 frames a second) is a computer that starts in 2D next time, under 40 ms one that
// starts in 3D. In between, or once judged on this page, nothing changes. Only a hint for the start:
// nothing is switched now, and the 3D button is always there.
const FRAMES_FROM = 20, FRAMES_TO = 80, SLOW_MS = 100, FAST_MS = 40;
let took: number[] = [], judged = false;
export function frameTook(n: number, ms: number) {
  if (judged || n < FRAMES_FROM) return;
  took.push(ms);
  if (took.length < FRAMES_TO - FRAMES_FROM) return;
  judged = true;
  const v = took.sort((a, b) => a - b), mid = v[Math.floor(v.length / 2)];
  took = [];
  if (mid > SLOW_MS) GL_SEEN.set('slow'); else if (mid < FAST_MS) GL_SEEN.set('fast');
}
// (for the tests: a new page)
export function forgetGpu() { name = undefined; maxTex = 0; known = undefined; took = []; judged = false; }
