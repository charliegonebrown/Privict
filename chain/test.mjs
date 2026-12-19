import assert from 'node:assert/strict';
import test from 'node:test';
import { CallData, byteArray, hash, shortString as short } from 'starknet';
import { SELECTORS, hex, payout, seal, shortString, text, tx } from '../docs/starknet.js';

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
