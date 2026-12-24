// node --test test.mjs
import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import test from 'node:test';
import { objects } from './ai.mjs';
import { problems, twin, unique } from './check.mjs';
import { alike, caught, coverage, finishedMarket, matches, named, sameGame, topic } from './compare.mjs';
import { parts } from './desks.mjs';
import { DAY, HOUR, date, midnight, ymd, introduction } from './lib.mjs';
import { awardQuestions, electionQuestions, filmQuestions } from './lists.mjs';
import { words } from './news.mjs';
import * as Q from './questions.mjs';
import { pick } from './pick.mjs';
import { answerReady, dates, readyQuestions } from './ready.mjs';
import { answerFight, boxing, dayIn, fightQuestions, ufc } from './fights.mjs';
import { about, gist, headline, pairs } from './papers.mjs';
import { finder } from './names.mjs';
import { victim, courtForms, dealIn, proof, spot, subject } from './spot.mjs';
import { CARDS, readCard } from './cards.mjs';
import { aims, conflicts, evidence, fitting, hits } from './rivals.mjs';
import { SHAPES, already, build, confirm, country, digest, known, later, lines, mentions, refuse, related, sameStory, say, wholeName } from './shapes.mjs';
import { LEAGUES } from './sources.mjs';

const plainName = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
const now = Date.parse('2026-12-23T18:00:00Z'), league = id => LEAGUES.find(l => l.id === id);
const game = (l, at, home, away, score) => ({ league: league(l), now: true, at: Date.parse(at), day: ymd(Date.parse(at), league(l).zone), home, away, ...(score && { score }) });
const fine = x => assert.deepEqual(problems(x, now), [], x.q);

test('days start at the right moment everywhere', () => {
  assert.equal(new Date(midnight('2026-12-24', 'America/New_York')).toISOString(), '2026-12-24T05:00:00.000Z');
  assert.equal(new Date(midnight('2026-12-24', 'Asia/Karachi')).toISOString(), '2026-12-23T19:00:00.000Z');
  assert.equal(new Date(midnight('2026-07-01', 'Europe/London')).toISOString(), '2026-06-30T23:00:00.000Z');
});
test('a game becomes a question with a local date, and is answered from its score', () => {
  const g = game('nba', '2026-12-24T03:30:00Z', 'Los Angeles Clippers', 'Golden State Warriors'), [x] = Q.gameQuestions([g], now);
  assert.equal(x.q, 'Will the Los Angeles Clippers beat the Golden State Warriors on December 23, 2026?'); fine(x);
  assert.equal(Q.answer(x, { games: [g] }, now), null);
  assert.equal(Q.answer(x, { games: [{ ...g, score: [101, 99] }] }, now), true); assert.equal(Q.answer(x, { games: [{ ...g, score: [90, 99] }] }, now), false);
});
test('football draws count as NO', () => { const g = game('epl', '2026-12-26T15:00:00Z', 'Everton', 'Arsenal'), [x] = Q.gameQuestions([g], now); assert.match(x.q, /^Will \w+ beat \w+ on December 26, 2026\?$/); assert.equal(Q.answer(x, { games: [{ ...g, score: [1, 1] }] }, now), false); });
test('chances add up, and better teams are favourites', () => { const [h, d, a] = Q.chances(120, true); assert.ok(Math.abs(h + d + a - 1) < 1e-9 && h > a && d > 0.1); const gap = Q.rate([game('nba', '2026-11-01T00:00:00Z', 'A', 'B', [120, 90])], league('nba')); assert.ok(gap('A', 'B') > gap('B', 'A')); });
test('coin odds move the right way', () => { assert.ok(Q.chanceAbove(100, 90, 0.03, 4) > 0.9); assert.ok(Q.chanceTouch(100, 105, 0.03, 4) > Q.chanceTouch(100, 110, 0.03, 4)); assert.ok(Q.chanceTouch(100, 105, 0.03, 9) > Q.chanceTouch(100, 105, 0.03, 4)); assert.equal(Q.step(870), 1000); });
test('coin questions name both days, and are answered from the candles', () => {
  const days = Array.from({ length: 60 }, (_, i) => [now - (60 - i) * DAY, 100, 103, 97, 100 + (i % 2 ? 2 : -2)]), prices = { BTC: { days, hours: [], last: 47000 } }, list = Q.coinQuestions(prices, now, { above: ['BTC'], touch: ['BTC'] });
  assert.ok(list.length > 8); list.forEach(x => assert.ok(!problems(x, now).some(p => !/certain|too soon/.test(p)), x.q + problems(x, now)));
  const x = list.find(y => y.kind === 'touch' && / between /.test(y.q)); assert.match(x.q, /between December 24 and /);
  const hour = t => [t, 1, x.key.up ? x.key.level + 1 : 1e9, x.key.up ? 0 : x.key.level - 1, 1]; assert.equal(Q.answer(x, { prices: { BTC: { hours: [hour(x.key.from + HOUR)] } } }, now + 2 * DAY), true); assert.equal(Q.answer(x, { prices: { BTC: { hours: [hour(x.key.from - HOUR)] } } }, now + 2 * DAY), null);
});
test('airport reports are read like the official rules say', () => {
  assert.equal(Q.reported('METAR KAUS 221751Z 18/12 T01780122', 18), 17.8); assert.equal(Q.reported('METAR LTAC 221750Z M02/M05 T10171050', -2), -1.7); assert.equal(Q.reported('METAR EGLC 221750Z 09/07', 9), 9);
  const t = Date.parse('2026-12-22T18:00:00Z'); assert.equal(Q.hottest([[t, 18, 'METAR T01830100'], [t + 1, 25, 'SPECI T02500100']], 'America/Chicago', '2026-12-22', 'F'), 65);
});
test('bank questions fit the contract', () => Q.bankQuestions({ meetings: [{ bank: 'Federal Reserve', short: 'Fed', site: 'federalreserve.gov', at: Date.parse('2027-01-27T19:00:00Z'), day: '2027-01-27', days: 'January 26–27, 2027' }] }, now).forEach(fine));
test('leaders: trouble in the news lowers the odds', () => { const l = [{ country: 'Malaysia', title: 'Prime Minister', name: 'Anwar Ibrahim', shaky: false }, { country: 'France', title: 'President', name: 'Emmanuel Macron', shaky: false }], [a, b] = Q.leaderQuestions({ leaders: l, stories: [{ topic: '', text: 'A party withdraws support for Anwar Ibrahim in Malaysia' }], headlines: [] }, now); assert.match(a.q, /^Will Anwar Ibrahim still be Prime Minister of Malaysia on /); assert.ok(a.p < b.p); fine(a); });
test('elections, awards and films', () => {
  const v = electionQuestions([{ at: Date.parse('2027-01-16'), country: 'Nigeria', demonym: 'Nigerian', president: true, names: [{ page: 'A', text: 'Bola Tinubu' }, { page: 'B', text: 'Peter Obi' }] }, { at: Date.parse('2027-02-07'), country: 'Honduras', president: false, names: [{ page: 'A', text: 'Liberal Party' }, { page: 'B', text: 'Libre' }] }], () => 100, now);
  assert.equal(v[0].q, "Will Bola Tinubu get the most votes in Nigeria's presidential election on January 16, 2027?"); assert.equal(v[2].q, "Will the Liberal Party win the most seats in Honduras' election on February 7, 2027?"); v.forEach(fine);
  awardQuestions([{ show: 'Golden Globes', site: 'goldenglobes.com', at: Date.parse('2027-01-10'), category: 'Best Director', people: [{ page: 'A', text: 'A B' }, { page: 'C', text: 'C D' }, { page: 'E', text: 'E F' }] }], () => 5, now).forEach(fine);
  const f = filmQuestions({ top: ['Old Hit: $2,500,000,000 worldwide', 'New Hit: $1,100,000,000 worldwide'] }, { 'Old Hit': now - 90 * DAY, 'New Hit': now - 6 * DAY }, now); assert.ok(f.length >= 2 && f.every(x => /New Hit/.test(x.q))); f.forEach(fine);
});
test('the rules leave out what could never be settled fairly', () => {
  const x = (q, more = {}) => ({ id: 'n', kind: 'news', c: 'World', q, close: now + 5 * DAY, by: now + 60 * DAY, s: 'reuters.com: Reports of a signed deal', p: 40, key: {}, ...more });
  fine(x('Will Saudi Arabia and the Houthis sign a peace deal by March 23, 2027?')); assert.ok(problems(x('Will Anthropic open an office in Lagos by June 30, 2027?', { by: Date.parse('2027-07-02') }), now).join().includes('Too far away'));
  assert.ok(problems(x('Will the UK economy get better soon?'), now).length);
});
test('half-filled questions are thrown away', () => { for (const q of ['Will Vacant still be President of Haiti on March 31, 2027?', 'Will undefined win the title by January 31, 2027?', 'Will [[Paris]] win by January 31, 2027?']) assert.ok(problems({ id: 'x', kind: 'leader', q, close: now + DAY, by: now + 60 * DAY, s: 'reuters.com: Who holds the office', p: 50, key: {} }, now).includes('Something is missing in it.')); });
test('repeats are left out', () => { const deal = b => ({ id: b, kind: 'news', key: { form: 'deal_closes', slots: { a: 'Samsung', b } } }); assert.equal(unique([deal('Modexus'), deal('Modexus Solutions'), deal('Netflix')])[0].length, 2); const x = id => ({ id, kind: 'news', q: id }); const [keep, rest] = unique([x('a'), x('b'), x('a')]); assert.equal(keep.length, 2); assert.equal(rest.length, 1); });
test('the AI’s forms are read, whatever is written around them', () => {
  assert.deepEqual(objects('Sure!\n{"form":"attack","a":"{x}"}\n{"happened":"no","true_today":"yes"} {broken').map(o => o.form || o.happened), ['attack', 'no']);
  assert.deepEqual(parts(['a', 'b', 'c']), [['a', 'b', 'c']]); assert.deepEqual(parts(Array.from({ length: 30 }, (_, i) => `Name ${i} (${i} papers): news`)).map(l => l.length), [15, 15, 14]);
});

// ---- the fixed shapes
const desk = { name: 'World', facts: ['2026 Iran war: a ceasefire between the United States and Iran holds; the Houthis and Saudi Arabia are fighting', '2026 United States fuel blockade on Cuba', 'M23 rebels renew their advance toward Uvira', 'Gannon Ken Van Dyke is convicted of wire fraud', 'Jensen Huang, CEO of Nvidia, under pressure', 'The Clarity Act is debated', 'Donald Trump and Vladimir Putin talk', 'OpenAI plans GPT-7'] };
const form = (f, d = desk) => build(f, d, now);
test('a filled-in form becomes a question with our own wording', () => {
  const is = (f, q) => { const r = form(f); assert.equal(r.question?.q, q, r.why); fine(r.question); return r.question; };
  is({ form: 'ceasefire_ends', a: 'United States', b: 'Iran' }, 'Will the ceasefire between the US and Iran end by January 31, 2027?'); is({ form: 'blockade_ends', a: 'USA', b: 'Cuba' }, 'Will the US lift its blockade of Cuba by January 31, 2027?');
  is({ form: 'ceasefire', a: 'Houthi-led government', b: 'Saudi Arabia' }, 'Will the Houthis and Saudi Arabia agree to a full ceasefire by January 31, 2027?'); is({ form: 'takes_city', a: 'M23 rebels', place: 'Uvira' }, 'Will the M23 rebels take full control of Uvira by January 31, 2027?');
  is({ form: 'sentenced', a: 'Gannon Ken Van Dyke' }, 'Will Gannon Ken Van Dyke be sentenced by March 31, 2027?'); is({ form: 'keeps_job', a: 'Jensen Huang', job: 'the CEO of Nvidia' }, 'Will Jensen Huang still be CEO of Nvidia on March 31, 2027?');
  is({ form: 'leaders_meet', a: 'Putin', b: 'Donald Trump' }, 'Will Vladimir Putin and Donald Trump meet in person by January 31, 2027?'); assert.equal(form({ form: 'leaders_meet', a: 'Macron', b: 'Trump' }, { name: 'World', facts: ['Macron to host Trump'], names: ['Emmanuel Macron', 'Donald Trump'] }).question.q, 'Will Emmanuel Macron and Donald Trump meet in person by January 31, 2027?');
  const seat = { name: 'World', facts: ['United Nations picks a new Secretary-General of the UN'] }; assert.equal(form({ form: 'job_filled', job: 'United Nations Secretary-General' }, seat).question.id, form({ form: 'job_filled', job: 'Secretary-General of the UN' }, seat).question.id);
  assert.equal(form({ form: 'peace_deal', a: 'Iran', b: 'US' }).question.id, form({ form: 'peace_deal', a: 'United States', b: 'Iran' }).question.id);
});
test('a form with a wrong name is thrown away', () => {
  for (const [f, why] of [[{ form: 'guilty', a: 'Luke Pacquette' }, /Never read about/], [{ form: 'comes_out', a: 'OpenAI', thing: 'Sora Phone' }, /Never read about/], [{ form: 'attack', a: 'US', b: 'Atlantis' }, /Never read about/], [{ form: 'border_opens', a: 'US', b: 'M23' }, /isn't a country/], [{ form: 'attack', a: 'US', b: 'United States' }, /same/], [{ form: 'attack', a: 'US' }, /empty/], [{ form: 'win' }, /doesn’t exist/], [{ form: 'comes_out', a: 'OpenAI', thing: 'OpenAI' }, /name of a product/], [{ form: 'becomes_law', thing: 'fuel blockade', a: 'Cuba' }, /name of a law/], [{ form: 'dispute_ends', thing: 'Iran war' }, /strike or a lockout/], [{ form: 'dispute_ends', thing: 'the government shutdown' }, /which country|Never read/], [{ form: 'takes_city', a: 'M23', place: 'rebels advance' }, /name of a place|Never read/], [{ form: 'deal_closes', a: 'Nvidia', b: 'OpenAI stake' }, /whole company|Never read/], [{ form: 'job_filled', job: 'interim CEO of Nvidia' }, /temporary|Never read/], [{ form: 'keeps_job', a: 'Donald Trump', job: 'President' }, /already have|Never read/], [{ form: 'becomes_law', thing: 'Clarity Act', a: 'US' }, /dies/]]) assert.match(form(f).why || '', why, JSON.stringify(f));
  assert.ok(build({ form: 'becomes_law', thing: 'Clarity Act', a: 'US' }, desk, Date.parse('2027-02-02')).question);
});
test('countries are found under all their names, and never mixed up', () => {
  assert.ok(mentions('Iranian blockade', 'Iran') && mentions('U.S. troops', 'United States') && mentions('Austrian vote', 'Austria') && mentions('Russo-Ukrainian war', 'Russia') && mentions('Venezuelan oil', 'Venezuela'));
  assert.ok(!mentions('Nigerian border', 'Niger') && !mentions('Niger junta', 'Nigeria') && !mentions('Australian open', 'Austria') && !mentions('Give us time', 'Uganda'));
  assert.equal(country('Türkiye'), 'Turkey'); assert.equal(country('Hamas'), null); assert.equal(say('United Kingdom'), 'the UK');
});
test('the second look keeps only what is still true today', async () => {
  const x = (f, slots) => ({ q: SHAPES[f].q(slots, 'February 28, 2027'), p: 30, s: 'reuters.com: Seen', key: { form: f, slots, names: slots } }), q = [x('keeps_job', { a: 'Jensen Huang', job: 'CEO of Nvidia' }), x('comes_out', { a: 'OpenAI', thing: 'GPT-7' }), x('sentenced', { a: 'Gannon Ken Van Dyke' })], asked = [];
  const ai = createServer((req, res) => { let b = ''; req.on('data', c => { b += c; }).on('end', () => { const text = JSON.parse(b).messages[1].content; asked.push(text); res.end(JSON.stringify({ choices: [{ message: { content: /GPT-7/.test(text) ? '{"maker":"yes","out":"yes","soon":"yes"}' : 'Here it is: {"holds":"Yes.","danger":"yes"}' } }] })); }); });
  await new Promise(done => ai.listen(0, '127.0.0.1', done)); const before = process.env.AI_URL; process.env.AI_URL = `http://127.0.0.1:${ai.address().port}/v1`; mkdirSync('out/raw', { recursive: true });
  const names = q.map((x, i) => { const n = `out/raw/look-${plainName(SHAPES[x.key.form].find(x.key.slots))}.json`; writeFileSync(n, JSON.stringify([{ title: ['Jensen Huang', 'OpenAI', 'Some trial'][i], day: '2026-12-23', text: 'A long enough summary of how this story stands today, in a few plain words.' }])); return n; });
  try {
    const { keep, drop } = await confirm(q, lines(['(2026-12-20) Jensen Huang, CEO of Nvidia, faces calls to resign'], ['Nvidia boss Jensen Huang under pressure', 'Something else', 'OpenAI talks about GPT-7', 'When will OpenAI show GPT-7?', 'Van Dyke found guilty of fraud', 'Van Dyke convicted by a jury'].map(t => ({ t }))), now);
    assert.deepEqual(keep.map(x => x.key.form), ['keeps_job']); assert.match(drop[0][1], /out already/); assert.match(drop[1][1], /no page on Wikipedia/); assert.equal(asked.length, 2); assert.match(asked[0], /calls to resign/); assert.match(asked[0], /under pressure/); assert.doesNotMatch(asked[0], /Something else/); assert.equal(keep[0].key.told, 2); assert.deepEqual(keep[0].key.card, { holds: 'yes', danger: 'yes' });
    assert.ok(asked.every(t => !/\bWill (?:Jensen|OpenAI)/.test(t)), 'the AI must not see the question');
  } finally { ai.close(); if (before === undefined) delete process.env.AI_URL; else process.env.AI_URL = before; names.forEach(n => rmSync(n)); }
});
test('the card decides, and "unknown" is never good enough', () => {
  const fits = (form, card, slots = {}) => CARDS[form].fits(card, slots) === null, one = Object.fromEntries(['a', 'b', 'job', 'thing', 'place'].map(k => [k, 'X'])); // null means: ask it
  for (const [f, s] of Object.entries(SHAPES)) if (!s.desk.includes('Rivals')) { const fields = Object.keys(CARDS[f].ask(one)); assert.ok(fields.length > 0, f); for (const say of ['', 'unknown']) assert.ok(!fits(f, Object.fromEntries(fields.map(k => [k, say])), { a: 'X', b: 'Nowhere' }), `${f} with "${say}"`); }
  const jailed = { stage: 'charged', held: 'yes', release: 'yes', about: 'words' }, killer = { stage: 'sentenced', held: 'yes', release: 'yes', about: 'violence' }, briefly = { stage: 'no case', held: 'no', release: 'no', about: 'politics' };
  assert.deepEqual(['charged', 'guilty', 'sentenced', 'freed'].map(f => fits(f, jailed)), [false, false, false, true]); assert.ok(['charged', 'guilty', 'sentenced', 'freed'].every(f => !fits(f, killer) && !fits(f, briefly))); assert.match(CARDS.freed.fits({ ...jailed, release: 'unknown' }), /Nothing that could free/);
  assert.ok(fits('sentenced', { ...jailed, stage: 'found guilty' }) && fits('guilty', { ...jailed, stage: 'on trial' }) && fits('charged', { ...jailed, stage: 'arrested' }));
  assert.ok(!fits('joins_club', { club: 'liverpool fc', wanted: 'yes', refused: 'no' }, { b: 'Liverpool' }) && fits('joins_club', { club: 'barcelona', wanted: 'yes', refused: 'no' }, { b: 'Manchester United' }) && !fits('joins_club', { club: 'barcelona', wanted: 'yes', refused: 'yes' }, { b: 'Manchester United' }));
  assert.ok(!fits('deal_closes', { stage: 'only talk', part: 'no' }) && fits('deal_closes', { stage: 'agreed', part: 'unknown' }) && !fits('deal_closes', { stage: 'agreed', part: 'yes' }));
  assert.ok(!fits('returns', { lives: 'india', coming: 'yes', back: 'no' }, { b: 'India' }) && fits('returns', { lives: 'india', coming: 'yes', back: 'no' }, { b: 'Bangladesh' }));
  assert.ok(!fits('leaders_meet', { planned: 'yes', day: 'december 29 2026', met: 'no' }) && fits('leaders_meet', { planned: 'yes', day: 'unknown', met: 'no' }) && !fits('leaders_meet', { planned: 'yes', day: 'unknown', met: 'yes' }));
  assert.ok(fits('comes_out', { maker: 'yes', out: 'no', day: 'unknown', soon: 'yes' }) && !fits('comes_out', { maker: 'yes', out: 'no', day: 'december 10 2026', soon: 'yes' }) && !fits('takes_city', { attacking: 'yes', closer: 'no', holds: 'no' }) && fits('takes_city', { attacking: 'yes', closer: 'yes', holds: 'no' }));
});
test('a reply that is not proper JSON is still understood', () => {
  const f = ['stage', 'part'];
  assert.deepEqual(readCard('Sure: {"stage": "On trial.", "part": "No"}', f), { stage: 'on trial', part: 'no' });
  assert.deepEqual(readCard('{"stage": how far the takeover of EA by Savvy Games Group is: "agreed", "part": "no"}', f), { stage: 'agreed', part: 'no' });
  assert.deepEqual(readCard('{"stage": agreed,\n"part": no}', f), { stage: 'agreed', part: 'no' });
  assert.deepEqual(readCard('{stage: "only talk", part: "yes" }', f), { stage: 'only talk', part: 'yes' }); assert.equal(readCard('I can’t say.', f), null); assert.equal(readCard('', f), null);
});
test('a last name that is also a word only counts with the full name', () => {
  const news = lines([], [{ t: 'Founders Of Whiskey Brand Uncle Nearest Charged', p: ['fawn weaver'] }, { t: 'Brand-New Fallout 76 Update Available Now', p: [] }, { t: 'Russell Brand in court again', p: [] }, { t: 'Brand pleads not guilty', p: ['russell brand'] }]), about = (name, n = news) => related({ key: { form: 'guilty', slots: { a: name } } }, n).map(x => x.text);
  assert.deepEqual(about('Russell Brand'), ['Russell Brand in court again', 'Brand pleads not guilty']);
  assert.deepEqual(about('Christa Pike', lines([], [{ t: 'Man sentenced to 20 years in Pike County crash', p: [] }, { t: 'Pike moved out of solitary', p: ['christa pike'] }])), ['Pike moved out of solitary']);
  assert.equal(about('Jensen Huang', lines(['Nvidia reinstates Jensen Huang'], [{ t: "Huang's $25 million gift", p: [] }, { t: 'Huang indicted', p: ['alice huang'] }, { t: 'Rubio awaits Huang transcript', p: ['marco rubio'] }])).length, 2);
});
test('headlines that say it already happened are understood, and plans are not', async () => {
  const over = { charged: ['Ravens WR Rashod Bateman indicted on 3 charges in Georgia'], guilty: ['Sheng Thao found guilty in corruption case'], sentenced: ['Luigi Mangione sentenced to 35 years', 'Boss jailed for fraud'], freed: ["'Jackass' alum Bam Margera out on bail after Florida DUI arrest"], leaders_meet: ["Six things we learned from Trump's meeting with Gadi Eisenkot".replace("Six things we learned from", 'Israel shifts after'), "Trump and Israel's Eisenkot meet in first face-to-face talks"], goes_public: ['Fidelity Bank Ghana PLC Lists on the GSE', 'Carlsberg India IPO allotment today; check status', 'Carlsberg to list tomorrow'], joins_club: ['Official: Chelsea FCW sign Sam Kerr from Gotham FC'], deal_closes: ['Capital One completes $993 million acquisition of Cars.com'], becomes_law: ['Trump officially signs new farm bill into law'], signs_bill: ['Trump signs AI chip bill'], border_opens: ['Nigeria reopens border with Niger'], blockade_ends: ['US lifts naval blockade of Iran'] };
  const open = { charged: ['Serbian authorities detain Belgrade mayor Aleksandar Šapić'], sentenced: ['Sheng Thao found guilty in corruption case'], freed: ['Joey Barton denied bail, to spend Christmas in jail'], leaders_meet: ['Trump to meet Vladimir Putin in January', 'Will Trump and Putin meet in Budapest', "Trump Expects To Decide on Next Steps in Iran War During Meeting With Israel's Eisenkot Next Week"], goes_public: ['Carlsberg India IPO: over 40% upside ahead of listing'], joins_club: ['Man United eye Ivan Toney ahead of January transfer window'], deal_closes: ['Capital One buying Cars.com in deal valued at $993M'], signs_bill: ["Trump says 'We'll see' on AI chip export control bill"], border_opens: ['Nigeria closes border crossings with Niger'], blockade_ends: ['US keeps blockade of Iran'] };
  for (const [f, list] of Object.entries(over)) for (const t of list) assert.ok(already(SHAPES[f], t), `${f}: ${t}`); for (const [f, list] of Object.entries(open)) for (const t of list) assert.ok(!already(SHAPES[f], t), `${f}: ${t}`);
});
test('a long page is cut down to how things stand today', () => {
  const text = `The war began in 2014 and is still going on. ${'It had many causes and many people wrote about them. '.repeat(30)}On 21 April 2026 the ceasefire was extended without an end date. ${'More old history follows here for a while. '.repeat(30)}As of December 2026 the blockade is still in force.`, short = digest(text);
  assert.ok(short.length < 1300); assert.match(short, /^The war began/); assert.match(short, /extended without an end date/); assert.match(short, /still in force\.$/);
  const pages = ['Carlsberg Group', 'Capital One', 'Marco Pierre White', 'Rashod Bateman'].map(title => ({ title })); assert.ok(known(pages, 'Carlsberg India', 'company') && known(pages, 'Capital One', 'company') && known(pages, 'Rashod Bateman', 'person')); assert.ok(!known(pages, 'Eloro Resources Ltd', 'company') && !known(pages, 'Twelve Seas Investment Company III', 'company') && !known(pages, 'Pierre Brown', 'person'));
});

test('newspapers are grouped by who the stories are about', () => {
  assert.equal(headline('Huang quits &#x2013; again | The Daily News'), 'Huang quits – again'); assert.equal(headline("Nvidia&#39;s boss stays - Reuters"), "Nvidia's boss stays");
  const x = (t, d, p = [], o = []) => ({ t, d, p, o }), list = [x('Jensen Huang steps down as Nvidia chief', 'a.com', ['jensen huang', 'los angeles'], ['nvidia']), x('Nvidia boss Huang resigns after scandal', 'b.com', ['jensen huang'], ['nvidia']), x('Huang resigns, Nvidia shares fall', 'c.com', ['jensen huang'], ['nvidia']), x('Local man resigns', 'd.com', ['bob smith']), x('Iran threatens Israel with missiles', 'a.com'), x('Israeli strikes on Iran continue', 'b.com'), x('Palestinians and Israel at war again', 'c.com'), x('Israel and Hamas trade attacks', 'g.com'), x('Hamas threatens Israel', 'h.com'), x('Iran blames US for strike in Iraq', 'i.com'), x('US strikes Iranians in Iraq', 'j.com'), x('Houthi rebels fire missiles at Saudi Arabia', 'd.com'), x('Yemen Houthis attack Saudi port', 'e.com'), x('Tehran warns Kuwait', 'k.com')];
  const got = about(list, /resigns?|steps down/i); assert.equal(got.length, 1); assert.equal(got[0].name, 'Jensen Huang'); assert.equal(got[0].size, 3); assert.equal(about(list, /shares/i, 'firms').length, 0); assert.equal(about([x('OpenAI to launch a phone', 'a.com'), x('Will OpenAI launch it?', 'b.com'), x('OpenAI launches it', 'c.com')], /launch/i, 'firms')[0].name, 'OpenAI');
  const sides = pairs(list, []).map(p => p.sides.join(' ')); assert.deepEqual(sides.slice(0, 3).sort(), ['Hamas Israel', 'Houthis Saudi Arabia', 'Iran Israel']); assert.equal(gist(['A big storm hits the coast', 'Big storm hits the coast today', 'Something quite different happens'], 3).length, 2);
});
test('two rivals: how things stand decides the questions', async () => {
  const no = { fighting: 'no', ceasefire: 'no', peace_talks: 'no', threat: 'no', invasion: 'no', blockade: 'no', closed_border: 'no' }, ask = (sides, one, two = one, heard = {}, three) => fitting(sides, [one, two, three].filter(Boolean).map(l => ({ ...no, ...l })), { aims: Object.fromEntries(sides.map(x => [x, 9])), hits: Object.fromEntries(sides.map(x => [x, 1])), ceasefire: 1, blockade: 1, border: 1, ...heard }).map(x => x.join(' ')), us = ['Cuba', 'United States'];
  assert.deepEqual(ask(us, { threat: 'United States', invasion: 'United States', blockade: 'United States' }), ['attack United States Cuba', 'troops United States Cuba', 'blockade_ends United States Cuba']);
  assert.deepEqual(ask(['Russia', 'Ukraine'], { fighting: 'both', ceasefire: 'short', peace_talks: 'yes', threat: 'both', invasion: 'Russia' }), ['ceasefire Russia Ukraine', 'peace_deal Russia Ukraine']);
  assert.deepEqual(ask(['Hamas', 'Israel'], { fighting: 'Israel', ceasefire: 'yes', threat: 'Israel' }), ['ceasefire_ends Hamas Israel']);
  assert.deepEqual(ask(['Iraq', 'United States'], { fighting: 'United States' }), []); assert.deepEqual(ask(['Iran', 'Kuwait'], { fighting: 'Iran', peace_talks: 'yes' }), []); // one side only is no war
  assert.deepEqual(ask(['Iran', 'Israel'], { threat: 'Israel' }, { threat: 'both' }), ['attack Israel Iran']); assert.deepEqual(ask(['Iran', 'Israel'], { threat: 'Israel' }, {}), []); // both looks must agree
  assert.deepEqual(ask(['Iraq', 'United States'], { threat: 'Iraq' }, { threat: 'Iraq' }, { aims: { Iraq: 1 } }), []); assert.deepEqual(ask(['Iraq', 'United States'], { threat: 'Iraq' }, { threat: 'Iraq' }, { aims: { Iraq: 2 } }), ['attack Iraq United States']); assert.deepEqual(ask(['Iraq', 'United States'], { threat: 'Iraq' }, {}, { aims: { Iraq: 2 } }, { threat: 'Iraq' }), []); // two headlines are only enough when every look saw it
  assert.deepEqual(ask(us, { blockade: 'United States' }, {}, { blockade: 2 }), ['blockade_ends United States Cuba']); assert.deepEqual(ask(us, { blockade: 'United States' }, {}), []); assert.deepEqual(ask(['India', 'Pakistan'], { ceasefire: 'yes', blockade: 'India' }, undefined, { blockade: 0, named: 1 }), ['ceasefire_ends India Pakistan']); assert.deepEqual(ask(us, { blockade: 'United States' }, { blockade: 'both' }, { blockade: 5 }), ['blockade_ends United States Cuba']); assert.deepEqual(ask(['Hamas', 'Israel'], { ceasefire: 'yes', peace_talks: 'yes' }, undefined, { hits: { Israel: 9 } }), ['ceasefire_ends Hamas Israel']);
  const said = lines([], ['U.S. ramps up planning for possible strikes on Cuba', 'Russia warns U.S. over possible military action in Cuba', 'Iraq PM says drone hit vehicle after US strike'].map(t => ({ t }))); assert.equal(aims(said, 'United States', 'Cuba'), 1); assert.equal(aims(lines([], [{ t: 'Trump threatens troop withdrawal and aid cuts for Ukraine' }, { t: 'US President threatens to withdraw troops and withhold funds from Ukraine' }]), 'United States', 'Ukraine'), 0); assert.equal(aims(said, 'Cuba', 'United States'), 0); assert.equal(aims(said, 'Iraq', 'United States'), 0); assert.equal(aims(lines([], [{ t: 'Iran vows revenge after deadly strike in Iraq' }, { t: 'Iran threatens Iraq with missiles' }]), 'Iran', 'Iraq'), 1);
  // Two looks that don't agree ask for nothing, and a third one settles it.
  assert.deepEqual(ask(['Iran', 'United States'], { fighting: 'both' }, { fighting: 'both', ceasefire: 'yes' }), []); assert.deepEqual(ask(['Iran', 'United States'], { fighting: 'both' }, { fighting: 'both', ceasefire: 'yes' }, {}, { fighting: 'both' }), ['ceasefire Iran United States']); assert.deepEqual(ask(['Iran', 'United States'], { ceasefire: 'yes' }, { fighting: 'both' }, {}, { ceasefire: 'yes' }), ['ceasefire_ends Iran United States']);
  assert.deepEqual(ask(['Niger', 'Nigeria'], { closed_border: 'Nigeria' }), ['border_opens Nigeria Niger']); assert.deepEqual(ask(['Hamas', 'Israel'], { closed_border: 'Israel', ceasefire: 'no' }), []);
  const ai = createServer((req, res) => { req.resume().on('end', () => res.end(JSON.stringify({ choices: [{ message: { content: 'Here it is: {"fighting": "both", "ceasefire": "no", "peace_talks": "yes", "threat": "both", "invasion": "no", "blockade": "the US", "closed_border": "no"}' } }] }))); });
  await new Promise(done => ai.listen(0, '127.0.0.1', done)); const before = process.env.AI_URL; process.env.AI_URL = `http://127.0.0.1:${ai.address().port}/v1`; mkdirSync('out/raw', { recursive: true });
  const names = ['Iran United States conflict 2026', 'Iran United States war ceasefire talks 2026'].map(q => `out/raw/look-${plainName(q)}.json`); names.forEach(n => writeFileSync(n, '[]'));
  const run = news => conflicts([{ sides: ['Iran', 'United States'], size: 40, titles: [], lines: ['US and Iran talk'] }], lines([], news.map(t => ({ t }))), now), war = ['US strikes Iranian port', 'Iran hits US base in Iraq'], { good } = await run(['US blockade of Iran bites', ...war]), later = await run(['US lifts blockade of Iran', ...war]); ai.close(); if (before === undefined) delete process.env.AI_URL; else process.env.AI_URL = before; names.forEach(n => rmSync(n));
  assert.deepEqual(good.map(x => x.q), ['Will Iran and the US agree to a full ceasefire by January 31, 2027?', 'Will Iran and the US sign a peace deal by March 31, 2027?', 'Will the US lift its blockade of Iran by January 31, 2027?']); good.forEach(fine); assert.equal(later.good.length, 2);
  assert.deepEqual(ask(['China', 'Taiwan'], { ceasefire: 'yes' }, undefined, { ceasefire: 0 }), []); assert.equal(SHAPES.attack.q({ a: 'Iran', b: 'the US' }, 'X'), 'Will Iran carry out a military strike on US forces by X?');
  assert.equal(SHAPES.blockade_ends.q({ a: 'the Houthis', b: 'Saudi Arabia' }, 'X'), 'Will the Houthis lift their blockade of Saudi Arabia by X?');
});
test('questions are spotted in the headlines by rule', () => {
  const x = (t, d, p = []) => ({ t, d, p, o: [] }), court = [x('Joey Barton denied bail, to spend Christmas in jail', 'a.com', ['joey barton']), x('Joey Barton to remain in prison for Christmas', 'b.com', ['joey barton']), x('Barton remains behind bars', 'c.com', ['joey barton']), x('Mayor Nithya Raman announces probe', 'a.com', ['nithya raman']), x('Nithya Raman orders probe', 'b.com', ['nithya raman']), x('Raman says probe will go on', 'c.com', ['nithya raman'])];
  assert.deepEqual(spot('Crime', court).map(f => `${f.form} ${f.a}`), ['freed Joey Barton']);
  const leaders = [{ name: 'Vladimir Putin', country: 'Russia' }, { name: 'Donald Trump', country: 'United States' }, { name: 'Narendra Modi', country: 'India' }], world = [x('Putin to meet Trump in January', 'a.com'), x('Trump will meet Putin', 'b.com')];
  assert.deepEqual(spot('World', world, leaders).map(f => `${f.form} ${f.a} ${f.b}`), ['leaders_meet Donald Trump Vladimir Putin']);
  assert.deepEqual(spot('Politics', [x('Spain heads for snap election', 'a.com'), x('Spanish PM rules out early election', 'b.com')]).map(f => f.a), ['Spain']);
  assert.deepEqual(spot('Sport', [x('Man Utd eye Ivan Toney', 'a.com', ['ivan toney']), x('Manchester United in talks over Ivan Toney transfer', 'b.com', ['ivan toney'])]).map(f => `${f.a} ${f.b}`), ['Ivan Toney Manchester United']);
  assert.deepEqual(spot('Tech', [{ t: 'Nvidia to buy Hugging Face for $13 billion', d: 'a.com', p: [], o: ['hugging face'] }, { t: "Senators question Nvidia's $13 billion Hugging Face deal", d: 'b.com', p: [], o: ['hugging face', 'nvidia'] }]).map(f => `${f.form} ${f.a} ${f.b}`), ['deal_closes Nvidia Hugging Face']);
  assert.deepEqual(dealIn('Samsung to buy Modexus Solutions for $14.5 billion in AI data center bets'), ['Samsung', 'Modexus Solutions']); assert.deepEqual(dealIn("Nvidia's $13B Hugging Face acquisition under fire"), ['Nvidia', 'Hugging Face']); assert.deepEqual(dealIn('New York Times to buy film review site Letterboxd for $330 million'), ['New York Times', 'Letterboxd']); assert.deepEqual(dealIn('AstraZeneca to acquire Rhythm Pharma in deal worth up to $11.2bn'), ['AstraZeneca', 'Rhythm Pharma']);
  assert.equal(dealIn('SpaceX to buy $250b worth of Nvidia chips'), null); assert.equal(dealIn('Is Tesla a buy now?'), null);
  assert.deepEqual(spot('Crime', ['a.com', 'b.com', 'c.com'].map(d => x(`${d[0].toUpperCase()}: Sheikh Hasina to return to Bangladesh from India`, d, ['sheikh hasina']))).map(f => `${f.form} ${f.a} ${f.b}`), ['returns Sheikh Hasina Bangladesh']); assert.deepEqual(spot('Sport', ['a.com', 'b.com', 'c.com'].map(d => x(`${d}: MLB lockout goes on`, d))).map(f => f.thing), ['MLB lockout']);
  assert.deepEqual(courtForms([{ key: { form: 'guilty', slots: { a: 'Sonia Gandhi' } } }, { key: { form: 'attack', slots: {} } }]).map(f => f.form), ['sentenced', 'freed', 'charged']);
  assert.ok(finder('Manchester United', 'club')(' man utd eye toney ') && finder('Man United', 'club')(' manchester united win ') && !finder('Manchester United', 'club')(' leeds united '));
  assert.ok(subject('Sheng Thao found guilty in corruption case', 'Sheng Thao', /found guilty/) && !subject("Maradona's doctors found guilty", 'Diego Maradona', /found guilty/) && !subject('Flavio Bolsonaro found guilty', 'Jair Bolsonaro', /found guilty/, ['flavio bolsonaro', 'jair bolsonaro']));
});
test('nobody is asked about in court unless the headlines say so', () => {
  const news = (...t) => lines([], t.map(x => ({ t: x }))), yes = (f, n, ...t) => assert.ok(proof(f, n, news(...t)), `${f} ${n}`), no = (f, n, ...t) => assert.ok(!proof(f, n, news(...t)), `${f} ${n}`);
  no('charged', 'Nithya Raman', 'Project Homekey investigation: Mayor Nithya Raman, City Controller Kenneth Mejia announce probe', 'Mayor Raman orders investigation', 'LA mayor Raman says probe into charity will go on');
  yes('charged', 'Aleksandar Šapić', 'Serbian authorities detain Belgrade mayor Aleksandar Šapić', 'Belgrade Mayor Aleksandar Sapic Arrested'); no('guilty', 'Aleksandar Šapić', 'Serbian authorities detain Belgrade mayor Aleksandar Šapić', 'Belgrade Mayor Aleksandar Sapic Arrested');
  yes('charged', 'Sonia Gandhi', 'FIR filed against Sonia Gandhi over voter list', 'Delhi Police registers case against Sonia Gandhi'); yes('sentenced', 'Sheng Thao', 'Former Oakland Mayor Sheng Thao found guilty in corruption case', 'Sheng Thao convicted of corruption');
  yes('freed', 'Joey Barton', 'Joey Barton to spend Christmas in prison after bail refused', 'Joey Barton denied bail'); yes('returns', 'Sheikh Hasina', 'Bangladesh ex-PM Hasina to return home Saturday', 'Hasina announces possible return date'); yes('keeps_job', 'Jensen Huang', 'Scandal-ridden Nvidia CEO Jensen Huang claims he is back', 'Jensen Huang unveils an emergency succession plan'); yes('keeps_job', 'Clarence Thomas', 'Supreme Court bill could push Thomas and Alito toward retirement', 'Calls for Clarence Thomas to retire'); no('keeps_job', 'Kathy Hochul', 'Hochul vetoes solar bill', 'Kathy Hochul pardons 50 Cent'); yes('joins_club', 'Folarin Balogun', 'Man United and Everton keen on signing Folarin Balogun', 'Balogun transfer: United make first move'); no('joins_club', 'Robert Lewandowski', 'Paul Scholes urges Man Utd to sign Robert Lewandowski', 'Scholes backs Lewandowski loan for United'); yes('attack', 'Israel', 'anything');
  no('early_vote', 'France', 'Denmark joins French nuclear force'); yes('early_vote', 'Thailand', 'Thailand PM accused of corruption, faces no-confidence vote', 'Thai coalition in crisis as early election looms'); no('guilty', 'Nicolas Maduro', 'US soldier faces trial on charges of gambling on Maduro ouster', 'Soldier Accused Of Betting On Maduro Raid On Trial');
  no('joins_club', 'Victor Osimhen', 'Victor Osimhen dismisses Man United rumours', 'Osimhen issues angry response to Man Utd transfer link', 'Osimhen speaks out after Man Utd transfer links');
});
test('short strikes, impeachments and private quarrels are left out', async () => {
  const none = async (key, titles, why, page) => { const x = { q: 'Will it?', p: 30, s: 'reuters.com: Seen', key: { names: key.slots, ...key } }, n = `out/raw/look-${plainName(SHAPES[key.form].find(key.slots))}.json`; mkdirSync('out/raw', { recursive: true }); writeFileSync(n, JSON.stringify([{ title: page || key.slots.a || key.slots.thing, day: '2026-12-23', text: 'A long enough summary of how this story stands today, in a few plain words.' }])); const { keep, drop } = await confirm([x], lines([], titles.map(t => ({ t }))), now); rmSync(n); assert.equal(keep.length, 0); assert.match(drop[0][1], why); };
  await none({ form: 'dispute_ends', slots: { thing: 'Aer Lingus strike' } }, ['Aer Lingus staff plan 12-hour Christmas strike', 'Aer Lingus cabin crew to strike on December 23'], /short strike/);
  await none({ form: 'dispute_ends', slots: { thing: 'US government shutdown' } }, ['House to vote to avert US government shutdown', 'US government shutdown looms during talks'], /started/);
  await none({ form: 'sentenced', slots: { a: 'Joe Wicks' } }, ['Joe Wicks convicted and fined in court', 'Joe Wicks convicted of failing to insure his motorbike and handed fine'], /Already happened/);
  await none({ form: 'guilty', slots: { a: 'Rodrigo Duterte' } }, ['ICC trial of Rodrigo Duterte begins', 'Duterte on trial in The Hague'], /take years/);
  await none({ form: 'sentenced', slots: { a: 'Sara Duterte' } }, ['Senate convicts Sara Duterte in impeachment trial', 'Sara Duterte ousted after impeachment conviction'], /impeachment/);
  await none({ form: 'charged', slots: { a: 'Ella Rutherford' } }, ["GK Barry's ex Ella Rutherford arrested days after split", 'Ella Rutherford arrested on suspicion of three offences'], /private life/);
  await none({ form: 'sentenced', slots: { a: 'Sara Duterte' } }, ['Conviction of Sara Duterte would bar her from running', 'Sara Duterte conviction not assurance of victory', 'Verdict on Sara Duterte expected'], /impeachment/, 'Impeachment trial of Sara Duterte');
  await none({ form: 'leaders_meet', slots: { a: 'Donald Trump', b: 'Narendra Modi' } }, ['Trump confirms bilateral meeting with PM Modi at G20 summit', 'Modi, Trump set for Miami G20 summit'], /day is known/);
  await none({ form: 'joins_club', slots: { a: 'Ronald Araujo', b: 'Barcelona' } }, ["Barcelona are 'happy' to sell Ronald Araujo to Liverpool", 'Barcelona give Liverpool green light for Ronald Araújo transfer'], /sells/);
  const sells = (b, t) => refuse({ key: { form: 'joins_club', slots: { a: 'Antonio Nusa', b } } }, lines([], [t, `${b} in talks over Antonio Nusa transfer`, `${b} close in on Antonio Nusa`].map(t => ({ t }))), [{ title: 'Antonio Nusa' }]); assert.equal(sells('Arsenal', 'Antonio Nusa is a priority January target for Arsenal, RB Leipzig remain reluctant to sell'), null); assert.equal(sells('Manchester United', "Man Utd 'get Antonio Nusa green light' to become first signing"), null); assert.match(sells('Arsenal', 'Arsenal ready to sell Antonio Nusa'), /sells/);
  await none({ form: 'goes_public', slots: { a: 'India Renewables' } }, ['NLC India Renewables files IPO papers, plans to raise Rs 3,300 crore', 'KKR invests in India Renewables IPO'], /whole name/);
  await none({ form: 'guilty', slots: { a: 'Gucci Mane' } }, ["Pooh Shiesty's Gucci Mane Kidnapping Case Gets New Trial Date", 'Pooh Shiesty Wins Second Trial Delay In Gucci Mane Kidnapping Case', "Pooh Shiesty's federal trial over alleged kidnapping, robbery of Gucci Mane, delayed"], /victim/);
  assert.ok(victim('Donald Trump', lines([], [{ t: 'Man charged over threats against Donald Trump' }])) && !victim('Emmanuel Clase', lines([], [{ t: 'Emmanuel Clase found guilty in pitch-rigging trial' }, { t: 'Jury convicts Emmanuel Clase' }])));
  await none({ form: 'keeps_job', slots: { a: 'Mike Johnson', job: 'Speaker of the House' } }, ['Mike Johnson says he will step aside as top House Republican', "Mike Johnson Won't Seek House GOP Leadership After Losses", 'Speaker Mike Johnson to not seek reelection as leader'], /leaving already/);
  await none({ form: 'charged', slots: { a: 'Brad Lander' } }, ['US candidate Brad Lander released after being detained by Israeli military', 'Brad Lander detained in West Bank', 'Israeli ministry mocks detained Brad Lander'], /let go/);
  await none({ form: 'guilty', slots: { a: 'Neha Bora' } }, ["Delhi High Court reserves verdict on Neha Bora's plea against bond notice", "Delhi HC to hear Neha Bora's plea against peace bond", 'Neha Bora tells Delhi High Court there is no trial'], /went to court/);
  await none({ form: 'deal_closes', slots: { a: 'Meta', b: 'Conductor' } }, ['Meta acquires Conductor as AI coding shifts', 'Meta buys Conductor, whose app runs AI coding agents'], /done already/);
  await none({ form: 'deal_closes', slots: { a: 'Cognizant', b: 'DyFlex Solutions' } }, ['Cognizant to Acquire DyFlex Solutions, Accelerating AI', 'Cognizant acquires DyFlex Solutions to enhance AI'], /knows that firm/);
  await none({ form: 'charged', slots: { a: 'Neha Bora' } }, ['AISA Chief Neha Bora Detained After Police Deny Permission For Protest March', 'Neha Bora, activists briefly detained in delimitation stir', 'Neha Bora announces fresh protest march'], /protest/);
  await none({ form: 'goes_public', slots: { a: 'Carlsberg India' } }, ['Carlsberg India IPO Review: Should you apply or avoid? Price band, minimum investment', 'Carlsberg India IPO: funds invest in anchor round'], /set already/);
  await none({ form: 'comes_out', slots: { a: 'Netflix', thing: 'One Piece Reboot' } }, ["The One Piece Trailer Finally Gives Monkey D. Luffy's Netflix Reboot Show a Release Date", 'One Piece: what the Netflix reboot changes'], /calls it that/);
  await none({ form: 'guilty', slots: { a: 'Timipre Sylva' } }, ['UK Court Grants Former Minister Timipre Sylva Conditional Bail', 'Sylva appears in UK court, seeks bail'], /headlines/);
});
test('headlines tell a real attack from talk about one, and whose missiles they are', () => {
  const n = (...t) => lines([], t.map(x => ({ t: x }))), plan = (a, b, ...t) => aims(n(...t), a, b), hit = (a, b, ...t) => hits(n(...t), a, b);
  assert.equal(plan('Poland', 'Russia', 'Poland urges NATO to consider destroying Russian missiles and drones before they land', 'Poland Vows Immediate Military Support for Baltic States in Event of Russian Attack', 'Poland prepares for Russian sabotage'), 0);
  assert.equal(plan('Israel', 'Iran', 'Trump urges Israel to not strike Iran until new government formed', 'Trump Opposes Israeli Strike On Iran Amid Political Crisis', 'Netanyahu Seeks Opposition Support for Possible Israeli Strike on Iran This Week', "Trump says Israel shouldn't attack Iran before new gov't formed"), 4);
  assert.equal(plan('United States', 'Cuba', 'U.S. ramps up planning for strikes on Cuba', 'Trump weighs military action against Cuba as US builds up forces', 'US strike on Cuba could come soon'), 2);
  assert.equal(hit('Ukraine', 'Russia', "Ukrainian drones reportedly hit gunpowder plant in Russia's Tambov", 'Ukraine strikes Russian target with homemade missile', 'Ukrainian drones kill civilian in frontline Russian region'), 3);
  assert.equal(hit('Ukraine', 'Russia', 'Attacks in Kyiv and Kharkiv kill 14 people as Russia intensifies city strikes', "British ambassador's residence in Kyiv hit in Russian attack", 'Ukraine attacked by Russian drones', 'Ukraine may strike Russia'), 0);
  assert.equal(hit('Nepal', 'Israel', 'Three Nepali peacekeepers killed in Israeli strike on UN post in Syria', 'UN peacekeepers from Nepal killed in Israeli strike in Syria', 'Nepal condemns Israeli strike in Syria that killed 4 Nepali peacekeepers'), 0);
  // Only one look saw both sides attack, or none did, but the headlines tell of attacks from either side: that is a war.
  const no = { fighting: 'no', ceasefire: 'no', peace_talks: 'no', threat: 'no', invasion: 'no', blockade: 'no', closed_border: 'no' }, one = { ...no, fighting: 'Russia' }, both = { ...no, fighting: 'both' };
  assert.deepEqual(fitting(['Russia', 'Ukraine'], [one, one], { hits: { Russia: 60, Ukraine: 5 } }), [['ceasefire', 'Russia', 'Ukraine']]); assert.deepEqual(fitting(['Russia', 'Ukraine'], [one, one], { hits: { Russia: 60, Ukraine: 0 } }), []);
  // An attack in a place isn't an attack by it, and a "tech blockade" stops no ships.
  assert.equal(hit('Kuwait', 'Iran', 'Iran has no involvement in Kuwait drone attack, ready for joint investigation: Iranian FM', 'Kuwait blames Iran for attack on vital site', 'Deadly Kuwait attack: Iranian drones suspected'), 0); assert.equal(hit('Kuwait', 'Iran', 'Kuwaiti strike on Iranian boat', 'Kuwait strikes Iranian drone base'), 2); assert.equal(hit('United States', 'Iran', 'US strike on Iranian port kills six'), 1);
  assert.equal(evidence(n('China Accuses US Of Using Nvidia Spy Claims To Justify Tech Blockade', 'US tightens naval blockade of China'), [], ['China', 'United States']).blockade, 1);
  // One look and one headline together are enough for a ceasefire that is there already.
  assert.deepEqual(fitting(['Hamas', 'Israel'], [{ ...both, ceasefire: 'yes' }, both, both], { ceasefire: 1, truce: 1, hits: { Hamas: 1, Israel: 9 } }), [['ceasefire_ends', 'Hamas', 'Israel']]);
  // Talks between two countries in a war that Wikipedia names after one of them can end in a peace deal. Talks with Cuba can't.
  const talks = x => ({ ...no, fighting: x, peace_talks: 'yes' }); assert.equal(evidence([], [{ title: '2026 Iran war', text: '' }], ['Iran', 'United States']).inWar, 1); assert.deepEqual(fitting(['Iran', 'United States'], [talks('United States'), talks('both')], { inWar: 1 }), [['peace_deal', 'Iran', 'United States']]); assert.deepEqual(fitting(['Iran', 'Oman'], [talks('Iran'), talks('Iran')], { inWar: 1 }), []); // Oman only helps them to talk assert.deepEqual(fitting(['Cuba', 'United States'], [talks('no'), talks('no')], { inWar: 0 }), []);
  // America helps Ukraine to talk, so there is no ceasefire or peace deal between those two. And a truce in one town leaves the war as it is.
  const quiet = { ...no, ceasefire: 'yes', peace_talks: 'yes' }; assert.deepEqual(fitting(['Ukraine', 'United States'], [quiet, quiet], { ceasefire: 5, hits: { Ukraine: 1, 'United States': 0 } }), []); assert.deepEqual(fitting(['Hamas', 'Israel'], [quiet, quiet], { ceasefire: 5, hits: { Israel: 9 } }), [['ceasefire_ends', 'Hamas', 'Israel']]);
  const town = evidence(n('Melania Trump Secures Localized Russia-Ukraine Ceasefire', 'Russia, Ukraine agree to ceasefire in Ukrainian city hit by food crisis', 'Russia, Ukraine town ceasefire brokered'), [], ['Russia', 'Ukraine']); assert.equal(town.local, 3); assert.deepEqual(fitting(['Russia', 'Ukraine'], [{ ...one, ceasefire: 'yes' }, { ...one, ceasefire: 'yes' }], { ...town, hits: { Russia: 18, Ukraine: 5 } }), [['ceasefire', 'Russia', 'Ukraine']]);
  assert.deepEqual(fitting(['Russia', 'Ukraine'], [{ ...one, ceasefire: 'yes' }, one, { ...one, ceasefire: 'yes' }], { ceasefire: 15, hits: { Russia: 18, Ukraine: 5 } }), [['ceasefire', 'Russia', 'Ukraine']]);
  // An old page about two countries is no proof of a war today.
  assert.equal(evidence([], [{ title: 'Iran–Israel conflict', text: '' }], ['Iran', 'Israel']).named, 0); assert.deepEqual(fitting(['Iran', 'Israel'], [{ ...no, fighting: 'both' }, no, { ...no, fighting: 'Iran' }], { hits: { Iran: 2, Israel: 5 } }), []);
  // Without a single headline about an attack from both sides, two countries aren't at war, whatever the AI says. Unless Wikipedia names the war after them, or one side is an armed group.
  assert.deepEqual(fitting(['Bangladesh', 'India'], [both, both], { hits: {} }), []); assert.deepEqual(fitting(['Bahrain', 'Iran'], [both, both], { hits: { Iran: 7 } }), []);
  assert.equal(fitting(['Afghanistan', 'Pakistan'], [both, both], { hits: { Pakistan: 1 }, named: 1 }).length, 1); assert.equal(fitting(['DR Congo', 'M23'], [both, both], {}).length, 1);
  const page = (...t) => evidence([], t.map(title => ({ title, text: '' })), ['Afghanistan', 'Pakistan']).named; assert.equal(page('2026 Afghanistan–Pakistan war'), 1); assert.equal(page('Pakistan in the 2026 Iran war', 'Gaza war'), 0);
  // "Israel keeps violating the ceasefire" says that there is one, so nobody asks whether they will agree to one.
  const gaza = evidence(n('Israel keeps violating Gaza ceasefire, killing 15 Palestinians', 'Palestinian groups say Israeli operation violates ceasefire', 'Gaza ceasefire tested as Israeli tanks cross line'), [], ['Hamas', 'Israel']); assert.ok(gaza.truce >= 2); assert.deepEqual(fitting(['Hamas', 'Israel'], [both, one], { ...gaza, hits: { Hamas: 1, Israel: 9 } }), [['ceasefire_ends', 'Hamas', 'Israel']]);
  assert.equal(plan('North Korea', 'Japan', 'North Korea Warns Japan Its Missile Sites Are Targets', 'North Korea warns Japan that its missile sites are targets', 'N. Korea warns Japan: missile sites are targets'), 1); // one story, three papers
  // A border that is closed for six months isn't about to open.
  const shut = { ...no, closed_border: 'Estonia' }; assert.equal(fitting(['Estonia', 'Russia'], [shut, shut], { border: 9 }).length, 1); assert.deepEqual(fitting(['Estonia', 'Russia'], [shut, shut], { border: 9, reopens: 1 }), []);
});
test('the same question in other words is only asked once', () => {
  const x = (form, slots) => ({ kind: 'news', id: JSON.stringify(slots), key: { form, slots } }), trump = thing => x('signs_bill', { a: 'Donald Trump', thing });
  assert.ok(twin(trump('Epstein files Bill'), trump('bill on the Epstein files')) && twin(trump('Epstein files Bill'), trump('Epstein files transparency bill')) && !twin(trump('Epstein files Bill'), trump('Permitting Reform Bill')));
  assert.ok(twin(x('deal_closes', { a: 'Samsung', b: 'Modexus' }), x('deal_closes', { a: 'Samsung', b: 'Modexus Solutions' })) && !twin(x('deal_closes', { a: 'Samsung', b: 'Modexus' }), x('goes_public', { a: 'Samsung' })));
  assert.ok(!twin(x('ceasefire', { a: 'Sudan', b: 'Ethiopia' }), x('ceasefire', { a: 'South Sudan', b: 'Ethiopia' })) && !twin(x('freed', { a: 'Andrew Tate' }), x('freed', { a: 'Tristan Tate' })) && !twin(x('attack', { a: 'United States', b: 'Iran' }), x('attack', { a: 'United Kingdom', b: 'Iran' })));
  const d = { name: 'Politics', facts: ['The Senate passes a bill on the Epstein files, sending it to Donald Trump'], names: ['Donald Trump'] }; assert.match(build({ form: 'signs_bill', a: 'Donald Trump', thing: 'a bill on the Epstein files' }, d, now).question.q, /^Will Donald Trump sign the bill on the Epstein files by /);
});
test('two people are not mixed into one', () => {
  const d = { name: 'Politics', facts: ['Benjamin Netanyahu warns as Eisenkot heads to Florida to meet Trump', 'Gannon Ken Van Dyke is convicted'], names: ['Gadi Eisenkot', 'Donald Trump'] }, who = a => { const r = build({ form: 'leaders_meet', a, b: 'Donald Trump' }, d, now); return r.question?.key.slots.a || r.why; };
  assert.equal(who('Benjamin Eisenkot'), 'Gadi Eisenkot'); assert.equal(who('Gadi Eisenkot'), 'Gadi Eisenkot'); assert.equal(who('Benjamin Netanyahu'), 'Benjamin Netanyahu'); assert.equal(who('Gannon Van Dyke'), 'Gannon Van Dyke'); assert.match(who('Gannon Netanyahu'), /Benjamin Netanyahu/); assert.match(who('Rishi Sunak'), /Never read/);
});
test('ministers are left to the list of ministers, and a job has to be a job', () => { const d = { name: 'Politics', facts: ['Pete Hegseth, Secretary of Defense, under pressure', 'Colette Kress, CFO of Nvidia, under pressure', 'UN Secretary-General race'], names: [] }, why = (a, job) => build({ form: 'keeps_job', a, job }, d, now).why || ''; assert.match(why('Pete Hegseth', 'Secretary of Defense'), /already have/); assert.equal(why('Colette Kress', 'CFO of Nvidia'), ''); assert.match(why('Pete Hegseth', 'impeachment target'), /isn't a job/); assert.match(build({ form: 'keeps_job', a: 'Howard Lutnick', job: "Trump's Commerce chief" }, { name: 'Politics', facts: ["Howard Lutnick, Trump's Commerce chief, under fire"], names: [] }, now).why, /already have/); });
test('a town is not a whole region', () => { const d = { name: 'World', facts: ['Hamas fights for control of the Gaza Strip', 'Rebels advance on Uvira'], names: [] }; assert.match(build({ form: 'takes_city', a: 'Hamas', place: 'Gaza Strip' }, d, now).why, /town or a city/); });
test('calls to step down are not a farewell, and a big deal still has to close', () => {
  const why = (form, slots, titles, page = slots.a) => refuse({ key: { form, slots } }, lines([], titles.map(t => ({ t }))), [{ title: page }]);
  assert.equal(why('keeps_job', { a: 'Chuck Schumer', job: 'Senate leader' }, ['Jon Stewart calls for Chuck Schumer to step down', 'Senators urge Schumer to step aside', 'Schumer faces rebellion', 'Schumer under pressure to resign']), null);
  assert.equal(why('deal_closes', { a: 'Nvidia', b: 'Hugging Face' }, ["US senators seek antitrust review of Nvidia's $13 billion Hugging Face deal", "Nvidia's $13B Hugging Face acquisition under fire"]), null); assert.equal(why('deal_closes', { a: 'Adani Ports', b: 'Evos' }, ['Adani Ports to acquire Evos for €2.56 billion', 'Adani Ports to enter Europe with €2.56 billion buyout of Evos']), null);
  assert.equal(why('guilty', { a: 'Tommy Robinson' }, ['Tommy Robinson weeps in court in harassment trial', 'Tommy Robinson acted like a bully, jury told', 'Tommy Robinson tells trial he only wanted answers']), null); assert.equal(why('charged', { a: 'Luisa González' }, ['Ecuador opposition leader Luisa Gonzalez arrested in campaign finance probe', 'Ecuador Arrests Luisa González Over Venezuela Cash Scheme']), null);
  const job = j => ({ kind: 'news', id: j, key: { form: 'keeps_job', slots: { a: 'Chuck Schumer', job: j } } }); assert.ok(twin(job('Democratic Leader'), job('leader of the Democrats')));
  const d = { name: 'World', facts: ['Melania Trump hosts Ukrainian representatives', 'Mohammed bin Salman meets Donald Trump', 'A general strike across France, a France nationwide strike, a dockworkers strike'], names: [] }, meet = (a, b) => build({ form: 'leaders_meet', a, b }, d, now);
  assert.match(meet('Melania Trump', 'Ukrainian representatives').why, /isn't a full name/); assert.ok(meet('Donald Trump', 'Mohammed bin Salman').question); const strike = thing => build({ form: 'dispute_ends', thing }, d, now); assert.match(strike('general strike across France').why, /over in a day/); assert.match(strike('France nationwide strike').why, /over in a day/); assert.ok(strike('dockworkers strike').question);
});
test('names are whole, and what comes later or is dated is left out', () => {
  assert.equal(wholeName('Range', 'EQT to buy Range Resources for $13 billion; EQT and Range Resources Are Merging'), 'Range Resources'); assert.equal(wholeName('Capital One', 'Capital One Financial buying Cars.com; Capital One agrees; Capital One to acquire'), 'Capital One'); assert.equal(wholeName('Hugging Face', 'Nvidia buys Hugging Face'), 'Hugging Face');
  assert.ok(later('DoorDash announces an intent to acquire Instacart for $17 billion in late 2027', '2027-01-31') && !later('expected to close in early 2027', '2027-03-31') && later('expected to close by mid-2027', '2027-03-31') && !later('a deal of 2027 dollars', '2027-01-31'));
  const why = (form, slots, titles, date) => refuse({ key: { form, slots, date } }, lines([], titles.map(t => ({ t }))), [{ title: slots.a }, { title: slots.b || '' }]);
  assert.match(why('deal_closes', { a: 'DoorDash', b: 'Instacart' }, ['DoorDash agrees to buy Instacart in $17 billion deal', 'DoorDash announces an intent to acquire Instacart in late 2027'], '2027-01-31'), /later than that/);
  assert.match(why('comes_out', { a: 'Microsoft', thing: 'Xbox Nano Controller' }, ['Microsoft introduces compact Xbox Nano controller launching this November', 'Microsoft Xbox Nano Controller: price and specs']), /month is known/);
  assert.equal(why('returns', { a: 'Flavio Bolsonaro', b: 'Brazil' }, ['Drama as defeated Flavio Bolsonaro arrives in Miami, Brazilian press says', 'Flavio Bolsonaro vows to return to Brazil', 'Allies expect Flavio Bolsonaro to return to Brazil']), null); assert.match(why('returns', { a: 'Flavio Bolsonaro', b: 'Brazil' }, ['Flavio Bolsonaro arrives back in Brazil', 'Flavio Bolsonaro vows to return to Brazil']), /Already happened/);
  // Someone who has announced to leave makes room for a question about the next one.
  assert.equal(CARDS.job_filled.fits({ holder: 'someone who is leaving', chosen: 'no' }), null); assert.match(CARDS.job_filled.fits({ holder: 'someone who stays', chosen: 'no' }), /has that job/);
  // Three looks that all see a ceasefire count for more than headlines about attacks.
  const no = { fighting: 'no', ceasefire: 'no', peace_talks: 'no', threat: 'no', invasion: 'no', blockade: 'no', closed_border: 'no' }, calm = { ...no, fighting: 'Israel', ceasefire: 'yes' }; assert.deepEqual(fitting(['Hamas', 'Israel'], [calm, calm, calm], { ceasefire: 2, hits: { Hamas: 5, Israel: 16 } }), [['ceasefire_ends', 'Hamas', 'Israel']]);
  assert.equal(hits(lines([], [{ t: 'Palestinians and foreign journalist injured in Israeli colonist attacks near Israel' }, { t: 'Hamas fires rockets at Israel' }]), 'Hamas', 'Israel'), 1);
});
test('someone returns to the country the headlines name', async () => {
  const back = b => ({ q: `Will Sheikh Hasina return to ${b} by March 31, 2027?`, p: 12, s: 'reuters.com: Seen', key: { form: 'returns', slots: { a: 'Sheikh Hasina', b }, names: { a: 'Sheikh Hasina', b } } }), news = lines([], ['Sheikh Hasina plans to return to Bangladesh from India', 'Hasina to return to Bangladesh from India on December 26'].map(t => ({ t }))); mkdirSync('out/raw', { recursive: true });
  const n = `out/raw/look-${plainName(SHAPES.returns.find({ a: 'Sheikh Hasina', b: 'India' }))}.json`; writeFileSync(n, JSON.stringify([{ title: 'Sheikh Hasina', day: '2026-12-23', text: 'A long enough summary of how this story stands today, in a few plain words.' }]));
  const { keep, drop } = await confirm([back('India')], news, now); rmSync(n); assert.equal(keep.length, 0); assert.match(drop[0][1], /Nobody says/);
});
test('two people with the same last name are told apart', () => {
  const news = lines([], [{ t: 'Tate McRae teases new album', p: ['tate mcrae'] }, { t: 'Andrew Tate to stay in jail', p: ['andrew tate'] }, { t: 'Tate brothers moved to another jail' }, { t: "Joe Tate's secret", p: ['joe tate'] }]);
  assert.deepEqual(related({ key: { form: 'freed', slots: { a: 'Andrew Tate' } } }, news).map(n => n.text), ['Andrew Tate to stay in jail', 'Tate brothers moved to another jail']);
});

test('an older page becomes plain words', () => {
  const html = '<div class="mw-parser-output"><style>.a{color:red}</style><table class="infobox"><tbody><tr><td><table><tr><td><p>Born 1963</p></td></tr></table></td></tr></tbody></table><p class="mw-empty-elt">\n</p><p><b>Jensen Huang</b> is a businessman.<sup class="reference"><a>&#91;1&#93;</a></sup> He was the <a href="/x">CEO</a> of Nvidia &amp; resigned in&#160;November&nbsp;2026.</p><p>A second one.</p></div>';
  assert.equal(introduction(html), 'Jensen Huang is a businessman. He was the CEO of Nvidia & resigned in November 2026. A second one.'); assert.equal(introduction(''), '');
});
test('big fights come from Wikipedia, with the winner afterwards', () => {
  assert.equal(dayIn('24 December 2026'), '2026-12-24'); assert.equal(dayIn('December 4, 2026'), '2026-12-04'); assert.equal(dayIn('{{start date|2027|1|30}}'), '2027-01-30'); assert.equal(dayIn('TBA'), null);
  const box = (result = '') => ({ text: `{{Use dmy dates|date=May 2026}}\n{{Infobox Boxingmatch\n|fight date    = 24 December 2026\n|fighter1      = [[Jake Paul]]\n|record1       = 12–2 (7 KOs)\n|fighter2      = [[Cédric Doumbé|Cédric "The Best" Doumbé]]\n|record2       = 1–0\n|result        = ${result}\n}}` });
  const f = boxing(box()); assert.equal(f.day, '2026-12-24'); assert.equal(f.winner, null); assert.equal(boxing(box('Paul won via TKO')).winner, 'Jake Paul'); assert.equal(boxing(box('Paul and Doumbé fought to a draw')).winner, null);
  const card = mid => ({ text: `{{Use mdy dates|date=November 2026}}\n{{Infobox MMA event\n|name= UFC 336: Van vs. Kape\n|date= {{start date|2027|1|30}}\n}}\n{{MMAevent}}\n{{MMAevent bout\n|Flyweight\n|[[Joshua Van]] (c)\n|${mid}\n|[[Manel Kape]]\n|\n}}\n{{MMAevent bout\n|Welterweight\n|A\n|vs.\n|B\n|\n}}` });
  const u = ufc(card('vs.')); assert.deepEqual([u.day, u.a.name, u.b.name, u.winner, u.p], ['2027-01-30', 'Joshua Van', 'Manel Kape', null, 0.62]); assert.equal(ufc(card('def.')).winner, 'Joshua Van'); assert.equal(ufc({ text: '{{Infobox MMA event\n|date= {{start date|2027|5|1}}\n}}' }), null);
  const [q] = fightQuestions([{ sport: 'ufc', page: 'UFC 336', ...u }], now); assert.equal(q.q, 'Will Joshua Van beat Manel Kape on January 30, 2027?'); fine(q);
  assert.equal(answerFight(q.key, [{ ...ufc(card('vs.')) }]), null); assert.equal(answerFight(q.key, [{ day: '2027-01-30', a: { name: 'Manel Kape' }, b: { name: 'Joshua Van' }, winner: 'Manel Kape' }]), false);
});
test("a late game tonight still counts as today's, even when it is past midnight in London", () => {
  const late = Date.parse('2026-12-24T00:20:00Z'), game = { id: 'g', kind: 'game', q: 'Will the Los Angeles Lakers beat the Denver Nuggets on December 23, 2026?', close: Date.parse('2026-12-24T03:00:00Z'), by: Date.parse('2026-12-24T08:00:00Z'), s: 'nba.com: Final score', p: 55, key: { day: '2026-12-23' } };
  assert.deepEqual(problems(game, late), []); assert.notDeepEqual(problems({ ...game, close: late + 6e5 }, late), []);
});

// ---- ready-made questions, and the best forty
test('public lists become questions, and can settle them', () => {
  const day = n => ymd(now - n * DAY), series = (v, w) => Array.from({ length: 70 }, (_, i) => [day(70 - i), v + (i % 2 ? w : -w)]);
  const f = { cabinet: [{ office: 'Secretary of State', name: 'Marco Rubio', page: 'Marco Rubio' }, { office: 'OMB director', name: 'X Y', page: 'X' }], music: [{ at: now - 20 * DAY, song: 'Real Song', singer: 'Some Singer' }, { at: now - 5 * DAY, song: 'All I Want for Christmas Is You', singer: 'Mariah Carey' }], cinema: [{ at: Date.parse('2026-12-20'), film: 'Big Film', page: 'Big Film', took: 3e8 }], domestic: [{ film: 'Big Film', page: 'Big Film', gross: 4.1e8 }], slams: [{ name: 'Australian Open', site: 'ausopen.com', year: 2027, end: Date.parse('2027-01-31'), men: [{ page: 'A', name: 'Jannik Sinner', points: 9000 }, { page: 'B', name: 'Carlos Alcaraz', points: 8000 }], women: [] }], series: { SP500: series(7300, 40), US10Y: series(5, 0.04) }, arena: [{ rank: 1, org: 'google', rating: 1550, day: '2026-12-20' }, { rank: 2, org: 'openai', rating: 1545, day: '2026-12-20' }] };
  const list = readyQuestions(f, [], now), has = re => list.find(x => re.test(x.q)); list.forEach(fine);
  for (const re of [/^Will Marco Rubio still be US Secretary of State on March 31, 2027\?$/, /^Will "Real Song" by Some Singer be number one on the Billboard Hot 100 dated January 16, 2027\?$/, /^Will Big Film be the number one film in US cinemas on the weekend of January 1–3, 2027\?$/, /^Will Big Film pass \$700 million in US cinemas by January 31, 2027\?$/, /^Will Jannik Sinner win the men's singles at the 2027 Australian Open on January 31, 2027\?$/, /^Will the S&P 500 close above 7,300 on January 29, 2027\?$/, /^Will the 10-year US Treasury yield be above 5\.0% on December 31, 2026\?$/, /^Will Google have the number one model on the LMArena text leaderboard on January 31, 2027\?$/]) assert.ok(has(re), String(re));
  assert.ok(!has(/OMB/) && !has(/Christmas/)); const sp = has(/S&P 500 close above 7,300 on January 29/); assert.equal(answerReady(sp, f, now), null); assert.equal(answerReady(sp, { series: { SP500: [['2027-01-29', 7400]] } }, now), true);
  assert.equal(answerReady(has(/weekend of January 1/), { cinema: [{ at: Date.parse('2027-01-03'), film: 'Other' }] }, now), false);
  assert.deepEqual([dates(now).soon, dates(now).far].map(t => ymd(t)), ['2027-01-31', '2027-03-31']); assert.equal(ymd(dates(Date.parse('2027-01-05')).soon), '2027-01-31');
});
test('the best forty are varied', () => {
  const x = (kind, i, key = {}, c = 'Sport') => ({ id: `${kind}${i}`, kind, c, p: 50, close: now + DAY, by: now + 2 * DAY, key }), list = [];
  for (let i = 0; i < 60; i++) list.push(x('game', i, { league: 'nba', day: '2026-12-25' }), x('above', i, { s: 'BTC', from: 0 }, 'Crypto'), x('temp', i, { city: 'Lagos' }, 'World'), x('news', i, { form: 'attack', slots: { a: 'A' + i, b: 'B' } }, 'World'), x('news', 'same' + i, { form: 'peace_deal', slots: { a: 'United States', b: 'Iran' } }, 'World'));
  const got = pick(list, new Map(list.map((y, i) => [y.id, 1000 - i]))), n = f => got.filter(f).length; assert.equal(got.length, 40); assert.equal(new Set(got.map(y => y.id)).size, 40);
  assert.ok(n(y => y.kind === 'temp') <= 1 && n(y => y.key.s === 'BTC') <= 3 && n(y => y.id.startsWith('newssame')) <= 2, 'one thing fills the list');
});
test('page source becomes plain words', () => assert.equal(words("''[[The Odyssey (2026 film)|The Odyssey]]''<ref>x</ref> {{small|a}} wins").trim(), 'The Odyssey a wins'));

// ---- the yardstick
const event = x => ({ s: 'x', tags: [], teams: [], m: [], v24: 10, end: '2026-12-26T00:00:00Z', d: '', ...x });
test('teams are matched under different names, and the nearest game wins', () => {
  assert.equal(alike('Tottenham Hotspur FC', 'Tottenham'), 1); assert.ok(alike('Manchester City FC', 'Manchester United') < 1); assert.equal(alike('FC Internazionale Milano', 'Inter Milan'), 1);
  const two = [game('nhl', '2026-12-20T00:00:00Z', 'Winnipeg Jets', 'Dallas Stars', [4, 2]), game('nhl', '2026-12-20T22:00:00Z', 'Winnipeg Jets', 'Dallas Stars', [3, 5])];
  assert.equal(sameGame(event({ s: 'nhl-dal-wpg-2026-12-20', teams: ['Dallas Stars', 'Winnipeg Jets'], start: '2026-12-20T22:00:00Z' }), two), two[1]);
  const e = event({ s: 'nhl-dal-wpg-2026-12-20', teams: ['Dallas Stars', 'Winnipeg Jets'], start: '2026-12-20T22:00:00Z' }), done = finishedMarket(e, { q: 'Stars vs. Jets', o: '["Stars","Jets"]', p: '["1","0"]', closed: true, type: 'moneyline' }, two); assert.equal(done.yes, true); assert.equal(done.own, true);
});
test('their prices, weather and bank events are understood', () => {
  assert.equal(topic(event({ t: 'Bitcoin above ___ on December 24?', end: '2026-12-24T17:00:00Z' }), []).id, 'above BTC 2026-12-24');
  assert.equal(topic(event({ t: 'Highest temperature in Milan on December 24?', d: 'at Malpensa Intl Airport (LIMC) on' }), []).id, 'temp LIMC 2026-12-24');
  assert.equal(topic(event({ t: 'Fed Decision in January?' }), []).id, 'bank Fed 0'); assert.equal(topic(event({ t: 'Will it snow?' }), []), null);
  const x = finishedMarket(event({ t: 'Bitcoin above ___ on December 22, 7AM ET?', end: '2026-12-22T12:00:00Z' }), { q: 'Bitcoin above 47,400 on December 22, 7AM ET?', o: '["Yes","No"]', p: '["0","1"]', closed: true }, []); assert.equal(x.price.at, Date.parse('2026-12-22T12:00:00Z')); assert.equal(x.test(47000), x.yes);
});
test('coverage counts only the same thing', () => {
  const lead = Q.leaderQuestions({ leaders: [{ country: 'Russia', title: 'President', name: 'Vladimir Putin' }] }, now)[0]; assert.match(Q.leaderQuestions({ leaders: [{ country: 'Cuba', title: 'First Secretary of the Communist Party', name: 'Miguel Díaz-Canel' }], stories: [{ topic: 'Cuba', text: 'Díaz-Canel of Cuba speaks', desk: 'Politics' }] }, now)[0].q, /^Will Miguel Díaz-Canel still be Cuba's leader on /); assert.ok(named(event({ t: 'Putin out as President of Russia by...?' }), lead)); assert.ok(!named(event({ t: 'Where will Zelenskyy and Putin meet next?' }), lead));
  const c = coverage([event({ t: 'Putin out as President of Russia by...?' }), event({ t: 'Presidential Election Winner 2028', end: '2028-11-07T00:00:00Z' }), event({ t: 'Will it snow?' })], [lead], [], now); assert.deepEqual(c.map(x => x.state), ['same', 'far', 'missed']);
});
test('our news shapes are matched to the same story elsewhere', () => {
  const q = f => form(f).question, same = (t, f) => sameStory(t, q(f)), us = { a: 'US', b: 'Cuba' };
  assert.ok(same('US military action against Cuba by...?', { form: 'attack', ...us }) && same('Will the U.S. invade Cuba in 2026?', { form: 'troops', ...us }) && same('US-Iran effective ceasefire continues through...?', { form: 'ceasefire_ends', a: 'US', b: 'Iran' }) && same('US-Iran Final Nuclear Deal by…?', { form: 'peace_deal', a: 'US', b: 'Iran' }));
  assert.ok(!same('Israel x Iran ceasefire continues through...?', { form: 'ceasefire_ends', a: 'US', b: 'Iran' }) && !same('Highest temperature in Havana', { form: 'attack', ...us }));
  const n = (t, kind, key) => named(event({ t }), { kind, key }); assert.ok(n('Pro Football: 2027 Champion', 'bowl', { team: 'Buffalo Bills' }) && !n('Pro Football: 2027 AFC Champion', 'bowl', {}) && n('Which company has best AI model end of 2026?', 'arena', {}) && !n('Best Chinese AI Company end of December?', 'arena', {}) && n("2027 Men's Australian Open Winner", 'slam', { event: 'Australian Open', sex: "men's" }) && !n("2027 Women's Australian Open Winner", 'slam', { event: 'Australian Open', sex: "men's" }));
});
test('a short list is measured against a perfect one', () => {
  const list = ['a', 'b', 'c'].map(id => ({ id })), found = [{ e: { v24: 60 }, ids: ['a'] }, { e: { v24: 30 }, ids: ['a', 'b'] }, { e: { v24: 10 }, ids: ['c'] }], r = caught(found, [list[1]], 200, ['a', 'b', 'c']);
  assert.equal(r.mine, 0.15); assert.equal(r.best, 0.45); assert.equal(r.all, 0.5); assert.ok(r.blind > 0.1 && r.blind < 0.4);
  const g = game('nba', '2026-12-24T03:00:00Z', 'Boston Celtics', 'Miami Heat'), x = Q.gameQuestions([g], now)[0]; assert.deepEqual(matches([event({ s: 'nba-mia-bos-2026-12-23', teams: ['Miami Heat', 'Boston Celtics'], start: '2026-12-24T03:00:00Z' })], [x], [g])[0]?.ids, [x.id]);
});
test('dates read the way people write them', () => assert.equal(date(Date.parse('2027-01-01T02:00:00Z'), 'America/New_York'), 'December 31, 2026'));
