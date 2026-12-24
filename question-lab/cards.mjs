// Before a news question is asked, the AI fills in a card: how things stand today. It never sees the question itself, because a small AI likes to say yes.
// The rules below read the card and decide. Each `fits` returns nothing when the question makes sense, or the reason why it doesn't.
import { objects } from './ai.mjs';
import { plain } from './lib.mjs';
import { country, finder } from './names.mjs';

const no = v => /^no\b/.test(v), yes = v => /^yes\b/.test(v), unknown = v => !v || /unknown|not (?:known|announced|set)|^no(?:ne)?$|n a/.test(v);
const court = {
  same: 'court',
  ask: x => ({
    stage: `how far the court case against ${x.a} is: "no case", "investigated", "arrested", "charged", "on trial", "found guilty", "sentenced" or "case closed"`,
    held: `"yes" if ${x.a} is in jail or in custody today, "no" if not`,
    release: `"yes" if something that could free ${x.a} is coming up, like a bail request, a hearing, a deal or the end of the sentence, "no" if not`,
    about: `what ${x.a} is accused of: "money", "politics", "words", "traffic", "drugs", "violence", "sex" or "other"`,
  }),
};
const inCourt = fits => ({ ...court, fits: s => { if (/violence|sex/.test(s.about)) return `The case is about ${s.about}.`; const r = fits(s); return r === true ? null : r || `The case stands at "${s.stage}".`; } });
export const CARDS = {
  charged: inCourt(s => /investigated|arrested/.test(s.stage)), guilty: inCourt(s => /on trial/.test(s.stage)), sentenced: inCourt(s => /found guilty/.test(s.stage)),
  freed: inCourt(s => (!yes(s.held) ? 'Isn’t in jail.' : !yes(s.release) ? 'Nothing that could free them is coming up.' : !/closed/.test(s.stage))),
  returns: { ask: x => ({ lives: `the country ${x.a} is in today`, coming: `"yes" if ${x.a} plans to go back to ${x.b}, or if ${x.b} wants ${x.a} sent back, "no" if not`, back: `"yes" if ${x.a} is already back in ${x.b}, "no" if not` }), fits: (s, k) => (!no(s.back) || country(s.lives) === k.b ? 'Is already there.' : !yes(s.coming) ? 'Nobody says they are coming back.' : null) },
  keeps_job: { ask: x => ({ holds: `"yes" if ${x.a} is ${x.job} today, "no" if not`, danger: `"yes" if ${x.a} is under pressure, like a scandal, an investigation or calls to step down, "no" if not` }), fits: s => (!yes(s.holds) ? 'Doesn’t have that job.' : !yes(s.danger) ? 'Nobody says the job is in danger.' : null) },
  new_job: { ask: x => ({ chosen: `who has been chosen as the next ${x.job}, or "nobody yet"`, named: `"yes" if ${x.a} is named as one of the favourites for it, "no" if not` }), fits: s => (!/nobody/.test(s.chosen) ? 'Somebody has been chosen already.' : !yes(s.named) ? 'Isn’t one of the favourites.' : null) },
  job_filled: { ask: x => ({ holder: `who is ${x.job} today: "nobody", "someone temporary", "someone who is leaving" or "someone who stays"`, chosen: '"yes" if a permanent one has already been chosen, "no" if not. A caretaker is only temporary and does not count' }), fits: s => (!/nobody|temporary|leaving/.test(s.holder) ? 'Somebody has that job.' : !no(s.chosen) ? 'Somebody has been chosen already.' : null) },
  early_vote: { ask: x => ({ danger: `"yes" if the government of ${x.a} may fall soon, or an early election is being talked about, "no" if not`, called: `"yes" if an early election has already been called or was held in the last months, "no" if not` }), fits: s => (!no(s.called) ? 'It has been called already.' : !yes(s.danger) ? 'Nobody talks about one.' : null) },
  becomes_law: { ask: x => ({ stage: `where the ${x.thing} is today: "only an idea", "being voted on", "passed", "in force" or "rejected"` }), fits: s => (/voted on|passed/.test(s.stage) ? null : `It is "${s.stage}".`) },
  signs_bill: { ask: x => ({ stage: `where the ${x.thing} is today: "only an idea", "being voted on", "waiting for a signature", "signed" or "vetoed"` }), fits: s => (/waiting/.test(s.stage) ? null : `It is "${s.stage}".`) },
  comes_out: { ask: x => ({ maker: `"yes" if ${x.thing} is made by ${x.a}, "no" if not`, out: `"yes" if people can already buy, use or watch it somewhere, "no" if not`, day: 'the exact date it comes out if that has been announced, or "unknown"', soon: '"yes" if it is expected within the next three months, "no" if it is expected later or nobody says when' }), fits: s => (!yes(s.maker) ? 'Isn’t theirs.' : !no(s.out) ? 'Is out already.' : !unknown(s.day) ? 'The day is known already.' : !yes(s.soon) ? 'Nobody expects it that soon.' : null) },
  goes_public: { ask: x => ({ listed: `"yes" if shares of ${x.a} are already traded on a stock market, "no" if not`, plans: `"yes" if ${x.a} has announced a stock market listing, or if many expect one soon, "no" if not`, day: 'the date of its first day of trading, or "unknown"' }), fits: s => (!no(s.listed) ? 'Its shares are traded already.' : !yes(s.plans) ? 'Has no such plans.' : !unknown(s.day) ? 'The day is known already.' : null) },
  deal_closes: { ask: x => ({ stage: `how far the takeover of ${x.b} by ${x.a} is: "only talk", "agreed", "completed" or "cancelled"`, part: `"yes" if ${x.a} only buys a share of ${x.b} or something made by it, "no" if it buys the company` }), fits: s => (!/agreed/.test(s.stage) ? `It is "${s.stage}".` : yes(s.part) ? 'Only a part is for sale.' : null) },
  dispute_ends: { ask: x => ({ going_on: `"yes" if the ${x.thing} is going on today, "no" if it hasn't started or is over`, end: `"yes" if the day it ends is already known, "no" if not` }), fits: s => (!yes(s.going_on) ? 'Isn’t going on today.' : !no(s.end) ? 'The end is known already.' : null) },
  joins_club: { ask: x => ({ club: `the club ${x.a} plays for today`, wanted: `"yes" if ${x.b} wants ${x.a} or is in talks about it, "no" if not`, refused: `"yes" if ${x.a} or his club has said no to it, "no" if not` }), fits: (s, k) => (finder(k.b, 'club')(` ${plain(s.club || '')} `) ? 'Is at that club already.' : !yes(s.wanted) ? 'That club doesn’t want them.' : !no(s.refused) ? 'Somebody has said no.' : null) },
  takes_city: { ask: x => ({ attacking: `"yes" if ${x.a} is attacking ${x.place} to take it from someone else, "no" if not`, closer: `"yes" if ${x.a} has come closer to taking ${x.place} in the last weeks, "no" if not`, holds: `"yes" if ${x.a} already controls all of ${x.place}, "no" if not` }), fits: s => (!no(s.holds) ? 'Has it already.' : !yes(s.attacking) ? 'Isn’t attacking it.' : !yes(s.closer) ? 'Isn’t getting closer.' : null) },
  leaders_meet: { ask: x => ({ planned: `"yes" if a meeting between ${x.a} and ${x.b} is planned or talked about, "no" if not`, day: 'the date of that meeting if it has been announced, or "unknown"', met: `"yes" if they have met in person in the last four weeks, "no" if not` }), fits: s => (!no(s.met) ? 'They have just met.' : !yes(s.planned) ? 'Nobody talks about a meeting.' : !unknown(s.day) ? 'The day is known already.' : null) },
};
/** Reads the AI's reply, also when it isn't proper JSON, like {"stage": how far it is: "agreed"}. Everything small and without marks, so "On trial." and "on trial" are the same. */
export function readCard(reply, fields) {
  const [got] = objects(reply, fields), loose = f => { const m = reply.match(new RegExp(`"?\\b${f}\\b"?\\s*:\\s*([^\\n]*?)\\s*(?=,\\s*"?(?:${fields.join('|')})"?\\s*:|[}\\n]|$)`)); const v = m?.[1] || ''; return v.match(/"([^"]*)"[^"]*$/)?.[1] ?? v; };
  const card = Object.fromEntries(fields.map(f => [f, plain(got ? got[f] ?? '' : loose(f))])); return Object.values(card).some(Boolean) ? card : null;
}
