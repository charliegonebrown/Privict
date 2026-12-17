// Decisions a person makes. Run it from the Admin workflow.
import { Chain, DAY, STRK, tx } from '../docs/starknet.js';
import { CHAIN_FILE, account, balance, connect, readJson, saveJson, say, send } from './lib.mjs';

const CATEGORIES = ['Sport', 'Crypto', 'Politics', 'World', 'Entertainment', 'Tech', 'Crime', 'Gossip'];

export async function admin(action, id, result) {
  const config = readJson(CHAIN_FILE);
  if (!config) throw new Error('Deploy Privict first.');
  if (!Number.isInteger(id) || id < 1) throw new Error('Enter the market or pitch number.');
  if (/result|dispute/.test(action) && !['yes', 'no'].includes(result)) throw new Error('Choose yes or no.');
  const chain = new Chain(config), provider = await connect(), owner = account(provider, 'owner');
  const outcome = result === 'yes' ? 1 : 0;

  if (action === 'approve-pitch') {
    const pitch = (await chain.pitches())[id - 1];
    if (!pitch) throw new Error('There is no pitch with that number.');
    const marketId = (await chain.call(config.market, 'market_count')).num() + 1;
    await send(owner, [tx.createMarket(config, pitch.q, pitch.s, pitch.close, pitch.close + 45 * DAY), tx.review(config, id, marketId)]);
    config.markets[marketId] = { q: pitch.q, s: pitch.s, c: CATEGORIES.includes(pitch.c) ? pitch.c : 'World', by: pitch.author };
    saveJson(CHAIN_FILE, config);
    say(`Pitch ${id} is now market ${marketId}: ${pitch.q}`);
  } else if (action === 'reject-pitch') {
    await send(owner, [tx.review(config, id, 0)]);
    say(`Pitch ${id} rejected.`);
  } else if (action === 'post-result') {
    await send(owner, [tx.market(config, 'propose_result', [id, outcome])]);
    say(`Market ${id}: ${result.toUpperCase()} posted. Bettors have 24 hours to dispute it.`);
  } else if (action === 'cancel-market') {
    await send(owner, [tx.market(config, 'cancel', [id])]);
    say(`Market ${id} called off. Everyone can take their stake back.`);
  } else if (action === 'rule-dispute') {
    const arbiter = account(provider, 'arbiter');
    if (await balance(arbiter.address) < 2n * STRK) await send(owner, [tx.transfer(config, arbiter.address, 5n * STRK)]);
    await arbiter.ensureDeployed();
    await send(arbiter, [tx.market(config, 'rule', [id, outcome])]);
    say(`Market ${id}: final result is ${result.toUpperCase()}.`);
  } else throw new Error('Unknown action ' + action);
}

if (process.argv[1]?.endsWith('admin.mjs')) await admin(process.env.ACTION, Number(process.env.ID), process.env.RESULT);
