// Where our own facts come from. Nothing here touches Polymarket.
import { DAY, HOUR, MONTHS, date, each, load, midnight, ymd } from './lib.mjs';

// ---- games
// `k` and `home` tune the ratings that give a game its starting odds. `draws` means a game can end level.
export const LEAGUES = [
  { id: 'nba', name: 'NBA', zone: 'America/New_York', site: 'nba.com', k: 18, home: 55, seasons: ['nba-2025', 'nba-2026'] },
  { id: 'nhl', name: 'NHL', zone: 'America/New_York', site: 'nhl.com', k: 7, home: 28, seasons: ['nhl-2025', 'nhl-2026'] },
  { id: 'nfl', name: 'NFL', zone: 'America/New_York', site: 'nfl.com', k: 20, home: 40, seasons: ['nfl-2025', 'nfl-2026'] },
  { id: 'epl', name: 'Premier League', zone: 'Europe/London', site: 'premierleague.com', draws: true, k: 20, home: 60, seasons: ['epl-2025', 'epl-2026'] },
  { id: 'championship', name: 'Championship', zone: 'Europe/London', site: 'efl.com', draws: true, k: 18, home: 55, seasons: ['championship-2025', 'championship-2026'] },
  { id: 'laliga', name: 'La Liga', zone: 'Europe/Madrid', site: 'laliga.com', draws: true, k: 20, home: 60, seasons: ['la-liga-2025', 'la-liga-2026'] },
  { id: 'seriea', name: 'Serie A', zone: 'Europe/Rome', site: 'legaseriea.it', draws: true, k: 20, home: 50, seasons: ['serie-a-2025', 'serie-a-2026'] },
  { id: 'bundesliga', name: 'Bundesliga', zone: 'Europe/Berlin', site: 'bundesliga.com', draws: true, k: 20, home: 60, seasons: ['bundesliga-2025', 'bundesliga-2026'] },
  { id: 'ligue1', name: 'Ligue 1', zone: 'Europe/Paris', site: 'ligue1.com', draws: true, k: 20, home: 55, seasons: ['ligue-1-2025', 'ligue-1-2026'] },
  { id: 'primeira', name: 'Primeira Liga', zone: 'Europe/Lisbon', site: 'ligaportugal.pt', draws: true, k: 20, home: 60, seasons: ['primeira-liga-2025', 'primeira-liga-2026'] },
  { id: 'eredivisie', name: 'Eredivisie', zone: 'Europe/Amsterdam', site: 'eredivisie.nl', draws: true, k: 20, home: 60, seasons: ['eredivisie-2025', 'eredivisie-2026'] },
  { id: 'ucl', name: 'Champions League', zone: 'Europe/Paris', site: 'uefa.com', draws: true, k: 22, home: 60, seasons: ['champions-league-2025', 'champions-league-2026'] },
  { id: 'uel', name: 'Europa League', zone: 'Europe/Paris', site: 'uefa.com', draws: true, k: 22, home: 60, seasons: ['europa-league-2025', 'europa-league-2026'] },
];
// The feeds use short names. These are the ones a reader could trip over.
const FULL = { 'Man Utd': 'Manchester United', 'Man City': 'Manchester City', Spurs: 'Tottenham', "Nott'm Forest": 'Nottingham Forest', Wolves: 'Wolverhampton', 'Sheffield Utd': 'Sheffield United', 'Sheffield Wed': 'Sheffield Wednesday', Atleti: 'Atlético Madrid', 'Atlético de Madrid': 'Atlético Madrid', Paris: 'Paris Saint-Germain', 'Paris Saint-Germain': 'Paris Saint-Germain', 'B. Dortmund': 'Borussia Dortmund', "M'gladbach": 'Borussia Mönchengladbach', Leverkusen: 'Bayer Leverkusen', Inter: 'Inter Milan', Milan: 'AC Milan', 'FC Bayern München': 'Bayern Munich', 'Bayern München': 'Bayern Munich', 'Sporting CP': 'Sporting CP' };
export const fullName = n => FULL[n] || n;

export async function games() {
  const all = [];
  for (const league of LEAGUES) {
    const seasons = await each(league.seasons, 2, s => load(`fx-${s}.json`, `https://fixturedownload.com/feed/json/${s}`));
    seasons.forEach((season, i) => (season || []).forEach(m => {
      if (!m.HomeTeam || !m.AwayTeam || /^to be/i.test(m.HomeTeam + m.AwayTeam)) return;
      const at = Date.parse(m.DateUtc.replace(' ', 'T')), done = m.HomeTeamScore !== null && m.AwayTeamScore !== null;
      all.push({ league, now: i === league.seasons.length - 1, at, day: ymd(at, league.zone), home: fullName(m.HomeTeam), away: fullName(m.AwayTeam), ...(done && { score: [m.HomeTeamScore, m.AwayTeamScore], winner: m.Winner && fullName(m.Winner) }) });
    }));
  }
  return all.sort((a, b) => a.at - b.at);
}
/** The best teams of this season so far, as facts for the sport desk. An AI's own memory of who is good is years old. */
export function standings(all, ids = ['nfl', 'nba', 'nhl', 'epl', 'laliga', 'seriea', 'bundesliga', 'ucl'], best = 6) {
  return ids.map(id => {
    const table = new Map(), league = LEAGUES.find(l => l.id === id), row = t => table.get(t) || table.set(t, { t, w: 0, d: 0, l: 0 }).get(t);
    for (const g of all) if (g.league === league && g.now && g.score) { const [a, b] = g.score, h = row(g.home), w = row(g.away); if (a === b) { h.d++; w.d++; } else { (a > b ? h : w).w++; (a > b ? w : h).l++; } }
    const top = [...table.values()].sort((x, y) => (3 * y.w + y.d) - (3 * x.w + x.d) || x.l - y.l).slice(0, best); return top.length ? `Best ${league.name} teams this season so far: ${top.map(r => `${r.t} (${r.w} wins, ${r.d ? `${r.d} draws, ` : ''}${r.l} losses)`).join(', ')}` : '';
  }).filter(Boolean);
}


// ---- coins. The price is Binance's, because that is the busiest market for all of these.
export const COINS = { BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', XRP: 'XRP', BNB: 'BNB', DOGE: 'Dogecoin', HYPE: 'Hyperliquid', ZEC: 'Zcash', STRK: 'Starknet' };
const candles = (s, interval, from, limit) => `https://data-api.binance.vision/api/v3/klines?symbol=${s}USDT&interval=${interval}&startTime=${from}&limit=${limit}`;
/** Daily candles for the last months, and hourly ones for the last weeks. Each is [time, open, high, low, close]. */
export async function prices(now) {
  const out = {}, neat = rows => rows.map(k => [k[0], +k[1], +k[2], +k[3], +k[4]]);
  await each(Object.keys(COINS), 3, async s => {
    const d = await load(`d-${s}.json`, candles(s, '1d', now - 120 * DAY, 200), { cut: neat }), h = await load(`h-${s}.json`, candles(s, '1h', now - 40 * DAY, 1000), { cut: neat });
    if (d?.length && h?.length) out[s] = { days: d, hours: h, last: h.at(-1)[4] };
  });
  return out;
}
/** The price at an exact moment: where the minute before it ended. */
export const priceAt = async (s, t) => { const m = await load(`m-${s}-${t}.json`, candles(s, '1m', t - 6e4, 1), { cut: rows => rows.map(k => [k[0], +k[4]]) }); return m?.[0]?.[0] === t - 6e4 ? m[0][1] : null; };

// ---- weather. Forecasts from Norway's weather service, results from official airport reports.
export const CITIES = [
  ['New York', 'KLGA', 40.78, -73.88, 'America/New_York', 'F', 'LaGuardia Airport'], ['Miami', 'KMIA', 25.79, -80.32, 'America/New_York', 'F', 'Miami International Airport'], ['Chicago', 'KORD', 41.96, -87.93, 'America/Chicago', 'F', "O'Hare Airport"],
  ['Los Angeles', 'KLAX', 33.94, -118.39, 'America/Los_Angeles', 'F', 'Los Angeles International Airport'], ['Dallas', 'KDAL', 32.85, -96.85, 'America/Chicago', 'F', 'Dallas Love Field'], ['Houston', 'KHOU', 29.64, -95.28, 'America/Chicago', 'F', 'Hobby Airport'],
  ['Austin', 'KAUS', 30.18, -97.68, 'America/Chicago', 'F', 'Austin-Bergstrom Airport'], ['Atlanta', 'KATL', 33.63, -84.44, 'America/New_York', 'F', 'Atlanta Airport'], ['Seattle', 'KSEA', 47.44, -122.31, 'America/Los_Angeles', 'F', 'Seattle-Tacoma Airport'],
  ['Denver', 'KDEN', 39.85, -104.66, 'America/Denver', 'F', 'Denver International Airport'], ['Toronto', 'CYYZ', 43.68, -79.63, 'America/Toronto', 'C', 'Pearson Airport'], ['London', 'EGLC', 51.51, 0.05, 'Europe/London', 'C', 'London City Airport'],
  ['Paris', 'LFPG', 49.01, 2.55, 'Europe/Paris', 'C', 'Charles de Gaulle Airport'], ['Madrid', 'LEMD', 40.47, -3.56, 'Europe/Madrid', 'C', 'Barajas Airport'], ['Milan', 'LIMC', 45.63, 8.72, 'Europe/Rome', 'C', 'Malpensa Airport'], ['Munich', 'EDDM', 48.35, 11.79, 'Europe/Berlin', 'C', 'Munich Airport'],
  ['Istanbul', 'LTFM', 41.26, 28.74, 'Europe/Istanbul', 'C', 'Istanbul Airport'], ['Ankara', 'LTAC', 40.13, 33.0, 'Europe/Istanbul', 'C', 'Esenboğa Airport'], ['Seoul', 'RKSI', 37.46, 126.44, 'Asia/Seoul', 'C', 'Incheon Airport'], ['Tokyo', 'RJTT', 35.55, 139.78, 'Asia/Tokyo', 'C', 'Haneda Airport'],
  ['Shanghai', 'ZSPD', 31.14, 121.81, 'Asia/Shanghai', 'C', 'Pudong Airport'], ['Singapore', 'WSSS', 1.37, 103.98, 'Asia/Singapore', 'C', 'Changi Airport'], ['Lagos', 'DNMM', 6.58, 3.32, 'Africa/Lagos', 'C', 'Murtala Muhammed Airport'], ['Buenos Aires', 'SAEZ', -34.82, -58.54, 'America/Argentina/Buenos_Aires', 'C', 'Ezeiza Airport'],
  ['São Paulo', 'SBGR', -23.43, -46.47, 'America/Sao_Paulo', 'C', 'Guarulhos Airport'], ['Wellington', 'NZWN', -41.33, 174.81, 'Pacific/Auckland', 'C', 'Wellington Airport'], ['Tel Aviv', 'LLBG', 32.01, 34.89, 'Asia/Jerusalem', 'C', 'Ben Gurion Airport'], ['Amsterdam', 'EHAM', 52.31, 4.76, 'Europe/Amsterdam', 'C', 'Schiphol Airport'],
  ['Helsinki', 'EFHK', 60.32, 24.96, 'Europe/Helsinki', 'C', 'Helsinki Airport'], ['Jeddah', 'OEJN', 21.68, 39.16, 'Asia/Riyadh', 'C', 'King Abdulaziz Airport'], ['Karachi', 'OPKC', 24.91, 67.16, 'Asia/Karachi', 'C', 'Jinnah Airport'], ['Hong Kong', 'VHHH', 22.31, 113.91, 'Asia/Hong_Kong', 'C', 'Hong Kong Airport'],
  ['Warsaw', 'EPWA', 52.17, 20.97, 'Europe/Warsaw', 'C', 'Chopin Airport'], ['Kuala Lumpur', 'WMKK', 2.75, 101.71, 'Asia/Kuala_Lumpur', 'C', 'Kuala Lumpur Airport'], ['San Francisco', 'KSFO', 37.62, -122.37, 'America/Los_Angeles', 'F', 'San Francisco Airport'],
].map(([city, icao, lat, lon, zone, unit, place]) => ({ city, icao, lat, lon, zone, unit, place }));

export async function weather() {
  const out = [];
  await each(CITIES, 4, async c => {
    const f = await load(`met-${c.icao}.json`, `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${c.lat}&lon=${c.lon}`, { cut: x => x.properties.timeseries.map(t => [Date.parse(t.time), t.data.instant.details.air_temperature, t.data.next_6_hours?.details?.air_temperature_max]) });
    const past = await load(`metar-${c.icao}.json`, `https://aviationweather.gov/api/data/metar?ids=${c.icao}&format=json&hours=200`, { cut: x => x.map(m => [m.obsTime * 1000, m.temp, m.rawOb]) });
    if (f) out.push({ ...c, forecast: f, seen: past || [] });
  });
  return out;
}

// ---- central banks, from their own calendars
const month = w => MONTHS.findIndex(m => m.toLowerCase().startsWith(w.slice(0, 3).toLowerCase()));
export async function banks(now) {
  const strip = h => h.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  const fed = await load('fed.txt', 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm', { kind: 'text', cut: strip });
  const ecb = await load('ecb.txt', 'https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html', { kind: 'text', cut: strip });
  const boe = await load('boe.txt', 'https://www.bankofengland.co.uk/monetary-policy/upcoming-mpc-dates', { kind: 'text', cut: strip });
  const out = [], add = (bank, short, site, when, zone, hour, days) => { if (when) out.push({ bank, short, site, at: midnight(when, zone) + hour * HOUR, day: when, zone, days }); };
  for (const [, year, rest] of (fed || '').matchAll(/(20\d\d) FOMC Meetings (.*?)(?=20\d\d FOMC Meetings|$)/g)) for (const [, m, a, b] of rest.slice(0, 4000).matchAll(/\b([A-Z][a-z]+)(?:\/[A-Z][a-z]+)? (\d{1,2})-(\d{1,2})\b(?!, 20)\*?/g)) if (month(m) >= 0) add('Federal Reserve', 'Fed', 'federalreserve.gov', `${year}-${String(month(m) + 1 + (+b < +a ? 1 : 0)).padStart(2, '0')}-${b.padStart(2, '0')}`, 'America/New_York', 14, `${m} ${a}–${b}, ${year}`);
  for (const [, d, m, y] of (ecb || '').matchAll(/(\d\d)\/(\d\d)\/(20\d\d) Governing Council of the ECB: monetary policy meeting[^0-9]*?\(Day 2\)/g)) add('European Central Bank', 'ECB', 'ecb.europa.eu', `${y}-${m}-${d}`, 'Europe/Berlin', 14.25);
  const [, year, dates] = (boe || '').match(/(20\d\d) confirmed dates (.*?)(?=20\d\d (?:confirmed|provisional) dates|$)/) || [];
  for (const [, d, m] of (dates || '').matchAll(/Thursday (\d{1,2}) ([A-Z][a-z]+)/g)) if (month(m) >= 0) add('Bank of England', 'Bank of England', 'bankofengland.co.uk', `${year}-${String(month(m) + 1).padStart(2, '0')}-${d.padStart(2, '0')}`, 'Europe/London', 12);
  const bills = await load('bills.csv', `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${ymd(now).slice(0, 4)}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${ymd(now).slice(0, 4)}&page&_format=csv`, { kind: 'text' });
  const target = await load('fedrate.csv', 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=DFEDTARU', { kind: 'text', cut: t => t.trim().split('\n').slice(-60).join('\n') });
  return { meetings: out.filter(b => b.at > now).sort((a, b) => a.at - b.at), bills, target };
}

// ---- things that are counted by a government
export const quakes = () => load('quakes.json', 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=2016-01-01&minmagnitude=6.5', { cut: x => x.features.map(f => [f.properties.time, f.properties.mag, f.properties.place]) });
export const orders = now => load('orders.json', `https://www.federalregister.gov/api/v1/documents.json?conditions[presidential_document_type]=executive_order&conditions[signing_date][gte]=${ymd(now - 200 * DAY)}&per_page=300&order=newest&fields[]=title&fields[]=signing_date&fields[]=executive_order_number`, { cut: x => x.results.map(o => ({ day: o.signing_date, title: o.title, n: o.executive_order_number })) });
export { date };
