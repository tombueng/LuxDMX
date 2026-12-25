// The install handover on paper (R34-7): for the client of an installation (a bar, a shop, a church),
// not for an operator. Their buttons, the timetable and how to pause or skip it, what to do after a
// power cut (honest about what needs a tap today), where the app and the box are, that the lock is a
// child lock, and who to call. Printed from the app's own tab (export/paper.ts: no inline script).
import qrcode from 'qrcode-generator';
import type { Show } from '../model/types';
import { actionText } from '../model/actions';
import { timeOn, type ScheduleEntry } from '../model/schedule';
import type { Place } from '../model/sun';
import { printedAt } from './patchsheet';

export interface InstallSheet {
  pages: { name: string; buttons: { label: string; key: string; what: string }[] }[];
  looks: { key: string; name: string }[];      // when no page has buttons: the looks of the list GO plays
  schedule: ScheduleEntry[]; scheduleOff: boolean; place?: Place;
  address: string;                              // the app's address, as this browser has it
  boxes: string[];                              // "Bar box (192.168.1.40)", "LuxDMX Link on this computer"
  pin: boolean; contact: string; client: string;
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
export function daysSaid(d?: number[]): string {
  if (!d?.length || d.length === 7) return 'every day';
  const s = [...d].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (s.join() === '1,2,3,4,5') return 'Monday to Friday';
  if (s.join() === '6,0') return 'weekends';
  return s.map((x) => DAYS[x]).join(' ');
}
export function whenSaid(e: ScheduleEntry, place?: Place, today = new Date()): string {
  if (!e.sun) return e.at;
  const off = e.offset ?? 0, word = e.sun === 'set' ? 'sunset' : 'sunrise';
  const t = place ? timeOn(e, today, place) : '';
  return `${off ? `${Math.abs(off)} min ${off > 0 ? 'after' : 'before'} ${word}` : `at ${word}`}${t ? ` (today ${t})` : ''}`;
}
function qr(text: string): string {
  try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 3, margin: 2, scalable: true }); } catch { return ''; }
}

export function installSheetHtml(show: Show, h: InstallSheet, today = new Date()): string {
  const timed = [...h.schedule].sort((a, b) => (a.sun ? 1 : 0) - (b.sun ? 1 : 0) || a.at.localeCompare(b.at));
  const buttons = h.pages.filter((p) => p.buttons.length);
  const keyed = buttons.some((p) => p.buttons.some((b) => b.key)) || h.looks.some((l) => l.key);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Your lights: ${esc(show.meta.name)}</title>
<style>
  @page { margin: 14mm; }
  body { font: 12pt/1.45 system-ui, sans-serif; color: #111; margin: 1.5cm; max-width: 50rem; }
  h1 { font-size: 19pt; margin: 0 0 .1rem; } .sub { color: #555; margin-bottom: 1rem; }
  h2 { font-size: 13pt; margin: 1.2rem 0 .35rem; border-bottom: 2px solid #111; break-after: avoid; }
  h3 { font-size: 11.5pt; margin: .7rem 0 .2rem; }
  kbd { font: 700 11pt ui-monospace, monospace; border: 1px solid #111; border-radius: 4px; padding: .05rem .45rem; }
  table { border-collapse: collapse; width: 100%; } td { padding: .25rem .5rem .25rem 0; border-bottom: 1px solid #ccc; vertical-align: top; } tr { break-inside: avoid; }
  ol { padding-left: 1.3rem; } li { margin: .2rem 0; }
  .addr { display: flex; gap: 1rem; align-items: center; } .addr svg { width: 3.2cm; height: 3.2cm; flex: none; }
  .note { border-left: 3px solid #111; padding: .2rem .7rem; margin: .5rem 0; }
  .line { border-bottom: 1px solid #111; display: inline-block; min-width: 14rem; height: 1.1em; }
  .print { position: fixed; top: 1rem; right: 1rem; font: inherit; padding: .4rem 1rem; } @media print { .print { display: none; } body { margin: 0; } }
</style></head><body>
<button class="print">Print</button>
<h1>Your lights: ${esc(show.meta.name)}</h1><div class="sub">${h.client ? `${esc(h.client)}, ` : ''}${printedAt(show)}</div>

<h2>Your buttons</h2>
${buttons.length ? buttons.map((p) => `${buttons.length > 1 ? `<h3>${esc(p.name)}</h3>` : ''}<table>${p.buttons.map((b) => `<tr>${keyed ? `<td style="width:4rem">${b.key ? `<kbd>${esc(b.key.toUpperCase())}</kbd>` : ''}</td>` : ''}<td><b>${esc(b.label)}</b></td><td>${esc(b.what)}</td></tr>`).join('')}</table>`).join('')
  : h.looks.length ? `<p>Open the app on Live and tap a look:</p><table>${h.looks.map((l) => `<tr>${keyed ? `<td style="width:4rem">${l.key ? `<kbd>${esc(l.key.toUpperCase())}</kbd>` : ''}</td>` : ''}<td>${esc(l.name)}</td></tr>`).join('')}</table>`
  : '<p>No buttons are set up in this show yet.</p>'}
<p>The app opens on Live: a tap on a button puts its look on. A small letter on a button is its key on a keyboard.</p>

${timed.length ? `<h2>By the clock</h2>
${h.scheduleOff ? '<p class="note"><b>The timetable is switched off right now.</b> It does nothing until it\'s switched on again.</p>' : ''}
<p>The lights change by themselves at these times, as long as the app is open on the tablet or computer:</p>
<table>${timed.map((e) => `<tr><td style="width:12rem"><b>${esc(whenSaid(e, h.place, today))}</b></td><td style="width:10rem">${esc(daysSaid(e.days))}</td><td>${esc(actionText(show, e.do))}</td></tr>`).join('')}</table>
<h3>A party tonight, or the lights should stay as they are?</h3>
<p>On Live, tap the chip that says what comes next (or the menu ⋯ at the top right, <b>Timetable</b>) and press <b>Pause</b>:
<b>Skip tonight</b> (nothing by the clock until 06:00), <b>Pause for 3 hours</b>, or switch the timetable off until it's switched on again. On a locked page, unlock it first (The lock, below). A button you tap always works, timetable or not.</p>` : ''}

<h2>After a power cut, or when the tablet was switched off</h2>
<ol>
<li>Switch on the tablet or computer and open the app (the icon on the Home Screen, or the address below).</li>
<li>If a bar at the top says the box isn't connected, tap <b>Connect</b> (or <b>Reconnect</b>). The browser needs that one tap before it may talk to the box.</li>
<li>${timed.length ? 'The timetable then puts on what should be on at this time of day. Otherwise tap' : 'Tap'} the look you want.</li>
</ol>
<p class="note">Honestly: today the lights need the app open and that one tap. When only the tablet was off, the box holds the last look meanwhile; after a power cut the box starts with nothing to send, so the lights stay dark until the app is back. A look the box plays by itself after a power cut is planned for the box's own software, it isn't there yet. If the installation must come back with nobody there, ask for <b>LuxDMX Link</b> on a small computer that stays on: it connects to the box without a tap.</p>

<h2>Where it is</h2>
<div class="addr">${h.address ? qr(h.address) : ''}<div>
<p>The app: <b>${esc(h.address || 'the LuxDMX sequencer')}</b></p>
${h.boxes.length ? `<p>The lights hang on ${h.boxes.map((b) => `<b>${esc(b)}</b>`).join(', ')}.</p>` : '<p>No box is set up in this show yet.</p>'}
<p>The show lives in that browser on that tablet or computer. Don't clear its data, and keep a copy of the show file somewhere safe (your installer has one).</p>
</div></div>

<h2>The lock</h2>
<p>${h.pin ? 'The page is locked with a PIN, so a stray finger can\'t change the show. To unlock: hold the padlock for a second and type the PIN: <span class="line"></span>' : 'The page can be locked, so a stray finger can\'t change the show: hold the padlock for a second.'}</p>
<p class="note">The lock is a child lock, not security: it keeps guests and staff from changing the show by accident, but anybody who knows the app's unlock link (it's in the app's public guide) can open it. Keep the tablet where only your people get at it.</p>

<h2>Questions?</h2>
<p>${h.contact ? esc(h.contact).replace(/\n/g, '<br>') : 'Call: <span class="line"></span>'}</p>
</body></html>`;
}
