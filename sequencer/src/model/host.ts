// What can be a box's address: an IPv4 address, a name on the network (dmx-gateway.local, a host
// name), or [an IPv6 address]; with a port or without. What isn't one is said in plain words
// before it's added, rather than a browser error page coming up on Connect.
// what's typed, without the http:// (any case: a tablet's keyboard writes "Http://") and a path
// An IPv4 address written with leading zeros (192.168.010.020, as some routers' lists and notes
// have it) is read as the decimal it means: 192.168.10.20. The browser would read 010 as octal
// (8) and open another box, and 08 not at all (R37-5).
export const cleanHost = (raw: string) => {
  const h = raw.trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
  const v4 = /^(\d+(?:\.\d+){3})(:\d+)?$/.exec(h);
  return v4 ? v4[1].split('.').map((x) => String(parseInt(x, 10))).join('.') + (v4[2] ?? '') : h;
};
// the address as the browser opens it: http://<host>, or '' when it can't, or when it would open
// another address than the one written (a leading-zero octet in an address kept from before)
export function originOf(host: string): string {
  try {
    const u = new URL(`http://${host}`), name = host.replace(/:\d+$/, '');
    if (/^\d+(\.\d+){3}$/.test(name) && u.hostname !== name) return '';
    return u.origin;
  } catch { return ''; }
}
export function hostProblem(raw: string): string | undefined {
  const host = cleanHost(raw);
  if (!host) return 'Type the box\'s address first.';
  const say = `"${raw.trim()}" isn't an address: type the box's IP (like 192.168.1.50) or its name (like dmx-gateway.local).`;
  let name = host, port: string | undefined;
  const v6 = /^\[([0-9a-f:.]+)\](?::(\d+))?$/i.exec(host);
  if (v6) { name = ''; port = v6[2]; }
  else { const m = /^([^:]+)(?::(\d+))?$/.exec(host); if (!m) return say; name = m[1]; port = m[2]; }
  if (port !== undefined && !(+port >= 1 && +port <= 65535)) return `${port} isn't a port (1 to 65535).`;
  if (v6) return undefined;
  if (/^\d+(\.\d+){3}$/.test(name)) return name.split('.').every((x) => +x <= 255) ? undefined : say;
  // a name: letters, digits and hyphens, in parts split by dots, none starting or ending with a hyphen
  return name.length <= 253 && name.split('.').every((l) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(l)) ? undefined : say;
}
