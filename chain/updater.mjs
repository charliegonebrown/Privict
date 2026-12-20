// One update. server.mjs runs it every 5 minutes. Deploys Privict the first time, then lists new
// markets, stops betting when an answer is known, posts results and settles markets.
// Everything it needs to remember is on Starknet.
import { Chain, DAY, STRK, tx } from '../docs/starknet.js';
import { decidePitches } from './decide.mjs';
import { contracts } from './deploy.mjs';
import { notify, texts } from './notify.mjs';
import { balance, box, connect, reason, send, strk, updater } from './lib.mjs';
import { findNew, lookup } from './polymarket.mjs';

const BATCH = 8;
const brief = error => reason(error).slice(0, 300);

export async function run({ limit = 16 } = {}) {
  const provider = await connect(), me = updater(provider), config = await contracts(provider, me);
  if (!config) return null;
  const chain = new Chain(config), now = await chain.now();
  const list = await chain.markets(), words = await chain.details(1, list.length);
  const markets = list.map((m, i) => ({ ...m, ...words[i] }));
  const act = (name, ...args) => tx.market(config, name, args), jobs = [], alerts = new Map();
  // When the last good update began, so things other people did since then are announced once.
  const since = Number(process.env.SINCE) || now - 330;
  const done = async label => { console.log(label); if (alerts.has(label)) await notify(alerts.get(label)); };

  let missing = 0;
  for (const m of markets.filter(x => x.status === 'open' && x.pm)) {
    try { m.source = await lookup(m.pm, now * 1000); if (!m.source) { m.source = { st: 'gone' }; missing++; } } catch (error) { console.log(`Could not check market ${m.id}: ${brief(error)}`); }
  }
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
    } else if (m.status === 'proposed' && now >= m.stageAt + DAY) jobs.push([`settle ${m.id}`, act('finalize', m.id)]);
    else if (m.status === 'disputed') {
      if (now > m.stageAt + 7 * DAY) jobs.push([`refund ${m.id}`, act('expire', m.id)]);
      else console.log(`DISPUTE: market ${m.id} needs a ruling on the Admin page before ${new Date((m.stageAt + 7 * DAY) * 1000).toUTCString()}. ${m.q}`);
    }
  }
  for (const m of markets) {
    if (m.status === 'proposed' && m.stageAt >= since && BigInt(m.proposer) !== BigInt(me.address)) await notify(texts.result(m, m.outcome, m.stageAt));
    if (m.status === 'disputed' && m.stageAt >= since) await notify(texts.disputed(m));
  }
  let failed = 0;
  for (let i = 0; i < jobs.length; i += BATCH) {
    const group = jobs.slice(i, i + BATCH);
    let sent = true;
    try { await send(me, group.flatMap(([, ...calls]) => calls)); } catch {
      sent = false;
      // One bad call fails the whole batch, so try them one at a time.
      for (const [label, ...calls] of group) try { await send(me, calls); await done(label); } catch (error) { failed++; console.log(`FAILED ${label}: ${brief(error)}`); }
    }
    if (sent) for (const [label] of group) await done(label);
  }

  const open = markets.filter(m => m.status === 'open' && m.close > now && (!m.source || m.source.st === 'open'));
  let fresh = [];
  try { fresh = await findNew(open, new Set(markets.map(m => m.pm)), now * 1000, limit); } catch (error) { failed++; console.log('Could not look for new questions: ' + brief(error)); }
  for (let i = 0; i < fresh.length; i += BATCH) {
    const group = fresh.slice(i, i + BATCH), first = list.length + i + 1;
    try { await send(me, group.map((m, n) => tx.createMarket(config, m, first + n))); group.forEach(m => console.log(`listed [${m.c}] ${m.q}`)); } catch (error) { failed++; console.log('Could not list new markets: ' + brief(error)); break; }
  }
  // Trouble with the AI never counts as a failed update: the pitch waits, or goes to the admin.
  try { await decidePitches(chain, me.address, calls => send(me, calls)); } catch (error) { console.log('Could not review pitches: ' + brief(error)); }
  const left = await balance(me.address);
  console.log(`Done. ${jobs.length} updates, ${fresh.length} new markets, ${open.length + fresh.length} open, ${strk(left)} test STRK left.`);
  if (left < 15n * STRK) console.log(`LOW BALANCE: top up ${me.address} at https://faucet.starknet.io`);
  return { config, failed };
}

if (process.argv[1]?.endsWith('updater.mjs')) {
  try { process.exitCode = (await run())?.failed ? 1 : 0; } catch (error) { box(['THE UPDATE STOPPED', '', reason(error)]); process.exitCode = 1; }
  process.exit();
}
