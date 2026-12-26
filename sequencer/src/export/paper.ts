// A sheet to print (cue sheet, patch, handover, notes, parts list) in a tab of its own. The tab is
// written from here, so it runs under the app's Content-Security-Policy (index.html), which lets no
// inline script run: its Print button is wired from here instead of an onclick in the sheet, and a
// sheet that prints itself is printed from here (R34-2).
export function openPaper(html: string, printNow = false): boolean {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(html);
  w.document.close();
  for (const b of w.document.querySelectorAll('button.print')) b.addEventListener('click', () => w.print());
  if (printNow) setTimeout(() => { try { w.print(); } catch { /* closed already */ } }, 200);
  return true;
}

// The same, for a sheet whose code is fetched when it's printed (R37-7): the tab is opened at once,
// inside the click (a tab opened after waiting is blocked as a popup), and filled when it's ready.
export function openPaperWhen(html: Promise<string>, printNow = false): boolean {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write('<!doctype html><meta charset="utf-8"><title>LuxDMX</title><p style="font:14px system-ui;color:#555">Getting the sheet ready…</p>');
  void html.then((text) => {
    if (w.closed) return;
    w.document.open();
    w.document.write(text);
    w.document.close();
    for (const b of w.document.querySelectorAll('button.print')) b.addEventListener('click', () => w.print());
    if (printNow) setTimeout(() => { try { w.print(); } catch { /* closed already */ } }, 200);
  }, () => { if (!w.closed) w.document.body.textContent = "The sheet didn't load (no network?). Close this tab and try again."; });
  return true;
}
