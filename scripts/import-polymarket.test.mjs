import assert from 'node:assert/strict';
import test from 'node:test';
import { closeTime, pick, status } from './import-polymarket.mjs';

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
test('skips politics and harm', () => {
  assert.equal(pick([event([market()], { tags: [{ slug: 'us-politics' }] }), event([market({ question: 'Will the actor be arrested?' })])], 'Sport', now).length, 0);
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
