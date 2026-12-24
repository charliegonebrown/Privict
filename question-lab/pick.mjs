// Picks the best questions of the day. A new site needs forty good questions, not five hundred, or the bets get spread too thin.
// What people care about is measured by what they read on Wikipedia. Nobody else's betting numbers are used.
import { DAY, clamp, date, plain, ymd } from './lib.mjs';
import { views } from './lists.mjs';
import { SHAPES } from './shapes.mjs';

const LEAGUE = { nfl: 'National Football League', nba: 'National Basketball Association', nhl: 'National Hockey League', epl: 'Premier League', championship: 'EFL Championship', laliga: 'La Liga', seriea: 'Serie A', bundesliga: 'Bundesliga', ligue1: 'Ligue 1', primeira: 'Primeira Liga', eredivisie: 'Eredivisie', ucl: 'UEFA Champions League', uel: 'UEFA Europa League' };
const COIN = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana (blockchain platform)', XRP: 'XRP Ledger', BNB: 'Binance', DOGE: 'Dogecoin', HYPE: 'Hyperliquid', ZEC: 'Zcash' };
const BANK = { Fed: 'Federal Reserve', ECB: 'European Central Bank', BoE: 'Bank of England' }, MARKET = { SP500: 'S&P 500', BRENT: 'Brent Crude', US10Y: 'United States Treasury security' };
/** The Wikipedia pages that show how many people care about a question. */
export function pages(x) {
  const k = x.key;
  if (x.kind === 'game') return [LEAGUE[k.league]]; if (x.kind === 'above' || x.kind === 'touch') return [COIN[k.s]]; if (x.kind === 'bank') return [BANK[k.bank]]; if (x.kind === 'market') return [MARKET[k.series]];
  if (['leader', 'cabinet', 'vote', 'award', 'slam'].includes(x.kind)) return [k.page || k.name || k.who]; if (x.kind === 'bowl') return ['Super Bowl LXI', k.team]; if (x.kind === 'film' || x.kind === 'cinema') return [k.page || k.film]; if (x.kind === 'music') return [k.singer]; if (x.kind === 'fight') return k.pages; if (x.kind === 'arena') return ['ChatGPT'];
  if (x.kind === 'news' && k.slots) return Object.entries(k.slots).filter(([s]) => SHAPES[k.form]?.slots[s] !== 'job').map(([, v]) => v);
  return [];
}
// How the forty are shared out, so the list never turns into one long list of football or coins.
export const MIX = [
  { name: 'Games', most: 9, has: x => x.kind === 'game' }, { name: 'World and politics', most: 8, has: x => x.kind === 'news' && ['World', 'Politics', 'Crime'].includes(x.c) }, { name: 'Coins', most: 6, has: x => ['above', 'touch'].includes(x.kind) },
  { name: 'Leaders and ministers', most: 4, has: x => ['leader', 'cabinet'].includes(x.kind) }, { name: 'Money', most: 3, has: x => ['bank', 'market'].includes(x.kind) }, { name: 'Film and music', most: 2, has: x => ['film', 'cinema', 'music', 'award'].includes(x.kind) || (x.kind === 'news' && x.c === 'Entertainment') },
  { name: 'Elections', most: 2, has: x => x.kind === 'vote' }, { name: 'Tech', most: 2, has: x => x.kind === 'arena' || (x.kind === 'news' && x.c === 'Tech') }, { name: 'Big sport events', most: 3, has: x => ['bowl', 'slam', 'fight'].includes(x.kind) || (x.kind === 'news' && x.c === 'Sport') }, { name: 'Weather', most: 1, has: x => x.kind === 'temp' },
];
/** Questions about the same thing share this, so only one of them is picked. */
export function topicOf(x) {
  const k = x.key;
  if (x.kind === 'above' || x.kind === 'touch') return `coin ${k.s} ${x.kind} ${x.by - (k.from || x.close) < 2 * DAY ? 'day' : x.by - k.from < 9 * DAY ? 'week' : 'month'}`; if (x.kind === 'bank') return `bank ${k.bank} ${k.day}`; if (x.kind === 'vote') return `vote ${k.country}`; if (x.kind === 'award') return `award ${k.show}`; if (x.kind === 'film' || x.kind === 'cinema') return `film ${plain(k.film)}`;
  if (x.kind === 'market') return `market ${k.series}`; if (x.kind === 'arena' || x.kind === 'bowl') return x.kind; if (x.kind === 'slam') return `slam ${k.event} ${k.sex}`; if (x.kind === 'leader') return `leader ${k.country}`;
  return x.id;
}
const BIG_CITIES = ['New York', 'London', 'Los Angeles', 'Tokyo', 'Paris', 'Chicago', 'Lagos', 'Miami'];
/** Scores every question by how much people care, how soon it is decided and how open it is. `heat` is how often the news mentioned it this week. */
export async function interest(list, now) {
  const seen = await views(list.flatMap(pages).filter(Boolean), now), out = new Map(), crowd = new Map(); for (const x of list) if (x.kind === 'game') { const d = `${x.key.league} ${x.key.day}`; crowd.set(d, (crowd.get(d) || 0) + 1); }
  for (const x of list) {
    let v = Math.max(0, ...pages(x).filter(Boolean).map(seen)); const k = x.key, open = 1 - Math.abs(x.p - 50) / 90;
    if (x.kind === 'game') { const days = (x.close - now) / DAY; v *= 0.6 ** Math.max(0, days - 0.5) * (1 + clamp(((k.strength || 1500) - 1500) / 200, -0.4, 0.8)) / Math.sqrt(crowd.get(`${k.league} ${k.day}`)); } // ten games on one day share the attention
    if (x.kind === 'above' || x.kind === 'touch') v *= (x.by - now < 9 * DAY ? 1.2 : 1);
    if (x.kind === 'leader') v *= 1 + 0.6 * Math.min(4, k.trouble || 0) + 0.02 * Math.min(40, k.heat || 0); if (x.kind === 'temp') v = 100 - 10 * (BIG_CITIES.includes(k.city) ? BIG_CITIES.indexOf(k.city) : 9);
    if (x.kind === 'news') { const people = Object.entries(k.slots || {}).filter(([s]) => ['person', 'company', 'thing', 'club'].includes(SHAPES[k.form]?.slots[s])).map(([, n]) => seen(n)); v = Math.max(0, ...people) + 9_000 * Math.log2(1 + (k.told || 0)) + 4_000; }
    out.set(x.id, v * (0.35 + 0.65 * Math.max(0, open)));
  }
  return out;
}
/** The questions of the day, best first. */
export function pick(list, score, size = 40) {
  const chosen = [], topics = new Set(), pairs = new Map(), coins = new Map(), take = x => { const t = topicOf(x); if (topics.has(t)) return false; if (x.key.s) { const c = coins.get(x.key.s) || 0; if (c >= (x.key.s === 'BTC' ? 3 : 1)) return false; coins.set(x.key.s, c + 1); } const pair = x.kind === 'news' ? Object.values(x.key.slots || {}).map(plain).sort().join(' ') : null; if (pair && (pairs.get(pair) || 0) >= 2) return false; topics.add(t); if (pair) pairs.set(pair, (pairs.get(pair) || 0) + 1); chosen.push(x); return true; };
  const best = [...list].sort((a, b) => (score.get(b.id) || 0) - (score.get(a.id) || 0));
  for (const group of MIX) { let n = 0; for (const x of best.filter(group.has)) { if (n >= group.most) break; if (take(x)) n++; } }
  // Too few good ones in a group? The most read of the rest fill the gap.
  for (const x of best) { if (chosen.length >= size) break; if (x.kind !== 'temp') take(x); }
  // Mix the groups, best first in each, the way a front page would.
  const left = MIX.map(g => chosen.filter(g.has).sort((a, b) => (score.get(b.id) || 0) - (score.get(a.id) || 0))), out = [], used = new Set();
  while (out.length < chosen.length) for (const l of left) { const x = l.find(y => !used.has(y.id)); if (x) { used.add(x.id); out.push(x); } }
  return out;
}
export { date, ymd };
