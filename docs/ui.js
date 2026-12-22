// Buttons, dialogs and putting HTML on the page.
import { ic } from './icons.js';
import { $, esc } from './state.js';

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

export const dialog = () => $('dlg');
export function open(html, cls = '') {
  const d = dialog();
  d.className = cls; d.innerHTML = html; painted.set(d, html);
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}
export const shut = () => dialog().close();
export const closer = `<button class="icon x" type="button" data-a="shut" aria-label="Close">${ic('close')}</button>`;
/** A plain message in a dialog. */
export const sheet = (title, body, action = '') => open(`<div class="st">${closer}<h2>${title}</h2>${body}<div class="two">${action ? `<button data-a="shut">Close</button>${action}` : '<button class="main span" data-a="shut">OK</button>'}</div></div>`);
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
