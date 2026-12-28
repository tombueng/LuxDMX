// @vitest-environment happy-dom
// Round 28, batch B: the church's rotating volunteer team. The locked staff page's way back after a
// wrong press, the quiet templates (nothing that strobes or fogs next to Enter, a strobe limit),
// faders that work while locked, asking before many cues go at once, and the format that carries it
// (1.5.0: old files open exactly as they did).
import { describe, expect, it } from 'vitest';
import { freshApp, smallShow } from './app.harness';
import { Moments } from './app/moments';
import { buskingPage } from './content/busking';
import { TEMPLATES } from './content/templates';
import { emptyShow, parseShow, serializeShow } from './model/format';
import type { Show, Widget } from './model/types';

const template = (name: string) => TEMPLATES.find((t) => t.name === name)!.build();

describe('R28-5 a wrong press on the staff page', () => {
  it('Before says what was on; As it was puts it back while locked, the show untouched', async () => {
    const { app } = await freshApp();
    smallShow(app);
    app.show.pages = [{ id: 'staff', name: 'Staff', go: false, widgets: [{ id: 'w1', type: 'cue', list: 'L', cue: 'c1', key: '1' }, { id: 'w2', type: 'cue', list: 'L', cue: 'c2', key: '2' }] }];
    app.view = 'live';
    const tap = (cue: string) => app.fireWidget({ id: `w-${cue}`, type: 'cue', list: 'L', cue }, true);
    tap('c1'); await Promise.resolve();
    expect(app.beforeSaid).toBe('');                     // (the dark the night started in: never put back, R45-9)
    app.show.pages[0].locked = true; app.show.settings.lockPage = 'staff';
    expect(app.locked).toBe(true);
    tap('c2'); await Promise.resolve();
    expect(app.beforeSaid).toBe('Warm');
    const show = JSON.stringify(app.show);
    app.putBack();
    expect(app.engine.status('L').cue).toBe('c1');
    expect(JSON.stringify(app.show)).toBe(show);
    // (back at Warm, and As it was again goes back to Late: the last two in turn, R45-9)
    expect(app.beforeSaid).toBe('Late');
  });
  it('peek gives what pop would, and leaves it there', () => {
    const m = (cue: string) => ({ lists: [{ list: 'L', cue, exact: true, history: [] }], fx: [], programmer: {}, gm: 1, autoGo: 0, blackout: false });
    const ms = new Moments();
    ms.push(m('a')); ms.push(m('b'));
    expect(ms.peek(m('b'))?.lists[0].cue).toBe('a');       // (the same as now: passed over)
    expect(ms.peek(m('c'))?.lists[0].cue).toBe('b');
    expect(ms.pop(m('c'))?.lists[0].cue).toBe('b');
  });
});

describe('R28-6 quiet templates', () => {
  const keyed = (s: Show) => new Map(buskingPage(s).widgets.filter((w) => w.key).map((w) => [w.key!, w]));
  it('the Church and the Theatre start quiet with a strobe limit of 2 a second; the DJ show at 3 (R41-2)', () => {
    for (const name of ['Church', 'Theatre']) {
      const s = template(name);
      expect(s.settings.quiet, name).toBe(true);
      expect(s.settings.strobeMax, name).toBe(0.1);
    }
    const dj = template('DJ / Party');
    expect(dj.settings.quiet).toBeUndefined();
    expect(dj.settings.strobeMax).toBe(0.15);
  });
  it("the church's Live page: Blinder and Drop on no key (held to fire), no strobing flash on a key; the looks keep 1, 2, 3", () => {
    const s = template('Church'), page = buskingPage(s).widgets, keys = keyed(s);
    const drop = page.find((w) => w.type === 'special' && w.do === 'drop')!, white = page.find((w) => w.type === 'special' && w.do === 'blinder')!;
    expect([drop.key, white.key]).toEqual([undefined, undefined]);
    expect([drop.hold, white.hold]).toEqual([true, true]);
    expect(keys.has("'")).toBe(false);
    expect(keys.has(';')).toBe(false);
    for (const w of keys.values()) if (w.type === 'group') expect((w as Extract<Widget, { type: 'group' }>).strobe, w.id).toBeUndefined();
    expect(keys.get('1')?.type).toBe('cue');
  });
  it('a show that was never quiet (every saved show) keeps its keys', () => {
    const s = template('Church');
    delete s.settings.quiet;
    const keys = keyed(s);
    expect(keys.get("'")?.type).toBe('special');
    expect(keys.get(';')?.type).toBe('special');
  });
});

describe('R28-7 faders that work while locked', () => {
  it('a fader ticked Works while locked moves on the locked page; the others stay greyed', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const house: Widget = { id: 'h', type: 'fader', target: 'grand', whileLocked: true }, other: Widget = { id: 'o', type: 'fader', target: 'list', ref: 'L' };
    app.show.pages = [{ id: 'p', name: 'Service', widgets: [house, other], locked: true }]; app.view = 'live';
    expect(app.locked).toBe(true);
    expect(app.lockedOut(house)).toBe(false);
    expect(app.lockedOut(other)).toBe(true);
    app.setFader(house, 0.3);
    expect(app.grandMaster).toBeCloseTo(0.3);
  });
  it('the file: whileLocked kept on a fader, dropped on anything else or when it is not true', () => {
    const s: any = emptyShow();
    s.pages = [{ id: 'p', name: 'P', widgets: [{ id: 'a', type: 'fader', target: 'grand', whileLocked: true }, { id: 'b', type: 'fader', target: 'grand', whileLocked: 'yes' }, { id: 'c', type: 'special', do: 'tap', whileLocked: true }] }];
    const w = parseShow(JSON.stringify(s)).pages[0].widgets;
    expect(w.map((x) => x.whileLocked)).toEqual([true, undefined, undefined]);
  });
});

describe('R28-8 deleting many cues asks first', () => {
  it('five or more, or every cue of a list that plays: a question; a few: none', async () => {
    const { app } = await freshApp();
    smallShow(app);
    const l = app.show.cueLists[0];
    for (let i = 3; i <= 8; i++) l.cues.push({ id: `c${i}`, name: `Look ${i}`, values: { p1: { intensity: i / 10 } }, fade: 0, advance: { mode: 'manual' } });
    app.currentList = l.id;
    expect(app.deleteAsk(['c1', 'c2'])).toBeNull();
    expect(app.deleteAsk(['c1', 'c2', 'c3', 'c4', 'c5'])?.title).toBe('Delete 5 cues?');
    expect(app.deleteAsk(l.cues.map((c: { id: string }) => c.id))?.body).toBe("That's all of Moods. Ctrl+Z brings them back.");
    // a short list that's playing: all of it asks, even two
    const two = app.newList('Two');
    two.cues.push({ id: 't1', name: 'A', values: { p1: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } }, { id: 't2', name: 'B', values: { p2: { intensity: 1 } }, fade: 0, advance: { mode: 'manual' } });
    app.currentList = two.id;
    expect(app.deleteAsk(['t1', 't2'])).toBeNull();
    app.go(two.id);
    expect(app.deleteAsk(['t1', 't2'])?.title).toBe('Delete all 2 cues of Two?');
    expect(app.deleteAsk(['t1'])).toBeNull();
    // and undo brings them back as ever
    app.cueSel = ['t1', 't2']; app.deleteCues();
    expect(app.show.cueLists.find((x: { id: string }) => x.id === two.id).cues).toHaveLength(0);
    app.undo();
    expect(app.show.cueLists.find((x: { id: string }) => x.id === two.id).cues.map((c: { id: string }) => c.id)).toEqual(['t1', 't2']);
  });
});

describe('format 1.5.0', () => {
  it('a 1.4.0 file opens as it was (no quiet, no fader in reach while locked), written back as 1.5.0; a quiet show passes the schema', async () => {
    const fs = await import('node:fs');
    const { default: Ajv2020 } = await import('ajv/dist/2020');
    const validate = new Ajv2020({ allErrors: true, strict: false }).compile(JSON.parse(fs.readFileSync('schema/luxdmx-show.schema.json', 'utf8')));
    const old: any = emptyShow(); old.formatVersion = '1.4.0';
    old.pages = [{ id: 'p', name: 'P', widgets: [{ id: 'f', type: 'fader', target: 'grand' }] }];
    const s = parseShow(JSON.stringify(old));
    expect(s.settings.quiet).toBeUndefined();
    expect(s.pages[0].widgets[0].whileLocked).toBeUndefined();
    expect(JSON.parse(serializeShow(s)).formatVersion).toBe('1.22.0');
    const church = JSON.parse(serializeShow(template('Church')));
    expect(church.settings.quiet).toBe(true);
    church.pages = [{ id: 'p', name: 'P', widgets: [{ id: 'f', type: 'fader', target: 'grand', whileLocked: true }] }];
    expect(validate(church), JSON.stringify(validate.errors)).toBe(true);
    const bad: any = emptyShow(); bad.settings.quiet = 'yes';
    expect(parseShow(JSON.stringify(bad)).settings.quiet).toBeUndefined();
  });
});
