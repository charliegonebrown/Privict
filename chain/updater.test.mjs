import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY } from '../docs/starknet.js';
import { groupReady, picksOpen, startingStake } from './updater.mjs';

test('starting stakes follow the odds, with something on each side', () => {
  assert.deepEqual(startingStake(77, 20n), [15n, 5n]);
  assert.deepEqual(startingStake(50, 10n), [5n, 5n]);
  assert.deepEqual(startingStake(1, 20n), [1n, 19n]);
  assert.deepEqual(startingStake(99, 20n), [19n, 1n]);
  assert.deepEqual(startingStake(50, 2n), [1n, 1n]);
});
test('sealed picks open once betting has ended, and only while they still count', () => {
  const g = { status: 'open', secret: true, close: 1000, judgedAt: 0, opened: 1, members: 3 };
  assert.equal(picksOpen(g, null, 999), false); assert.equal(picksOpen(g, null, 1000), true);
  assert.equal(picksOpen(g, { status: 'open', close: 900 }, 950), true, 'the market stopped early'); assert.equal(picksOpen(g, { status: 'proposed', close: 1000 }, 500), true, 'its result is in');
  assert.equal(picksOpen({ ...g, secret: false }, null, 2000), false); assert.equal(picksOpen({ ...g, opened: 3 }, null, 2000), false); assert.equal(picksOpen({ ...g, status: 'refunded' }, null, 2000), false);
  assert.equal(picksOpen({ ...g, status: 'judged', judgedAt: 2000 }, null, 2000 + 3 * DAY - 1), true); assert.equal(picksOpen({ ...g, status: 'judged', judgedAt: 2000 }, null, 2000 + 3 * DAY), false, 'too late');
});
test('groups are paid as soon as nothing can change', () => {
  const g = { status: 'judged', marketId: 0, judgedAt: 1000, opened: 3, members: 3 };
  assert.equal(groupReady({ ...g, status: 'open' }, 1e9), false);
  assert.equal(groupReady({ ...g, status: 'refunded' }, 1000), true);
  assert.equal(groupReady(g, 1000 + DAY - 1), false, 'members can still dispute the judge');
  assert.equal(groupReady(g, 1000 + DAY), true);
  assert.equal(groupReady({ ...g, marketId: 5 }, 1000), true, 'a market has already had its dispute time');
  assert.equal(groupReady({ ...g, marketId: 5, opened: 2 }, 1000 + 2 * DAY), false, 'a winner may still open their pick');
  assert.equal(groupReady({ ...g, marketId: 5, opened: 2 }, 1000 + 3 * DAY), true);
});
