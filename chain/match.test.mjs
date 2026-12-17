import assert from 'node:assert/strict';
import test from 'node:test';
import { suggest } from '../docs/match.js';

const now = Date.parse('2026-12-17T12:00:00Z') / 1000;
const m = (id, question, o) => ({ id, question, outcomes: '["Yes","No"]', outcomePrices: '["0.3","0.7"]', active: true, closed: false, acceptingOrders: true, endDate: '2027-01-30T00:00:00Z', ...o });
const result = (...markets) => ({ events: [{ title: 'What price will Bitcoin hit in January?', markets }] });

test('finds the same question first, however the number is written', () => {
  const got = suggest(result(m('1', 'Will Bitcoin reach $80,000 in January?'), m('2', 'Will Bitcoin reach $100,000 in January?')), 'will bitcoin reach $100k in January?', now);
  assert.equal(got[0].pm, '2'); assert.ok(got[0].exact && !got[0].differs);
  assert.ok(!got[1].exact && got[1].differs, 'a different price is flagged');
});
test('flags a different date, direction or "not"', () => {
  const flagged = (a, b) => suggest(result(m('1', a)), b, now)[0].differs;
  assert.ok(flagged('Will Bitcoin reach $90,000 in January?', 'Will Bitcoin reach $90,000 in February?'));
  assert.ok(flagged('Will Bitcoin dip to $90,000 in January?', 'Will Bitcoin reach $90,000 in January?'));
  assert.ok(flagged('Will Bitcoin reach $90,000 in January?', 'Will Bitcoin not reach $90,000 in January?'));
});
test('never calls a different question exact', () => {
  for (const q of ['Will Bitcoin reach $90,000 in January 2028?', 'Will Bitcoin reach $9,000 in January?', 'Will Bitcoin reach $90.5k in January?']) assert.equal(suggest(result(m('1', 'Will Bitcoin reach $90,000 in January?')), q, now)[0]?.exact || false, false);
});
test('skips questions that are closed, decided, unrelated, not YES/NO or not allowed', () => {
  const q = 'Will Bitcoin reach $90,000 in January?', none = (o, extra) => assert.equal(suggest(result(m('1', o.question || q, o)), q, now, extra).length, 0);
  none({ closed: true }); none({ acceptingOrders: false }); none({ outcomePrices: '["0.99","0.01"]' }); none({ outcomes: '["Up","Down"]' });
  none({ endDate: '2026-12-17T12:10:00Z' }); none({}, { allowed: () => false }); none({}, { from: 60 * 86400 });
  assert.equal(suggest({ events: [{ title: 'Cup', markets: [m('1', 'Will Rovers win the cup?')] }] }, q, now).length, 0);
  assert.deepEqual(suggest(null, q, now), []); assert.deepEqual(suggest({ events: null }, '???', now), []);
});
