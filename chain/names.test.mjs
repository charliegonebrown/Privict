import assert from 'node:assert/strict';
import test from 'node:test';
import { forCode, forName, lock, nameProblem, tidy, unlock } from '../docs/names.js';

const CODE = 'aBcDeFgH2345', ADE = '0x4fa', BOLA = '0x9c2e';

test('a name opens with the invite code, and with nothing else', async () => {
  for (const name of ['Ade', 'Adébáyọ̀', '李小龍', 'Zoë 🎉', 'x'.repeat(26)]) {
    const locked = await lock(name, forName(CODE, ADE));
    assert.ok(locked > 0n && locked < 1n << 256n);
    assert.equal(await unlock(locked, forName(CODE, ADE)), name);
    assert.equal(await unlock(locked, forName('aBcDeFgH2346', ADE)), '', 'one letter off');
    assert.equal(await unlock(locked, forName(CODE, BOLA)), '', "someone else's place");
  }
  assert.equal(await unlock(0n, forName(CODE, ADE)), '', 'nobody has saved a name yet');
});
test('the same name never looks the same twice, and says nothing about its length', async () => {
  const all = await Promise.all(Array.from({ length: 20 }, () => lock('Ade', forName(CODE, ADE))));
  assert.equal(new Set(all).size, 20);
  const long = await lock('x'.repeat(26), forName(CODE, ADE)); assert.ok(long.toString(16).length >= 60 && all.every(x => x.toString(16).length >= 60));
});
test('the owner keeps a copy of the invite code that only their key opens', async () => {
  const copy = await lock(CODE, forCode('0x1234', '0x55'));
  assert.equal(await unlock(copy, forCode('0x1234', '0x55')), CODE);
  assert.equal(await unlock(copy, forCode('0x1235', '0x55')), ''); assert.equal(await unlock(copy, forCode('0x1234', '0x56')), '');
});
test('names are tidied, and nobody can pose as Privict or as you', () => {
  assert.equal(tidy('  Big \n  Ade\u202e\u200b '), 'Big Ade');
  assert.equal(tidy('\u0000\u200d'), '');
  assert.ok(nameProblem('Privict') && nameProblem('YOU') && nameProblem('x'.repeat(27)) && nameProblem('李'.repeat(9)));
  assert.equal(nameProblem('Judge Judy') || nameProblem('Ade') || nameProblem(''), '');
});
test('a name that is too long is refused before it is sent', async () => { await assert.rejects(lock('x'.repeat(27), 'a'), /shorter/); });
