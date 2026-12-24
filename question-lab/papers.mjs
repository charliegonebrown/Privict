// What the world's newspapers write about, from GDELT's free files. Each file holds every article of one quarter of an hour, with its title and the people and organisations in it.
// GDELT allows any use, also by a business, as long as it is named: https://www.gdeltproject.org/about.html#termsofuse
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { HOUR, each, missing, plain } from './lib.mjs';
import { country, forms } from './names.mjs';

const RAW = process.env.RAW || 'out/raw';
const unzip = b => { const start = 30 + b.readUInt16LE(26) + b.readUInt16LE(28), size = b.readUInt32LE(18); return inflateRawSync(size ? b.subarray(start, start + size) : b.subarray(start)).toString('utf8'); };
const letters = t => t.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** A title without the name of the newspaper behind it. */
export const headline = t => letters(t).replace(/\s+[|–—»·-]\s+[^|–—»·]{2,45}$/, '').replace(/\s+[|»]\s.*$/, '').trim();
/** Two days of newspapers, one file for every half hour: [{ t: title, d: site, p: people, o: organisations }]. */
export async function papers(now, hours = 48) {
  const file = `${RAW}/papers.json`; if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')); if (process.env.OFFLINE === '1') { missing.push('papers.json'); return []; }
  const step = HOUR / 2, count = hours * 2, base = now - now % step - step, seen = new Set(), out = []; let failed = 0;
  const parts = await each(Array.from({ length: count }, (_, i) => base - i * step), 4, async t => {
    const stamp = new Date(t).toISOString().replace(/[-:T]/g, '').slice(0, 14);
    for (let i = 0; i < 3; i++) try { const r = await fetch(`http://data.gdeltproject.org/gdeltv2/${stamp}.gkg.csv.zip`, { signal: AbortSignal.timeout(60_000) }); if (!r.ok) throw new Error(String(r.status)); return unzip(Buffer.from(await r.arrayBuffer())).split('\n').map(l => l.split('\t')).filter(c => c.length > 20).map(c => ({ t: headline((c[26] || '').match(/<PAGE_TITLE>(.*?)<\/PAGE_TITLE>/)?.[1] || ''), d: c[3], p: c[11], o: c[13] })); } catch { await new Promise(r => setTimeout(r, 2000)); }
    failed++; return [];
  });
  if (failed > count / 3) missing.push(`${failed} of ${count} newspaper files`);
  for (const x of parts.flat()) { const k = plain(x.t).slice(0, 70); if (x.t.length < 25 || x.t.length > 200 || seen.has(k)) continue; seen.add(k); out.push({ t: x.t, d: x.d, p: x.p ? x.p.split(';').slice(0, 12) : [], o: x.o ? x.o.split(';').slice(0, 10) : [] }); }
  mkdirSync(RAW, { recursive: true }); writeFileSync(file, JSON.stringify(out)); return out;
}

// ---- who and what the stories are about
const NOT_PEOPLE = /\b(?:los|las|abu|santa|instagram|lok|united|north|south|new|saint|gran|harry callahan|jesus|whatsapp|facebook|getty|photo|associated|christmas|prime|minister|president|senator|king|sir)\b/;
const NOT_FIRMS = /^(?:united states|white house|associated press|reuters|instagram|facebook|youtube|linkedin|twitter|supreme court|justice department|department of|ministry of|national weather|new york times|cnn|espn|united nations|city council|police|sheriff|university|college|school|church|newsfile|xinhua|academy|european union|congress|senate|parliament|federal reserve|nasdaq|securities)/;
// GDELT often misses the company in a title, so the ones everybody knows are looked for by name.
const FAMOUS = new Map(['OpenAI', 'Anthropic', 'Google', 'Apple', 'Microsoft', 'Meta', 'Amazon', 'Tesla', 'SpaceX', 'Nvidia', 'TikTok', 'ByteDance', 'xAI', 'Netflix', 'Disney', 'Paramount', 'Warner Bros', 'Intel', 'AMD', 'Samsung', 'Huawei', 'Boeing', 'Airbus', 'Ford', 'General Motors', 'Toyota', 'BYD', 'Volkswagen', 'Uber', 'Airbnb', 'Spotify', 'Nintendo', 'Sony', 'Rockstar Games', 'Coinbase', 'Binance', 'Kraken', 'Stripe', 'Shein', 'Temu', 'Starbucks', 'Nike', 'Starlink', 'Neuralink', 'Waymo', 'DeepSeek', 'Mistral', 'Perplexity', 'Oracle', 'Discord', 'Reddit', 'Snapchat', 'Roblox', 'Epic Games', 'Canva', 'Databricks', 'Revolut', 'Klarna'].map(n => [plain(n), n]));
const famous = t => [...FAMOUS.values()].filter(n => new RegExp(`(?:^|[^\\w-])${n}(?![\\w-])`).test(t)).map(n => plain(n));
const nice = n => FAMOUS.get(plain(n)) || n.split(' ').map(w => w.replace(/(^|-)([a-zà-ÿ])/g, (_, a, b) => a + b.toUpperCase())).join(' ');
/** The titles that say best what a group of titles is about, without saying the same thing twice. */
export function gist(titles, most = 3) {
  const times = new Map(), bag = t => new Set(plain(t).split(' ').filter(w => w.length > 3)); for (const t of titles) for (const w of bag(t)) times.set(w, (times.get(w) || 0) + 1);
  const score = t => { const b = bag(t); return [...b].reduce((a, w) => a + times.get(w), 0) / Math.sqrt(b.size + 3); }, out = [];
  for (const t of [...titles].sort((a, b) => score(b) - score(a))) { const b = bag(t); if (out.every(o => [...b].filter(w => bag(o).has(w)).length < 0.6 * Math.min(b.size, bag(o).size))) out.push(t); if (out.length >= most) break; }
  return out;
}
/** The people (or firms) most titles of one kind are about: ["Jensen Huang (212 articles): …; …"]. */
export function about(list, want, who = 'people', most = 24, least = 3) {
  const groups = new Map();
  for (const x of list) {
    if (!want.test(x.t)) continue; const t = ` ${plain(x.t)} `;
    for (const n of new Set(who === 'people' ? x.p : [...x.o, ...famous(x.t)])) { const w = plain(n).split(' '); if (who === 'people' ? w.length < 2 || w.length > 4 || NOT_PEOPLE.test(n) || w.at(-1).length < 3 || !t.includes(` ${w.at(-1)} `) : NOT_FIRMS.test(n) || n.length < 3 || !t.includes(` ${plain(n)} `)) continue; const k = who === 'people' ? w.at(-1) : plain(n), g = groups.get(k) || { names: new Map(), titles: [], sites: new Set() }; g.names.set(n, (g.names.get(n) || 0) + 1); g.titles.push(x.t); g.sites.add(x.d); groups.set(k, g); }
  }
  return [...groups.values()].filter(g => g.sites.size >= least).sort((a, b) => b.sites.size - a.sites.size).slice(0, most).map(g => { const name = nice([...g.names].sort((a, b) => b[1] - a[1])[0][0]); return { name, size: g.sites.size, line: `${name} (${g.sites.size} papers): ${gist(g.titles).map(t => t.slice(0, 130)).join('; ')}` }; });
}
const FIGHT = /\b(?:war|wars|strikes?|struck|attacks?|attacked|missiles?|drones?|troops|invade|invasion|invading|ceasefire|cease-fire|truce|peace|blockade|border|military|threat|threatens?|threatened|sanctions|bomb|bombing|airstrikes?|navy|tensions?|retaliat\w+)\b/i;
const GROUPS = ['Hamas', 'Hezbollah', 'Houthis', 'M23'], NOT_SIDES = new Set(['United Nations', 'European Union', 'Vatican City', 'Vatican']);
const TRADE = /\b(?:trade|tariffs?|chips?|semiconductors?|export(?:s| curbs| controls?)|stocks?|markets?)\b/i;
/** Pairs of countries or armed groups that the news puts against each other, most talked about first. `stories` are Wikipedia's daily news, which count for more. */
export function pairs(list, stories = [], most = 12) {
  const all = [...forms()].filter(([n]) => !NOT_SIDES.has(n)).concat(GROUPS.filter(g => !forms().has(g)).map(g => [g, new RegExp(` ${plain(g)} `)])), found = new Map();
  const add = (text, sites) => {
    // The Palestinian side in the news is Hamas, and the Houthis and Hezbollah stand for their part of Yemen and Lebanon.
    const t = ` ${plain(text)} `, named = new Set(all.filter(([, r]) => r.test(t)).map(([n]) => (n === 'Palestine' ? 'Hamas' : n))), who = [...named].filter(n => !(n === 'Yemen' && named.has('Houthis')) && !(n === 'Lebanon' && named.has('Hezbollah'))); if (who.length < 2 || who.length > 3) return;
    for (let i = 0; i < who.length; i++) for (let j = i + 1; j < who.length; j++) { const sides = [who[i], who[j]].sort(), k = sides.join('|'), m = found.get(k) || { sides, direct: new Set(), near: new Set(), titles: [], other: [] }; sites.forEach(x => (who.length === 2 ? m.direct : m.near).add(x)); (who.length === 2 ? m.titles : m.other).push(text); found.set(k, m); }
  };
  for (const x of list) if (FIGHT.test(x.t) && !TRADE.test(x.t)) add(x.t, [x.d]);
  stories.forEach((s, i) => { if (/armed|international|politics/i.test(s.desk)) add(`${s.topic} ${s.text}`, Array.from({ length: 6 }, (_, n) => `wiki${i} ${n}`)); });
  // A title that names a third country is often about that one: "Iran blames the US for a strike in Iraq" doesn't put Iran against Iraq.
  const size = m => m.direct.size + m.near.size / 5, twin = ([a, b]) => b === 'Yemen' && found.has([a, 'Houthis'].sort().join('|'));
  return [...found.values()].filter(m => !twin(m.sides) && m.sides.join() !== 'Hamas,Hezbollah' && m.direct.size > 1).sort((a, b) => size(b) - size(a)).slice(0, most).map(m => ({ sides: m.sides, size: Math.round(size(m)), titles: [...m.titles, ...m.other.slice(0, m.titles.length > 5 ? 0 : 4)] }));
}
/** Groups titles by the countries in them (a leader counts for his country): ["Israel and United States (52 papers): …; …"]. */
export function between(list, want, leaders = [], least = 2, most = 10) {
  const all = [...forms()].filter(([n]) => !NOT_SIDES.has(n)), bosses = leaders.map(l => [country(l.country) || l.country, ` ${plain(l.name.split(' ').at(-1))} `]).filter(([, n]) => n.length > 5), groups = new Map();
  for (const x of list) { if (!want.test(x.t)) continue; const t = ` ${plain(x.t)} `, who = [...new Set([...all.filter(([, r]) => r.test(t)).map(([n]) => n), ...bosses.filter(([, n]) => t.includes(n)).map(([c]) => c)])].sort(); if (who.length < least || who.length > 3) continue; const k = who.join(' and '), g = groups.get(k) || { sites: new Set(), titles: [] }; g.sites.add(x.d); g.titles.push(x.t); groups.set(k, g); }
  return [...groups].filter(([, g]) => g.sites.size > 1).sort((a, b) => b[1].sites.size - a[1].sites.size).slice(0, most).map(([k, g]) => `${k} (${g.sites.size} papers): ${gist(g.titles, 2).map(t => t.slice(0, 150)).join('; ')}`);
}
export { country };
