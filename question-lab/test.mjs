// node --test test.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { objects } from './ai.mjs';
import { problems, unique } from './check.mjs';
import { alike, alikeText, coverage, finishedMarket, named, sameGame, topic } from './compare.mjs';
import { DAY, HOUR, date, midnight, ymd } from './lib.mjs';
import { awardQuestions, electionQuestions, filmQuestions } from './lists.mjs';
import { words } from './news.mjs';
import * as Q from './questions.mjs';
import { LEAGUES } from './sources.mjs';
import { biggest, strangers, tidy } from './write.mjs';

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
test('the rules catch what an AI gets wrong', () => {
  const x = q => ({ id: 'n', kind: 'news', c: 'World', q, close: now + 5 * DAY, by: now + 60 * DAY, s: 'reuters.com: Reports of a signed deal', p: 40, key: {} });
  fine(x('Will Saudi Arabia and the Houthis sign a peace deal by March 23, 2027?'));
  for (const q of ['Will Bitcoin be worth more than $150,000 on March 23, 2027?', 'Will the 2027 African Games take place in Cairo by February 7, 2027?', 'Will the Vancouver Whitecaps win another trophy by March 23, 2027?', 'Will the UK economy get better soon?']) assert.ok(problems(x(q), now).length, q);
});
test('an AI may only name a website that is known, or the one its story came from', () => {
  const x = (q, s, fact = '') => ({ id: 'n', kind: 'news', c: 'Sport', q, close: now + 5 * DAY, by: now + 60 * DAY, s, p: 40, key: { fact } }), said = y => problems(y, now).join(' ');
  assert.match(said(x('Will Egypt win the most gold medals at the 2027 African Games by February 7, 2027?', 'cafonline.com: Final medal table')), /may not be the right one/);
  fine(x('Will the city council of Newcastle approve the new stadium by March 1, 2027?', 'chroniclelive.co.uk: Council vote on the stadium', 'Headline: Stadium vote set for spring (chroniclelive.co.uk)')); fine(x('Will the US Senate pass the chip export bill by March 1, 2027?', 'congress.gov: Status of the chip export bill'));
  assert.match(said(x('Will the US Federal Reserve raise interest rates in January 2027?', 'bloomberg.com: Rate decision')), /own questions/);
  assert.match(said(x('Will the winner of the 2027 World Darts Championship be announced by January 3, 2027?', 'pdc.tv: Winner')), /something planned/);
  for (const q of ['Will the government of Malaysia survive until February 1, 2027?', 'Will more Bangladeshi banks suspend digital services by February 20, 2027?', 'Will Pakistan and Afghanistan reach a border agreement by March 1, 2027?', 'Will the cabinet of Malaysia collapse by January 31, 2027?']) assert.match(said(x(q, 'reuters.com: Reports about it')), /vague/i, q);
  fine(x('Will Norway win more gold medals than Germany by February 21, 2027?', 'olympics.com: Final medal table'));
});
test('an AI may not add names from memory, repeat our leaders or ask about next summer', () => {
  const facts = ['People are reading about 2027 PDC World Darts Championship: an ongoing darts tournament in London', 'Coming up on 2027-02-21: February 21 – The 2027 NBA All-Star Game will be played at Mortgage Matchup Center in Phoenix, Arizona', '2026-12-22: Serbian authorities detain Belgrade mayor Aleksandar Šapić (apnews.com)'];
  assert.deepEqual(strangers('Will Luke Pacquette win the 2027 PDC World Darts Championship by January 3, 2027?', facts), ['Luke', 'Pacquette']); assert.deepEqual(strangers('Will the Phoenix Suns win the 2027 NBA All-Star Game on February 21, 2027?', facts), ['Suns']);
  assert.deepEqual(strangers('Will Aleksandar Sapic be charged in Belgrade by February 15, 2027?', facts), []); assert.deepEqual(strangers('Will the US Senate vote on the PDC by March 1, 2027?', facts), []); assert.deepEqual(strangers('Will Serbia and Russia sign a gas deal by March 1, 2027?', facts), []);
  const x = (q, more = {}) => ({ id: 'n', kind: 'news', c: 'World', q, close: now + 5 * DAY, by: now + 60 * DAY, s: 'reuters.com: Reports about it', p: 40, key: {}, ...more }), said = y => problems(y, now).join(' ');
  assert.match(said(x('Will Gadi Eisenkot remain the Prime Minister of Israel on January 20, 2027?')), /own questions/); assert.match(said(x('Will Anthropic open an office in Lagos by June 30, 2027?', { by: Date.parse('2027-07-02') })), /Too far away/); assert.match(said(x('Will Luke Pacquette win the darts by January 13, 2027?', { key: { strange: ['Pacquette'] } })), /never read about: Pacquette/);
});
test('repeats are left out', () => { const x = q => ({ id: q, kind: 'news', q }); const [keep, rest] = unique([x('Will the United Nations appoint a caretaker secretary general by March 1, 2027?'), x('Will the UN name a new caretaker secretary general by March 15, 2027?'), x('Will Egypt win the most gold medals at the 2027 African Games?')], alikeText); assert.equal(keep.length, 2); assert.equal(rest.length, 1); });
test('what the AI writes is tidied up', () => {
  assert.deepEqual(objects('Sure!\n{"q":"Will {x} win?","n":1}\n{"n":2,"known":false} {broken').map(o => o.n), [1, 2]);
  const t = tidy({ q: 'Will the Rafah crossing remain closed by February 15, 2027?', type: 'until', date: '2027-02-15', site: 'https://www.reuters.com/world', look: 'Whether the Rafah crossing is closed', chance: 60, fact: 1 }, { name: 'Politics', facts: ['2026-12-20: Egypt says the Rafah crossing stays shut (reuters.com)'] }, now); assert.match(t.q, / on February 15, 2027\?$/); assert.equal(t.s, 'reuters.com: Whether the Rafah crossing is closed'); fine(t);
  assert.deepEqual(biggest([{ topic: '2026 Iran war / Strait' }, { topic: '2026 Iran war' }, { topic: 'Other thing' }]), [['2026 Iran war', 2]]);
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
  const lead = Q.leaderQuestions({ leaders: [{ country: 'Russia', title: 'President', name: 'Vladimir Putin' }] }, now)[0]; assert.ok(named(event({ t: 'Putin out as President of Russia by...?' }), lead)); assert.ok(!named(event({ t: 'Where will Zelenskyy and Putin meet next?' }), lead));
  const c = coverage([event({ t: 'Putin out as President of Russia by...?' }), event({ t: 'Presidential Election Winner 2028', end: '2028-11-07T00:00:00Z' }), event({ t: 'Will it snow?' })], [lead], [], now); assert.deepEqual(c.map(x => x.state), ['same', 'far', 'missed']);
});
test('dates read the way people write them', () => assert.equal(date(Date.parse('2027-01-01T02:00:00Z'), 'America/New_York'), 'December 31, 2026'));
