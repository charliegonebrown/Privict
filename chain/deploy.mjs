// Finds Privict's contracts, or puts them on Starknet if they don't exist yet.
import { existsSync, readFileSync } from 'node:fs';
import { hash, json } from 'starknet';
import { Chain, STRK, hex, same, tx, u256 } from '../docs/starknet.js';
import { RPC, TOKEN, balance, box, declare, exists, send, strk } from './lib.mjs';

const PINNED = new URL('../docs/chain.json', import.meta.url);
const NEEDED = 60n * STRK;
const settings = (house, market, pitches, groups) => ({
  network: 'Starknet Sepolia', chainId: '0x534e5f5345504f4c4941', rpc: RPC, explorer: 'https://sepolia.voyager.online', token: TOKEN, house, market, pitches, groups,
});

/** Returns the contract addresses, or null if the updater needs test STRK first. */
export async function contracts(provider, me) {
  // Once the addresses are saved in the repository, never deploy again.
  if (existsSync(PINNED)) return JSON.parse(readFileSync(PINNED, 'utf8'));

  const admin = (process.env.ADMIN_ADDRESS || '').trim();
  if (!/^0x[0-9a-f]{50,64}$/i.test(admin)) throw new Error("ADMIN_ADDRESS must be your wallet's public Starknet address. It starts with 0x.");
  if (same(admin, me.address)) throw new Error("ADMIN_ADDRESS must be your own wallet, not the updater's account.");

  const plan = [];
  const add = (name, args, salt) => {
    const file = kind => json.parse(readFileSync(new URL(`release/${name}.${kind}.json`, import.meta.url), 'utf8'));
    const calldata = args.map(hex), contract = file('contract_class'), classHash = hash.computeContractClassHash(contract);
    // The address depends only on the code and settings, so running twice can't make two copies.
    const address = hash.calculateContractAddressFromHash(salt, classHash, calldata, 0);
    plan.push({ name, calldata, salt, contract, casm: () => file('compiled_contract_class'), classHash, address });
    return address;
  };
  const market = add('PrivictMarket', [me.address, me.address, admin, TOKEN, ...u256(STRK), ...u256(5n * STRK), 200], '0x3');
  const pitches = add('PrivictPitches', [me.address, me.address, 3], '0x2'); // owner, AI reviewer, votes needed
  const groups = add('PrivictGroups', [TOKEN, market], '0x2');
  const config = settings(me.address, market, pitches, groups);

  const missing = [];
  for (const p of plan) if (!(await exists(provider, p.address))) missing.push(p);
  if (missing.length) {
    const funds = await balance(me.address);
    if (funds < NEEDED) {
      box(['SEND TEST STRK TO THIS ADDRESS', '', me.address, '', `It has ${strk(funds)} and needs at least ${strk(NEEDED)}.`, 'Get it at https://faucet.starknet.io (choose Sepolia). Never send real STRK.', 'The next update will carry on by itself, within about 5 minutes.']);
      return null;
    }
    await me.ensureDeployed();
    for (const p of missing) {
      try { await declare(p.contract, p.casm()); } catch (error) { throw new Error(`Could not prepare ${p.name}.\n\n${error.message}`); }
      console.log('Prepared', p.name);
    }
    const { transaction_hash } = await me.deploy(missing.map(p => ({ classHash: p.classHash, constructorCalldata: p.calldata, salt: p.salt, unique: false })));
    const receipt = await provider.waitForTransaction(transaction_hash);
    if (receipt.execution_status === 'REVERTED') throw new Error(receipt.revert_reason);
    if (!(await exists(provider, config.market))) throw new Error('The contracts are not at the expected addresses.');
    console.log('Contracts are live.');
  }

  // Until the admin wallet accepts, make sure it has been invited.
  const roles = await new Chain(config).roles();
  const invite = tx.inviteAdmin(config, admin, roles, me.address);
  if (invite.length) await send(me, invite);
  box(['PRIVICT IS ON STARKNET. To connect the website, save these addresses:', '', `market ${config.market} pitches ${config.pitches} groups ${config.groups}`]);
  return config;
}
