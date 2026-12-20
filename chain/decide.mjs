// Decides pitches that have enough votes, using the AI in review.mjs. It lists clear ones, rejects
// ones that clearly fail a check, and passes the rest to the admin. The reason is saved on Starknet.
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { searchQuery, suggest } from '../docs/match.js';
import { pitchProblem } from '../docs/pitch.js';
import { same, tx } from '../docs/starknet.js';
import { BLOCKED_WORDS, get } from './polymarket.mjs';
import { asker, prompt, provider, read } from './review.mjs';

const PER_RUN = 2, DAILY = 20, RETRY = 3600, TRIES = 4;
const CATEGORIES = new Set(['Sport', 'Crypto', 'Politics', 'World', 'Entertainment', 'Tech', 'Crime', 'Gossip']);
const FAILED = {
  allowed: "It isn't allowed by the market rules.", unknown: 'The answer is already known.', clear: "It isn't clear what counts as YES or NO.",
  source: "The source may not show the answer.", timing: 'The answer could be known before betting closes.', new: 'A market like this is already open.',
};
const SCEPTIC = '\n\nBe sceptical this time. Look for any real reason this pitch should not be listed, but do not invent one.';

/** Starknet counts bytes, so cut without breaking a character. */
export function clip(text, max = 280) {
  let out = '', size = 0;
  for (const c of text) { const n = new TextEncoder().encode(c).length; if (size + n > max) break; out += c; size += n; }
  return out;
}

/** What several separate reviews add up to, or null if they don't settle it. Two have to agree. */
export function verdict(reviews) {
  const good = r => r.searched && ['allowed', 'unknown', 'clear'].every(c => r.checks[c] === true)
    && !Object.values(r.checks).includes(false) && Object.values(r.checks).filter(v => v === null).length <= 1;
  for (const check of Object.keys(FAILED)) {
    const against = reviews.filter(r => r.checks[check] === false);
    // "Already known" needs pages to back it up.
    if (against.length < 2 || (check === 'unknown' && !against.some(r => r.searched))) continue;
    const better = ['clear', 'source', 'timing'].includes(check) && against.find(r => r.better)?.better;
    return { action: 'reject', note: clip(`${FAILED[check]} ${against[0].why}${better ? ` Try: ${better}` : ''}`) };
  }
  if (reviews.filter(good).length >= 2 && !reviews.some(r => r.checks.allowed === false || r.checks.unknown === false)) return { action: 'approve', note: clip(reviews.find(good).why) };
  return null;
}

export async function judge(p, open, now, ask) {
  const text = prompt(p, open, now), reviews = (await Promise.all([ask(text), ask(text + SCEPTIC)])).map(read);
  const early = verdict(reviews);
  if (early) return early;
  reviews.push(read(await ask(text)));
  return verdict(reviews) || { action: 'refer', note: clip(`The AI couldn't settle this. ${reviews[0].why}`) };
}

// When checks last failed, so a service that is down isn't asked every 5 minutes. Losing this file is harmless.
const FILE = process.env.TRIES_FILE || join(tmpdir(), 'privict-ai-tries.json');
const memory = () => { try { return JSON.parse(readFileSync(FILE, 'utf8')); } catch { return {}; } };

/** Reviews a few waiting pitches. `send` sends calls from the updater's account. */
export async function decidePitches(chain, me, send, log = console.log) {
  if (!provider() || !same((await chain.roles()).reviewer, me)) return 0;
  const [pitches, target, now] = await Promise.all([chain.pitches(), chain.voteTarget(), chain.now()]), reviews = await chain.reviews(pitches.length);
  const waiting = pitches.filter((p, i) => p.status === 'voting' && p.votes >= target && !reviews[i].referred);
  if (!waiting.length) return 0;
  const past = memory(), today = new Date(now * 1000).toISOString().slice(0, 10);
  if (past.day !== today) { past.day = today; past.used = 0; }
  past.tries ||= {};
  const { config } = chain;
  let done = 0;
  for (const p of waiting) {
    const tried = past.tries[p.id];
    if (done >= PER_RUN || past.used >= DAILY) break;
    if (tried && now - tried.at < RETRY) continue;
    done++;
    try {
      const list = await chain.markets(), words = await chain.details(1, list.length), next = list.length + 1;
      const open = list.map((m, i) => ({ ...m, ...words[i] })).filter(m => m.status === 'open' && m.close > now);
      const category = CATEGORIES.has(p.c) ? p.c : 'World';
      const approve = (market, note) => [tx.createMarket(config, { c: category, creator: p.author, ...market }, next), tx.review(config, p.id, next, note)];
      let calls, label;
      const reject = note => { label = 'rejected'; calls = [tx.review(config, p.id, 0, clip(note))]; };
      const refer = note => { label = 'passed to the admin'; calls = [tx.refer(config, p.id, clip(note))]; };

      if (BLOCKED_WORDS.test(p.q)) refer('It touches on a sensitive subject, so a person has to check it.');
      else {
        // The same question on Polymarket means the result can post by itself.
        const found = await get('/public-search' + searchQuery(p.q)).catch(() => null);
        const match = suggest(found, p.q, now, { allowed: t => !BLOCKED_WORDS.test(t) }).find(m => m.exact);
        const live = match && open.find(m => m.pm === match.pm);
        const [where, ...look] = p.s.split(':'), problem = match ? null : p.close <= now + 3600 ? 'Its closing date passed before it could be listed.' : pitchProblem({ q: p.q, where, look: look.join(':'), close: p.close, now });
        if (live) { label = 'linked to a market that is already open'; calls = [tx.review(config, p.id, live.id, 'The same question is already open, so this pitch now points to it.')]; }
        else if (match) { label = 'listed'; calls = approve(match, 'Clear question. Its result will post automatically.'); }
        else if (problem) reject(problem);
        else {
          past.used++;
          const result = await judge(p, open.map(m => m.q), now, await asker(p));
          if (result.action === 'approve') { label = 'listed'; calls = approve({ q: p.q, s: p.s, close: p.close, openResults: true }, result.note); }
          else if (result.action === 'reject') reject(result.note);
          else refer(result.note);
        }
      }
      await send(calls);
      delete past.tries[p.id];
      log(`AI: pitch ${p.id} ${label}. ${p.q}`);
    } catch (error) {
      const n = (tried?.n || 0) + 1;
      past.tries[p.id] = { n, at: now };
      log(`AI: could not decide pitch ${p.id} (try ${n}): ${String(error.message).slice(0, 200)}`);
      if (n >= TRIES) try { await send([tx.refer(config, p.id, 'The AI check was not available, so a person has to look at this.')]); delete past.tries[p.id]; } catch { /* it stays in the admin's list */ }
    }
  }
  try { writeFileSync(FILE, JSON.stringify(past)); } catch { /* only means an earlier retry */ }
  return done;
}
