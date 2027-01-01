// A show as a link (R63-10): there and back, no boxes in it, small enough for a QR code for a class template.
import { describe, expect, it } from 'vitest';
import { emptyShow, serializeShow } from './format';
import { QR_MAX, showFromLink, showLink } from './showLink';

describe('a show as a link', () => {
  it('there and back, without its boxes', () => {
    const s = emptyShow('Class template');
    s.outputs.devices = [{ host: '192.168.1.50' }];
    s.fixtures = Array.from({ length: 12 }, (_, k) => ({ id: `f${k}`, name: `PAR ${k + 1}`, typeId: 'gen-rgb', mode: '', universe: 0, address: 1 + k * 3, x: k / 12, y: 0.5 }));
    const link = showLink(serializeShow(s), 'http://localhost:5173/?x=1#old');
    expect(link.startsWith('http://localhost:5173/?x=1#show=')).toBe(true);
    expect(link).not.toContain('192.168');
    const back = JSON.parse(showFromLink(new URL(link).hash));
    expect(back.meta.name).toBe('Class template');
    expect(back.outputs.devices).toEqual([]);
    expect(back.fixtures).toHaveLength(12);
    expect(link.length).toBeLessThan(QR_MAX);
  });
  it('anything else is not a show link', () => {
    expect(() => showFromLink('#unlock')).toThrow();
    expect(() => showFromLink('#show=%%%')).toThrow();
  });
});
