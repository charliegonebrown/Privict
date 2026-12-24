// Is a question good enough to bet on? The first rules are the ones Privict already uses for pitches.
import { pitchProblem } from '../docs/pitch.js';
import { BLOCKED_WORDS } from '../chain/polymarket.mjs';
import { DAY, HOUR, plain } from './lib.mjs';
import { country } from './names.mjs';

/** Returns what is wrong with a question in plain words, or an empty list. */
export function problems(x, now) {
  const out = [], [where = '', look = ''] = x.s.split(/:\s*/);
  // The date in a game or weather question is the date in that place, which can end after midnight in London.
  const end = x.key?.day ? Math.min(x.close, Date.parse(x.key.day + 'T20:00:00Z')) : x.close;
  // For the same reason that date hasn't passed yet while an evening game in Los Angeles is still to come.
  const rule = pitchProblem({ q: x.q, where, look, close: end / 1000, now: (x.key?.day ? Math.min(now, end - HOUR) : now) / 1000 });
  if (rule) out.push(rule);
  if (new TextEncoder().encode(x.q).length > 140) out.push('Too long for the contract.');
  if (BLOCKED_WORDS.test(x.q)) out.push('About a topic Privict never lists.');
  if (/\b(?:vacant|undefined|null|NaN|TBD|TBA|unknown)\b|[[\]{}|]| {2}/i.test(x.q)) out.push('Something is missing in it.');
  if (!(x.close > now + HOUR)) out.push('Betting would end too soon.');
  if (x.close > now + 120 * DAY || (x.kind === 'news' && x.by > now + 122 * DAY)) out.push('Too far away.');
  if (!(x.by >= x.close)) out.push('The answer would be known before betting ends.');
  if (!(x.p >= 5 && x.p <= 95) || (x.kind === 'news' && (x.p > 88 || x.p < 10))) out.push('Almost certain already.');
  return out;
}
const FILLER = /^(?:a|an|the|of|on|for|and|in|to|bill|act|law|new)$/, words = v => plain(v).split(' ').filter(w => !FILLER.test(w));
/** Two news questions ask the same thing when one says a name a bit longer than the other: "Modexus" and "Modexus Solutions", or "Epstein files bill" and "bill on the Epstein files". Sudan is not South Sudan. */
export function twin(a, b) {
  if (a.kind !== 'news' || b.kind !== 'news' || !a.key?.slots || a.key.form !== b.key?.form) return false;
  const same = (x, y) => { if (country(x) && country(y)) return country(x) === country(y); const [p, q] = [words(x), words(y)]; return p.length > 0 && q.length > 0 && (p.every(w => q.includes(w)) || q.every(w => p.includes(w))); };
  // One person has one job in danger, whatever it is called: "Democratic Leader" and "leader of the Democrats".
  if (a.key.form === 'keeps_job') return same(a.key.slots.a, b.key.slots.a);
  return Object.keys(a.key.slots).every(k => same(a.key.slots[k], b.key.slots[k]));
}
/** Leaves out questions that were made twice. Returns [the ones to keep, the repeats]. */
export function unique(list) { const seen = new Set(), keep = [], repeats = []; for (const x of list) { (seen.has(x.id) || (x.kind === 'news' && keep.some(y => twin(x, y))) ? repeats : keep).push(x); seen.add(x.id); } return [keep, repeats]; }
