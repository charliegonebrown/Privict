// Signing in, adding and sending money, wallet extensions, wallet apps on phones, and private betting.
import { PRIVACY, SHADOW_NAME, STRK, hex, same } from './starknet.js';
import { accountWallet, accounts, canPasskey, codeOf, forget, isLive, keep, openPasskey } from './account.js';
import { LOGO, face, ic } from './icons.js';
import { S, builtIn, esc, onPhone, short, spendable, store, strk } from './state.js';
import { button, closer, open, sheet, shut, toast, working } from './ui.js';

const REASONS = { OWN_RESULT: 'You posted this result, so someone else has to rule on it.', NOT_OPERATOR: "This account isn't the admin.", NOT_OWNER: "This account isn't the admin.", NOT_ARBITER: "This account isn't the arbiter.", ARBITER_CANNOT_POST: 'You rule on disputes, so someone else has to post this result.', ARBITER_IS_OPERATOR: "The arbiter can't be the updater account.", ID_TAKEN: 'Another market was listed at the same moment. Try again.', NOT_ENOUGH_VOTES: "This pitch doesn't have enough votes.", BETTING_CLOSED: 'Betting has ended.', NOT_OPEN: 'This is no longer open.', ALREADY_VOTED: 'You already voted.', ALREADY_JOINED: 'You already joined this group.', ALREADY_OPENED: 'This pick is already open.', ALREADY_PAID: 'Everyone has already been paid.', JUDGE_IS_BETTING: "The judge can't be one of the people betting.", NOT_INVITED: "This link doesn't work. Ask for a new one.", JUDGE_TAKEN: 'Someone else is already the judge.', NOT_JUDGE: 'Only the judge can enter the result.', WINDOW_CLOSED: 'The time to dispute has passed.', WRONG_PICK: "That doesn't match the pick you sealed.", TOO_LATE: 'The time for this has passed.', STILL_BETTING: 'Wait until betting ends.', NOTHING_TO_CLAIM: 'There is nothing to collect.', VOTING_CLOSED: 'Voting has ended.', GROUP_FULL: 'This group is full.', NOT_PROPOSED: 'This result was already disputed or settled.', STAKE_TOO_BIG: 'The most you can stake at once is 10,000 STRK.', 'u256_sub Overflow': 'You need more test STRK.', 'insufficient balance': 'You need more test STRK.', 'exceed balance': 'You need more test STRK, including a little for the network fee.' };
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
/** Wallets can take a moment to appear on the page, so this only waits while the page is new. */
export async function findWallets(tries = Math.max(1, Math.ceil((1500 - performance.now()) / 150))) {
  for (let i = 0; i < tries && !injected().length; i++) await new Promise(r => setTimeout(r, 150));
  return injected();
}

// ---- connecting
export const LATER = ['Back in a few minutes', '<p>Privict is being upgraded. You can look around until betting opens again.</p>'];
// Links that open this page inside a wallet's app. Ready doesn't publish one.
const APPS = { braavos: ['Braavos', () => `https://link.braavos.app/dapp/${location.host}${location.pathname}`], xverse: ['Xverse', () => `https://connect.xverse.app/browser?url=${encodeURIComponent(location.href)}`] };
const GET = [['Ready X', 'https://chromewebstore.google.com/detail/dlcobpjiigpikoobohmabehhmhfoodbb'], ['Braavos', 'https://chromewebstore.google.com/detail/jnlgamecbpmbajjfhmmmlhejkemejdma']];
export const rememberApp = app => store.set('privict-app', app);

export const way = (a, id, icon, title, small = '', first = false) => `<button class="way${first ? ' first' : ''}" data-a="${a}" data-id="${esc(id)}"><span>${icon}</span><span><b>${title}</b>${small ? `<small>${small}</small>` : ''}</span></button>`;
const ADULTS = '<p class="sm dim">For people aged 18 and over.</p>';

/** Every way in, with the easiest first. `found` lists wallets in this browser. */
export function ways(found = []) {
  const mine = accounts().filter(a => a.ready);
  const wallets = found.map((w, i) => way('pick', i, /^data:image\//.test(w.icon || '') ? `<img src="${esc(w.icon)}" alt="" width="24" height="24">` : ic('key'), esc(w.name || w.id || 'Starknet wallet'))).join('');
  open(`<div class="st ways">${closer}<h2>${mine.length ? 'Welcome back' : 'Welcome to Privict'}</h2>
    ${mine.map((a, i) => way('continue', a.address, LOGO, 'Continue with your account', short(a.address), !i)).join('')}
    ${mine.length ? '' : way('open', '', LOGO, 'Open a free account', 'Takes a few seconds. No app, email or wallet.', true)}
    ${way('signin', '', ic('key'), mine.length ? 'Sign in to another account' : 'Sign in to your account', canPasskey() ? 'With your fingerprint, face or screen lock' : 'With your recovery code')}
    ${found.length ? `<p class="or">or use your wallet</p>${wallets}` : ''}
    <div class="acts links">${mine.length ? button('open', '', 'Open a new account', 'more') : ''}${found.length ? '' : button('wallets', '', 'Use a Starknet wallet', 'more')}</div>${ADULTS}</div>`);
}
/** For people who already have a Starknet wallet somewhere other than this browser. */
export function walletList() {
  const last = store.get('privict-app');
  const apps = Object.entries(APPS).sort(([a], [b]) => (b === last) - (a === last)).map(([id, [name, url]]) => `<a class="way" data-app="${id}" href="${esc(url())}"><span>${ic('out')}</span><b>Open in ${name}</b></a>`).join('');
  open(`<div class="st ways">${closer}<h2>Use a Starknet wallet</h2>${onPhone
    ? `<p class="dim">Open Privict inside your wallet's app. It connects by itself there.</p>${apps}${way('copy', location.href, ic('copy'), 'Copy link for the Ready app')}`
    : `<p class="dim">Add one of these to your browser, then come back here.</p>${GET.map(([name, url]) => `<a class="way" href="${url}" target="_blank" rel="noopener"><span>${ic('out')}</span><b>Get ${name}</b></a>`).join('')}`}
    <p class="sm dim">Set your wallet to Sepolia. The STRK here has no real value.</p></div>`);
}
/** Connects a wallet in this browser, or shows every way in. */
export async function connect(found = null) {
  if (S.soon || !S.chain) { sheet(...LATER); return false; }
  found ||= await findWallets();
  const last = found.find(w => (w.id || 'default') === store.get('privict-wallet')), list = last ? [last] : found;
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
  // Whoever uses this browser next can't open an account that needs a fingerprint. The others stay, so they aren't lost.
  if (builtIn() && S.wallet.account.kept === 'passkey') forget(S.me);
  if (S.me) { const { [S.me]: _, ...rest } = shadows(); store.save('privict-shadow', rest); }
  S.wallet = null; become(null); store.set('privict-wallet', '');
}
export async function rightNetwork(w) {
  const { chainId, network } = S.chain.config;
  if (same(await w.request({ type: 'wallet_requestChainId' }), chainId)) return;
  try { await w.request({ type: 'wallet_switchStarknetChain', params: { chainId } }); } catch { /* checked below */ }
  if (!same(await w.request({ type: 'wallet_requestChainId' }), chainId)) throw new Error(`Switch your wallet to ${network}, then try again.`);
}
/** Remembers what someone was doing, for when they have signed in or added money. `go` runs once `need` is there, and `again` checks first. */
export const plan = (need = 0n, what = '', go = null, again = go, fees = 0n) => { Object.assign(pay, { need, what, go, fees }); S.then = again; };
/**
 * Signs in if needed. Without a wallet here, people get an account on the way, so nobody has to know what a wallet is.
 * Returns true if they are in already. If not, the plan picks up where they left off.
 */
export async function needAccount(then = null, planned = false) {
  if (S.me) return true;
  if (S.soon || !S.chain) { sheet(...LATER); return false; }
  if (!planned) plan(0n, '', then);
  const found = await findWallets();
  if (!found.length) { if (accounts().some(a => a.ready)) ways(); else moneySheet(); return false; }
  if (!(await connect(found))) return false;
  S.then = null; return true;
}
export function resume() { const next = S.then; S.then = null; next?.(); }

// ---- Privict accounts
/** Goes into an account that somebody already has. Returns what went wrong, if anything. */
export async function enter(account) {
  working('Opening your account', 'One moment.');
  if (!(await isLive(account))) return 'none';
  await useWallet(accountWallet(keep({ ...account, kept: account.kept || accounts().find(a => same(a.address, account.address))?.kept || '', ready: true })), true);
  shut(); toast('Welcome back.'); resume();
  return '';
}
/** With a passkey if this device has any, or else with the recovery code. */
export async function signIn() {
  if (!canPasskey()) { codeForm(); return; }
  try {
    const account = await openPasskey();
    if (await enter(account)) { keep(account); sheet('No account yet', "<p>That passkey hasn't been used on Privict before. You can open a free account with it, or sign in another way.</p>", button('open', '', 'Open a free account', 'main') + button('usecode', '', 'Use a recovery code')); }
  } catch (error) { codeForm(error?.name === 'NotAllowedError' ? '' : `<p>${esc(reason(error))}</p>`); }
}
export const codeForm = (note = '') => open(`<form class="st" data-f="code">${closer}<h2>Sign in with your code</h2>${note}<label>Recovery code<input id="c-code" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="privict-account-…"></label><p class="sm dim">It's in your account on the phone or computer where you opened it. Tap your balance there.</p><p class="err" role="alert"></p><button class="main full">Open my account</button>${canPasskey() ? button('signin', '', 'Use my fingerprint, face or screen lock', 'more', 'type="button"') : ''}</form>`);
export const codeSheet = () => open(`<div class="st">${closer}<h2>Your recovery code</h2><p>It opens your account on another phone, or here if this browser is cleared. Keep it where only you can see it. <b>Anyone who has it can use your money.</b></p><textarea readonly rows="3">${esc(codeOf(S.wallet.account))}</textarea>${button('copycode', '', `${ic('copy')}Copy code`, 'main')}</div>`);

// ---- money in and out
export const AMOUNTS = [5, 10, 25];
/** What is being paid for, and what to do once the money is there. */
export const pay = { need: 0n, fees: 0n, what: '', go: null, amount: 10, plain: false };
const WHAT = {
  join: ['Add money to join', 'Joining costs', ' and join'], bet: ['Add money to bet', 'This bet costs', ' and bet'], bets: ['Add money to bet', 'These bets cost', ' and bet'], group: ['Add money to start', 'Your own stake is', ' and create it'], judge: ['Add money', '', ''],
  '': ['Add money', '', ''],
};
const missing = () => { const has = (S.me && spendable()) || 0n; return pay.need > has ? pay.need - has : 0n; };
/** Can what is missing be added in one go? */
export const canAdd = () => missing() <= BigInt(AMOUNTS.at(-1)) * STRK;
export function moneyHTML() {
  const { need, fees, amount } = pay, [title, costs, verb] = WHAT[pay.what], short = missing(), left = BigInt(amount) * STRK - short, fresh = !S.me;
  return `<form class="st" data-f="money">${closer}<h2>${need || !fresh ? title : 'Open a free account'}</h2>
    <p>${need ? `${costs} <b>${strk(need - fees)} STRK</b>${fees ? `, and up to ${strk(fees)} more goes to network fees` : ''}.${short < need ? ` You have ${strk(need - short)}.` : ''} ` : ''}How much do you want to ${need || !fresh ? 'add' : 'start with'}?</p>
    <div class="chips three" role="group" aria-label="Amount">${AMOUNTS.map(n => button('amount', n, `${n} STRK`, n === amount ? 'on' : '', `type="button" aria-pressed="${n === amount}" ${BigInt(n) * STRK < short ? 'disabled' : ''}`)).join('')}</div>
    <div class="note sm"><p>STRK is the coin Privict uses. This is test STRK, so adding it is free.${need && left ? ` You'll have <b>${strk(left)} STRK</b> left over for other bets.` : ''}</p></div>
    ${fresh ? `<p class="sm dim">${canPasskey() && !pay.plain ? 'This also makes your account. You open it with your fingerprint, face or screen lock.' : 'This also makes your account.'} For people aged 18 and over.</p>` : ''}
    <p class="err" role="alert"></p><button class="main full">${fresh && !need ? 'Open my account' : `Add ${amount} STRK${verb}`}</button>
    ${fresh ? `<div class="acts links">${button('signin', '', 'I already have an account', 'more', 'type="button"')}${button('wallets', '', 'Use a Starknet wallet', 'more', 'type="button"')}</div>` : button('receive', '', 'Send it from another wallet instead', 'more', 'type="button"')}</form>`;
}
/** Asks how much to add. For newcomers, adding money is also what makes their account. */
export function moneySheet() {
  const short = missing();
  pay.amount = short ? AMOUNTS.find(n => BigInt(n) * STRK >= short) || AMOUNTS.at(-1) : 10;
  open(moneyHTML());
}
const fullAddress = a => '0x' + hex(a).slice(2).padStart(64, '0');
export async function receiveSheet() {
  const { qr } = await import('./qr.js');
  open(`<div class="st">${closer}<h2>Send it from another wallet</h2><p>Send test STRK to this address from any Starknet wallet. It shows up here by itself.</p>${qr(fullAddress(S.me))}<p class="note sm wrap">${fullAddress(S.me)}</p>${button('copy', fullAddress(S.me), `${ic('copy')}Copy address`, 'main')}<p class="sm dim">Only send STRK on Starknet Sepolia. Anything else would be lost.</p></div>`);
}
export const sendSheet = () => open(`<form class="st" data-f="sendout">${closer}<h2>Send money</h2><p>You have <b>${strk(spendable() || 0n)} STRK</b>.</p><label>To this Starknet address<input id="s-to" required autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="0x…"></label><label>How much STRK<input id="s-n" inputmode="decimal" required autocomplete="off" placeholder="0"></label>${button('sendall', '', 'Send all of it', 'more', 'type="button"')}<p class="err" role="alert"></p><button class="main full">Continue</button></form>`);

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
export async function unlock(then = null) {
  if (S.secret) return true;
  if (!S.me && !(await findWallets()).length) { sheet('Private bets need a wallet app', '<p>They work with the latest Ready X or Xverse. You can bet publicly without one.</p>', button('wallets', '', 'Use a Starknet wallet', 'main')); return false; }
  if (!(await needAccount(then))) return false;
  if (!(await canHide())) { sheet('Private bets need a wallet app', `<p>${builtIn() ? "A Privict account can't hide your address." : "This wallet can't do it yet."} Private betting works with the latest Ready X or Xverse. You can keep betting publicly here.</p>`); return false; }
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
  const own = S.wallet.account;
  open(`<div class="st">${closer}<div class="who">${face(S.me, 44)}<div><b>${own ? 'Your account' : esc(S.wallet.name || 'Your wallet')}</b><span class="sm dim">${short(S.me)}</span></div></div>
    <p class="huge">${S.balance === null ? '…' : strk(spendable())} <small>test STRK</small></p>
    ${own ? `<div class="two">${button('add', '', `${ic('plus')}Add money`, 'main')}${button('sendout', '', `${ic('share')}Send money`)}</div>${own.kept ? '' : `<div class="note"><p><b>Save your account</b></p><p class="sm">Right now it's only in this browser. If the browser is cleared, it's gone.</p>${button('code', '', 'Get my recovery code')}</div>`}` : ''}
    <div class="stack">${own ? '' : `<a class="btn" href="https://faucet.starknet.io" target="_blank" rel="noopener">${ic('plus')}Get free test STRK</a>`}${button('copy', S.me, `${ic('copy')}Copy address`)}${own?.kept ? button('code', '', `${ic('key')}Recovery code`) : ''}${admin}${button('disconnect', '', own ? 'Sign out' : 'Disconnect', 'quiet')}</div>
    ${own?.kept === 'passkey' ? '<p class="sm dim">Your fingerprint, face or screen lock opens this account on any device that shares your passkeys.</p>' : ''}</div>`);
}
