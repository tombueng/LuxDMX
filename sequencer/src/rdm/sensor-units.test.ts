// R47-11: a sensor's reading in its own unit, the prefix applied (Link 1.6.2 says it as a power of
// ten), and never °C for anything but a temperature. The rig dialog said "VSYS 12000°C".
import { describe, expect, it } from 'vitest';
import { sensorSaid, sensorValue } from './types';
import { fromBox } from './box';
import { healthOf } from '../model/pyro';

describe('sensor units', () => {
  it('a voltage in milli volts reads as volts, a temperature in °C, a plain number as it is', () => {
    expect(sensorSaid({ value: 12000, unit: 'V', prefix: -3 })).toBe('12 V');
    expect(sensorSaid({ value: 12345, unit: 'V', prefix: -3 })).toBe('12.3 V');
    expect(sensorSaid({ value: 4500, unit: 'V', prefix: -3 })).toBe('4.50 V');
    expect(sensorSaid({ value: 31, unit: 'C' })).toBe('31°C');
    expect(sensorSaid({ value: 31, unit: 'C' }, 31, ' ')).toBe('31 °C');
    expect(sensorSaid({ value: 3, unit: '' })).toBe('3');
    expect(sensorSaid({ value: 2, unit: 'A', prefix: 3 })).toBe('2000 A');
    // (lowest and highest go through the same prefix)
    expect(sensorSaid({ value: 0, unit: 'V', prefix: -3 }, 24000)).toBe('24 V');
    expect(sensorValue({ value: 12000, prefix: -3 })).toBe(12);
    expect(sensorValue({ value: 12000 })).toBe(12000);
  });
  it('the prefix is read from Link, an odd one left out; a box that says none has none', () => {
    const d = (prefix: unknown) => fromBox('link', { devices: [{ uid: '7FF0:00000001', sensors: [{ name: 'VSYS', value: 12000, unit: 'V', prefix }] }] }).devices[0].sensors[0];
    expect(d(-3).prefix).toBe(-3);
    expect(d(0).prefix).toBe(0);
    expect(d(undefined).prefix).toBeUndefined();
    expect(d(1.5).prefix).toBeUndefined();
    expect(d(99).prefix).toBeUndefined();
  });
  it('an OpenFireworks node from a Link without prefixes (older than 1.6.2): its volts read as milli, other makers as they are', () => {
    const dev = (mfg: string, model: number) => fromBox('link', { devices: [{ uid: '7FF0:00000001', mfg, model, sensors: [{ name: 'VSYS', value: 1499, unit: 'V' }, { name: 'TEMP', value: 31, unit: 'C' }] }] }).devices[0];
    const ofw = dev('OpenFireworks', 1);
    expect(sensorSaid(ofw.sensors[0])).toBe('1.50 V');
    expect(ofw.sensors[1].prefix).toBeUndefined();
    expect(sensorSaid(dev('Someone else', 1).sensors[0])).toBe('1499 V');
    expect(sensorSaid(dev('OpenFireworks', 1).sensors[0], 12)).toBe('0.012 V');
  });
  it("a pyro node's voltages in mV whatever way the sensor says them", () => {
    const node = (vsys: object) => healthOf({ uid: '7FF0:00000001', maker: 'OpenFireworks', modelId: 1, sensors: [{ name: 'VSYS', num: 0, ...vsys } as never, { name: 'STATE', value: 1, num: 3 }] });
    expect(node({ value: 12000, unit: 'V', prefix: -3 }).vsys).toBe(12000);   // Link 1.6.2, milli
    expect(node({ value: 12, unit: 'V', prefix: 0 }).vsys).toBe(12000);       // volts, no prefix
    expect(node({ value: 12000 }).vsys).toBe(12000);                          // an older Link: mV as the node sends it
  });
});
