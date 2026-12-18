import assert from 'node:assert/strict';
import test from 'node:test';
import { deadline, pitchProblem, site } from '../docs/pitch.js';

const now = Date.UTC(2026, 11, 18, 11) / 1000, day = 86400, at = (y, m, d) => Date.UTC(y, m - 1, d + 1) / 1000;
const good = { q: "Will Lamine Yamal start Barcelona's first La Liga match of January 2027?", where: 'laliga.com', look: 'match report, starting line-up', close: now + 14 * day, now };
const problem = change => pitchProblem({ ...good, ...change });

test('finds the date in a question', () => {
  for (const [q, want] of [
    ['Will it rain on 2027-01-05?', at(2027, 1, 5)], ['Will it rain by January 5, 2027?', at(2027, 1, 5)], ['Will it rain on 5th January?', at(2027, 1, 5)],
    ['Will it rain on December 20?', at(2026, 12, 20)], ['Will it rain in January 2027?', at(2027, 1, 31)], ['Will it rain in 2027?', at(2027, 12, 31)],
    ['Will it rain by Feb 3?', at(2027, 2, 3)], ['Will rates that may rise be cut?', null], ['Will it rain by 31 May 2027?', at(2027, 5, 31)],
  ]) assert.equal(deadline(q, now), want, q);
});
test('reads a site from a link', () => {
  assert.equal(site('https://www.LaLiga.com/en-GB/match?x=1'), 'laliga.com');
  for (const bad of ['Official source', 'laliga', '', 'the news.']) assert.equal(site(bad), null, bad);
});
test('accepts a clear pitch and explains a weak one', () => {
  assert.equal(problem({}), null);
  assert.match(problem({ q: 'Will lamine yamal play a match this year?' }), /"this year" isn't exact/);
  assert.match(problem({ q: 'Will Lamine Yamal play a match?' }), /Add a date/);
  assert.match(problem({ q: 'Will Lamine Yamal play by December 31, 2026?' }), /close after the date/);
  assert.match(problem({ q: 'Will Lamine Yamal play by March 1, 2026?' }), /has passed/);
  assert.match(problem({ q: 'Will Yamal be the best player of January 2027?' }), /disagree about "best"/);
  assert.equal(problem({ q: 'Will Dune win Best Picture in March 2027?' }), null);
  assert.match(problem({ where: 'Official source' }), /Enter the website/);
  assert.match(problem({ where: 'google.com' }), /can't decide/);
  assert.match(problem({ where: 'x.com' }), /can't decide/);
  assert.equal(problem({ where: 'netflix.com' }), null);
  assert.match(problem({ look: 'result' }), /what to look for/);
});
