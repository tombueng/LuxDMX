// A show as a link (R63-10): the teacher puts the class template on the board as a link or a QR
// code instead of a file each student has to save and open. The show without its boxes, as compact
// JSON, deflated (fflate) into base64url after `#show=` in the app's address. The part after # never
// goes to a server. Opening it goes the way of a show file (the same show here: asked).
import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';

// the most a QR code holds as bytes (version 40, error correction L: 2953); a bit under, for the address before it
export const QR_MAX = 2900;
// the most a link may carry at all (browsers take far longer addresses; past this a file is the better way)
export const LINK_MAX = 60_000;

const b64url = (b: Uint8Array) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const fromB64url = (t: string) => { const s = atob(t.replace(/-/g, '+').replace(/_/g, '/')); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };

/** the show file's text as a link on `base` (the app's address without a #): no boxes in it */
export function showLink(json: string, base: string): string {
  const s = JSON.parse(json);
  s.outputs = { ...(s.outputs ?? {}), devices: [] };
  return `${base.replace(/#.*$/, '')}#show=${b64url(deflateSync(strToU8(JSON.stringify(s)), { level: 9 }))}`;
}
/** the show file's text from a link's `#show=` part (throws when it isn't one) */
export function showFromLink(hash: string): string {
  const m = /^#?show=([A-Za-z0-9_-]+)$/.exec(hash.trim());
  if (!m) throw new Error('not a show link');
  return strFromU8(inflateSync(fromB64url(m[1])));
}
