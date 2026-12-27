// The devices' own pages (their web UIs), one click from the top bar: every LuxDMX box in this
// show (http://<its address>/), and what LuxDMX Link found on the network by ArtPoll (each node
// at the IP it answered from). An OpenFireworks fleet master among those is said as such: its page
// is where the pyro nodes are armed. RDM fixtures have no address of their own (they sit behind a
// box or a node), so they get none.
//
// Plain links to open in a new tab (ui: <a target=_blank rel="noopener noreferrer">): a page on
// https may open an http page on the LAN in a tab (a navigation, not a fetch, so no mixed content
// block), and the page's CSP has no navigate-to (browsers don't enforce one anyway). Never anything
// secret in them: just the scheme, the host and the port.
import { originOf } from '../model/host';

export type DeviceKind = 'box' | 'node' | 'pyro';
export interface DeviceLink { kind: DeviceKind; name: string; address: string; url: string; state: string }

// a box's state in words (the boxes' pills say the same)
export const BOX_STATE: Record<string, string> = {
  closed: 'not connected', opening: 'opening…', asking: 'allow it on the box page', ready: 'connected',
  denied: 'denied', blocked: 'pop-up blocked', silent: 'no answer', reconnecting: 'reconnecting…', badaddress: 'address can\'t be opened',
};

// http://host[:port]/ for an address the app keeps, '' when it can't be opened as written.
// (user:password@ is dropped: URL's origin never has it, nor a path or a query)
export function pageOf(host: string): string {
  const o = originOf(host.trim());
  return o && /^http:\/\//.test(o) ? `${o}/` : '';
}
const addressOf = (url: string) => { try { return new URL(url).host; } catch { return ''; } };
export const isPyroMaster = (n: { short?: string; long?: string }) => /openfireworks/i.test(`${n.short ?? ''} ${n.long ?? ''}`);

interface BoxLike { host: string; name: string; state: string; nodes?: readonly { ip: string; short: string; long: string }[] }
// `link`: the host Link is kept under (it isn't a page itself)
export function deviceLinks(bridges: readonly BoxLike[], link: string): DeviceLink[] {
  const out: DeviceLink[] = [], seen = new Set<string>();
  const put = (d: DeviceLink) => { if (!d.url || seen.has(d.address)) return; seen.add(d.address); out.push(d); };
  for (const b of bridges) {
    if (b.host === link) continue;
    const url = pageOf(b.host);
    put({ kind: 'box', name: b.name || 'LuxDMX', address: addressOf(url), url, state: BOX_STATE[b.state] ?? b.state });
  }
  // (Link's nodes only while it runs: an old list from before is no promise anything is there)
  for (const b of bridges) {
    if (b.host !== link || b.state !== 'ready') continue;
    for (const n of b.nodes ?? []) {
      if (!/^\d+(\.\d+){3}$/.test(n.ip)) continue;
      const url = pageOf(n.ip), pyro = isPyroMaster(n);
      put({ kind: pyro ? 'pyro' : 'node', name: pyro ? 'OpenFireworks fleet master' : n.short || n.long || 'Art-Net node', address: addressOf(url), url,
        state: pyro ? 'arm the pyro nodes there' : 'found by LuxDMX Link' });
    }
  }
  return out;
}
// what a menu or a list says for one
export const linkSaid = (d: DeviceLink) => `${d.address} · ${d.state}`;
// open it from code (Ctrl+K, a key): a new tab, no opener, no referrer
// (with noopener the browser hands back no window, so nothing to tell from the result)
export function openPage(d: DeviceLink) { window.open(d.url, '_blank', 'noopener,noreferrer'); }
