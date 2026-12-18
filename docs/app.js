import { Chain, DAY, STRK, creatorPart, hex, newSalt, payout, posterPart, same, seal, tx } from './starknet.js';
import { searchQuery, suggest } from './match.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const wide = matchMedia('(min-width:1000px)');
const CATS = ['Sport', 'Crypto', 'Politics', 'World', 'Entertainment', 'Tech', 'Crime', 'Gossip'];
const TABS = { markets: 'Markets', pitch: 'Pitch', groups: 'Groups', bets: 'My bets' };
const STAKES = [1, 2, 10].map(n => BigInt(n) * STRK);
// Same rule as the importer: no bets on people being hurt, or on their private lives.
const BLOCKED = /\b(die|dies|died|deaths?|dead|kill\w*|murdered|assassin\w*|shot|shooting|stab\w*|kidnap\w*|suicide|overdose|injur\w*|rap(e|ed|ist)|affairs?|cheat\w*|sex\w*|nudes?|pregnan\w*|abortion|cancer|diagnos\w*)\b/i;

const P = { All: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', Sport: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8l4 3-1.5 4.5h-5L8 11zM12 3v5M16 11l4.6-1.5M14.5 15.5l2.7 4M9.5 15.5l-2.7 4M8 11L3.4 9.5', Crypto: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7l4 5-4 5-4-5z', Politics: 'M3 9l9-5 9 5zM5 9v8M10 9v8M14 9v8M19 9v8M3 20h18', World: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18', Entertainment: 'M4 10h16v10H4zM4 10l-.6-3.6L18.7 4l.6 3.5zM9 6l2.5 3.5M14 5l2.5 3.5', Tech: 'M7 7h10v10H7zM10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4', Crime: 'M12 4v16M7 20h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z', Gossip: 'M4 5h16v11h-8l-5 4v-4H4zM8 9h8M8 12h5', markets: 'M5 19V11M12 19V5M19 19v-6', pitch: 'M4 10v4l11 5V5zM15 9a3 3 0 0 1 0 6M7 15.5V20h3v-3', groups: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6.5 6.5 0 0 1 3.5 6', bets: 'M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM14 6v12' };
const ic = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k]}"/></svg>`;
const tile = c => `<span class="ic" style="--c:#ffefb3">${ic(c)}</span>`;
const ENV = '<svg viewBox="0 0 46 34" role="img" aria-label="Sealed pick"><rect width="46" height="34" rx="5" fill="#ffefb3"/><path d="M0 4l23 17L46 4v25a5 5 0 0 1-5 5H5a5 5 0 0 1-5-5z" fill="#e6cf7f"/><path d="M1 3l22 17L45 3" fill="#fff9e0"/><circle cx="23" cy="20" r="6" fill="#013e37"/></svg>';

// ---- state
let chain = null, feed = new Map(), wallet = null, me = null, clock = 0;
let roles = null;
const details = [];
let markets = [], positions = [], pitches = [], votes = [], groups = [], balance = null, target = 10;
let tab = 'markets', cat = 'All', day = null, slip = null, ready = false, failed = false, busy = false, toastTimer;
const now = () => Math.floor(Date.now() / 1000) + clock;

// ---- formatting
const strk = v => { const n = Number((v * 100n) / STRK) / 100; return n.toLocaleString('en', { maximumFractionDigits: n < 100 ? 2 : 0 }); };
const short = a => '0x' + hex(a).slice(2).padStart(64, '0').slice(0, 4) + '…' + hex(a).slice(-4);
const when = t => new Date(t * 1000).toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' });
const exact = t => new Date(t * 1000).toLocaleString('en', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const dkey = t => { const d = new Date(t * 1000); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const side = yes => (yes ? 'YES' : 'NO');
const isOpen = m => m.status === 'open' && m.close > now();
const find = id => markets.find(m => m.id === Number(id));
const pot = m => m.yes + m.no;
/** YES share of the pool, or the guide odds until someone bets. */
const pct = m => (pot(m) ? Math.round(Number((m.yes * 1000n) / pot(m)) / 10) : m.guide);
const toast = html => { $('toast').innerHTML = html; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').innerHTML = ''; }, 6000); };

// ---- wallet
const injected = () => {
  const seen = new Set(), list = [];
  for (const key of Object.getOwnPropertyNames(window)) {
    if (!key.startsWith('starknet')) continue;
    const w = window[key];
    if (w && typeof w.request === 'function' && !seen.has(w.id || w)) { seen.add(w.id || w); list.push(w); }
  }
  return list;
};
const store = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

async function useWallet(w, silent) {
  const accounts = await w.request({ type: 'wallet_requestAccounts', params: { silent_mode: silent } });
  if (!accounts?.length) { if (silent) return; throw new Error('No account was shared.'); }
  if (!silent) await rightNetwork(w);
  wallet = w; me = hex(accounts[0]); store.set('privict-wallet', w.id || 'default');
  w.on?.('accountsChanged', a => { if (wallet === w) { me = a?.length ? hex(a[0]) : null; balance = null; positions = []; groups = []; votes = []; roles = null; load(); } });
  draw(); await load();
}
async function rightNetwork(w) {
  if (same(await w.request({ type: 'wallet_requestChainId' }), chain.config.chainId)) return;
  try { await w.request({ type: 'wallet_switchStarknetChain', params: { chainId: chain.config.chainId } }); } catch { /* checked below */ }
  if (!same(await w.request({ type: 'wallet_requestChainId' }), chain.config.chainId)) throw new Error(`Switch your wallet to ${chain.config.network}, then try again.`);
}
async function connect() {
  if (!chain) { open(`<div class="st"><h2>Opening soon</h2><p>Privict isn't on ${'Starknet Sepolia'} yet. You can look around until it opens.</p><button class="main" data-a="shut">OK</button></div>`); return false; }
  const list = injected();
  if (!list.length) {
    open(`<div class="st"><h2>Connect a Starknet wallet</h2><p><b>On a phone:</b> open this page in the browser inside the Ready or Braavos app.</p><p><b>On a computer:</b> install the Ready or Braavos extension, then reload.</p><p class="dim">Set the wallet to Sepolia. You can get free test STRK at <a href="https://faucet.starknet.io" target="_blank" rel="noopener">faucet.starknet.io</a>.</p><div class="two"><button data-a="shut">Close</button><button class="main" data-a="copy" data-id="${esc(location.href)}">Copy page link</button></div></div>`);
    return false;
  }
  if (list.length > 1) {
    open(`<div class="st"><h2>Choose a wallet</h2>${list.map((w, i) => `<button data-a="pick" data-id="${i}">${esc(w.name || w.id || 'Starknet wallet')}</button>`).join('')}</div>`);
    return false;
  }
  try { await useWallet(list[0], false); return true; } catch (error) { toast(esc(reason(error))); return false; }
}

// ---- transactions
const REASONS = { OWN_RESULT: "You posted this result, so someone else has to rule on it.", NOT_OPERATOR: "This wallet isn't the admin.", NOT_OWNER: "This wallet isn't the admin.", NOT_ARBITER: "This wallet isn't the arbiter.", ARBITER_CANNOT_POST: 'You rule on disputes, so someone else has to post this result.', ARBITER_IS_OPERATOR: "The arbiter can't be the updater account.", ID_TAKEN: 'Another market was listed at the same moment. Try again.', NOT_ENOUGH_VOTES: "This pitch doesn't have enough votes.", BETTING_CLOSED: 'Betting has closed.', NOT_OPEN: 'This market is no longer open.', ALREADY_VOTED: 'You already voted.', ALREADY_JOINED: 'You already joined this group.', JUDGE_IS_BETTING: "The judge can't be one of the people betting.", WINDOW_CLOSED: 'The time to dispute has passed.', WRONG_PICK: "That doesn't match the pick you sealed.", TOO_LATE: 'The time for this has passed.', STILL_BETTING: 'Wait until betting closes.', NOTHING_TO_CLAIM: 'There is nothing to collect yet.', VOTING_CLOSED: 'Voting has closed.', GROUP_FULL: 'This group is full.', NOT_PROPOSED: 'This result was already disputed or settled.', 'u256_sub Overflow': 'You need more test STRK.', 'insufficient balance': 'You need more test STRK.' };
function reason(error) {
  const raw = [error?.message, error?.data && JSON.stringify(error.data), typeof error === 'string' ? error : ''].join(' ');
  for (const [code, words] of Object.entries(REASONS)) if (raw.includes(code) || raw.includes([...code].map(c => c.charCodeAt(0).toString(16)).join(''))) return words;
  if (error?.code === 113 || /abort|reject|refus|denied|cancel/i.test(raw)) return 'Cancelled in your wallet.';
  return String(error?.message || 'Something went wrong. Try again.').slice(0, 160);
}
/** Asks the wallet to send calls, then waits for Starknet. Returns true if it worked. */
async function send(calls, done) {
  if (busy) return false;
  if (!me && !(await connect())) return false;
  busy = true;
  open('<div class="st"><h2>Confirm in your wallet</h2><p class="dim">Check the amount, then approve it.</p></div>');
  try {
    await rightNetwork(wallet);
    const { transaction_hash: hash } = await wallet.request({ type: 'wallet_addInvokeTransaction', params: { calls } });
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
    pitches = ideas;
    if (me) {
      const account = me;
      const [b, pos, v, g, who] = await Promise.all([chain.balance(account), chain.positions(account, list.length), chain.votes(account, ideas.length), chain.groupsOf(account), chain.roles()]);
      if (account === me) { balance = b; positions = pos; votes = v; groups = g; roles = who; }
    }
    ready = true; failed = false;
  } catch (error) { console.error(error); failed = true; }
  draw();
}
const mine = m => positions[m.id - 1] || { yes: 0n, no: 0n, claimable: 0n, claimed: false };

// ---- views
const button = (a, id, label, cls = '', extra = '') => `<button class="${cls}" data-a="${a}" data-id="${id}" ${extra}>${label}</button>`;
const bet = (m, yes, label) => button('bet', m.id, label, (yes ? 'y' : 'n') + (wide.matches && slip?.id === m.id && slip.yes === yes ? ' on' : ''), `data-s="${yes ? 'yes' : 'no'}"`);
const empty = (title, body, action = '') => `<div class="empty"><h3>${title}</h3><p class="dim">${body}</p>${action}</div>`;
const sub = m => (m.e && m.e.replace(/\W/g, '') !== m.q.replace(/\W/g, '') ? `<p class="sm dim">${esc(m.e)}</p>` : '');

// ---- results that anyone can post
const DEPOSIT = 5n * STRK;
const hasCreator = m => !!m.creator && BigInt(m.creator) !== 0n;
const creatorNote = m => (m.creatorBet ? '<p class="sm"><b>The person who pitched this has bet on it.</b></p>' : '');
const needsResult = m => m.openResults && m.status === 'open' && m.close <= now() && now() <= m.resolveBy;
/** The arbiter can't post, so they stay free to rule on a dispute. */
const postButtons = m => (roles && same(roles.arbiter, me) ? '<p class="sm dim">You rule on disputes, so someone else has to post this result.</p>' : button('post', m.id, 'Result: YES', 'y', 'data-s="yes"') + button('post', m.id, 'Result: NO', 'n', 'data-s="no"'));

function state(m) {
  if (needsResult(m)) return `<b>Betting closed.</b> Do you know the result? Post it to earn ${strk(posterPart(m))} STRK. Needed by ${exact(m.resolveBy)}, or everyone is refunded.`;
  if (m.status === 'settled') return `<b>${side(m.outcome)} won.</b>`;
  if (m.status === 'cancelled') return '<b>Called off.</b> All stakes can be taken back.';
  if (m.status === 'disputed') return '<b>Result disputed.</b> An arbiter is deciding.';
  if (m.status === 'proposed') return `<b>Result posted: ${side(m.outcome)}.</b> ${now() < m.stageAt + DAY ? `Can be disputed until ${exact(m.stageAt + DAY)}.` : 'Being completed.'}`;
  return '<b>Betting closed.</b> Waiting for the result.';
}
function card(m) {
  const p = pct(m);
  return `<article class="card"><div class="qh">${tile(m.c)}<div><p class="sm dim">${hasCreator(m) ? `Pitched by ${me && same(m.creator, me) ? 'you' : short(m.creator)} · ` : ''}${isOpen(m) ? 'Closes' : 'Closed'} ${when(m.close)}</p><h3>${esc(m.q)}</h3>${sub(m)}${creatorNote(m)}</div></div><div class="bar"><i style="width:${p}%"></i></div>${isOpen(m)
    ? `<div class="two">${bet(m, true, `YES ${p}%`)}${bet(m, false, `NO ${100 - p}%`)}</div><div class="row sp"><span class="sm dim">${pot(m) ? `${strk(pot(m))} STRK in pool` : 'Guide odds. No bets yet.'}</span>${button('friends', m.id, 'Bet with friends', 'sm')}</div>`
    : `<p>${state(m)}</p>${needsResult(m) ? `<div class="acts">${postButtons(m)}</div>` : ''}`}</article>`;
}
function drawList() {
  const q = $('q').value.trim().toLowerCase(), inCat = m => cat === 'All' || m.c === cat;
  $('cats').innerHTML = ['All', ...CATS].map(c => button('cat', c, ic(c) + c, '', `aria-pressed="${c === cat}"`)).join('');
  $('days').innerHTML = [0, 1, 2, 3, 4, 5, 6].map(i => {
    const d = new Date(now() * 1000); d.setDate(d.getDate() + i); const t = d / 1000, k = dkey(t);
    return button('day', k, `<span>${d.toLocaleDateString('en', { weekday: 'short' })}</span>${d.getDate()}<i class="${markets.some(m => isOpen(m) && inCat(m) && dkey(m.close) === k) ? 'h' : ''}"></i>`, '', `aria-pressed="${k === day}" aria-label="Closing ${when(t)}"`);
  }).join('');
  const list = markets.filter(m => inCat(m) && (!day || dkey(m.close) === day) && (m.q + ' ' + (m.e || '')).toLowerCase().includes(q) && (isOpen(m) || now() - m.close < 14 * DAY))
    .sort((a, b) => isOpen(b) - isOpen(a) || Number(pot(b) > pot(a)) - Number(pot(b) < pot(a)) || a.close - b.close);
  $('markets').innerHTML = list.map(card).join('') || (!ready && !failed ? empty('Loading markets', 'Reading them from Starknet.')
    : failed && !markets.length ? empty("Couldn't reach Starknet", 'Check your connection and try again.', button('retry', '', 'Try again', 'main'))
      : empty('No markets here', 'Clear the search, day or category, or pitch your own.', button('newpitch', '', 'Pitch a bet', 'main')));
}
function slipHTML() {
  const m = find(slip.id), p = pct(m), other = slip.yes ? m.no : m.yes;
  return `<form data-f="bet" class="slip"><div class="row sp"><h2>Bet slip</h2>${wide.matches ? '' : '<button type="button" data-a="shut">Close</button>'}</div><div class="qh">${tile(m.c)}<div><h3>${esc(m.q)}</h3>${sub(m)}<p class="sm dim">Decided by: ${esc(m.s)}</p>${creatorNote(m)}</div></div><div class="two">${[true, false].map(y => `<button type="button" class="${y ? 'y' : 'n'}${y === slip.yes ? ' on' : ''}" data-a="side" data-s="${y ? 'yes' : 'no'}">${side(y)} ${y ? p : 100 - p}%</button>`).join('')}</div><div><p class="sm dim" style="margin-bottom:6px">Stake in test STRK</p><div class="pills">${STAKES.map((x, i) => `<button type="button" data-a="stake" data-id="${i}" aria-pressed="${x === slip.amount}">${strk(x)}</button>`).join('')}</div></div>${other
    ? `<div class="row sp"><span class="dim">Pays about</span><span class="big" id="pay">${strk(payout(m, slip.yes, slip.amount))} STRK</span></div><p class="sm dim">Includes your stake, after a 2% fee${hasCreator(m) ? ', half of which goes to the person who pitched this' : ''}. It moves until betting closes.</p>`
    : `<p class="note">Nobody has backed ${side(!slip.yes)} yet. If that doesn't change, you get your stake back.</p>`}<p class="sm dim">Bets and wallet addresses are public on Starknet.</p><button class="main full" ${chain ? '' : 'disabled'}>${!chain ? 'Opens soon' : me ? `Bet ${strk(slip.amount)} on ${side(slip.yes)}` : 'Connect to bet'}</button></form>`;
}
function pitchCard(p) {
  const open = p.status === 'voting' && now() < p.voteBy, passed = p.votes >= target, voted = votes[p.id - 1], own = me && same(p.author, me);
  const label = p.status === 'approved' ? 'Live as a market' : p.status === 'rejected' ? 'Not accepted' : passed ? 'In review' : open ? `Voting ends ${when(p.voteBy)}` : 'Not enough votes';
  const live = p.marketId && find(p.marketId), earned = own && live && live.status === 'settled' && hasCreator(live) ? `<p>You earned <b>${strk(creatorPart(live))} STRK</b>. It's in your wallet.</p>` : '';
  return `<article class="card"><div class="qh">${tile(cleanCat(p.c))}<div><p class="sm dim">${own ? 'Your pitch' : 'By ' + short(p.author)} · ${label}</p><h3>${esc(p.q)}</h3></div></div><p class="sm dim">Decided by: ${esc(p.s)}. Betting would close ${when(p.close)}.</p>${earned}<div><div class="bar v"><i style="width:${Math.min(100, (p.votes / target) * 100)}%"></i></div><p class="sm" style="margin-top:6px"><b>${p.votes} of ${target} votes</b></p></div>${open ? `<div class="two">${button('vote', p.id, voted ? 'Remove vote' : 'Vote', voted ? '' : 'main')}${button('pgroup', p.id, 'Run as group')}</div>` : ''}</article>`;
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
function betCard(m) {
  const b = mine(m), acts = [], parts = [b.yes && `${strk(b.yes)} STRK on <b style="color:var(--lime)">YES</b>`, b.no && `${strk(b.no)} STRK on <b style="color:var(--red)">NO</b>`].filter(Boolean);
  let text;
  if (b.claimed) text = '<b>Collected.</b>';
  else if (b.claimable) { text = state(m); acts.push(button('claim', m.id, `Collect ${strk(b.claimable)} STRK`, 'main')); }
  else if (m.status === 'settled') text = `${state(m)} This one didn't win.`;
  else if (isOpen(m)) text = `Betting closes ${exact(m.close)}.`;
  else text = state(m);
  if (needsResult(m)) acts.push(postButtons(m));
  if (m.status === 'proposed' && now() < m.stageAt + DAY) acts.push(button('dispute', m.id, 'Dispute result'));
  return `<article class="card"><div class="qh">${tile(m.c)}<div><p class="sm dim">${parts.join(' and ') || 'Dispute deposit'}</p><h3>${esc(m.q)}</h3></div></div><p>${text}</p>${acts.length ? `<div class="acts">${acts.join('')}</div>` : ''}</article>`;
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
  return `<div class="card" style="border-color:var(--ink);margin-bottom:14px"><p><b>${title}</b></p>${body}<div class="acts">${button('checkresults', '', list.length === 1 ? 'Check result' : 'Check results', 'main')}${button('seen', '', 'Dismiss')}</div></div>`;
}

// ---- admin. The contracts check every one of these again.
const isOwner = () => !!roles && same(roles.owner, me);
const isArbiter = () => !!roles && same(roles.arbiter, me);
const isInvited = () => !!roles && BigInt(roles.invited) !== 0n && same(roles.invited, me);
const canAdmin = () => !!me && (isOwner() || isArbiter() || isInvited());
const toReview = () => (isOwner() ? pitches.map(p => ({ ...p })).filter(p => p.status === 'voting' && (p.votes >= target || (now() < p.voteBy && BLOCKED.test(p.q)))) : []);
const toPost = () => (isOwner() ? markets.filter(needsResult) : []);
const toRule = () => (isArbiter() ? markets.filter(m => m.status === 'disputed') : []);
const waiting = () => toReview().length + toRule().length + (isInvited() ? 1 : 0);
const yesNo = (a, id) => button(a, id, 'YES', 'y', 'data-s="yes"') + button(a, id, 'NO', 'n', 'data-s="no"');
function adminHTML() {
  const part = (title, list, none) => `<h2 style="margin-top:26px">${title}</h2><div class="list">${list.join('') || `<p class="dim">${none}</p>`}</div>`;
  const item = (id, q, info, acts) => `<article class="card"><div><p class="sm dim">${id}</p><h3>${esc(q)}</h3></div><p class="sm dim">${info}</p><div class="acts">${acts}</div></article>`;
  let out = '<h1 style="font-size:28px">Admin</h1><p class="dim">Only you can see this page. Every action is signed by your wallet.</p>';
  if (isInvited()) out += `<div class="card" style="margin-top:16px"><h3>You've been invited to run Privict</h3><p class="dim">Accept to take control from this wallet. Keep its recovery phrase safe, because it can't be replaced by anyone else.</p>${button('accept', '', 'Accept', 'main')}</div>`;
  if (isArbiter()) out += part('Disputes', toRule().map(m => item(`Market ${m.id} · result posted: ${side(m.outcome)}`, m.q, `Decided by: ${esc(m.s)}. ${strk(pot(m))} STRK in pool. Rule by ${exact(m.stageAt + 7 * DAY)}, or everyone is refunded.`, same(m.proposer, me) ? `<p class="note">You posted this result, so you can't rule on it.</p>${button('call', m.id, 'Call off and refund')}` : `${yesNo('rule', m.id)}${button('call', m.id, 'Call off')}`)), 'No disputes right now.');
  if (!isOwner()) return out;
  const live = markets.filter(isOpen);
  out += part('Pitches to review', toReview().map(p => item(`Pitch ${p.id} · ${p.votes} votes · ${esc(cleanCat(p.c))}`, p.q, `Decided by: ${esc(p.s)}. Betting would close ${exact(p.close)}.${p.close <= now() + 3600 ? ' <b>That date has passed.</b>' : ''}`, `${p.votes >= target ? button('approve', p.id, 'Approve', 'main') : ''}${button('reject', p.id, 'Reject')}`)), `Pitches appear here at ${target} votes.`);
  out += part('Waiting for a result', toPost().map(m => item(`Market ${m.id}`, m.q, `Check: ${esc(m.s)}. Post by ${exact(m.resolveBy)}, or everyone is refunded.`, `${isArbiter() ? '<p class="sm dim">Anyone but you can post this, because you rule on disputes.</p>' : postButtons(m)}${button('call', m.id, 'Call off')}`)), 'Pitched markets without a Polymarket match appear here after betting closes. Anyone can post their results.');
  out += `<h2 style="margin-top:26px">Fees</h2><div class="card" style="margin-top:14px"><p class="big">${strk(roles.fees)} <span style="font-size:16px">STRK</span></p>${button('fees', '', 'Collect fees', 'main', roles.fees ? '' : 'disabled')}</div>`;
  out += `<h2 style="margin-top:26px">People and accounts</h2><div class="list"><form class="card" data-f="arbiter"><label>Arbiter<input id="a-arbiter" autocomplete="off" required placeholder="0x…"></label><p class="sm dim" style="overflow-wrap:anywhere">Now: ${isArbiter() ? 'you' : roles.arbiter}. Rules on disputes. They can't post results on pitched markets.</p><p class="err"></p><button>Change arbiter</button></form><form class="card" data-f="handover"><label>Hand over admin<input id="a-owner" autocomplete="off" required placeholder="0x…"></label><p class="sm dim" style="overflow-wrap:anywhere">${BigInt(roles.invited) ? `Waiting for ${roles.invited} to accept.` : 'The new wallet has to accept before anything changes.'}</p><p class="err"></p><div class="acts"><button>Send invitation</button>${BigInt(roles.invited) ? button('uninvite', '', 'Withdraw', '', 'type="button"') : ''}</div></form><div class="card"><h3>Updater account</h3><p class="sm dim" style="overflow-wrap:anywhere">${roles.operator}</p><p class="sm dim">Lists markets and posts results. It can't take fees or change who is in charge. Top it up with test STRK when it runs low.</p>${button('copy', roles.operator, 'Copy address')}</div></div>`;
  out += `<details style="margin-top:26px"><summary style="cursor:pointer;min-height:44px;font-weight:600;font-size:18px">Call off an open market (${live.length})</summary><div class="mini sm">${live.map(m => `<div class="row sp"><span style="flex:1 1 200px"><b>${esc(m.q)}</b><br><span class="dim">Market ${m.id} · ${strk(pot(m))} STRK in pool</span></span>${button('call', m.id, 'Call off')}</div>`).join('')}</div></details>`;
  return out;
}

function draw() {
  const W = wide.matches, bets = myMarkets(), signIn = empty('Connect your wallet', 'Your bets and groups are stored on Starknet.', button('wallet', '', 'Connect', 'main'));
  $('net').hidden = !chain;
  $('wal').innerHTML = me ? `${balance === null ? '' : strk(balance) + ' STRK'}` || short(me) : 'Connect'; $('wal').className = me ? '' : 'main';
  $('wal').setAttribute('aria-label', me ? `Wallet ${short(me)}` : 'Connect wallet');
  $('nav').innerHTML = Object.entries(TABS).map(([k, v]) => button('tab', k, ic(k) + v + (k === 'bets' && toCheck().length ? ` (${toCheck().length})` : ''), '', k === tab ? 'aria-current="page"' : '')).join('') + (W && canAdmin() ? button('admin', '', `Admin${waiting() ? ` (${waiting()})` : ''}`, '', tab === 'admin' ? 'aria-current="page"' : '') : '');
  if (tab === 'admin' && roles && !canAdmin()) tab = 'markets';
  $('v-admin').hidden = tab !== 'admin' || !canAdmin();
  const typing = $('v-admin').contains(document.activeElement) && document.activeElement.matches('input') && document.activeElement.value;
  if (!$('v-admin').hidden && !typing) $('v-admin').innerHTML = adminHTML()
  for (const k in TABS) $('v-' + k).hidden = k !== tab;
  const notice = alertHTML(); $('alerts').innerHTML = notice; $('alerts').hidden = !notice;
  const tg = /^https:\/\/t\.me\/\w+$/.test(chain?.config.telegram || '') ? chain.config.telegram : '';
  $('tg').hidden = !tg; if (tg) $('tg').innerHTML = `<a href="${tg}" target="_blank" rel="noopener">Get result alerts on Telegram</a>`;
  $('mt').hidden = !W; $('right').hidden = !W; $('left').hidden = !W && !(tab === 'bets' && me);
  const live = bets.filter(m => ['open', 'proposed', 'disputed'].includes(m.status)), collect = bets.reduce((sum, m) => sum + (mine(m).claimed ? 0n : mine(m).claimable), 0n) + groups.reduce((sum, g) => sum + g.claimable, 0n), openGroups = groups.filter(g => g.status === 'open');
  $('left').innerHTML = `<div class="card" style="background:linear-gradient(160deg,#1b7263,var(--card) 60%)">${me ? `<p class="dim">Balance</p><p class="big">${balance === null ? '…' : strk(balance)} <span style="font-size:16px">STRK</span></p><div class="stats sm">${[['Open bets', live.length], ['Groups', openGroups.length], ['To collect', strk(collect)]].map(x => `<span class="dim">${x[0]}<b style="color:var(--ink)">${x[1]}</b></span>`).join('')}</div>` : `<h3>Bet on real events</h3><p class="dim">Connect a Starknet wallet to place bets, start groups and vote on pitches.</p>${button('wallet', '', 'Connect wallet', 'main')}`}</div>${W && me ? `<div class="card" style="margin-top:14px"><h3>Open bets</h3><div class="mini sm">${live.slice(0, 4).map(m => { const b = mine(m); return `<div><b>${esc(m.q)}</b><br><span class="dim">${[b.yes && strk(b.yes) + ' on YES', b.no && strk(b.no) + ' on NO'].filter(Boolean).join(', ')}</span></div>`; }).join('') || '<p class="dim">Pick a side on any market to place one.</p>'}</div></div>` : ''}`;
  if (!slip || !find(slip.id) || !isOpen(find(slip.id))) { const m = markets.find(isOpen); slip = m ? { id: m.id, yes: true, amount: STAKES[0] } : null; }
  $('right').innerHTML = W ? `<div class="card" style="background:radial-gradient(120% 60% at 100% 0,#1b7263,var(--card) 60%)">${slip ? slipHTML() : `<h2>Bet slip</h2><p class="dim">${ready ? 'No open markets right now.' : 'Loading markets.'}</p>`}</div>${button('newgroup', '', 'Start a group bet', 'full', 'style="margin-top:14px"')}` : '';
  const top = markets.filter(m => isOpen(m) && (cat === 'All' || m.c === cat)).sort((a, b) => Number(pot(b) > pot(a)) - Number(pot(b) < pot(a)) || a.close - b.close).slice(0, 5), x = $('feat').scrollLeft;
  $('feat').innerHTML = top.map(m => { const p = pct(m), row = (y, v) => `<div class="side-row"><div>${side(y)}<i class="${y ? '' : 'r'}" style="width:${v}%"></i></div>${button('bet', m.id, v + '%', y ? 'y' : 'n', `data-s="${y ? 'yes' : 'no'}" aria-label="${side(y)} ${v}%"`)}</div>`; return `<article class="card" style="--g:#1b7263"><div class="row">${tile(m.c)}<div><b>${m.c}</b><p class="sm dim">Closes ${when(m.close)}</p></div></div><h2>${esc(m.q)}</h2><div class="st" style="gap:8px">${row(true, p)}${row(false, 100 - p)}</div><p class="sm dim">${pot(m) ? `${strk(pot(m))} STRK in pool` : 'Guide odds. No bets yet.'}</p></article>`; }).join('');
  $('feat').scrollLeft = x;
  $('dots').innerHTML = top.map((m, i) => button('slide', i, '', '', `aria-label="Card ${i + 1} of ${top.length}"`)).join(''); dots();
  drawList();
  $('pitchinfo').textContent = `At ${target} votes, a pitch is reviewed and can become a public market. Its creator earns 1% of the pool.`;
  const soon = empty('Opening soon', 'This starts when Privict goes live on Starknet Sepolia.');
  const shown = pitches.filter(p => !BLOCKED.test(p.q) && (p.status !== 'rejected' || (me && same(p.author, me)))).sort((a, b) => (b.status === 'voting') - (a.status === 'voting') || b.votes - a.votes || b.id - a.id);
  $('pitches').innerHTML = !chain ? soon : shown.map(pitchCard).join('') || empty('No pitches yet', 'Be the first to pitch a market.', button('newpitch', '', 'Pitch a bet', 'main'));
  $('groups').innerHTML = !chain ? soon : !me ? signIn : groups.map(groupCard).join('') || empty('No group bets yet', 'Start one and send the link to your friends.', button('newgroup', '', 'Start a group bet', 'main'));
  $('bets').innerHTML = !chain ? soon : !me ? signIn : bets.map(betCard).join('') || empty('No bets yet', 'Pick a side on any market.', button('tab', 'markets', 'See markets', 'main'));
  $('foot').textContent = `${chain ? 'Question' : 'Sample question'} ideas, guide odds and results come from Polymarket. Guide odds are from when a market was listed. Privict is not affiliated with Polymarket.`;
  if (chain) $('foot2').innerHTML = `Privict runs on ${esc(chain.config.network)}, a test network. Test STRK has no value. <a href="${esc(chain.config.explorer)}/contract/${esc(chain.config.market)}" target="_blank" rel="noopener">See the contract</a>`;
}
function dots() {
  const el = $('feat'), w = el.firstElementChild?.offsetWidth + 12 || 1, end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
  const n = end && el.scrollLeft > 0 ? el.children.length - 1 : Math.round(el.scrollLeft / w);
  [...$('dots').children].forEach((b, i) => b.setAttribute('aria-current', i === n));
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
  open(`<form data-f="group"><h2>Start a group bet</h2><label>Question<input id="g-q" maxlength="130" required value="${esc(q)}" placeholder="Will…?"></label><label>Group name<input id="g-name" maxlength="36" required placeholder="Sunday crew"></label><div class="two"><label>Stake each<select id="g-st">${[1, 2, 5, 10, 25].map(n => `<option value="${n}">${n} STRK</option>`).join('')}</select></label>${pickField}</div><label>Judge's wallet address<input id="g-j" required autocomplete="off" placeholder="0x…"></label><p class="sm dim">Choose someone you all trust. They can't bet.</p><div class="two"><label>Betting closes in<select id="g-c">${[[3600, '1 hour'], [21600, '6 hours'], [DAY, '1 day'], [3 * DAY, '3 days'], [7 * DAY, '7 days'], [30 * DAY, '30 days']].map(x => `<option value="${x[0]}" ${x[0] === DAY ? 'selected' : ''}>${x[1]}</option>`).join('')}</select></label><label>Then judge within<select id="g-b">${[1, 3, 7, 30, 90].map(n => `<option value="${n}" ${n === 7 ? 'selected' : ''}>${n} ${n === 1 ? 'day' : 'days'}</option>`).join('')}</select></label></div>${foot('Create group')}</form>`);
}
// ---- matching pitches to Polymarket, so their results post automatically
let matches = [], picked = null;
async function searchMatches(q, limits) {
  const res = await fetch('find' + searchQuery(q), { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('Search answered ' + res.status);
  return suggest(await res.json(), q, now(), { ...limits, allowed: t => !BLOCKED.test(t) });
}
const matchCards = (a, id, label) => matches.map((m, i) => `<article class="card"><div><p class="sm dim">${m.exact ? '<b>Same question</b> · ' : ''}Closes ${exact(m.close)} · YES ${m.p}%</p><h3>${esc(m.q)}</h3>${m.e ? `<p class="sm dim">${esc(m.e)}</p>` : ''}</div>${m.differs ? '<p class="note">Check carefully: a number, date or key word is different.</p>' : ''}${button(a, id, label, m.exact ? 'main' : '', `type="button" data-s="${i}"`)}</article>`).join('');
async function suggestPitch() {
  const q = $('p-q').value.trim();
  if (q.length < 10 || picked?.q === q) return;
  try { matches = await searchMatches(q, { from: 8 * DAY, to: 170 * DAY }); } catch { matches = []; }
  if (!$('p-q') || $('p-q').value.trim() !== q) return;
  $('p-m').innerHTML = matches.length ? `<p class="sm">Is it one of these? Its result will post automatically.</p>${matchCards('usematch', '', 'Use this question')}` : '';
}
async function approveSheet(id) {
  const p = pitches[id - 1], head = `<div class="st" data-review="${id}"><h2>Approve this pitch</h2><h3>${esc(p.q)}</h3>`;
  const own = p.close > now() + 3600 ? `${button('approveown', id, 'List as pitched, anyone can post the result')}` : '<p class="note">The date pitched has passed, so it can only be listed with a match.</p>';
  const end = `<div class="st" style="gap:10px">${own}<button data-a="shut">Cancel</button></div></div>`;
  open(`${head}<p class="dim">Looking for this question on Polymarket…</p>${end}`);
  let note;
  try { matches = await searchMatches(p.q); note = matches.length ? 'Choose a match and the result posts automatically. The market will use the wording and closing time shown here.' : 'No match found. Anyone can post the result with a deposit.'; } catch { matches = []; note = "Couldn't search Polymarket right now. Cancel and try again, or list it as pitched."; }
  if ($('dlg').open && !busy && $('dlg').querySelector(`[data-review="${id}"]`)) open(`${head}<p class="dim">${note}</p>${matchCards('approvematch', id, 'Use this match')}${end}`);
}

async function pitchSheet() {
  if (!(await needWallet())) return;
  matches = []; picked = null;
  open(`<form data-f="pitch"><h2>Pitch a bet</h2><label>YES or NO question<input id="p-q" maxlength="130" required placeholder="Will…?"></label><div id="p-m" class="st" style="gap:10px" aria-live="polite"></div><div class="two"><label>Category<select id="p-c">${CATS.map(c => `<option>${c}</option>`).join('')}</select></label><label>Betting closes in (days)<input id="p-d" type="number" min="8" max="170" value="14" required></label></div><label>What decides the result?<input id="p-s" maxlength="76" required placeholder="Official source or price feed"></label><p class="sm dim">Voting lasts 7 days. Your own vote counts. If it goes live, you earn 1% of the pool once it settles.</p>${foot('Submit pitch')}</form>`);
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
const go = name => { tab = TABS[name] || (name === 'admin' && canAdmin()) ? name : 'markets'; draw(); scrollTo(0, 0); };
const ACTIONS = {
  tab: id => { location.hash = id; go(id); },
  cat: id => { cat = id; day = null; $('feat').scrollLeft = 0; draw(); },
  day: id => { day = day === id ? null : id; drawList(); },
  slide: i => { const el = $('feat'); el.scrollTo({ left: el.children[i].offsetLeft - el.children[0].offsetLeft, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); },
  shut, retry: () => { failed = false; draw(); load(); },
  wallet: () => { if (!me) return connect(); open(`<div class="st"><h2>Your wallet</h2><p style="overflow-wrap:anywhere">${me}</p><p class="dim">${balance === null ? '' : strk(balance) + ' test STRK'}</p><p><a href="https://faucet.starknet.io" target="_blank" rel="noopener">Get free test STRK</a></p>${canAdmin() ? button('admin', '', `Admin page${waiting() ? ` (${waiting()} waiting)` : ''}`) : ''}<div class="two">${button('copy', me, 'Copy address')}${button('disconnect', '', 'Disconnect')}</div><button class="main" data-a="shut">Done</button></div>`); },
  pick: async i => { shut(); try { await useWallet(injected()[i], false); } catch (error) { toast(esc(reason(error))); } },
  disconnect: () => { wallet = me = balance = roles = null; if (tab === 'admin') tab = 'markets'; positions = []; votes = []; groups = []; store.set('privict-wallet', ''); shut(); draw(); },
  copy: async value => { try { await navigator.clipboard.writeText(value); toast('Copied'); } catch { open(`<div class="st"><h2>Copy this</h2><textarea readonly>${esc(value)}</textarea><button class="main" data-a="shut">Done</button></div>`); } },
  bet: (id, s) => { slip = { id: Number(id), yes: s === 'yes', amount: slip?.amount || STAKES[0] }; if (wide.matches) draw(); else open(slipHTML()); },
  side: (_, s) => { slip.yes = s === 'yes'; reslip(); },
  stake: i => { slip.amount = STAKES[i]; reslip(); },
  friends: id => groupSheet(find(id).q), pgroup: id => groupSheet(pitches[id - 1].q), newgroup: () => groupSheet(), newpitch: pitchSheet,
  vote: id => { const on = !votes[id - 1]; return send(tx.vote(chain.config, id, on), on ? 'Vote counted.' : 'Vote removed.'); },
  claim: id => send(tx.claim(chain.config, id), 'Collected.'),
  dispute: id => { const bond = 5n * STRK; open(`<div class="st"><h2>Dispute this result?</h2><p>You pay a <b>${strk(bond)} STRK deposit</b>. An arbiter then decides.</p><p>${find(id).openResults ? `If you're right, you get it back, plus the ${strk(find(id).deposit)} STRK deposit of whoever posted the result and ${strk(posterPart(find(id)))} STRK. If not, yours goes to them.` : 'If the result changes, you get it back. If not, it goes to the winners.'}</p><div class="two"><button data-a="shut">Cancel</button>${button('disputeyes', id, 'Dispute', 'main')}</div></div>`); },
  disputeyes: id => send(tx.dispute(chain.config, id, 5n * STRK), 'Dispute sent to the arbiter.'),
  seen: () => { store.set('privict-seen', JSON.stringify([...seenAlerts(), ...toCheck().map(alertKey)].slice(-200))); draw(); },
  checkresults: () => { ACTIONS.seen(); ACTIONS.tab('bets'); },
  admin: () => { shut(); location.hash = 'admin'; go('admin'); },
  accept: () => send(tx.becomeAdmin(chain.config), 'You now run Privict.'),
  approve: approveSheet,
  approvematch: (id, i) => {
    const m = matches[i], p = pitches[id - 1], live = markets.find(x => x.pm === m.pm && isOpen(x)), next = chain.marketCount + 1;
    if (live) return send([tx.review(chain.config, id, live.id)], 'Already listed, so the pitch now points to that market.');
    return send([tx.createMarket(chain.config, { ...m, c: cleanCat(p.c), creator: p.author }, next), tx.review(chain.config, id, next)], 'Pitch is live. Its result will post automatically.');
  },
  usematch: (_, i) => {
    picked = matches[i]; $('p-q').value = picked.q; $('p-s').value = picked.s;
    $('p-d').value = Math.min(170, Math.max(8, Math.round((picked.close - now()) / DAY))); $('p-d').disabled = $('p-s').disabled = true;
    $('p-m').innerHTML = `<p class="note">Matched. Betting would close ${exact(picked.close)}, and the result will come from Polymarket.</p>`;
  },
  approveown: id => { const p = pitches[id - 1], next = chain.marketCount + 1; return send([tx.createMarket(chain.config, { q: p.q, s: p.s, c: cleanCat(p.c), close: p.close, creator: p.author, openResults: true }, next), tx.review(chain.config, id, next)], 'Pitch is live.'); },
  reject: id => confirm('Reject this pitch?', pitches[id - 1].q, 'rejectyes', id, 'Reject'),
  rejectyes: id => send([tx.review(chain.config, id, 0)], 'Pitch rejected.'),
  post: async (id, s) => {
    if (!(await needWallet())) return;
    if (isArbiter()) return toast('You rule on disputes, so someone else has to post this result.');
    const m = find(id), word = s.toUpperCase();
    if (balance !== null && balance < DEPOSIT) return toast('You need 5 test STRK for the deposit.');
    open(`<div class="st"><h2>Post ${word} as the result?</h2><h3>${esc(m.q)}</h3><p class="sm dim">Decided by: ${esc(m.s)}</p><p>You pay a <b>${strk(DEPOSIT)} STRK deposit</b>. Bettors then have 24 hours to dispute it.</p><p>If the result stands, you get it back, plus ${strk(posterPart(m))} STRK. If it's ruled wrong, you lose it.</p><div class="two"><button data-a="shut">Cancel</button>${button('postyes', id, `Post ${word}`, 'main', `data-s="${s}"`)}</div></div>`);
  },
  postyes: (id, s) => send(tx.post(chain.config, id, s === 'yes', DEPOSIT), 'Result posted.'),
  rule: (id, s) => confirm(`Make ${s.toUpperCase()} the final result?`, `${find(id).q} This can't be changed.`, 'ruleyes', id, `Rule ${s.toUpperCase()}`, s),
  ruleyes: (id, s) => send([tx.market(chain.config, 'rule', [id, s === 'yes' ? 1 : 0])], 'Final result saved.'),
  call: id => confirm('Call off this market?', `${find(id).q} Everyone gets their stake back. This can't be undone.`, 'callyes', id, 'Call off'),
  callyes: id => send([tx.market(chain.config, 'cancel', [id])], 'Market called off.'),
  fees: () => send([tx.market(chain.config, 'withdraw_fees', [me])], 'Fees collected.'),
  uninvite: () => send(tx.inviteAdmin(chain.config, 0), 'Invitation withdrawn.'),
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
    if (balance !== null && balance < amount) return 'You need more test STRK. Get some at faucet.starknet.io.';
    await send(tx.bet(chain.config, m.id, yes, amount), `${strk(amount)} STRK on ${side(yes)}.`);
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
    const q = $('p-q').value.trim(), s = $('p-s').value.trim(), days = Number($('p-d').value);
    const match = picked?.q === q ? picked : null;
    if (!match && !/^will\b.{5,}\?$/i.test(q)) return 'Start with "Will" and end with a question mark.';
    if (BLOCKED.test(q)) return "Bets on people being hurt, or on their private lives, aren't allowed.";
    if (s.length < 3) return 'Say what decides the result.';
    if (!match && !(days >= 8 && days <= 170)) return 'Choose between 8 and 170 days, so voting can finish first.';
    if (new TextEncoder().encode(q).length > 140 || new TextEncoder().encode(s).length > 80) return 'Use fewer words.';
    const d = duplicate(q); if (d) return 'This looks like an existing one: ' + d.q;
    await send(tx.pitch(chain.config, q, s, $('p-c').value, match ? match.close : now() + days * DAY), 'Pitch is open for votes.');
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
    await send(tx.inviteAdmin(chain.config, to), 'Invitation sent. The other wallet has to accept it.');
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
$('dlg').addEventListener('change', e => { if (e.target.id === 'p-q') suggestPitch(); });
$('dlg').addEventListener('input', e => {
  // Changing the wording undoes the match.
  if (e.target.id !== 'p-q' || !picked || e.target.value.trim() === picked.q) return;
  picked = null; $('p-d').disabled = $('p-s').disabled = false; $('p-s').value = ''; $('p-m').innerHTML = '';
});
$('q').addEventListener('input', drawList);
$('feat').addEventListener('scroll', dots, { passive: true });
$('feat').addEventListener('keydown', e => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!step || e.target !== $('feat')) return;
  e.preventDefault();
  const n = [...$('dots').children].findIndex(b => b.getAttribute('aria-current') === 'true') + step;
  if ($('feat').children[n]) ACTIONS.slide(n);
});
wide.addEventListener('change', () => { if ($('dlg').querySelector('.slip')) shut(); draw(); });
const route = () => { const h = location.hash.slice(1), g = h.match(/^g-(\d+)$/); if (g) { go('groups'); joinSheet(Number(g[1])); } else go(h); };
addEventListener('hashchange', route);
$('hg').innerHTML = ic('groups'); $('hp').innerHTML = ic('pitch');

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
}
route();
setInterval(() => { if (!document.hidden && !busy && !$('dlg').open) load(); }, 30000);
