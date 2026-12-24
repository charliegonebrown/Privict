// The news desk: gathers what is going on from free public pages, asks an AI to write questions about it, and keeps the good ones.
import { DAY, MONTHS, PAST, date, load, pageThen, plain, ymd } from './lib.mjs';
import { papers } from './papers.mjs';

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
    const [title, name] = words(cell.replace(/align=left\s*\|/, '').replace(/\{\{small\|/g, '')).replace(/[{}]/g, '').split(/\s+[–-]\s+/); if (!name || !title || /^(?:vacant|disputed|none|tbd|collective)\b/i.test(name)) continue;
    const shaky = /caretaker|acting|interim|transition/i.test(title), office = title.replace(/caretaker|acting|interim|transitional/gi, '').trim();
    out.push({ country, title: short[office] || office, name: name.trim(), shaky });
  }
  return out;
}
/** How things stand today in the biggest stories: the start and the end of each Wikipedia introduction. */
export async function standing(titles) {
  const got = await load(`standing-${plain(titles.join(' ')).replace(/ /g, '-').slice(0, 60)}.json`, `https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&titles=${encodeURIComponent(titles.slice(0, 20).join('|'))}&prop=extracts&exintro=1&explaintext=1&exlimit=20&redirects=1`, { cut: r => (r.query?.pages || []).filter(p => p.extract).map(p => ({ title: p.title, text: p.extract.replace(/\s+/g, ' ').trim() })) });
  const list = PAST ? (await Promise.all((got || []).map(p => pageThen(p.title)))).filter(Boolean) : got || [];
  return list.map(p => `How things stand, ${p.title}: ${p.text.length < 620 ? p.text : `${p.text.slice(0, 180)} … ${p.text.slice(-420)}`}`);
}
/** Everything the desks read. */
export async function briefing(now, days = 7) { return { stories: await stories(now, days), ahead: await ahead(now), popular: await popular(now), films: await films(now), leaders: await leaders(), papers: await papers(now) }; }
export { date };
