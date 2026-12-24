// Turns facts into YES/NO questions, gives each one starting odds, and can answer it later from the same source.
// Every question looks like this:
//   { id, q, c, close, by, s, p, kind, key }
//   q: the question   c: category   close: when betting ends   by: when the answer is known   s: "site: what to look for"
//   p: our own starting odds for YES, in percent   key: the facts behind it, used to answer and compare it
import { DAY, HOUR, clamp, date, midnight, normal, plain, ymd } from './lib.mjs';
import { COINS } from './sources.mjs';

const pc = x => Math.round(clamp(x, 0.01, 0.99) * 100);
const id = (...parts) => plain(parts.join(' ')).replace(/ /g, '-');

// ---- games
/** Rates teams from finished games (Elo, with a bonus for big wins). Last season counts, but less. */
export function rate(games, { k, home }) {
  const r = new Map(), get = t => r.get(t) ?? 1500;
  let fresh = false;
  for (const g of games) {
    if (!g.score) continue;
    if (g.now && !fresh) { fresh = true; for (const [t, x] of r) r.set(t, 1500 + (x - 1500) * 0.7); }
    const [a, b] = g.score, d = get(g.home) + home - get(g.away), expected = 1 / (1 + 10 ** (-d / 400)), got = a > b ? 1 : a < b ? 0 : 0.5;
    const size = a === b ? 1 : Math.log(Math.abs(a - b) + 1) * (2.2 / ((got ? d : -d) * 0.001 + 2.2)), move = k * size * (got - expected);
    r.set(g.home, get(g.home) + move); r.set(g.away, get(g.away) - move);
  }
  return Object.assign((h, a) => get(h) + home - get(a), { of: get });
}
/** The chances of a home win, a draw and an away win. */
export function chances(gap, draws) {
  if (!draws) { const h = 1 / (1 + 10 ** (-gap / 400)); return [h, 0, 1 - h]; }
  const z = gap * DRAW.slope, h = 1 / (1 + Math.exp(-(z - DRAW.gap))), a = 1 / (1 + Math.exp(-(-z - DRAW.gap)));
  return [h, 1 - h - a, a];
}
// Fitted on two seasons of nine football leagues. See fit.mjs.
export const DRAW = { slope: 0.0076, gap: 0.54 };

const the = (league, name) => (['nba', 'nhl', 'nfl'].includes(league.id) ? `the ${name}` : name);
export function gameQuestions(games, now, { days = 8 } = {}) {
  const out = [];
  for (const league of new Set(games.map(g => g.league))) {
    const own = games.filter(g => g.league === league), gap = rate(own, league);
    for (const g of own.filter(x => !x.score && x.at > now + HOUR && x.at < now + days * DAY)) {
      const [h, , a] = chances(gap(g.home, g.away), league.draws), first = league.draws && a > h ? 'away' : 'home', p = first === 'home' ? h : a;
      const x = gameQuestion(g, first, p); x.key.strength = Math.round((gap.of(g.home) + gap.of(g.away)) / 2); out.push(x);
    }
  }
  return out;
}
export const gameQuestion = (g, first, p = 0.5) => ({
  id: id(g.league.id, g.day, g.home, g.away), kind: 'game', c: 'Sport',
  q: `Will ${the(g.league, first === 'home' ? g.home : g.away)} beat ${the(g.league, first === 'home' ? g.away : g.home)} on ${date(g.at, g.league.zone)}?`,
  close: g.at, by: g.at + (g.league.draws ? 3 : 5) * HOUR, s: `${g.league.site}: Final score`, p: pc(p),
  key: { league: g.league.id, day: g.day, home: g.home, away: g.away, first, at: g.at },
});

// ---- coins
const money = x => { if (x >= 1000) return '$' + Math.round(x).toLocaleString('en-US'); const t = String(+x.toPrecision(4)), places = (t.split('.')[1] || '').length; return '$' + (places === 1 ? x.toFixed(2) : t); };
/** How much a coin moves in a day, from its last 45 days. Recent days count more. */
export function wobble(days) {
  let sum = 0, weight = 0;
  for (let i = Math.max(1, days.length - 45), n = days.length; i < n; i++) { const w = 0.95 ** (n - 1 - i), x = Math.log(days[i][4] / days[i - 1][4]); sum += w * x * x; weight += w; }
  return Math.sqrt(sum / weight);
}
export const chanceAbove = (price, level, sigma, days) => normal((Math.log(price / level) - sigma * sigma * days / 2) / (sigma * Math.sqrt(days)));
/** The chance that the price touches a level at any moment before the end. */
export const chanceTouch = (price, level, sigma, days) => clamp(2 * (1 - normal(Math.abs(Math.log(level / price)) / (sigma * Math.sqrt(days)))), 0, 1);
/** A round number that people would pick themselves. */
export function step(size) { const p = 10 ** Math.floor(Math.log10(size)); return [1, 2, 2.5, 5, 10].map(x => x * p).filter(x => x <= size * 1.3).at(-1) || p; }

const NOON = 17; // 17:00 UTC is noon in New York
export function coinQuestions(prices, now, { above = ['BTC', 'ETH', 'SOL', 'XRP'], touch = ['BTC', 'ETH', 'SOL', 'XRP', 'HYPE', 'ZEC', 'DOGE'] } = {}) {
  const out = [];
  for (const s of above) {
    const x = prices[s]; if (!x) continue;
    const sigma = wobble(x.days);
    for (let n = 1; n <= 6; n++) {
      const day = ymd(now + n * DAY), at = Date.parse(`${day}T${NOON}:00:00Z`), far = (at - now) / DAY, jump = step(x.last * sigma * 0.9), middle = Math.round(x.last / jump) * jump;
      for (const level of [middle - jump, middle, middle + jump]) {
        const p = chanceAbove(x.last, level, sigma, far);
        if (p < 0.12 || p > 0.88) continue;
        out.push({ id: id(s, 'above', level, day), kind: 'above', c: 'Crypto', q: `Will ${COINS[s]} be above ${money(level)} at ${NOON}:00 UTC on ${date(at)}?`, close: at - 6 * HOUR, by: at, s: `binance.com: ${s}/USDT price at ${NOON}:00 UTC`, p: pc(p), key: { s, level, at } });
      }
    }
  }
  const sunday = midnight(ymd(now + ((7 - new Date(now).getUTCDay()) % 7 || 7) * DAY)) + DAY, first = new Date(now), monthEnd = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1), nextEnd = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 2, 1);
  for (const s of touch) {
    const x = prices[s]; if (!x) continue;
    const sigma = wobble(x.days);
    for (const end of new Set([sunday, monthEnd, nextEnd])) {
      const from = midnight(ymd(now)) + DAY, days = (end - from) / DAY; if (days < 1.5) continue;
      const size = step(x.last * sigma * Math.sqrt(days) * 0.55);
      for (const up of [true, false]) {
        let level = up ? Math.ceil((x.last * 1.002) / size) * size : Math.floor((x.last * 0.998) / size) * size, made = 0;
        for (; made < 3 && level > 0; level += up ? size : -size) {
          const p = chanceTouch(x.last, level, sigma, days);
          if (p > 0.8) continue; if (p < 0.08) break;
          made++;
          out.push({ id: id(s, up ? 'up' : 'down', level, ymd(end - 1)), kind: 'touch', c: 'Crypto', q: `Will ${COINS[s]} ${up ? 'reach' : 'fall to'} ${money(+level.toPrecision(6))} between ${date(from).split(',')[0]} and ${date(end - 1)}?`, close: Math.round(from + (end - from) * 0.5), by: end, s: `binance.com: ${s}/USDT ${up ? 'highest' : 'lowest'} price`, p: pc(p), key: { s, level: +level.toPrecision(6), up, from, to: end } });
        }
      }
    }
  }
  // Will it get there on one single day? Only the two biggest coins, and only tomorrow.
  for (const s of ['BTC', 'ETH']) {
    const x = prices[s]; if (!x) continue;
    const from = midnight(ymd(now)) + DAY, end = from + DAY, sigma = wobble(x.days), size = step(x.last * sigma * 0.6);
    for (const up of [true, false]) for (let level = up ? Math.ceil(x.last * 1.004 / size) * size : Math.floor(x.last * 0.996 / size) * size, i = 0; i < 2; i++, level += up ? size : -size) { const p = chanceTouch(x.last, level, sigma, (end - now) / DAY); if (p > 0.08 && p < 0.8) out.push({ id: id(s, up ? 'day up' : 'day down', level, ymd(from)), kind: 'touch', c: 'Crypto', q: `Will ${COINS[s]} ${up ? 'reach' : 'fall to'} ${money(level)} on ${date(from)}?`, close: from, by: end, s: `binance.com: ${s}/USDT ${up ? 'highest' : 'lowest'} price`, p: pc(p), key: { s, level, up, from, to: end } }); }
  }
  return out;
}

// ---- weather
export const toF = c => c * 9 / 5 + 32;
const show = (c, unit) => Math.round(unit === 'F' ? toF(c) : c);
/** The temperature in one airport report. Reports carry it in tenths of a degree in a remark, or in whole degrees. */
export function reported(raw, temp) { const t = String(raw || '').match(/\bT([01])(\d{3})[01]\d{3}\b/); return t ? (t[1] === '1' ? -1 : 1) * Number(t[2]) / 10 : temp; }
/** The highest temperature in a day of airport reports, in whole degrees of the local unit. Special reports between the regular ones don't count. */
export function hottest(rows, zone, day, unit) { const own = rows.filter(r => ymd(r[0], zone) === day && !/^SPECI/.test(r[2] || '')).map(r => reported(r[2], r[1])).filter(Number.isFinite); return own.length ? show(Math.max(...own), unit) : null; }
/** By how many °C airports beat the forecast, set by hand from 39 forecasts on one evening. Check it again after a few weeks. */
const ABOVE = 0.8;
export function weatherQuestions(cities, now) {
  const out = [];
  for (const c of cities) for (const n of [1, 2]) {
    const day = ymd(now + n * DAY, c.zone), start = midnight(day, c.zone), rows = c.forecast.filter(r => ymd(r[0], c.zone) === day);
    if (rows.length < 4 || start < now + HOUR) continue;
    // The forecast is for each full hour and a whole area, so the airport's highest reading is usually a little above it.
    const inside = rows.filter(r => Number.isFinite(r[2]) && r[0] + 6 * HOUR <= start + 25 * HOUR).map(r => r[2]), peak = Math.max(...rows.map(r => r[1]), ...inside) + ABOVE, level = show(peak, c.unit), off = (c.unit === 'F' ? 1.8 : 1) * (n === 1 ? 1.1 : 1.4), exact = c.unit === 'F' ? toF(peak) : peak;
    out.push({ id: id('temp', c.icao, day), kind: 'temp', c: 'World', q: `Will it reach ${level}°${c.unit} at ${c.place}${c.place.includes(c.city) ? '' : `, ${c.city}`} on ${date(start + 12 * HOUR, c.zone)}?`, close: start, by: start + 30 * HOUR, s: `aviationweather.gov: ${c.icao} airport reports, highest temperature`, p: pc(1 - normal((level - 0.5 - exact) / off)), key: { icao: c.icao, city: c.city, day, level, unit: c.unit, zone: c.zone } });
  }
  return out;
}

// ---- central banks
/** What US government bills say about the next Fed move. A bill that runs past the meeting pays more if a rise is expected. */
export function fedOdds(bills, at, now) {
  const [head, last] = (bills || '').trim().split('\n').map(l => l.replace(/"/g, '').split(',')); if (!last) return null;
  const col = n => Number(last[head.indexOf(n)]), one = col('1 Mo'), after = [['2 Mo', 61], ['3 Mo', 91]].find(([, d]) => now + d * DAY > at + 14 * DAY); if (!after || !one) return null;
  const change = (col(after[0]) - one) * after[1] / ((now + after[1] * DAY - at) / DAY), move = clamp(Math.abs(change) / 0.25, 0.04, 0.93);
  return change > 0 ? { raise: move, cut: 0.02, hold: 0.98 - move } : { raise: 0.02, cut: move, hold: 0.98 - move };
}
export function bankQuestions({ meetings, bills }, now) {
  const out = [], seen = new Set();
  for (const m of meetings) {
    if (seen.has(m.short + (m.short === 'Fed' ? m.day : '')) || m.at > now + 100 * DAY) continue;
    seen.add(m.short + (m.short === 'Fed' ? m.day : ''));
    const odds = (m.short === 'Fed' && fedOdds(bills, m.at, now)) || { raise: 0.12, cut: 0.2, hold: 0.68 }, when = m.days || date(m.at, m.zone);
    for (const [move, words] of [['raise', 'raise interest rates'], ['cut', 'cut interest rates'], ['hold', 'keep interest rates unchanged']]) out.push({ id: id(m.short, move, m.day), kind: 'bank', c: 'World', q: `Will the ${m.bank} ${words} at its ${when} meeting?`, close: m.at - 24 * HOUR, by: m.at + HOUR, s: `${m.site}: Interest rate decision`, p: pc(odds[move]), key: { bank: m.short, day: m.day, move }, ...(m.short !== 'Fed' && { rough: true }) });
  }
  return out;
}

// ---- things that are counted
const atLeast = (n, mean) => { let p = 0, term = Math.exp(-mean); for (let i = 0; i < n; i++) { p += term; term *= mean / (i + 1); } return 1 - p; };
export function countQuestions({ quakes, orders }, now) {
  const out = [], first = new Date(now), monthEnd = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1), nextEnd = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 2, 1);
  if (quakes?.length) {
    const years = (now - quakes.reduce((a, q) => Math.min(a, q[0]), now)) / (365.25 * DAY);
    for (const size of [7, 7.5]) for (const end of [monthEnd, nextEnd]) {
      const days = (end - now) / DAY, p = atLeast(1, quakes.filter(q => q[1] >= size).length / years / 365.25 * days);
      if (days > 4 && p > 0.05 && p < 0.9) out.push({ id: id('quake', size, ymd(end - 1)), kind: 'quake', c: 'World', q: `Will there be an earthquake of magnitude ${size.toFixed(1)} or stronger anywhere by ${date(end - 1)}?`, close: Math.round(now + (end - now) * 0.6), by: end, s: `earthquake.usgs.gov: Magnitude ${size.toFixed(1)} or higher`, p: pc(p), key: { size, from: now, to: end } });
    }
  }
  if (orders?.length) {
    const from = midnight(ymd(now + ((8 - new Date(now).getUTCDay()) % 7 || 7) * DAY)), to = from + 7 * DAY, span = 90, mean = orders.filter(o => Date.parse(o.day) > now - span * DAY).length / (span - 7) * 7;
    const n = Math.max(1, Math.round(mean + 0.3));
    out.push({ id: id('orders', ymd(from), n), kind: 'orders', c: 'Politics', q: `Will the US president sign ${n === 1 ? 'an executive order' : `${n} or more executive orders`} from ${date(from)} to ${date(to - 1)}?`, close: from, by: to + 6 * DAY, s: 'federalregister.gov: Executive orders by signing date', p: pc(atLeast(n, mean)), key: { n, from, to } });
  }
  return out;
}

// ---- leaders
// A leader somewhere in the world changes about every five years, so three months are 95% safe. Signs of trouble in the news make it less so.
const TROUBLE = /resign|no confidence|impeach|withdraws? support|step(?:s|ping)? down|ousted|coup|caretaker|snap election|government collapse|overthrow|regime change/;
/** Will they still be in office? Asked about the countries that are in the news most. */
export function leaderQuestions({ leaders = [], stories = [], headlines = [] }, now, count = 40) {
  const wiki = stories.map(s => ` ${plain(`${s.topic} ${s.text}`)} `), titles = headlines.map(h => ` ${plain(h.title)} `), day = midnight(ymd(now + 98 * DAY)), monthEnd = Date.UTC(new Date(day).getUTCFullYear(), new Date(day).getUTCMonth() + 1, 1) - DAY, last = monthEnd > now + 118 * DAY ? Date.UTC(new Date(day).getUTCFullYear(), new Date(day).getUTCMonth(), 1) - DAY : monthEnd;
  const big = new Set(['United States', 'Russia', 'China', 'Iran', 'Israel', 'Ukraine', 'United Kingdom', 'France', 'Germany', 'India', 'Nigeria']);
  return leaders.map(l => {
    const land = ` ${plain(l.country)} `, name = ` ${plain(l.name.split(' ').at(-1))} `, own = titles.filter(t => t.includes(name) && (t.includes(land) || name.length > 7 || big.has(l.country))), bad = own.filter(t => TROUBLE.test(t)).length;
    // Trouble is when a good part of the news about them is about leaving, or when Wikipedia's world news says so.
    const trouble = wiki.filter(t => TROUBLE.test(t) && (t.includes(name) || t.includes(land))).length + Math.min(2, own.length > 5 ? Math.max(0, bad / own.length - 0.04) * 15 : 0);
    return { ...l, heat: wiki.filter(t => t.includes(land)).length + 3 * wiki.filter(t => t.includes(name)).length + Math.round(Math.log2(1 + own.length)) + (big.has(l.country) ? 4 : 0) + (l.shaky && own.length ? 3 : 0), trouble };
  }).filter(l => l.heat > 2).sort((a, b) => b.heat - a.heat).slice(0, count).map(l => {
    const the = /^(United|Philippines|Netherlands|Czech)/.test(l.country) ? 'the ' : '', risk = 0.19 + (l.shaky ? 0.7 : 0) + 0.3 * Math.min(3, l.trouble), job = /party/i.test(l.title) ? `${l.country}'s leader` : `${/^(President|Prime Minister|Chancellor|Premier|King|Emir|Supreme Leader|Federal Chancellor)/.test(l.title) ? l.title : 'leader'} of ${the}${l.country}`;
    return { id: id('leader', l.country, ymd(last)), kind: 'leader', c: 'Politics', q: `Will ${l.name} still be ${job}${l.shaky ? ', acting or not,' : ''} on ${date(last)}?`, close: Math.round(now + (last - now) * 0.5), by: last + DAY, s: `reuters.com: Who holds the office on ${date(last)}`, p: pc(Math.exp(-risk * (last - now) / DAY / 365)), key: { country: l.country, name: l.name, day: ymd(last), heat: l.heat, trouble: l.trouble + (l.shaky ? 1 : 0) } };
  });
}

// ---- answering, from the same sources
/** Returns true for YES, false for NO, or null if it can't be known yet. */
export function answer({ kind, key, by }, facts, now) {
  if (kind === 'game') { const g = facts.games?.find(x => x.league.id === key.league && x.day === key.day && x.home === key.home && x.away === key.away); if (!g?.score) return null; const [h, a] = g.score; return key.first === 'home' ? h > a : a > h; }
  if (kind === 'above') { const v = facts.minutes?.[`${key.s}-${key.at}`]; return v === undefined || v === null ? null : v > key.level; }
  if (kind === 'touch') { const rows = facts.prices?.[key.s]?.hours.filter(r => r[0] >= key.from - 1 && r[0] < key.to) || []; if (rows.some(r => (key.up ? r[2] >= key.level : r[3] <= key.level))) return true; return now >= key.to && rows.length >= (key.to - key.from) / HOUR - 1.5 ? false : null; }
  if (kind === 'temp') { const c = facts.weather?.find(x => x.icao === key.icao), top = c && hottest(c.seen, key.zone, key.day, key.unit); if (top === null || top === undefined) return null; return top >= key.level ? true : now > by ? false : null; }
  if (kind === 'quake') { if ((facts.quakes || []).some(q => q[0] >= key.from && q[0] < key.to && q[1] >= key.size)) return true; return now > key.to ? false : null; }
  if (kind === 'orders') { const n = (facts.orders || []).filter(o => Date.parse(o.day) >= key.from && Date.parse(o.day) < key.to).length; return n >= key.n ? true : now > by ? false : null; }
  return null;
}
