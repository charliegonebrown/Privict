// Compares our questions with the yardstick, and answers the yardstick's finished questions from our own sources.
import { COINS } from './sources.mjs';
import { last } from './fights.mjs';
import { sameStory } from './shapes.mjs';
import { DAY, HOUR, MONTHS, midnight, plain, ymd } from './lib.mjs';

const NY = 'America/New_York', LEAGUE = { nba: 'nba', nhl: 'nhl', nfl: 'nfl', epl: 'epl', elc: 'championship', lal: 'laliga', sea: 'seriea', bun: 'bundesliga', fl1: 'ligue1', por: 'primeira', ere: 'eredivisie', ucl: 'ucl', uel: 'uel' };
const list = v => { try { return JSON.parse(v || '[]'); } catch { return []; } };
export const yesPrice = m => Number(list(m.p)[0]);
const coin = Object.fromEntries(Object.entries(COINS).map(([s, n]) => [n.toLowerCase(), s])), num = t => Number(String(t).replace(/,/g, '').replace(/k$/i, 'e3'));
const dayOf = (text, near) => { const [, m, d, y] = String(text).match(new RegExp(`(${MONTHS.join('|')}) (\\d{1,2})(?:, (20\\d\\d))?`)) || []; if (!m) return null; const month = MONTHS.indexOf(m), year = Number(y) || new Date(near).getUTCFullYear(); return `${year}-${String(month + 1).padStart(2, '0')}-${d.padStart(2, '0')}`; };

const FILLER = new Set('fc afc cf cd ud sd ac as sc ssc rc rcd sl sv tsg vfb vfl bv the club de of and calcio 1 04 05 1846 1899 1909'.split(' ')), ALIAS = [[/internazionale( milano)?/, 'inter milan'], [/hotspur|wanderers|hove albion|albion|futbol/g, ''], [/wolverhampton|wolves/, 'wolverhampton'], [/bayern munchen/, 'bayern munich'], [/olympique lyonnais/, 'lyon'], [/olympique de marseille/, 'marseille'], [/deportivo alaves/, 'alaves'], [/sporting clube de portugal|sporting lisbon/, 'sporting cp'], [/monchengladbach/, 'monchengladbach']];
const parts = name => { let t = plain(name); for (const [a, b] of ALIAS) t = t.replace(a, b); return new Set(t.split(' ').filter(w => w && !FILLER.has(w))); };
/** How alike two team names are, from 0 to 1. */
export const alike = (a, b) => { const x = parts(a), y = parts(b), both = [...x].filter(w => y.has(w)).length; return both / (Math.min(x.size, y.size) || 1); };
/** Our game for one of theirs: same league, about the same time, same two teams. */
export function sameGame(e, games) {
  const league = LEAGUE[e.s.split('-')[0]], at = Date.parse(e.start || e.end || ''); if (!league || e.teams.length !== 2 || !at) return null;
  let best = null, top = 1.2; // the same two teams can meet twice in two days, so among equals the closest in time wins
  for (const g of games) {
    const apart = Math.abs(g.at - at); if (g.league.id !== league || apart > 40 * HOUR) continue;
    const score = Math.max(alike(e.teams[0], g.home) + alike(e.teams[1], g.away), alike(e.teams[1], g.home) + alike(e.teams[0], g.away));
    if (score > top || (best && score === top && apart < Math.abs(best.at - at))) { top = score; best = g; }
  }
  return best;
}

/** What an event is about, in the same terms as our own questions. Null if it isn't one of the types we can read. */
export function topic(e, games) {
  const near = Date.parse(e.end) || Date.now(), t = e.t;
  const g = sameGame(e, games); if (g) return { kind: 'game', id: `game ${g.league.id} ${g.day} ${g.home}`, game: g };
  let m;
  if ((m = t.match(/^(.+?) (?:above|below|price) .*on ([A-Z][a-z]+ \d+)/)) && coin[m[1].toLowerCase()]) { const day = dayOf(m[2], near); return { kind: 'above', id: `above ${coin[m[1].toLowerCase()]} ${day}`, s: coin[m[1].toLowerCase()], day }; }
  if ((m = t.match(/^What price will (.+?) hit(.*)\?/)) && coin[m[1].toLowerCase()]) { const s = coin[m[1].toLowerCase()], last = ymd(near - 6 * HOUR, NY); return { kind: 'touch', id: `touch ${s} ${last}`, s, last, span: m[2].trim() }; }
  if ((m = t.match(/^(?:Highest|Lowest) temperature in (.+?) on (.+?)\?/))) { const day = dayOf(m[2], near), icao = (e.d.match(/\(([A-Z]{4})\)/) || [])[1]; return { kind: /^Lowest/.test(t) ? 'low temp' : 'temp', id: `temp ${icao || m[1]} ${day}`, icao, city: m[1], day }; }
  if ((m = t.match(/^(Fed|ECB|Bank of England|BoE)\b.*(?:Decision|rates?|cut|hike)/i))) { const bank = /fed/i.test(m[1]) ? 'Fed' : /ecb/i.test(m[1]) ? 'ECB' : 'Bank of England', month = MONTHS.findIndex(x => t.includes(x)); return { kind: 'bank', id: `bank ${bank} ${month < 0 ? '' : month}`, bank, month }; }
  if (/earthquake|megaquake/i.test(t)) return { kind: 'quake', id: 'quake' };
  if (/executive orders/i.test(t)) return { kind: 'orders', id: 'orders' };
  return null;
}
/** The same id for one of our own questions. */
export function ours(x) {
  const k = x.key;
  if (x.kind === 'game') return `game ${k.league} ${k.day} ${k.home}`;
  if (x.kind === 'above') return `above ${k.s} ${ymd(k.at, NY)}`;
  if (x.kind === 'touch') return `touch ${k.s} ${ymd(k.to - 1)}`;
  if (x.kind === 'temp') return `temp ${k.icao} ${k.day}`;
  if (x.kind === 'bank') return `bank ${k.bank} ${Number(k.day.slice(5, 7)) - 1}`;
  return x.kind;
}

// ---- questions that are matched by name
/** The same two fighters, within three days. */
export const sameFight = (e, k) => { const t = ` ${plain(e.t)} `; return / vs /.test(t) && [k.a, k.b].every(n => t.includes(` ${last(n)} `)) && Math.abs((Date.parse(e.start || e.end) || 0) - Date.parse(k.day)) < 8 * DAY; };
const NAMED = new Set(['leader', 'vote', 'award', 'film', 'cinema', 'cabinet', 'music', 'slam', 'bowl', 'market', 'arena', 'fight', 'news']);
/** Is this event about the same thing as one of our questions about a leader, an election, an award or a film? */
export function named(e, x) {
  const t = ` ${plain(e.t)} `, has = w => w && t.includes(` ${plain(w)} `), k = x.key;
  if (x.kind === 'leader') return (has(k.name.split(' ').at(-1)) && /\b(out|leader|remain|removed|resign|custody)\b/.test(t)) || new RegExp(`\\b${plain(k.country)} leader`).test(t) || (has(k.country) && /leadership change/.test(t));
  if (x.kind === 'vote') return (has(k.country) || has(k.demonym)) && /election winner|presidential election|next president|1st place|first place|election margin|most seats/.test(t) && !/turnout|odds|delayed|ballot|2028|senate|governor|scheduled|place in | beat /.test(t);
  if (x.kind === 'award') return has(k.show.replace(/s$/, '')) || has(k.show) ? plain(k.category).split(' ').filter(w => w.length > 3 && !['best', 'motion', 'picture', 'film'].includes(w)).every(w => t.includes(w)) : false;
  if (x.kind === 'film') return has(k.film) && /box office|gross|weekend|worldwide|billion/.test(t) || (!!k.over && /highest grossing movie/.test(t));
  if (x.kind === 'cinema') return has(k.film) && /box office|gross|weekend|number one|domestic/.test(t);
  if (x.kind === 'cabinet') return (has(k.name.split(' ').at(-1)) && /\b(out|leaves?|remain|resigns?|fired|removed)\b/.test(t)) || /who will leave trump administration/.test(t);
  if (x.kind === 'music') return /billboard|hot 100/.test(t) && (has(k.song) || /number one|1 song|no 1/.test(t));
  if (x.kind === 'slam') return has(k.event) && (/\bwomen/.test(t) ? k.sex === "women's" : /\bmen/.test(t) ? k.sex === "men's" : true) && /winner|champion|win\b/.test(t);
  if (x.kind === 'bowl') return /pro football \d{4} champion $|super bowl (?:lxi |\d{4} )?(?:winner|champion)/.test(t);
  if (x.kind === 'market') return ({ SP500: /s p 500|\bspx\b|\bspy\b/, BRENT: /crude|\bwti\b|brent/, US10Y: /10 year treasury/ })[k.series].test(t) && !/ vs /.test(t);
  if (x.kind === 'arena') return /best ai model|1 ai model|top ai model|chatbot arena/.test(t) && !/chinese|code|coding|math|image|video/.test(t);
  if (x.kind === 'fight') return sameFight(e, k);
  if (x.kind === 'news') return sameStory(e.t, x);
  return false;
}

// ---- how much of their betting we cover
const LIMIT = 120 * DAY; // Privict doesn't list anything that locks money for longer
/** Sorts every open event into: same (we ask about it too), daily (we ask it every day, but this one has already started), far (too long for Privict) or missed. */
export function coverage(events, mine, games, now, news = new Map()) {
  const own = new Set(mine.map(ours)), byName = mine.filter(x => NAMED.has(x.kind)), cities = new Set(mine.filter(x => x.kind === 'temp').map(x => x.key.icao)), coins = new Set(mine.filter(x => x.kind === 'above').map(x => x.key.s)), dayTouch = new Set(['BTC', 'ETH']);
  return events.map(e => {
    const t = topic(e, games), end = Date.parse(e.end) || 0; let state = 'missed';
    if (t && own.has(t.id)) state = 'same';
    else if (news.has(e.id) || byName.some(x => named(e, x))) state = 'same';
    else if (t?.kind === 'temp' && cities.has(t.icao) && t.day <= ymd(now + DAY)) state = 'daily';
    else if (t?.kind === 'above' && coins.has(t.s) && end < now + DAY) state = 'daily';
    else if (t?.kind === 'touch' && /^on /.test(t.span) && dayTouch.has(t.s)) state = 'daily';
    else if (t?.kind === 'game' && end < now + 2 * HOUR) state = 'daily';
    else if (end > now + LIMIT) state = 'far';
    return { e, topic: t, state };
  });
}
/** Which of our questions each open event matches. Used to see how much of the betting a short list catches. */
export function matches(events, mine, games) {
  const byTopic = new Map(), byName = mine.filter(x => NAMED.has(x.kind)); for (const x of mine) { const k = ours(x); byTopic.set(k, [...(byTopic.get(k) || []), x.id]); }
  return events.map(e => { const t = topic(e, games), same = t && byTopic.get(t.id); return { e, ids: same || (t ? [] : byName.filter(x => named(e, x)).map(x => x.id)) }; }).filter(m => m.ids.length);
}
/** How much of the money a list of questions catches, next to the best list anyone could pick from the same questions if they already knew the bets. */
export function caught(found, picks, possible, everyone, size = picks.length) {
  const chosen = new Set(picks.map(x => x.id)), sum = l => l.reduce((a, m) => a + m.e.v24, 0), mine = sum(found.filter(m => m.ids.some(i => chosen.has(i))));
  const best = new Set(), left = [...found]; while (best.size < size && left.length) { const worth = new Map(); for (const m of left) for (const i of m.ids) worth.set(i, (worth.get(i) || 0) + m.e.v24); const [top] = [...worth].sort((a, b) => b[1] - a[1])[0]; best.add(top); for (let i = left.length - 1; i >= 0; i--) if (left[i].ids.includes(top)) left.splice(i, 1); }
  // What a blind pick would catch: the average over many random lists.
  let blind = 0, seed = 3; const ids = everyone || [...new Set(found.flatMap(m => m.ids))]; for (let r = 0; r < 200; r++) { const some = new Set(); while (some.size < Math.min(size, ids.length)) { seed = (seed * 1103515245 + 12345) % 2147483648; some.add(ids[seed % ids.length]); } blind += sum(found.filter(m => m.ids.some(i => some.has(i)))) / 200; }
  return { mine: mine / possible, blind: blind / possible, best: sum(found.filter(m => m.ids.some(i => best.has(i)))) / possible, all: sum(found) / possible };
}
/** Our starting odds next to theirs, for every question that both of us ask. */
export function odds(events, mine, games) {
  const out = [], by = new Map(); for (const x of mine) { const k = ours(x); by.set(k, [...(by.get(k) || []), x]); }
  for (const e of events) {
    const t = topic(e, games), list0 = t && by.get(t.id); if (!list0) continue;
    for (const m of e.m) {
      if (!m.live) continue; const p = yesPrice(m), names = list(m.o); if (!(p > 0.02 && p < 0.98)) continue;
      if (t.kind === 'game' && m.type === 'moneyline') { const x = list0[0], first = x.key.first === 'home' ? x.key.home : x.key.away; if (names.join() === 'Yes,No') { const w = m.q.match(/^Will (.+?) win on/); if (w && alike(w[1], first) > alike(w[1], first === x.key.home ? x.key.away : x.key.home)) out.push({ kind: 'game', q: x.q, ours: x.p, theirs: p * 100, money: m.v24 }); } else out.push({ kind: 'game', q: x.q, ours: x.p, theirs: 100 * (alike(names[0], first) >= alike(names[1], first) ? p : 1 - p), money: m.v24 }); }
      if (t.kind === 'above' || t.kind === 'touch') { const l = m.q.match(/(above|reach|hit|dip to|fall to|drop to) \$([\d,.]+)/), x = l && list0.find(y => Math.abs(y.key.level - num(l[2])) < 1e-9 && (t.kind === 'above' ? l[1] === 'above' : y.key.up === /reach|hit/.test(l[1]))); if (x) out.push({ kind: t.kind, q: x.q, ours: x.p, theirs: p * 100, money: m.v24 }); }
      if (t.kind === 'bank') { const move = /no change/i.test(m.q) ? 'hold' : /increase|hike|raise/i.test(m.q) ? 'raise' : /decrease|cut/i.test(m.q) ? 'cut' : null, x = list0.find(y => y.key.move === move); if (x && move === 'hold') out.push({ kind: 'bank', q: x.q, ours: x.p, theirs: p * 100, money: m.v24 }); }
    }
    if (t.kind === 'temp') { const x = list0[0]; let yes = 0, all = 0; for (const m of e.m) { const d = m.q.match(/be (?:between )?(-?\d+)°([CF])(?: and (-?\d+)°)?(?: or (below|higher|above))?/), v = yesPrice(m); if (!d || !(v >= 0)) continue; all += v; const low = Number(d[1]); if (d[4] === 'below' ? false : low >= x.key.level) yes += v; else if (d[3] && Number(d[3]) >= x.key.level && d[4] !== 'below') yes += v / 2; } if (all > 0.9 && all < 1.15) out.push({ kind: 'temp', q: x.q, ours: x.p, theirs: 100 * yes / all, money: e.v24 }); }
  }
  return out;
}

// ---- finished questions
const over = (m, side = 0) => { const p = list(m.p).map(Number); return m.closed && p.length === 2 && Math.max(...p) > 0.99 ? p[side] > 0.5 : null; };
/** One finished market, ready to be answered from our own sources: { topic, theirs, solve(facts) }. Null if we can't read it. */
export function finishedMarket(e, m, games) {
  const what = topic(e, games), yes = over(m); if (!what || yes === null) return null;
  if (what.kind === 'game') {
    const g = what.game, names = list(m.o); if (!g.score) return null;
    if (names.join() === 'Yes,No') { const w = m.q.match(/^Will (.+?) win on/); if (!w) return /end in a draw/.test(m.q) ? { what, yes, own: g.score[0] === g.score[1] } : null; const isHome = alike(w[1], g.home) >= alike(w[1], g.away); return { what, yes, own: isHome ? g.score[0] > g.score[1] : g.score[1] > g.score[0] }; }
    const firstHome = alike(names[0], g.home) >= alike(names[0], g.away); return { what, yes, own: firstHome ? g.score[0] > g.score[1] : g.score[1] > g.score[0] };
  }
  if (what.kind === 'above') {
    const level = m.q.match(/(above|below|less than|greater than) \$?([\d,.]+)/), two = m.q.match(/between \$?([\d,.]+) and \$?([\d,.]+)/), at = Date.parse(e.end); if ((!level && !two) || !at) return null;
    return { what, yes, price: { s: what.s, at }, test: v => (two ? v >= num(two[1]) && v < num(two[2]) : /above|greater/.test(level[1]) ? v > num(level[2]) : v < num(level[2])) };
  }
  if (what.kind === 'touch') {
    const level = m.q.match(/(reach|hit|dip to|fall to|drop to) \$([\d,.]+)/), range = what.span.match(/([A-Z][a-z]+) (\d+)(?:-(?:([A-Z][a-z]+) )?(\d+))?/); if (!level || !range || /in /.test(what.span)) return null;
    const near = Date.parse(e.end), first = dayOf(`${range[1]} ${range[2]}`, near), last = range[4] ? dayOf(`${range[3] || range[1]} ${range[4]}`, near) : first;
    return { what, yes, touch: { s: what.s, level: num(level[2]), up: /reach|hit/.test(level[1]), from: Math.max(midnight(first, NY), Date.parse(m.from) || 0), to: midnight(last, NY) + DAY } };
  }
  if (what.kind === 'temp') { const deg = m.q.match(/be (?:between )?(-?\d+)°([CF])(?: and (-?\d+)°)?(?: or (below|higher|above))?/); if (!deg || !what.icao) return null; const low = Number(deg[1]), high = deg[3] ? Number(deg[3]) : low; return { what, yes, temp: { icao: what.icao, day: what.day, unit: deg[2] }, test: v => (deg[4] === 'below' ? v <= low : deg[4] ? v >= low : v >= low && v <= high) }; }
  return null;
}

/** What kind of betting an event is, in plain words. */
export function sort({ e, topic: t }) {
  const has = (...x) => x.some(y => e.tags.includes(y));
  if (t?.kind === 'game' || e.teams.length === 2 || has('games')) return has('esports') ? 'Video game matches' : 'Sports games';
  if (has('esports')) return 'Video game matches';
  if (/Up or Down/.test(e.t)) return 'Price bets that last minutes';
  if (t?.kind === 'above' || t?.kind === 'touch') return 'Coin prices';
  if (/temperature|rain|snow|weather/i.test(e.t) || has('weather')) return 'Weather';
  if (t?.kind === 'bank' || has('fed-rates')) return 'Interest rates';
  if (/# tweets|# Truth Social|posts /.test(e.t)) return 'Counting posts';
  if (/rental price/.test(e.t)) return 'Computer chip prices';
  if (has('elections', 'world-elections', 'global-elections', 'us-presidential-election')) return 'Elections';
  if (has('stocks', 'earnings', 'commodities') || /\([A-Z]{2,6}\)/.test(e.t)) return 'Stocks, gold and oil';
  if (has('sports')) return 'Season winners';
  if (has('movies', 'music', 'awards', 'pop-culture', 'celebrities', 'culture')) return 'Films, music and famous people';
  if (has('geopolitics', 'politics', 'world', 'middle-east', 'trump', 'ukraine', 'iran')) return 'Politics and world news';
  if (has('crypto', 'crypto-prices')) return 'Crypto news';
  if (has('ai', 'tech', 'science', 'space')) return 'Technology';
  return 'Other';
}
