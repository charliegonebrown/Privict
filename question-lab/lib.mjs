// Small helpers shared by every part of the question lab.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

export const MIN = 6e4, HOUR = 36e5, DAY = 864e5;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const formats = new Map(); // making one of these is slow, so each is made once
const format = (zone, long) => { const k = zone + long; if (!formats.has(k)) formats.set(k, new Intl.DateTimeFormat(long ? 'en-US' : 'en-CA', { timeZone: zone, year: 'numeric', month: long ? 'long' : '2-digit', day: long ? 'numeric' : '2-digit' })); return formats.get(k); };
/** "December 26, 2026" as people in that place would say it. */
export const date = (t, zone = 'UTC') => format(zone, true).format(t);
/** "2026-12-26" in that place. */
export const ymd = (t, zone = 'UTC') => format(zone, false).format(t);
/** The moment a day starts in a place, as a time in milliseconds. */
export function midnight(day, zone = 'UTC') {
  const guess = Date.parse(day + 'T00:00:00Z');
  for (let h = -14; h <= 14; h++) { const t = guess - h * HOUR; if (ymd(t, zone) === day && ymd(t - 1, zone) !== day) return t; }
  for (let q = -56; q <= 56; q++) { const t = guess - q * 15 * MIN; if (ymd(t, zone) === day && ymd(t - 1, zone) !== day) return t; }
  return guess;
}
export const clamp = (x, low, high) => Math.min(high, Math.max(low, x));
/** The chance that a normal value is below x. */
export function normal(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return x > 0 ? 1 - p : p;
}
export const plain = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').replace(/ß/g, 'ss').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const RAW = process.env.RAW || 'out/raw', OFFLINE = process.env.OFFLINE === '1';
export const missing = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
// Sites that say no when they are asked too fast, and how long to leave between two questions.
const GAP = { 'en.wikipedia.org': 500 }, line = new Map();
/** Waits until it is our turn to ask this site something. */
async function turn(url) { const { hostname } = new URL(url), gap = GAP[hostname]; if (!gap) return; const before = line.get(hostname) || Promise.resolve(); line.set(hostname, before.then(() => sleep(gap))); await before; }
/** Downloads something once and keeps a copy, so a run can be repeated later on exactly the same facts. */
export async function load(name, url, { kind = 'json', cut, tries = 3 } = {}) {
  const file = `${RAW}/${name}`;
  if (OFFLINE || existsSync(file)) {
    if (!existsSync(file)) { missing.push(name); return null; }
    const text = readFileSync(file, 'utf8');
    return kind === 'json' ? JSON.parse(text) : text;
  }
  for (let i = 1; ; i++) try {
    await turn(url);
    const res = await fetch(url, { headers: { 'user-agent': 'PrivictQuestionLab/0.1 (https://github.com/charliegonebrown/Privict)' }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw Object.assign(new Error(String(res.status)), { busy: [429, 503].includes(res.status), wait: Number(res.headers.get('retry-after')) || 0 });
    let data = kind === 'json' ? await res.json() : await res.text();
    if (cut) data = cut(data);
    mkdirSync(RAW, { recursive: true });
    writeFileSync(file, kind === 'json' ? JSON.stringify(data) : data);
    return data;
  } catch (error) {
    // "Too many questions" is not a real no: wait as long as the site wants, and ask again.
    if (i >= (error.busy ? tries + 4 : tries)) { missing.push(name); console.log(`Could not get ${name}: ${error.message}`); return null; }
    await sleep(error.busy ? Math.min(90, Math.max(error.wait, 8 * i)) * 1000 : 1500 * i);
  }
}
/** Runs `work` on every item, a few at a time, and keeps the order. */
export async function each(items, limit, work) {
  const out = [], queue = items.map((x, i) => [x, i]);
  await Promise.all(Array.from({ length: limit }, async () => { while (queue.length) { const [x, i] = queue.shift(); out[i] = await work(x, i); } }));
  return out;
}
// ---- testing on older news
/** The day we pretend it is, when that is more than two days ago. Wikipedia must then be read as it was, or its pages would tell how everything ended. */
export const PAST = Number(process.env.NOW) && Date.now() - Number(process.env.NOW) > 2 * DAY ? Number(process.env.NOW) : 0;
/** The plain text of a page's introduction, without boxes, notes and pictures. */
export function introduction(html) {
  let h = String(html || '').replace(/<style[\s\S]*?<\/style>|<sup[\s\S]*?<\/sup>|<!--[\s\S]*?-->/g, ''), before; do { before = h; h = h.replace(/<table(?:(?!<table)[\s\S])*?<\/table>/g, ''); } while (h !== before);
  return [...h.matchAll(/<p(?: [^>]*)?>([\s\S]*?)<\/p>/g)].map(([, t]) => t.replace(/<[^>]+>/g, '').replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' ').replace(/ ?Cite error:.*$/, '');
}
/** A page's introduction as it was on that older day: { title, day, text }, or null when the page didn't exist yet. */
export async function pageThen(title) {
  const got = await load(`then-${plain(title).replace(/ /g, '-').slice(0, 80)}.json`, `https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&titles=${encodeURIComponent(title)}&prop=revisions&rvprop=ids%7Ctimestamp&rvlimit=1&rvdir=older&rvstart=${encodeURIComponent(new Date(PAST).toISOString())}`, { cut: r => r.query?.pages?.[0]?.revisions?.[0] || {} }); if (!got?.revid) return null;
  const text = await load(`text-${got.revid}.json`, `https://en.wikipedia.org/w/api.php?action=parse&format=json&formatversion=2&oldid=${got.revid}&prop=text&section=0`, { cut: r => introduction(r.parse?.text) }); return text ? { title, day: got.timestamp.slice(0, 10), text: text.slice(0, 9000) } : null;
}
