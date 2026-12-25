// Round 33: a dance school recital, 25 pieces each with its own music file, parent volunteers on the
// desk, a tablet or a phone. The music: two files of the same name are two songs (R33-1); music
// that isn't on this device is said on Live and asked about before Play, never a silent show
// (R33-2); the sound comes back after a slow speaker or an interruption, on the song's clock (R33-3);
// the music given back under another name keeps the song's tempo, parts and cues (R33-4); a piece
// danced twice is one Duplicate (R33-9); the show with its songs isn't held in memory, and song
// files nothing uses can be freed (R33-10).
import fs from 'node:fs';
import zlib from 'node:zlib';
import { unzipSync } from 'fflate';
import type { Page } from '@playwright/test';
import { channels, fresh, openConnected, resetFake, startTemplate, startWhereTestsDo, test, expect } from './helpers';

test.beforeEach(async () => { await resetFake(); });

// a small WAV: `seconds` long, a tone of its own (`k`: two files, two recordings)
const RATE = 8000;
function wav(seconds: number, k = 3) {
  const n = seconds * RATE, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / k) * (i % RATE < 400 ? 20000 : 2000)), 44 + i * 2);
  return b;
}
const P = (page: Page) => page.evaluate(() => { const p = (window as any).__luxdmx.timeline; return { missing: p.missing as string, why: p.missingWhy as string, playing: p.playing as boolean, dur: p.song?.duration as number | undefined, perf: p.perfClock as boolean, noSound: p.noSound as boolean, lost: p.soundLost as boolean, pos: p.position as number }; });
const store = (page: Page) => page.evaluate(() => (window as any).__luxdmx.show.timeline?.audio?.store ?? '');
const songFile = (page: Page) => page.locator('.tlv .song input[type=file]');
const timelineTab = (page: Page) => page.locator('.top .modes').getByRole('tab', { name: 'Timeline' });
const liveTab = (page: Page) => page.locator('.top .modes').getByRole('tab', { name: 'Live' });
const wipeSongs = (page: Page) => page.evaluate(async () => { await new Promise<void>((r) => { const q = indexedDB.deleteDatabase('luxdmx-audio'); q.onsuccess = q.onerror = q.onblocked = () => r(); }); });

// The Bar template on the Timeline with a song loaded (and its analysis done)
async function barWithSong(page: Page, name = 'Swan Lake.wav', secs = 6) {
  await openConnected(page);
  await startTemplate(page, 'Bar');
  await timelineTab(page).click();
  await expect(page.locator('.tlv')).toBeVisible();
  await songFile(page).setInputFiles({ name, mimeType: 'audio/wav', buffer: wav(secs) });
  await expect.poll(() => store(page), { timeout: 20000 }).toMatch(/^(sha256|h53)-/);
  await expect.poll(() => P(page).then((p) => Math.round(p.dur ?? 0)), { timeout: 20000 }).toBe(secs);
}

test('R33-1 two files of the same name are two songs, each plays its own; R33-9 Duplicate copies a piece with the same music', async ({ page }) => {
  test.setTimeout(120_000);
  await barWithSong(page, '01 Track 1.wav', 6);
  const set = page.locator('.tlv .set');
  await set.getByRole('button', { name: 'Add a song' }).click();
  await songFile(page).setInputFiles({ name: '01 Track 1.wav', mimeType: 'audio/wav', buffer: wav(9, 5) });
  await expect.poll(() => P(page).then((p) => Math.round(p.dur ?? 0)), { timeout: 20000 }).toBe(9);
  const keys = await page.evaluate(() => { const a = (window as any).__luxdmx; return [a.show.setlist.before[0]?.audio?.store, a.show.timeline.audio.store]; });
  expect(keys[0]).not.toBe(keys[1]);
  // after a reload, song 1 plays its own 6 s, not song 2's 9 s
  await page.waitForTimeout(1200);                                     // (the save)
  await page.reload();
  await timelineTab(page).click();
  await set.locator('.setlist .pick').first().click();
  await expect.poll(() => P(page), { timeout: 20000 }).toMatchObject({ missing: '', dur: 6 });
  // a piece danced twice: Duplicate, the same music (one stored file), its own cues
  await page.evaluate(() => { const a = (window as any).__luxdmx, l = a.show.cueLists[0]; a.show.timeline.items.push({ id: 'r33d', at: 1, lane: 'list:' + l.id, do: { do: 'goto', list: l.id, cue: l.cues[0].id } }); a.checkpoint(); a.markDirty(0); });
  await set.locator('.setlist .pick').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Duplicate (danced again later)' }).click();
  await expect(set.locator('.setlist .pick')).toHaveCount(3);
  await expect(set.locator('.setlist .pick').nth(1)).toContainText('01 Track 1 (again)');
  await expect(page.locator('.toast')).toContainText('"01 Track 1 (again)" is in the set after it, with its cues, parts and tempo and the same music');
  const dup = await page.evaluate(() => { const a = (window as any).__luxdmx, s = [...a.show.setlist.before, a.show.timeline, ...a.show.setlist.after]; return { first: s[0].audio.store, copy: s[1].audio.store, cues: s[1].items.length, ids: [s[0].items[0].id, s[1].items[0].id] }; });
  expect(dup.copy).toBe(dup.first);
  expect(dup.cues).toBe(1);
  expect(dup.ids[0]).not.toBe(dup.ids[1]);
});

test('R33-1 a show from before: two songs that shared one file name, the first keeps the file, the other says why it has no music', async ({ page }) => {
  test.setTimeout(120_000);
  await barWithSong(page, 'Musik.wav', 6);
  // a show file of an older app: its songs kept under "<show>:<file name>", both naming one
  await liveTab(page).click();
  await page.evaluate(async () => {
    const a = (window as any).__luxdmx, key = a.show.timeline.audio.store;
    const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('luxdmx-audio', 2); r.onsuccess = () => ok(r.result); });
    const blob = await new Promise<Blob>((ok) => { const r = db.transaction('songs').objectStore('songs').get(key); r.onsuccess = () => ok(r.result); });
    await new Promise<void>((ok) => { const t = db.transaction('songs', 'readwrite'); t.objectStore('songs').put(blob, 'oldshow:Musik.wav'); t.objectStore('songs').delete(key); t.oncomplete = () => ok(); });
    db.close();
    const s = JSON.parse(a.fileText());
    s.meta.name = 'Recital (old)'; delete s.meta.id;
    s.timeline.audio.store = 'oldshow:Musik.wav';
    s.setlist = { before: [], after: [{ duration: 9, items: [], audio: { name: 'Musik.wav', duration: 9, store: 'oldshow:Musik.wav' } }] };
    await a.importShow(new File([JSON.stringify(s)], 'Recital (old).luxdmx.json', { type: 'application/json' }));
  });
  // opened: the song that's up is looked at at once, keeps the file, and the other one is said
  await expect.poll(() => P(page), { timeout: 20000 }).toMatchObject({ missing: '', dur: 6 });
  await expect.poll(() => store(page)).toMatch(/^(sha256|h53)-/);
  await expect(page.locator('.toast [role=alert]')).toContainText('had a file of the same name as "Musik" ("Musik.wav"), and this browser kept only one of them. "Musik" keeps it; load the music for the other one again.');
  // on Live, the set's other song is named before it's up
  await expect(page.locator('.ready.music.soft')).toContainText('A song of the set has no music on this device: "Musik". Each one asks when it\'s up.');
  await timelineTab(page).click();
  await page.locator('.tlv .set .setlist .pick').nth(1).click();
  await expect(page.locator('.tlv .err')).toContainText('"Musik.wav" had the same file name as an earlier song, and that one kept the file: load this song\'s music again.');
});

test('R33-2 music missing on the day: Live says so, Play asks; lights only runs the cues on the song clock; R33-4 the renamed file keeps tempo, parts and cues', async ({ page }) => {
  test.setTimeout(150_000);
  await barWithSong(page, 'Swan Lake.wav', 6);
  // hand-tuned tempo and parts, and a cue at 0.5 s
  const cue = await page.evaluate(() => {
    const a = (window as any).__luxdmx, t = a.show.timeline, l = a.show.cueLists[0];
    t.bpm = 93; t.offset = 0.31; t.sections = [{ name: 'Entrance', at: 0 }, { name: 'Adagio', at: 3 }];
    t.items.push({ id: 'r33a', at: 0.5, lane: 'list:' + l.id, do: { do: 'goto', list: l.id, cue: l.cues[1].id } });
    a.checkpoint(); a.markDirty(0);
    return { list: l.id, cue: l.cues[1].id };
  });
  await page.waitForTimeout(1200);
  // another laptop (the browser lost its songs)
  await wipeSongs(page);
  await page.reload();
  await liveTab(page).click();
  const bar = page.locator('.ready.music');
  await expect(bar).toContainText('No music for "Swan Lake" on this device.');
  await expect(bar).toContainText('It was loaded on another computer, or the browser cleared it.');
  await expect(bar.getByRole('button', { name: 'Find the music…' })).toBeVisible();
  const chip = page.getByRole('button', { name: 'Play the timeline (no music on this device)' });
  await expect(chip).toBeVisible();
  // Play: asked, not played
  const before = await channels(0, 16);
  await chip.click();
  const q = page.getByRole('dialog', { name: 'No music for "Swan Lake"' });
  await expect(q).toContainText('Without it the lights still run on the song\'s clock, in silence.');
  expect((await P(page)).playing).toBe(false);
  await q.getByRole('button', { name: 'Play without music' }).click();
  await expect.poll(() => P(page).then((p) => p.playing)).toBe(true);
  await expect.poll(() => page.evaluate((c) => (window as any).__luxdmx.status[c.list]?.cue, cue), { timeout: 10000 }).toBe(cue.cue);
  await expect.poll(() => channels(0, 16).then((ch) => ch.join()), { timeout: 10000 }).not.toBe(before.join());
  await expect(bar).toHaveCount(0);                                   // (asked for: no bar while it plays without)
  await page.getByRole('button', { name: 'Pause the timeline' }).click();
  // R33-4: found under another name, from Live's bar
  await page.reload();
  await liveTab(page).click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), bar.getByRole('button', { name: 'Find the music…' }).click()]);
  await chooser.setFiles({ name: '07 Swan Lake.wav', mimeType: 'audio/wav', buffer: wav(6) });
  await expect.poll(() => P(page), { timeout: 20000 }).toMatchObject({ missing: '', dur: 6 });
  await expect(page.locator('.toast')).toContainText('"07 Swan Lake.wav" is the music of "Swan Lake" now. Its tempo, parts and cues are as they were.');
  await expect(bar).toHaveCount(0);
  const t = await page.evaluate(() => { const t = (window as any).__luxdmx.show.timeline; return { bpm: t.bpm, offset: t.offset, parts: t.sections.map((s: any) => s.name), cues: t.items.length }; });
  expect(t).toEqual({ bpm: 93, offset: 0.31, parts: ['Entrance', 'Adagio'], cues: 1 });
  // a file of another length is asked about on the Timeline (and No keeps it missing)
  await wipeSongs(page);
  await page.reload();
  await timelineTab(page).click();
  await expect(page.locator('.tlv .err')).toContainText('"07 Swan Lake.wav" isn\'t on this device');
  await songFile(page).setInputFiles({ name: 'Swan Lake (short edit).wav', mimeType: 'audio/wav', buffer: wav(3) });
  const ask = page.getByRole('dialog', { name: 'Another length' });
  await expect(ask).toContainText('is 0:03 long, "Swan Lake" was made on 0:06');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  expect((await P(page)).missing).toBe('07 Swan Lake.wav');
});

test('R33-3 a speaker slow to wake and a call mid-song: the sound comes back where the song is, the lights never wait', async ({ page }) => {
  test.setTimeout(120_000);
  // the device takes 700 ms to run; __holdSound: a call holds it
  await page.addInitScript(() => {
    const r = AudioContext.prototype.resume;
    AudioContext.prototype.resume = function (this: AudioContext) { if ((window as any).__holdSound) return Promise.resolve(); return new Promise((ok) => setTimeout(() => ok(r.call(this)), 700)); };
  });
  await barWithSong(page, 'Waltz.wav', 20);
  await page.evaluate(() => (window as any).__luxdmx.timeline.ctx.suspend());
  await page.locator('.tlv').getByRole('button', { name: 'Play', exact: true }).click();
  // the song starts at once on the page's clock, the sound comes in by itself once the device runs
  await expect.poll(() => P(page).then((p) => p.playing)).toBe(true);
  await expect.poll(() => P(page).then((p) => ({ perf: p.perf, noSound: p.noSound })), { timeout: 5000 }).toEqual({ perf: false, noSound: false });
  // a call: the sound goes, the song (and the lights) go on, it's said with Sound on
  await page.evaluate(() => { (window as any).__holdSound = true; return (window as any).__luxdmx.timeline.ctx.suspend(); });
  await expect.poll(() => P(page).then((p) => p.lost), { timeout: 5000 }).toBe(true);
  const warn = page.locator('.toast [role=alert]').filter({ hasText: 'The sound stopped' });
  await expect(warn).toContainText('The sound stopped (a call, the screen locked, another app took it, or the speaker went away). The lights go on with the song');
  await expect(warn).not.toContainText('laptop');
  const at = (await P(page)).pos;
  await expect.poll(() => P(page).then((p) => p.pos), { timeout: 5000 }).toBeGreaterThan(at + 0.5);
  expect((await P(page)).playing).toBe(true);
  // on Live the chip says it, one tap
  await liveTab(page).click();
  await expect(page.getByRole('button', { name: 'No sound: tap for Sound on' })).toBeVisible();
  // the call is over: one tap on Sound on, the sound is back where the song is, never paused
  await page.evaluate(() => { (window as any).__holdSound = false; });
  await page.getByRole('button', { name: 'No sound: tap for Sound on' }).click();
  await expect.poll(() => P(page).then((p) => ({ perf: p.perf, lost: p.lost, playing: p.playing })), { timeout: 5000 }).toEqual({ perf: false, lost: false, playing: true });
  await expect(page.getByRole('button', { name: 'No sound: tap for Sound on' })).toHaveCount(0);
  await expect(page.locator('.toast')).toContainText('The sound is back');
});

test('R33-10 the show with its songs: a zip any tool reads, opened elsewhere with both songs; song files nothing uses are freed', async ({ page, browser }) => {
  test.setTimeout(150_000);
  await barWithSong(page, 'One.wav', 4);
  await page.locator('.tlv .set').getByRole('button', { name: 'Add a song' }).click();
  await songFile(page).setInputFiles({ name: 'Two.wav', mimeType: 'audio/wav', buffer: wav(5, 7) });
  await expect.poll(() => P(page).then((p) => Math.round(p.dur ?? 0)), { timeout: 20000 }).toBe(5);
  await page.locator('.top .show').click();
  const m = page.getByRole('dialog', { name: 'Shows' });
  await expect(m.getByRole('group', { name: 'Storage' })).toContainText('Songs kept here:');
  await expect(m.getByRole('group', { name: 'Storage' })).toContainText('(2 files)');
  const [dl] = await Promise.all([page.waitForEvent('download'), m.getByRole('button', { name: 'Save with its songs' }).click()]);
  await expect(page.locator('.toast')).toContainText('with 2 songs in it');
  const zip = (await dl.path())!;
  // any zip reader: the entries, the songs byte for byte, the checksums right
  const raw = fs.readFileSync(zip), files = unzipSync(new Uint8Array(raw));
  expect(Object.keys(files).sort()).toEqual(['manifest.json', 'show.luxdmx.json', 'songs/1 One.wav', 'songs/2 Two.wav']);
  expect(Buffer.from(files['songs/2 Two.wav']).equals(wav(5, 7))).toBe(true);
  const dirAt = raw.readUInt32LE(raw.length - 6);
  for (let i = dirAt; raw.readUInt32LE(i) === 0x02014b50;) {
    const nl = raw.readUInt16LE(i + 28), name = raw.subarray(i + 46, i + 46 + nl).toString();
    expect(raw.readUInt32LE(i + 16), name).toBe(zlib.crc32(files[name]));
    i += 46 + nl + raw.readUInt16LE(i + 30) + raw.readUInt16LE(i + 32);
  }
  // the second laptop: both songs there, nothing missing in the set
  const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
  await startWhereTestsDo(ctx);
  const other = await ctx.newPage();
  await fresh(other);
  await other.locator('.top .show').click();
  await other.getByRole('dialog', { name: 'Shows' }).locator('input[type=file]:not([aria-label="Backup file"])').setInputFiles(zip);
  await expect(other.locator('.top .show .name')).toContainText('Bar');
  await expect.poll(() => P(other), { timeout: 20000 }).toMatchObject({ missing: '', dur: 5 });
  await expect.poll(() => other.evaluate(() => (window as any).__luxdmx.timeline.setMissing.length)).toBe(0);
  // a song file no show names (a piece re-exported, the old one left behind): Free up frees it
  await other.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('luxdmx-audio', 2); r.onsuccess = () => ok(r.result); });
    await new Promise<void>((ok) => { const t = db.transaction('songs', 'readwrite'); t.objectStore('songs').put(new Blob([new Uint8Array(300000)]), 'sha256-nobody'); t.oncomplete = () => ok(); });
    db.close();
  });
  await other.locator('.top .show').click();
  const om = other.getByRole('dialog', { name: 'Shows' });
  await expect(om.getByRole('group', { name: 'Storage' })).toContainText('(3 files)');
  await om.getByRole('button', { name: 'Free up space…' }).click();
  const ask = other.getByRole('dialog', { name: 'Free up space?' });
  await expect(ask).toContainText('1 song file (0.3 MB) that no show here uses any more');
  await ask.getByRole('button', { name: 'Free up space' }).click();
  await expect(other.locator('.toast')).toContainText('Freed 0.3 MB: 1 song file no show here uses any more');
  await expect(om.getByRole('group', { name: 'Storage' })).toContainText('(2 files)');
  // nothing left to free: said, nothing asked
  await om.getByRole('button', { name: 'Free up space…' }).click();
  await expect(other.locator('.toast')).toContainText('Every song kept here is used by a show (or a version of one): nothing to free');
  await expect(other.getByRole('dialog', { name: 'Free up space?' })).toHaveCount(0);
  expect((await P(other)).missing).toBe('');
  await ctx.close();
});
