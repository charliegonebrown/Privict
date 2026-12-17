// The updater's account, and sending transactions.
import { scryptSync } from 'node:crypto';
import { Account, RpcProvider, ec, hash } from 'starknet';
import { Chain, STRK } from '../docs/starknet.js';

export const TOKEN = '0x4718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d';
export const RPC = process.env.RPC_URL ? [process.env.RPC_URL]
  : ['https://sepolia.nodes.starknet.org/rpc/v0_10', 'https://starknet-sepolia-rpc.publicnode.com', 'https://api.cartridge.gg/x/starknet/sepolia/rpc/v0_10'];
// OpenZeppelin account, already on Sepolia.
const ACCOUNT_CLASS = '0x5b4b537eaa2399e3aa99c4e2e0208ebd6c71bc1467938cd52c798c601e43564';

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

/** Makes the updater's account from PRIVICT_SECRET. The same secret always gives the same account. */
export function updater(provider) {
  const secret = (process.env.PRIVICT_SECRET || '').trim();
  if (secret.length < 24) throw new Error('PRIVICT_SECRET is missing, or shorter than 24 characters.');
  const key = '0x' + ec.starkCurve.grindKey(scryptSync(secret, 'privict-sepolia-updater', 32).toString('hex'));
  const pub = ec.starkCurve.getStarkKey(key);
  const address = hash.calculateContractAddressFromHash(pub, ACCOUNT_CLASS, [pub], 0);
  const signer = new Account({ provider, address, signer: key });
  return Object.assign(signer, {
    async ensureDeployed() {
      if (await exists(provider, address)) return;
      const { transaction_hash } = await signer.deploySelf({ classHash: ACCOUNT_CLASS, constructorCalldata: [pub], addressSalt: pub });
      await provider.waitForTransaction(transaction_hash);
    },
  });
}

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
