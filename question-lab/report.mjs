// The report, in plain words. It works as a page on GitHub.
import { DAY, date } from './lib.mjs';
import { ours, sort } from './compare.mjs';
const NAMES = { game: 'Sports games', fight: 'Big fights', above: 'Coin price on a day', touch: 'Coin reaches a price', temp: 'Weather', bank: 'Interest rates', quake: 'Earthquakes', orders: 'Executive orders', leader: 'Leaders staying in office', vote: 'Elections', award: 'Awards', film: 'Box office', cinema: 'Cinema', music: 'Music charts', cabinet: 'US ministers', slam: 'Tennis', bowl: 'Super Bowl', market: 'Markets', arena: 'AI ranking', news: 'News (forms filled in by an AI)' };
const pct = (a, b) => (b ? `${Math.round(100 * a / b)}%` : '–'), money = x => (x >= 1e6 ? `$${(x / 1e6).toFixed(1)}m` : `$${Math.round(x / 1000)}k`), sum = l => l.reduce((a, c) => a + c.e.v24, 0);
export function summary({ good, cover, results, odds }) {
  const all = sum(cover), far = cover.filter(c => c.state === 'far'), have = cover.filter(c => ['same', 'daily'].includes(c.state)), t = Object.values(results.byType), answered = t.reduce((a, x) => a + x.answered, 0), same = t.reduce((a, x) => a + x.same, 0);
  return { questions: good.length, events: cover.length, all, have: sum(have), haveEvents: have.length, far: sum(far), possible: all - sum(far), answered, same, gap: odds.length ? odds.reduce((a, x) => a + Math.abs(x.ours - x.theirs), 0) / odds.length : null };
}
export function report(data) {
  const { now, good, bad, written, cover, odds, results, missing } = data, s = summary(data), out = [], add = (...l) => out.push(...l, '');
  add(`# Our own questions, ${date(now)}`);
  add(`- **${s.questions} questions** made without Polymarket. ${bad.length} more were left out by the rules.`, `- They cover **${pct(s.have, s.possible)} of the money** on Polymarket's ${s.events} busiest events, counting only what Privict could list (nothing longer than 120 days).`, `- On finished questions, our own sources gave the same result as Polymarket **${s.same.toLocaleString('en-US')} times out of ${s.answered.toLocaleString('en-US')}**.`);
  add('## What we made', '', '| Type | Questions | Example |', '|---|---|---|', ...Object.entries(NAMES).map(([k, n]) => { const l = good.filter(x => x.kind === k); return l.length ? `| ${n} | ${l.length} | ${l[Math.floor(l.length / 3)].q} |` : ''; }).filter(Boolean));
  if (data.day) add(`## Today's best ${data.day.length}`, '', `These catch ${pct(data.short.mine, 1)} of the money on everything that hadn't started yet. The best possible ${data.day.length} from the same list, picked by someone who already knew the bets, would catch ${pct(data.short.best, 1)}, and a random ${data.day.length} about ${pct(data.short.blind, 1)}. The whole list catches ${pct(data.short.all, 1)}.`, '', ...data.day.map((x, i) => `${i + 1}. ${x.q} YES ${x.p}%`));
  const kinds = {}; for (const c of cover) (kinds[sort(c)] ||= []).push(c);
  // The same rule as the headline: what Privict couldn't list anyway is shown apart, and doesn't count against us.
  const row = l => { const long = sum(l.filter(c => c.state === 'far')); return { long, could: sum(l) - long, have: sum(l.filter(c => ['same', 'daily'].includes(c.state))) }; };
  add('## How much of the betting we cover', '', '| What people bet on | Money in 24 hours | We ask about it too | Too long for Privict |', '|---|---|---|---|', ...Object.entries(kinds).map(([k, l]) => [k, row(l)]).sort((a, b) => b[1].could - a[1].could).map(([k, r]) => `| ${k} | ${money(r.could)} | ${pct(r.have, r.could)} | ${r.long ? money(r.long) : ''} |`));
  add('## The biggest ones we miss', '', ...cover.filter(c => c.state === 'missed').slice(0, 25).map(c => `- ${c.e.t} (${money(c.e.v24)})`));
  add('## Do our own results agree?', '', '| Type | Finished questions we answered | Same result |', '|---|---|---|', ...Object.entries(results.byType).map(([k, t]) => `| ${k} | ${t.answered.toLocaleString('en-US')} | ${t.same.toLocaleString('en-US')} |`));
  if (results.wrong.length) add('Different answers:', '', ...results.wrong.slice(0, 20).map(w => `- ${w.q} (${w.event}): they said ${w.theirs ? 'YES' : 'NO'}, we said ${w.ours ? 'YES' : 'NO'}`));
  const by = {}; for (const x of odds) (by[x.kind] ||= []).push(x);
  add('## Our starting odds next to theirs', '', '| Type | Compared | Average difference |', '|---|---|---|', ...Object.entries(by).map(([k, l]) => `| ${NAMES[k]} | ${l.length} | ${Math.round(l.reduce((a, x) => a + Math.abs(x.ours - x.theirs), 0) / l.length)} points |`));
  if (written.length) add('## News questions', '', ...written.flatMap(w => [`**${w.desk}** (wrote ${w.wrote}, kept ${w.keep.length})`, '', ...w.keep.map(x => `- ${x.q} YES ${x.p}%. Settled by ${x.s}.`), ...[...w.bad, ...w.drop].map(([x, why]) => `- Left out: ${x.q} (${why})`), '']));
  add('## Everything we made', '', ...Object.entries(NAMES).flatMap(([k, n]) => { const l = good.filter(x => x.kind === k); return l.length ? [`<details><summary>${n} (${l.length})</summary>`, '', ...l.map(x => `- ${x.q} YES ${x.p}%${x.rough ? ' (a rough guess)' : ''}. Betting ends ${date(x.close)}. Settled by ${x.s}.`), '', '</details>', ''] : []; }));
  if (missing.length) add(`Could not be reached this time: ${[...new Set(missing)].join(', ')}.`);
  return out.join('\n');
}
export { DAY, ours };
