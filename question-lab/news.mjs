// The news desk: gathers what is going on from free public pages, asks an AI to write questions about it, and keeps the good ones.
import { DAY, MONTHS, date, load, ymd } from './lib.mjs';

const wiki = (name, page) => load(`wiki-${name}.txt`, `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(page)}&prop=wikitext&format=json&formatversion=2&redirects=1`, { kind: 'text', cut: t => JSON.parse(t).parse?.wikitext || '' });
/** Wikipedia's page source as plain words. */
export const words = t => t.replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>/]*\/>/g, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, '').replace(/\{\{(?:nowrap|small|lang\|[a-z-]+)\|([^{}]*)\}\}/g, '$1').replace(/\{\{[^{}]*\}\}/g, '').replace(/\{\{[^{}]*\}\}/g, '').replace(/\[\[(?:File|Image):[^\]]*\]\]/g, '').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1').replace(/<[^>]+>/g, ' ').replace(/'{2,}/g, '').replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ');

/** The last days of world news: [{ day, desk, topic, text, sites }]. */
export async function stories(now, days = 7) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const t = now - i * DAY, d = new Date(t), page = await wiki(`news-${ymd(t)}`, `Portal:Current events/${d.getUTCFullYear()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`);
    let desk = '', path = [];
    for (const line of (page || '').replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
      const head = line.match(/^'''(.+?)'''/); if (head) { desk = head[1]; path = []; continue; }
      const [, stars, rest] = line.match(/^(\*+)\s*(.+)$/) || []; if (!stars) continue;
      const sites = [...rest.matchAll(/\[https?:\/\/(?:www\.)?([^/\s\]]+)/g)].map(m => m[1]), text = words(rest.replace(/\[https?:[^\]]*\]/g, '')).trim();
      if (!sites.length) { path[stars.length - 1] = text; path.length = stars.length; continue; }
      out.push({ day: ymd(t), desk, topic: path.slice(0, stars.length - 1).filter(Boolean).join(' / '), text: text.slice(0, 420), sites: [...new Set(sites)] });
    }
  }
  return out;
}
/** Dated events ahead: elections, ceremonies, tournaments. */
export async function ahead(now, days = 100) {
  const out = [], year = new Date(now).getUTCFullYear(), end = now + days * DAY, add = (y, m, d, text) => { const t = Date.UTC(y, m, d, 12); if (t > now - DAY / 2 && t < end) out.push({ day: ymd(t), text: text.replace(/\s+/g, ' ').trim().slice(0, 260) }); };
  for (const y of [year, year + 1]) {
    const general = await wiki(`year-${y}`, String(y)), part = (general || '').split(/==\s*(?:Predicted and s|S)cheduled events\s*==/)[1]?.split(/\n==[^=]/)[0] || '';
    for (const l of words(part).split('\n')) { const [, m, d, text] = l.match(new RegExp(`^\\*+ ?(${MONTHS.join('|')}) (\\d{1,2})(.*)$`)) || []; if (m) add(y, MONTHS.indexOf(m), Number(d), `${m} ${d}${text}`); }
    const votes = await wiki(`elections-${y}`, `${y} national electoral calendar`); let month = -1;
    for (const l of words(votes || '').split('\n')) { const h = l.match(/^==\s*([A-Z][a-z]+)\s*==/); if (h) { month = MONTHS.indexOf(h[1]); continue; } const [, d, text] = l.match(/^\*+ ?(\d{1,2}) [A-Z][a-z]+: (.*)$/) || []; if (d && month >= 0) add(y, month, Number(d), `Election in ${text}`); }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}
/** What people looked up most yesterday, with a line about each. */
export async function popular(now) {
  const page = await load('popular.json', `https://en.wikipedia.org/api/rest_v1/feed/featured/${ymd(now).replace(/-/g, '/')}`, { cut: f => ({ main: (f.news || []).map(n => n.story.replace(/<[^>]+>/g, '')), read: (f.mostread?.articles || []).map(a => ({ name: a.titles?.normalized, what: a.description || '', views: a.views, about: String(a.extract || '').slice(0, 330) })) }) });
  return page || { main: [], read: [] };
}
/** This year's biggest films and the next releases. */
export async function films(now) {
  const y = new Date(now).getUTCFullYear(), page = await wiki(`film-${y}`, `${y} in film`), next = await wiki(`film-us-${y + 1}`, `List of American films of ${y + 1}`), top = [];
  const table = (page || '').split(/Highest-grossing films of/)[1]?.split('\n|}')[0] || '';
  for (const row of table.split('\n|-')) { const t = words(row).replace(/†|\{\{.*?\}\}/g, ''), gross = t.match(/\$([\d,]{9,})/); const name = row.match(/''\[\[(?:[^|\]]*\|)?([^\]]+)\]\]''/); if (gross && name) top.push(`${name[1]}: $${gross[1]} worldwide${/currently playing/.test(row) ? ', still in cinemas' : ''}`); }
  const soon = []; let month = '', day = '';
  for (const l of (next || '').split('\n').slice(0, 900)) { const m = l.match(/(JANUARY|FEBRUARY|MARCH)/i); if (/rowspan|style/.test(l) && m) month = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase(); const d = l.match(/'''\s*(\d{1,2})\s*'''/); if (d) day = d[1]; const n = l.match(/^\|\s*''\[\[(?:[^|\]]*\|)?([^\]]+)\]\]''/); if (n && month && day && soon.length < 24) soon.push(`${n[1]} (${month} ${day}, ${y + 1})`); }
  return { top, soon };
}
/** Nominees for the next big ceremonies. */
export async function awards(now) {
  const out = [];
  for (const [name, page] of [['globes', '84th Golden Globe Awards'], ['oscars', '99th Academy Awards'], ['grammys', '69th Annual Grammy Awards']]) {
    const t = await wiki(name, page); if (!t) continue;
    const when = (t.match(/^\|\s*date\s*=\s*([^\n<|{]+)/m) || [])[1]?.trim(), host = words((t.match(/\|\s*host\s*=\s*([^\n]+)/) || [])[1] || '').trim(), lists = [];
    for (const [, head, body] of t.matchAll(/\{\{Award category\|[^|]*\|([\s\S]*?)\}\}\n([\s\S]*?)(?=\n\||\n\{\{|$)/g)) { const names = body.split('\n').filter(l => /^\*/.test(l)).map(l => words(l).replace(/^\*+/, '').trim().split(' – ')[0]).filter(Boolean); if (names.length > 2) lists.push(`${words(head).trim()}: ${names.slice(0, 8).map(n => n.split(';').slice(0, 1).join('').trim()).join('; ')}`); }
    out.push({ name: page, when, host, lists: lists.slice(0, 12) });
  }
  return out;
}
/** Who runs each country right now: [{ country, title, name, shaky }]. */
export async function leaders() {
  const page = await wiki('leaders', 'List of current heads of state and government'), out = [], short = { 'General Secretary of the Communist Party': 'leader of the Communist Party' };
  // Only the first table: UN members and observers. The page lists disputed places separately, with other countries' names in the same row.
  const table = (page || '').slice((page || '').indexOf('[[List of sovereign states|State]]')).split('\n|}')[0];
  for (const row of table.split(/\n![^\n]*scope="row"/).slice(1)) {
    const country = (row.split('\n')[0].match(/\{\{flag\|([^}|]+)/) || [])[1]; if (!country) continue;
    // The person with the real power is in a coloured cell. Notes and sources are cut out first, because they contain links too.
    let clean = row.split(/\n==/)[0].replace(/<!--[\s\S]*?-->/g, ''); for (let i = 0; i < 4; i++) clean = clean.replace(/<ref[^>/]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, '').replace(/\{\{(?:efn|cite)[^{}]*\}\}/g, '');
    const cell = (clean.match(/\{\{(?:success|operational)\s*\|([^\n]*)/) || [])[1]; if (!cell) continue;
    const [title, name] = words(cell.replace(/align=left\s*\|/, '').replace(/\{\{small\|/g, '')).replace(/[{}]/g, '').split(/\s+[–-]\s+/); if (!name || !title) continue;
    const shaky = /caretaker|acting|interim|transition/i.test(title), office = title.replace(/caretaker|acting|interim|transitional/gi, '').trim();
    out.push({ country, title: short[office] || office, name: name.trim(), shaky });
  }
  return out;
}
/** Conflicts and political stories that have been going on for a while. */
export async function ongoing() {
  const page = await wiki('ongoing', 'Portal:Current events/Sidebar'), text = words(page || ''), part = (from, to) => (text.split(from)[1] || '').split(to)[0].split('\n').map(l => l.replace(/^[:*\s]+/, '').trim()).filter(l => l.length > 7 && !/^\[|edit|^\d/.test(l));
  return [...new Set([...part('Politics and diplomacy', 'Elections and referendums'), ...part('Ongoing conflicts', 'See also')])];
}
/** Headlines from the last day and a half, from newspapers everywhere. */
export async function headlines(want = [0, 1, 2, 3, 4, 5, 6]) {
  const all = [];
  for (const [i, q] of ['(ceasefire OR sanctions OR invasion)', '(election OR parliament OR "prime minister")', '(trial OR verdict OR sentencing)', '(album OR "box office" OR premiere)', '("artificial intelligence" OR OpenAI OR Nvidia)', '("central bank" OR inflation OR "interest rates")', '(bitcoin OR crypto OR SEC)'].entries()) {
    if (!want.includes(i)) continue;
    const got = await load(`gdelt-${i}.json`, `http://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(q + ' sourcelang:english')}&mode=artlist&maxrecords=60&format=json&timespan=36h&sort=hybridrel`, { cut: r => (r.articles || []).map(a => ({ title: a.title.replace(/\s+([.,:;?!'’%])/g, '$1').replace(/\s+/g, ' '), site: a.domain })), tries: 4 });
    all.push(...(got || []).map(x => ({ ...x, desk: i })));
    if (!process.env.OFFLINE) await new Promise(r => setTimeout(r, 11000));
  }
  const seen = new Set(); return all.filter(x => { const k = x.title.toLowerCase().slice(0, 50); if (seen.has(k)) return false; seen.add(k); return true; });
}
/** Everything the desks read. `want` limits the headlines to some subjects, because that service only allows one question every few seconds. */
export async function briefing(now, want) { return { stories: await stories(now), ahead: await ahead(now), popular: await popular(now), films: await films(now), awards: await awards(now), leaders: await leaders(), ongoing: await ongoing(), headlines: await headlines(want) }; }
export { date };
