import assert from 'node:assert/strict';
import test from 'node:test';
import { clip, judge, verdict } from './decide.mjs';

const ok = { unknown: true, clear: true, source: true, timing: true, new: true, allowed: true };
const r = (change = {}, rest = {}) => ({ searched: true, why: 'Reason.', better: '', checks: { ...ok, ...change }, ...rest });

test('two clear reviews list a pitch, one is not enough', () => {
  assert.equal(verdict([r(), r()]).action, 'approve');
  assert.equal(verdict([r(), r({ source: false })]), null);
  assert.equal(verdict([r(), r({ source: false }), r()]).action, 'approve');
  assert.equal(verdict([r({ source: null }), r({ timing: null })]).action, 'approve', 'one unsure minor check is fine');
  assert.equal(verdict([r({ source: null, timing: null }), r()]), null);
  assert.equal(verdict([r({ clear: null }), r()]), null);
  assert.equal(verdict([r({}, { searched: false }), r({}, { searched: false })]), null, 'nothing is listed without pages');
});
test('a single warning about rules or a known answer stops a listing', () => {
  assert.equal(verdict([r(), r({ allowed: false }), r()]), null);
  assert.equal(verdict([r(), r({ unknown: false }), r()]), null);
});
test('rejects only when two agree on the same problem', () => {
  assert.equal(verdict([r({ clear: false }), r({ new: false })]), null);
  assert.deepEqual(verdict([r({ unknown: false }), r({ unknown: false })]), { action: 'reject', note: 'The answer is already known. Reason.' });
  assert.match(verdict([r({ clear: false }, { better: 'Will it?' }), r({ clear: false })]).note, /Try: Will it\?$/);
  assert.equal(verdict([r({ unknown: false }, { searched: false }), r({ unknown: false }, { searched: false })]), null);
});
test('notes fit on Starknet', () => { const s = clip('é'.repeat(300)); assert.equal(new TextEncoder().encode(s).length, 280); });
test('asks a third time, then passes it on', async () => {
  let n = 0;
  const p = { q: 'Will it?', s: 'a.com: b', c: 'World', close: 1800000000 }, reply = c => ({ found: [{ url: 'https://a.com/', title: 'A' }], text: JSON.stringify({ advice: 'fix', why: 'Hm.', checks: { ...ok, ...c }, better: '', pages: [] }) });
  const result = await judge(p, [], 1790000000, async () => reply([{ clear: false }, { source: false }, { new: false }][n++]));
  assert.equal(n, 3); assert.equal(result.action, 'refer');
});
