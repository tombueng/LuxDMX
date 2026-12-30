// @vitest-environment happy-dom
// Link's protocol universe by universe (R46-7): kept with the show (format 1.21.0), mended when it
// can't be right, left alone by Undo (the boxes aren't the show's history); a pyro node's universe stays as the rest
import { expect, it } from 'vitest';
import { freshApp } from './app.harness';
import { emptyShow, parseShow, serializeShow } from './model/format';

it('sets a universe of its own, back to the rest, never a pyro universe; Undo leaves it', async () => {
  const { app } = await freshApp();
  app.addDevice('link');
  const d = () => app.show.outputs.devices.find((x: any) => x.host === 'link')!;
  expect(app.setLinkProtoFor(3, 'sacn')).toBe(true);
  expect(d().protos).toEqual({ 3: 'sacn' });
  app.setLinkProtoFor(4, 'artnet');                         // (as the rest already: nothing of its own)
  expect(d().protos).toEqual({ 3: 'sacn' });
  app.setLinkProtoFor(3, null);
  expect(d().protos).toBeUndefined();
  // (the boxes are hardware, not the show's history: Undo leaves it, as it leaves Send as)
  app.setLinkProtoFor(2, 'both');
  app.checkpoint();
  app.undo();
  expect(d().protos).toEqual({ 2: 'both' });
  app.setLinkProtoFor(2, null);
  // a pyro node's universe: refused, said
  app.show.fixtures.push({ id: 'N', name: 'Front node', typeId: 'ofw-node24', mode: '26 ch', universe: 9, address: 1, x: 0.5, y: 0.1 } as any);
  app.checkpoint();
  expect(app.pyro.universes.has(9)).toBe(true);
  const { ui } = await import('./ui/ui.svelte');
  expect(app.setLinkProtoFor(9, 'sacn')).toBe(false);
  expect(ui.said).toContain('Universe 9 has a pyro node: it goes as one protocol only');
  expect(d().protos).toBeUndefined();
});

it('kept in the file, and what can\'t be right left out', () => {
  const s: any = emptyShow();
  s.outputs.devices = [{ host: 'link', proto: 'artnet', protos: { 3: 'sacn', x: 'sacn', 4: 'dmx', 5: 'both' } }];
  const notes: string[] = [];
  const back = parseShow(serializeShow(s), notes);
  expect(back.outputs.devices[0].protos).toEqual({ 3: 'sacn', 5: 'both' });
  expect(notes.join(' ')).toMatch(/Universe 4: Link's protocol/);
  expect(JSON.parse(serializeShow(back)).formatVersion).toBe('1.24.0');
  const none: any = emptyShow(); none.outputs.devices = [{ host: 'link', protos: 'sacn' }];
  expect(parseShow(serializeShow(none)).outputs.devices[0].protos).toBeUndefined();
});
