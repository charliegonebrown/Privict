// Pulls popular YES/NO questions and their results from Polymarket's public API
// into docs/markets.json. Runs on a schedule (.github/workflows/markets.yml).
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const API = 'https://gamma-api.polymarket.com';
const OUT = new URL('../docs/markets.json', import.meta.url);
const HOUR = 36e5, DAY = 24 * HOUR;
const PER_CATEGORY = 6;
const CATEGORIES = {
  Sport: ['sports'],
  Crypto: ['crypto'],
  Entertainment: ['pop-culture', 'movies', 'music'],
  Tech: ['tech', 'ai'],
};
// Privict leaves out politics, conflict, harm, crime and people's private lives.
const BLOCKED_TAGS = /politic|election|geopolitic|war|middle-east|ukraine|israel|iran|crime|trump|world-affairs/i;
const BLOCKED_WORDS = /\b(die|dies|died|death|dead|kill\w*|war|wars|strike|strikes|attack\w*|invade\w*|missile\w*|nuclear|assassin\w*|shoot\w*|suicide|overdose|arrest\w*|prison|jail\w*|convict\w*|guilty|sentenced|indict\w*|charged|lawsuit|elect\w*|president\w*|senate|congress|parliament|minister|trump|putin|netanyahu|impeach\w*|pregnan\w*|divorce\w*|engaged|married|marry|baby|dating|affairs?|cheat\w*|scandal\w*|sex\w*|nude\w*|rehab|hospital\w*|cancer|illness|resign\w*|fired|epstein)\b/i;
const DULL = /^exact score|any other score/i;

const list = v => { try { return Array.isArray(v) ? v : JSON.parse(v || '[]'); } catch { return []; } };
const time = v => v ? Date.parse(String(v).replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00')) : NaN;
const STOP = new Set('will the and for end who win than more less above below between least most have with from what this that'.split(' '));
const words = q => new Set((q.toLowerCase().match(/[\p{L}]{3,}/gu) || []).filter(w => !STOP.has(w)));
/** True when two questions share at least half of their main words. */
export const similar = (a, b) => {
  const x = words(a), y = words(b), both = [...x].filter(w => y.has(w)).length;
  return both / (x.size + y.size - both || 1) >= 0.5;
};
const allowed = q => !BLOCKED_WORDS.test(q) && !DULL.test(q);
const yesPrice = m => Number(list(m.outcomePrices)[0]);

/** Betting stops at kick-off for games, otherwise at the market's end date. */
export const closeTime = m => Math.min(...[time(m.endDate), time(m.gameStartTime)].filter(Number.isFinite));

export function status(m, close, now) {
  const p = yesPrice(m);
  if (m.closed) {
    if (p >= 0.999) return { st: 'done', r: 'yes' };
    if (p <= 0.001) return { st: 'done', r: 'no' };
    if (Math.abs(p - 0.5) < 0.001) return { st: 'done', r: 'void' };
    return { st: 'locked' };
  }
  // A near-certain price usually means the answer is already known.
  if (close <= now || m.acceptingOrders === false || p >= 0.97 || p <= 0.03) return { st: 'locked' };
  return { st: 'open' };
}

const source = m => {
  try { return new URL(m.resolutionSource).hostname.replace(/^www\./, ''); } catch { return "Polymarket's market rules"; }
};

/** Picks at most one balanced, safe YES/NO market from each event, most traded first. */
export function pick(events, category, now) {
  const found = [];
  for (const event of events) {
    const tags = (event.tags || []).map(t => t.slug || t.label || '').join(' ');
    if (BLOCKED_TAGS.test(tags) || BLOCKED_WORDS.test(event.title || '')) continue;
    const best = (event.markets || [])
      .map(m => ({ m, p: yesPrice(m), close: closeTime(m), volume: Number(m.volumeNum) || 0 }))
      .filter(({ m, p, close }) =>
        list(m.outcomes).join() === 'Yes,No' && m.active && !m.closed && m.acceptingOrders !== false
        && p >= 0.2 && p <= 0.8 && close > now + 12 * HOUR && close < now + 120 * DAY
        && /^.{12,110}\?$/.test(m.question || '') && allowed(m.question))
      .sort((a, b) => b.volume - a.volume)[0];
    if (best) found.push({
      id: String(best.m.id), q: best.m.question.trim(), e: String(event.title || '').trim(), c: category, close: new Date(best.close).toISOString(),
      p: Math.round(best.p * 100), s: source(best.m), url: `https://polymarket.com/event/${event.slug}`, st: 'open',
    });
  }
  return found;
}

async function get(path) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(API + path, { signal: AbortSignal.timeout(30000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`${res.status} from ${path}`);
      return await res.json();
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise(r => setTimeout(r, attempt * 2000));
    }
  }
}

async function main() {
  const now = Date.now();
  let saved = [];
  try { saved = JSON.parse(readFileSync(OUT, 'utf8')).markets; } catch { /* first run */ }

  // Refresh what is already listed, so people who bet on it get the real result.
  const kept = [];
  for (const old of saved) {
    if (!allowed(old.q)) continue;
    if (old.st === 'done') {
      if (now - Date.parse(old.doneAt) < 30 * DAY) kept.push(old);
      continue;
    }
    const m = await get(`/markets/${old.id}`);
    if (!m) { kept.push({ ...old, st: 'done', r: 'void', doneAt: new Date(now).toISOString() }); continue; }
    const close = closeTime(m), p = yesPrice(m), next = { ...old, ...status(m, close, now) };
    if (Number.isFinite(close)) next.close = new Date(close).toISOString();
    if (Number.isFinite(p) && next.st === 'open') next.p = Math.round(p * 100);
    if (next.st === 'done') next.doneAt = new Date(now).toISOString();
    kept.push(next);
  }

  const seen = new Set(kept.map(m => m.id)), live = kept.filter(m => m.st !== 'done');
  const fresh = [];
  for (const [category, tags] of Object.entries(CATEGORIES)) {
    let room = PER_CATEGORY - kept.filter(m => m.c === category && m.st === 'open').length;
    for (const tag of tags) {
      if (room <= 0) break;
      const events = await get(`/events?limit=100&active=true&closed=false&order=volume24hr&ascending=false&tag_slug=${tag}`);
      for (const m of pick(events || [], category, now)) {
        if (room <= 0) break;
        if (seen.has(m.id) || live.some(o => o.url === m.url || (o.c === m.c && similar(o.q, m.q)))) continue;
        seen.add(m.id); live.push(m); fresh.push(m); room--;
      }
    }
  }

  const markets = [...kept, ...fresh], open = markets.filter(m => m.st === 'open');
  if (!open.length) throw new Error('No open markets found. Keeping the old file.');
  writeFileSync(OUT, JSON.stringify({ source: 'Polymarket Gamma API', updated: new Date(now).toISOString(), markets }, null, 1) + '\n');
  console.log(`${open.length} open, ${fresh.length} new, ${markets.filter(m => m.st === 'done').length} finished`);
  for (const m of open) console.log(`[${m.c}] ${m.p}% ${m.q} (closes ${m.close.slice(0, 10)})`);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
