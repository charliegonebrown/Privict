// Big fights in boxing and the UFC. Wikipedia has a page for every one that people talk about, with the date, the fighters and, afterwards, the winner.
import { DAY, HOUR, MONTHS, clamp, date, load, plain } from './lib.mjs';
import { words } from './news.mjs';

const link = t => { const m = String(t || '').match(/\[\[([^|\]#]+)(?:#[^|\]]*)?(?:\|([^\]]+))?\]\]/); return m && { page: m[1].trim(), name: words(m[2] || m[1]).trim() }; };
const field = (text, name) => (text.match(new RegExp(`\\|\\s*${name}\\s*=[ \\t]*([^\\n]*)`, 'i')) || [])[1] || '';
/** "24 December 2026", "December 24, 2026" and "{{start date|2026|12|24}}" all become "2026-12-24". */
export function dayIn(text) {
  const M = MONTHS.join('|'), two = n => String(n).padStart(2, '0'); let m;
  if ((m = text.match(/(20\d\d)\|0?(\d{1,2})\|0?(\d{1,2})/))) return `${m[1]}-${two(m[2])}-${two(m[3])}`;
  if ((m = text.match(new RegExp(`(\\d{1,2}) (${M}),? (20\\d\\d)`)))) return `${m[3]}-${two(MONTHS.indexOf(m[2]) + 1)}-${two(m[1])}`;
  if ((m = text.match(new RegExp(`(${M}) (\\d{1,2}),? (20\\d\\d)`)))) return `${m[3]}-${two(MONTHS.indexOf(m[1]) + 1)}-${two(m[2])}`;
  return null;
}
/** The big fights that are coming up, and the ones that just happened: { sport, day, a, b, winner }. The pages that people edited last are always the ones about fights of these weeks. */
export async function fights(now) {
  const out = [];
  for (const [sport, what] of [['boxing', 'hastemplate:"Infobox boxing match"'], ['ufc', 'hastemplate:"Infobox MMA event" intitle:UFC']]) {
    const got = await load(`fights-${sport}.json`, `https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrlimit=50&gsrsort=last_edit_desc&prop=revisions&rvprop=content&rvslots=main&gsrsearch=${encodeURIComponent(what)}`, { cut: r => (r.query?.pages || []).map(p => ({ title: p.title, text: (p.revisions?.[0]?.slots?.main?.content || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<ref[^>/]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/g, '').slice(0, 14_000) })) });
    for (const p of got || []) { const f = sport === 'ufc' ? ufc(p) : / vs/.test(p.title) ? boxing(p) : null; if (f && Math.abs(Date.parse(f.day) - now) < 110 * DAY) out.push({ sport, page: p.title, ...f }); }
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}
/** The name people use: "Haney" for Devin Haney, "Garcia" for Ryan Garcia Jr. */
export const last = name => plain(name).split(' ').filter(w => !/^(?:jr|sr|ii|iii)$/.test(w)).at(-1);
const wins = t => { const m = words(t).match(/(\d+)\s*[–-]\s*(\d+)/); return m ? [+m[1], +m[2]] : null; };
export function boxing({ text }) {
  text = text.slice(Math.max(0, text.search(/\{\{Infobox boxing ?match/i))); // only the box, because the lines above it hold other dates
  const a = link(field(text, 'fighter1')), b = link(field(text, 'fighter2')), day = dayIn(field(text, 'fight ?date')); if (!a || !b || !day) return null;
  const result = plain(words(field(text, 'result'))), won = [a, b].filter(x => new RegExp(`^(?:${plain(x.name)}|${last(x.name)})\\b`).test(result));
  // Who won more of their fights so far is a bit more likely to win this one.
  const odds = r => (r ? Math.log((r[0] + 2) / (r[1] + 1)) : 1), gap = odds(wins(field(text, 'record1'))) - odds(wins(field(text, 'record2')));
  return { day, a, b, title: false, p: clamp(1 / (1 + Math.exp(-0.5 * gap)), 0.25, 0.75), winner: won.length === 1 && !/draw|no contest/.test(result) ? won[0].name : null };
}
export function ufc({ text }) {
  text = text.slice(Math.max(0, text.search(/\{\{Infobox MMA event/i))); const day = dayIn(field(text, 'date')); if (!day) return null;
  // The table of fights starts with the main event. When it is over, the winner stands in front of "def."
  const [, how, one, mid, two] = (text.split(/\{\{MMAevent bout/i)[1] || '').split(/\n\|/).map(x => x.trim()); void how; if (!two || !/^(?:def|vs|draw|nc)/i.test(mid)) return null;
  const a = link(one), b = link(two); if (!a || !b) return null; const champion = /\(c\)/.test(one) ? 0.62 : /\(c\)/.test(two) ? 0.38 : 0.53;
  return { day, a, b, title: /\(c\)/.test(one + two), p: champion, winner: /^def/i.test(mid) ? a.name : null };
}
/** "Will Devin Haney beat Liam Paro on December 19, 2026?" */
export const fightQuestions = (list, now) => list.filter(f => !f.winner && Date.parse(f.day) + 6 * HOUR > now && Date.parse(f.day) < now + 75 * DAY).map(f => ({
  id: `fight-${plain(`${f.day} ${f.a.name} ${f.b.name}`).replace(/ /g, '-')}`, kind: 'fight', c: 'Sport', q: `Will ${f.a.name} beat ${f.b.name} on ${date(Date.parse(f.day) + 12 * HOUR)}?`, close: Date.parse(f.day) + 14 * HOUR, by: Date.parse(f.day) + 40 * HOUR,
  s: `${f.sport === 'ufc' ? 'ufc.com' : 'espn.com'}: Official result of the fight`, p: Math.round(100 * f.p), rough: true, key: { day: f.day, a: f.a.name, b: f.b.name, pages: [f.a.page, f.b.page], sport: f.sport },
}));
export const answerFight = (key, list) => { const f = list.find(x => x.day === key.day && x.a.name === key.a && x.b.name === key.b) || list.find(x => x.winner && [last(x.a.name), last(x.b.name)].sort().join() === [last(key.a), last(key.b)].sort().join() && Math.abs(Date.parse(x.day) - Date.parse(key.day)) < 3 * DAY); return f?.winner ? last(f.winner) === last(key.a) : null; };
