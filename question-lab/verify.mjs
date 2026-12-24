// Can we settle questions without Polymarket? Answers their finished questions from our own sources and compares.
import { finishedMarket, sameFight } from './compare.mjs';
import { last } from './fights.mjs';
import { DAY, HOUR, each, plain, ymd } from './lib.mjs';
import { hottest } from './questions.mjs';
import { priceAt } from './sources.mjs';

const NAMES = { game: 'Games', above: 'Coin prices at a set time', touch: 'Coin prices reached', temp: 'Highest temperatures' };
/** Returns { byType, wrong, checked }: how often our own answer matches theirs. */
export async function verify(events, facts, now, fights = []) {
  const jobs = [], seen = new Set();
  for (const e of events) for (const m of e.m) { if (seen.has(m.id)) continue; seen.add(m.id); const x = finishedMarket(e, m, facts.games); if (x) jobs.push({ e, m, x }); }
  await each(jobs, 6, async j => {
    const { x } = j;
    if (x.what.kind === 'game') j.own = x.own;
    if (x.price) { const v = await priceAt(x.price.s, x.price.at); j.saw = v; j.own = v === null ? null : x.test(v); }
    if (x.touch) { const t = x.touch, all = facts.prices[t.s]?.hours || [], rows = all.filter(r => r[0] >= t.from && r[0] < t.to), edge = all.find(r => r[0] < t.from && r[0] + HOUR > t.from); const whole = rows.length >= (Math.min(t.to, now) - t.from) / HOUR - 1.01; const hit = rows.some(r => (t.up ? r[2] >= t.level : r[3] <= t.level)); j.saw = rows.length ? (t.up ? Math.max(...rows.map(r => r[2])) : Math.min(...rows.map(r => r[3]))) : null; j.own = hit ? true : edge && (t.up ? edge[2] >= t.level : edge[3] <= t.level) ? null : whole && now >= t.to ? false : null; }
    if (x.temp) { const c = facts.weather.find(w => w.icao === x.temp.icao), rows = (c?.seen || []).filter(r => ymd(r[0], c.zone) === x.temp.day), top = c && rows.length >= 18 ? hottest(c.seen, c.zone, x.temp.day, x.temp.unit) : null; j.saw = top; j.own = top === null ? null : x.test(top); }
  });
  const byType = {}, wrong = [];
  // Fights: who won according to Wikipedia, and according to them.
  for (const f of fights.filter(x => x.winner)) {
    const e = events.find(x => sameFight(x, { day: f.day, a: f.a.name, b: f.b.name })), m = e?.m.find(x => { const o = plain(x.o); return [f.a, f.b].every(y => o.includes(last(y.name))); }); if (!m) continue;
    const p = JSON.parse(m.p || '[]').map(Number), who = JSON.parse(m.o)[p.indexOf(1)]; if (!who) continue;
    const t = byType['Big fights'] ??= { finished: 0, answered: 0, same: 0, events: new Set() }; t.finished++; t.answered++; t.events.add(e.id); if (plain(who).includes(last(f.winner))) t.same++; else wrong.push({ q: m.q, event: e.t, theirs: who, ours: f.winner, saw: null, type: 'Big fights', v: m.v });
  }
  for (const { e, m, x, own, saw } of jobs) { const t = byType[NAMES[x.what.kind]] ??= { finished: 0, answered: 0, same: 0, events: new Set() }; t.finished++; if (own === null || own === undefined) continue; t.answered++; t.events.add(e.id); if (own === x.yes) t.same++; else wrong.push({ q: m.q, event: e.t, theirs: x.yes, ours: own, saw, type: NAMES[x.what.kind], v: m.v }); }
  for (const t of Object.values(byType)) t.events = t.events.size;
  return { byType, wrong, checked: jobs.length };
}
export { DAY };
