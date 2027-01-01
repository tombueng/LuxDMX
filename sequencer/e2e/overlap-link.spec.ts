// R63-1 over Art-Net and sACN (LuxDMX Link from this computer): two lights on one channel can't
// walk round the strobe limit or a light's mode channel, whichever protocol carries the frame. The
// real Link binary runs with its output on local ports, as in e2e/link.spec.ts (a port of its own:
// an installed Link is left alone; nothing goes on the LAN).
import { spawn, type ChildProcess } from 'node:child_process';
import dgram from 'node:dgram';
import fs from 'node:fs';
import { fresh, goLive, patch, test, expect } from './helpers';
import { DEFAULT_STROBE_MAX, limitHz, strobeChannelShare } from '../src/engine/flashLimit';

const BIN = ['public/link/luxdmx-link-linux-amd64', 'link/dist/luxdmx-link-linux-amd64'].find((f) => fs.existsSync(f)) ?? '';
const PORT = 47934, ART = 16474, SACN = 15588;
const LIMIT_BYTE = Math.round(strobeChannelShare(limitHz(DEFAULT_STROBE_MAX)) * 255);
let link: ChildProcess | undefined;
const art: { t: number; p: Buffer }[] = [], sacn: { t: number; p: Buffer }[] = [];
let artSock: dgram.Socket, sacnSock: dgram.Socket;
const answers = async () => { try { return (await fetch(`http://127.0.0.1:${PORT}/info.json`)).ok; } catch { return false; } };

test.skip(!BIN, 'build LuxDMX Link first: node scripts/build-link.mjs --only linux-amd64');
test.use({ viewport: { width: 2000, height: 900 } });
test.beforeEach(async ({ page }) => { await page.addInitScript((port) => { (globalThis as any).__luxdmxLink = `ws://127.0.0.1:${port}/ws`; }, PORT); });
test.beforeAll(async () => {
  artSock = dgram.createSocket('udp4'); sacnSock = dgram.createSocket('udp4');
  artSock.on('message', (p) => { art.push({ t: Date.now(), p }); if (art.length > 2000) art.shift(); });
  sacnSock.on('message', (p) => { sacn.push({ t: Date.now(), p }); if (sacn.length > 2000) sacn.shift(); });
  await new Promise<void>((r) => artSock.bind(ART + 1, '127.0.0.1', r));
  await new Promise<void>((r) => sacnSock.bind(SACN, '127.0.0.1', r));
  if (await answers()) throw new Error(`something already answers on port ${PORT}`);
  link = spawn(BIN, ['-run', '-port', String(PORT), '-artnet-port', String(ART), '-to', `127.0.0.1:${ART + 1}`, '-sacn-to', `127.0.0.1:${SACN}`], { stdio: 'ignore' });
  for (let i = 0; i < 50 && !(await answers()); i++) await new Promise((r) => setTimeout(r, 100));
});
test.afterAll(async () => {
  link?.kill(); link = undefined;
  for (let i = 0; i < 50 && (await answers()); i++) await new Promise((r) => setTimeout(r, 100));
  artSock?.close(); sacnSock?.close();
});

// channels 1..n of universe 0 in every packet since `t0`
const artFrames = (t0: number, n: number) => art.filter((x) => x.t >= t0 && x.p.toString('latin1', 0, 8) === 'Art-Net\0' && x.p.readUInt16LE(8) === 0x5000 && (x.p[14] | (x.p[15] << 8)) === 0).map((x) => [...x.p.subarray(18, 18 + n)]);
const sacnFrames = (t0: number, n: number) => sacn.filter((x) => x.t >= t0 && x.p.toString('latin1', 4, 13) === 'ASC-E1.17' && x.p.readUInt16BE(113) === 1).map((x) => [...x.p.subarray(126, 126 + n)]);

test('R63-1 over Art-Net, then sACN: PAR 2 at 5 over PAR 1, at full: PAR 1\'s strobe within the limit, its mode at 0', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: 'Add a LuxDMX' }).click();
  await page.getByRole('button', { name: 'Art-Net / sACN from this computer' }).click();
  await expect(page.locator('.dev[data-box="link"]')).toContainText('connected');
  await goLive(page);
  await patch(page, 'gen-drgbsms', 2, 0, 'PAR');
  await page.evaluate(() => {
    const a = (window as any).__luxdmx, [p1, p2] = a.show.fixtures;
    p2.address = 5;
    a.programmer = { [p1.id]: { intensity: 1, color: { r: 1, g: 0, b: 0 } }, [p2.id]: { intensity: 1, color: { r: 1, g: 1, b: 1 } } };
    a.markDirty(0);
  });
  await expect(page.getByTestId('overlap')).toContainText('PAR 2 shares channels with PAR 1');
  await expect.poll(() => artFrames(0, 1).at(-1)?.[0], { timeout: 5000 }).toBe(255);
  let t0 = Date.now();
  await page.waitForTimeout(2500);
  const a = artFrames(t0, 7);
  expect(a.length).toBeGreaterThan(0);
  for (const f of a) { expect(f[4]).toBeLessThanOrEqual(LIMIT_BYTE); expect(f[5]).toBe(0); }
  // sACN: universe 1 (Art-Net 0)
  await page.locator('.dev[data-box="link"]').getByLabel('Send as').selectOption('sacn');
  await expect.poll(() => sacnFrames(0, 1).at(-1)?.[0], { timeout: 5000 }).toBe(255);
  t0 = Date.now();
  await page.waitForTimeout(2500);
  const s = sacnFrames(t0, 7);
  expect(s.length).toBeGreaterThan(0);
  for (const f of s) { expect(f[4]).toBeLessThanOrEqual(LIMIT_BYTE); expect(f[5]).toBe(0); }
});
