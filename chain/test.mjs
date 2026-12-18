import assert from 'node:assert/strict';
import test from 'node:test';
import { CallData, byteArray, hash, shortString as short } from 'starknet';
import { SELECTORS, hex, payout, seal, shortString, text } from '../docs/starknet.js';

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
