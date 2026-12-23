// Finds Privict's contracts, or puts them on Starknet if they aren't there yet.
//
// To release changed contracts, first save where they will be, then publish everything at once:
//   node deploy.mjs <updater address> <admin address>
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { hash, json } from 'starknet';
import { Chain, STRK, hex, same, tx, u256 } from '../docs/starknet.js';
import { RPC, TOKEN, balance, box, declare, exists, reason, send, strk } from './lib.mjs';

const PINNED = new URL('../docs/chain.json', import.meta.url), PARTS = ['market', 'pitches', 'groups', 'names', 'judges'];
const NEEDED = 60n * STRK;
const saved = () => (existsSync(PINNED) ? JSON.parse(readFileSync(PINNED, 'utf8')) : null);

/** Where a contract belongs. The address depends only on its code and settings, so running twice can't make two copies. */
function part(name, args, salt) {
  const file = kind => json.parse(readFileSync(new URL(`release/${name}.${kind}.json`, import.meta.url), 'utf8'));
  const calldata = args.map(hex), contract = file('contract_class'), classHash = hash.computeContractClassHash(contract), address = hash.calculateContractAddressFromHash(salt, classHash, calldata, 0);
  return { name, calldata, salt, contract, casm: () => file('compiled_contract_class'), classHash, address };
}
/** For group bets. Everything else works without these, so a problem with one of them never holds up payouts. */
const EXTRAS = { names: () => part('PrivictNames', [], '0x1'), judges: c => part('PrivictJudges', [c.groups], '0x1') };
/** Works out where this version's contracts belong. */
export function plan(house, admin) {
  const list = [], add = (...what) => { list.push(part(...what)); return list.at(-1).address; };
  const market = add('PrivictMarket', [house, house, admin, TOKEN, ...u256(STRK), ...u256(5n * STRK), 200], '0x3');
  const pitches = add('PrivictPitches', [house, house, 3], '0x2'); // owner, AI reviewer, votes needed
  const groups = add('PrivictGroups', [TOKEN, market], '0x2');
  const config = { network: 'Starknet Sepolia', chainId: '0x534e5f5345504f4c4941', rpc: RPC, explorer: 'https://sepolia.voyager.online', token: TOKEN, house, market, pitches, groups };
  for (const [k, make] of Object.entries(EXTRAS)) { list.push(make(config)); config[k] = list.at(-1).address; }
  return { list, config };
}

/** Returns the contract addresses, or null if the updater needs test STRK first. */
export async function contracts(provider, me) {
  const pinned = saved(), missingFrom = async list => { const gone = []; for (const p of list) if (!(await exists(provider, p.address))) gone.push(p); return gone; };
  const put = async list => {
    await me.ensureDeployed();
    for (const p of list) {
      try { await declare(p.contract, p.casm()); } catch (error) { throw new Error(`Could not prepare ${p.name}.\n\n${error.message}`); }
      console.log('Prepared', p.name);
    }
    const { transaction_hash } = await me.deploy(list.map(p => ({ classHash: p.classHash, constructorCalldata: p.calldata, salt: p.salt, unique: false })));
    const receipt = await provider.waitForTransaction(transaction_hash);
    if (receipt.execution_status === 'REVERTED') throw new Error(receipt.revert_reason);
    if ((await missingFrom(list)).length) throw new Error('The contracts are not at the expected addresses.');
  };
  const admin = (process.env.ADMIN_ADDRESS || '').trim();
  /** Until the admin wallet accepts, make sure it has been invited. */
  const invite = async c => { const calls = tx.inviteAdmin(c, admin, await new Chain(c).roles(), me.address); if (calls.length) await send(me, calls); };
  // Once the saved contracts are on Starknet, nothing is ever deployed again.
  const gone = pinned && await missingFrom(PARTS.map(k => ({ k, address: pinned[k] })));
  if (gone?.every(p => EXTRAS[p.k])) for (const { k } of gone.splice(0)) try {
    const extra = EXTRAS[k](pinned);
    if (!same(extra.address, pinned[k])) throw new Error("The address saved in docs/chain.json isn't the one in this version.");
    if (await balance(me.address) < NEEDED) throw new Error(`The updater needs at least ${strk(NEEDED)} test STRK first.`);
    await put([extra]);
    console.log(`${extra.name} is live.`);
  } catch (error) { console.error(`The contract for ${k} in groups has to wait.`, reason(error)); }
  if (gone && !gone.length) { if (admin) await invite(pinned); return pinned; }

  if (!/^0x[0-9a-f]{50,64}$/i.test(admin)) throw new Error("ADMIN_ADDRESS must be your wallet's public Starknet address. It starts with 0x.");
  if (same(admin, me.address)) throw new Error("ADMIN_ADDRESS must be your own wallet, not the updater's account.");
  const { list, config } = plan(me.address, admin);
  if (pinned && !PARTS.every(k => same(pinned[k], config[k]))) throw new Error("The contracts saved in docs/chain.json aren't on Starknet, and they aren't the ones in this version, so nothing was deployed.");

  const missing = await missingFrom(list);
  if (missing.length) {
    const funds = await balance(me.address);
    if (funds < NEEDED) {
      box(['SEND TEST STRK TO THIS ADDRESS', '', me.address, '', `It has ${strk(funds)} and needs at least ${strk(NEEDED)}.`, 'Get it at https://faucet.starknet.io (choose Sepolia). Never send real STRK.', 'The next update will carry on by itself, within about 5 minutes.']);
      return null;
    }
    await put(missing);
    console.log('Contracts are live.');
  }

  await invite(config);
  if (pinned) return pinned;
  box(['PRIVICT IS ON STARKNET. To connect the website, save these addresses:', '', PARTS.map(k => `${k} ${config[k]}`).join(' ')]);
  return config;
}

if (process.argv[1]?.endsWith('deploy.mjs')) {
  const [house, admin] = process.argv.slice(2), before = saved(), { config } = plan(house, admin);
  // People can still collect from the market contracts that came before this one.
  const old = before && !same(before.market, config.market) ? [...(before.old || []), { market: before.market, count: (await new Chain(before).call(before.market, 'market_count')).num() }] : before?.old || [];
  writeFileSync(PINNED, JSON.stringify({ ...config, ...(before?.telegram && { telegram: before.telegram }), ...(old.length && { old }) }, null, 2) + '\n');
  console.log(readFileSync(PINNED, 'utf8'));
}
