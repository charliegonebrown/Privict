// Keeps on-chain markets in step with docs/markets.json: lists new questions, stops
// betting when an answer is known, posts results and completes settled markets.
import { Chain, DAY, STRK, tx } from '../docs/starknet.js';
import { CHAIN_FILE, FEED_FILE, account, balance, connect, readJson, saveJson, say, send, strk } from './lib.mjs';

const NEW_PER_RUN = Number(process.env.NEW_PER_RUN || 16), BATCH = 8;

export async function keep() {
  const config = readJson(CHAIN_FILE);
  if (!config) { console.log('Not deployed yet.'); return; }
  const feed = readJson(FEED_FILE).markets, byId = new Map(feed.map(m => [m.id, m]));
  const chain = new Chain(config), now = await chain.now(), markets = await chain.markets();
  const jobs = [];
  const add = (label, ...calls) => jobs.push({ label, calls });
  const act = (name, ...args) => tx.market(config, name, args);

  for (const m of markets) {
    const meta = config.markets[m.id], source = meta?.pm && byId.get(meta.pm);
    if (m.status === 'open' && now > m.resolveBy) add(`refund ${m.id}`, act('expire', m.id));
    else if (m.status === 'open' && meta?.pm) {
      const finished = source?.st === 'done', empty = m.yes + m.no === 0n;
      if (!source || source.r === 'void' || (finished && empty)) add(`call off ${m.id}`, act('cancel', m.id));
      else {
        const calls = [];
        if (source.st !== 'open' && now < m.close) calls.push(act('close_betting', m.id));
        if (finished) calls.push(act('propose_result', m.id, source.r === 'yes' ? 1 : 0));
        if (calls.length) add(`${finished ? 'result' : 'stop betting'} ${m.id}`, ...calls);
      }
    } else if (m.status === 'proposed' && now >= m.stageAt + DAY) add(`settle ${m.id}`, act('finalize', m.id));
    else if (m.status === 'disputed') {
      if (now > m.stageAt + 7 * DAY) add(`refund ${m.id}`, act('expire', m.id));
      else say(`**Market ${m.id} is disputed.** Run Admin > rule-dispute before ${new Date((m.stageAt + 7 * DAY) * 1000).toUTCString()}. Question: ${meta?.q}`);
    }
  }

  const provider = await connect(), owner = account(provider, 'owner');
  for (let i = 0; i < jobs.length; i += BATCH) {
    const group = jobs.slice(i, i + BATCH);
    try { await send(owner, group.flatMap(j => j.calls)); group.forEach(j => console.log(j.label)); } catch {
      // One bad call fails the whole batch, so try them one at a time.
      for (const j of group) try { await send(owner, j.calls); console.log(j.label); } catch (error) { say(`Could not ${j.label}: ${String(error.message).slice(0, 300)}`); }
    }
  }

  const listed = new Set(Object.values(config.markets).map(m => m.pm));
  const fresh = feed.filter(m => m.st === 'open' && !listed.has(m.id) && Date.parse(m.close) / 1000 > now + 3600).slice(0, NEW_PER_RUN);
  for (let i = 0; i < fresh.length; i += BATCH) {
    const group = fresh.slice(i, i + BATCH), first = (await chain.call(config.market, 'market_count')).num() + 1;
    const close = m => Math.floor(Date.parse(m.close) / 1000);
    try { await send(owner, group.map(m => tx.createMarket(config, m.q, m.s, close(m), close(m) + 45 * DAY))); } catch (error) {
      say(`Could not list new markets: ${String(error.message).slice(0, 300)}`); break;
    }
    group.forEach((m, n) => { config.markets[first + n] = { pm: m.id, q: m.q, e: m.e, c: m.c, s: m.s }; });
    saveJson(CHAIN_FILE, config);
  }
  const left = await balance(owner.address);
  console.log(`${jobs.length} updates, ${fresh.length} new markets, ${strk(left)} STRK left`);
  if (left < 15n * STRK) say(`**Running low:** ${strk(left)} test STRK left. Top up \`${owner.address}\` at https://faucet.starknet.io`);
}

if (process.argv[1]?.endsWith('keeper.mjs')) await keep();
