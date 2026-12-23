import assert from 'node:assert/strict';
import test from 'node:test';
import { CallData, byteArray, ec, hash, shortString as short } from 'starknet';
import { DAY, SELECTORS, STRK, hex, isFinal, payout, pickSalt, seal, share, shortString, text, tx, winnings } from '../docs/starknet.js';

test('selectors match starknet.js', () => {
  for (const [name, value] of Object.entries(SELECTORS)) assert.equal(hex(hash.getSelectorFromName(name)), hex(value), name);
});
test('text encodes like starknet.js', () => {
  for (const s of ['Short', 'x'.repeat(31), 'Will this much longer question cross the word limit?'])
    assert.deepEqual(text(s).map(BigInt), CallData.compile([byteArray.byteArrayFromString(s)]).map(BigInt), s);
  assert.equal(hex(short.encodeShortString('Sport')), shortString('Sport'));
});
test('sealed pick matches the contract test', async () => {
  const salt = 0x1234567890abcdef1234567890abcdef1234567890abcdef1234567890abcdefn;
  assert.equal(await seal('0x123', true, salt), 0x5df70bfe96c39c03abbb9dc935760948ef3503a9a26be8d72f4348a754b3c7d8n);
});
test('an account and the updater reach the same salt, and it differs for each group and person', async () => {
  const [one, two, updater] = ['11', '22', '33'].map(x => '0x' + ec.starkCurve.grindKey(x.repeat(32))), pub = ec.starkCurve.getStarkKey;
  const mine = await pickSalt(ec, one, pub(updater), '0x5');
  assert.equal(mine, await pickSalt(ec, updater, pub(one), '0x5'), 'both sides agree');
  const others = await Promise.all([pickSalt(ec, one, pub(updater), '0x6'), pickSalt(ec, two, pub(updater), '0x5'), pickSalt(ec, two, pub(one), '0x5')]);
  assert.equal(new Set([mine, ...others]).size, 4, 'nobody else gets it, and neither does another group');
  assert.ok(mine < 1n << 256n);
});
test('payout takes 2%, but never from the winners', () => {
  assert.equal(payout({ yes: 9000n, no: 100n }, true, 1000n), 1000n);
  assert.equal(payout({ yes: 500n, no: 5000n }, true, 1000n), 4246n);
  assert.equal(payout({ yes: 0n, no: 0n }, true, 1000n), 1000n);
});

test('control is only handed over where it is still needed', () => {
  const c = { market: '0x1', pitches: '0x2' }, me = '0xa', admin = '0xb', to = calls => calls.map(x => x.contract_address);
  assert.deepEqual(to(tx.inviteAdmin(c, admin, { owner: me, invited: '0x0', pitchOwner: me, pitchInvited: '0x0' }, me)), ['0x1', '0x2']);
  assert.deepEqual(to(tx.inviteAdmin(c, admin, { owner: me, invited: '0x0', pitchOwner: admin, pitchInvited: '0x0' }, me)), ['0x1']);
  assert.deepEqual(to(tx.inviteAdmin(c, admin, { owner: me, invited: admin, pitchOwner: admin, pitchInvited: '0x0' }, me)), []);
  assert.deepEqual(to(tx.becomeAdmin(c, { invited: admin, pitchInvited: '0x0' }, admin)), ['0x1']);
});
test('winnings follow the same rules as the contract', () => {
  const m = { status: 'settled', outcome: true, yes: 1500n, no: 5000n, bond: 0n, bondReturned: false };
  assert.equal(winnings(m, { yes: 1000n, no: 0n }), 4246n);
  assert.equal(winnings({ ...m, bond: 600n }, { yes: 1000n, no: 0n }), 4646n, 'a lost deposit is shared between the winners');
  assert.equal(winnings(m, { yes: 0n, no: 5000n }), 0n);
  assert.equal(winnings({ ...m, status: 'cancelled' }, { yes: 3n, no: 4n }), 7n);
});
test('odds after a bet', () => {
  assert.equal(share({ yes: 15n, no: 5n }), 75);
  assert.equal(share({ yes: 15n, no: 5n }, false, 10n), 50);
  assert.equal(share({ yes: 0n, no: 0n, guide: 33 }), 33);
  assert.ok(isFinal({ status: 'settled', paid: 3, bets: 3 }) && !isFinal({ status: 'settled', paid: 2, bets: 3 }) && !isFinal({ status: 'open', paid: 0, bets: 0 }));
});
test('several bets need one approval for the total', () => {
  const calls = tx.bets({ token: '0x1', market: '0x2' }, [[1, true, 3n * STRK], [2, false, 4n * STRK]]);
  assert.deepEqual(calls.map(c => c.entry_point), ['approve', 'bet', 'bet']); assert.equal(BigInt(calls[0].calldata[1]), 7n * STRK);
});
test('a group never sends a side together with a sealed pick, or a judge together with a market', () => {
  const c = { token: '0x1', groups: '0x2' }, base = { name: 'Crew', q: 'Will it rain?', judge: '0x9', stake: STRK, close: 5, judgeBy: 5 + DAY, inviteKey: '0x3', yes: true }, args = g => tx.createGroup(c, g)[1].calldata.slice(text('Crew').length);
  const sealed = args({ ...base, sealed: 7n }), market = args({ ...base, marketId: 4 });
  assert.deepEqual(sealed.slice(-3).map(BigInt), [0n, 7n, 0n], 'no side, only the seal');
  assert.deepEqual(market.slice(0, 5).map(BigInt), [0n, 0n, 0n, 0n, 4n], 'no question and no judge, only the market'); assert.deepEqual(market.slice(-3).map(BigInt), [1n, 0n, 0n]);
  assert.equal(BigInt(tx.joinGroup(c, 1, { stake: STRK, yes: true, sealed: 9n })[1].calldata[1]), 0n);
});
