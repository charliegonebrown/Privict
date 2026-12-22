// Connecting: practice accounts, wallet extensions, wallet apps on phones, and private betting.
import { PRIVACY, SHADOW_NAME, hex, same } from './starknet.js';
import { LOGO, face, ic } from './icons.js';
import { S, esc, onPhone, short, store, strk } from './state.js';
import { button, closer, open, sheet, shut, toast, working } from './ui.js';

const REASONS = { OWN_RESULT: 'You posted this result, so someone else has to rule on it.', NOT_OPERATOR: "This account isn't the admin.", NOT_OWNER: "This account isn't the admin.", NOT_ARBITER: "This account isn't the arbiter.", ARBITER_CANNOT_POST: 'You rule on disputes, so someone else has to post this result.', ARBITER_IS_OPERATOR: "The arbiter can't be the updater account.", ID_TAKEN: 'Another market was listed at the same moment. Try again.', NOT_ENOUGH_VOTES: "This pitch doesn't have enough votes.", BETTING_CLOSED: 'Betting has closed.', NOT_OPEN: 'This is no longer open.', ALREADY_VOTED: 'You already voted.', ALREADY_JOINED: 'You already joined this group.', ALREADY_OPENED: 'This pick is already open.', ALREADY_PAID: 'Everyone has already been paid.', JUDGE_IS_BETTING: "The judge can't be one of the people betting.", NOT_INVITED: "This invite link isn't right. Ask for it again.", WINDOW_CLOSED: 'The time to dispute has passed.', WRONG_PICK: "That doesn't match the pick you sealed.", TOO_LATE: 'The time for this has passed.', STILL_BETTING: 'Wait until betting closes.', NOTHING_TO_CLAIM: 'There is nothing to collect.', VOTING_CLOSED: 'Voting has closed.', GROUP_FULL: 'This group is full.', NOT_PROPOSED: 'This result was already disputed or settled.', STAKE_TOO_BIG: 'The most you can stake at once is 10,000 STRK.', 'u256_sub Overflow': 'You need more test STRK.', 'insufficient balance': 'You need more test STRK.', 'exceed balance': 'You need more test STRK, including a little for the network fee.' };
export function reason(error) {
  if (error?.code === 118) return 'Set up the private balance in your wallet first, then try again.';
  if (error?.code === 119) return 'Your private balance is too low for this and its fee. Move more STRK into it in your wallet.';
  if (error?.code === 120) return 'Your wallet stopped this because it could link your bet to you.';
  const raw = [error?.message, error?.data && JSON.stringify(error.data), error?.baseError && JSON.stringify(error.baseError), typeof error === 'string' ? error : ''].join(' ');
  for (const [code, words] of Object.entries(REASONS)) if (raw.includes(code) || raw.includes([...code].map(c => c.charCodeAt(0).toString(16)).join(''))) return words;
  if (error?.code === 113 || /abort|reject|refus|denied|cancel/i.test(raw)) return 'Cancelled in your wallet.';
  if (/failed to fetch|networkerror|timed? ?out|load failed/i.test(raw)) return "Starknet didn't answer. Check your connection and try again.";
  return String(error?.message || 'Something went wrong. Try again.').slice(0, 160);
}

// ---- wallets already in the browser
// Some wallets announce themselves instead of adding an object to the page. These are wrapped to look the same.
const announced = [];
const announce = { register: (...list) => {
  for (const w of list) {
    const api = w?.features?.['starknet:walletApi'];
    if (api?.request && !announced.some(x => x.name === w.name)) announced.push({ id: api.id || w.name, name: w.name, request: q => api.request(q), on: (name, fn) => { if (name === 'accountsChanged') w.features['standard:events']?.on('change', e => { if (e.accounts) fn(e.accounts.map(a => a.address)); }); } });
  }
  return () => {};
} };
addEventListener('wallet-standard:register-wallet', e => { try { e.detail(announce); } catch { /* not a wallet we can use */ } });
dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: announce }));
export function injected() {
  const seen = new Set(), list = [];
  for (const key of Object.getOwnPropertyNames(window)) {
    if (!key.startsWith('starknet')) continue;
    const w = window[key];
    if (w && typeof w.request === 'function' && !seen.has(w.id || w)) { seen.add(w.id || w); list.push(w); }
  }
  return [...list, ...announced.filter(a => !list.some(w => w.id === a.id || w.name === a.name))];
}
/** Wallets can take a moment to appear on the page. */
export async function findWallets(tries = 8) {
  for (let i = 0; i < tries && !injected().length; i++) await new Promise(r => setTimeout(r, 150));
  return injected();
}

// ---- practice accounts. The key is made here, stays in this browser, and only ever controls test STRK.
const KEY = 'privict-practice';
export const practiceSaved = () => store.read(KEY);
/** The parts of the Starknet library that make keys and sign. Only loaded when they're needed. */
export const signer = () => import('./signer.js');
async function giveSTRK(pub) {
  const res = await fetch('/start', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: pub }), signal: AbortSignal.timeout(90000) }).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!res?.ok || !data?.address) throw new Error(data?.error || "Practice accounts aren't answering right now. Try again in a minute, or connect a wallet.");
  if (data.hash) await S.chain.wait(data.hash);
  return data;
}
/** Behaves like a wallet, so the rest of the app doesn't have to know the difference. */
export function practiceWallet() {
  const { key, address } = practiceSaved();
  let account;
  const sign = async () => {
    // A quick read first, so the account uses a node that is answering.
    await S.chain.rpc('starknet_blockNumber', []);
    const { Account, RpcProvider } = await signer();
    return new Account({ provider: await RpcProvider.create({ nodeUrl: S.chain.config.rpc[S.chain.node] }), address, signer: key });
  };
  return { id: 'practice', name: 'Practice account', practice: true, request: async ({ type, params }) => {
    if (type === 'wallet_requestAccounts') return [address];
    if (type === 'wallet_requestChainId') return S.chain.config.chainId;
    if (type === 'wallet_supportedWalletApi') return [];
    if (type === 'wallet_addInvokeTransaction') {
      const calls = params.calls.map(c => ({ contractAddress: c.contract_address, entrypoint: c.entry_point, calldata: c.calldata }));
      try { account ||= await sign(); return await account.execute(calls, { tip: 0n }); } catch (error) { account = null; throw error; }
    }
    throw new Error("A practice account can't do this. Connect a wallet instead.");
  } };
}
export async function startPractice() {
  if (S.busy) return false;
  S.busy = true;
  try {
    let saved = practiceSaved();
    if (!saved?.ready) {
      working('Setting up your account', 'This takes about 15 seconds. Keep this page open.');
      const { ec } = await signer();
      if (!saved) {
        const key = '0x' + ec.starkCurve.grindKey([...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join(''));
        // Saved before anything is sent, so the account can't be lost halfway.
        saved = { key, pub: ec.starkCurve.getStarkKey(key) }; store.save(KEY, saved);
        if (!practiceSaved()) throw new Error("This browser doesn't let Privict save anything, so a practice account wouldn't last. Leave private browsing, or connect a wallet.");
      }
      const { address, amount } = await giveSTRK(saved.pub);
      store.save(KEY, { ...saved, address, ready: true });
      S.busy = false;
      await useWallet(practiceWallet(), true); shut();
      toast(amount ? `You have ${amount} test STRK to play with.` : 'Welcome back.');
    } else { working('Opening your account', ''); S.busy = false; await useWallet(practiceWallet(), true); shut(); }
    resume();
    return true;
  } catch (error) { sheet("That didn't work", `<p>${esc(reason(error))}</p>`); return false; } finally { S.busy = false; }
}
/** More test STRK for a practice account that is nearly empty, once a day. */
export async function refill() {
  if (S.busy) return;
  S.busy = true;
  try { working('Getting test STRK', 'This takes about 15 seconds.'); const { amount } = await giveSTRK(practiceSaved().pub); await S.load(); shut(); toast(amount ? `Added ${amount} test STRK.` : 'You still have enough. You can get more when you have less than 3 STRK.'); } catch (error) { sheet("That didn't work", `<p>${esc(reason(error))}</p>`); } finally { S.busy = false; }
}

// ---- connecting
export const LATER = ['Back in a few minutes', '<p>Privict is being upgraded. You can look around until betting opens again.</p>'];
// Links that open this page inside a wallet's app. Ready doesn't publish one.
const APPS = { braavos: ['Braavos', () => `https://link.braavos.app/dapp/${location.host}${location.pathname}`], xverse: ['Xverse', () => `https://connect.xverse.app/browser?url=${encodeURIComponent(location.href)}`] };
const GET = [['Ready X', 'https://chromewebstore.google.com/detail/dlcobpjiigpikoobohmabehhmhfoodbb'], ['Braavos', 'https://chromewebstore.google.com/detail/jnlgamecbpmbajjfhmmmlhejkemejdma']];
export const rememberApp = app => store.set('privict-app', app);

/** Every way in, with the easiest first. `found` lists wallets in this browser. */
export function ways(found = []) {
  const saved = practiceSaved(), last = store.get('privict-app');
  const apps = Object.entries(APPS).sort(([a], [b]) => (b === last) - (a === last)).map(([id, [name, url]]) => `<a class="way" data-app="${id}" href="${esc(url())}"><span>${ic('out')}</span><b>Open in ${name}</b></a>`).join('');
  const wallets = found.map((w, i) => `<button class="way" data-a="pick" data-id="${i}"><span>${/^data:image\//.test(w.icon || '') ? `<img src="${esc(w.icon)}" alt="" width="24" height="24">` : ic('key')}</span><b>${esc(w.name || w.id || 'Starknet wallet')}</b></button>`).join('');
  const other = found.length ? wallets : onPhone
    ? `${apps}<button class="way" data-a="copy" data-id="${esc(location.href)}"><span>${ic('copy')}</span><b>Copy link for the Ready app</b></button>`
    : GET.map(([name, url]) => `<a class="way" href="${url}" target="_blank" rel="noopener"><span>${ic('out')}</span><b>Get ${name}</b></a>`).join('');
  open(`<div class="st ways">${closer}<h2>${found.length ? 'Choose how to play' : 'Start playing'}</h2>
    <button class="way first" data-a="practice"><span>${LOGO}</span><span><b>${saved?.ready ? 'Continue with your practice account' : 'Use a practice account'}</b><small>${saved?.ready ? esc(short(saved.address)) : '20 free test STRK. No wallet or app needed.'}</small></span></button>
    <p class="or">${found.length ? 'or use your wallet' : onPhone ? 'or open Privict in your wallet app' : 'or use a Starknet wallet'}</p>${other}
    <p class="sm dim">Privict runs on a test network. Set your wallet to Sepolia. The STRK has no real value.</p></div>`);
}
export async function connect() {
  if (S.soon || !S.chain) { sheet(...LATER); return false; }
  const found = await findWallets(), last = found.find(w => (w.id || 'default') === store.get('privict-wallet')), list = last ? [last] : found;
  // One wallet in this browser: connect to it straight away.
  if (list.length !== 1) { ways(list); return false; }
  try { await useWallet(list[0], false); return true; } catch (error) { toast(esc(reason(error))); return false; }
}
export async function useWallet(w, silent) {
  const accounts = await w.request({ type: 'wallet_requestAccounts', params: { silent_mode: silent } });
  if (!accounts?.length) { if (silent) return; throw new Error('No account was shared.'); }
  if (!silent) await rightNetwork(w);
  S.wallet = w; become(accounts[0]); store.set('privict-wallet', w.id || 'default');
  w.on?.('accountsChanged', a => { if (S.wallet === w) { become(a?.[0]); S.load(); } });
  S.draw(); await S.load();
}
/** Switches to another account, or to none. */
function become(address) {
  S.me = address ? hex(address) : null;
  S.balance = null; S.positions = []; S.groups = []; S.votes = []; S.roles = null; recall();
}
export function disconnect() {
  if (S.me) { const { [S.me]: _, ...rest } = shadows(); store.save('privict-shadow', rest); }
  S.wallet = null; become(null); store.set('privict-wallet', '');
}
export async function rightNetwork(w) {
  const { chainId, network } = S.chain.config;
  if (same(await w.request({ type: 'wallet_requestChainId' }), chainId)) return;
  try { await w.request({ type: 'wallet_switchStarknetChain', params: { chainId } }); } catch { /* checked below */ }
  if (!same(await w.request({ type: 'wallet_requestChainId' }), chainId)) throw new Error(`Switch your wallet to ${network}, then try again.`);
}
/** Connects if needed. `then` picks up where the person left off when connecting takes a detour through a dialog. */
export async function needWallet(then = null) { if (S.me) return true; S.then = then; if (!(await connect())) return false; S.then = null; return true; }
export function resume() { const next = S.then; S.then = null; next?.(); }

// ---- private betting, through Starknet's privacy pool. The wallet keeps the keys and makes the proofs.
const shadows = () => store.read('privict-shadow', {});
/** Finds this account's private betting address if this device already knows it. */
export function recall() {
  const address = S.me && shadows()[S.me];
  S.secret = address ? { address, positions: [], loose: 0n } : null; S.hide = false;
}
export const hasPrivacy = () => !!S.chain && !!PRIVACY[hex(S.chain.config.chainId)];
async function canHide() {
  try { return (await S.wallet.request({ type: 'wallet_supportedWalletApi' })).some(v => { const [a, b, c] = String(v).split('.').map(Number); return a > 0 || b > 10 || (b === 10 && c >= 4); }); } catch { return false; }
}
/** Asks the wallet which private address belongs to this person here. Returns true when private betting is ready. */
export async function unlock() {
  if (S.secret) return true;
  if (!(await needWallet())) return false;
  if (!(await canHide())) { sheet('Private bets need a wallet app', `<p>${S.wallet.practice ? "A practice account can't hide your address." : "This wallet can't do it yet."} Private betting works with the latest Ready X or Xverse. You can keep betting publicly here.</p>`); return false; }
  const account = S.me;
  try {
    working('Check your wallet', 'It may ask to share your private betting address with Privict.');
    await rightNetwork(S.wallet);
    const address = await S.chain.shadowAddress(await S.wallet.request({ type: 'wallet_strk20ShadowAccountCommitment', params: { dapp_name: SHADOW_NAME } }));
    if (account !== S.me) { shut(); return false; }
    store.save('privict-shadow', { ...shadows(), [S.me]: address });
    recall(); await S.load(); shut();
    return true;
  } catch (error) {
    if (error?.code === 118) sheet('Set up your private balance', '<ol class="plain"><li>Open Ready X or Xverse and set it to Sepolia.</li><li>Find its private or shielded balance, and move some test STRK there. Allow extra for fees.</li><li>Save the viewing key backup your wallet offers.</li><li>Come back here and try again.</li></ol>');
    else sheet("That didn't work", `<p>${esc(reason(error))}</p>`);
    return false;
  }
}

// ---- the account sheet
export function accountSheet(admin) {
  const p = S.wallet.practice;
  open(`<div class="st">${closer}<div class="who">${face(S.me, 44)}<div><b>${p ? 'Practice account' : esc(S.wallet.name || 'Your wallet')}</b><span class="sm dim">${short(S.me)}</span></div></div>
    <p class="huge">${S.balance === null ? '…' : strk(S.balance)} <small>test STRK</small></p>
    ${p ? `<p class="sm dim">This account lives in this browser only. If you clear your browser data, it's gone. It can only hold test STRK.</p>` : ''}
    <div class="stack">${p ? button('refill', '', `${ic('plus')}Get more test STRK`) : `<a class="btn" href="https://faucet.starknet.io" target="_blank" rel="noopener">${ic('plus')}Get free test STRK</a>`}${button('copy', S.me, `${ic('copy')}Copy address`)}${admin}${p ? button('ways', '', `${ic('key')}Use a wallet instead`) : ''}${button('disconnect', '', 'Disconnect', 'quiet')}</div></div>`);
}
