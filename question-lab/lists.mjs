// Questions that come straight from public lists, without an AI: who wins an election, an award, or how far a film gets.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DAY, MONTHS, clamp, date, each, load, missing, plain, ymd } from './lib.mjs';
import { words } from './news.mjs';

const RAW = process.env.RAW || 'out/raw';
const wiki = (name, page) => load(`wiki-${name}.txt`, `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(page)}&prop=wikitext&format=json&formatversion=2&redirects=1`, { kind: 'text', cut: t => JSON.parse(t).parse?.wikitext || '' });
const id = (...p) => plain(p.join(' ')).replace(/ /g, '-'), slug = t => plain(t).replace(/ /g, '-').slice(0, 60);

/** How many people looked up each Wikipedia page in the last week. It shows who and what people care about. */
export async function views(titles, now) {
  const file = `${RAW}/views.json`, known = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}, from = ymd(now - 8 * DAY).replace(/-/g, ''), to = ymd(now - DAY).replace(/-/g, '');
  if (!process.env.OFFLINE) {
    // A page nobody has written (404) has no readers. Any other "no" means asking too fast, so wait and ask again.
    let failed = 0; await each([...new Set(titles)].filter(t => !(t in known)), 5, async t => {
      for (let i = 1; i <= 5; i++) { try { const r = await fetch(`https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/en.wikipedia/all-access/user/${encodeURIComponent(t.replace(/ /g, '_'))}/daily/${from}/${to}`, { headers: { 'user-agent': 'PrivictQuestionLab/0.1 (https://github.com/charliegonebrown/Privict)' }, signal: AbortSignal.timeout(20_000) }); if (r.ok || r.status === 404) { known[t] = r.ok ? (await r.json()).items.reduce((a, x) => a + x.views, 0) : 0; return; } } catch { /* try again */ } await new Promise(done => setTimeout(done, 1500 * i)); }
      failed++;
    });
    if (failed) missing.push(`how many people read ${failed} pages`);
    mkdirSync(RAW, { recursive: true }); writeFileSync(file, JSON.stringify(known));
  }
  return t => known[t] || 0;
}
const links = t => [...t.matchAll(/\[\[([^|\]#]+)(?:#[^|\]]*)?(?:\|([^\]]+))?\]\]/g)].map(m => ({ page: m[1].trim(), text: words(m[2] || m[1]).trim() })).filter(l => !/^(File|Image|Category|List of|Wikipedia):?/.test(l.page));
/** Splits a chance of about 85% between the best known names, most to the best known. */
const share = list => { const root = list.map(x => Math.sqrt(x.views + 50)), sum = root.reduce((a, b) => a + b, 0); return root.map(r => Math.round(clamp(100 * r / sum, 6, 70))); };

// ---- elections
export async function elections(now, days = 118) {
  const found = [];
  for (const y of new Set([new Date(now).getUTCFullYear(), new Date(now + days * DAY).getUTCFullYear()])) {
    for (const l of ((await wiki(`elections-${y}`, `${y} national electoral calendar`)) || '').split('\n')) {
      const [, d, m] = l.match(/^\*+ ?(\d{1,2}) ([A-Z][a-z]+)/) || [], month = MONTHS.indexOf(m); if (month < 0) continue;
      const at = Date.UTC(y, month, Number(d)); if (at < now + 2 * DAY || at > now + days * DAY) continue;
      const country = (l.match(/\[\[Elections in [^|\]]+\|([^\]]+)\]\]/) || [])[1], page = links(l).find(x => /election$/.test(x.page) && !/^Elections in/.test(x.page) && /presidential|general|parliamentary|legislative|federal/.test(x.page)); if (!country || !page) continue;
      if (!found.some(f => f.page === page.page)) found.push({ at, country, page: page.page, president: /president/i.test(page.text), indirect: /indirect|Convention|Assembly\)/i.test(l) });
    }
  }
  const out = [];
  for (const e of found.slice(0, 16)) {
    const text = await wiki(`vote-${slug(e.page)}`, e.page); if (!text) continue;
    const box = text.slice(0, 9000), pick = re => [...box.matchAll(re)].map(m => links(m[1])[0] || { page: words(m[1]).trim(), text: words(m[1]).trim() }).map(n => ({ ...n, text: n.text.replace(/ \([^)]*\)$/, '') })).filter(n => /^\p{Lu}/u.test(n.text) && !/^\{|\}$/.test(n.text));
    let names = e.president ? pick(/\|\s*(?:candidate|nominee)\d+\s*=\s*([^\n]+)/g) : pick(/\|\s*party\d+\s*=\s*([^\n]+)/g);
    if (!names.length && e.president) { // not in the summary yet, so read the list of candidates
      const part = text.split(/\n==+ ?(?:[^=\n]*(?:andidates|ominees)[^=\n]*)==+/)[1]?.split(/\n==+ ?[^=\n]*(?:Declined|Withdr|Potential|Speculat|Opinion|Results|References)/)[0] || '';
      names = [...part.matchAll(/^[*|!][^\n]*?\[\[([^|\]#]+)(?:\|([^\]]+))?\]\]/gm)].map(m => ({ page: m[1], text: words(m[2] || m[1]).trim() })).filter(n => /^[A-ZÀ-Þ][^\d]+ [A-ZÀ-Þ]/.test(n.text) && !/party|movement|alliance|assembly|president|minister|senator|election|union|front|member|mayor|national|list/i.test(n.text)).slice(0, 30);
    }
    const seen = new Set(); out.push({ ...e, indirect: e.indirect || /Federal Convention|indirect(?:ly)? elect/i.test(box), demonym: (e.page.match(/^(?:20\d\d|Next) (.+?) (?:presidential|general|parliamentary|legislative|federal)/) || [])[1], names: names.filter(n => n.text.length > 3 && !seen.has(n.page) && seen.add(n.page)).map(n => ({ ...n, told: text.split(n.text.split(' ').at(-1)).length - 1 })) });
  }
  return out;
}
export function electionQuestions(list, viewsOf, now, each = 3) {
  return list.flatMap(e => {
    // One day in the news can make anyone the most read, so how often the election's own page names them counts more.
    const top = e.names.map(n => ({ ...n, views: Math.log2(viewsOf(n.page) + 64) ** 2 * (n.told || 1) })).sort((a, b) => b.views - a.views).slice(0, each); if (top.length < 2) return [];
    const odds = share(top), kind = e.president ? 'presidential' : 'parliamentary', of = /s$/.test(e.country) ? `${e.country}'` : `${e.country}'s`;
    return top.map((n, i) => ({ id: id('vote', e.country, ymd(e.at), n.text), kind: 'vote', c: 'Politics', // Many countries vote twice when nobody gets half. Who gets the most votes on the day is always clear.
      q: !e.president ? `Will ${/Party|Coalition|Union|Alliance|Movement|Congress|Front|Democrats|Greens/.test(n.text) && !/^The /.test(n.text) ? 'the ' : ''}${n.text} win the most seats in ${of} election on ${date(e.at)}?` : e.indirect ? `Will ${n.text} win ${of} presidential election on ${date(e.at)}?` : `Will ${n.text} get the most votes in ${of} presidential election on ${date(e.at)}?`, close: e.at - DAY / 2, by: e.at + 4 * DAY, s: `reuters.com: Results of the ${kind} election`, p: odds[i], key: { country: e.country, demonym: e.demonym, day: ymd(e.at), who: n.text, page: n.page }, rough: true }));
  });
}

// ---- awards
const SHOWS = [['globes', '84th Golden Globe Awards', 'Golden Globes', 'goldenglobes.com', /^Best (Motion Picture – (Drama|Musical or Comedy|Animated)|Director|(Fem|M)ale Actor in a Motion Picture – (Drama|Musical or Comedy))|^Best Performance in a Motion Picture/], ['oscars', '99th Academy Awards', 'Oscars', 'oscars.org', /^Best (Picture|Director|Actor|Actress|Animated Feature)/], ['grammys', '69th Annual Grammy Awards', 'Grammys', 'grammy.com', /^(Album|Record|Song) of the Year|^Best New Artist/]];
export async function shows(now) {
  const out = [];
  for (const [name, page, short, site, want] of SHOWS) {
    const t = await wiki(name, page); if (!t) continue;
    const when = words((t.match(/^\|\s*date\s*=\s*(.+)$/m) || [])[1] || '').trim(), at = Date.parse(`${(when.match(/[A-Z][a-z]+ \d{1,2}, 20\d\d/) || [])[0]} UTC`); if (!(at > now + 3 * DAY)) continue;
    for (const [, head, body] of t.matchAll(/\{\{Award category\|[^|]*\|([\s\S]*?)\}\}\n([\s\S]*?)(?=\n\||\n\{\{|$)/g)) {
      const category = words(head).trim(); if (!want.test(category)) continue;
      const people = body.split('\n').filter(l => /^\*(?!\*)\s*(?:''|"|“)*\s*\[\[/.test(l)).map(l => { const all = links(l.replace(/<ref[\s\S]*$/, '')); return { ...(all[0] || {}), by: all[1]?.text, quoted: /^\*+ ?"/.test(l) }; }).filter(n => n.text); if (people.length > 2) out.push({ show: short, site, at, category, people });
    }
  }
  return out;
}
export function awardQuestions(list, viewsOf, now, each = 2) {
  return list.flatMap(c => {
    const top = c.people.map(n => ({ ...n, views: viewsOf(n.page) })).sort((a, b) => b.views - a.views), odds = share(top);
    return top.slice(0, each).map((n, i) => ({ id: id('award', c.show, c.category, n.text), kind: 'award', c: 'Entertainment', q: `Will ${n.quoted ? `"${n.text}"` : n.text} win ${c.category} at the ${c.show} on ${date(c.at)}?`, close: c.at - DAY / 2, by: c.at + 2 * DAY, s: `${c.site}: Winner of ${c.category}`, p: odds[i], key: { show: c.show, category: c.category, who: n.text, page: n.page, day: ymd(c.at) }, rough: true }));
  });
}

// ---- box office
/** When each film came out, from its own page. */
export async function releases(films) {
  const out = {};
  await each(films.top.slice(0, 8), 3, async f => { const name = f.split(': $')[0], tries = [`${name} (2026 film)`, `${name} (film)`, name]; for (const page of tries) { const t = await wiki(`film-${slug(page)}`, page), m = (t || '').match(/\{\{Film date\|([^{}]*(?:\{\{[^{}]*\}\}[^{}]*)*)\}\}/i); if (!m) continue; const all = [...m[1].matchAll(/(20\d\d)\|(\d{1,2})\|(\d{1,2})/g)].map(d => Date.UTC(+d[1], +d[2] - 1, +d[3])); if (all.length) { out[name] = Math.max(...all.slice(0, 3)); break; } } });
  return out;
}
export function filmQuestions(films, out0, now) {
  const out = [], month = new Date(now), end = Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 2, 1) - DAY, say = n => (n >= 1e9 ? `$${+(n / 1e9).toFixed(2)} billion` : `$${Math.round(n / 1e6)} million`), rows = films.top.map(f => { const m = f.match(/^(.*): \$([\d,]+) worldwide/); return m && { name: m[1], gross: Number(m[2].replace(/,/g, '')), age: out0[m[1]] ? (now - out0[m[1]]) / DAY : 999 }; }).filter(Boolean);
  const add = (key, q, p) => out.push({ id: id('film', ...Object.values(key)), kind: 'film', c: 'Entertainment', q, close: Math.round(now + (end - now) * 0.4), by: end + 2 * DAY, s: 'boxofficemojo.com: Worldwide total', p, key: { ...key, to: end }, rough: true });
  // A film earns most of its money in its first weeks, so how far it can still go depends on how new it is.
  for (const f of rows) { const room = f.age < 9 ? [1.7, 2.1] : f.age < 23 ? [1.15, 1.35] : f.age < 46 ? [1.04, 1.12] : null; if (!room) continue; const size = f.gross >= 5e8 ? 5e7 : 2.5e7; [[room[0], 55], [room[1], 25]].forEach(([far, p]) => { const level = Math.ceil(f.gross * far / size) * size; add({ film: f.name, level }, `Will ${f.name} pass ${say(level)} worldwide by ${date(end)}?`, p); }); }
  const chase = rows.slice(1).find(r => r.age < 23 && r.gross * 2.6 > rows[0].gross); if (chase) add({ film: chase.name, over: rows[0].name }, `Will ${chase.name} pass ${rows[0].name} worldwide by ${date(end)}?`, 25);
  return out;
}
/** Everything above in one go. */
export async function listQuestions(films, now) {
  const votes = await elections(now), prizes = await shows(now), viewsOf = await views([...votes.flatMap(v => v.names.map(n => n.page)), ...prizes.flatMap(c => c.people.map(n => n.page))], now);
  return { questions: [...electionQuestions(votes, viewsOf, now), ...awardQuestions(prizes, viewsOf, now), ...filmQuestions(films, await releases(films), now)], votes, prizes, viewsOf };
}
