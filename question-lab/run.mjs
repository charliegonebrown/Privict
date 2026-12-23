// node run.mjs news     writes the news questions (needs an AI, see ai.mjs). Set DESK to one desk to split the work.
// node run.mjs report   makes all the other questions, checks everything, compares with Polymarket and writes out/REPORT.md
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { hasAI, used } from './ai.mjs';
import { problems, unique } from './check.mjs';
import * as compare from './compare.mjs';
import { facts } from './facts.mjs';
import { DAY, missing } from './lib.mjs';
import { games, standings } from './sources.mjs';
import { listQuestions } from './lists.mjs';
import { briefing } from './news.mjs';
import * as make from './questions.mjs';
import { report } from './report.mjs';
import { verify } from './verify.mjs';
import { busiest, finished } from './yardstick.mjs';
import { desks, second, writeDesk } from './write.mjs';

const WANT = { World: [0], Politics: [1], Crime: [2], Entertainment: [3], Tech: [4, 5, 6], Sport: [] };
const save = (file, x) => { mkdirSync('out/news', { recursive: true }); writeFileSync('out/' + file, typeof x === 'string' ? x : JSON.stringify(x, null, 1)); };
const now = Number(process.env.NOW) || Date.now(), [what = 'report'] = process.argv.slice(2);

async function news() {
  if (!hasAI()) { console.log('No AI is set up, so there are no news questions.'); return; }
  const only = process.env.DESK, b = await briefing(now, only ? WANT[only] : undefined);
  if (!only || only === 'Sport') b.standings = standings(await games());
  for (const d of desks(b, now)) {
    if (only && d.name !== only) continue;
    const list = await writeDesk(d, now, 10), bad = [], good = [];
    for (const x of unique(list, compare.alikeText)[0]) { const p = problems(x, now); if (p.length) bad.push([x, p.join(' ')]); else good.push(x); }
    const { keep, drop } = await second(d, good, now);
    save(`news/${d.name}.json`, { desk: d.name, wrote: list.length, keep, drop, bad, facts: d.facts });
    console.log(`${d.name}: wrote ${list.length}, kept ${keep.length}, ${Math.round(used.seconds)} seconds`);
    for (const x of keep) console.log(`   ${x.p}% ${x.q} (${x.s})`);
    for (const [x, why] of [...bad, ...drop]) console.log(`   left out: ${x.q} (${why})`);
  }
}

async function everything() {
  const f = await facts(now), b = await briefing(now, [1]), lists = await listQuestions(b.films, now);
  const written = existsSync('out/news') ? readdirSync('out/news').filter(n => n.endsWith('.json')).map(n => JSON.parse(readFileSync('out/news/' + n, 'utf8'))) : [];
  const made = [...make.gameQuestions(f.games, now), ...make.coinQuestions(f.prices, now), ...make.weatherQuestions(f.weather, now), ...make.bankQuestions(f.banks, now), ...make.countQuestions(f, now), ...make.leaderQuestions(b, now), ...lists.questions];
  const bad = made.map(x => [x, problems(x, now)]).filter(([, p]) => p.length), [good] = unique([...made.filter(x => !problems(x, now).length), ...written.flatMap(w => w.keep)], compare.alikeText);
  save('questions.json', good.map(({ rough, ...x }) => ({ ...x, close: new Date(x.close).toISOString(), by: new Date(x.by).toISOString(), ...(rough && { rough }) })));
  // The yardstick. Everything above this line works without Polymarket.
  const open = await busiest(), news = new Map(), pairs = compare.likest(good.filter(x => x.kind === 'news'), open);
  for (const { x, best } of pairs) for (const m of best) if (m.score >= 0.5 && m.shared.length > 1 && !compare.topic(m.e, f.games)) news.set(m.e.id, x); // games, coins and weather are matched by their own rules
  const cover = compare.coverage(open, good, f.games, now, news), odds = compare.odds(open, good, f.games), done = [];
  for (const t of ['daily-temperature', 'multi-strikes', 'hit-price', 'nba', 'nhl', 'nfl', 'EPL', 'la-liga', 'bundesliga', 'serie-a', 'ligue-1', 'primeira-liga', 'eredivisie', 'efl-championship', 'champions-league']) done.push(...await finished(t, now));
  const results = await verify(done, f, now), data = { now, good, bad, written, cover, odds, results, missing };
  save('REPORT.md', report(data));
  save('report.json', { now, made: made.length, good: good.length, kinds: count(good, x => x.kind), written: written.map(w => ({ desk: w.desk, wrote: w.wrote, kept: w.keep.length })), cover: cover.map(c => ({ t: c.e.t, slug: c.e.s, money: c.e.v24, state: c.state, kind: compare.sort(c), end: c.e.end })), odds, results, missing });
  console.log(report(data));
}
const count = (list, key) => list.reduce((a, x) => { const k = key(x); a[k] = (a[k] || 0) + 1; return a; }, {});
await (what === 'news' ? news() : everything());
export { DAY };
