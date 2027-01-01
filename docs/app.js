// Privict's app: loads from Starknet, draws the screens in views.js, and does what the buttons say.
import { Chain, DAY, STRK, hex, newSalt, posterPart, same, seal, shadow, tx } from './starknet.js';
import { CATS, face, ic } from './icons.js';
import { searchQuery, suggest } from './match.js';
import { forCode, forName, lock, nameProblem, tidy, unlock as unscramble } from './names.js';
import { SOURCES, pitchProblem, site } from './pitch.js';
import { AMOUNTS, LATER, accountSheet, canAdd, codeForm, codeSheet, connect, disconnect, enter, findWallets, injected, moneyHTML, moneySheet, needAccount, pay, plan, reason, receiveSheet, rememberApp, resume, rightNetwork, sendSheet, signIn, unlock, useWallet, walletList, way, ways } from './wallets.js';
import { BLOCKED, DEPOSIT, FULL, S, $, alerts, builtIn, byPool, calm, canAdmin, cleanCat, due, esc, exact, feeRoom, find, groupQ, hasCreator, hasJudge, hiddenBet, hiddenDue, inSlip, isArbiter, isOpen, link, myMarkets, needsJudge, now, onPhone, pct, publicBet, quietly, savedPick, seen, side, slipBets, slipTotal, spendable, store, strk, tooLittle, until, usualName, waiting, wide } from './state.js';
import { QUIET, SORTS, accountHTML, alertsHTML, allRight, barHTML, besideHTML, betsHTML, gavels, groupHTML, groupsHTML, heroes, inviteLink, invites, joinedHTML, judgingHTML, leftListHTML, marketHTML, marketsHTML, miniBarHTML, nameField, nameSheet, pitchHTML, pitchesHTML, quoteHTML, rowQuote, slipHTML, slipLabel, startHTML, ticketHTML, topMarkets } from './views.js';
import { button, celebrate, choice, chosen, closer, copy, dialog, empty, leave, leaving, lower, lowered, open, paint, phone, raise, recast, share, sheet, shut, toast, working } from './ui.js';
import { accountWallet, accounts, addMoney, canPasskey, codeOf, createAccount, isLive, keep as keepAccount, openCode, ownSalt, signer } from './account.js';

const PAGES = { markets: ['/', 'Markets'], pitch: ['/pitch', 'Pitch'], groups: ['/groups', 'Groups'], bets: ['/bets', 'My bets'] };
let admin = null, helpText = '', limit = 24, playing = !calm.matches, restUntil = 0, matches = [], picked = null, lastSlip = [];

// ---- loading
async function json(name) {
  const res = await fetch('/' + name, { cache: 'no-cache' });
  if (!res.ok) throw new Error(name);
  return res.json();
}
/** What was on screen last time, so a returning visitor sees it at once. Checked against Starknet straight after. */
const SAVED = 'privict-saved';
let keep = {};
function restore() {
  const s = store.read(SAVED);
  if (!s?.markets?.length || !s.market) return '';
  Object.assign(S, { markets: s.markets, details: s.details, pitches: s.pitches, target: s.target, house: s.house || [] }); keep = s.keep || {};
  return s.market;
}
let saved = restore(), live = false; // live: these contracts have answered before
async function setup() {
  if (S.chain) return;
  const c = await json('chain.json').catch(() => null);
  if (!c?.market) return;
  live = saved === c.market;
  if (saved && !live) { Object.assign(S, { markets: [], details: [], pitches: [], house: [] }); keep = {}; store.set(SAVED, ''); }
  S.chain = new Chain(c);
  const last = store.read('privict-slip');
  if (last?.market === c.market && now() - last.at < DAY && !S.slip.length) S.slip = (last.bets || []).filter(b => b.id > 0 && Number.isInteger(b.amount)).slice(0, FULL);
}
/** Between versions there are no markets to read, so show what is coming with betting switched off. */
async function comingUp() {
  if (!S.soon && !S.markets.length) {
    const feed = (await json('markets.json').catch(() => null))?.markets || [];
    S.markets = feed.filter(m => m.st === 'open').map((m, i) => ({ id: i + 1, pm: m.id, q: m.q, e: m.e, c: cleanCat(m.c), s: m.s, guide: m.p, close: Date.parse(m.close) / 1000, yes: 0n, no: 0n, people: 0, bets: 0, status: 'open' }));
  }
  S.soon = S.ready = true; S.failed = false;
}
let loading = null, loadingFor = null;
/** One refresh at a time. If somebody connected while one was running, another follows for them. */
function load() {
  if (loading) return loadingFor === S.me ? loading : loading.then(load);
  loadingFor = S.me;
  return loading = refresh().finally(() => { loading = null; });
}
async function refresh() {
  try {
    await setup();
    const { chain } = S;
    if (!chain) { await comingUp(); draw(); return; }
    const [block, list, ideas, target] = await Promise.all([chain.now(), chain.markets(keep), chain.pitches(), chain.voteTarget()]);
    if (!list.length) throw Object.assign(new Error('No markets yet'), { code: 20 });
    // The new version has opened, so start fresh.
    if (S.soon) { location.reload(); return; }
    live = true;
    const gap = block - Math.floor(Date.now() / 1000);
    S.clock = Math.abs(gap) > 120 ? gap : 0; S.target = target;
    // Privict's own stake in a market is needed to show it properly, so new markets wait for that.
    const stakes = () => chain.positions(chain.config.house, list.length, list, keep), fresh = !!chain.config.house && S.house.length < list.length;
    const [more, judged, house] = await Promise.all([S.details.length < list.length ? chain.details(S.details.length + 1, list.length) : [], ideas.length ? chain.reviews(ideas.length) : [], fresh ? stakes() : S.house]);
    S.details.push(...more); S.house = house;
    S.markets = list.filter(m => S.details[m.id - 1]).map(m => ({ ...m, ...S.details[m.id - 1], c: cleanCat(S.details[m.id - 1].c) }));
    S.pitches = ideas.map((p, i) => ({ ...p, ...judged[i] }));
    S.ready = true; S.failed = false;
    draw();
    const jobs = [];
    if (chain.config.house && !fresh) jobs.push(stakes().then(h => { S.house = h; }));
    if (S.me) jobs.push(loadMine(list, ideas));
    if (S.page === 'group') jobs.push(loadGroup());
    await Promise.all(jobs);
    store.save(SAVED, { market: chain.config.market, markets: S.markets, details: S.details, pitches: S.pitches, target: S.target, house: S.house, keep });
    checkOlder(); findPicks();
  } catch (error) {
    // 20 means that there is no contract at this address yet.
    if (error.code === 20 && !live) await comingUp(); else { console.error(error); S.failed = true; }
  }
  draw(); loadPage();
}
async function loadMine(list, ideas) {
  const { me, secret, chain } = S;
  const [balance, positions, votes, groups, roles, hidden] = await Promise.all([chain.balance(me), chain.positions(me, list.length), ideas.length ? chain.votes(me, ideas.length) : [], chain.groupsOf(me), chain.roles(),
    secret ? Promise.all([chain.positions(secret.address, list.length), chain.balance(secret.address), chain.privacyFee().catch(() => null)]) : null]);
  if (me === S.me) Object.assign(S, { balance, positions, votes, groups, roles });
  if (hidden && secret === S.secret) { [secret.positions, secret.loose, S.privacyFee] = hidden; }
}
async function loadGroup() {
  const { id, me } = S;
  const still = () => S.page === 'group' && S.id === id && S.me === me;
  try {
    const [group, seats] = await Promise.all([S.chain.group(id, me || 0), S.chain.seats(id)]);
    // A judge's link that was replaced, or cut off on the way, shouldn't get anyone to open an account for nothing.
    const checking = S.gavel && needsJudge(group) ? Promise.all([linkKey('judge', S.gavel), S.chain.judgeKey(group)]).then(([mine, key]) => !same(mine.open, key), () => false) : false;
    const more = Promise.all([readNames(group, [...seats.map(s => s.account), ...(hasJudge(group) ? [group.judge] : [])]), checking]);
    // These normally arrive with the rest. If they are slow, the page doesn't wait for them.
    const [names, wrongLink = false] = await Promise.race([more, new Promise(r => setTimeout(r, 1500, []))]);
    if (still()) S.group = { ...group, seats, wrongLink, names: names || S.group?.names || {} };
    if (names === undefined) more.then(([late, wrong]) => { if (still() && S.group) { Object.assign(S.group, { wrongLink: wrong, names: late || S.group.names }); draw(); } });
  } catch (error) { if (!S.group && error.final) S.group = { missing: true }; }
  // Somebody who is already in and opens the invite link on a new device can share it, and read the names, from there too.
  const g = S.group, { code } = S;
  if (g?.me && code && !invites()[id] && (g.me.joined || same(g.judge, me || 0)) && same((await linkKey('invite', code)).open, g.inviteKey)) rememberLinks(id, code);
  if (S.group?.me?.joined && S.group.status === 'open' && !S.qr) { const { qr } = await import('./qr.js'); S.qr = qr(inviteLink(id)); }
}
/**
 * What these people call themselves in a group, by address. It takes the invite code to read that. Someone with a
 * Privict account keeps a copy of their links' codes with their own name, so this also brings those back on a new device.
 */
async function readNames(g, people) {
  if (!S.chain.config.names || !BigInt(g.inviteKey) || !people.length) return null;
  let list;
  try { list = await S.chain.names(g.inviteKey, people); S.named = true; } catch { return null; } // a group works without names too
  const own = list[people.findIndex(a => S.me && same(a, S.me))], asks = g.byLink && !hasJudge(g) && S.me && same(g.creator, S.me);
  if (builtIn() && own?.memo && (!invites()[g.id] || (asks && !gavels()[g.id]))) { const [code, gavel] = (await unscramble(own.memo, forCode(S.wallet.account.key, g.inviteKey))).split('-'); rememberLinks(g.id, code, gavel); }
  const names = {}, code = (S.page === 'group' && S.id === g.id && S.code) || invites()[g.id];
  // Someone with an app of their own could call themselves anything, so names we wouldn't accept aren't shown either.
  if (code) await Promise.all(list.map(async (x, i) => { const name = tidy(await unscramble(x.name, forName(code, people[i]))); if (name && !nameProblem(name)) names[people[i]] = name; }));
  return names;
}
/** The call that saves someone's name in a group, or nothing if there is none to save. `remove` also takes a name away. */
async function nameCall(room, code, name, { remove = false, gavel = '' } = {}) {
  const own = builtIn();
  if (!S.named || !code || !(name || own || remove)) return [];
  return [tx.setName(S.chain.config, room, name ? await lock(name, forName(code, S.me)) : 0n, own ? await lock(gavel ? `${code}-${gavel}` : code, forCode(S.wallet.account.key, room)) : 0n)];
}
/** Things only one page needs. They arrive after the page is already showing. */
async function loadPage() {
  if (S.page !== 'market' || !S.chain || S.soon) return;
  const m = find(S.id);
  if (!m) return;
  if (S.history.get(m.id)?.count !== m.bets) S.chain.bets(m.id, m.bets).then(list => { S.history.set(m.id, { count: m.bets, list }); draw(); }).catch(() => {});
  if (m.pm && !S.rules.has(m.pm)) {
    S.rules.set(m.pm, undefined);
    fetch(`/rules/${m.pm}`).then(r => (r.ok ? r.json() : null)).then(x => S.rules.set(m.pm, String(x?.description || '').trim())).catch(() => S.rules.set(m.pm, '')).finally(draw);
  }
}
/** Money still owed by earlier market contracts, listed under "old" in chain.json. Checked once for each account. */
async function checkOlder() {
  const { chain } = S, id = `${S.me} ${S.secret?.address || ''}`;
  if (!S.me || !chain?.config.old?.length || S.owed.who === id) return;
  S.owed = { who: id, list: [] };
  const list = [];
  for (const { market, count } of chain.config.old) {
    try {
      const past = new Chain({ ...chain.config, market });
      for (const [address, quiet] of [[S.me, false], ...(S.secret ? [[S.secret.address, true]] : [])]) {
        const open = (await past.positions(address, count)).map((p, i) => ({ id: i + 1, left: due(p) })).filter(p => p.left);
        if (open.length) list.push({ market, quiet, ids: open.map(p => p.id), total: open.reduce((sum, p) => sum + p.left, 0n) });
      }
    } catch { if (S.owed.who === id) S.owed.who = ''; } // Try again on the next refresh.
  }
  if (`${S.me} ${S.secret?.address || ''}` === id && list.length) { S.owed.list = list; draw(); }
}
/** Works out what a Privict account picked on another device, and brings back its invite links, so everything is here too. */
const lookedFor = new Set();
async function findPicks() {
  if (!builtIn()) return;
  let found = false;
  for (const g of S.groups) if (!invites()[g.id] && !lookedFor.has(g.id)) { lookedFor.add(g.id); await readNames(g, [S.me]); found ||= !!invites()[g.id]; }
  for (const g of [...S.groups, S.group]) {
    if (!g?.me?.sealed || g.me.opened || savedPick(g.me.sealed) || !BigInt(g.inviteKey)) continue;
    try { const salt = await ownSalt(g.inviteKey); for (const pick of [true, false]) if (await seal(S.me, pick, salt) === g.me.sealed) { savePick(g.me.sealed, pick, salt); found = true; } } catch (error) { console.error(error); }
  }
  if (found) draw();
}
S.load = load;

// ---- transactions
/** Asks the wallet to send calls, then waits for Starknet. Returns true if it worked. With `via`, the private address sends them. `doing` is what to say meanwhile, and `failed` is what to add if it didn't work. */
async function send(calls, done, via = null, after = null, doing = 'Sending to Starknet', failed = '') {
  if (S.busy) return false;
  if (S.soon) { sheet(...LATER); return false; }
  if (!(await needAccount())) return false;
  S.busy = true;
  const { wallet, chain } = S, own = builtIn();
  working(own ? doing : 'Confirm in your wallet', own ? 'This takes a few seconds.' : `Check the amount, then approve it.${via ? ' Private transactions can take a minute or two, so keep this page open.' : ''}`);
  try {
    await rightNetwork(wallet);
    const { transaction_hash: hash } = await wallet.request(via ? { type: 'wallet_strk20InvokeTransaction', params: { actions: shadow(chain.config, calls, { address: S.secret.address, ...via }) } } : { type: 'wallet_addInvokeTransaction', params: { calls } });
    const see = `<a href="${esc(chain.config.explorer)}/tx/${esc(hash)}" target="_blank" rel="noopener">See it</a>`;
    if (!own) working(doing, 'This usually takes a few seconds.', `<p class="sm">${see}</p>`);
    await chain.wait(hash);
    await load();
    if (after) after(hash); else { shut(); toast(`${esc(done)} ${see}`); }
    return true;
  } catch (error) {
    sheet("That didn't go through", `<p>${esc(reason(error))}</p>${failed && `<p class="dim">${failed}</p>`}`);
    return false;
  } finally { S.busy = false; draw(); }
}
const savePick = (sealed, pick, salt) => store.save('privict-picks', { ...store.read('privict-picks', {}), [hex(sealed)]: [pick ? 1 : 0, hex(salt)] });
/** Seals a pick. The salt is needed to open it, so it's saved before sending. */
async function sealPick(pick, inviteKey) {
  const salt = builtIn() && BigInt(inviteKey) ? await ownSalt(inviteKey) : newSalt(), sealed = await seal(S.me, pick, salt);
  savePick(sealed, pick, salt);
  return sealed;
}

// ---- paying
const MOST = `You can add up to ${AMOUNTS.at(-1)} test STRK a day, so stake a little less.`;
/**
 * Runs `go` once this person can pay `need`. People without a wallet are asked how much to add, and adding it also
 * makes their account, so an invite link is all anyone needs. `fees` is what the network needs beyond what is kept back
 * for it anyway. Returns what went wrong, if anything.
 */
async function withMoney(cost, what, go, fees = 0n) {
  if (S.soon || !S.chain) { sheet(...LATER); return ''; }
  const need = cost + fees;
  plan(need, what, go, () => told(withMoney(cost, what, go, fees)), fees);
  if (!S.me && !canAdd() && !(await findWallets()).length) return MOST;
  if (!(await needAccount(null, true))) return '';
  if (!tooLittle(need)) return go();
  if (!builtIn()) return 'You need more test STRK, including a little for the network fee. Get some at faucet.starknet.io.';
  if (!canAdd()) return MOST;
  moneySheet();
  return '';
}
/** The same for what costs nothing. Newcomers still get an account, with just enough in it for network fees. */
async function withAccount(what, go) {
  if (S.soon || !S.chain) { sheet(...LATER); return ''; }
  plan(0n, what, go, () => told(withAccount(what, go)));
  if (!S.me && !(await findWallets()).length && !accounts().some(a => a.ready)) { pay.amount = 0; return FORMS.money(); }
  return (await needAccount(null, true)) ? go() : '';
}
/** Shows a problem that has no form of its own to appear in. */
async function told(job) { const problem = await job; if (problem) sheet("That didn't work", `<p>${esc(problem)}</p>`); }
/** The key inside an invite link, or inside a judge's link. The contracts only know its public half. */
async function linkKey(kind, code) {
  const { ec } = await signer(), hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`privict-${kind}-${code}`)));
  const secret = '0x' + ec.starkCurve.grindKey([...hash].map(b => b.toString(16).padStart(2, '0')).join(''));
  return { secret, open: ec.starkCurve.getStarkKey(secret) };
}
const newCode = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 54]).join('');
/** Keeps the codes from a group's links on this device: the invite, and for whoever started it, the judge's link. */
function rememberLinks(id, code, gavel = '') {
  if (code) store.save('privict-invites', { ...invites(), [id]: code });
  if (gavel) store.save('privict-judge-links', { ...gavels(), [id]: gavel });
}
/** Shows that somebody, with the key from a link, was given that link. It is only good for them and this group. */
async function proof(key, id) { const { ec, hash } = await signer(), s = ec.starkCurve.sign(hash.computePoseidonHashOnElements([id, S.me]), key.secret); return [s.r, s.s]; }

// ---- pages
const ROUTES = [[/^\/$/, 'markets'], [/^\/m\/(\d+)$/, 'market'], [/^\/pitch$/, 'pitch'], [/^\/p\/(\d+)$/, 'onepitch'], [/^\/groups$/, 'groups'], [/^\/g\/(\d+)(?:-([A-Za-z0-9]{6,40})(?:-([A-Za-z0-9]{6,40}))?)?$/, 'group'], [/^\/bets$/, 'bets'], [/^\/help$/, 'help'], [/^\/admin$/, 'admin']];
/** Links from before pages had real addresses, like /#m-61. */
function oldLink() {
  const h = location.hash.slice(1), m = h.match(/^([mg])-(\d+)$/);
  if (location.pathname !== '/' || !h) return;
  const to = m ? `/${m[1]}/${m[2]}` : h === 'markets' ? '/' : /^(pitch|groups|bets|help|admin)$/.test(h) ? `/${h}` : h.startsWith('help-') ? `/help#${h.slice(5)}` : null;
  if (to) history.replaceState(null, '', to);
}
function route() {
  oldLink();
  const path = location.pathname.replace(/(.)\/$/, '$1');
  let page = 'markets', id = 0, code = '', gavel = '';
  for (const [test, name] of ROUTES) { const m = path.match(test); if (m) { page = name; id = Number(m[1] || 0); code = m[2] || ''; gavel = m[3] || ''; break; } }
  if (page !== S.page || id !== S.id) { S.group = null; S.qr = ''; S.pick = null; S.allBets = S.allRules = false; }
  Object.assign(S, { page, id, code, gavel });
  if (page === 'help' && !helpText) import('./help.js').then(h => { helpText = h.HELP; draw(); jump(); });
  if (page === 'admin' && !admin) loadAdmin();
}
const jump = () => { if (S.page === 'help' && location.hash) $(location.hash.slice(1))?.scrollIntoView(); };
/** Goes to another page of the app. */
function visit(to) {
  history.replaceState({ y: scrollY }, '');
  history.pushState(null, '', to);
  arrive(0);
}
function arrive(y) {
  if (dialog().open && !S.busy) shut();
  route(); draw(); scrollTo(0, y); jump(); loadPage();
  if (S.page === 'group' && S.chain && !S.soon) loadGroup().then(draw);
  $('main').focus({ preventScroll: true });
}
async function loadAdmin() {
  admin = await import('./admin.js');
  Object.assign(ACTIONS, admin.actions(send)); Object.assign(FORMS, admin.forms(send));
  draw(); if (S.chain) { await admin.check(); draw(); }
}

// ---- drawing
const typing = el => el.contains(document.activeElement) && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName) && (document.activeElement.value || document.activeElement.id === 'j-name');
const head = (title, body, action = '') => `<div class="head"><div><h1>${title}</h1><p>${body}</p></div>${action}</div>`;
function view() {
  if (S.soon && !['help', 'bets', 'admin'].includes(S.page)) return empty('Back in a few minutes', 'Privict is being upgraded. This page opens by itself when it\'s ready.', '<a class="btn" href="/">See what\'s coming</a>');
  switch (S.page) {
    case 'market': return marketHTML(find(S.id));
    case 'pitch': return head('Pitch a market', `Ask a question people want to bet on. With ${S.target} votes it can go live, and you earn 1% of its pool.`, button('newpitch', '', `${ic('plus')}New pitch`, 'main')) + `<div class="pitches" id="pitches">${pitchesHTML()}</div>`;
    case 'onepitch': return pitchHTML(S.pitches[S.id - 1]);
    case 'groups': return head('Group bets', 'Bet with friends on any market, or on your own question. Same stake each, with sealed picks.', button('newgroup', '', `${ic('plus')}New group bet`, 'main')) + `<div class="groups" id="groups">${groupsHTML()}</div>`;
    case 'group': return groupHTML();
    case 'bets': return `<h1>My bets</h1><div class="narrow">${S.me ? accountHTML() : ''}</div><div id="bets">${betsHTML()}</div>`;
    case 'help': return helpText;
    case 'admin': return admin && canAdmin() ? admin.adminHTML() : S.ready && (!S.me || S.roles) ? empty('Nothing here', S.me ? 'This page is only for the people who run Privict.' : 'Connect the wallet that runs Privict to see this page.', S.me ? '' : button('wallet', '', 'Sign in', 'main')) : '<p class="dim">Loading…</p>';
    default: return '';
  }
}
function draw() {
  const home = S.page === 'markets', m = S.page === 'market' && find(S.id), notes = alerts().length;
  document.title = m ? `${m.q} | Privict` : { pitch: 'Pitch a market | Privict', groups: 'Group bets | Privict', group: 'Group bet | Privict', bets: 'My bets | Privict', help: 'How it works | Privict', admin: 'Admin | Privict' }[S.page] || 'Privict';
  document.body.dataset.page = S.page; document.body.classList.toggle('signed', !!S.me);
  const section = { market: 'markets', onepitch: 'pitch', group: 'groups' }[S.page] || S.page;
  paint($('nav'), Object.entries(PAGES).map(([k, [to, label]]) => `<a href="${to}" ${k === section ? 'aria-current="page"' : ''}>${ic(k, 24)}<span>${label}</span>${k === 'bets' && notes ? `<i aria-label="${notes} new">${notes}</i>` : ''}</a>`).join('') + (canAdmin() ? `<a class="adm" href="/admin" ${S.page === 'admin' ? 'aria-current="page"' : ''}>${ic('admin', 22)}<span>Admin</span>${waiting() ? `<i>${waiting()}</i>` : ''}</a>` : ''));
  paint($('wal'), S.me ? `${face(S.me, 24)}<b>${S.balance === null ? '…' : `${strk(spendable())} STRK`}</b>` : 'Sign in');
  $('wal').className = S.me ? 'wal' : 'wal main'; $('wal').ariaLabel = S.me ? `Your account, ${S.balance === null ? 'loading' : `${strk(spendable())} test STRK`}` : 'Sign in';
  $('home').hidden = !home; $('view').hidden = home;
  const notice = (S.soon ? '<div class="notice plain"><p><b>Privict is being upgraded.</b> <span class="dim">Betting opens again in a few minutes.</span></p></div>' : S.failed && S.markets.length ? `<div class="notice plain"><p class="sm">Starknet isn't answering, so this may be a few minutes old. Trying again.</p>${button('retry', '', 'Try now')}</div>` : '') + (['markets', 'bets'].includes(S.page) ? alertsHTML() : '');
  paint($('alerts'), notice); $('alerts').hidden = !notice;
  if (home) drawHome();
  else if (!typing($('view'))) { if (paint($('view'), view())) watchSplit(); }
  paint($('acct'), accountHTML()); paint($('leftlist'), leftListHTML());
  drawSlip();
  $('contract').hidden = !S.chain || S.soon; if (S.chain) $('contract').firstChild.href = `${S.chain.config.explorer}/contract/${S.chain.config.market}`;
  const tg = /^https:\/\/t\.me\/\w+$/.test(S.chain?.config.telegram || '') ? S.chain.config.telegram : ''; $('tg').hidden = !tg; if (tg) $('tg').firstChild.href = tg;
}
S.draw = draw;
function drawHome() {
  const searching = !!S.find.trim(), plain = !searching && S.sort === 'popular';
  paint($('cats'), ['All', ...CATS].map(c => button('cat', c, `<span>${ic(c === 'All' ? 'eye' : c, 30)}</span>${c === 'All' ? 'Top' : c}`, '', `aria-pressed="${c === S.cat}" data-c="${c}"`)).join(''));
  $('cats').hidden = searching;
  const cards = plain ? heroes() : '';
  if (paint($('feat'), cards)) paint($('dots'), topMarkets().length > 1 ? topMarkets().map((_, n) => button('slide', n, '', '', `aria-label="Show market ${n + 1} of ${topMarkets().length}"`)).join('') : '');
  $('top').hidden = !cards; dots();
  $('start').hidden = !!S.me || searching || S.soon; paint($('start'), startHTML());
  paint($('sorts'), Object.entries(SORTS).map(([k, v]) => button('sort', k, v, '', `aria-pressed="${k === S.sort}"`)).join('')); $('sorts').hidden = searching || !S.markets.length;
  $('found').hidden = !searching; $('found').textContent = searching ? `Results for “${S.find.trim()}”` : '';
  paint($('markets'), marketsHTML(limit));
}
/** On phones, bet buttons follow along once the big odds have scrolled away. */
let watcher;
function watchSplit() {
  watcher?.disconnect();
  const bar = $('betbar'), big = document.querySelector('#view .split');
  if (!bar || !big) return;
  watcher = new IntersectionObserver(([e]) => bar.classList.toggle('on', !e.isIntersecting), { rootMargin: '-60px 0px 0px' }); watcher.observe(big);
}

// ---- the top cards take turns
const step = () => ($('feat').children[0]?.offsetWidth || 1) + 12;
const atEnd = () => { const el = $('feat'); return el.scrollLeft + el.clientWidth >= el.scrollWidth - 4; };
function dots() {
  const el = $('feat'), all = [...$('dots').children], n = atEnd() && el.scrollLeft > 0 ? all.length - 1 : Math.round(el.scrollLeft / step());
  all.forEach((b, i) => b.setAttribute('aria-current', i === n));
  $('play').hidden = all.length < 2; const label = playing ? 'Stop the cards moving' : 'Let the cards move';
  if ($('play').ariaLabel !== label) { $('play').ariaLabel = label; $('play').innerHTML = ic(playing ? 'pause' : 'play', 16); }
}
const slideTo = n => $('feat').scrollTo({ left: n * step(), behavior: calm.matches ? 'auto' : 'smooth' });
/** Someone is using the cards, so leave them still for a while. */
const rest = () => { restUntil = Date.now() + 12000; };
function nextCard() {
  const el = $('feat'), box = el.getBoundingClientRect();
  if (!playing || document.hidden || Date.now() < restUntil || covered() || $('home').hidden || $('top').hidden || box.bottom < 80 || box.top > innerHeight || el.matches(':hover') || el.contains(document.activeElement)) return;
  slideTo(atEnd() ? 0 : Math.round(el.scrollLeft / step()) + 1);
}

// ---- the slip. It holds up to ten bets on different markets, and they are placed together.
const sheetSlip = () => dialog().open && !leaving() && !!dialog().querySelector('.slip');
const openSlip = () => { if (!wide.matches) open(slipHTML()); drawSlip(); };
/** Something is in front of the page. */
const covered = () => dialog().open && !lowered();
/** Somebody is typing a stake, so the slip around it can't be drawn again now. Only its numbers change. */
const staking = () => !!document.activeElement?.dataset.bet;
function quote() {
  const list = slipBets(); if (!list.length) return;
  const put = (id, html) => { if ($(id)) $(id).innerHTML = html; }, all = list.every(b => b.amount === list[0].amount) && list[0].amount;
  if (list.length > 1) { for (const b of list) put(`quote-${b.id}`, rowQuote(b)); put('total', allRight()); } else put('quote', quoteHTML());
  put('go', slipLabel()); for (const b of document.querySelectorAll('.slip [data-a=stake]')) b.classList.toggle('on', Number(b.dataset.id) === all);
}
/** What to stake on the next one. */
const usual = () => (quietly() && !QUIET.includes(S.stake) ? 2 : S.stake);
/** You earn from the markets you pitched. */
const ownMarket = m => !!S.me && hasCreator(m) && same(m.creator, S.me);
/** Everything on the page that depends on the slip, and nothing else, so that a tap shows at once on slow phones too. */
function drawSlip() {
  checkSlip(S.page === 'market' && find(S.id));
  if (staking() && !dialog().open) quote(); else paint($('beside'), besideHTML());
  $('beside').hidden = !$('beside').innerHTML;
  // One that is already open on a phone keeps up too.
  if (sheetSlip()) { if (staking()) quote(); else recast(slipHTML()); }
  const none = !S.slip.length, mini = $('betslip');
  paint($('slipbar'), barHTML()); $('slipbar').hidden = none || !S.markets.length || !['markets', 'market', 'bets'].includes(S.page);
  if (mini) { paint(mini, miniBarHTML()); mini.hidden = none; }
  for (const b of document.querySelectorAll('[data-a=bet]')) { const on = String(inSlip(b.dataset.id)?.yes === (b.dataset.s === 'yes')); if (b.getAttribute('aria-pressed') !== on) b.setAttribute('aria-pressed', on); }
}
/** Kept on this device for a day, in case the page has to load again. */
const keepSlip = () => { if (S.chain && !S.soon) store.save('privict-slip', { market: S.chain.config.market, bets: S.slip, at: now() }); };
const setSlip = list => { S.slip = list; keepSlip(); drawSlip(); };
/** Takes out bets on markets that have ended, and finds something to suggest while there are none. `m` is the market on screen. */
function checkSlip(m) {
  const open = b => { const x = b && find(b.id); return !!x && isOpen(x); }, left = S.markets.length ? S.slip.filter(open) : S.slip, gone = S.slip.length - left.length;
  if (gone) {
    S.slip = left; keepSlip();
    if (staking()) document.activeElement.blur(); // it has to be drawn again
    if (!left.length && sheetSlip()) shut();
    toast(gone + left.length === 1 ? 'Betting on this market has ended.' : `Betting on ${gone === 1 ? 'one' : gone} of your picks has ended, so it's out of your slip.`);
  }
  if (!open(S.draft)) { const [first] = topMarkets().length ? topMarkets() : S.markets.filter(isOpen).sort(byPool); S.draft = first ? { id: first.id, yes: true } : null; }
  if (m && isOpen(m) && S.draft.id !== m.id) S.draft = { id: m.id, yes: true };
  if (S.draft) S.draft.amount = usual();
}
/** Somebody tapped YES or NO on a market. The first tap opens the slip on phones. After that, taps add to it, or take away what they added. */
function tapBet(id, yes) {
  const had = inSlip(id), first = !S.slip.length;
  if (had?.yes === yes) return setSlip(S.slip.filter(b => b !== had));
  if (!had && S.slip.length >= FULL) return toast(`Your slip is full. Place these ${FULL} bets first, or take one out.`);
  if (had) had.yes = yes; else S.slip.push({ id, yes, amount: usual() });
  keepSlip();
  if (first) openSlip(); else drawSlip();
  if (!had) document.querySelector('#beside .rows li:last-child')?.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' });
}
/** Changes one bet in the slip, or all of them. Changing the one that was only suggested makes it somebody's own. */
function changeBet(id, to) {
  if (!S.slip.length) S.slip = [{ ...S.draft }];
  for (const b of S.slip) if (id === null || b.id === Number(id)) Object.assign(b, to);
  if (to.amount) S.stake = to.amount;
  keepSlip(); drawSlip();
}
/** One up or down. Private stakes go through their set sizes. */
function nudge(id, by) {
  const { amount } = slipBets().find(b => b.id === Number(id));
  changeBet(id, { amount: quietly() ? QUIET[Math.min(2, Math.max(0, QUIET.indexOf(amount) + by))] : Math.min(10000, Math.max(1, (amount || 0) + by)) });
}

// ---- dialogs with forms
const foot = label => `<p class="err" role="alert"></p><button class="main full">${label}</button>`;
const pickField = `<div class="field"><span>Your pick</span><div class="two pick" id="g-pick">${button('fpick', '', 'YES', 'y', 'type="button" data-s="yes" aria-pressed="false"')}${button('fpick', '', 'NO', 'n', 'type="button" data-s="no" aria-pressed="false"')}</div></div>`;
let forMarket = null;
/** First choose what to bet on. */
function chooseMarket(text = '') {
  const words = text.trim().toLowerCase(), list = S.markets.filter(m => isOpen(m) && m.close > now() + 3600 && `${m.q} ${m.e || ''} ${m.c}`.toLowerCase().includes(words)).sort(byPool).slice(0, 12);
  return list.map(m => `<button data-a="friends" data-id="${m.id}"><b class="q">${esc(m.q)}</b><small>YES ${pct(m)}%, ends ${until(m.close)}</small></button>`).join('') || '<p class="dim">Nothing matches that.</p>';
}
function newGroup() { open(`<div class="st">${closer}<h2>What's the bet?</h2>${way('ownquestion', '', ic('pitch'), 'Ask your own question', 'Anything with a YES or NO answer. You choose a judge.')}<label>Or pick a market<input id="g-find" type="search" placeholder="Search markets"></label><div class="choose" id="g-list">${chooseMarket()}</div></div>`); }
let judging = false;
async function groupForm(marketId) {
  if (!marketId && !(judging ||= !!S.chain?.config.judges && await S.chain.judges([]).then(() => true, () => false))) { sheet('Try again in a few minutes', '<p>Your own questions are being set up right now. You can already start a group on any market.</p>'); return; }
  forMarket = marketId ? find(marketId) : null; S.pick = null;
  if (!S.named && S.chain?.config.names) S.named = await S.chain.names(1, []).then(() => true, () => false);
  const own = `<label>Question<input id="g-q" maxlength="130" required placeholder="Will…?"></label>`, judge = `<div class="note sm"><p><b>You'll need a judge.</b> That's someone you all trust, who isn't betting. Next you get a link to send them, and they enter the result.</p></div>${choice('g-c', 'Betting ends in', [[3600, 1, 'hour'], [21600, 6, 'hours'], [DAY, 1, 'day'], [3 * DAY, 3, 'days'], [7 * DAY, 7, 'days'], [30 * DAY, 30, 'days']].map(([t, n, unit]) => [t, `<b>${n}</b>${unit}`]), DAY, 'when')}${choice('g-b', 'The judge then has', [1, 3, 7, 30, 90].map(n => [n, `<b>${n}</b>${n === 1 ? 'day' : 'days'}`]), 7, 'when')}`;
  open(`<form class="st" data-f="group">${closer}<h2>New group bet</h2>${forMarket ? `<div class="note"><b class="q">${esc(forMarket.q)}</b><small>Betting ends ${exact(forMarket.close)}. The market settles it for you.</small></div>` : own}<label>Group name<input id="g-name" maxlength="36" required placeholder="Sunday crew"></label>${S.named ? nameField('g-you', usualName()) : ''}${choice('g-st', 'Each person stakes, in STRK', [1, 2, 5, 10, 25].map(n => [n, n]), 2)}${pickField}${forMarket ? '' : judge}<label class="check"><input type="checkbox" id="g-secret" checked><span><b>Keep picks sealed</b><small>Nobody in the group sees them until betting ends.</small></span></label>${foot('Create group')}</form>`);
}
async function pitchForm() {
  matches = []; picked = null;
  open(`<form class="st" data-f="pitch">${closer}<h2>New pitch</h2><div class="field"><label>YES or NO question<input id="p-q" maxlength="130" required placeholder="Will…?"></label><p class="sm dim">Include a date, like "by January 31, 2027".</p><div id="p-m" class="st" aria-live="polite"></div></div>${choice('p-c', 'Category', CATS.map(c => [c, `${ic(c, 28)}${c}`]), CATS[0], 'cats')}<label class="line">Betting ends in<input id="p-d" type="number" inputmode="numeric" min="8" max="170" value="14" required>days</label><div class="field"><label>Website that will show the answer<input id="p-s" maxlength="76" required autocapitalize="none" autocomplete="off" spellcheck="false" placeholder="laliga.com"></label><div id="p-sites" class="sites" role="group" aria-label="Websites people often use"></div></div><label id="p-lw">What to look for there<input id="p-l" maxlength="60" required placeholder="Match report, starting line-up"></label>${foot('Submit pitch')}<p class="sm dim">Voting lasts 7 days, and your own vote counts.</p></form>`);
  listSites();
}
/** Good places to find the answer, to tap instead of typing. */
const listSites = () => { $('p-sites').innerHTML = (SOURCES[chosen('p-c')] || []).map(x => button('site', x, x, x === $('p-s').value.trim() ? 'on' : '', 'type="button"')).join(''); };
/** Looks for the same question on Polymarket, so the result can post automatically. */
async function suggestPitch() {
  const text = $('p-q').value.trim();
  if (text.length < 10 || picked?.q === text) return;
  try {
    const res = await fetch('/find' + searchQuery(text), { signal: AbortSignal.timeout(20000) });
    matches = res.ok ? suggest(await res.json(), text, now(), { from: 8 * DAY, to: 170 * DAY, allowed: t => !BLOCKED.test(t) }) : [];
  } catch { matches = []; }
  if (!$('p-q') || $('p-q').value.trim() !== text) return;
  $('p-m').innerHTML = matches.length ? `<p class="sm">Is it one of these? Its result will post automatically.</p>${matches.map((m, i) => `<article class="box"><div><p class="sm dim">${m.exact ? '<b>Same question.</b> ' : ''}Ends ${exact(m.close)}. YES ${m.p}%.</p><h3 class="q">${esc(m.q)}</h3></div>${m.differs ? '<p class="note sm">Check carefully: a number, date or key word is different.</p>' : ''}${button('usematch', '', 'Use this question', m.exact ? 'main' : '', `type="button" data-s="${i}"`)}</article>`).join('')}` : '';
}
const words = s => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
const duplicate = text => { const a = words(text); return [...S.markets.filter(isOpen), ...S.pitches.filter(p => p.status === 'voting')].find(x => { const b = words(x.q), both = [...a].filter(w => b.has(w)).length; return both / Math.max(a.size, b.size, 1) >= 0.75; }); };
const tooLong = (text, max) => new TextEncoder().encode(text).length > max;
const groupOf = id => S.groups.find(g => g.id === Number(id)) || (S.group?.id === Number(id) ? S.group : null);
const openPick = (id, pick, salt) => send(tx.openPick(S.chain.config, id, S.me, pick, salt), 'Your pick is open.');

// ---- actions
const ACTIONS = {
  // The X on a slip with one bet drops it. Several are kept, and wait in the bar.
  shut: () => { const drop = sheetSlip() && S.slip.length === 1; leave(); if (drop) setSlip([]); }, lower: () => (lowered() ? raise() : lower()), cat: id => { S.cat = id; S.sort = 'popular'; limit = 24; $('feat').scrollLeft = 0; draw(); if ($('home').getBoundingClientRect().top < 0) scrollTo(0, 0); $('cats').querySelector(`[data-c="${id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm.matches ? 'auto' : 'smooth' }); },
  sort: id => { S.sort = id; limit = 24; draw(); if (id !== 'popular') scrollTo(0, 0); }, showmore: () => { limit += 24; draw(); },
  slide: n => { rest(); slideTo(Number(n)); }, play: () => { playing = !playing; restUntil = 0; dots(); },
  retry: () => { S.failed = false; draw(); load(); },
  search: () => { document.body.classList.add('finding'); $('q').focus(); }, unsearch: () => { document.body.classList.remove('finding'); $('q').value = S.find = ''; draw(); },
  allbets: () => { S.allBets = true; draw(); }, allrules: () => { S.allRules = !S.allRules; draw(); }, mine: id => { S.mine = id; draw(); },
  wallet: () => { plan(); if (S.me) accountSheet(canAdmin() ? `<a class="btn" href="/admin">${ic('admin')}Admin${waiting() ? ` (${waiting()} waiting)` : ''}</a>` : ''); else connect(); },
  // Signing in and moving money
  open: () => (S.chain && !S.soon ? moneySheet() : connect()), wallets: walletList, signin: signIn, usecode: () => codeForm(), code: codeSheet,
  continue: async address => { try { await useWallet(accountWallet(keepAccount(accounts().find(a => same(a.address, address)))), true); shut(); resume(); } catch (error) { toast(esc(reason(error))); } },
  copycode: async () => { const { wallet } = S; await copy(codeOf(wallet.account), 'Copied. Keep it somewhere safe.'); wallet.account = keepAccount({ ...wallet.account, kept: wallet.account.kept || 'code' }); draw(); },
  add: () => { plan(); moneySheet(); }, amount: n => { pay.amount = Number(n); recast(moneyHTML()); }, receive: receiveSheet,
  again: () => FORMS.money(), plainly: () => { pay.plain = true; FORMS.money(); },
  sendout: sendSheet, sendall: () => { $('s-n').value = strkExact(spendable()); }, sendyes: (to, n) => send([tx.transfer(S.chain.config, to, BigInt(n))], `Sent ${strk(BigInt(n))} STRK.`, null, null, 'Sending it'),
  pick: async i => { shut(); try { await useWallet(injected()[i], false); resume(); } catch (error) { toast(esc(reason(error))); } },
  disconnect: () => { disconnect(); shut(); draw(); },
  copy: value => copy(value), share: path => { const url = /^https?:/.test(path) ? path : link(path), m = path.startsWith('/m/') && find(path.slice(3)), p = path.startsWith('/p/') && S.pitches[path.slice(3) - 1], g = /\/g\//.test(path) && S.group, judge = /\/g\/\d+-\w+-\w+$/.test(path); return share(m ? m.q : p ? `Vote for my pitch: ${p.q}` : g ? `${judge ? 'Will you judge our bet?' : 'Join my bet:'} ${groupQ(g)}` : 'Privict', url); },
  bet: (id, s) => tapBet(Number(id), s === 'yes'), slip: openSlip,
  side: (id, s) => changeBet(id, { yes: s === 'yes' }), stake: n => changeBet(null, { amount: Number(n) }), less: id => nudge(id, -1), more: id => nudge(id, 1),
  drop: id => { setSlip(S.slip.filter(b => b.id !== Number(id))); $('go')?.focus({ preventScroll: true }); },
  empty: () => { const old = S.slip; if (sheetSlip()) leave(); setSlip([]); lastSlip = old; toast(`Your slip is empty now. ${button('refill', '', 'Put them back', 'link')}`); },
  refill: () => { setSlip([...lastSlip.filter(b => !inSlip(b.id)), ...S.slip].slice(0, FULL)); toast('Your bets are back in the slip.'); },
  hide: async () => {
    if (S.hide) { S.hide = false; return drawSlip(); }
    if (slipBets().some(b => ownMarket(find(b.id)))) return sheet(slipBets().length > 1 ? 'Bet publicly on these' : 'Bet publicly on this one', `<p>You pitched ${slipBets().length > 1 ? 'one of these markets' : 'this market'} and earn from it, so people should see when you bet on it.</p>`);
    if (isArbiter()) return sheet('Bet publicly', '<p>You rule on disputes, so people should be able to see your bets.</p>');
    const at = dialog().scrollTop;
    if (!(await unlock(openSlip))) return;
    S.hide = true;
    if (!S.slip.length) S.slip = [{ ...S.draft }];
    for (const b of S.slip) b.amount = QUIET.filter(n => n <= b.amount).at(-1) || 1;
    keepSlip(); openSlip(); dialog().scrollTop = at; // the wallet may have been in front for a moment
  },
  findhidden: async () => { if (await unlock()) { draw(); toast(myMarkets().some(m => hiddenBet(m).yes || hiddenBet(m).no) ? 'Your private bets are showing.' : 'No private bets on this account yet.'); } },
  friends: id => groupForm(Number(id)), newgroup: newGroup, ownquestion: () => groupForm(0), newpitch: pitchForm,
  gpick: (_, s) => { S.pick = s === 'yes'; draw(); }, rename: () => open(nameSheet(S.group.names?.[S.me] || usualName())),
  fpick: (_, s) => { S.pick = s === 'yes'; clearError($('g-pick').closest('form')); for (const b of $('g-pick').children) { const on = b.dataset.s === s; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } },
  vote: async id => { if (!(await needAccount(() => ACTIONS.vote(id)))) return; const on = !S.votes[id - 1]; return send(tx.vote(S.chain.config, id, on), on ? 'Vote counted.' : 'Vote removed.', null, null, on ? 'Adding your vote' : 'Removing your vote'); },
  // Winnings are sent automatically. These are a backup if that is slow.
  claim: id => send(tx.claim(S.chain.config, id), 'Collected.'),
  claimhidden: () => send(hiddenDue().flatMap(m => tx.claim(S.chain.config, m.id)), 'Collected to your private balance.', { collect: S.me }),
  claimold: async i => {
    const o = S.owed.list[i], calls = o.ids.flatMap(n => tx.claim({ ...S.chain.config, market: o.market }, n));
    if (await send(calls, o.quiet ? 'Collected to your private balance.' : 'Collected to your wallet.', o.quiet ? { collect: S.me } : null)) { S.owed = { who: '', list: [] }; draw(); checkOlder(); }
  },
  // Payouts to a private betting address stay there until they're moved.
  sweep: () => send([tx.transfer(S.chain.config, S.secret.address, 0n)], 'Moved to your private balance.', { collect: S.me }),
  dispute: id => { const m = find(id); sheet('Dispute this result?', `<p>You pay a <b>${strk(DEPOSIT)} STRK deposit</b>. An arbiter then decides.</p><p>${m.openResults ? `If you're right, you get it back, plus the ${strk(m.deposit)} STRK deposit of whoever posted the result and ${strk(posterPart(m, !m.outcome))} STRK. If not, yours goes to them.` : 'If the result changes, you get it back. If not, it goes to the winners.'}</p>`, button('disputeyes', id, 'Dispute', 'main')); },
  disputeyes: id => { const m = find(id), known = publicBet(m).yes + publicBet(m).no; return send(tx.dispute(S.chain.config, id, DEPOSIT), 'Dispute sent to the arbiter.', known ? null : { fund: DEPOSIT }); },
  seen: key => { store.save('privict-seen', [...seen(), key].slice(-300)); draw(); },
  post: async (id, s) => {
    if (!(await needAccount(() => ACTIONS.post(id, s)))) return;
    const m = find(id), word = s.toUpperCase();
    if (isArbiter()) return toast('You rule on disputes, so someone else has to post this result.');
    if (S.balance !== null && S.balance < DEPOSIT) return toast('You need 5 test STRK for the deposit.');
    sheet(`Post ${word} as the result?`, `<h3 class="q">${esc(m.q)}</h3><p class="sm dim">Decided by: ${esc(m.s)}</p><p>You pay a <b>${strk(DEPOSIT)} STRK deposit</b>. Bettors then have 24 hours to dispute it.</p><p>If the result stands, you get it back, plus ${strk(posterPart(m, s === 'yes'))} STRK. If it's ruled wrong, you lose it.</p>`, button('postyes', id, `Post ${word}`, 'main', `data-s="${s}"`));
  },
  postyes: (id, s) => send(tx.post(S.chain.config, id, s === 'yes', DEPOSIT), 'Result posted.'),
  judge: (id, s) => sheet(`Enter ${s.toUpperCase()} as the result?`, "<p>You can't change it afterwards.</p>", button('judgeyes', id, 'Confirm', 'main', `data-s="${s}"`)),
  judgeyes: (id, s) => send([tx.rule(S.chain.config, groupOf(id), s === 'yes')], 'Result entered. Thanks for judging.'),
  stepdown: id => sheet('Stop being the judge?', "<p>Someone else can then say yes, with the link you got. If nobody does, everyone gets their stake back.</p>", button('stepdownyes', id, 'Stop being the judge', 'main')),
  stepdownyes: id => send([tx.stepDown(S.chain.config, id)], "You're no longer the judge."),
  // For whoever started the group, when this device doesn't know the link they made. The older link then stops working.
  newgavel: async id => {
    const g = groupOf(id), gavel = newCode(), code = invites()[id];
    if (!code) return sheet('Open your invite link first', "<p>Open this group's invite link here once. You can then make a link for the judge.</p>");
    if (await send([tx.askJudge(S.chain.config, g.inviteKey, (await linkKey('judge', gavel)).open), ...(builtIn() ? await nameCall(g.inviteKey, code, g.names?.[S.me] || '', { gavel }) : [])], 'Your link is ready.')) { rememberLinks(id, code, gavel); draw(); }
  },
  gdispute: id => send(tx.group(S.chain.config, 'dispute', [id]), 'Dispute counted. Two thirds of the group must agree for a refund.'),
  gclaim: id => send(tx.group(S.chain.config, 'claim', [id]), 'Collected.'),
  openpick: id => { const p = savedPick(groupOf(id)?.me.sealed); if (p) return openPick(id, p[0], p[1]); open(`<form class="st" data-f="restore" data-id="${id}">${closer}<h2>Open your pick</h2><p>This pick was sealed on another device. Paste its backup code.</p><label>Backup code<input id="r-code" required autocomplete="off" placeholder="privict-…"></label>${foot('Open pick')}</form>`); },
  backup: id => { const p = savedPick(groupOf(id).me.sealed), code = `privict-${p[0]}-${p[1]}`; open(`<div class="st">${closer}<h2>Back up your pick</h2><p>You need this code to open your pick if you clear this browser or change phone. <b>Anyone who sees it knows your pick.</b></p><textarea readonly rows="4">${esc(code)}</textarea>${button('copy', esc(code), 'Copy code', 'main')}</div>`); },
  site: name => { $('p-s').value = name; clearError($('p-s').form); listSites(); },
  usematch: (_, i) => {
    picked = matches[i]; $('p-q').value = picked.q; $('p-s').value = picked.s;
    $('p-d').value = Math.min(170, Math.max(8, Math.round((picked.close - now()) / DAY))); $('p-d').disabled = $('p-s').disabled = $('p-l').disabled = $('p-lw').hidden = $('p-sites').hidden = true;
    $('p-m').innerHTML = `<p class="note">Matched. Betting would end ${exact(picked.close)}, and the result will come from Polymarket.</p>`;
  },
};
/** An exact amount to put in a field, with nothing rounded up. */
const strkExact = v => { const whole = v / STRK, rest = String((v % STRK) / 10n ** 14n).padStart(4, '0').replace(/0+$/, ''); return rest ? `${whole}.${rest}` : String(whole); };
/** Reads what somebody typed as an amount of STRK, or null. */
const amountIn = text => { const m = text.trim().replace(',', '.').match(/^(\d{1,9})(?:\.(\d{1,18}))?$/); return m && BigInt(m[1]) * STRK + BigInt((m[2] || '').padEnd(18, '0')); };
const isAddress = v => /^0x[0-9a-f]{50,64}$/i.test(v);

const FORMS = {
  async bet() {
    const list = slipBets().map(b => [b.id, b.yes, BigInt(b.amount || 0) * STRK]), n = list.length, total = slipTotal(), quiet = quietly();
    if (list.some(b => !b[2])) return n > 1 ? 'Enter a stake for every bet.' : 'Enter how much to stake.';
    const bet = async () => {
      // Signing in or adding money can take a while, and betting on one of them can end meanwhile. Drawing the slip takes it out and says so.
      if (list.some(b => !isOpen(find(b[0])))) { if (n === 1) return 'Betting on this market has ended.'; if (dialog().open) shut(); openSlip(); return ''; }
      if (quiet && list.some(b => ownMarket(find(b[0])))) { S.hide = false; drawSlip(); return ''; }
      await send(tx.bets(S.chain.config, list), '', quiet ? { fund: total } : null, hash => {
        setSlip(S.slip.filter(b => !list.some(x => x[0] === b.id)));
        celebrate(ticketHTML(list.map(([id, ...b]) => [find(id), ...b]), hash, quiet), n > 1 ? `${n} bets successful` : 'Bet successful', `${strk(total)} STRK ${n > 1 ? 'in total' : `on ${side(list[0][1])}`}${quiet ? ', privately' : ''}`);
      }, n > 1 ? `Placing your ${n} bets` : 'Placing your bet', n > 1 ? 'None of your bets were placed. They are still in your slip.' : '');
      return '';
    };
    return quiet ? bet() : withMoney(total, n > 1 ? 'bets' : 'bet', bet, feeRoom(n));
  },
  /** Adds money. Somebody without an account gets one first. The passkey has to be asked for right away, while the tap still counts. */
  async money() {
    if (S.busy) return '';
    S.busy = true;
    const { amount, plain } = pay, fresh = !S.me;
    let { go } = pay, ready;
    try {
      const account = S.wallet?.account || accounts().find(a => !a.ready) || await createAccount(canPasskey() && !plain);
      working(fresh ? 'Making your account' : `Adding ${amount} STRK`, fresh ? 'This takes about 15 seconds. Keep this page open.' : 'This takes a few seconds.');
      try { ready = await addMoney(account, amount); } catch (error) {
        // The answer can get lost after the money arrived. Then this carries on, but checks the balance first.
        if (account.ready || !(await isLive(account).catch(() => false))) throw error;
        ready = keepAccount({ ...account, ready: true }); go = S.then;
      }
      S.busy = false; S.then = null; pay.plain = false;
      if (fresh) await useWallet(accountWallet(ready), true); else { S.wallet.account = ready; await load(); }
      if (go) await told(go()); else { shut(); toast(`${fresh ? "You're in. " : ''}You have ${strk(spendable())} STRK to bet with.`); }
    } catch (error) {
      if (error.declined) sheet('Carry on without it?', '<p>Your fingerprint, face or screen lock is how you open your account on any phone. Without it, the account is kept in this browser, and you get a code to save.</p>', button('again', '', 'Try again', 'main') + button('plainly', '', 'Carry on without it'));
      else sheet("That didn't work", `<p>${esc(reason(error))}</p>`, button('again', '', 'Try again', 'main'));
    } finally { S.busy = false; }
    return '';
  },
  async code() {
    const account = await openCode($('c-code').value), wrong = "That code doesn't open an account. Check that you copied all of it.";
    if (!account) return wrong;
    try { if (await enter(account)) codeForm(`<p class="err">${wrong}</p>`); } catch (error) { codeForm(`<p class="err">${esc(reason(error))}</p>`); }
    return '';
  },
  async sendout() {
    const to = $('s-to').value.trim(), amount = amountIn($('s-n').value), { config } = S.chain;
    if (!isAddress(to)) return 'Enter the full Starknet address. It starts with 0x.';
    if (same(to, S.me)) return 'That is your own address.';
    if ([config.token, config.market, config.pitches, config.groups, config.names, config.judges].some(a => a && same(a, to))) return "That address can't receive money.";
    if (!amount) return 'Enter how much to send.';
    if (amount > (spendable() || 0n)) return `The most you can send is ${strkExact(spendable() || 0n)} STRK.`;
    sheet(`Send ${strkExact(amount)} STRK?`, `<p>To <b class="wrap">${esc(to)}</b></p><p>You can't undo this, so check the address first.</p>`, button('sendyes', esc(to), 'Send', 'main', `data-s="${amount}"`));
    return '';
  },
  async group() {
    const name = $('g-name').value.trim(), stake = BigInt(chosen('g-st')) * STRK, secret = $('g-secret').checked, m = forMarket;
    const text = m ? m.q : $('g-q').value.trim();
    const called = tidy($('g-you')?.value || ''), odd = nameProblem(called);
    if (S.pick === null) return 'Choose YES or NO.';
    if (!name || text.length < 5) return 'Fill in every field.';
    if (odd) return odd;
    if (called) store.set('privict-name', called);
    if (BLOCKED.test(text)) return "Bets on people being hurt, or on their private lives, aren't allowed.";
    if (tooLong(text, 140) || tooLong(name, 40)) return 'Use a shorter question or name.';
    const close = m ? m.close : now() + Number(chosen('g-c')), judgeBy = m ? 0 : close + Number(chosen('g-b')) * DAY, code = newCode(), gavel = m ? '' : newCode(), pick = S.pick;
    return withMoney(stake, 'group', async () => {
      const { config } = S.chain, key = await linkKey('invite', code), sealed = secret ? await sealPick(pick, key.open) : null, ask = m ? [] : [tx.askJudge(config, key.open, (await linkKey('judge', gavel)).open)];
      const made = await send([...ask, ...tx.createGroup(config, { name, q: text, judge: config.judges, marketId: m?.id, stake, close, judgeBy, inviteKey: key.open, yes: pick, sealed }), ...await nameCall(key.open, code, called, { gavel })], m ? 'Group created. Send the link to your friends.' : 'Group created. Now choose your judge.', null, null, 'Creating your group');
      const mineNow = made && S.groups.find(g => same(g.inviteKey, key.open));
      if (mineNow) { rememberLinks(mineNow.id, code, gavel); visit(`/g/${mineNow.id}`); } else if (made) visit('/groups');
      return '';
    });
  },
  async join() {
    const { id, inviteKey: door, stake } = S.group, code = S.code || invites()[id], pick = S.pick, called = tidy(S.called ?? usualName()), odd = nameProblem(called);
    if (odd) return odd;
    const key = BigInt(door) ? await linkKey('invite', code) : null;
    if (key && !same(key.open, door)) return "This invite link isn't right. Ask for it again.";
    if (called) store.set('privict-name', called);
    return withMoney(stake, 'join', async () => {
      const g = S.group;
      if (g?.id !== id || g.me.joined) { shut(); toast("You're already in this group."); return ''; }
      const invite = key ? await proof(key, id) : [0, 0], sealed = g.secret ? await sealPick(pick, door) : null;
      await send([...tx.joinGroup(S.chain.config, id, { stake, yes: pick, sealed, invite }), ...await nameCall(door, code, called)], '', null, hash => {
        rememberLinks(id, code);
        S.qr = ''; S.called = null; draw(); celebrate(joinedHTML(S.group, pick, hash), "You're in", `${strk(stake)} STRK on ${side(pick)}`); loadGroup().then(draw);
      }, `Joining ${esc(g.name)}`);
      return '';
    });
  },
  /** Whoever opened the judge's link says yes. */
  async bejudge() {
    const { id, inviteKey: room } = S.group, { code, gavel } = S, called = tidy(S.called ?? usualName()), odd = nameProblem(called);
    if (odd) return odd;
    if (called) store.set('privict-name', called);
    return withAccount('judge', async () => {
      const g = S.group;
      if (g?.id !== id) { shut(); return ''; }
      if (same(g.judge, S.me)) { shut(); toast("You're already the judge."); return ''; }
      if (hasJudge(g)) return 'Someone else is already the judge.';
      if (g.me.joined) return "You're betting in this group, so someone else has to be the judge.";
      await send([tx.beJudge(S.chain.config, id, await proof(await linkKey('judge', gavel), id)), ...await nameCall(room, code, called)], '', null, () => {
        rememberLinks(id, code); S.called = null; draw(); celebrate(judgingHTML(S.group), "You're the judge", esc(g.name)); loadGroup().then(draw);
      }, 'Making you the judge');
      return '';
    });
  },
  async name() {
    const g = S.group, code = S.code || invites()[g.id], called = tidy($('n-name').value), odd = nameProblem(called);
    if (odd) return odd;
    if (!code) return 'Open the invite link of this group first, then try again.';
    store.set('privict-name', called); S.called = null;
    if (called === (g.names?.[S.me] || '')) { shut(); return ''; }
    if (await send(await nameCall(g.inviteKey, code, called, { remove: true, gavel: gavels()[g.id] }), called ? 'Your name is saved.' : 'Your name is gone.', null, null, 'Saving your name')) { await loadGroup(); draw(); }
    return '';
  },
  async pitch() {
    const text = $('p-q').value.trim(), look = $('p-l').value.trim(), days = Number($('p-d').value);
    const match = picked?.q === text ? picked : null, source = match ? $('p-s').value.trim() : `${site($('p-s').value) || ''}: ${look}`;
    if (BLOCKED.test(text)) return "Bets on people being hurt, or on their private lives, aren't allowed.";
    if (!match && !(days >= 8 && days <= 170)) return 'Choose between 8 and 170 days, so voting can finish first.';
    const problem = match ? null : pitchProblem({ q: text, where: $('p-s').value, look, close: now() + days * DAY, now: now() });
    if (problem) return problem;
    if (tooLong(text, 140) || tooLong(source, 80)) return 'Use fewer words.';
    const same = duplicate(text); if (same) return 'This looks like an existing one: ' + same.q;
    const topic = chosen('p-c'), close = match ? match.close : now() + days * DAY, go = async () => { if (await send(tx.pitch(S.chain.config, text, source, topic, close), 'Your pitch is open for votes.', null, null, 'Sending your pitch')) visit(`/p/${S.pitches.length}`); };
    if (await needAccount(go)) await go();
  },
  async restore(form) {
    const parts = $('r-code').value.trim().match(/^privict-([01])-(0x[0-9a-f]+)$/i), g = groupOf(form.dataset.id);
    if (!parts || (await seal(S.me, parts[1] === '1', parts[2])) !== g.me.sealed) return "That code doesn't match this pick.";
    await openPick(g.id, parts[1] === '1', parts[2]);
  },
};

// ---- events
document.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'), d = dialog(), does = b?.dataset.a;
  // Touching a lowered sheet brings it back up.
  if (lowered() && d.contains(e.target) && does !== 'shut' && does !== 'lower') { raise(); return; }
  if (b) { ACTIONS[does]?.(b.dataset.id, b.dataset.s); return; }
  if (e.target === d) {
    const r = d.getBoundingClientRect(), outside = e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right;
    // On phones, a tap outside lowers the slip or form instead of throwing it away.
    if (outside && !S.busy && (phone.matches || !d.querySelector('form:not(.slip)'))) lower();
    return;
  }
  const a = e.target.closest('a[href]');
  if (!a || a.target || a.origin !== location.origin || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  if (a.dataset.skip !== undefined) return $('main').focus();
  visit(a.pathname + a.hash);
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  // A field in the page that kept its focus would hold back the next redraw.
  if (!dialog().contains(e.target)) document.activeElement?.blur();
  const form = e.target, err = () => form.querySelector('.err') || form.insertBefore(Object.assign(document.createElement('p'), { className: 'err', role: 'alert' }), form.querySelector('button.main'));
  if (form.querySelector('.err')) form.querySelector('.err').textContent = '';
  const problem = await FORMS[form.dataset.f]?.(form);
  if (problem) err().textContent = problem;
});
/** An old error goes away as soon as somebody changes the form. */
const clearError = form => { const err = form?.querySelector('.err'); if (err) err.textContent = ''; };
document.addEventListener('input', e => {
  const { id, value } = e.target;
  clearError(e.target.form);
  if (e.target.dataset.bet) { const text = value.replace(/\D/g, ''), amount = Math.min(10000, Number(text)); e.target.value = text && String(amount); changeBet(e.target.dataset.bet, { amount }); }
  if (id === 'q') { S.find = value; limit = 24; if (S.page !== 'markets') { history.pushState(null, '', '/'); route(); } draw(); }
  if (id === 'g-find') $('g-list').innerHTML = chooseMarket(value);
  if (id === 'p-s') listSites();
  if (id === 'j-name') S.called = value; // kept, because the page around it is drawn again
  // Changing the wording undoes the match.
  if (id === 'p-q' && picked && value.trim() !== picked.q) { picked = null; $('p-d').disabled = $('p-s').disabled = $('p-l').disabled = $('p-lw').hidden = $('p-sites').hidden = false; $('p-s').value = ''; $('p-m').innerHTML = ''; listSites(); }
});
document.addEventListener('change', e => { if (e.target.id === 'p-q') suggestPitch(); if (e.target.name === 'p-c') listSites(); });
dialog().addEventListener('cancel', e => { if (S.busy) e.preventDefault(); });
dialog().addEventListener('click', e => { const app = e.target.closest?.('[data-app]'); if (app) rememberApp(app.dataset.app); });
$('feat').addEventListener('scroll', dots, { passive: true });
for (const e of ['pointerdown', 'touchstart', 'wheel']) $('feat').addEventListener(e, rest, { passive: true });
$('feat').addEventListener('keydown', e => {
  const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!by || e.target !== $('feat')) return;
  e.preventDefault(); rest(); slideTo(Math.round($('feat').scrollLeft / step()) + by);
});
addEventListener('keydown', e => { if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !covered()) { e.preventDefault(); ACTIONS.search(); } if (e.key === 'Escape') { if (document.activeElement?.id === 'q') ACTIONS.unsearch(); else if (lowered()) leave(); } });
setInterval(nextCard, 5000);
wide.addEventListener('change', () => { if (dialog().querySelector('.slip')) shut(); draw(); });
history.scrollRestoration = 'manual';
addEventListener('popstate', e => arrive(e.state?.y || 0));
addEventListener('hashchange', () => { if (location.pathname === '/' && location.hash) arrive(0); });

// ---- start: show the right page at once, then fill it in
route(); draw(); jump();
const lastWallet = store.get('privict-wallet');
const comeBack = (async () => {
  await setup();
  if (!S.chain) return;
  if (lastWallet === 'practice') { const account = accounts().find(a => a.ready); if (account) await useWallet(accountWallet(account), true); return; }
  if (lastWallet) {
    // Wallets can take a moment to appear on the page.
    for (let i = 0; i < 10 && !S.wallet; i++) {
      const w = injected().find(x => (x.id || 'default') === lastWallet);
      if (w) { await useWallet(w, true).catch(() => {}); break; }
      await new Promise(r => setTimeout(r, 200));
    }
  } else if (lastWallet === null && onPhone) {
    // First visit inside a wallet's own browser: connect straight away. After a disconnect, wait to be asked.
    const list = await findWallets();
    if (list.length === 1 && !S.wallet) await useWallet(list[0], false).catch(() => {});
  }
})();
await load(); await comeBack;
setInterval(() => { if (!document.hidden && !S.busy && !covered()) load(); }, 30000);
addEventListener('visibilitychange', () => { if (!document.hidden && !S.busy && !covered()) load(); });
