/** Checks a pitch before anyone votes on it: can it be settled, by what, and when? */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const RELATIVE = /\b(this|next|coming|current) (year|month|week|weekend|season|summer|winter)\b|\b(soon|someday|eventually|ever|today|tonight|tomorrow)\b/i;
const VAGUE = /\b(best|greatest|better|worst|goat|popular|famous|viral|successful|amazing|huge|a lot)\b/i;
const NOT_SOURCES = /(^|\.)(google|bing|yahoo|whatsapp|facebook|instagram|tiktok|telegram|snapchat|threads|reddit|chatgpt|example)\.[a-z.]+$|^(t\.me|wa\.me|x\.com|twitter\.com)$/i;

/** Places that publish official answers, offered as suggestions. */
export const SOURCES = {
  Sport: ['laliga.com', 'premierleague.com', 'uefa.com', 'fifa.com', 'nba.com', 'olympics.com'],
  Crypto: ['coingecko.com', 'coinmarketcap.com', 'binance.com'],
  Politics: ['reuters.com', 'apnews.com', 'congress.gov', 'parliament.uk'],
  World: ['reuters.com', 'apnews.com', 'un.org', 'who.int'],
  Entertainment: ['boxofficemojo.com', 'oscars.org', 'grammy.com', 'billboard.com'],
  Tech: ['reuters.com', 'theverge.com', 'techcrunch.com'],
  Crime: ['justice.gov', 'reuters.com', 'apnews.com'],
  Gossip: ['people.com', 'bbc.com', 'variety.com'],
};

/** Turns a pasted link or plain domain into just the domain, or null. */
export function site(text) {
  const raw = text.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/?#].*$/, '').replace(/^www\./, '');
  return /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(raw) ? raw : null;
}

/** The last moment a date in the question refers to, in seconds, or null if it names none. */
export function deadline(q, now) {
  const year = new Date(now * 1000).getUTCFullYear(), found = [];
  // Midnight UTC after the day ends.
  const add = (y, m, d) => { if (m >= 0 && m < 12 && (d === null || (d > 0 && d < 32))) found.push(Date.UTC(y, d === null ? m + 1 : m, d === null ? 1 : d + 1) / 1000); };
  const guess = (m, d, y) => { if (y) return add(Number(y), m, d); const end = Date.UTC(year, d === null ? m + 1 : m, d === null ? 1 : d + 1) / 1000; add(end > now ? year : year + 1, m, d); };
  const month = w => MONTHS.indexOf(w.slice(0, 3).toLowerCase());
  let rest = q.replace(/\b(20\d\d)-(\d\d?)-(\d\d?)\b/g, (_, y, m, d) => { add(Number(y), m - 1, Number(d)); return ' '; });
  rest = rest.replace(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MONTH}\\b,?(?: (20\\d\\d))?`, 'gi'), (_, d, m, y) => { guess(month(m), Number(d), y); return ' '; });
  // "may" is only a month here when a day or year follows it.
  rest = rest.replace(new RegExp(`\\b${MONTH}\\b\\.?(?: (\\d{1,2})(?:st|nd|rd|th)?(?!\\d))?,?(?: (20\\d\\d))?`, 'gi'), (all, m, d, y) => { if (m.toLowerCase() === 'may' && !d && !y) return all; guess(month(m), d ? Number(d) : null, y); return ' '; });
  if (!found.length) for (const [, y] of rest.matchAll(/(?<![$€£₦\d.,])\b(20\d\d)\b(?![,.]?\d|%)/g)) add(Number(y), 11, 31);
  return found.length ? Math.max(...found) : null;
}

/** Returns what's wrong with a pitch in plain words, or null. */
export function pitchProblem({ q, where, look, close, now }) {
  if (!/^will\b.{5,}\?$/i.test(q)) return 'Start with "Will" and end with a question mark.';
  const loose = q.match(RELATIVE);
  if (loose) return `"${loose[0]}" isn't exact enough. Write the date, like "by January 31, 2027".`;
  const end = deadline(q, now);
  if (!end) return 'Add a date to the question, like "by January 31, 2027", so everyone knows when it ends.';
  if (end <= now) return 'The date in your question has passed.';
  if (close > end) return 'Betting would close after the date in your question. Choose fewer days or a later date.';
  // Award names such as Best Picture are fine.
  const opinion = q.replace(/\b(win|wins|won)\b.*?\b(best|greatest) \w+/gi, '').match(VAGUE);
  if (opinion) return `People can disagree about "${opinion[0]}". Ask about something that can be counted or confirmed.`;
  const host = site(where);
  if (!host) return 'Enter the website that will show the answer, like laliga.com.';
  if (NOT_SOURCES.test(host)) return `Anyone can post on or search ${host}, so it can't decide a result. Use an official site or a news site.`;
  if (look.trim().length < 8 || look.trim().split(/\s+/).length < 2) return 'Say what to look for on that site, like "match report, starting line-up".';
  return null;
}
