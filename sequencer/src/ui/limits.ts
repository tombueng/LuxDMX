// Limits a show keeps whatever a look, a flash or a pad asks: a group never brighter than so much
// (blinders at 60 % in a small pub), and the fastest strobe any light may do (a photosensitive
// audience). Asked as a percentage; empty or 100 takes the limit away. One Undo each.
import { app } from '../app.svelte';
import { ui } from './ui.svelte';

const pct = (v: string) => { const n = Number(v.trim().replace(/%$/, '')); return v.trim() === '' ? 100 : Number.isFinite(n) && n >= 0 && n <= 100 ? n : NaN; };
const check = (v: string) => (Number.isNaN(pct(v)) ? 'A percentage from 0 to 100 (empty: no limit)' : '');

export async function askGroupMax(id: string) {
  const g = app.show.groups.find((x) => x.id === id);
  if (!g) return;
  const v = await ui.ask(`${g.name}: never brighter than`, g.max !== undefined ? String(Math.round(g.max * 100)) : '', {
    label: 'At most (%)', ok: 'Set the limit', empty: true, check,
    body: 'Its lights stay at or under this, whatever a look, a flash or a blinder asks. Empty or 100: no limit.' });
  if (v === null) return;
  const n = pct(v);
  app.checkpoint();
  if (n >= 100) delete g.max; else g.max = Math.round(n) / 100;
  app.markDirty(0);
  ui.toast(g.max !== undefined ? `${g.name} stays at ${Math.round(g.max * 100)} % or less` : `${g.name} has no limit now`, 3000);
}

export async function askStrobeMax() {
  const s = app.show.settings;
  const v = await ui.ask('Strobe at most', s.strobeMax !== undefined ? String(Math.round(s.strobeMax * 100)) : '', {
    label: 'Of the fastest (%)', ok: 'Set the limit', empty: true, check,
    body: 'No light strobes faster than this share of its fastest, whatever a look or an effect asks (for a photosensitive audience: 20 % keeps it slow). 0: no strobe at all. Empty or 100: no limit.' });
  if (v === null) return;
  const n = pct(v);
  app.checkpoint();
  if (n >= 100) delete s.strobeMax; else s.strobeMax = Math.round(n) / 100;
  app.markDirty(0);
  ui.toast(s.strobeMax !== undefined ? `Strobe limited to ${Math.round(s.strobeMax * 100)} % of the fastest` : 'No strobe limit now', 3000);
}
