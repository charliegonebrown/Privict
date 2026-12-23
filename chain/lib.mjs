// The accounts Privict runs, and sending transactions.
import { scryptSync } from 'node:crypto';
import { Account, Deployer, RpcProvider, ec, hash } from 'starknet';
import { ACCOUNT_CLASS, Chain, STRK, pickSalt } from '../docs/starknet.js';

export const TOKEN = '0x4718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d';
export const RPC = process.env.RPC_URL ? [process.env.RPC_URL]
  : ['https://sepolia.nodes.starknet.org/rpc/v0_10', 'https://starknet-sepolia-rpc.publicnode.com', 'https://starknet-sepolia.drpc.org', 'https://api.zan.top/public/starknet-sepolia/rpc/v0_10'];

export const box = lines => console.log(['', '='.repeat(64), ...lines, '='.repeat(64), ''].join('\n'));

/** The short reason for an error. Starknet errors repeat the whole request, contract code included. */
export function reason(error) {
  const base = error?.baseError;
  let text = base ? `${base.message || 'Starknet error'} (code ${base.code}) ${base.data === undefined ? '' : typeof base.data === 'string' ? base.data : JSON.stringify(base.data)}` : String(error?.message || error);
  if (!base && text.includes('with params')) text = `${text.slice(0, 60)} ... ${text.slice(-700)}`;
  text = text.replace(/[ \t]+/g, ' ').trim();
  return text.length > 1800 ? `${text.slice(0, 900)} ... ${text.slice(-900)}` : text;
}

export async function connect() {
  let last;
  for (const nodeUrl of RPC) try { return await RpcProvider.create({ nodeUrl }); } catch (error) { last = error; }
  throw last;
}

/** Puts a contract's code on Starknet. Some public nodes can't handle the newest contracts, so try each one. */
export async function declare(contract, casm) {
  const problems = [];
  for (const nodeUrl of RPC) try {
    const provider = await RpcProvider.create({ nodeUrl });
    const result = await updater(provider).declareIfNot({ contract, casm });
    if (result.transaction_hash) await provider.waitForTransaction(result.transaction_hash);
    return;
  } catch (error) { problems.push(`${new URL(nodeUrl).hostname}: ${reason(error).slice(0, 400)}`); }
  throw new Error(problems.join('\n\n'));
}

/** Where the account with this public key is, or will be once it is deployed. */
export const addressOf = pub => hash.calculateContractAddressFromHash(pub, ACCOUNT_CLASS, [pub], 0);
/** A call that puts someone's account on Starknet for them. */
export function deployAccount(pub) {
  const [call] = new Deployer().buildDeployerCall({ classHash: ACCOUNT_CLASS, salt: pub, unique: false, constructorCalldata: [pub] }, '0x0').calls;
  return { contract_address: call.contractAddress, entry_point: call.entrypoint, calldata: call.calldata };
}

/** Makes an account from PRIVICT_SECRET. The same secret and name always give the same account. */
function account(provider, name) {
  const secret = (process.env.PRIVICT_SECRET || '').trim();
  if (secret.length < 24) throw new Error('PRIVICT_SECRET is missing, or shorter than 24 characters.');
  const key = '0x' + ec.starkCurve.grindKey(scryptSync(secret, name, 32).toString('hex'));
  const pub = ec.starkCurve.getStarkKey(key), address = addressOf(pub);
  const signer = new Account({ provider, address, signer: key });
  return Object.assign(signer, {
    pub,
    /** The salt that the owner of `theirs`, a public key, sealed their pick with. */
    saltFor: (theirs, inviteKey) => pickSalt(ec, key, theirs, inviteKey),
    async ensureDeployed() {
      if (await exists(provider, address)) return;
      const { transaction_hash } = await signer.deploySelf({ classHash: ACCOUNT_CLASS, constructorCalldata: [pub], addressSalt: pub });
      await provider.waitForTransaction(transaction_hash);
    },
  });
}

export const updater = provider => account(provider, 'privict-sepolia-updater');
/** Pays for new accounts and the test STRK people add. It is separate, so new visitors can never use up or block the updater. */
export const welcomer = provider => account(provider, 'privict-sepolia-welcome');

/** True if a contract is at this address. Throws if Starknet can't be asked. */
export async function exists(provider, address) {
  try { await provider.getClassHashAt(address); return true; } catch (error) {
    if (error?.baseError?.code === 20 || /contract not found/i.test(String(error?.message))) return false;
    throw error;
  }
}
export const balance = address => new Chain({ rpc: RPC, token: TOKEN }).balance(address);
export const strk = v => (Number(v / (STRK / 1000n)) / 1000).toString();

/** Sends calls in one transaction and waits for it. */
export async function send(signer, calls) {
  const { transaction_hash } = await signer.execute(calls.map(c => ({ contractAddress: c.contract_address, entrypoint: c.entry_point, calldata: c.calldata })));
  const receipt = await signer.provider.waitForTransaction(transaction_hash);
  if (receipt.execution_status === 'REVERTED') throw new Error(receipt.revert_reason);
  return transaction_hash;
}
