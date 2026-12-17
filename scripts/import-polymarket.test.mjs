import assert from 'node:assert/strict';
import test from 'node:test';
import { closeTime, pick, similar, status } from './import-polymarket.mjs';

const now = Date.parse('2026-12-17T12:00:00Z');
const market = o => ({ id: '1', question: 'Will Team A win the final?', outcomes: '["Yes","No"]', outcomePrices: '["0.6","0.4"]', active: true, closed: false, acceptingOrders: true, endDate: '2026-12-25T00:00:00Z', volumeNum: 10, ...o });
const event = (markets, o) => ({ slug: 'final', title: 'Final', tags: [{ slug: 'sports' }], markets, ...o });

test('keeps a balanced YES/NO market', () => {
  const [m] = pick([event([market()])], 'Sport', now);
  assert.equal(m.p, 60);
  assert.equal(m.url, 'https://polymarket.com/event/final');
});
test('takes only the most traded market of an event', () => {
  const got = pick([event([market(), market({ id: '2', volumeNum: 99 })])], 'Sport', now);
  assert.deepEqual(got.map(m => m.id), ['2']);
});
test('skips team-name outcomes, lopsided odds and markets about to close', () => {
  const bad = [{ outcomes: '["A","B"]' }, { outcomePrices: '["0.99","0.01"]' }, { endDate: '2026-12-17T13:00:00Z' }, { acceptingOrders: false }];
  assert.equal(pick(bad.map(o => event([market(o)])), 'Sport', now).length, 0);
});
test('sorts court cases into Crime', () => {
  const e = [event([market({ question: 'Will the founder be convicted of fraud?' })])];
  assert.equal(pick(e, 'Crime', now).length, 1);
  assert.equal(pick(e, 'Tech', now).length, 0);
  assert.equal(pick([event([market()])], 'Crime', now).length, 0);
});
test('allows elections in Politics', () => {
  assert.equal(pick([event([market({ question: 'Will Party A win the most seats?' })], { tags: [{ slug: 'politics' }] })], 'Politics', now).length, 1);
});
test('lists conflicts in World and murder trials in Crime', () => {
  const q = (question, c) => pick([event([market({ question })])], c, now).length;
  assert.equal(q('Will Country A and Country B agree a ceasefire?', 'World'), 1);
  assert.equal(q('Will the suspect be convicted of murder?', 'Crime'), 1);
  assert.equal(q('Will Person A be federally charged by March?', 'Crime'), 1);
});
test('never lists harm to people or their private lives', () => {
  const bad = ['Will Person A die this year?', 'Will Person A be assassinated?', 'Will over 100 people be killed?', 'Will Person A announce she is pregnant?'];
  for (const c of ['World', 'Politics', 'Crime', 'Gossip']) assert.equal(pick(bad.map(question => event([market({ question })])), c, now).length, 0);
});
test('skips claims about affairs and exact scores', () => {
  const bad = ['Will 4 affairs be reported by December 31?', 'Exact Score: Team A 5 - 0 Team B?'];
  assert.equal(pick(bad.map(question => event([market({ question })])), 'Sport', now).length, 0);
});
test('spots near-duplicate questions', () => {
  assert.ok(similar('Will Bitcoin dip to $40,000 in December?', 'Will Bitcoin dip to $40,000 by December 31, 2026?'));
  assert.ok(!similar('Will Bitcoin reach $50,000?', 'Will Ethereum dip to $1,200?'));
});
test('betting stops at kick-off', () => {
  assert.equal(closeTime(market({ gameStartTime: '2026-12-20 15:40:00+00' })), Date.parse('2026-12-20T15:40:00Z'));
});
test('reads results, refunds and locks', () => {
  const at = o => status(market(o), now + 1000, now);
  assert.deepEqual(at({ closed: true, outcomePrices: '["1","0"]' }), { st: 'done', r: 'yes' });
  assert.deepEqual(at({ closed: true, outcomePrices: '["0","1"]' }), { st: 'done', r: 'no' });
  assert.deepEqual(at({ closed: true, outcomePrices: '["0.5","0.5"]' }), { st: 'done', r: 'void' });
  assert.deepEqual(at({ outcomePrices: '["0.98","0.02"]' }), { st: 'locked' });
  assert.deepEqual(status(market(), now - 1, now), { st: 'locked' });
});
test('does not list court elections as Crime', () => {
  assert.equal(pick([event([market({ question: 'Will Judge B win the Supreme Court election?' })])], 'Crime', now).length, 0);
});
