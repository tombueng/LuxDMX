// Too old a browser for the sequencer (R42-10): checked before the app's own code, which needs
// ES2022 (structuredClone, Array.at, Object.hasOwn: Safari 15.4, Chrome 98) and CSS color-mix()
// (Safari 16.2, Chrome 111, Firefox 113), :has() and container queries. Without them the page came
// up blank or with frames and backgrounds missing, and nothing said why. A plain script (no module,
// nothing new in it, so an old browser runs it), a file of its own because the page's
// Content-Security-Policy allows no inline script. It says so in #app and tells the app not to start
// (src/main.ts reads window.__luxdmxTooOld). Keep it in old JavaScript: var, no arrows.
(function () {
  var miss = [];
  var has = function (prop, value) { try { return !!(window.CSS && CSS.supports && CSS.supports(prop, value)); } catch (e) { return false; } };
  if (typeof window.structuredClone !== 'function') miss.push('structuredClone');
  if (!Array.prototype.at) miss.push('Array.at');
  if (!Object.hasOwn) miss.push('Object.hasOwn');
  if (!has('color', 'color-mix(in srgb, red, blue)')) miss.push('CSS color-mix');
  var sel = false;
  try { sel = !!(window.CSS && CSS.supports && CSS.supports('selector(:has(a))')); } catch (e) { sel = false; }
  if (!sel) miss.push('CSS :has');
  if (!has('container-type', 'inline-size')) miss.push('CSS container queries');
  if (!miss.length) return;
  window.__luxdmxTooOld = miss;
  var root = document.getElementById('app');
  if (!root) return;
  var ua = navigator.userAgent || '';
  var apple = /iPad|iPhone|iPod/.test(ua) || (ua.indexOf('Macintosh') >= 0 && navigator.maxTouchPoints > 1);
  var box = document.createElement('div');
  box.setAttribute('role', 'alert');
  box.setAttribute('data-too-old', miss.join(', '));
  box.style.cssText = 'max-width:34rem;margin:12vh auto;padding:1.2rem 1.4rem;font:16px/1.5 system-ui,-apple-system,sans-serif;color:#e8edf5;background:#1a2130;border:1px solid #f33abc;border-radius:10px';
  var h = document.createElement('h1');
  h.style.cssText = 'margin:0 0 .6rem;font-size:1.3rem';
  h.textContent = 'This browser is too old for the LuxDMX Sequencer';
  var p = document.createElement('p');
  p.style.margin = '0 0 .6rem';
  p.textContent = 'It needs Safari 16.2 (iPadOS or iOS 16.2), Chrome or Edge 111, or Firefox 113, or newer.';
  var q = document.createElement('p');
  q.style.margin = '0 0 .6rem';
  q.textContent = apple
    ? 'On an iPad or iPhone: Settings, General, Software Update. One that can\'t update any more (an iPad Air 2 or mini 4 stays on 15): use a computer, or a newer tablet.'
    : 'Update the browser (in its menu: Help, About), or open this page in a newer one.';
  var m = document.createElement('p');
  m.style.cssText = 'margin:0;font-size:.8rem;color:#9aa6b8';
  m.textContent = 'Missing here: ' + miss.join(', ') + '.';
  box.appendChild(h); box.appendChild(p); box.appendChild(q); box.appendChild(m);
  root.appendChild(box);
})();
