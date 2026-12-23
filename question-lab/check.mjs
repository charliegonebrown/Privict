// Is a question good enough to bet on? The first rules are the ones Privict already uses for pitches.
import { pitchProblem } from '../docs/pitch.js';
import { BLOCKED_WORDS } from '../chain/polymarket.mjs';
import { DAY, HOUR } from './lib.mjs';

const COIN = /\b(bitcoin|btc|ethereum|solana|xrp|dogecoin|crypto price)\b/i;
const PLAN = /\b(be held|take place|be released|be announced|go ahead|conclude|be finali[sz]ed|be completed|begin|start|end)\b(?= (?:in|by|on|at|from)\b)/i;
const VAGUE = /\b(any|another|further|next|special guest|formal|significant|major|successful|successfully|tensions?|situation|progress|details|collapses?|implement|faces?|new (?:technolog|safeguard|rule|measure|step)\w*|leadership powers|survives?|continues? through|recogni[sz]ed|brokers?|political truce|a new law|reach (?:an?|the|some) (?:\w+ )?(?:agreement|deal))\b|\bmore (?!than\b)(?![^?]*\bthan\b)/i;
const RATES = /\b(federal reserve|fed|european central bank|ecb|bank of england)\b.*\brates?\b/i;
const LEADER = /\b(remain|still be|stay|continue as)\b.*\b(president|prime minister|chancellor|leader)\b/i;
// Sites an AI may name as the source. It makes up addresses, so any other site must be the one the story came from.
const KNOWN = /(^|\.)(reuters\.com|apnews\.com|bbc\.com|bbc\.co\.uk|afp\.com|aljazeera\.com|theguardian\.com|nytimes\.com|cnn\.com|cnbc\.com|bloomberg\.com|ft\.com|wsj\.com|espn\.com|nba\.com|nfl\.com|nhl\.com|mlb\.com|fifa\.com|uefa\.com|olympics\.com|fisu\.net|ihf\.info|pdc\.tv|atptour\.com|wtatennis\.com|formula1\.com|ufc\.com|billboard\.com|boxofficemojo\.com|the-numbers\.com|variety\.com|hollywoodreporter\.com|grammy\.com|oscars\.org|goldenglobes\.com|netflix\.com|parliament\.uk|un\.org|spacex\.com|spacenews\.com|space\.com|kitco\.com|nasdaq\.com|companiesmarketcap\.com|europa\.eu)$|\.(gov|int)$|(^|\.)gov\.[a-z]{2}$/i;
/** Returns what is wrong with a question in plain words, or an empty list. */
export function problems(x, now) {
  const out = [], [where = '', look = ''] = x.s.split(/:\s*/);
  // The date in a game or weather question is the date in that place, which can end after midnight in London.
  const end = x.key?.day ? Math.min(x.close, Date.parse(x.key.day + 'T20:00:00Z')) : x.close;
  const rule = pitchProblem({ q: x.q, where, look, close: end / 1000, now: now / 1000 });
  if (rule) out.push(rule);
  if (new TextEncoder().encode(x.q).length > 140) out.push('Too long for the contract.');
  if (BLOCKED_WORDS.test(x.q)) out.push('About a topic Privict never lists.');
  if (!(x.close > now + HOUR)) out.push('Betting would end too soon.');
  if (x.close > now + 120 * DAY || (x.kind === 'news' && x.by > now + 122 * DAY)) out.push('Too far away.');
  if (!(x.by >= x.close)) out.push('The answer would be known before betting ends.');
  if (!(x.p >= 5 && x.p <= 95) || (x.kind === 'news' && (x.p > 88 || x.p < 10))) out.push('Almost certain already.');
  if (x.kind === 'news') { // what an AI gets wrong most often
    if (COIN.test(x.q)) out.push('Coins already have their own questions.');
    if (RATES.test(x.q)) out.push('Interest rates already have their own questions.');
    if (LEADER.test(x.q)) out.push('Leaders staying in office already have their own questions.');
    if (x.key?.strange?.length) out.push(`Names something it never read about: ${x.key.strange.join(', ')}.`);
    if (!KNOWN.test(where.trim()) && !String(x.key?.fact || '').toLowerCase().includes(where.trim())) out.push('The website it names may not be the right one.');
    if (PLAN.test(x.q)) out.push('Only asks if something planned goes ahead.');
    if (VAGUE.test(x.q)) out.push('Too vague to settle.');
  }
  return out;
}
/** Leaves out questions that are nearly the same as an earlier one. Returns [the ones to keep, the repeats]. */
export function unique(list, alike) { const keep = [], repeats = []; for (const x of list) (keep.some(y => y.id === x.id || (x.kind === 'news' && y.kind === 'news' && alike(x.q, y.q) > 0.7)) ? repeats : keep).push(x); return [keep, repeats]; }
