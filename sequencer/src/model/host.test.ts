import { describe, expect, it } from 'vitest';
import { cleanHost, hostProblem, originOf } from './host';

describe('a box\'s address', () => {
  it('takes IPs, names on the network, ports and IPv6', () => {
    for (const h of ['192.168.1.50', '10.0.0.1:8080', 'dmx-gateway.local', 'dmx-gateway', 'http://192.168.4.1/', 'luxdmx-3f2a.fritz.box', '[fe80::1]', '[fe80::1]:80', 'localhost:8295'])
      expect(hostProblem(h), h).toBeUndefined();
  });
  it('says so for what isn\'t one', () => {
    expect(hostProblem('not a host!!')).toMatch(/isn't an address/);
    expect(hostProblem('192.168.1.300')).toMatch(/isn't an address/);
    expect(hostProblem('-box.local')).toMatch(/isn't an address/);
    expect(hostProblem('box:99999')).toMatch(/isn't a port/);
    expect(hostProblem('   ')).toMatch(/first/);
  });
});

describe('what\'s typed, cleaned', () => {
  it('without http:// in any case (a tablet writes "Http://") and without a path', () => {
    for (const h of ['Http://192.168.1.50', 'HTTPS://192.168.1.50/bridge', '  http://192.168.1.50/  ', '192.168.1.50']) expect(cleanHost(h), h).toBe('192.168.1.50');
  });
});

// R37-5: leading zeros (192.168.010.020 as some routers' lists have it) were opened as octal
// (192.168.8.16, another box) or threw (192.168.1.08)
describe('an address with leading zeros', () => {
  it('is read as the decimal it means, with its port', () => {
    expect(cleanHost('192.168.010.020')).toBe('192.168.10.20');
    expect(cleanHost('192.168.001.050')).toBe('192.168.1.50');
    expect(cleanHost('192.168.1.08')).toBe('192.168.1.8');
    expect(cleanHost('http://010.000.000.001:0080/bridge')).toBe('10.0.0.1:0080');
    expect(hostProblem('192.168.1.08')).toBeUndefined();
    expect(hostProblem('192.168.1.0999')).toMatch(/isn't an address/);
    expect(cleanHost('dmx-gateway.local')).toBe('dmx-gateway.local');
  });
  it('the origin the browser opens is the one written; one it would read as another address is none', () => {
    expect(originOf('192.168.10.20')).toBe('http://192.168.10.20');
    expect(originOf('localhost:8276')).toBe('http://localhost:8276');
    expect(originOf('DMX-Gateway.local')).toBe('http://dmx-gateway.local');
    expect(originOf('192.168.1.50:80')).toBe('http://192.168.1.50');
    expect(originOf('192.168.010.020')).toBe('');
    expect(originOf('192.168.1.08')).toBe('');
  });
});
