// Questions that come ready-made from public lists, without an AI: ministers, cinema, music, tennis, the Super Bowl, markets and the AI ranking.
import { DAY, HOUR, MONTHS, clamp, date, each, load, midnight, normal, plain, ymd } from './lib.mjs';
import { answerFight, fightQuestions, fights } from './fights.mjs';
import { rate } from './questions.mjs';
import { words } from './news.mjs';

const wiki = (name, page) => load(`wiki-${name}.txt`, `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(page)}&prop=wikitext&format=json&formatversion=2&redirects=1`, { kind: 'text', cut: t => JSON.parse(t).parse?.wikitext || '' });
const id = (...p) => plain(p.join(' ')).replace(/ /g, '-'), pc = x => Math.round(clamp(x, 0.01, 0.99) * 100), NY = 'America/New_York';
const link = t => { const m = t.match(/\[\[([^|\]#]+)(?:#[^|\]]*)?(?:\|([^\]]+))?\]\]/); return m && { page: m[1].trim(), text: words(m[2] || m[1]).trim() }; };
/** The two dates questions about "by when" use: the end of next month, and the end of a month about a quarter away. */
export function dates(now) {
  const d = new Date(now), end = n => Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n + 1, 1) - DAY, late = d.getUTCDate() > 10;
  return { soon: end(late ? 1 : 0), far: end(3) > now + 118 * DAY ? end(2) : end(3) };
}
/** A question that can come true on any day closes early, or people could bet after it has happened. */
export const early = (now, end) => Math.round(now + clamp((end + DAY - now) * 0.4, 2 * DAY, 30 * DAY));
const raw = async (name, url, cut) => load(name, url, { kind: 'text', cut });
const csv = text => String(text || '').trim().split('\n').slice(1).map(l => l.split(',').map(x => x.replace(/"/g, '').trim()));

// ---- facts
/** Everything these questions need. */
export async function lists(now) {
  const y = new Date(now).getUTCFullYear(), out = { cabinet: [], music: [], cinema: [], slams: [], series: {}, arena: [], fights: await fights(now) };
  // The US cabinet: an office, then the person who holds it, over and over.
  const cab = (await wiki('cabinet', 'Cabinet of the United States#Current') && await wiki('cabinet-now', 'Second cabinet of Donald Trump')) || '', table = cab.slice(cab.indexOf('|Second cabinet of President')).split('\n|}')[0].replace(/<!--[\s\S]*?-->/g, '');
  for (const [, office, page, name] of table.matchAll(/<br ?\/?>\[\[(?:[^|\]]+\|)?([^\]]+)\]\]<br[\s\S]*?'''\[\[([^|\]]+)(?:\|([^\]]+))?\]\]'''/g)) if (!/vice president/i.test(office)) out.cabinet.push({ office: words(office).trim(), name: (name || page).trim(), page: page.trim() });
  // Number one songs in the US, week by week. A song keeps its row for as long as it stays number one.
  const hot = ((await wiki(`hot100-${y}`, `List of Billboard Hot 100 number ones of ${y}`)) || '').replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>|\{\{(?:dagger|double-dagger)\}\}/g, ''); let song = null, singer = null;
  for (const row of hot.split(/\n\|-/)) { const [, m, d] = row.match(/scope=row *\| *([A-Z][a-z]+) (\d{1,2})/) || []; if (!m || !MONTHS.includes(m)) continue; const cells = row.split('\n').filter(l => /^\|/.test(l)).map(l => words(l.replace(/^\|(?:[^|[\]]*\|)?(?!\|)/, '')).trim()), title = cells.findIndex(c => /^"/.test(c)); if (title >= 0) { song = cells[title].replace(/"/g, '').trim(); singer = cells[title + 1] || singer; } if (song) out.music.push({ at: Date.UTC(y, MONTHS.indexOf(m), +d), song, singer }); }
  // Number one films in US cinemas, weekend by weekend, and what this year's films have made there so far. The notes can mention other films, so the film's cell must hold nothing else.
  const box = ((await wiki(`cinema-${y}`, `List of ${y} box office number-one films in the United States`)) || '').replace(/<ref[^>]*\/>|<ref[\s\S]*?<\/ref>/g, ''); let film = null;
  for (const row of box.split(/\n\|-/)) { const [, m, d] = row.match(/\{\{dts\|\d{4}\|([A-Z][a-z]+)\|(\d{1,2})/) || []; if (!m) continue; const f = row.split('||').find(c => /^\s*(?:rowspan="?\d+"?\s*\|)?\s*''\[\[[^\]]+\]\]''\s*$/.test(c)); if (f) film = link(f); const took = row.match(/\|\| *\$([\d,]+)/); if (film) out.cinema.push({ at: Date.UTC(y, MONTHS.indexOf(m), +d), film: film.text, page: film.page, took: took ? +took[1].replace(/,/g, '') : 0 }); }
  out.domestic = [...(box.split(/===\s*In-Year Release\s*===/i)[1] || '').split('\n|}')[0].matchAll(/''\[\[([^|\]]+)(?:\|([^\]]+))?\]\]''[^\n]*?\$([\d,]{9,})/g)].map(m => ({ film: (m[2] || m[1]).trim(), page: m[1].trim(), gross: +m[3].replace(/,/g, '') }));
  // Tennis: the ranking, and the next big tournament.
  const rank = (await wiki('tennis', 'Current tennis rankings')) || '', best = part => [...(rank.split(new RegExp(`==\\s*${part} singles\\s*==`))[1] || '').split('\n|}')[0].matchAll(/\[\[([^|\]]+)(?:\|([^\]]+))?\]\](?:\|[A-Z]{3}\}\})?\s*\|\|\s*([\d,]{3,})/g)].slice(0, 8).map(m => ({ page: m[1], name: (m[2] || m[1]).trim(), points: +m[3].replace(/,/g, '') }));
  for (const [name, site, from] of [['Australian Open', 'ausopen.com', 0], ['French Open', 'rolandgarros.com', 4], ['Wimbledon', 'wimbledon.com', 5], ['US Open', 'usopen.org', 7]]) {
    const year = Date.UTC(y, from + 1, 20) < now ? y + 1 : y; if (Date.UTC(year, from, 1) > now + 75 * DAY) continue;
    const page = (await wiki(`slam-${plain(name).replace(/ /g, '-')}`, name === 'Wimbledon' ? `${year} Wimbledon Championships` : name === 'US Open' ? `${year} US Open (tennis)` : `${year} ${name}`)) || '', [, , d, m] = page.match(/\|\s*date\s*=\s*(\d{1,2})[^\n]*?[–-]\s*(\d{1,2}) ([A-Z][a-z]+)/) || [];
    if (m && MONTHS.includes(m)) out.slams.push({ name, site, year, end: Date.UTC(year, MONTHS.indexOf(m), +d), men: best('ATP'), women: best('WTA') });
  }
  // Markets: closing values by day.
  for (const [k, code] of [['SP500', 'SP500'], ['BRENT', 'DCOILBRENTEU'], ['WTI', 'DCOILWTICO']]) out.series[k] = csv(await raw(`fred-${k}.csv`, `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${code}&cosd=${ymd(now - 200 * DAY)}`)).map(r => [r[0], +r[1]]).filter(r => r[1] > 0);
  const rates = await raw(`yields-${y}.csv`, `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${y}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${y}&page&_format=csv`), head = String(rates || '').split('\n')[0].split(',').map(x => x.replace(/"/g, '').trim()), ten = head.indexOf('10 Yr');
  out.series.US10Y = csv(rates).map(r => [`${r[0].slice(6)}-${r[0].slice(0, 2)}-${r[0].slice(3, 5)}`, +r[ten]]).filter(r => r[1] > 0).reverse();
  // The best AI models, as people vote on them. Free to use with credit (CC BY 4.0).
  const top = await load('arena.json', 'https://datasets-server.huggingface.co/rows?dataset=lmarena-ai%2Fleaderboard-dataset&config=text&split=latest&offset=0&length=100', { cut: d => d.rows.map(r => r.row).filter(r => r.category === 'overall').map(r => ({ rank: r.rank, model: r.model_name, org: r.organization, rating: r.rating, day: r.leaderboard_publish_date })) });
  out.arena = top || [];
  return out;
}

// ---- questions
const ORGS = { openai: 'OpenAI', google: 'Google', anthropic: 'Anthropic', meta: 'Meta', xai: 'xAI', deepseek: 'DeepSeek', alibaba: 'Alibaba', mistral: 'Mistral', moonshot: 'Moonshot AI', microsoft: 'Microsoft' };
const JOBS = { 'White House Chief of Staff': 'White House Chief of Staff', 'CIA director': 'CIA director', 'Director of National Intelligence': 'US Director of National Intelligence', 'EPA administrator': 'head of the EPA' };
const AFC = new Set(['Buffalo Bills', 'Miami Dolphins', 'New England Patriots', 'New York Jets', 'Baltimore Ravens', 'Cincinnati Bengals', 'Cleveland Browns', 'Pittsburgh Steelers', 'Houston Texans', 'Indianapolis Colts', 'Jacksonville Jaguars', 'Tennessee Titans', 'Denver Broncos', 'Kansas City Chiefs', 'Las Vegas Raiders', 'Los Angeles Chargers']);
/** Plays the NFL playoffs many times with our own ratings: how often does each team win it all? */
export function champions(games, tries = 4000) {
  const own = games.filter(g => g.league.id === 'nfl'), league = own[0]?.league; if (!league) return [];
  const gap = rate(own, league), wins = new Map(); for (const g of own) if (g.now && g.score && g.score[0] !== g.score[1]) { const w = g.score[0] > g.score[1] ? g.home : g.away; wins.set(w, (wins.get(w) || 0) + 1); }
  let seed = 7; const dice = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }, play = (a, b, neutral) => (dice() < 1 / (1 + 10 ** (-(gap(a, b) - (neutral ? league.home : 0)) / 400)) ? a : b), titles = new Map();
  const side = afc => [...wins].filter(([t]) => AFC.has(t) === afc).sort((a, b) => b[1] - a[1] || gap(b[0], a[0]) - league.home).slice(0, 7).map(([t]) => t), sides = [side(true), side(false)]; if (sides.some(s => s.length < 7)) return [];
  for (let i = 0; i < tries; i++) { const last = sides.map(s => { let left = [s[0], play(s[1], s[6]), play(s[2], s[5]), play(s[3], s[4])]; while (left.length > 1) { left.sort((a, b) => s.indexOf(a) - s.indexOf(b)); left = left.slice(0, left.length / 2).map((t, k) => play(t, left[left.length - 1 - k])); } return left[0]; }), w = play(last[0], last[1], true); titles.set(w, (titles.get(w) || 0) + 1); }
  return [...titles].map(([team, n]) => ({ team, p: n / tries })).sort((a, b) => b.p - a.p);
}
const workday = t => { while ([0, 6].includes(new Date(t).getUTCDay()) || /-(01-01|12-25)$/.test(ymd(t))) t -= DAY; return t; };
/** How much a daily series moves in one day. `flat` is for rates, which move in points and not in percent. */
const moves = (rows, flat) => { const last = rows.slice(-60); let s = 0; for (let i = 1; i < last.length; i++) s += (flat ? last[i][1] - last[i - 1][1] : Math.log(last[i][1] / last[i - 1][1])) ** 2; return Math.sqrt(s / Math.max(1, last.length - 1)); };

export function readyQuestions(f, games, now) {
  const out = [], { soon, far } = dates(now), add = x => out.push({ rough: true, ...x });
  for (const c of f.cabinet) { const job = JOBS[c.office] || (/^(Secretary|Attorney)/.test(c.office) ? `US ${c.office}` : null); if (job) add({ id: id('cabinet', c.name, ymd(far)), kind: 'cabinet', c: 'Politics', q: `Will ${c.name} still be ${job} on ${date(far)}?`, close: early(now, far), by: far + DAY, s: `reuters.com: Who holds the office on ${date(far)}`, p: 91, key: { name: c.name, page: c.page, office: c.office, day: ymd(far) } }); }
  // Music: the chart three Saturdays from now. Christmas songs drop out after New Year.
  const song = [...f.music].reverse().find(m => !/christmas|santa|jingle|sleigh|snow|holiday|mistletoe|merry|noel/i.test(m.song) || new Date(now).getUTCMonth() === 10);
  if (song) { const sat = midnight(ymd(now + ((6 - new Date(now).getUTCDay() + 7) % 7 + 21) * DAY)) + 12 * HOUR, now1 = f.music.at(-1).song === song.song; add({ id: id('hot100', song.song, ymd(sat)), kind: 'music', c: 'Entertainment', q: `Will "${song.song}" by ${song.singer} be number one on the Billboard Hot 100 dated ${date(sat)}?`, close: sat - 14 * DAY, by: sat - 3 * DAY, s: 'billboard.com: Billboard Hot 100', p: now1 ? 60 : 40, key: { song: song.song, singer: song.singer, day: ymd(sat) } }); }
  // Cinema: is this week's number one film still number one on a coming weekend?
  const last = f.cinema.at(-1);
  if (last) { let run = f.cinema.filter(c => c.film === last.film).length; for (let n = 1, made = 0; n <= 3 && made < 2; n++) { const sunday = last.at + n * 7 * DAY, friday = sunday - 2 * DAY; if (friday < now + 1.5 * DAY) continue; made++; const p = pc(clamp((last.took > 1.5e8 ? 0.9 : 0.7) * 0.82 ** (run + n - 2), 0.1, 0.9)), same = new Date(friday).getUTCMonth() === new Date(sunday).getUTCMonth(); add({ id: id('weekend', last.film, ymd(sunday)), kind: 'cinema', c: 'Entertainment', q: `Will ${last.film} be the number one film in US cinemas on the weekend of ${same ? `${date(friday).split(',')[0]}–${new Date(sunday).getUTCDate()}, ${new Date(sunday).getUTCFullYear()}` : `${date(friday).split(',')[0]} to ${date(sunday)}`}?`, close: friday, by: sunday + 2 * DAY, s: 'boxofficemojo.com: Weekend box office', p, key: { film: last.film, page: last.page, day: ymd(sunday) } }); } }
  // Cinema: how far does a new film get in the US? Its number one weekends show how old it is.
  for (const d of f.domestic || []) { const open = f.cinema.find(c => c.film === d.film)?.at; if (!open || now - open > 40 * DAY) continue; const age = (now - open) / DAY, room = age < 9 ? [1.6, 2] : age < 23 ? [1.15, 1.35] : [1.03, 1.1], size = d.gross >= 4e8 ? 5e7 : d.gross >= 1e8 ? 2.5e7 : 5e6; room.forEach((r, i) => { const level = Math.ceil(d.gross * r / size) * size; add({ id: id('domestic', d.film, level), kind: 'cinema', c: 'Entertainment', q: `Will ${d.film} pass $${Math.round(level / 1e6)} million in US cinemas by ${date(soon)}?`, close: early(now, soon), by: soon + 2 * DAY, s: 'boxofficemojo.com: Domestic total', p: i ? 25 : 55, key: { film: d.film, page: d.page, level } }); }); }
  // Tennis: the best ranked players at the next big tournament.
  for (const s of f.slams) for (const [who, list, end] of [["men's", s.men, s.end], ["women's", s.women, s.end - DAY]]) { if (end < now + 3 * DAY || !list.length) continue; const sum = list.reduce((a, x) => a + x.points ** 1.6, 0); list.slice(0, 3).forEach(x => add({ id: id('slam', s.name, s.year, x.name), kind: 'slam', c: 'Sport', q: `Will ${x.name} win the ${who} singles at the ${s.year} ${s.name}${s.name === 'US Open' ? ' (tennis)' : ''} on ${date(end)}?`, close: end - 2 * DAY, by: end + DAY, s: `${s.site}: ${who[0].toUpperCase() + who.slice(1)} singles champion`, p: pc(0.85 * x.points ** 1.6 / sum), key: { event: s.name, who: x.name, page: x.page, sex: who, day: ymd(end) } })); }
  // The Super Bowl is on the second Sunday of February.
  const y = new Date(now).getUTCFullYear() + (new Date(now).getUTCMonth() > 7 ? 1 : 0), feb = Date.UTC(y, 1, 1), bowl = feb + ((7 - new Date(feb).getUTCDay()) % 7 + 7) * DAY, roman = n => [[50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']].reduce(([s, m], [v, r]) => { while (m >= v) { s += r; m -= v; } return [s, m]; }, ['', n])[0];
  if (bowl > now + 10 * DAY && bowl < now + 90 * DAY) for (const t of champions(games).slice(0, 5)) if (t.p >= 0.06) add({ id: id('bowl', y, t.team), kind: 'bowl', c: 'Sport', q: `Will the ${t.team} win Super Bowl ${roman(y - 1966)} on ${date(bowl)}?`, close: bowl - 30 * DAY > now + 3 * DAY ? bowl - 30 * DAY : bowl - 2 * DAY, by: bowl + DAY, s: 'nfl.com: Super Bowl winner', p: pc(t.p), key: { team: t.team, day: ymd(bowl) } });
  // Markets: where do they close on the last working day of this month and the next?
  const d0 = new Date(now), ends = [Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 1, 1) - DAY, Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth() + 2, 1) - DAY].map(workday);
  for (const [k, name, source, unit] of [['SP500', 'the S&P 500 close above', 'reuters.com: S&P 500 closing level', 100], ['BRENT', 'Brent crude oil close above', 'eia.gov: Europe Brent spot price', 5], ['US10Y', 'the 10-year US Treasury yield be above', 'home.treasury.gov: Daily 10-year par yield', 0.1]]) {
    const rows = f.series[k] || []; if (rows.length < 40) continue; const flat = k === 'US10Y', value = rows.at(-1)[1], day1 = moves(rows, flat);
    for (const at of ends) { const days = Math.round((at - now) / DAY * 5 / 7); if (days < 3) continue; const spread = day1 * Math.sqrt(days), base = Math.round(value / unit) * unit; for (const level of [base, base + unit * Math.max(1, Math.round((flat ? spread : value * spread) * 0.8 / unit))]) { const p = 1 - normal((flat ? level - value : Math.log(level / value)) / spread); if (p < 0.12 || p > 0.88) continue; const say = flat ? `${level.toFixed(1)}%` : k === 'SP500' ? level.toLocaleString('en-US') : `$${level} a barrel`; add({ id: id('market', k, level, ymd(at)), kind: 'market', c: 'Money', q: `Will ${name} ${say} on ${date(at)}?`, close: at - 3 * DAY, by: at + 2 * DAY, s: source, p: pc(p), rough: false, key: { series: k, level: +level.toFixed(2), day: ymd(at) } }); } }
  }
  // The AI ranking: which company has the best model at the end of next month?
  const seen = new Map(); for (const r of [...f.arena].sort((a, b) => b.rating - a.rating)) if (ORGS[r.org] && !seen.has(r.org)) seen.set(r.org, r.rating);
  const lead = [...seen].slice(0, 4), first = lead[0]?.[1] || 0, sum = lead.reduce((a, [, v]) => a + Math.exp((v - first) / 14), 0);
  for (const [org, v] of lead) { const p = 0.96 * Math.exp((v - first) / 14) / sum; if (p >= 0.05) add({ id: id('arena', org, ymd(soon)), kind: 'arena', c: 'Tech', q: `Will ${ORGS[org]} have the number one model on the LMArena text leaderboard on ${date(soon)}?`, close: soon - 7 * DAY, by: soon + 2 * DAY, s: 'lmarena.ai: Text leaderboard, overall', p: pc(p), key: { org: ORGS[org], day: ymd(soon) } }); }
  out.push(...fightQuestions(f.fights || [], now));
  return out;
}
/** Settles the ones that can be settled from the same lists: true, false, or null while it isn't known. */
export function answerReady({ kind, key }, f, now) {
  if (kind === 'market') { const row = (f.series[key.series] || []).find(r => r[0] === key.day); return row ? row[1] > key.level : null; }
  if (kind === 'music') { const w = f.music.find(m => ymd(m.at) === key.day); return w ? w.song === key.song : null; }
  if (kind === 'cinema' && key.day) { const w = f.cinema.find(c => ymd(c.at) === key.day); return w ? w.film === key.film : null; }
  if (kind === 'fight') return answerFight(key, f.fights);
  if (kind === 'arena') { const top = [...f.arena].sort((a, b) => a.rank - b.rank)[0]; return top && top.day >= key.day && now > Date.parse(key.day) ? ORGS[top.org] === key.org : null; }
  return null;
}
export { each, NY };
