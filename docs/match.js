// Matches a pitched question to one on Polymarket, so its result can be posted automatically.
// Used by the app and the scripts. People always make the final choice.
export const list = v => { try { return Array.isArray(v) ? v : JSON.parse(v || '[]'); } catch { return []; } };
export const time = v => v ? Date.parse(String(v).replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')) : NaN;
export const yesPrice = m => Number(list(m.outcomePrices)[0]);
/** Betting stops at kick-off for games, otherwise at the market's end date. */
export const closeTime = m => Math.min(...[time(m.endDate), time(m.gameStartTime)].filter(Number.isFinite));

const SCALE = { k: 1e3, m: 1e6, b: 1e9 };
const plain = q => q.toLowerCase()
  .replace(/(\d),(?=\d{3})/g, '$1')
  .replace(/(\d+(?:\.\d+)?)([kmb])\b/g, (_, n, s) => String(Math.round(n * SCALE[s])))
  .replace(/%/g, ' percent ').replace(/(^|\s)[-−](?=\d)/g, ' minus ')
  .replace(/[^\p{L}\p{N}.]+/gu, ' ').replace(/\.(?!\d)/g, ' ').replace(/\s+/g, ' ').trim();
const SMALL = new Set('will the a an and or to of in on at by for be is it end who than more less have with from what this that'.split(' '));
const words = q => new Set(plain(q).split(' ').filter(w => w && !SMALL.has(w)));
// Words that change what a question means.
const MEANING = /^([\d.]+|jan\w*|feb\w*|march|april|may|june?|july?|aug\w*|sept?\w*|oct\w*|nov\w*|dec\w*|not?|never|minus|percent|before|after|above|below|over|under|reach|dip|least|most)$/;
const meaning = q => [...new Set(plain(q).split(' ').filter(w => MEANING.test(w)))].sort().join();

export const searchQuery = q => `?q=${encodeURIComponent(q.slice(0, 140))}&events_status=active&limit_per_type=4&search_tags=false&search_profiles=false`;

/**
 * The best open YES/NO questions for `q`, at most three. `exact` means the same wording.
 * `differs` warns that a number, date or word like "not" isn't the same.
 */
export function suggest(result, q, now, { from = 3600, to = 400 * 86400, allowed = () => true } = {}) {
  const want = words(q), found = [];
  if (!want.size) return found;
  for (const event of result?.events || []) for (const m of event.markets || []) {
    const text = String(m.question || '').trim(), p = yesPrice(m), close = Math.floor(closeTime(m) / 1000);
    if (list(m.outcomes).join() !== 'Yes,No' || !m.active || m.closed || m.acceptingOrders === false) continue;
    if (!(p > 0.03 && p < 0.97) || !(close > now + from && close < now + to)) continue;
    if (!/^.{10,130}\?$/.test(text) || new TextEncoder().encode(text).length > 140 || !allowed(`${event.title || ''} ${text}`)) continue;
    const own = words(text), all = words(`${event.title || ''} ${text}`);
    const covered = [...want].filter(w => all.has(w)).length / want.size;
    if (covered < 0.6) continue;
    const both = [...want].filter(w => own.has(w)).length;
    const exact = plain(text) === plain(q);
    found.push({
      pm: String(m.id), q: text, e: String(event.title || '').trim().slice(0, 100), close, p: Math.round(p * 100), s: 'Polymarket result',
      exact, differs: !exact && meaning(text) !== meaning(q), score: (exact ? 9 : 0) + covered + both / (want.size + own.size - both),
    });
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 3);
}
