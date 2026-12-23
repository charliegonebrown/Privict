// One update. server.mjs runs it every 5 minutes. Deploys Privict the first time, then lists new
// markets and starts their pools, stops betting when an answer is known, posts results, settles
// markets and groups, and pays everyone. Everything it needs to remember is on Starknet.
import { Chain, DAY, STRK, hex, isFinal, same, seal, tx } from '../docs/starknet.js';
import { decidePitches } from './decide.mjs';
import { contracts } from './deploy.mjs';
import { notify, texts } from './notify.mjs';
import { addressOf, balance, box, connect, deployAccount, exists, reason, send, strk, updater, welcomer } from './lib.mjs';
import { findNew, lookup } from './polymarket.mjs';

const BATCH = 8, HOUR = 3600;
const PAY = 60; // bets paid in one transaction
// What Privict puts into each new pool, so there is something to win from the first bet. 0 turns it off.
const setting = (process.env.STARTING_STAKE || '').trim(), STARTING = /^\d{1,4}$/.test(setting) ? BigInt(setting) : 20n, RESERVE = 700n * STRK;
// Test STRK kept ready for people who open an account or add money.
const WELCOME = { low: 200n * STRK, fill: 400n * STRK, reserve: 900n * STRK };
const brief = error => reason(error).slice(0, 300);
const off = name => process.env[name] === 'off';

/** Splits a starting stake like the odds, with at least 1 STRK on each side. */
export function startingStake(odds, total) {
  const all = Number(total), yes = Math.min(all - 1, Math.max(1, Math.round((all * odds) / 100)));
  return [BigInt(yes), BigInt(all - yes)];
}
/** True once a finished group can be paid. Same rule as `ready` in groups.cairo. */
export const groupReady = (g, now) => g.status === 'refunded'
  || (g.status === 'judged' && (g.marketId > 0 || now >= g.judgedAt + DAY) && (g.opened === g.members || now >= g.judgedAt + 3 * DAY));

/** Runs `work` on every item, a few at a time. */
async function each(items, limit, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: limit }, async () => { while (queue.length) await work(queue.shift()); }));
}

export async function run({ limit } = {}) {
  const provider = await connect(), me = updater(provider), config = await contracts(provider, me);
  if (!config) return null;
  const chain = new Chain(config), now = await chain.now();
  let list = await chain.markets(), words = await chain.details(1, list.length);
  const together = () => list.map((m, i) => ({ ...m, ...words[i] }));
  const markets = together();
  const act = (name, ...args) => tx.market(config, name, args), jobs = [], alerts = new Map();
  // When the last good update began, so things other people did since then are announced once.
  const since = Number(process.env.SINCE) || now - 330;
  let failed = 0;
  /** Sends jobs, each as [label, ...calls], several in one transaction. */
  async function work(all, size = BATCH) {
    const done = async label => { console.log(label); if (alerts.has(label)) await notify(alerts.get(label)); };
    for (let i = 0; i < all.length; i += size) {
      const group = all.slice(i, i + size);
      let sent = true;
      try { await send(me, group.flatMap(([, ...calls]) => calls)); } catch {
        sent = false;
        // One bad call fails the whole batch, so try them one at a time.
        for (const [label, ...calls] of group) try { await send(me, calls); await done(label); } catch (error) { failed++; console.log(`FAILED ${label}: ${brief(error)}`); }
      }
      if (sent) for (const [label] of group) await done(label);
    }
  }

  let missing = 0;
  await each(markets.filter(x => x.status === 'open' && x.pm), 5, async m => {
    try { m.source = await lookup(m.pm, now * 1000); if (!m.source) { m.source = { st: 'gone' }; missing++; } } catch (error) { console.log(`Could not check market ${m.id}: ${brief(error)}`); }
  });
  // A few deleted questions are normal. Many at once means their API changed, so wait.
  const trustMissing = missing <= 3;
  if (!trustMissing) console.log(`WARNING: Polymarket is missing ${missing} questions. Leaving those markets alone.`);

  for (const m of markets) {
    const s = m.source;
    if (m.status === 'open' && now > m.resolveBy) jobs.push([`refund ${m.id}`, act('expire', m.id)]);
    else if (m.status === 'open' && s) {
      const finished = s.st === 'done', empty = m.yes + m.no === 0n;
      if (s.st === 'gone' ? trustMissing : finished && (s.r === 'void' || empty)) {
        jobs.push([`call off ${m.id}`, act('cancel', m.id)]);
        if (!empty) alerts.set(`call off ${m.id}`, texts.off(m));
      }
      else if (s.st !== 'gone') {
        const calls = [];
        if (s.st !== 'open' && now < m.close) calls.push(act('close_betting', m.id));
        if (finished) calls.push(act('propose_result', m.id, s.r === 'yes' ? 1 : 0));
        const label = `${finished ? `result ${s.r}` : 'stop betting'} ${m.id}`;
        if (calls.length) jobs.push([label, ...calls]);
        if (finished) alerts.set(label, texts.result(m, s.r === 'yes', now));
      }
    } else if (m.status === 'proposed' && now >= m.stageAt + DAY) { jobs.push([`settle ${m.id}`, act('finalize', m.id)]); alerts.set(`settle ${m.id}`, texts.paid(m)); }
    else if (m.status === 'disputed') {
      if (now > m.stageAt + 7 * DAY) jobs.push([`refund ${m.id}`, act('expire', m.id)]);
      else console.log(`DISPUTE: market ${m.id} needs a ruling on the Admin page before ${new Date((m.stageAt + 7 * DAY) * 1000).toUTCString()}. ${m.q}`);
    }
  }
  for (const m of markets) {
    if (m.status === 'proposed' && m.stageAt >= since && BigInt(m.proposer) !== BigInt(me.address)) await notify(texts.result(m, m.outcome, m.stageAt));
    if (m.status === 'disputed' && m.stageAt >= since) await notify(texts.disputed(m));
  }
  await work(jobs);

  // ---- new markets
  const open = markets.filter(m => m.status === 'open' && m.close > now && (!m.source || m.source.st === 'open'));
  let fresh = [];
  try { fresh = await findNew(open, new Set(markets.map(m => m.pm)), now * 1000, limit || (markets.length ? 16 : 50)); } catch (error) { failed++; console.log('Could not look for new questions: ' + brief(error)); }
  for (let i = 0; i < fresh.length; i += BATCH) {
    const group = fresh.slice(i, i + BATCH), first = list.length + i + 1;
    try { await send(me, group.map((m, n) => tx.createMarket(config, m, first + n))); group.forEach(m => console.log(`listed [${m.c}] ${m.q}`)); } catch (error) { failed++; console.log('Could not list new markets: ' + brief(error)); break; }
  }
  // Trouble with the AI never counts as a failed update: the pitch waits, or goes to the admin.
  try { await decidePitches(chain, me.address, calls => send(me, calls)); } catch (error) { console.log('Could not review pitches: ' + brief(error)); }

  // ---- payouts and starting stakes, using how things stand now
  list = await chain.markets(); words = [...words, ...await chain.details(words.length + 1, list.length)];
  const current = together(), odds = new Map([...markets.filter(m => m.source?.st === 'open').map(m => [m.pm, m.source.p]), ...fresh.map(m => [m.pm, m.p])]);
  const pay = [];
  for (const m of current.filter(m => ['settled', 'cancelled'].includes(m.status) && !isFinal(m)))
    for (let left = m.bets - m.paid; left > 0; left -= PAY) pay.push([`pay ${m.id}`, tx.payOut(config, m.id, PAY)]);
  await work(pay, 3);
  const byId = new Map(current.map(m => [m.id, m]));
  try { await openPicks(chain, me, byId, now, work); } catch (error) { console.log('Could not open picks: ' + brief(error)); }
  await payGroups(chain, byId, now, work);
  // These help people get started, but nothing depends on them, so trouble here isn't a failed update either.
  let started = 0;
  try { started = await startPools(chain, me, current.filter(m => m.status === 'open' && m.close > now + HOUR && (!m.pm || odds.has(m.pm))), odds); } catch (error) { console.log('Could not start pools: ' + brief(error)); }
  try { await fillWelcome(provider, me, config); } catch (error) { console.log('Could not fund new accounts: ' + brief(error)); }

  const left = await balance(me.address);
  console.log(`Done. ${jobs.length} updates, ${pay.length} payouts, ${fresh.length} new markets, ${started} pools started, ${open.length + fresh.length} open, ${strk(left)} test STRK left.`);
  if (left < 15n * STRK) console.log(`LOW BALANCE: top up ${me.address} at https://faucet.starknet.io`);
  return { config, failed };
}

/** True while sealed picks in a group can be opened. Same rule as `open_pick` in groups.cairo. */
export function picksOpen(g, market, now) {
  if (g.status === 'refunded' || !g.secret || g.opened === g.members) return false;
  return g.status === 'judged' ? now < g.judgedAt + 3 * DAY : now >= g.close || (!!market && (market.status !== 'open' || now >= market.close));
}
/**
 * Opens the sealed picks of people with a Privict account once betting has ended, so nobody has to come back for it.
 * It can only do this for those accounts, because their picks are sealed with a secret that they share with the updater.
 */
async function openPicks(chain, me, markets, now, work) {
  const { config } = chain, jobs = [];
  for (const g of await chain.allGroups()) {
    if (!picksOpen(g, markets.get(g.marketId), now) || !BigInt(g.inviteKey)) continue;
    await each((await chain.seats(g.id)).filter(s => !s.opened), 5, async ({ account }) => {
      const pub = await chain.call(account, 'get_public_key').then(r => hex(r.felt())).catch(() => null);
      if (!pub || !same(addressOf(pub), account)) return; // someone's own wallet, which only they can open
      const { me: member } = await chain.group(g.id, account), salt = await me.saltFor(pub, g.inviteKey);
      for (const pick of [true, false]) if (await seal(account, pick, salt) === member.sealed) jobs.push([`open a pick in group ${g.id}`, ...tx.openPick(config, g.id, account, pick, salt)]);
    });
  }
  await work(jobs);
}

/** Copies results into groups that follow a market, unlocks refunds, and pays every group that is ready. */
async function payGroups(chain, markets, now, work) {
  const { config } = chain, jobs = [];
  for (const g of await chain.allGroups()) {
    if (g.paid) continue;
    const act = name => tx.group(config, name, [g.id])[0], m = markets.get(g.marketId), pay = act('pay_out');
    if (g.status !== 'open') { if (groupReady(g, now)) jobs.push([`pay group ${g.id}`, pay]); }
    else if (m?.status === 'cancelled') jobs.push([`refund group ${g.id}`, act('settle'), pay]);
    else if (m?.status === 'settled') jobs.push([`settle group ${g.id}`, act('settle'), ...(g.opened === g.members ? [pay] : [])]);
    else if (!g.marketId && now > g.judgeBy) jobs.push([`refund group ${g.id}`, act('refund'), pay]);
  }
  await work(jobs, 2);
}

/** Puts Privict's own stake into pools that don't have it yet. It comes back when a market ends, plus or minus what the pool wins. */
async function startPools(chain, me, markets, odds) {
  if (STARTING < 2n || !markets.length) return 0;
  const { config } = chain, own = await chain.positions(me.address, chain.marketCount);
  // A pitched question has no odds yet, so both sides get the same, and less of it.
  const todo = markets.filter(m => !(own[m.id - 1].yes + own[m.id - 1].no)).map(m => [m, startingStake(m.pm ? odds.get(m.pm) : 50, m.pm ? STARTING : (STARTING + 1n) / 2n)]);
  let spare = await balance(me.address) - RESERVE, started = 0;
  for (let i = 0; i < todo.length; i += 6) {
    const group = todo.slice(i, i + 6), cost = group.reduce((sum, [, [yes, no]]) => sum + (yes + no) * STRK, 0n);
    if (cost > spare) { console.log('Keeping the rest of the test STRK for fees, so some pools start empty.'); break; }
    await send(me, tx.bets(config, group.flatMap(([m, [yes, no]]) => [[m.id, true, yes * STRK], [m.id, false, no * STRK]])));
    spare -= cost; started += group.length;
  }
  return started;
}

/** Keeps the account that pays for new people topped up, while there is plenty left. */
async function fillWelcome(provider, me, config) {
  if (off('PRACTICE')) return;
  const w = welcomer(provider);
  if (await balance(w.address) >= WELCOME.low || await balance(me.address) < WELCOME.reserve) return;
  await send(me, [...(await exists(provider, w.address) ? [] : [deployAccount(w.pub)]), tx.transfer(config, w.address, WELCOME.fill)]);
  console.log(`Sent ${strk(WELCOME.fill)} test STRK to the account that pays for new people.`);
}

if (process.argv[1]?.endsWith('updater.mjs')) {
  try { process.exitCode = (await run())?.failed ? 1 : 0; } catch (error) { box(['THE UPDATE STOPPED', '', reason(error)]); process.exitCode = 1; }
  process.exit();
}
