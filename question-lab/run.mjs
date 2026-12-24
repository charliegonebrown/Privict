// node run.mjs facts    downloads the news once, for all desks
// node run.mjs news     fills in the news questions (needs an AI, see ai.mjs). Set DESK to one desk to split the work.
// node run.mjs report   makes all the other questions, checks everything, picks the best forty, compares with Polymarket and writes out/REPORT.md
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { hasAI, used } from './ai.mjs';
import { problems, twin, unique } from './check.mjs';
import * as compare from './compare.mjs';
import { facts } from './facts.mjs';
import { DAY, missing } from './lib.mjs';
import { listQuestions } from './lists.mjs';
import { briefing, standing } from './news.mjs';
import { interest, pick } from './pick.mjs';
import * as make from './questions.mjs';
import { lists, readyQuestions } from './ready.mjs';
import { report } from './report.mjs';
import { gist, pairs } from './papers.mjs';
import { conflicts } from './rivals.mjs';
import { build, confirm, fill, lines } from './shapes.mjs';
import { games } from './sources.mjs';
import { courtForms, spot } from './spot.mjs';
import { verify } from './verify.mjs';
import { busiest, finished } from './yardstick.mjs';
import { desks, parts } from './desks.mjs';

const save = (file, x) => { mkdirSync('out/news', { recursive: true }); writeFileSync('out/' + file, typeof x === 'string' ? x : JSON.stringify(x, null, 1)); };
const now = Number(process.env.NOW) || Date.now(), [what = 'report'] = process.argv.slice(2);

/** Downloads what all desks share, so it is only fetched once. */
async function collect() { const b = await briefing(now, 14); await games(); console.log(`${b.papers.length} articles, ${b.stories.length} stories. ${missing.length ? 'Missing: ' + missing.join(', ') : ''}`); }

async function news() {
  if (!hasAI()) { console.log('No AI is set up, so there are no news questions.'); return; }
  const [, only = '', part] = (process.env.DESK || '').match(/^(\w*) ?(\d?)$/) || [], b = await briefing(now, 14), every = b.stories; b.stories = every.filter(s => Date.parse(s.day) > now - 7.5 * DAY);
  if (!only || only === 'Politics') b.standing = await standing([...new Set(b.stories.filter(s => /politic/i.test(s.desk)).flatMap(s => s.topic.split(/ \/ |, /)).filter(t => t.length > 6 && !/relations$/i.test(t)))].slice(0, 9));
  // Every title that may help to check a question later: Wikipedia's news first, then the newspapers.
  const read = lines(every.filter(s => !/disaster|sport|health/i.test(s.desk)).map(s => `(${s.day}) ${s.topic ? s.topic + ': ' : ''}${s.text}`.slice(0, 360)), b.papers);
  for (const d of [...desks(b, now), { name: 'Rivals', facts: [] }]) {
    if (only && d.name !== only) continue;
    const good = [], bad = [], take = r => { for (const x of r.good) { const p = problems(x, now); if (p.length) bad.push([x, p.join(' ')]); else if (!good.some(g => g.id === x.id || twin(g, x))) good.push(x); } bad.push(...r.bad); };
    let keep, drop = [], states;
    if (d.name === 'Rivals') {
      // Machines can share the work: "Rivals 1" takes the first of every three pairs, "Rivals 2" the second, and "Rivals 3" the third.
      const rivals = pairs(b.papers, b.stories, 18).filter((_, i) => !part || i % 3 === part - 1).map(r => ({ ...r, lines: gist(r.titles, 9).map(t => t.slice(0, 260)) })); d.facts = rivals.map(r => `${r.sides.join(' and ')} (${r.size}): ${r.lines.join('; ')}`);
      const r = await conflicts(rivals, read, now); states = r.states; take(r); keep = good;
    } else { for (const facts of parts(d.facts)) take(await fill({ ...d, facts, all: d.facts }, now, 8)); for (const x of [...spot(d.name, b.papers, b.leaders), ...courtForms(good)]) { const r = build(x, { name: d.name, facts: [x.line, x.a || '', x.b || '', x.thing || ''], names: d.names }, now); if (r.question) r.question.key.extra = !!x.extra; take({ good: r.question ? [r.question] : [], bad: [] }); }
      // Everyone before a court was tried with every court form, so the ones that didn't fit say nothing new.
      ({ keep, drop } = await confirm(good, read, now)); drop = drop.filter(([x]) => !x.key.extra); }
    save(`news/${[d.name, part].filter(Boolean).join(' ')}.json`, { desk: d.name, wrote: good.length + bad.length, keep, drop, bad, states, facts: d.facts });
    console.log(`${d.name}: ${keep.length} kept, ${bad.length + drop.length} left out, ${Math.round(used.seconds)} seconds`);
    for (const x of keep) console.log(`   ${x.p}% ${x.q} (${x.s})`);
    for (const [x, why] of [...bad, ...drop]) console.log(`   left out: ${x.q} (${why})`);
  }
}

async function everything() {
  const f = await facts(now), b = await briefing(now, 14), extra = await lists(now), known = await listQuestions(b.films, now);
  const written = existsSync('out/news') ? readdirSync('out/news').filter(n => n.endsWith('.json')).map(n => JSON.parse(readFileSync('out/news/' + n, 'utf8'))) : [];
  const made = [...make.gameQuestions(f.games, now), ...make.coinQuestions(f.prices, now), ...make.weatherQuestions(f.weather, now), ...make.bankQuestions(f.banks, now), ...make.countQuestions(f, now), ...make.leaderQuestions({ ...b, headlines: b.papers.map(x => ({ title: x.t })) }, now), ...readyQuestions(extra, f.games, now), ...known.questions];
  const bad = made.map(x => [x, problems(x, now)]).filter(([, p]) => p.length), [good] = unique([...made.filter(x => !problems(x, now).length), ...written.flatMap(w => w.keep)]);
  const score = await interest(good, now), day = pick(good, score), rank = new Map(day.map((x, i) => [x.id, i + 1]));
  save('questions.json', good.map(({ rough, key: { read, ...key }, ...x }) => ({ ...x, key, close: new Date(x.close).toISOString(), by: new Date(x.by).toISOString(), interest: Math.round(score.get(x.id) || 0), ...(rough && { rough }), ...(rank.has(x.id) && { today: rank.get(x.id) }) })));
  // The yardstick. Everything above this line works without Polymarket.
  const open = await busiest(), cover = compare.coverage(open, good, f.games, now), odds = compare.odds(open, good, f.games), done = [];
  // The short list is for what is still to come, so what has already started doesn't count here.
  const possible = cover.filter(c => !['far', 'daily'].includes(c.state)).reduce((a, c) => a + c.e.v24, 0), found = compare.matches(open.filter((e, i) => cover[i].state === 'same'), good, f.games), short = compare.caught(found, day, possible, good.map(x => x.id));
  for (const t of ['daily-temperature', 'multi-strikes', 'hit-price', 'nba', 'nhl', 'nfl', 'EPL', 'la-liga', 'bundesliga', 'serie-a', 'ligue-1', 'primeira-liga', 'eredivisie', 'efl-championship', 'champions-league']) done.push(...await finished(t, now));
  for (const t of ['boxing', 'ufc']) done.push(...await finished(t, now, 30, 100));
  const results = await verify(done, f, now, extra.fights), data = { now, good, bad, written, cover, odds, results, missing, day, short };
  save('REPORT.md', report(data));
  save('report.json', { now, made: made.length, good: good.length, kinds: count(good, x => x.kind), written: written.map(w => ({ desk: w.desk, wrote: w.wrote, kept: w.keep.length })), cover: cover.map(c => ({ t: c.e.t, slug: c.e.s, money: c.e.v24, state: c.state, kind: compare.sort(c), end: c.e.end })), odds, results, missing, today: day.map(x => x.id), short });
  console.log(report(data));
}
const count = (list, key) => list.reduce((a, x) => { const k = key(x); a[k] = (a[k] || 0) + 1; return a; }, {});
await { facts: collect, news, report: everything }[what]();
export { DAY };
