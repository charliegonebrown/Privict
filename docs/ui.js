// Buttons, dialogs and putting HTML on the page.
import { LOGO, ic } from './icons.js';
import { $, calm, esc } from './state.js';

export const button = (a, id, label, cls = '', extra = '') => `<button class="${cls}" data-a="${a}" data-id="${id}" ${extra}>${label}</button>`;
export const iconButton = (a, id, icon, label, extra = '') => `<button class="icon" data-a="${a}" data-id="${id}" aria-label="${label}" title="${label}" ${extra}>${ic(icon)}</button>`;
export const empty = (title, body, action = '') => `<div class="empty"><h3>${title}</h3><p>${body}</p>${action}</div>`;

/** Puts HTML in an element only when it changed, and keeps the scroll position of the lists in it. */
const painted = new WeakMap();
export function paint(el, html) {
  if (!el || painted.get(el) === html) return false;
  const rails = [...el.querySelectorAll('[data-rail]')].map(r => [r.dataset.rail, r.scrollLeft, r.scrollTop]), focus = el.contains(document.activeElement) && document.activeElement.dataset.a ? document.activeElement.dataset : null;
  painted.set(el, html); el.innerHTML = html;
  for (const [name, x, y] of rails) { const r = (x || y) && el.querySelector(`[data-rail="${name}"]`); if (r) { r.scrollLeft = x; r.scrollTop = y; } }
  if (focus) [...el.querySelectorAll(`[data-a="${focus.a}"]`)].find(x => x.dataset.id === focus.id && x.dataset.s === focus.s)?.focus({ preventScroll: true });
  return true;
}

// ---- dialogs. On phones they are sheets that slide up from the bottom and can be dragged down.
export const dialog = () => $('dlg');
export const phone = matchMedia('(max-width:639.98px)');
/** Dragged down so that only its title shows. */
export const lowered = () => dialog().dataset.at === 'low';
/** Forms stop there first, so nothing typed gets lost. The others just leave. That includes the bet slip, because it keeps what is in it. */
const canRest = () => phone.matches && !!dialog().querySelector('form:not(.slip)');
const grip = html => (!html.includes('<form') ? '<i class="grip" aria-hidden="true"></i>' : html.includes('class="slip') ? '<button class="grip" type="button" data-a="lower" aria-label="Back to the markets"></button>' : `<button class="grip" type="button" data-a="lower" aria-label="Show everything" aria-expanded="${!lowered()}"></button>`) + html;
/** How far down the sheet rests now, in pixels. */
const depth = d => (lowered() ? d.offsetHeight - parseFloat(d.style.getPropertyValue('--low')) : 0);
let frame;
function settle(d) { cancelAnimationFrame(frame); delete d.dataset.at; delete d.dataset.leaving; d.style.translate = ''; d.style.removeProperty('--shade'); }
/** On its way out, so what is in it shouldn't change any more. */
export const leaving = () => dialog().dataset.leaving !== undefined;
/**
 * Slides the sheet between two depths, then lets it rest there or calls `after`. It moves frame by frame, not with
 * a CSS transition, so a finger can catch it at any moment and it still ends in the right place after a slow frame.
 */
function glide(d, from, to, after = null) {
  cancelAnimationFrame(frame);
  if (canRest()) d.querySelector('.grip')?.setAttribute('aria-expanded', !lowered());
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
  d.className = cls; painted.set(d, all);
  // The celebration keeps playing while the ticket is put in place behind it.
  const party = d.querySelector(':scope > .yay');
  if (party) { while (d.firstChild !== party) d.firstChild.remove(); party.insertAdjacentHTML('beforebegin', all); } else d.innerHTML = all;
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
  if (d.open && phone.matches) { d.dataset.leaving = ''; glide(d, from ?? depth(d), d.offsetHeight, shut); } else shut();
}
export function lower(from = null) {
  const d = dialog(), start = from ?? depth(d);
  if (!canRest()) { leave(start); return; }
  if (d.contains(document.activeElement)) document.activeElement.blur(); // puts the keyboard away
  d.scrollTop = 0;
  const top = d.getBoundingClientRect().top, end = d.querySelector('h2').getBoundingClientRect().bottom, under = parseFloat(getComputedStyle(d).paddingBottom) - 22;
  d.style.setProperty('--low', `${end - top + 14 + under}px`); d.style.setProperty('--shade', 0);
  d.dataset.at = 'low';
  glide(d, start, depth(d));
}
export function raise(from = null) {
  const d = dialog(), start = from ?? depth(d);
  settle(d);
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
export const working = (title, body, steps = null) => open(`<div class="st busy"><div class="blink">${LOGO}</div><h2>${title}</h2><p class="dim">${body}</p>${steps || ''}</div>`, 'still');

const wait = ms => new Promise(done => setTimeout(done, ms));
/**
 * After a bet, the waiting logo grows until it fills the view, blinks, says it worked, and lands on the ticket.
 * `html` is the sheet with the ticket. A tap skips to it.
 */
export async function celebrate(html, title, line) {
  const d = dialog(), eye = d.open && d.querySelector('.blink svg')?.getBoundingClientRect();
  const finish = () => { const h = d.querySelector('h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } };
  if (!eye || calm.matches) { open(html); finish(); return; }
  const yay = document.createElement('div'), W = innerWidth, H = innerHeight, x = W / 2, y = phone.matches ? H * 0.4 : H / 2 - 40, size = Math.min(210, W * 0.5), R = phone.matches ? Math.hypot(x, H - y) + 8 : 300;
  const set = vars => { for (const [name, value] of Object.entries(vars)) yay.style.setProperty(`--${name}`, value); };
  const round = (cx, cy, r) => `${cy - r}px ${W - cx - r}px ${H - cy - r}px ${cx - r}px round ${r}px`, middle = r => [r.left + r.width / 2, r.top + r.height / 2];
  const [ex, ey] = middle(eye);
  set({ x: `${x}px`, y: `${y}px`, size: `${size}px`, full: round(x, y, R), from: round(ex, ey, 46), fx: `${ex - x}px`, fy: `${ey - y}px`, fs: eye.width / size });
  yay.className = 'yay'; yay.ariaHidden = 'true';
  const lashes = [-66, -40, -13, 13, 40, 66].flatMap(a => [a, a + 180]).map(a => `<i style="--a:${a}deg;--d:${(size * (0.43 + 0.13 * (Math.abs(((a + 90) % 180) - 90) / 66) ** 2)).toFixed()}px"></i>`).join('');
  yay.innerHTML = `<div class="yay-eye">${LOGO}</div>${lashes}<p><b>${title}</b><span>${line}</span></p>`;
  const tapped = new Promise(done => yay.addEventListener('click', e => { e.stopPropagation(); done(true); }));
  yay.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
  d.append(yay);
  await Promise.race([wait(430), tapped]);
  open(html);
  const t = d.querySelector('.ticket').getBoundingClientRect(), mark = d.querySelector('.ticket svg').getBoundingClientRect(), [mx, my] = middle(mark);
  set({ to: `${t.top}px ${W - t.right}px ${H - t.bottom}px ${t.left}px round 18px`, tx: `${mx - x}px`, ty: `${my - y}px`, ts: mark.width / size });
  if (!(await Promise.race([wait(1250), tapped]))) { yay.classList.add('land'); await Promise.race([wait(660), tapped]); }
  yay.remove(); finish();
}

// ---- choices in forms
/** A few answers to pick one from, all in view. Browsers show a <select> in their own look, over the whole page on phones. */
export const choice = (name, label, list, picked, cls = '') => `<fieldset class="choice ${cls}"><legend>${label}</legend><div>${list.map(([value, text]) => `<label><input type="radio" name="${name}" value="${value}" ${value === picked ? 'checked' : ''}><span>${text}</span></label>`).join('')}</div></fieldset>`;
export const chosen = name => dialog().querySelector(`[name="${name}"]:checked`)?.value;

let timer;
export function toast(html) {
  const t = $('toast');
  clearTimeout(timer); t.innerHTML = html;
  // As a popover it also shows above an open sheet.
  try { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } catch { /* older browsers show it below */ }
  timer = setTimeout(() => { t.innerHTML = ''; try { t.hidePopover(); } catch { /* it was never above */ } }, 6000);
}
export async function copy(text, done = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(esc(done)); } catch { open(`<div class="st">${closer}<h2>Copy this</h2><textarea readonly rows="4">${esc(text)}</textarea></div>`); }
}
/** The phone's own share sheet, or a copied link where there isn't one. */
export async function share(title, url) {
  if (navigator.share && matchMedia('(pointer:coarse)').matches) { try { await navigator.share({ title, url }); return; } catch (error) { if (error.name === 'AbortError') return; } }
  await copy(url, 'Link copied');
}
