// Accounts and sending for the deployment, the keeper and admin actions.
import { scryptSync } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Account, RpcProvider, ec, hash } from 'starknet';
import { Chain, STRK } from '../docs/starknet.js';

export const CHAIN_FILE = new URL('../docs/chain.json', import.meta.url);
export const FEED_FILE = new URL('../docs/markets.json', import.meta.url);
export const TOKEN = '0x4718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d';
export const RPC = process.env.RPC_URL ? [process.env.RPC_URL]
  : ['https://api.cartridge.gg/x/starknet/sepolia/rpc/v0_10', 'https://sepolia.nodes.starknet.org/rpc/v0_10', 'https://starknet-sepolia-rpc.publicnode.com'];
// OpenZeppelin account, already on Sepolia.
const ACCOUNT_CLASS = '0x5b4b537eaa2399e3aa99c4e2e0208ebd6c71bc1467938cd52c798c601e43564';

export const readJson = file => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
export const saveJson = (file, data) => writeFileSync(file, JSON.stringify(data, null, 1) + '\n');
/** Shows a message on the run's summary page as well as in the log. */
export function say(message) {
  console.log(message);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, message + '\n\n');
}

export async function connect() {
  let last;
  for (const nodeUrl of RPC) try { return await RpcProvider.create({ nodeUrl }); } catch (error) { last = error; }
  throw last;
}

/** Turns the PRIVICT_SECRET text into separate accounts, so no wallet key is needed. */
export function account(provider, role) {
  const secret = (process.env.PRIVICT_SECRET || '').trim();
  if (secret.length < 24) throw new Error('Add a repository secret named PRIVICT_SECRET with at least 24 random characters.');
  const key = '0x' + ec.starkCurve.grindKey(scryptSync(secret, 'privict-sepolia-' + role, 32).toString('hex'));
  const pub = ec.starkCurve.getStarkKey(key);
  const address = hash.calculateContractAddressFromHash(pub, ACCOUNT_CLASS, [pub], 0);
  const signer = new Account({ provider, address, signer: key });
  return Object.assign(signer, {
    async ensureDeployed() {
      try { await provider.getClassHashAt(address); return; } catch { /* not deployed yet */ }
      const { transaction_hash } = await signer.deploySelf({ classHash: ACCOUNT_CLASS, constructorCalldata: [pub], addressSalt: pub });
      await provider.waitForTransaction(transaction_hash);
    },
  });
}

export const balance = address => new Chain({ rpc: RPC, token: TOKEN }).balance(address);
export const strk = v => (Number(v / (STRK / 1000n)) / 1000).toString();

/** Sends calls in one transaction and waits for it. */
export async function send(signer, calls) {
  const { transaction_hash } = await signer.execute(calls.map(c => ({ contractAddress: c.contract_address, entrypoint: c.entry_point, calldata: c.calldata })));
  const receipt = await signer.provider.waitForTransaction(transaction_hash);
  if (receipt.execution_status === 'REVERTED' || receipt.isReverted?.()) throw new Error(receipt.revert_reason);
  return transaction_hash;
}
