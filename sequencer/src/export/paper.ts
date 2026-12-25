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
