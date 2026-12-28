// @vitest-environment happy-dom
// Only picking books no save (R46-1): a tab, a row of the fixture list, its filter, All and None
// on the stage. Each booked a compare of the whole show a moment later (half a second on a 5 MB
// show). A click anywhere else still does; moving rows saves by itself.
import { expect, it } from 'vitest';
import { freshApp } from './app.harness';

it('a pick books nothing, a click elsewhere does, a row moved saves', async () => {
  const { app } = await freshApp();
  expect(app.addFixtures('gen-dimmer', '', 3, 0, 'D')).toBe('');
  app.checkpoint();
  const el = (html: string) => { const d = document.createElement('div'); d.innerHTML = html; document.body.append(d); return d.firstElementChild as HTMLElement; };
  const up = (t: Element, type = 'pointerup') => t.dispatchEvent(new Event(type, { bubbles: true }));
  for (const t of [el('<button role="tab">Groups</button>'), el('<ul><li data-selects><span>D 1</span></li></ul>').querySelector('span')!, el('<input data-selects type="search">'), el('<button data-selects>All</button>')]) {
    up(t); up(t, 'input'); up(t, 'keyup');
    expect(app.savePending, t.outerHTML).toBe(false);
  }
  up(el('<button>Something</button>'));
  expect(app.savePending).toBe(true);
  app.checkpoint(true);
  expect(app.savePending).toBe(false);
  const a = app.show.fixtures[0].id, steps = app.history.undoDepth;
  app.moveFixtures([a], 3);
  expect(app.show.fixtures.map((f: any) => f.id).indexOf(a)).toBe(2);
  await new Promise((r) => setTimeout(r, 10));
  expect(app.lastSnap).toBe(app.showJson());                 // (the move is in the saved text)
  expect(app.history.undoDepth).toBe(steps + 1);
});
