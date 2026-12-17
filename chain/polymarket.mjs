// Finds YES/NO questions on Polymarket's public API, and reads their results.
const API = process.env.POLYMARKET_API || 'https://gamma-api.polymarket.com';
const HOUR = 36e5, DAY = 24 * HOUR;
const PER_CATEGORY = 6;
const CRIME = /\b(arrest\w*|charged|charges|indict\w*|convict\w*|guilty|acquit\w*|sentenc\w*|trial|verdict|prison|jail\w*|extradit\w*|pardon\w*|plea|fraud|lawsuit|sued?|court|bail)\b/i;
const GOSSIP = /\b(engaged|engagement|marr(y|ied|iage)|wedding|dating|couple|divorce\w*|break ?up|split|feud|beef|apologi\w*|unfollow\w*|attend|host|cameo|say|tweet\w*|post\w*)\b/i;
// `tags` are tried in order. `needs` keeps only questions that fit the category.
const CATEGORIES = {
  Sport: { tags: ['sports'] },
  Crypto: { tags: ['crypto'] },
  Politics: { tags: ['politics', 'elections', 'world-elections'] },
  World: { tags: ['geopolitics', 'world', 'middle-east', 'ukraine', 'health', 'pandemics'] },
  Entertainment: { tags: ['movies', 'music', 'pop-culture'] },
  Tech: { tags: ['tech', 'ai'] },
  Crime: { tags: ['crime', 'courts', 'legal', 'trials', 'law', 'politics', 'pop-culture', 'crypto', 'tech'], needs: CRIME },
  Gossip: { tags: ['celebrities', 'pop-culture', 'awards', 'creators'], needs: GOSSIP },
};
const PEOPLE = new Set(['Crime', 'Gossip']);
// Never listed: bets on a person being killed or hurt, or on their body, sex life or
// private medical matters. The first gives someone a reason to cause harm.
const BLOCKED_WORDS = /\b(die|dies|died|deaths?|dead|kill\w*|alive|casualt\w*|fatalit\w*|execut(ed|ion)|assassin\w*|shot|shooting|stab\w*|kidnap\w*|missing|suicide|overdose|injur\w*|abus\w*|rap(e|ed|ist)|affairs?|cheat\w*|sex\w*|nudes?|gay|lesbian|pregnan\w*|miscarr\w*|abortion|baby|child|children|son|daughter|rehab|hospitali\w*|cancer|diagnos\w*)\b/i;
const DULL = /^exact score|any other score|\bposts? \d|\d tweets|odds leader/i;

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
  try { return new URL(m.resolutionSource).hostname.replace(/^www\./, ''); } catch { return 'Polymarket result'; }
};

/** Picks at most one balanced, safe YES/NO market from each event, most traded first. */
export function pick(events, category, now) {
  const { needs } = CATEGORIES[category];
  const fits = (title, q) => needs ? needs.test(`${title} ${q}`) && !(category === 'Crime' && /election|nominee|senate/i.test(q))
    : category === 'World' || !CRIME.test(q.replace(/supreme court/i, ''));
  const found = [];
  for (const event of events) {
    if (BLOCKED_WORDS.test(event.title || '')) continue;
    const best = (event.markets || [])
      .map(m => ({ m, p: yesPrice(m), close: closeTime(m), volume: Number(m.volumeNum) || 0 }))
      .filter(({ m, p, close }) =>
        list(m.outcomes).join() === 'Yes,No' && m.active && !m.closed && m.acceptingOrders !== false
        && p >= (PEOPLE.has(category) ? 0.08 : 0.2) && p <= (PEOPLE.has(category) ? 0.92 : 0.8) && close > now + 12 * HOUR && close < now + 120 * DAY
        && /^.{12,110}\?$/.test(m.question || '') && allowed(m.question) && fits(event.title || '', m.question))
      .sort((a, b) => b.volume - a.volume)[0];
    if (best) found.push({
      pm: String(best.m.id), q: best.m.question.trim(), e: String(event.title || '').trim().slice(0, 100), c: category,
      close: Math.floor(best.close / 1000), p: Math.round(best.p * 100), s: source(best.m),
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

/** The current state of one question, or null if Polymarket no longer has it. */
export async function lookup(id, now) {
  const m = await get(`/markets/${id}`);
  return m && status(m, closeTime(m), now);
}

/** New questions to list, given the ones that are still open. */
export async function findNew(open, listed, now, limit) {
  const live = [...open], fresh = [];
  for (const [category, { tags }] of Object.entries(CATEGORIES)) {
    let room = PER_CATEGORY - live.filter(m => m.c === category).length;
    for (const tag of tags) {
      if (room <= 0) break;
      const events = await get(`/events?limit=100&active=true&closed=false&order=volume24hr&ascending=false&tag_slug=${tag}`);
      for (const m of pick(events || [], category, now)) {
        if (room <= 0) break;
        if (listed.has(m.pm) || live.some(o => (o.e && o.e === m.e) || (o.c === m.c && similar(o.q, m.q)))) continue;
        listed.add(m.pm); live.push(m); fresh.push(m); room--;
      }
    }
  }
  // Mix the categories, so a short run still lists some of each.
  const queues = Object.keys(CATEGORIES).map(c => fresh.filter(m => m.c === c)), mixed = [];
  while (mixed.length < limit && queues.some(q => q.length)) for (const q of queues) if (q.length && mixed.length < limit) mixed.push(q.shift());
  return mixed;
}
