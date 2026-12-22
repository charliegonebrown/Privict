import assert from 'node:assert/strict';
import test from 'node:test';
import { DAY } from '../docs/starknet.js';
import { groupReady, startingStake } from './updater.mjs';

test('starting stakes follow the odds, with something on each side', () => {
  assert.deepEqual(startingStake(77, 20n), [15n, 5n]);
  assert.deepEqual(startingStake(50, 10n), [5n, 5n]);
  assert.deepEqual(startingStake(1, 20n), [1n, 19n]);
  assert.deepEqual(startingStake(99, 20n), [19n, 1n]);
  assert.deepEqual(startingStake(50, 2n), [1n, 1n]);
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
