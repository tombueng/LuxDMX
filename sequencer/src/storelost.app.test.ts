// @vitest-environment happy-dom
// A show with its songs opened on a browser whose store is full (R30-13): what didn't fit is said (the
// cues that play those songs would be silent on the night), and the show still opens. Fixture types
// that won't go into My fixtures are said too.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { freshApp } from './app.harness';

afterEach(() => { vi.doUnmock('./store/audio'); vi.doUnmock('./store/shows'); });

async function fullStore() {
  vi.doMock('./store/audio', async (orig) => ({ ...(await orig<object>()), putSong: () => Promise.reject(new Error('QuotaExceededError')), putModel: () => Promise.reject(new Error('QuotaExceededError')) }));
  vi.doMock('./store/shows', async (orig) => ({ ...(await orig<object>()), saveMyType: () => Promise.reject(new Error('QuotaExceededError')) }));
  const r = await freshApp();
  const { emptyShow, serializeShow } = await import('./model/format');
  const { ui } = await import('./ui/ui.svelte');
  return { ...r, emptyShow, serializeShow, ui };
}

describe('R30-13 what did not fit is said', () => {
  it('two songs and the venue of a bundle: one warning, the show opens', async () => {
    const { app, emptyShow, serializeShow, ui } = await fullStore();
    const s = emptyShow('Hamlet');
    const files = {
      'show.luxdmx.json': strToU8(serializeShow(s)),
      'songs/1 a.mp3': new Uint8Array(10), 'songs/2 b.mp3': new Uint8Array(10), 'venue/club.glb': new Uint8Array(10),
      'manifest.json': strToU8(JSON.stringify({ format: 'luxdmx-bundle', version: 1, show: 'show.luxdmx.json', songs: [{ key: 'k:a', file: 'songs/1 a.mp3' }, { key: 'k:b', file: 'songs/2 b.mp3' }], model: { key: 'm:club', file: 'venue/club.glb' } })),
    };
    await app.importShow(new File([zipSync(files) as Uint8Array<ArrayBuffer>], 'Hamlet.luxdmx.zip'));
    expect(app.show.meta.name).toBe('Hamlet');
    expect(ui.said).toContain("2 songs didn't fit in this browser: the cues and the timeline that play them will be silent; the 3D venue didn't fit");
  });
  it('a show file with fixture types of its own that My fixtures can\'t keep (asked to keep them): said, the show opens with them', async () => {
    const { app, emptyShow, serializeShow, ui } = await fullStore();
    const s = emptyShow('Tour');
    s.fixtureTypes = [{ id: 't-own', manufacturer: 'Me', model: 'Box PAR', source: 'user', modes: [{ name: '1ch', channels: [{ name: 'Dimmer', attr: 'intensity' }] }] } as any];
    await app.importShow(new File([serializeShow(s)], 'Tour.luxdmx.json', { type: 'application/json' }));
    expect(app.show.meta.name).toBe('Tour');
    expect(app.show.fixtureTypes?.[0]?.model).toBe('Box PAR');
    // (since R34-8 a file's types go into My fixtures only when asked: Keep in My fixtures)
    await app.keepFileTypes();
    expect(ui.said).toContain(`"Box PAR" couldn't go into My fixtures here`);
  });
});
