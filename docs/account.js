// Privict accounts, for people without a Starknet wallet. The key is made on their device and never leaves it.
import { ACCOUNT_CLASS, hex, pickSalt, same } from './starknet.js';
import { S, store } from './state.js';

/** The parts of the Starknet library that make keys and sign. Only loaded when they're needed. */
export const signer = () => import('./signer.js');
const random = size => crypto.getRandomValues(new Uint8Array(size));
const keyFrom = async bytes => '0x' + (await signer()).ec.starkCurve.grindKey([...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join(''));
const addressOf = async pub => (await signer()).hash.calculateContractAddressFromHash(pub, ACCOUNT_CLASS, [pub], 0);
/** The account that a key controls. It has the same address on every Starknet network. */
async function accountOf(key, more) {
  const pub = (await signer()).ec.starkCurve.getStarkKey(key);
  return { key, pub, address: hex(await addressOf(pub)), ...more };
}

// ---- accounts this browser knows, with the one used last first. `ready` means it is on Starknet.
// `kept` says how its owner can get back in from another device: 'passkey', 'code', or not at all yet.
const LIST = 'privict-accounts';
export const accounts = () => {
  const old = store.read('privict-practice'); // from before there could be several
  return store.read(LIST) || (old?.key && old.address ? [{ ...old, address: hex(old.address), kept: '' }] : []);
};
export function keep(account) {
  store.save(LIST, [account, ...accounts().filter(a => !same(a.address, account.address))]);
  if (accounts()[0]?.key !== account.key) throw new Error("This browser doesn't let Privict save anything, so an account wouldn't last here. Leave private browsing and try again.");
  return account;
}
export const forget = address => store.save(LIST, accounts().filter(a => !same(a.address, address)));

// ---- passkeys. Each one holds a secret that only this site can ask for, and that is the same on every device it
// syncs to. The account's key is made from it, so a fingerprint, face or screen lock is all it takes to get back in.
let able = false;
(async () => {
  try { able = await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable() && (await PublicKeyCredential.getClientCapabilities?.())?.['extension:prf'] !== false; } catch { /* none here */ }
})();
export const canPasskey = () => able;
const extensions = { prf: { eval: { first: new TextEncoder().encode('Privict account v1') } } }, timeout = 180000;
const answer = credential => credential?.getClientExtensionResults().prf || {};
const ask = async allowCredentials => answer(await navigator.credentials.get({ publicKey: { challenge: random(32), allowCredentials, userVerification: 'required', extensions, timeout } })).results?.first;
async function newPasskey() {
  const name = `Privict account, ${new Date().toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const made = await navigator.credentials.create({ publicKey: {
    rp: { name: 'Privict' }, user: { id: random(16), name, displayName: name }, challenge: random(32), pubKeyCredParams: [-7, -257].map(alg => ({ type: 'public-key', alg })),
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' }, extensions, timeout,
  } });
  const { enabled, results } = answer(made);
  if (results?.first) return results.first;
  // Some devices only give the secret when signing in, so they ask a second time.
  if (enabled) return ask([{ type: 'public-key', id: made.rawId }]);
  // This one can't do it at all. The passkey would be no use, so let the device tidy it away.
  try { PublicKeyCredential.signalUnknownCredential?.({ rpId: location.hostname, credentialId: made.id })?.catch(() => {}); } catch { /* it just stays in their list */ }
  return null;
}

/** Makes an account, with a passkey if asked. Without one, it is kept in this browser until its owner saves the code. */
export async function createAccount(withPasskey) {
  const start = performance.now();
  let secret = null;
  if (withPasskey) try { secret = await newPasskey(); } catch (error) {
    // Browsers inside other apps refuse at once, without asking anyone. Any later, and a person said no.
    if (performance.now() - start > 1000) throw Object.assign(error, { declined: true });
  }
  return keep(await accountOf(await keyFrom(secret || random(32)), { kept: secret ? 'passkey' : '' }));
}
/** The account behind a passkey, made here or on another device. */
export async function openPasskey() {
  const secret = await ask([]);
  if (!secret) throw new Error("This browser can't open accounts that way. Use your phone's main browser, or your recovery code.");
  return accountOf(await keyFrom(secret), { kept: 'passkey' });
}

// ---- the recovery code is the key itself, for people without a passkey
export const codeOf = account => `privict-account-${account.key.slice(2).padStart(64, '0')}`;
export async function openCode(text) {
  const key = text.trim().match(/^privict-account-([0-9a-f]{64})$/i)?.[1];
  try { return await accountOf(hex('0x' + key), { kept: 'code' }); } catch { return null; }
}

/** True once the account is on Starknet. */
export async function isLive({ address }) {
  try { await S.chain.rpc('starknet_getClassHashAt', { block_id: 'latest', contract_address: address }); return true; } catch (error) { if (error.code === 20) return false; throw error; }
}
/**
 * Adds money to an account, and puts the account on Starknet the first time. On the test network the money is free
 * and comes from Privict. For real money, this is the one place where a card or bank payment would come in.
 * Someone who won't bet can add 0, and then only gets enough for network fees.
 */
export async function addMoney(account, amount) {
  const res = await fetch('/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: account.pub, amount }), signal: AbortSignal.timeout(90000) }).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!res?.ok || !same(data?.address, account.address)) throw new Error(data?.error || "Adding money isn't working right now. Try again in a minute.");
  if (data.hash) await S.chain.wait(data.hash);
  return keep({ ...account, ready: true });
}

/** Behaves like a wallet, so the rest of the app doesn't have to know the difference. */
export function accountWallet(account) {
  const { key, address } = account;
  let sender;
  const connect = async () => {
    // A quick read first, so the account uses a node that is answering.
    await S.chain.rpc('starknet_blockNumber', []);
    const { Account, RpcProvider } = await signer();
    return new Account({ provider: await RpcProvider.create({ nodeUrl: S.chain.config.rpc[S.chain.node] }), address, signer: key });
  };
  return { id: 'practice', name: 'Privict account', account, request: async ({ type, params }) => {
    if (type === 'wallet_requestAccounts') return [address];
    if (type === 'wallet_requestChainId') return S.chain.config.chainId;
    if (type === 'wallet_supportedWalletApi') return [];
    if (type === 'wallet_addInvokeTransaction') {
      const calls = params.calls.map(c => ({ contractAddress: c.contract_address, entrypoint: c.entry_point, calldata: c.calldata }));
      try { sender ||= await connect(); return await sender.execute(calls, { tip: 0n }); } catch (error) { sender = null; throw error; }
    }
    throw new Error("A Privict account can't do this. Use a Starknet wallet instead.");
  } };
}

let house = null;
/** The salt that seals this account's pick in a group. Privict's updater can work out the same one, so it can open the pick. */
export async function ownSalt(inviteKey) {
  if (!house) {
    const pub = hex((await S.chain.call(S.chain.config.house, 'get_public_key')).felt());
    if (!same(await addressOf(pub), S.chain.config.house)) throw new Error("Starknet didn't answer properly. Try again.");
    house = pub;
  }
  return pickSalt((await signer()).ec, S.wallet.account.key, house, inviteKey);
}
