import { Chain, DAY, PRIVACY, SHADOW_NAME, STRK, creatorPart, hex, newSalt, payout, posterPart, same, seal, shadow, tx } from './starknet.js';
import { SOURCES, pitchProblem, site } from './pitch.js';
import { searchQuery, suggest } from './match.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const wide = matchMedia('(min-width:1000px)');
const CATS = ['Sport', 'Crypto', 'Politics', 'World', 'Entertainment', 'Tech', 'Crime', 'Gossip'];
const TABS = { markets: 'Markets', pitch: 'Pitch', groups: 'Groups', bets: 'My bets' };
const SORTS = { popular: 'Popular', soon: 'Closing soon', fresh: 'New', ended: 'Ended' };
const STAKES = [1, 2, 10].map(n => BigInt(n) * STRK);
// Same rule as the importer: no bets on people being hurt, or on their private lives.
const BLOCKED = /\b(die|dies|died|deaths?|dead|kill\w*|murdered|assassin\w*|shot|shooting|stab\w*|kidnap\w*|suicide|overdose|injur\w*|rap(e|ed|ist)|affairs?|cheat\w*|sex\w*|nudes?|pregnan\w*|abortion|cancer|diagnos\w*)\b/i;

const P = { back: 'M15 5l-7 7 7 7', All: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', Sport: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8l4 3-1.5 4.5h-5L8 11zM12 3v5M16 11l4.6-1.5M14.5 15.5l2.7 4M9.5 15.5l-2.7 4M8 11L3.4 9.5', Crypto: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7l4 5-4 5-4-5z', Politics: 'M3 9l9-5 9 5zM5 9v8M10 9v8M14 9v8M19 9v8M3 20h18', World: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18', Entertainment: 'M4 10h16v10H4zM4 10l-.6-3.6L18.7 4l.6 3.5zM9 6l2.5 3.5M14 5l2.5 3.5', Tech: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4', Crime: 'M12 4v16M7 20h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z', Gossip: 'M4 5h16v11h-8l-5 4v-4H4zM8 9h8M8 12h5', markets: 'M5 19V11M12 19V5M19 19v-6', pitch: 'M4 10v4l11 5V5zM15 9a3 3 0 0 1 0 6M7 15.5V20h3v-3', groups: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6.5 6.5 0 0 1 3.5 6', bets: 'M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM14 6v12' };
const ic = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k]}"/></svg>`;
const tile = c => `<span class="ic">${ic(c)}</span>`;
const ENV = '<svg viewBox="0 0 46 34" role="img" aria-label="Sealed pick"><rect width="46" height="34" rx="5" fill="#e08aff"/><path d="M0 4l23 17L46 4v25a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5z" fill="#c200fb"/><path d="M1 3l22 17L45 3" fill="#f0bfff"/><circle cx="23" cy="20" r="6" fill="#00120b"/></svg>';

// ---- state
let chain = null, feed = new Map(), wallet = null, me = null, clock = 0;
let roles = null;
const details = [];
let markets = [], positions = [], pitches = [], votes = [], groups = [], balance = null, target = 10;
// Private betting: the address that bets for this person, its positions and any STRK left in it.
let secret = null, hide = false, privacyFee = null;
let tab = 'markets', cat = 'All', sort = 'popular', openId = 0, lastScroll = 0, slip = null, ready = false, failed = false, busy = false, toastTimer;
const now = () => Math.floor(Date.now() / 1000) + clock;

// ---- formatting
const strk = v => { const n = Number((v * 100n) / STRK) / 100; return n.toLocaleString('en', { maximumFractionDigits: n < 100 ? 2 : 0 }); };
const short = a => '0x' + hex(a).slice(2).padStart(64, '0').slice(0, 4) + '…' + hex(a).slice(-4);
const when = t => new Date(t * 1000).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' });
const exact = t => new Date(t * 1000).toLocaleString('en', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const side = yes => (yes ? 'YES' : 'NO');
const isOpen = m => m.status === 'open' && m.close > now();
const find = id => markets.find(m => m.id === Number(id));
const pot = m => m.yes + m.no;
/** YES share of the pool, or the guide odds until someone bets. */
const pct = m => (pot(m) ? Math.round(Number((m.yes * 1000n) / pot(m)) / 10) : m.guide);
const toast = html => { $('toast').innerHTML = html; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').innerHTML = ''; }, 6000); };

// ---- wallet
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
const onPhone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const injected = () => {
  const seen = new Set(), list = [];
  for (const key of Object.getOwnPropertyNames(window)) {
    if (!key.startsWith('starknet')) continue;
    const w = window[key];
    if (w && typeof w.request === 'function' && !seen.has(w.id || w)) { seen.add(w.id || w); list.push(w); }
  }
  return [...list, ...announced.filter(a => !list.some(w => w.id === a.id || w.name === a.name))];
};
/** Wallets can take a moment to appear on the page. */
async function findWallets(tries = 8) {
  for (let i = 0; i < tries && !injected().length; i++) await new Promise(r => setTimeout(r, 150));
  return injected();
}
// Links that open this site inside a wallet's app. Ready doesn't publish one.
const APPS = { braavos: ['Braavos', () => `https://link.braavos.app/dapp/${location.host}`], xverse: ['Xverse', () => `https://connect.xverse.app/browser?url=${encodeURIComponent(location.href)}`] };
const GET = [['Ready X', 'https://chromewebstore.google.com/detail/dlcobpjiigpikoobohmabehhmhfoodbb'], ['Braavos', 'https://chromewebstore.google.com/detail/jnlgamecbpmbajjfhmmmlhejkemejdma']];
const FAUCET = '<p class="sm dim">Set your wallet to Sepolia. Free test STRK is at <a href="https://faucet.starknet.io" target="_blank" rel="noopener">faucet.starknet.io</a>.</p>';
function noWallet() {
  if (!onPhone) return open(`<div class="st"><h2>No wallet found</h2><p>Add a Starknet wallet to this browser, then reload this page.</p><div class="two">${GET.map(([n, u]) => `<a class="btn" href="${u}" target="_blank" rel="noopener">Get ${n}</a>`).join('')}</div>${FAUCET}<button data-a="shut">Close</button></div>`);
  const last = APPS[store.get('privict-app')];
  open(`<div class="st"><h2>${last ? `Opening ${last[0]}` : 'Open in your wallet app'}</h2><p>${last ? "Nothing happening? Choose your wallet below." : 'Choose your wallet. Privict will open inside its app and connect there.'}</p>${Object.entries(APPS).map(([id, [n, u]]) => `<a class="btn main" data-app="${id}" href="${esc(u())}">Open in ${n}</a>`).join('')}<button data-a="copy" data-id="${esc(location.href)}">Using Ready? Copy the page link</button><p class="sm dim">For Ready, paste the link into the browser inside the Ready app.</p>${FAUCET}<button data-a="shut">Close</button></div>`);
  if (last) location.href = last[1]();
}
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

async function useWallet(w, silent) {
  const accounts = await w.request({ type: 'wallet_requestAccounts', params: { silent_mode: silent } });
  if (!accounts?.length) { if (silent) return; throw new Error('No account was shared.'); }
  if (!silent) await rightNetwork(w);
  wallet = w; me = hex(accounts[0]); store.set('privict-wallet', w.id || 'default'); recall();
  w.on?.('accountsChanged', a => { if (wallet === w) { me = a?.length ? hex(a[0]) : null; balance = null; recall(); positions = []; groups = []; votes = []; roles = null; load(); } });
  draw(); await load();
}
// ---- private betting, through Starknet's privacy pool. The wallet keeps the keys and makes the proofs.
const shadows = () => { try { return JSON.parse(store.get('privict-shadow')) || {}; } catch { return {}; } };
/** Finds this account's private betting address if this device already knows it. */
function recall() {
  const address = me && shadows()[me];
  secret = address ? { address, positions: [], loose: 0n } : null; hide = false;
}
async function canHide() {
  try { return (await wallet.request({ type: 'wallet_supportedWalletApi' })).some(v => { const [a, b, c] = String(v).split('.').map(Number); return a > 0 || b > 10 || (b === 10 && c >= 4); }); } catch { return false; }
}
const sheet = (title, body, action = '') => open(`<div class="st"><h2>${title}</h2>${body}<div class="two"><button data-a="shut">Close</button>${action}</div></div>`);
const SHIELD = `<ol class="plain"><li>Open Ready X or Xverse and set it to Sepolia.</li><li>Find its private or shielded balance, and move some test STRK there. Allow extra for fees.</li><li>Save the viewing key backup your wallet offers.</li><li>Come back here and try again.</li></ol>`;
/** Asks the wallet which private address belongs to this person here. Returns true when private betting is ready. */
async function unlock() {
  if (secret) return true;
  if (!me && !(await connect())) return false;
  if (!(await canHide())) { sheet('Your wallet can\'t do this yet', '<p>Private betting needs Ready X or Xverse, updated to the latest version. You can keep betting publicly with this wallet.</p>'); return false; }
  const account = me;
  try {
    open('<div class="st"><h2>Check your wallet</h2><p class="dim">It may ask to share your private betting address with Privict.</p></div>');
    await rightNetwork(wallet);
    const address = await chain.shadowAddress(await wallet.request({ type: 'wallet_strk20ShadowAccountCommitment', params: { dapp_name: SHADOW_NAME } }));
    if (account !== me) { shut(); return false; }
    store.set('privict-shadow', JSON.stringify({ ...shadows(), [me]: address }));
    recall(); await load(); shut();
    return true;
  } catch (error) {
    if (error?.code === 118) sheet('Set up your private balance', SHIELD); else sheet("That didn't work", `<p>${esc(reason(error))}</p>`);
    return false;
  }
}
async function rightNetwork(w) {
  if (same(await w.request({ type: 'wallet_requestChainId' }), chain.config.chainId)) return;
  try { await w.request({ type: 'wallet_switchStarknetChain', params: { chainId: chain.config.chainId } }); } catch { /* checked below */ }
  if (!same(await w.request({ type: 'wallet_requestChainId' }), chain.config.chainId)) throw new Error(`Switch your wallet to ${chain.config.network}, then try again.`);
}
async function connect() {
  if (!chain) { open(`<div class="st"><h2>Opening soon</h2><p>Privict isn't on ${'Starknet Sepolia'} yet. You can look around until it opens.</p><button class="main" data-a="shut">OK</button></div>`); return false; }
  const found = await findWallets(), last = found.find(w => (w.id || 'default') === store.get('privict-wallet')), list = last ? [last] : found;
  if (!list.length) { noWallet(); return false; }
  if (list.length > 1) {
    open(`<div class="st"><h2>Choose a wallet</h2>${list.map((w, i) => `<button data-a="pick" data-id="${i}">${esc(w.name || w.id || 'Starknet wallet')}</button>`).join('')}</div>`);
    return false;
  }
  try { await useWallet(list[0], false); return true; } catch (error) { toast(esc(reason(error))); return false; }
}

// ---- transactions
const REASONS = { OWN_RESULT: "You posted this result, so someone else has to rule on it.", NOT_OPERATOR: "This wallet isn't the admin.", NOT_OWNER: "This wallet isn't the admin.", NOT_ARBITER: "This wallet isn't the arbiter.", ARBITER_CANNOT_POST: 'You rule on disputes, so someone else has to post this result.', ARBITER_IS_OPERATOR: "The arbiter can't be the updater account.", ID_TAKEN: 'Another market was listed at the same moment. Try again.', NOT_ENOUGH_VOTES: "This pitch doesn't have enough votes.", BETTING_CLOSED: 'Betting has closed.', NOT_OPEN: 'This market is no longer open.', ALREADY_VOTED: 'You already voted.', ALREADY_JOINED: 'You already joined this group.', JUDGE_IS_BETTING: "The judge can't be one of the people betting.", WINDOW_CLOSED: 'The time to dispute has passed.', WRONG_PICK: "That doesn't match the pick you sealed.", TOO_LATE: 'The time for this has passed.', STILL_BETTING: 'Wait until betting closes.', NOTHING_TO_CLAIM: 'There is nothing to collect yet.', VOTING_CLOSED: 'Voting has closed.', GROUP_FULL: 'This group is full.', NOT_PROPOSED: 'This result was already disputed or settled.', 'u256_sub Overflow': 'You need more test STRK.', 'insufficient balance': 'You need more test STRK.' };
function reason(error) {
  if (error?.code === 118) return 'Set up the private balance in your wallet first, then try again.';
  if (error?.code === 119) return 'Your private balance is too low for this and its fee. Move more STRK into it in your wallet.';
  if (error?.code === 120) return 'Your wallet stopped this because it could link your bet to you.';
  const raw = [error?.message, error?.data && JSON.stringify(error.data), typeof error === 'string' ? error : ''].join(' ');
  for (const [code, words] of Object.entries(REASONS)) if (raw.includes(code) || raw.includes([...code].map(c => c.charCodeAt(0).toString(16)).join(''))) return words;
  if (error?.code === 113 || /abort|reject|refus|denied|cancel/i.test(raw)) return 'Cancelled in your wallet.';
  return String(error?.message || 'Something went wrong. Try again.').slice(0, 160);
}
/** Asks the wallet to send calls, then waits for Starknet. Returns true if it worked. With `via`, the private address sends them. */
async function send(calls, done, via = null) {
  if (busy) return false;
  if (!me && !(await connect())) return false;
  busy = true;
  open(`<div class="st"><h2>Confirm in your wallet</h2><p class="dim">Check the amount, then approve it.${via ? ' Private transactions can take a minute or two, so keep this page open.' : ''}</p></div>`);
  try {
    await rightNetwork(wallet);
    const { transaction_hash: hash } = await wallet.request(via ? { type: 'wallet_strk20InvokeTransaction', params: { actions: shadow(chain.config, calls, { address: secret.address, ...via }) } } : { type: 'wallet_addInvokeTransaction', params: { calls } });
    const link = `<a href="${esc(chain.config.explorer)}/tx/${esc(hash)}" target="_blank" rel="noopener">View transaction</a>`;
    open(`<div class="st"><h2>Sending to Starknet</h2><p class="dim">This usually takes a few seconds.</p><p>${link}</p></div>`);
    await chain.wait(hash);
    await load();
    shut(); toast(`${esc(done)} ${link}`);
    return true;
  } catch (error) {
    open(`<div class="st"><h2>That didn't go through</h2><p>${esc(reason(error))}</p><button class="main" data-a="shut">OK</button></div>`);
    return false;
  } finally { busy = false; draw(); }
}

// ---- sealed picks. The salt is needed to open a pick, so it's saved before sending.
const picks = () => { try { return JSON.parse(store.get('privict-picks')) || {}; } catch { return {}; } };
async function sealPick(pick) {
  const salt = newSalt(), sealed = await seal(me, pick, salt);
  store.set('privict-picks', JSON.stringify({ ...picks(), [hex(sealed)]: [pick ? 1 : 0, hex(salt)] }));
  return sealed;
}
const savedPick = g => picks()[hex(g.me.sealed)];
const backup = g => { const p = savedPick(g); return p && `privict-${p[0]}-${p[1]}`; };

// ---- loading
async function json(name) {
  const res = await fetch('./' + name, { cache: 'no-cache' });
  if (!res.ok) throw new Error(name);
  return res.json();
}
/** Finds the contracts. Until they exist, reads a few sample questions to preview. */
async function setup() {
  if (chain) return;
  const c = await json('chain.json').catch(() => null);
  if (c?.market) chain = new Chain(c);
  else if (!feed.size) feed = new Map(((await json('markets.json').catch(() => null))?.markets || []).map(m => [m.id, m]));
}
const cleanCat = c => (CATS.includes(c) ? c : 'World');
function preview() {
  // Before the contracts exist, show what is coming with betting switched off.
  markets = [...feed.values()].filter(m => m.st === 'open').map((m, i) => ({ id: i + 1, q: m.q, e: m.e, c: cleanCat(m.c), s: m.s, guide: m.p, close: Date.parse(m.close) / 1000, yes: 0n, no: 0n, status: 'open' }));
}
let loading = null;
const load = () => (loading ??= refresh().finally(() => { loading = null; }));
async function refresh() {
  try {
    await setup();
    if (!chain) { preview(); ready = true; failed = false; draw(); return; }
    const block = await chain.now(), gap = block - Math.floor(Date.now() / 1000);
    clock = Math.abs(gap) > 120 ? gap : 0;
    const [list, ideas, goal] = await Promise.all([chain.markets(), chain.pitches(), chain.voteTarget()]);
    target = goal;
    if (details.length < list.length) details.push(...await chain.details(details.length + 1, list.length));
    markets = list.filter(m => details[m.id - 1]).map(m => ({ ...m, ...details[m.id - 1], c: cleanCat(details[m.id - 1].c) }));
    const judged = await chain.reviews(ideas.length);
    pitches = ideas.map((p, i) => ({ ...p, ...judged[i] }));
    if (me) {
      const account = me, hidden = secret;
      if (hidden) {
        const [own, loose, fee] = await Promise.all([chain.positions(hidden.address, list.length), chain.balance(hidden.address), chain.privacyFee().catch(() => null)]);
        if (hidden === secret) { hidden.positions = own; hidden.loose = loose; privacyFee = fee; }
      }
      const [b, pos, v, g, who] = await Promise.all([chain.balance(account), chain.positions(account, list.length), chain.votes(account, ideas.length), chain.groupsOf(account), chain.roles()]);
      if (account === me) { balance = b; positions = pos; votes = v; groups = g; roles = who; }
    }
    ready = true; failed = false;
    checkOlder();
  } catch (error) { console.error(error); failed = true; }
  draw();
}
const NONE = { yes: 0n, no: 0n, claimable: 0n, claimed: false };
const publicBet = m => positions[m.id - 1] || NONE, hiddenBet = m => secret?.positions[m.id - 1] || NONE;
const due = p => (p.claimed ? 0n : p.claimable);
/** Public and private bets on a market together. */
const mine = m => {
  const a = publicBet(m), b = hiddenBet(m), left = due(a) + due(b);
  return { yes: a.yes + b.yes, no: a.no + b.no, claimable: left || a.claimable + b.claimable, claimed: !left && (a.claimed || b.claimed) };
};
// Money still owed by earlier market contracts, listed under "old" in chain.json. Checked once for each account.
let owed = { who: '', list: [] };
async function checkOlder() {
  const who = `${me} ${secret?.address || ''}`;
  if (!me || !chain?.config.old?.length || owed.who === who) return;
  owed = { who, list: [] };
  const list = [];
  for (const market of chain.config.old) {
    try {
      const past = new Chain({ ...chain.config, market }), count = (await past.markets()).length;
      for (const [address, quiet] of [[me, false], ...(secret ? [[secret.address, true]] : [])]) {
        const open = (await past.positions(address, count)).map((p, i) => ({ id: i + 1, left: due(p) })).filter(p => p.left);
        if (open.length) list.push({ market, quiet, ids: open.map(p => p.id), total: open.reduce((sum, p) => sum + p.left, 0n) });
      }
    } catch { if (owed.who === who) owed.who = ''; } // Try again on the next refresh.
  }
  if (`${me} ${secret?.address || ''}` === who && list.length) { owed.list = list; draw(); }
}
const hiddenDue = () => markets.filter(m => due(hiddenBet(m)));

// ---- views
const button = (a, id, label, cls = '', extra = '') => `<button class="${cls}" data-a="${a}" data-id="${id}" ${extra}>${label}</button>`;
const bet = (m, yes, label) => button('bet', m.id, label, (yes ? 'y' : 'n') + (wide.matches && slip?.id === m.id && slip.yes === yes ? ' on' : ''), `data-s="${yes ? 'yes' : 'no'}"`);
const empty = (title, body, action = '') => `<div class="empty"><h3>${title}</h3><p class="dim">${body}</p>${action}</div>`;
const link = m => `<a href="#m-${m.id}">${esc(m.q)}</a>`;
const poolText = m => (pot(m) ? `${strk(pot(m))} STRK pool` : 'No bets yet');
// Polymarket titles with a gap in them ("above ___") say nothing the question doesn't.
const sub = m => (m.e && !/_{2,}|\.{3}|…/.test(m.e) && m.e.replace(/\W/g, '') !== m.q.replace(/\W/g, '') ? `<p class="sm dim">${esc(m.e)}</p>` : '');

// ---- results that anyone can post
const DEPOSIT = 5n * STRK;
const hasCreator = m => !!m.creator && BigInt(m.creator) !== 0n;
const creatorNote = m => (m.creatorBet ? '<p class="sm"><b>The creator has bet on this market.</b></p>' : '');
const needsResult = m => m.openResults && m.status === 'open' && m.close <= now() && now() <= m.resolveBy;
/** The arbiter can't post, so they stay free to rule on a dispute. */
const postButtons = m => (roles && same(roles.arbiter, me) ? '<p class="sm dim">You rule on disputes, so someone else has to post this result.</p>' : button('post', m.id, 'Result: YES', 'y', 'data-s="yes"') + button('post', m.id, 'Result: NO', 'n', 'data-s="no"'));

function state(m) {
  if (needsResult(m)) return `<b>Betting closed.</b> Do you know the result? Post it to earn up to ${strk([posterPart(m, true), posterPart(m, false)].reduce((a, b) => (a > b ? a : b)))} STRK. Needed by ${exact(m.resolveBy)}, or everyone is refunded.`;
  if (m.status === 'settled') return `<b>${side(m.outcome)} won.</b>${(m.outcome ? m.yes : m.no) ? '' : ' Nobody picked it, so Privict keeps the pool.'}`;
  if (m.status === 'cancelled') return '<b>Called off.</b> All stakes can be taken back.';
  if (m.status === 'disputed') return '<b>Result disputed.</b> An arbiter is deciding.';
  if (m.status === 'proposed') return `<b>Result posted: ${side(m.outcome)}.</b> ${now() < m.stageAt + DAY ? `Can be disputed until ${exact(m.stageAt + DAY)}.` : 'Being completed.'}`;
  return '<b>Betting closed.</b> Waiting for the result.';
}
/** The odds as a split: the purple side is as wide as YES is likely. */
function split(m) {
  const p = pct(m), half = (yes, v) => (isOpen(m)
    ? `<button class="s-${yes ? 'y' : 'n'}" style="flex-grow:${v}" data-a="bet" data-id="${m.id}" data-s="${yes ? 'yes' : 'no'}" aria-label="Bet ${side(yes)}, ${v}%"><span>${side(yes)}</span><b>${v}%</b></button>`
    : `<div class="s-${yes ? 'y' : 'n'}" style="flex-grow:${v}"><span>${side(yes)}</span><b>${v}%</b></div>`);
  return `<div class="split">${half(true, p)}${half(false, 100 - p)}</div>`;
}
const ended = m => ({ settled: `${side(m.outcome)} won`, cancelled: 'Called off', disputed: 'Disputed', proposed: `Result posted: ${side(m.outcome)}` })[m.status] || (needsResult(m) ? 'Needs a result' : 'Waiting for result');
function row(m) {
  const p = pct(m);
  return `<article><div class="q">${tile(m.c)}<div><h3>${link(m)}</h3><p class="meta"><span>${poolText(m)}</span><span>${isOpen(m) ? 'Closes' : 'Closed'} ${when(m.close)}</span>${hasCreator(m) ? `<span>By ${me && same(m.creator, me) ? 'you' : short(m.creator)}</span>` : ''}</p></div></div>${isOpen(m)
    ? `<div class="two odds">${bet(m, true, `YES ${p}%`)}${bet(m, false, `NO ${100 - p}%`)}</div>`
    : `<div class="odds"><b>${ended(m)}</b></div>`}</article>`;
}
const byPool = (a, b) => Number(pot(b) > pot(a)) - Number(pot(b) < pot(a)) || a.close - b.close;
const ORDER = { popular: byPool, soon: (a, b) => a.close - b.close, fresh: (a, b) => b.id - a.id, ended: (a, b) => b.close - a.close };
const skeleton = '<div class="skel" aria-hidden="true"><div class="q"><span class="ic"></span><div><i></i><i></i></div></div></div>'.repeat(6);
// ---- top markets: five cards that take turns
let shownCards = '', playing = !matchMedia('(prefers-reduced-motion:reduce)').matches, restUntil = 0;
const PLAY = { true: ['M9 5v14M15 5v14', 'Stop the cards moving'], false: ['M8 5l11 7-11 7z', 'Let the cards move'] };
const step = () => ($('feat').children[0]?.offsetWidth || 1) + 12;
const atEnd = () => { const el = $('feat'); return el.scrollLeft + el.clientWidth >= el.scrollWidth - 4; };
function dots() {
  const el = $('feat'), all = [...$('dots').children], n = atEnd() && el.scrollLeft > 0 ? all.length - 1 : Math.round(el.scrollLeft / step());
  all.forEach((b, i) => b.setAttribute('aria-current', i === n));
  const [d, label] = PLAY[playing]; $('play').hidden = all.length < 2;
  if ($('play').ariaLabel !== label) { $('play').ariaLabel = label; $('play').innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`; }
}
const slideTo = n => $('feat').scrollTo({ left: n * step(), behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
/** Someone is using the cards, so leave them still for a while. */
const rest = () => { restUntil = Date.now() + 12000; };
function nextCard() {
  const el = $('feat'), box = el.getBoundingClientRect();
  if (!playing || document.hidden || Date.now() < restUntil || $('dlg').open || $('top').hidden || box.bottom < 80 || box.top > innerHeight || el.matches(':hover') || el.contains(document.activeElement)) return;
  slideTo(atEnd() ? 0 : Math.round(el.scrollLeft / step()) + 1);
}

function drawList() {
  const q = $('q').value.trim().toLowerCase(), inCat = m => cat === 'All' || m.c === cat;
  $('cats').innerHTML = ['All', ...CATS].map(c => button('cat', c, c, '', `aria-pressed="${c === cat}"`)).join('');
  $('sorts').innerHTML = Object.entries(SORTS).map(([k, v]) => button('sort', k, v, '', `aria-pressed="${k === sort}"`)).join('');
  // A search looks through ended markets too.
  const list = markets.filter(m => inCat(m) && (q ? (m.q + ' ' + (m.e || '')).toLowerCase().includes(q) : isOpen(m) === (sort !== 'ended'))).sort((a, b) => isOpen(b) - isOpen(a) || ORDER[sort](a, b));
  const top = !q && sort !== 'ended' ? markets.filter(m => isOpen(m) && inCat(m)).sort(byPool).slice(0, 5) : [];
  const cards = top.map(m => `<article class="feature"><h2>${link(m)}</h2><p class="meta"><span>${m.c}</span><span>${poolText(m)}</span><span>Closes ${when(m.close)}</span></p>${split(m)}</article>`).join('');
  if (cards !== shownCards) {
    // Redraw only when something changed, and stay on the same card.
    const x = $('feat').scrollLeft; $('feat').innerHTML = shownCards = cards; $('feat').scrollLeft = x;
    $('dots').innerHTML = top.length > 1 ? top.map((m, n) => button('slide', n, '', '', `aria-label="Show market ${n + 1} of ${top.length}"`)).join('') : '';
  }
  $('top').hidden = !top.length; dots();
  $('markets').innerHTML = list.map(row).join('') || (!ready && !failed ? skeleton
    : failed && !markets.length ? empty("Couldn't load markets", 'Starknet didn\'t answer. Check your connection and try again.', button('retry', '', 'Try again', 'main'))
      : sort === 'ended' && !q ? empty('No ended markets yet', 'Results appear here after betting closes.')
        : empty('No markets found', 'Try another search or category, or pitch the market you want.', button('newpitch', '', 'Pitch a market', 'main')));
}

// ---- one market
function steps(m) {
  const t = now(), off = m.status === 'cancelled', done = m.status === 'settled', posted = ['proposed', 'disputed', 'settled'].includes(m.status);
  const list = [
    [`Betting closes`, exact(m.close), t >= m.close],
    [posted ? `Result posted: ${side(m.outcome)}` : 'Result posted', m.pm ? 'Posted automatically once Polymarket\'s result is final.' : `Anyone can post it with a ${strk(DEPOSIT)} STRK deposit.`, posted],
    [m.status === 'disputed' ? 'Disputed' : '24 hours to dispute', m.status === 'disputed' ? 'The arbiter is deciding.' : m.status === 'proposed' ? `Until ${exact(m.stageAt + DAY)}.` : 'Anyone who bet can challenge the result.', done],
    ['Winners collect', 'The losing side\'s stakes are shared between them.', done],
  ];
  if (off) return '<p class="note">This market was called off. Everyone can take their stake back.</p>';
  const here = list.findIndex(x => !x[2]);
  return `<ol class="steps">${list.map(([a, b, past], i) => `<li class="${past ? 'past' : i === here ? 'here' : ''}"${i === here ? ' aria-current="step"' : ''}><b>${a}</b>${b}</li>`).join('')}</ol>`;
}
function marketHTML(m) {
  if (!m) return `<a class="back" href="#markets">${ic('back')}All markets</a>${ready ? empty('Market not found', 'This link may be from an older version of Privict.') : '<div class="rows">' + skeleton.slice(0, skeleton.length / 6) + '</div>'}`;
  const b = mine(m), stake = b.yes + b.no > 0n, acts = betActs(m);
  const fact = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  return `<a class="back" href="#markets">${ic('back')}All markets</a><div class="page"><div><h1>${esc(m.q)}</h1>${sub(m)}${creatorNote(m)}</div>${split(m)}
    ${isOpen(m) ? '' : `<div class="box"><p>${state(m)}</p>${!stake && needsResult(m) ? `<div class="acts">${postButtons(m)}</div>` : ''}</div>`}
    ${stake || b.claimable ? `<div class="box"><p><b>Your bet:</b> ${stakeText(m)}</p>${acts.length ? `<div class="acts">${acts.join('')}</div>` : ''}</div>` : ''}
    <dl class="facts">${fact('Pool', `${strk(pot(m))} STRK`)}${fact('On YES', `${strk(m.yes)} STRK`)}${fact('On NO', `${strk(m.no)} STRK`)}${fact('Category', m.c)}${fact('Decided by', esc(m.s))}${hasCreator(m) ? fact('Pitched by', me && same(m.creator, me) ? 'You' : short(m.creator)) : ''}</dl>
    ${pot(m) ? '' : '<p class="sm dim">Nobody has bet yet, so these are the odds Polymarket showed when the market was listed. Bets on Privict will replace them.</p>'}
    <div><h2>What happens next</h2>${steps(m)}</div>
    <div class="acts">${button('copy', location.origin + location.pathname + '#m-' + m.id, 'Copy link')}${isOpen(m) ? button('friends', m.id, 'Bet on this with friends') : ''}</div></div>`;
}

const HELP = `<div class="head"><div><h1>How Privict works</h1></div></div><div class="help">
<section><p>Every market is a question with a YES or NO answer. Pick a side and stake 1, 2 or 10 STRK. All stakes go into one pool, and when the answer is known, the winning side shares it.</p><p>The odds show how the pool is split, so they move with every bet until betting closes. </p><p>If everyone picks the same side and they're right, each person gets their stake back. <b>If everyone is wrong, nobody has won, so Privict keeps the pool.</b></p></section>
<section id="help-fees"><h2>Fees</h2><p>Privict takes 2% of a pool when it pays out, but never more than the losing side staked, so winners always get at least their stake back. There is no fee when a market is called off.</p><table><tr><th>Market</th><th>Where the 2% goes</th></tr><tr><td>Listed by Privict</td><td>All to Privict</td></tr><tr><td>Pitched, settled automatically</td><td>1% to its creator, 1% to Privict</td></tr><tr><td>Pitched, settled by the community</td><td>1% to its creator, 0.5% to whoever is right about the result, 0.5% to Privict</td></tr></table><p>Starknet also charges a small network fee for each transaction.</p></section>
<section id="help-results"><h2>Results and disputes</h2><p>Most results come from Polymarket and post automatically once they're final. For other pitched markets, anyone except the arbiter can post the result with a 5 STRK deposit.</p><p>After a result is posted, anyone who bet has 24 hours to dispute it with a 5 STRK deposit. An arbiter then decides. If the result was wrong, the deposit comes back. If it was right, the deposit is lost.</p><p>If no result is posted in time, or the arbiter doesn't decide within 7 days, everyone can take their stake back.</p></section>
<section><h2>Group bets</h2><p>Bet against friends with the same stake each. Picks are sealed, so nobody can see them until betting closes. A judge you choose enters the result and can't bet. If two thirds of the group dispute it, everyone is refunded.</p></section>
<section><h2>Pitching a market</h2><p>Anyone can pitch a question. With enough votes it's reviewed by an AI that searches the web. It lists clear questions and rejects ones with a known answer, an unclear result or a weak source. Anything it can't settle goes to a person. Its creator earns 1% of the pool when it settles, and can bet on it too. Markets show when their creator has bet.</p></section>
<section id="help-rules"><h2>Market rules</h2><p>Questions need a clear answer, a closing date and a source that decides them. Markets about anyone being hurt or killed, or about people's health, relationships they've kept private or sex lives, aren't allowed.</p></section>
<section><h2>Your wallet and privacy</h2><p>Privict never holds your keys. Stakes are held by a contract on Starknet, and only its rules can pay them out. </p></section>
<section id="help-private"><h2>Betting privately</h2><p>Normal bets show your wallet address to anyone on Starknet. When you switch on <b>Bet privately</b>, the bet comes from a separate address that isn't publicly linked to your wallet. It's paid from your wallet's private balance, and winnings go back there.</p><p><b>What stays visible:</b> the amount, the side and the time of each bet, and that your private bets on Privict come from the same address. Moving STRK in or out of your private balance is public too. If you move 10 STRK in and bet 10 a minute later, people could guess it was you, so move a different amount, well before you bet.</p><p><b>What you need:</b> Ready X or Xverse, with some STRK in its private balance. Starknet's privacy pool charges a fee for each private transaction. Pitches, votes and posting results still use your normal address. Group picks stay sealed until betting closes.</p><p>Back up the viewing key in your wallet. It can't spend your money, but anyone who has it can see your private activity.</p></section></div>`;

function slipHTML() {
  const m = find(slip.id), p = pct(m), other = slip.yes ? m.no : m.yes, quiet = hide && !!secret;
  const cloak = chain && PRIVACY[hex(chain.config.chainId)] ? `<button type="button" class="cloak" role="switch" aria-checked="${quiet}" data-a="hide"><span><b>Bet privately</b><span class="sm dim">${quiet ? `Your wallet address won't show. This uses your private balance and costs ${privacyFee ? `${strk(privacyFee)} STRK` : 'a fee'} plus network costs, now and when you collect.` : 'Keep your wallet address off this bet.'}</span></span><i></i></button>` : '';
  return `<form data-f="bet" class="slip"><div class="row sp"><h2>Bet slip</h2>${wide.matches ? '' : '<button type="button" data-a="shut">Close</button>'}</div><div><div><h3>${esc(m.q)}</h3>${sub(m)}<p class="sm dim">Decided by: ${esc(m.s)}</p>${creatorNote(m)}</div></div><div class="two">${[true, false].map(y => `<button type="button" class="${y ? 'y' : 'n'}${y === slip.yes ? ' on' : ''}" data-a="side" data-s="${y ? 'yes' : 'no'}">${side(y)} ${y ? p : 100 - p}%</button>`).join('')}</div><div><p class="sm dim" style="margin-bottom:6px">Stake</p><div class="pills">${STAKES.map((x, i) => `<button type="button" data-a="stake" data-id="${i}" aria-pressed="${x === slip.amount}">${strk(x)} STRK</button>`).join('')}</div></div>${cloak}${other
    ? `<div class="row sp"><span class="dim">Pays about</span><span class="big" id="pay">${strk(payout(m, slip.yes, slip.amount))} STRK</span></div><p class="sm dim">Includes your stake, after a 2% fee${hasCreator(m) ? ', half of which goes to its creator' : ''}. It moves until betting closes.</p>`
    : `<p class="note">Nobody has backed ${side(!slip.yes)} yet. If that doesn't change, you get your stake back if you're right. If you're wrong, you lose it.</p>`}<button class="main full" ${chain ? '' : 'disabled'}>${!chain ? 'Opens soon' : me ? `Bet ${strk(slip.amount)} STRK on ${side(slip.yes)}${quiet ? ' privately' : ''}` : 'Connect wallet to bet'}</button></form>`;
}
function pitchCard(p) {
  const open = p.status === 'voting' && now() < p.voteBy, passed = p.votes >= target, voted = votes[p.id - 1], own = me && same(p.author, me);
  const label = p.status === 'approved' ? 'Live as a market' : p.status === 'rejected' ? 'Not accepted' : passed ? (p.referred ? 'Waiting for a person to review' : 'In review') : open ? `Voting ends ${when(p.voteBy)}` : 'Not enough votes';
  const live = p.marketId && find(p.marketId), earned = own && live && live.status === 'settled' && hasCreator(live) ? `<p>You earned <b>${strk(creatorPart(live))} STRK</b>. It's in your wallet.</p>` : '';
  return `<article><div class="q">${tile(cleanCat(p.c))}<div><h3>${live ? link({ id: live.id, q: p.q }) : esc(p.q)}</h3><p class="meta"><span>${own ? 'Your pitch' : 'By ' + short(p.author)}</span><span>${label}</span><span>Decided by ${esc(p.s)}</span><span>Betting closes ${when(p.close)}</span></p></div></div>${earned}${p.status === 'rejected' && p.note ? `<p class="note">${esc(p.note)}</p>` : ''}<div><div class="bar"><i style="width:${Math.min(100, (p.votes / target) * 100)}%"></i></div><p class="sm" style="margin-top:6px"><b>${p.votes} of ${target} votes</b></p></div>${open ? `<div class="acts">${button('vote', p.id, voted ? 'Remove vote' : 'Vote for this', voted ? '' : 'main')}${button('pgroup', p.id, 'Bet on it with friends')}</div>` : ''}</article>`;
}
function groupCard(g) {
  const t = now(), judge = me && same(g.judge, me), m = g.me, saved = m.joined && savedPick(g), windowEnd = g.judgedAt + DAY, openEnd = g.judgedAt + 3 * DAY, acts = [];
  let text;
  if (g.status === 'refunded') text = '<b>Refunded.</b> Everyone gets their stake back.';
  else if (g.status === 'judged') {
    text = `<b>The judge says ${side(g.outcome)}.</b> ${g.openedYes} YES and ${g.opened - g.openedYes} NO picks opened so far. ${t < openEnd ? `Payouts are ready ${g.opened === g.members ? exact(windowEnd) : `by ${exact(openEnd)}`}.` : ''}`;
    if (m.joined && !m.disputed && t < windowEnd) acts.push(button('gdispute', g.id, 'Dispute'));
  } else if (t < g.close) { text = `Betting closes ${exact(g.close)}.`; if (m.joined || judge) acts.push(button('copy', esc(invite(g.id)), 'Copy invite link', 'main')); }
  else if (t > g.judgeBy) { text = 'The judge never entered a result.'; acts.push(button('grefund', g.id, 'Unlock refunds', 'main')); }
  else {
    text = `<b>Betting closed.</b> The judge has until ${exact(g.judgeBy)} to enter the result.`;
    if (judge) acts.push(button('judge', g.id, 'Result: YES', 'y', 'data-s="yes"'), button('judge', g.id, 'Result: NO', 'n', 'data-s="no"'));
  }
  const winner = g.status !== 'judged' || !saved || !!saved[0] === g.outcome;
  if (m.joined && !m.opened && g.status !== 'refunded' && t >= g.close && (g.status === 'open' || t < openEnd) && winner) acts.unshift(button('openpick', g.id, g.status === 'judged' ? 'Open my winning pick' : 'Open my pick', 'main'));
  if (g.claimable) acts.unshift(button('gclaim', g.id, `Collect ${strk(g.claimable)} STRK`, 'main'));
  const pick = !m.joined ? (judge ? "You're the judge." : '') : m.claimed ? 'Collected.' : m.opened ? `Your pick: <b>${side(m.pick)}</b>, opened.` : saved ? `Your pick: <b>${side(saved[0])}</b>. Only this device knows.` : 'Your pick is sealed on another device.';
  return `<article class="card"><div class="row sp sm dim"><span>${esc(g.name)}</span><span>Judge: ${judge ? 'you' : short(g.judge)}</span></div><h3>${esc(g.q)}</h3><div class="seats">${ENV.repeat(Math.min(g.members, 12))}</div><p class="sm"><b>${strk(g.stake * BigInt(g.members))} STRK in the pot</b>, ${strk(g.stake)} each, ${g.members} ${g.members === 1 ? 'person' : 'people'}. ${pick}</p><p>${text}</p>${acts.length ? `<div class="acts">${acts.join('')}</div>` : ''}${m.joined && saved && !m.opened && t < g.close ? button('backup', g.id, 'Back up my pick', 'sm') : ''}</article>`;
}
const invite = id => location.origin + location.pathname + '#g-' + id;
const stakeText = m => [[publicBet(m), ''], [hiddenBet(m), ' (private)']].flatMap(([b, how]) => [b.yes && `${strk(b.yes)} STRK on <b>YES</b>${how}`, b.no && `${strk(b.no)} STRK on <b>NO</b>${how}`]).filter(Boolean).join(' and ') || 'Dispute deposit';
/** What this person can do with their bet now. */
function betActs(m) {
  const b = mine(m), acts = [];
  if (due(publicBet(m))) acts.push(button('claim', m.id, `Collect ${strk(due(publicBet(m)))} STRK`, 'main'));
  if (due(hiddenBet(m))) { const all = hiddenDue(); acts.push(button('claimhidden', '', all.length > 1 ? `Collect all ${all.length} private payouts` : `Collect ${strk(due(hiddenBet(m)))} STRK privately`, 'main')); }
  if (needsResult(m)) acts.push(postButtons(m));
  if (m.status === 'proposed' && now() < m.stageAt + DAY && b.yes + b.no) acts.push(button('dispute', m.id, 'Dispute result'));
  return acts;
}
function betCard(m) {
  const b = mine(m), acts = betActs(m);
  const text = b.claimed ? '<b>Collected.</b>' : isOpen(m) ? `Betting closes ${exact(m.close)}.` : m.status === 'settled' && !b.claimable ? `${state(m)} This one didn't win.` : state(m);
  return `<article><div class="q">${tile(m.c)}<div><h3>${link(m)}</h3><p>${stakeText(m)}</p></div></div><p class="dim">${text}</p>${acts.length ? `<div class="acts">${acts.join('')}</div>` : ''}</article>`;
}
const myMarkets = () => markets.filter(m => { const b = mine(m); return b.yes || b.no || b.claimable; }).reverse();

// ---- alerts: results this person can still dispute
const hasStake = m => mine(m).yes + mine(m).no > 0n;
const toCheck = () => (me ? markets.filter(m => m.status === 'proposed' && now() < m.stageAt + DAY && hasStake(m)) : []);
const alertKey = m => `${me}:${m.id}:${m.stageAt}`;
const seenAlerts = () => { try { return JSON.parse(store.get('privict-seen') || '[]'); } catch { return []; } };
function alertHTML() {
  const seen = seenAlerts(), list = toCheck().filter(m => !seen.includes(alertKey(m)));
  if (!list.length) return '';
  const m = list[0], b = mine(m), won = m.outcome ? b.yes > 0n : b.no > 0n;
  const title = list.length === 1 ? `Result posted: ${side(m.outcome)}` : `${list.length} results posted on your bets`;
  const body = list.length === 1 ? `<h3>${esc(m.q)}</h3><p class="sm">${won ? 'You picked this side.' : 'You picked the other side.'} If the result is wrong, dispute it by <b>${exact(m.stageAt + DAY)}</b>.</p>` : `<p class="sm">If one is wrong, dispute it in time. The first deadline is <b>${exact(Math.min(...list.map(x => x.stageAt)) + DAY)}</b>.</p>`;
  return `<div class="notice"><p><b>${title}</b></p>${body}<div class="acts">${button('checkresults', '', list.length === 1 ? 'Check result' : 'Check results', 'main')}${button('seen', '', 'Dismiss')}</div></div>`;
}

// ---- admin. The contracts check every one of these again.
const isOwner = () => !!roles && same(roles.owner, me);
const isArbiter = () => !!roles && same(roles.arbiter, me);
const isInvited = () => !!roles && [roles.invited, roles.pitchInvited].some(x => BigInt(x) !== 0n && same(x, me));
/** Pitches are decided by the updater's AI while it holds the reviewer role. */
const aiOn = () => !!roles && BigInt(roles.reviewer) !== 0n;
const needsMe = p => p.referred || !aiOn() || p.votes < target;
const canAdmin = () => !!me && (isOwner() || isArbiter() || isInvited());
const toReview = () => (isOwner() ? pitches.map(p => ({ ...p })).filter(p => p.status === 'voting' && (p.votes >= target || (now() < p.voteBy && BLOCKED.test(p.q)))) : []);
const toPost = () => (isOwner() ? markets.filter(needsResult) : []);
const toRule = () => (isArbiter() ? markets.filter(m => m.status === 'disputed') : []);
const waiting = () => toReview().filter(needsMe).length + toRule().length + (isInvited() ? 1 : 0);
const yesNo = (a, id) => button(a, id, 'YES', 'y', 'data-s="yes"') + button(a, id, 'NO', 'n', 'data-s="no"');
function adminHTML() {
  const part = (title, list, none) => `<h2 style="margin-top:26px">${title}</h2><div class="list">${list.join('') || `<p class="dim">${none}</p>`}</div>`;
  const item = (id, q, info, acts) => `<article class="card"><div><p class="sm dim">${id}</p><h3>${esc(q)}</h3></div><p class="sm dim">${info}</p><div class="acts">${acts}</div></article>`;
  let out = '<h1>Admin</h1><p class="dim">Only you can see this page. Every action is signed by your wallet.</p>';
  if (isInvited()) out += `<div class="card" style="margin-top:16px"><h3>You've been invited to run Privict</h3><p class="dim">Accept to take control from this wallet. Keep its recovery phrase safe, because it can't be replaced by anyone else.</p>${button('accept', '', 'Accept', 'main')}</div>`;
  if (isArbiter()) out += part('Disputes', toRule().map(m => item(`Market ${m.id}, result posted: ${side(m.outcome)}`, m.q, `Decided by: ${esc(m.s)}. ${strk(pot(m))} STRK in pool. Rule by ${exact(m.stageAt + 7 * DAY)}, or everyone is refunded.`, same(m.proposer, me) ? `<p class="note">You posted this result, so you can't rule on it.</p>${button('call', m.id, 'Call off and refund')}` : `${yesNo('rule', m.id)}${button('call', m.id, 'Call off')}`)), 'No disputes right now.');
  if (!isOwner()) return out;
  const live = markets.filter(isOpen);
  out += part('Pitches to review', toReview().map(p => item(`Pitch ${p.id}, ${p.votes} votes, ${esc(cleanCat(p.c))}`, p.q, `Decided by: ${esc(p.s)}. Betting would close ${exact(p.close)}.${p.close <= now() + 3600 ? ' <b>That date has passed.</b>' : ''}${p.referred ? `<br><b>The AI passed this to you.</b> ${esc(p.note)}` : needsMe(p) ? '' : '<br>The AI will check this soon. You can decide first if you want.'}`, `${p.votes >= target ? button('approve', p.id, 'Approve', 'main') : ''}${button('reject', p.id, 'Reject')}`)), `Pitches appear here at ${target} votes.`);
  const byAI = pitches.filter(p => p.byAI && !p.referred).sort((a, b) => b.id - a.id).slice(0, 10);
  out += part('Decided by the AI', byAI.map(p => { const m = find(p.marketId); return item(`Pitch ${p.id}, ${p.status === 'approved' ? 'listed' : 'rejected'}`, p.q, esc(p.note), m && m.status === 'open' ? button('call', m.id, 'Call off this market') : ''); }), 'Its decisions and reasons will show here.');
  out += `<h2 style="margin-top:26px">Pitch settings</h2><div class="list"><div class="card"><h3>AI reviewer is ${aiOn() ? 'on' : 'off'}</h3><p class="sm dim">${aiOn() ? 'It lists clear pitches, rejects bad ones with a reason, and passes unclear ones to you.' : 'You decide every pitch.'}</p>${aiOn() ? button('aioff', '', 'Turn off') : button('aion', '', 'Turn on', 'main')}</div><form class="card" data-f="votes"><label>Votes a pitch needs<input id="a-votes" type="number" min="1" max="1000" required placeholder="${target}"></label><p class="sm dim">Now: ${target}. A low number is fine for testing, but anyone can vote from several wallets.</p><p class="err"></p><button>Change</button></form></div>`;
  out += part('Waiting for a result', toPost().map(m => item(`Market ${m.id}`, m.q, `Check: ${esc(m.s)}. Post by ${exact(m.resolveBy)}, or everyone is refunded.`, `${isArbiter() ? '<p class="sm dim">Anyone but you can post this, because you rule on disputes.</p>' : postButtons(m)}${button('call', m.id, 'Call off')}`)), 'Pitched markets without a Polymarket match appear here after betting closes. Anyone can post their results.');
  out += `<h2 style="margin-top:26px">Fees</h2><div class="card" style="margin-top:14px"><p class="big">${strk(roles.fees)} <span style="font-size:16px">STRK</span></p>${button('fees', '', 'Collect fees', 'main', roles.fees ? '' : 'disabled')}</div>`;
  out += `<h2 style="margin-top:26px">People and accounts</h2><div class="list"><form class="card" data-f="arbiter"><label>Arbiter<input id="a-arbiter" autocomplete="off" required placeholder="0x…"></label><p class="sm dim" style="overflow-wrap:anywhere">Now: ${isArbiter() ? 'you' : roles.arbiter}. Rules on disputes. They can't post results on pitched markets.</p><p class="err"></p><button>Change arbiter</button></form><form class="card" data-f="handover"><label>Hand over admin<input id="a-owner" autocomplete="off" required placeholder="0x…"></label><p class="sm dim" style="overflow-wrap:anywhere">${BigInt(roles.invited) ? `Waiting for ${roles.invited} to accept.` : 'The new wallet has to accept before anything changes.'}</p><p class="err"></p><div class="acts"><button>Send invitation</button>${BigInt(roles.invited) ? button('uninvite', '', 'Withdraw', '', 'type="button"') : ''}</div></form><div class="card"><h3>Updater account</h3><p class="sm dim" style="overflow-wrap:anywhere">${roles.operator}</p><p class="sm dim">Lists markets and posts results. It can't take fees or change who is in charge. Top it up with test STRK when it runs low.</p>${button('copy', roles.operator, 'Copy address')}</div></div>`;
  out += `<details style="margin-top:26px"><summary style="cursor:pointer;min-height:44px;font-weight:600;font-size:18px">Call off an open market (${live.length})</summary><div class="mini sm">${live.map(m => `<div class="row sp"><span style="flex:1 1 200px"><b>${esc(m.q)}</b><br><span class="dim">Market ${m.id}, ${strk(pot(m))} STRK in pool</span></span>${button('call', m.id, 'Call off')}</div>`).join('')}</div></details>`;
  return out;
}

function draw() {
  const W = wide.matches, bets = myMarkets(), signIn = empty('Connect your wallet', 'Your bets and groups are stored on Starknet.', button('wallet', '', 'Connect', 'main'));
  $('net').hidden = !chain;
  $('wal').innerHTML = me ? `${balance === null ? '' : strk(balance) + ' STRK'}` || short(me) : 'Connect'; $('wal').className = me ? '' : 'main';
  $('wal').setAttribute('aria-label', me ? `Wallet ${short(me)}` : 'Connect wallet');
  $('nav').innerHTML = Object.entries(TABS).map(([k, v]) => button('tab', k, `${ic(k)}<span>${v}${k === 'bets' && toCheck().length ? ` (${toCheck().length})` : ''}</span>`, '', k === (tab === 'market' ? 'markets' : tab) ? 'aria-current="page"' : '')).join('') + (W && canAdmin() ? button('admin', '', `Admin${waiting() ? ` (${waiting()})` : ''}`, '', tab === 'admin' ? 'aria-current="page"' : '') : '');
  if (tab === 'admin' && roles && !canAdmin()) tab = 'markets';
  $('v-admin').hidden = tab !== 'admin' || !canAdmin();
  const typing = $('v-admin').contains(document.activeElement) && document.activeElement.matches('input') && document.activeElement.value;
  if (!$('v-admin').hidden && !typing) $('v-admin').innerHTML = adminHTML()
  for (const k of [...Object.keys(TABS), 'market', 'help']) $('v-' + k).hidden = k !== tab;
  if (tab === 'market') $('v-market').innerHTML = marketHTML(find(openId));
  if (tab === 'help' && !$('v-help').innerHTML) $('v-help').innerHTML = HELP;
  document.title = tab === 'market' && find(openId) ? `${find(openId).q} | Privict` : 'Privict';
  const slipOn = W && ['markets', 'market'].includes(tab);
  document.querySelector('.shell').classList.toggle('solo', W && !slipOn);
  $('intro').hidden = !!me || !ready; $('intro').innerHTML = `<p><b>New to Privict?</b> Pick YES or NO, stake STRK from a Starknet wallet, and share the pool if you're right.</p><div class="acts">${button('tab', 'help', 'How it works')}${button('wallet', '', 'Connect wallet', 'main')}</div>`;
  const notice = tab === 'markets' ? alertHTML() : ''; $('alerts').innerHTML = notice; $('alerts').hidden = !notice;
  const tg = /^https:\/\/t\.me\/\w+$/.test(chain?.config.telegram || '') ? chain.config.telegram : '';
  $('tg').hidden = !tg; if (tg) $('tg').innerHTML = `<a href="${tg}" target="_blank" rel="noopener">Get result alerts on Telegram</a>`;
  $('right').hidden = !slipOn; $('left').hidden = !me;
  const live = bets.filter(m => ['open', 'proposed', 'disputed'].includes(m.status)), collect = bets.reduce((sum, m) => sum + (mine(m).claimed ? 0n : mine(m).claimable), 0n) + groups.reduce((sum, g) => sum + g.claimable, 0n), openGroups = groups.filter(g => g.status === 'open');
  $('left').innerHTML = me ? `<div class="sum">${[['Balance', balance === null ? '…' : strk(balance) + ' STRK'], ['Open bets', live.length], ['Open groups', openGroups.length], ['To collect', strk(collect) + ' STRK']].map(x => `<span>${x[0]}<b>${x[1]}</b></span>`).join('')}</div>` : '';
  if (!slip || !find(slip.id) || !isOpen(find(slip.id))) { const m = markets.filter(isOpen).sort(byPool)[0]; slip = m ? { id: m.id, yes: true, amount: STAKES[0] } : null; }
  if (tab === 'market' && find(openId) && isOpen(find(openId)) && slip?.id !== openId) slip = { id: openId, yes: true, amount: slip?.amount || STAKES[0] };
  $('right').innerHTML = slipOn ? `<div class="card">${slip ? slipHTML() : `<h2>Bet slip</h2><p class="dim">${ready ? 'No open markets right now.' : 'Loading markets.'}</p>`}</div>` : '';
  drawList();
  $('pitchinfo').textContent = `Ask a question people want to bet on. At ${target} votes it's reviewed and can go live, and you earn 1% of its pool.`;
  const soon = empty('Opening soon', 'This starts when Privict goes live on Starknet Sepolia.');
  const shown = pitches.filter(p => !BLOCKED.test(p.q) && (p.status !== 'rejected' || (me && same(p.author, me)))).sort((a, b) => (b.status === 'voting') - (a.status === 'voting') || b.votes - a.votes || b.id - a.id);
  $('pitches').innerHTML = !chain ? soon : shown.map(pitchCard).join('') || empty('No pitches yet', 'Pitch the first one. Your own vote counts.', button('newpitch', '', 'New pitch', 'main'));
  $('groups').innerHTML = !chain ? soon : !me ? signIn : groups.map(groupCard).join('') || empty('No group bets yet', 'Start one and send the link to your friends.', button('newgroup', '', 'New group bet', 'main'));
  const past = me ? owed.list.map((o, i) => `<div class="notice"><p>You have <b>${strk(o.total)} STRK</b> to collect from ${o.ids.length === 1 ? 'a bet' : `${o.ids.length} bets`} on an earlier version of Privict.</p><div class="acts">${button('claimold', i, `Collect ${strk(o.total)} STRK${o.quiet ? ' privately' : ''}`, 'main')}</div></div>`).join('') : '';
  const extra = past + (secret?.loose ? `<div class="notice"><p>You have <b>${strk(secret.loose)} STRK</b> in your private betting address.</p><div class="acts">${button('sweep', '', 'Move to private balance', 'main')}</div></div>` : me && !secret && chain && PRIVACY[hex(chain.config.chainId)] ? `<p class="sm dim">Bet privately before? ${button('findhidden', '', 'Show private bets', 'link')}</p>` : '');
  $('bets').innerHTML = !chain ? soon : !me ? signIn : extra + (bets.map(betCard).join('') || empty('No bets yet', 'Your bets and winnings will show here.', button('tab', 'markets', 'See markets', 'main')));
  $('foot').textContent = `Questions, starting odds and most results come from Polymarket. Privict isn't affiliated with Polymarket.${chain ? ` Privict runs on ${chain.config.network}, a test network, so STRK here has no value.` : ''}`;
  $('contract').hidden = !chain; if (chain) $('contract').href = `${chain.config.explorer}/contract/${chain.config.market}`;
}

// ---- dialogs
const open = html => { $('dlg').innerHTML = html; if (!$('dlg').open) $('dlg').showModal(); };
const shut = () => $('dlg').close();
const reslip = () => { if (wide.matches) draw(); else $('dlg').innerHTML = slipHTML(); };
const foot = label => `<p class="err" id="err" role="alert"></p><div class="two"><button type="button" data-a="shut">Cancel</button><button class="main">${label}</button></div>`;
const pickField = '<label>Your pick<select id="g-me"><option value="yes">YES</option><option value="no">NO</option></select></label>';
const needWallet = async () => !!me || connect();

async function groupSheet(q = '') {
  if (!(await needWallet())) return;
  open(`<form data-f="group"><h2>New group bet</h2><label>Question<input id="g-q" maxlength="130" required value="${esc(q)}" placeholder="Will…?"></label><label>Group name<input id="g-name" maxlength="36" required placeholder="Sunday crew"></label><div class="two"><label>Stake each<select id="g-st">${[1, 2, 5, 10, 25].map(n => `<option value="${n}">${n} STRK</option>`).join('')}</select></label>${pickField}</div><label>Judge's wallet address<input id="g-j" required autocomplete="off" placeholder="0x…"></label><p class="sm dim">Choose someone you all trust. They can't bet.</p><div class="two"><label>Betting closes in<select id="g-c">${[[3600, '1 hour'], [21600, '6 hours'], [DAY, '1 day'], [3 * DAY, '3 days'], [7 * DAY, '7 days'], [30 * DAY, '30 days']].map(x => `<option value="${x[0]}" ${x[0] === DAY ? 'selected' : ''}>${x[1]}</option>`).join('')}</select></label><label>Then judge within<select id="g-b">${[1, 3, 7, 30, 90].map(n => `<option value="${n}" ${n === 7 ? 'selected' : ''}>${n} ${n === 1 ? 'day' : 'days'}</option>`).join('')}</select></label></div>${foot('Create group')}</form>`);
}
// ---- matching pitches to Polymarket, so their results post automatically
let matches = [], picked = null;
async function searchMatches(q, limits) {
  const res = await fetch('find' + searchQuery(q), { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('Search answered ' + res.status);
  return suggest(await res.json(), q, now(), { ...limits, allowed: t => !BLOCKED.test(t) });
}
const matchCards = (a, id, label) => matches.map((m, i) => `<article class="card"><div><p class="sm dim">${m.exact ? '<b>Same question.</b> ' : ''}Closes ${exact(m.close)}. YES ${m.p}%.</p><h3>${esc(m.q)}</h3>${m.e ? `<p class="sm dim">${esc(m.e)}</p>` : ''}</div>${m.differs ? '<p class="note">Check carefully: a number, date or key word is different.</p>' : ''}${button(a, id, label, m.exact ? 'main' : '', `type="button" data-s="${i}"`)}</article>`).join('');
const listSites = () => { $('p-sites').innerHTML = (SOURCES[$('p-c').value] || []).map(x => `<option value="${x}">`).join(''); };
async function suggestPitch() {
  const q = $('p-q').value.trim();
  if (q.length < 10 || picked?.q === q) return;
  try { matches = await searchMatches(q, { from: 8 * DAY, to: 170 * DAY }); } catch { matches = []; }
  if (!$('p-q') || $('p-q').value.trim() !== q) return;
  $('p-m').innerHTML = matches.length ? `<p class="sm">Is it one of these? Its result will post automatically.</p>${matchCards('usematch', '', 'Use this question')}` : '';
}
// ---- advice from the AI that searches the web. It never approves anything itself.
const advice = new Map();
const CHECKED = { unknown: ['Answer still unknown', 'The answer may already be known'], clear: ['Clear YES or NO', 'People could disagree on the answer'], source: ['Source fits', "The source may not show the answer"], timing: ['Closes in time', 'The answer could come out before betting closes'], new: ['Not listed already', 'A similar market is already open'], allowed: ['Within the rules', 'It may break the market rules'] };
function adviceHTML(id) {
  const a = advice.get(id);
  if (!a || a.state === 'working') return '<p class="dim">The AI is searching the web about this pitch…</p>';
  if (a.state === 'off') return '<p class="sm dim">AI check is off. Add an AI key on Render to turn it on.</p>';
  if (a.state !== 'done') return `<p class="sm dim">${esc(a.why || "The AI check isn't available right now.")}</p>`;
  const checks = Object.entries(CHECKED).map(([k, [good, bad]]) => `<li>${a.checks?.[k] === true ? good : a.checks?.[k] === false ? `<b>${bad}</b>` : `Not sure: ${good.toLowerCase()}`}</li>`).join('');
  const pages = (a.pages || []).filter(x => /^https:\/\//.test(x.url)).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title || 'Page it read')}</a>`).join('<br>');
  return `<div class="note st" style="gap:8px"><p><b>AI advice: ${{ approve: 'looks good', fix: 'needs a closer look', reject: 'reject' }[a.advice] || 'needs a closer look'}</b></p><p>${esc(a.why)}</p><ul class="plain sm">${checks}</ul>${a.better ? `<p class="sm">Better wording: ${esc(a.better)}</p>` : ''}${pages ? `<p class="sm">${pages}</p>` : ''}${a.searched ? '' : "<p class=\"sm\">It didn't find any pages, so check this yourself.</p>"}<p class="sm dim">AI can be wrong. You decide.</p></div>`;
}
async function askAdvice(id) {
  if (['done', 'off'].includes(advice.get(id)?.state)) return;
  advice.delete(id);
  for (let i = 0; i < 40 && $('dlg').open && $('dlg').querySelector(`[data-review="${id}"]`); i++) {
    try { const res = await fetch(`/review/${id}`, { cache: 'no-store' }); if (!res.ok) throw 0; advice.set(id, await res.json()); } catch { advice.set(id, { state: 'failed' }); }
    if (advice.get(id).state !== 'working') break;
    await new Promise(r => setTimeout(r, 3000));
  }
  if (!advice.get(id) || advice.get(id).state === 'working') advice.set(id, { state: 'failed', why: 'The AI check is taking too long. Close this and try again.' });
  const box = $('dlg').querySelector(`[data-advice="${id}"]`);
  if (box) box.innerHTML = adviceHTML(id);
}
async function approveSheet(id) {
  const p = pitches[id - 1], head = `<div class="st" data-review="${id}"><h2>Approve this pitch</h2><h3>${esc(p.q)}</h3>`;
  const own = p.close > now() + 3600 ? `${button('approveown', id, 'List as pitched, anyone can post the result')}` : '<p class="note">The date pitched has passed, so it can only be listed with a match.</p>';
  const host = site(p.s.split(':')[0]), checks = `<p>Decided by: ${esc(p.s)}${host ? `. <a href="https://${host}" target="_blank" rel="noopener noreferrer">Open ${host}</a>` : ''}</p><p class="sm"><b>Check before you approve</b></p><ul class="plain sm"><li>Is the answer still unknown today?</li><li>Will that source clearly show YES or NO?</li><li>Does betting close before the answer is out? It closes ${exact(p.close)}.</li></ul>`;
  const end = `<div class="st" style="gap:10px">${own}<button data-a="shut">Cancel</button></div></div>`;
  const ai = () => `<div data-advice="${id}" aria-live="polite">${adviceHTML(id)}</div>`;
  if (advice.get(id)?.state === 'failed') advice.delete(id);
  open(`${head}${checks}${ai()}<p class="dim">Looking for this question on Polymarket…</p>${end}`);
  askAdvice(id);
  let note;
  try { matches = await searchMatches(p.q); note = matches.length ? 'Choose a match and the result posts automatically. The market will use the wording and closing time shown here.' : 'No match found. Anyone can post the result with a deposit.'; } catch { matches = []; note = "Couldn't search Polymarket right now. Cancel and try again, or list it as pitched."; }
  if ($('dlg').open && !busy && $('dlg').querySelector(`[data-review="${id}"]`)) open(`${head}${checks}${ai()}<p class="dim">${note}</p>${matchCards('approvematch', id, 'Use this match')}${end}`);
}

async function pitchSheet() {
  if (!(await needWallet())) return;
  matches = []; picked = null;
  open(`<form data-f="pitch"><h2>New pitch</h2><label>YES or NO question<input id="p-q" maxlength="130" required placeholder="Will…?"></label><div id="p-m" class="st" style="gap:10px" aria-live="polite"></div><div class="two"><label>Category<select id="p-c">${CATS.map(c => `<option>${c}</option>`).join('')}</select></label><label>Betting closes in (days)<input id="p-d" type="number" min="8" max="170" value="14" required></label></div><label>Website that will show the answer<input id="p-s" maxlength="76" required list="p-sites" autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="laliga.com"></label><datalist id="p-sites"></datalist><label id="p-lw">What to look for there<input id="p-l" maxlength="60" required placeholder="Match report, starting line-up"></label><p class="sm dim">Include a date in your question, like "by January 31, 2027". Voting lasts 7 days, and your own vote counts. If it goes live, you earn 1% of the pool once it settles.</p>${foot('Submit pitch')}</form>`);
  listSites();
}
async function joinSheet(id) {
  if (!chain) return;
  let g;
  try { g = await chain.group(id, me || 0); } catch { toast('That group link doesn\'t work.'); return; }
  if (g.me.joined || (me && same(g.judge, me))) return;
  if (g.status !== 'open' || now() >= g.close) { open(`<div class="st"><h2>${esc(g.name)}</h2><p>Betting in this group has closed.</p><button class="main" data-a="shut">OK</button></div>`); return; }
  open(`<form data-f="join" data-id="${id}" data-stake="${g.stake}"><h2>Join ${esc(g.name)}</h2><h3>${esc(g.q)}</h3><p class="dim">${g.members} in so far. Closes ${exact(g.close)}. Judge: ${short(g.judge)}</p>${pickField}<p class="sm dim">Nobody can see your pick until you open it after betting closes.</p>${BLOCKED.test(g.q) ? '<p class="err">This question breaks the rules on harm or private lives, so it can\'t be joined here.</p><button type="button" data-a="shut">Close</button>' : foot(me ? `Stake ${strk(g.stake)} STRK` : 'Connect to join')}</form>`);
}

// ---- actions
const words = s => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
const duplicate = q => { const a = words(q); return [...markets.filter(isOpen), ...pitches.filter(p => p.status === 'voting')].find(x => { const b = words(x.q), both = [...a].filter(w => b.has(w)).length; return both / Math.max(a.size, b.size, 1) >= 0.75; }); };
const groupOf = id => groups.find(g => g.id === Number(id));
const go = name => {
  const from = tab;
  if (from === 'markets') lastScroll = scrollY;
  tab = TABS[name] || ['market', 'help'].includes(name) || (name === 'admin' && canAdmin()) ? name : 'markets';
  draw(); scrollTo(0, from === 'market' && tab === 'markets' ? lastScroll : 0);
};
const ACTIONS = {
  tab: id => { location.hash = id; go(id); },
  cat: id => { cat = id; $('feat').scrollLeft = 0; drawList(); },
  slide: n => { rest(); slideTo(Number(n)); },
  play: () => { playing = !playing; restUntil = 0; dots(); },
  sort: id => { sort = id; drawList(); },
  shut, retry: () => { failed = false; draw(); load(); },
  wallet: () => { if (!me) return connect(); open(`<div class="st"><h2>Your wallet</h2><p style="overflow-wrap:anywhere">${me}</p><p class="dim">${balance === null ? '' : strk(balance) + ' test STRK'}</p><p><a href="https://faucet.starknet.io" target="_blank" rel="noopener">Get free test STRK</a></p>${canAdmin() ? button('admin', '', `Admin page${waiting() ? ` (${waiting()} waiting)` : ''}`) : ''}<div class="two">${button('copy', me, 'Copy address')}${button('disconnect', '', 'Disconnect')}</div><button class="main" data-a="shut">Done</button></div>`); },
  pick: async i => { shut(); try { await useWallet(injected()[i], false); } catch (error) { toast(esc(reason(error))); } },
  disconnect: () => { if (me) { const { [me]: _, ...rest } = shadows(); store.set('privict-shadow', JSON.stringify(rest)); } wallet = me = balance = roles = null; recall(); if (tab === 'admin') tab = 'markets'; positions = []; votes = []; groups = []; store.set('privict-wallet', ''); shut(); draw(); },
  copy: async value => { try { await navigator.clipboard.writeText(value); toast('Copied'); } catch { open(`<div class="st"><h2>Copy this</h2><textarea readonly>${esc(value)}</textarea><button class="main" data-a="shut">Done</button></div>`); } },
  bet: (id, s) => { slip = { id: Number(id), yes: s === 'yes', amount: slip?.amount || STAKES[0] }; if (wide.matches) draw(); else open(slipHTML()); },
  side: (_, s) => { slip.yes = s === 'yes'; reslip(); },
  stake: i => { slip.amount = STAKES[i]; reslip(); },
  friends: id => groupSheet(find(id).q), pgroup: id => groupSheet(pitches[id - 1].q), newgroup: () => groupSheet(), newpitch: pitchSheet,
  vote: id => { const on = !votes[id - 1]; return send(tx.vote(chain.config, id, on), on ? 'Vote counted.' : 'Vote removed.'); },
  hide: async () => {
    if (hide) { hide = false; return reslip(); }
    const m = find(slip.id), phone = !wide.matches;
    if (!(await needWallet())) return;
    if (hasCreator(m) && same(m.creator, me)) return sheet('Bet publicly on this one', '<p>You pitched this market and earn from it, so people should see when you bet on it.</p>');
    if (isArbiter()) return sheet('Bet publicly', '<p>You rule on disputes, so people should be able to see your bets.</p>');
    if (!(await unlock())) return;
    hide = true;
    if (phone) open(slipHTML()); else draw();
  },
  findhidden: async () => { if (await unlock()) { draw(); toast(myMarkets().some(m => hiddenBet(m).yes || hiddenBet(m).no) ? 'Your private bets are showing.' : 'No private bets on this account yet.'); } },
  claimhidden: () => send(hiddenDue().flatMap(m => tx.claim(chain.config, m.id)), 'Collected to your private balance.', { collect: me }),
  // Deposits won in a dispute are paid straight to the private address, so they need moving back.
  claimold: async i => {
    const o = owed.list[i], calls = o.ids.flatMap(n => tx.claim({ ...chain.config, market: o.market }, n));
    if (await send(calls, o.quiet ? 'Collected to your private balance.' : 'Collected to your wallet.', o.quiet ? { collect: me } : null)) { owed = { who: '', list: [] }; draw(); checkOlder(); }
  },
  sweep: () => send([tx.transfer(chain.config, secret.address, 0n)], 'Moved to your private balance.', { collect: me }),
  claim: id => send(tx.claim(chain.config, id), 'Collected.'),
  dispute: id => { const bond = 5n * STRK; open(`<div class="st"><h2>Dispute this result?</h2><p>You pay a <b>${strk(bond)} STRK deposit</b>. An arbiter then decides.</p><p>${find(id).openResults ? `If you're right, you get it back, plus the ${strk(find(id).deposit)} STRK deposit of whoever posted the result and ${strk(posterPart(find(id), !find(id).outcome))} STRK. If not, yours goes to them.` : 'If the result changes, you get it back. If not, it goes to the winners.'}</p><div class="two"><button data-a="shut">Cancel</button>${button('disputeyes', id, 'Dispute', 'main')}</div></div>`); },
  disputeyes: id => { const m = find(id), seen = publicBet(m).yes + publicBet(m).no; return send(tx.dispute(chain.config, id, 5n * STRK), 'Dispute sent to the arbiter.', seen ? null : { fund: 5n * STRK }); },
  seen: () => { store.set('privict-seen', JSON.stringify([...seenAlerts(), ...toCheck().map(alertKey)].slice(-200))); draw(); },
  checkresults: () => { ACTIONS.seen(); ACTIONS.tab('bets'); },
  admin: () => { shut(); location.hash = 'admin'; go('admin'); },
  accept: () => send(tx.becomeAdmin(chain.config, roles, me), 'You now run Privict.'),
  approve: approveSheet,
  approvematch: (id, i) => {
    const m = matches[i], p = pitches[id - 1], live = markets.find(x => x.pm === m.pm && isOpen(x)), next = chain.marketCount + 1;
    if (live) return send([tx.review(chain.config, id, live.id)], 'Already listed, so the pitch now points to that market.');
    return send([tx.createMarket(chain.config, { ...m, c: cleanCat(p.c), creator: p.author }, next), tx.review(chain.config, id, next)], 'Pitch is live. Its result will post automatically.');
  },
  usematch: (_, i) => {
    picked = matches[i]; $('p-q').value = picked.q; $('p-s').value = picked.s;
    $('p-d').value = Math.min(170, Math.max(8, Math.round((picked.close - now()) / DAY))); $('p-d').disabled = $('p-s').disabled = $('p-l').disabled = true; $('p-lw').hidden = true;
    $('p-m').innerHTML = `<p class="note">Matched. Betting would close ${exact(picked.close)}, and the result will come from Polymarket.</p>`;
  },
  approveown: id => { const p = pitches[id - 1], next = chain.marketCount + 1; return send([tx.createMarket(chain.config, { q: p.q, s: p.s, c: cleanCat(p.c), close: p.close, creator: p.author, openResults: true }, next), tx.review(chain.config, id, next)], 'Pitch is live.'); },
  aioff: () => send(tx.setReviewer(chain.config, 0), 'The AI reviewer is off.'),
  aion: () => send(tx.setReviewer(chain.config, roles.operator), 'The AI reviewer is on.'),
  reject: id => confirm('Reject this pitch?', pitches[id - 1].q, 'rejectyes', id, 'Reject'),
  rejectyes: id => send([tx.review(chain.config, id, 0)], 'Pitch rejected.'),
  post: async (id, s) => {
    if (!(await needWallet())) return;
    if (isArbiter()) return toast('You rule on disputes, so someone else has to post this result.');
    const m = find(id), word = s.toUpperCase();
    if (balance !== null && balance < DEPOSIT) return toast('You need 5 test STRK for the deposit.');
    open(`<div class="st"><h2>Post ${word} as the result?</h2><h3>${esc(m.q)}</h3><p class="sm dim">Decided by: ${esc(m.s)}</p><p>You pay a <b>${strk(DEPOSIT)} STRK deposit</b>. Bettors then have 24 hours to dispute it.</p><p>If the result stands, you get it back, plus ${strk(posterPart(m, s === 'yes'))} STRK. If it's ruled wrong, you lose it.</p><div class="two"><button data-a="shut">Cancel</button>${button('postyes', id, `Post ${word}`, 'main', `data-s="${s}"`)}</div></div>`);
  },
  postyes: (id, s) => send(tx.post(chain.config, id, s === 'yes', DEPOSIT), 'Result posted.'),
  rule: (id, s) => confirm(`Make ${s.toUpperCase()} the final result?`, `${find(id).q} This can't be changed.`, 'ruleyes', id, `Rule ${s.toUpperCase()}`, s),
  ruleyes: (id, s) => send([tx.market(chain.config, 'rule', [id, s === 'yes' ? 1 : 0])], 'Final result saved.'),
  call: id => confirm('Call off this market?', `${find(id).q} Everyone gets their stake back. This can't be undone.`, 'callyes', id, 'Call off'),
  callyes: id => send([tx.market(chain.config, 'cancel', [id])], 'Market called off.'),
  fees: () => send([tx.market(chain.config, 'withdraw_fees', [me])], 'Fees collected.'),
  uninvite: () => send(tx.inviteAdmin(chain.config, 0, roles, me), 'Invitation withdrawn.'),
  judge: (id, s) => { open(`<div class="st"><h2>Enter ${s.toUpperCase()} as the result?</h2><p>You can't change it afterwards.</p><div class="two"><button data-a="shut">Cancel</button>${button('judgeyes', id, 'Confirm', 'main', `data-s="${s}"`)}</div></div>`); },
  judgeyes: (id, s) => send(tx.group(chain.config, 'judge', [id, s === 'yes' ? 1 : 0]), 'Result entered.'),
  gdispute: id => send(tx.group(chain.config, 'dispute', [id]), 'Dispute counted. Two thirds of the group must agree for a refund.'),
  grefund: id => send(tx.group(chain.config, 'refund', [id]), 'Refunds unlocked.'),
  gclaim: id => send(tx.group(chain.config, 'claim', [id]), 'Collected.'),
  openpick: id => { const p = savedPick(groupOf(id)); if (p) return openPick(id, p[0], p[1]); open(`<form data-f="restore" data-id="${id}"><h2>Open your pick</h2><p>This pick was sealed on another device. Paste its backup code.</p><label>Backup code<input id="r-code" required autocomplete="off" placeholder="privict-…"></label>${foot('Open pick')}</form>`); },
  backup: id => open(`<div class="st"><h2>Back up your pick</h2><p>You need this code to open your pick if you clear this browser or change phone. <b>Anyone who sees it knows your pick.</b></p><textarea readonly>${esc(backup(groupOf(id)))}</textarea><div class="two"><button data-a="shut">Done</button>${button('copy', esc(backup(groupOf(id))), 'Copy code', 'main')}</div></div>`),
};
const confirm = (title, body, a, id, label, s = '') => open(`<div class="st"><h2>${esc(title)}</h2><p>${esc(body)}</p><div class="two"><button data-a="shut">Cancel</button>${button(a, id, esc(label), 'main', `data-s="${s}"`)}</div></div>`);
const isAddress = v => /^0x[0-9a-f]{50,64}$/i.test(v);
const openPick = (id, pick, salt) => send(tx.group(chain.config, 'open_pick', [id, pick, BigInt(salt) & ((1n << 128n) - 1n), BigInt(salt) >> 128n]), 'Pick opened.');

const FORMS = {
  async bet() {
    if (!me) { await connect(); if (!me) return; }
    const m = find(slip.id), { yes, amount } = slip;
    if (!isOpen(m)) return 'Betting on this market has closed.';
    const quiet = hide && !!secret;
    if (quiet && hasCreator(m) && same(m.creator, me)) { hide = false; reslip(); return; }
    if (!quiet && balance !== null && balance < amount) return 'You need more test STRK. Get some at faucet.starknet.io.';
    await send(tx.bet(chain.config, m.id, yes, amount), `${strk(amount)} STRK on ${side(yes)}${quiet ? ', privately' : ''}.`, quiet ? { fund: amount } : null);
  },
  async group() {
    const q = $('g-q').value.trim(), name = $('g-name').value.trim(), judge = $('g-j').value.trim(), stake = BigInt($('g-st').value) * STRK;
    if (q.length < 5 || !name) return 'Fill in every field.';
    if (BLOCKED.test(q)) return "Bets on people being hurt, or on their private lives, aren't allowed.";
    if (!isAddress(judge)) return "Enter the judge's full Starknet address. It starts with 0x.";
    if (same(judge, me)) return "The judge can't be you, because you're betting.";
    if (new TextEncoder().encode(q).length > 140 || new TextEncoder().encode(name).length > 40) return 'Use a shorter question or name.';
    const close = now() + Number($('g-c').value), judgeBy = close + Number($('g-b').value) * DAY;
    const sealed = await sealPick($('g-me').value === 'yes');
    if (await send(tx.createGroup(chain.config, { name, q, judge, stake, close, judgeBy, sealed }), 'Group created. Copy the invite link to share it.')) ACTIONS.tab('groups');
  },
  async join(form) {
    const yes = $('g-me').value === 'yes', { id, stake } = form.dataset;
    if (!me) { await connect(); if (me) await joinSheet(Number(id)); return; }
    if (balance !== null && balance < BigInt(stake)) return 'You need more test STRK. Get some at faucet.starknet.io.';
    const sealed = await sealPick(yes);
    if (await send(tx.joinGroup(chain.config, id, BigInt(stake), sealed), "You're in. Back up your pick from the group card.")) ACTIONS.tab('groups');
  },
  async pitch() {
    const q = $('p-q').value.trim(), look = $('p-l').value.trim(), days = Number($('p-d').value);
    const match = picked?.q === q ? picked : null, s = match ? $('p-s').value.trim() : `${site($('p-s').value) || ''}: ${look}`;
    if (BLOCKED.test(q)) return "Bets on people being hurt, or on their private lives, aren't allowed.";
    if (!match && !(days >= 8 && days <= 170)) return 'Choose between 8 and 170 days, so voting can finish first.';
    const problem = match ? null : pitchProblem({ q, where: $('p-s').value, look, close: now() + days * DAY, now: now() });
    if (problem) return problem;
    if (new TextEncoder().encode(q).length > 140 || new TextEncoder().encode(s).length > 80) return 'Use fewer words.';
    const d = duplicate(q); if (d) return 'This looks like an existing one: ' + d.q;
    await send(tx.pitch(chain.config, q, s, $('p-c').value, match ? match.close : now() + days * DAY), 'Pitch is open for votes.');
  },
  async votes() {
    const n = Number($('a-votes').value);
    if (!Number.isInteger(n) || n < 1 || n > 1000) return 'Choose a whole number from 1 to 1000.';
    await send(tx.setVoteTarget(chain.config, n), `Pitches now need ${n} ${n === 1 ? 'vote' : 'votes'}.`);
  },
  async arbiter() {
    const to = $('a-arbiter').value.trim();
    if (!isAddress(to)) return 'Enter a full Starknet address. It starts with 0x.';
    $('a-arbiter').value = '';
    await send([tx.market(chain.config, 'set_arbiter', [to])], 'Arbiter changed.');
  },
  async handover() {
    const to = $('a-owner').value.trim();
    if (!isAddress(to)) return 'Enter a full Starknet address. It starts with 0x.';
    if (same(to, me)) return "That's already your wallet.";
    $('a-owner').value = '';
    await send(tx.inviteAdmin(chain.config, to, roles, me), 'Invitation sent. The other wallet has to accept it.');
  },
  async restore(form) {
    const parts = $('r-code').value.trim().match(/^privict-([01])-(0x[0-9a-f]+)$/i), g = groupOf(form.dataset.id);
    if (!parts || (await seal(me, parts[1] === '1', parts[2])) !== g.me.sealed) return "That code doesn't match this pick.";
    await openPick(g.id, parts[1], parts[2]);
  },
};

document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]');
  if (!b) { if (e.target === $('dlg') && !busy) shut(); return; }
  const { a, id, s } = b.dataset, scope = b.closest('[id]:not(button)')?.id;
  ACTIONS[a](id, s);
  if (!b.isConnected && scope) [...document.querySelectorAll(`#${scope} [data-a="${a}"]`)].find(x => x.dataset.id === id && x.dataset.s === s)?.focus({ preventScroll: true });
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const problem = await FORMS[e.target.dataset.f](e.target);
  if (problem) { const err = e.target.querySelector('.err') || e.target.appendChild(Object.assign(document.createElement('p'), { className: 'err' })); err.textContent = problem; }
});
$('dlg').addEventListener('cancel', e => { if (busy) e.preventDefault(); });
$('dlg').addEventListener('change', e => { if (e.target.id === 'p-q') suggestPitch(); if (e.target.id === 'p-c') listSites(); });
$('dlg').addEventListener('input', e => {
  // Changing the wording undoes the match.
  if (e.target.id !== 'p-q' || !picked || e.target.value.trim() === picked.q) return;
  picked = null; $('p-d').disabled = $('p-s').disabled = $('p-l').disabled = false; $('p-lw').hidden = false; $('p-s').value = ''; $('p-m').innerHTML = '';
});
$('dlg').addEventListener('click', e => { const app = e.target.closest?.('[data-app]'); if (app) store.set('privict-app', app.dataset.app); });
$('q').addEventListener('input', drawList);
$('feat').addEventListener('scroll', dots, { passive: true });
for (const e of ['pointerdown', 'touchstart', 'wheel']) $('feat').addEventListener(e, rest, { passive: true });
$('feat').addEventListener('keydown', e => {
  const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!by || e.target !== $('feat')) return;
  e.preventDefault(); rest(); slideTo(Math.round($('feat').scrollLeft / step()) + by);
});
setInterval(nextCard, 5000);
wide.addEventListener('change', () => { if ($('dlg').querySelector('.slip')) shut(); draw(); });
const route = () => {
  const h = location.hash.slice(1), g = h.match(/^g-(\d+)$/), m = h.match(/^m-(\d+)$/);
  if (g) { go('groups'); joinSheet(Number(g[1])); } else if (m) { openId = Number(m[1]); go('market'); } else if (h.startsWith('help')) { go('help'); $(h)?.scrollIntoView(); } else go(h);
};
document.querySelector('[data-skip]').addEventListener('click', e => { e.preventDefault(); $('main-content').focus(); });
addEventListener('hashchange', () => { if ($('dlg').open && !busy) shut(); route(); });

// Show the right page at once, then fill it in.
const first = location.hash.slice(1);
if (TABS[first]) tab = first; else if (/^m-\d+$/.test(first)) { openId = Number(first.slice(2)); tab = 'market'; } else if (first.startsWith('help')) tab = 'help';
draw();
await load();
const last = store.get('privict-wallet');
if (chain && last) {
  // Wallets can take a moment to appear on the page.
  for (let i = 0; i < 10 && !wallet; i++) {
    const w = injected().find(x => (x.id || 'default') === last);
    if (w) { await useWallet(w, true).catch(() => {}); break; }
    await new Promise(r => setTimeout(r, 200));
  }
} else if (chain && last === null && onPhone) {
  // First visit inside a wallet's own browser: connect straight away. After a disconnect, wait to be asked.
  const list = await findWallets();
  if (list.length === 1 && !wallet) await useWallet(list[0], false).catch(() => {});
}
// These need the wallet or the finished page. Anything else is already showing.
if (/^(g-\d+|admin|help-\w+)$/.test(location.hash.slice(1))) route();
setInterval(() => { if (!document.hidden && !busy && !$('dlg').open) load(); }, 30000);
