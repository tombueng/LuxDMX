// A seasonal copy and its main show in this browser (R38-10, model/variant.ts): which show the open
// one is a copy of (`meta.basedOn`: by the main show's own id, else by its name), and how many patch
// changes the main show has that the copy hasn't taken yet. Shows says it on the open show, and the
// copy says it once when it's opened, with the way to look and bring them over (ui/PatchFrom.svelte).
import type { app as theApp } from '../app.svelte';
import type { Show } from '../model/types';
import { parseShow } from '../model/format';
import { patchPlan, planSaid } from '../model/variant';
import { readBest } from './persist.svelte';
import { numberFixtures } from '../model/numbers';
import { ui } from '../ui/ui.svelte';

type App = typeof theApp;
export interface MainHere { id: string; name: string; n: number }

export class Variants {
  // the open show's main show here, and its patch changes not taken yet (0: alike)
  main = $state.raw<MainHere | null>(null);
  private said = new Set<string>();         // copies whose message was said in this page
  private looking = 0;
  constructor(private app: App) {}
  // the main show of the open one, in this browser's list
  mainId(): string {
    const app = this.app, b = app.show.meta.basedOn;
    if (!b) return '';
    return (app.shows.find((s) => s.id !== app.showId && s.sid === b.id) ?? app.shows.find((s) => s.id !== app.showId && s.name === b.name))?.id ?? '';
  }
  async read(id: string): Promise<Show | null> {
    const text = await readBest(id).catch(() => undefined);
    if (!text) return null;
    // (its lights numbered as a show is when it opens: one never opened since has none yet)
    try { const s = parseShow(text); numberFixtures(s.fixtures); return s; } catch { return null; }
  }
  // How far the open copy is from its main show (after the show opened, the list refreshed, a bring)
  async look(say = false): Promise<void> {
    const app = this.app, show = app.showId, n = ++this.looking;
    const id = this.mainId();
    if (!id) { this.main = null; return; }
    const main = await this.read(id);
    if (n !== this.looking || show !== app.showId) return;
    if (!main) { this.main = null; return; }
    const here = JSON.parse(JSON.stringify($state.snapshot(app.show))) as Show;
    const size = planSaid(here, main, patchPlan(here, main, here.meta.basedOn?.lights)).length;
    this.main = { id, name: main.meta.name, n: size };
    // (said once per copy and page, when it's opened: the Christmas copy behind on last week's fix)
    if (say && size && !this.said.has(show) && !app.locked && !app.playOnly) {
      this.said.add(show);
      ui.toast(`"${main.meta.name}" has ${size} patch change${size === 1 ? '' : 's'} this copy hasn't got (an address fixed, a light added…)`, 9000, { label: 'Look…', run: () => { ui.patchFrom = id; ui.modal = 'patchFrom'; } });
    }
  }
}
