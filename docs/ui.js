// Buttons, dialogs and putting HTML on the page.
import { ic } from './icons.js';
import { $, calm, esc } from './state.js';

export const button = (a, id, label, cls = '', extra = '') => `<button class="${cls}" data-a="${a}" data-id="${id}" ${extra}>${label}</button>`;
export const iconButton = (a, id, icon, label, extra = '') => `<button class="icon" data-a="${a}" data-id="${id}" aria-label="${label}" title="${label}" ${extra}>${ic(icon)}</button>`;
export const empty = (title, body, action = '') => `<div class="empty"><h3>${title}</h3><p>${body}</p>${action}</div>`;

/** Puts HTML in an element only when it changed, and keeps the scroll position of its sideways lists. */
const painted = new WeakMap();
export function paint(el, html) {
  if (!el || painted.get(el) === html) return false;
  const rails = [...el.querySelectorAll('[data-rail]')].map(r => [r.dataset.rail, r.scrollLeft]), focus = el.contains(document.activeElement) && document.activeElement.dataset.a ? document.activeElement.dataset : null;
  painted.set(el, html); el.innerHTML = html;
  for (const [name, x] of rails) { const r = x && el.querySelector(`[data-rail="${name}"]`); if (r) r.scrollLeft = x; }
  if (focus) [...el.querySelectorAll(`[data-a="${focus.a}"]`)].find(x => x.dataset.id === focus.id && x.dataset.s === focus.s)?.focus({ preventScroll: true });
  return true;
}

// ---- dialogs. On phones they are sheets that slide up from the bottom and can be dragged down.
export const dialog = () => $('dlg');
export const phone = matchMedia('(max-width:639.98px)');
/** Dragged down so that only its top shows. The page behind a bet slip (class "live") can be used meanwhile. */
export const lowered = () => dialog().dataset.at === 'low';
/** Sheets with something to fill in stop there first. The others just leave. */
const canRest = () => phone.matches && !!dialog().querySelector('form');
const grip = html => (html.includes('<form') ? `<button class="grip" type="button" data-a="lower" aria-label="Show everything" aria-expanded="${!lowered()}"></button>` : '<i class="grip" aria-hidden="true"></i>') + html;
/** How far down the sheet rests now, in pixels. */
const depth = d => (lowered() ? d.offsetHeight - parseFloat(d.style.getPropertyValue('--low')) : 0);
let frame;
function settle(d) { cancelAnimationFrame(frame); delete d.dataset.at; d.style.translate = ''; d.style.removeProperty('--shade'); }
/**
 * Slides the sheet between two depths, then lets it rest there or calls `after`. It moves frame by frame, not with
 * a CSS transition, so a finger can catch it at any moment and it still ends in the right place after a slow frame.
 */
function glide(d, from, to, after = null) {
  cancelAnimationFrame(frame);
  d.querySelector('.grip')?.setAttribute('aria-expanded', !lowered());
  const start = performance.now(), dark = Number(d.style.getPropertyValue('--shade') || 1);
  const tick = now => {
    const part = calm.matches ? 1 : Math.min(1, Math.max(0, (now - start) / 280)), eased = 1 - (1 - part) ** 4;
    d.style.translate = `0 ${(from + (to - from) * eased).toFixed(1)}px`;
    if (after) d.style.setProperty('--shade', (dark * (1 - eased)).toFixed(3));
    if (part < 1) frame = requestAnimationFrame(tick); else if (after) after(); else d.style.translate = '';
  };
  tick(start);
}

export function open(html, cls = '') {
  const d = dialog(), was = lowered(), from = depth(d);
  settle(d);
  const all = grip(html);
  d.className = cls; d.innerHTML = all; painted.set(d, all);
  if (was) d.close();
  const fresh = !d.open;
  if (fresh) d.showModal();
  d.scrollTop = 0;
  if (fresh) glide(d, was ? from : phone.matches ? d.offsetHeight : 24, 0);
}
/** Shows new content in the sheet, wherever it is. */
export const recast = html => paint(dialog(), grip(html));
export function shut() { settle(dialog()); dialog().close(); }
/** Slides the sheet away before shutting it. */
export function leave(from = null) {
  const d = dialog();
  if (d.open && phone.matches) glide(d, from ?? depth(d), d.offsetHeight, shut); else shut();
}
export function lower(from = null) {
  const d = dialog(), start = from ?? depth(d), live = d.classList.contains('live');
  if (!canRest()) { leave(start); return; }
  if (d.contains(document.activeElement)) document.activeElement.blur(); // puts the keyboard away
  d.scrollTop = 0;
  const top = d.getBoundingClientRect().top, end = d.querySelector(live ? '.pick' : 'h2').getBoundingClientRect().bottom, under = live ? $('nav').offsetHeight : parseFloat(getComputedStyle(d).paddingBottom) - 22;
  d.style.setProperty('--low', `${end - top + 14 + under}px`); d.style.setProperty('--shade', 0);
  const modal = !lowered(), y = scrollY;
  d.dataset.at = 'low';
  if (live && modal) { d.close(); d.show(); if (scrollY !== y) scrollTo(0, y); } // focus moves here, the page must not
  glide(d, start, depth(d));
}
export function raise(from = null) {
  const d = dialog(), was = lowered(), start = from ?? depth(d);
  settle(d);
  if (was && d.classList.contains('live')) { d.close(); d.showModal(); }
  glide(d, start, 0);
}
phone.addEventListener('change', () => { if (lowered()) raise(0); });

/** Follows a finger. Nothing happens until it is clear that the person is dragging the sheet, not tapping or scrolling. */
function watchDrags(d) {
  let drag = null;
  const scrolled = el => { for (let x = el; x && x !== d.parentElement; x = x.parentElement) if (x.scrollTop > 0) return true; return false; };
  d.addEventListener('touchstart', e => {
    drag = null;
    if (e.touches.length > 1 || !phone.matches || d.classList.contains('still') || (e.target === document.activeElement && e.target.matches('input,textarea'))) return;
    const { clientX: x, clientY: y } = e.touches[0];
    drag = { x, y, from: depth(d), now: depth(d), scrolled: scrolled(e.target), last: [], outside: e.target === d && y < d.getBoundingClientRect().top };
  }, { passive: true });
  d.addEventListener('touchmove', e => {
    if (!drag) return;
    const { clientX, clientY } = e.touches[0], dx = clientX - drag.x, dy = clientY - drag.y;
    if (!drag.on) {
      if (Math.hypot(dx, dy) < 4) return;
      if (drag.outside || Math.abs(dx) > Math.abs(dy) || (dy < 0 ? !lowered() : drag.scrolled)) { drag = null; return; }
      drag.on = true; cancelAnimationFrame(frame);
    }
    if (e.cancelable) e.preventDefault();
    drag.now = Math.max(0, drag.from + dy);
    drag.last = [...drag.last.filter(([t]) => e.timeStamp - t < 90), [e.timeStamp, clientY]];
    d.style.translate = `0 ${drag.now}px`;
    if (!lowered()) d.style.setProperty('--shade', Math.max(0, 1 - drag.now / (d.offsetHeight * 0.6)).toFixed(3));
  }, { passive: false });
  const drop = e => {
    const was = drag; drag = null;
    if (!was?.on) return;
    const { now, last } = was, [t, y] = last[0], [end, stop] = last.at(-1), speed = end > t && e.timeStamp - end < 90 ? (stop - y) / (end - t) : 0; // pixels a millisecond
    if (!canRest()) { if (speed > 0.4 || now > d.offsetHeight * 0.3) leave(now); else raise(now); return; }
    if (lowered()) { if (speed > 0.4 || now > was.from + 50) leave(now); else if (speed < -0.3 || now < was.from - 40) raise(now); else lower(now); return; }
    // Coming from the top it rests first, unless it was dragged almost all the way.
    if (now > d.offsetHeight - 90) leave(now); else if (speed > 0.4 || now > 70) lower(now); else raise(now);
  };
  for (const end of ['touchend', 'touchcancel']) d.addEventListener(end, drop);
}
watchDrags(dialog());

/** The way out of every dialog. The word is only for screen readers. */
export const closer = `<button class="icon x" type="button" data-a="shut" aria-label="Close">${ic('close')}</button>`;
/** A plain message in a dialog. */
export const sheet = (title, body, action = '') => open(`<div class="st">${closer}<h2>${title}</h2>${body}<div class="stack">${action || '<button class="main" data-a="shut">OK</button>'}</div></div>`);
export const confirm = (title, body, a, id, label, s = '') => sheet(esc(title), `<p>${esc(body)}</p>`, button(a, id, esc(label), 'main', `data-s="${s}"`));
/** Shown while a transaction is on its way. */
export const working = (title, body, steps = null) => open(`<div class="st busy"><div class="blink" aria-hidden="true"><i></i><i></i></div><h2>${title}</h2><p class="dim">${body}</p>${steps || ''}</div>`, 'still');

let timer;
export function toast(html) {
  $('toast').innerHTML = html; clearTimeout(timer);
  timer = setTimeout(() => { $('toast').innerHTML = ''; }, 6000);
}
export async function copy(text, done = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(esc(done)); } catch { open(`<div class="st">${closer}<h2>Copy this</h2><textarea readonly rows="4">${esc(text)}</textarea></div>`); }
}
/** The phone's own share sheet, or a copied link where there isn't one. */
export async function share(title, url) {
  if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ title, url }); return; } catch (error) { if (error.name === 'AbortError') return; } }
  await copy(url, 'Link copied');
}
