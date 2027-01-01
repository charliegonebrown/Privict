// Every screen, as HTML. These only read the state. Buttons say what to do with data-a, and app.js does it.
import { DAY, STRK, creatorPart, payout, posterPart, same, share, winnings } from './starknet.js';
import { CATS, LOGO, face, ic, tile } from './icons.js';
import { BLOCKED, DEPOSIT, FULL, S, ago, alerts, builtIn, byPool, canOpen, canRule, cleanCat, day, due, esc, exact, find, groupEnds, groupPaidAt, groupQ, hasCreator, hasJudge, hasStake, hiddenBet, hiddenDue, isArbiter, isOpen, isOver, link, mine, myMarkets, needsJudge, needsResult, now, pct, people, plural, pot, publicBet, quietly, record, savedPick, short, side, slipBets, slipTotal, spendable, store, strk, until, usualName, wide } from './state.js';
import { canPasskey } from './account.js';
import { button, closer, empty, iconButton } from './ui.js';
import { hasPrivacy } from './wallets.js';

const q = (m, tag = 'h3') => `<${tag} class="q"><a href="/m/${m.id}">${esc(m.q)}</a></${tag}>`;
const crowdText = m => (people(m) ? plural(people(m), 'person', 'people') : isOpen(m) ? 'Be the first' : 'No bets');
const poolText = m => (pot(m) ? `${strk(pot(m))} STRK` : '');
const you = a => S.me && same(a, S.me);
const who = a => (you(a) ? 'You' : S.chain && same(a, S.chain.config.house) ? 'Privict' : short(a));

// ---- odds. Which sides are in the bet slip is marked afterwards, by drawSlip in app.js, so a tap doesn't draw whole lists again.
/** The odds as a split: the purple side is as wide as YES is likely. */
export function split(m) {
  const p = pct(m), half = (yes, v) => (isOpen(m)
    ? `<button class="s-${yes ? 'y' : 'n'}" style="flex-grow:${v}" data-a="bet" data-id="${m.id}" data-s="${yes ? 'yes' : 'no'}" aria-pressed="false" aria-label="Bet ${side(yes)}, ${v}%"><span>${side(yes)}${ic('check')}</span><b>${v}%</b></button>`
    : `<div class="s-${yes ? 'y' : 'n'}" style="flex-grow:${v}"><span>${side(yes)}</span><b>${v}%</b></div>`);
  return `<div class="split">${half(true, p)}${half(false, 100 - p)}</div>`;
}
/** The same idea in one line. The two halves are equal to tap, and the color behind them shows the odds. */
function oddsLine(m) {
  const p = pct(m), half = (yes, text, v) => button('bet', m.id, text, yes ? 'y' : 'n', `data-s="${yes ? 'yes' : 'no'}" aria-pressed="false" aria-label="Bet ${side(yes)}, ${v}%"`);
  return `<div class="odds" style="--p:${p}%">${half(true, `<span>YES</span><b>${p}%</b>`, p)}${half(false, `<b>${100 - p}%</b><span>NO</span>`, 100 - p)}</div>`;
}
const ended = m => ({ settled: `${side(m.outcome)} won`, cancelled: 'Called off', disputed: 'Being disputed', proposed: `Result posted: ${side(m.outcome)}` })[m.status] || (needsResult(m) ? 'Needs a result' : 'Waiting for the result');
export function card(m) {
  const line = [isOpen(m) ? `Ends ${until(m.close)}` : `Ended ${day(m.close)}`, poolText(m), crowdText(m)].filter(Boolean);
  return `<article class="mc">${tile(m)}<div class="mc-t">${q(m)}<p class="meta">${line.map(x => `<span>${x}</span>`).join('')}</p></div>${isOpen(m) ? oddsLine(m) : `<p class="over ${m.status}">${ended(m)}</p>`}</article>`;
}

// ---- home
const hero = m => `<article class="hero"><div class="hd">${tile(m, 'big')}<p><b>${m.c}</b><span>Ends ${until(m.close)}</span></p></div>${q(m, 'h2')}${split(m)}<p class="meta"><span>${poolText(m) ? `${poolText(m)} pool` : 'No bets yet'}</span><span>${crowdText(m)}</span></p></article>`;
/** Six top markets, starting with the best of each category so they aren't all alike. */
export function topMarkets() {
  const list = S.markets.filter(m => isOpen(m) && (S.cat === 'All' || m.c === S.cat)).sort(byPool), first = [];
  for (const c of CATS) { const m = list.find(x => x.c === c); if (m) first.push(m); }
  return [...first.sort(byPool), ...list.filter(m => !first.includes(m))].slice(0, 6);
}
export const heroes = () => topMarkets().map(hero).join('');
/** `rail` names a list that scrolls sideways on phones. */
const section = (title, action, body, rail = '') => `<section class="sec"><div class="sec-h"><h2>${title}</h2>${action}</div><div class="cards${rail && ' rail'}" ${rail && `data-rail="${rail}"`}>${body}</div></section>`;
const ORDER = { popular: byPool, soon: (a, b) => a.close - b.close, fresh: (a, b) => b.id - a.id, ended: (a, b) => (b.stageAt || b.close) - (a.stageAt || a.close) };
export const SORTS = { popular: 'Popular', soon: 'Ending soon', fresh: 'New', ended: 'Ended' };
const skeleton = n => '<div class="mc skel" aria-hidden="true"><span class="tile"></span><div class="mc-t"><i></i><i></i></div><div class="odds"></div></div>'.repeat(n);

export function marketsHTML(limit) {
  if (!S.markets.length) {
    if (S.failed) return empty("Couldn't load markets", "Starknet didn't answer. Check your connection and try again.", button('retry', '', 'Try again', 'main'));
    return `<div class="cards">${skeleton(6)}</div>`;
  }
  const text = S.find.trim().toLowerCase(), inCat = m => S.cat === 'All' || m.c === S.cat;
  if (S.cat === 'All' && S.sort === 'popular' && !text) {
    const open = S.markets.filter(isOpen), hot = open.filter(m => people(m)).sort(byPool).slice(0, 4), soon = open.filter(m => m.close < now() + 7 * DAY).sort(ORDER.soon).slice(0, 6);
    return (hot.length > 1 ? section('Popular now', '', hot.map(card).join('')) : '')
      + (soon.length > 1 ? section('Ending soon', button('sort', 'soon', `See all${ic('next', 16)}`, 'more'), soon.map(card).join(''), 'soon') : '')
      + CATS.map(c => { const list = open.filter(m => m.c === c).sort(byPool); return list.length ? section(c, list.length > 2 ? button('cat', c, `See all ${list.length}${ic('next', 16)}`, 'more') : '', list.slice(0, 2).map(card).join('')) : ''; }).join('');
  }
  // A search looks through every category, and ended markets too.
  const list = S.markets.filter(m => (text ? text.split(/\s+/).every(w => `${m.q} ${m.e || ''} ${m.c}`.toLowerCase().includes(w)) : inCat(m) && isOpen(m) === (S.sort !== 'ended'))).sort((a, b) => isOpen(b) - isOpen(a) || ORDER[S.sort](a, b));
  if (!list.length) return S.sort === 'ended' && !text ? empty('No ended markets yet', 'Results show here after betting ends.')
    : empty('Nothing found', 'Try other words, or pitch the market you want to see.', button('newpitch', '', 'Pitch a market', 'main'));
  return `<div class="cards">${list.slice(0, limit).map(card).join('')}</div>${list.length > limit ? button('showmore', '', `Show ${Math.min(24, list.length - limit)} more`, 'full') : ''}`;
}
/** For people who aren't connected yet. */
export const startHTML = () => `<div class="start"><div><h2>Start in seconds</h2><p>Open a free account and play with test STRK. No app, email or wallet needed.</p></div><div class="acts">${button('open', '', 'Open an account', 'main')}${button('wallet', '', 'Sign in')}</div></div>`;

// ---- alerts
export function alertsHTML() {
  // Home only shows the first one. The rest are on My bets, which lists finished bets anyway.
  const all = alerts(), home = S.page === 'markets', list = all.slice(0, home ? 1 : 4);
  if (!list.length) return '';
  const row = a => {
    if (a.kind === 'save') return ['Save your account', "It's only in this browser. If the browser is cleared, your account is gone.", button('code', '', 'Get my recovery code', 'main'), ''];
    if (a.kind === 'rule') return [`${esc(a.g.name)} is waiting for you`, `${esc(a.g.q)}<br>Betting has ended, and you're the judge. Say what happened by <b>${exact(a.g.judgeBy)}</b>.`, `<a class="btn main" href="/g/${a.g.id}">Enter the result</a>`, ''];
    if (a.kind === 'nojudge') return [`${esc(a.g.name)} still needs a judge`, `Betting has ended. Without a result by <b>${exact(a.g.judgeBy)}</b>, everyone gets their stake back.`, `<a class="btn main" href="/g/${a.g.id}">Choose your judge</a>`, ''];
    if (a.kind === 'open') return [`Open your pick in ${esc(a.g.name)}`, a.g.status === 'open' ? 'Betting has ended. Open your pick now, so nothing holds up your winnings.' : `The result is in. Open your pick by <b>${exact(a.g.judgedAt + 3 * DAY)}</b>, or you can't win.`, button('openpick', a.g.id, 'Open my pick', 'main') + `<a class="btn" href="/g/${a.g.id}">See the group</a>`, ''];
    if (a.kind === 'result') { const b = mine(a.m), won = a.m.outcome ? b.yes > 0n : b.no > 0n; return [`Result posted: ${side(a.m.outcome)}`, `${esc(a.m.q)}<br>${won ? 'You picked this side.' : 'You picked the other side.'} If it's wrong, dispute it by <b>${exact(a.m.stageAt + DAY)}</b>.`, `<a class="btn main" href="/m/${a.m.id}">Check it</a>`, a.key]; }
    if (a.kind === 'over') { const b = mine(a.m), got = winnings(a.m, b), won = a.m.status === 'settled' && got > 0n; return [a.m.status === 'cancelled' ? 'Called off' : won ? `You won ${strk(got)} STRK` : `${side(a.m.outcome)} won`, `${esc(a.m.q)}<br>${a.m.status === 'cancelled' ? 'Your stake came back.' : won ? "It's already in your account." : 'Your side lost this time.'}`, '', a.key]; }
    const p = a.p, live = p.status === 'approved';
    return [live ? 'Your pitch is live' : "Your pitch wasn't accepted", `${esc(p.q)}${p.note && !live ? `<br>${esc(p.note)}` : ''}`, live ? `<a class="btn main" href="/m/${p.marketId}">See the market</a>` : button('newpitch', '', 'Pitch again', 'main'), a.key];
  };
  return list.map(a => { const [title, body, acts, key] = row(a); return `<div class="notice"><div><p><b>${title}</b></p><p class="sm">${body}</p></div>${acts ? `<div class="acts">${acts}</div>` : ''}${key ? iconButton('seen', esc(key), 'close', 'Dismiss') : ''}</div>`; }).join('') + (home && all.length > 1 ? `<a class="more" href="/bets">${all.length - 1} more in My bets${ic('next', 16)}</a>` : '');
}

// ---- one market
const RESULT_BY = m => (m.pm ? "Posted automatically once Polymarket's result is final." : `Anyone can post it with a ${strk(DEPOSIT)} STRK deposit, and earn from it.`);
function steps(m) {
  if (m.status === 'cancelled') return '<p class="note">This market was called off, and everyone got their stake back.</p>';
  const t = now(), posted = ['proposed', 'disputed', 'settled'].includes(m.status), done = m.status === 'settled';
  const list = [
    ['Betting ends', exact(m.close), t >= m.close],
    [posted ? `Result posted: ${side(m.outcome)}` : 'The result is posted', posted ? exact(m.stageAt) : RESULT_BY(m), posted],
    [m.status === 'disputed' ? 'Disputed' : '24 hours to dispute it', m.status === 'disputed' ? 'The arbiter is deciding.' : m.status === 'proposed' ? `Until ${exact(m.stageAt + DAY)}.` : 'Anyone who bet can challenge a wrong result.', done],
    ['Winners are paid', done ? 'Winnings were sent automatically.' : 'Winnings arrive by themselves. There is nothing to collect.', done && m.paid === m.bets],
  ];
  const here = list.findIndex(x => !x[2]);
  return `<ol class="steps">${list.map(([a, b, past], i) => `<li class="${past ? 'past' : i === here ? 'here' : ''}"${i === here ? ' aria-current="step"' : ''}><b>${a}</b>${b}</li>`).join('')}</ol>`;
}
/** How YES moved with every bet. Hidden until somebody besides Privict has bet. */
function chart(m, bets) {
  let yes = 0n, no = 0n;
  const points = [];
  for (const b of bets) { if (b.yes) yes += b.amount; else no += b.amount; const p = share({ yes, no }); if (points.at(-1)?.[0] === b.at) points.at(-1)[1] = p; else points.push([b.at, p]); }
  if (points.length < 2) return '';
  const from = points[0][0], to = Math.max(points.at(-1)[0] + 1, Math.min(now(), m.close)), x = t => (((t - from) / (to - from)) * 100).toFixed(2), last = points.at(-1)[1];
  const line = points.map(([t, p], i) => (i ? `H${x(t)}V${100 - p}` : `M0 ${100 - p}`)).join('') + 'H100';
  return `<section><h2>How the odds moved</h2><div class="chart" role="img" aria-label="YES went from ${points[0][1]}% to ${last}% over ${plural(bets.length, 'bet')}"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="grid" d="M0 25H100M0 50H100M0 75H100"/><path class="area" d="${line}V100H0Z"/><path class="line" d="${line}"/></svg><i style="top:${100 - last}%"></i><b style="top:clamp(12px,${100 - last}%,calc(100% - 12px))">${last}%</b></div><p class="ends sm dim"><span>${day(from)}</span><span>${isOpen(m) ? 'Now' : day(to)}</span></p></section>`;
}
function latest(m, bets) {
  if (!bets.length) return '';
  const all = [...bets].reverse(), list = S.allBets ? all : all.slice(0, 6), house = b => S.chain && same(b.account, S.chain.config.house);
  return `<section><h2>Latest bets</h2><ul class="log">${list.map(b => `<li>${house(b) ? `<span class="face">${LOGO}</span>` : face(b.account)}<span><b>${who(b.account)}</b>${house(b) ? ' started the pool' : ''}<small>${ago(b.at)}</small></span><span class="tag ${b.yes ? 'y' : 'n'}">${side(b.yes)}</span><b class="amt">${strk(b.amount)} STRK</b></li>`).join('')}</ul>${all.length > list.length ? button('allbets', '', `Show all ${all.length} bets`, 'full') : ''}</section>`;
}
function rules(m) {
  const text = m.pm && S.rules.get(m.pm), [host, ...look] = m.s.split(':');
  const body = m.pm ? (text ? `<div class="rules${S.allRules || text.length <= 420 ? ' all' : ''}">${text.split(/\n{2,}/).map(p => `<p>${esc(p.trim())}</p>`).join('')}</div>${text.length > 420 ? button('allrules', '', S.allRules ? 'Show less' : 'Show all of it', 'more') : ''}` : text === undefined ? '<p class="dim">Loading the exact rules…</p>' : '') : look.length ? `<p>Look for: ${esc(look.join(':').trim())}</p>` : '';
  return `<section><h2>How it's decided</h2><p class="by"><span class="dim">Source</span> <b>${esc(m.pm ? m.s : host)}</b></p>${body}</section>`;
}
/** What a bet would pay if that side wins with the pool as it is now. */
const pays = (m, b, yes) => winnings({ ...m, status: 'settled', outcome: yes, bondReturned: true }, b);
export const stakeText = m => [[publicBet(m), ''], [hiddenBet(m), ' (private)']].flatMap(([b, how]) => [b.yes && `<b>${strk(b.yes)} STRK on YES</b>${how}`, b.no && `<b>${strk(b.no)} STRK on NO</b>${how}`]).filter(Boolean).join(' and ') || 'Dispute deposit';
const posters = m => [posterPart(m, true), posterPart(m, false)].reduce((a, b) => (a > b ? a : b));
/** The arbiter can't post, so they stay free to rule on a dispute. */
export const postButtons = m => (isArbiter() ? '<p class="sm dim">You rule on disputes, so someone else has to post this result.</p>' : button('post', m.id, 'It was YES', 'y', 'data-s="yes"') + button('post', m.id, 'It was NO', 'n', 'data-s="no"'));
export function state(m) {
  if (needsResult(m)) return `<b>Do you know the result?</b> Post it and earn up to ${strk(posters(m))} STRK. It's needed by ${exact(m.resolveBy)}, or everyone is refunded.`;
  if (m.status === 'settled') return `<b>${side(m.outcome)} won.</b>${(m.outcome ? m.yes : m.no) ? '' : ' Nobody picked it, so Privict keeps the pool.'}`;
  if (m.status === 'cancelled') return '<b>Called off.</b> Everyone gets their stake back.';
  if (m.status === 'disputed') return `<b>${side(m.outcome)} was disputed.</b> The arbiter decides by ${exact(m.stageAt + 7 * DAY)}.`;
  if (m.status === 'proposed') return `<b>Result posted: ${side(m.outcome)}.</b> ${now() < m.stageAt + DAY ? `It can be disputed until ${exact(m.stageAt + DAY)}. Then winners are paid.` : 'Winners are being paid.'}`;
  return `<b>Betting has ended.</b> ${m.pm ? 'The result posts by itself once it is final.' : 'Waiting for the result.'}`;
}
/** What this person can do with their bet now. Payouts normally arrive by themselves, so collecting is only a backup. */
export function betActs(m, post = true) {
  const b = mine(m), acts = [];
  if (due(publicBet(m))) acts.push(button('claim', m.id, `Collect ${strk(due(publicBet(m)))} STRK now`));
  if (due(hiddenBet(m))) { const all = hiddenDue(); acts.push(button('claimhidden', '', all.length > 1 ? `Collect all ${all.length} private payouts` : `Collect ${strk(due(hiddenBet(m)))} STRK privately`, 'main')); }
  if (post && needsResult(m)) acts.push(postButtons(m));
  if (m.status === 'proposed' && now() < m.stageAt + DAY && b.yes + b.no) acts.push(button('dispute', m.id, 'Dispute this result'));
  return acts.join('');
}
function myBet(m) {
  const b = mine(m), acts = betActs(m, false);
  if (!hasStake(m) && !b.due) return '';
  const lines = isOver(m) ? [outcomeText(m)] : [true, false].filter(y => (y ? b.yes : b.no)).map(y => `If ${side(y)} wins, you get about <b>${strk(pays(m, b, y))} STRK</b>.`);
  return `<div class="box mybet"><p>You have ${stakeText(m)}.</p>${lines.map(x => `<p>${x}</p>`).join('')}${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;
}
export function marketHTML(m) {
  const back = `<div class="crumb"><a class="back" href="/">${ic('back', 18)}Markets</a>${m ? iconButton('share', `/m/${m.id}`, 'share', 'Share this market') : ''}</div>`;
  if (!m) return `${back}${S.ready ? empty('Market not found', 'This link may be from an older version of Privict.', '<a class="btn main" href="/">See open markets</a>') : skeleton(1)}`;
  const bets = S.history.get(m.id)?.list || [], fact = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`, event = m.e && !/_{2,}|\.{3}|…/.test(m.e) && m.e.replace(/\W/g, '') !== m.q.replace(/\W/g, '') ? `<p class="dim">${esc(m.e)}</p>` : '';
  const more = S.markets.filter(x => x.id !== m.id && isOpen(x) && x.c === m.c).sort(byPool).slice(0, 2);
  return `${back}<div class="page"><div class="mh">${tile(m, 'big')}<p><b>${m.c}</b><span>${isOpen(m) ? `Ends ${until(m.close)}` : `Ended ${day(m.close)}`}</span></p></div><div><h1 class="q">${esc(m.q)}</h1>${event}</div>${split(m)}
    ${isOpen(m) ? '' : `<div class="box"><p>${state(m)}</p>${needsResult(m) ? `<div class="acts">${postButtons(m)}</div>` : ''}</div>`}${myBet(m)}
    <dl class="facts">${fact('Pool', `${strk(pot(m))} STRK`)}${fact('People', people(m))}${fact('Betting ends', exact(m.close))}${hasCreator(m) ? fact('Pitched by', `${who(m.creator)}${m.creatorBet ? '<small>Has bet on this</small>' : ''}`) : ''}</dl>
    ${chart(m, bets)}${rules(m)}<section><h2>What happens next</h2>${steps(m)}</section>${latest(m, bets)}
    ${isOpen(m) ? `<div class="invite">${ic('groups', 26)}<div><h3>Bet on this with friends</h3><p class="sm dim">Same stake each, picks stay sealed, and it settles by itself.</p></div>${button('friends', m.id, 'Start a group')}</div>` : ''}
    ${more.length ? `<section><h2>More in ${m.c}</h2><div class="cards">${more.map(card).join('')}</div></section>` : ''}</div>
    ${isOpen(m) ? `<div class="betbar" id="betbar">${[true, false].map(y => button('bet', m.id, `${ic('check')}${side(y)} ${y ? pct(m) : 100 - pct(m)}%`, `${y ? 'y' : 'n'} on`, `data-s="${y ? 'yes' : 'no'}" aria-pressed="false"`)).join('')}<button class="icon" id="betslip" data-a="slip" hidden></button></div>` : ''}`;
}

// ---- the bet slip
export const CHIPS = [1, 5, 10, 25, 50], QUIET = [1, 2, 10];
const stakeOf = b => BigInt(b.amount || 0) * STRK;
export function quoteHTML() {
  const [{ id, yes, ...b }] = slipBets(), m = find(id), stake = stakeOf(b);
  if (S.soon) return '<p class="note">Privict is being upgraded. Betting opens again in a few minutes.</p>';
  if (!stake) return '<p class="dim">Enter how much to stake.</p>';
  const get = payout(m, yes, stake), after = share(m, yes, stake), other = yes ? m.no : m.yes;
  if (!other) return `<p class="note">Nobody has backed ${side(!yes)} yet. If that doesn't change, you get your stake back if you're right, and lose it if you're wrong.</p>`;
  return `<div class="pay"><span>If ${side(yes)} wins you get about</span><b>${strk(get)} <small>STRK</small></b><em>${get > stake ? `+${strk(get - stake)}` : 'your stake back'}</em></div><p class="sm dim">Your bet moves ${side(yes)} to ${yes ? after : 100 - after}%. The payout changes until betting ends.</p>`;
}
/** The same in one line, for a slip with several bets. */
export function rowQuote(b) {
  const m = find(b.id), stake = stakeOf(b);
  return !stake ? 'Enter a stake.' : (b.yes ? m.no : m.yes) ? `If ${side(b.yes)} wins you get about <b>${strk(payout(m, b.yes, stake))} STRK</b>` : `Nobody is on ${side(!b.yes)} yet, so you'd just get your stake back`;
}
/** What several bets pay together if every one of them is right. */
export const allRight = () => { const list = slipBets(); return `<span>If ${list.length === 2 ? 'both' : `all ${list.length}`} are right</span><b>about ${strk(list.reduce((sum, b) => sum + payout(find(b.id), b.yes, stakeOf(b)), 0n))} STRK</b>`; };
export function slipLabel() {
  const list = slipBets(), [{ yes, amount }] = list;
  return S.soon ? 'Opens soon' : list.length > 1 ? `Place ${list.length} ${quietly() ? 'private ' : ''}bets for ${strk(slipTotal())} STRK` : `Bet ${amount || 0} STRK on ${side(yes)}${quietly() ? ' privately' : ''}`;
}
const chips = (label = '') => { const list = slipBets(), n = list.every(b => b.amount === list[0].amount) ? list[0].amount : 0; return (quietly() ? QUIET : CHIPS).map(x => button('stake', x, quietly() && !label ? `${x} STRK` : x, x === n ? 'on' : '', `type="button" aria-label="${x} STRK${label}"`)).join(''); };
const sides = b => { const p = pct(find(b.id)); return [true, false].map(y => `<button type="button" class="${y ? 'y' : 'n'}${y === b.yes ? ' on' : ''}" data-a="side" data-id="${b.id}" data-s="${y ? 'yes' : 'no'}" aria-pressed="${y === b.yes}">${side(y)} <b>${y ? p : 100 - p}%</b></button>`).join(''); };
/** Where a stake is typed. Private ones come in set sizes, so those only step up and down. */
const amountBox = (b, id, unit = '') => `<div class="amount"><button type="button" class="icon" data-a="less" data-id="${b.id}" aria-label="Less">${ic('minus')}</button><label><input id="${id}" data-bet="${b.id}" inputmode="numeric" autocomplete="off" value="${b.amount || ''}" maxlength="5" aria-label="Stake in STRK" ${quietly() ? 'readonly' : ''}>${unit}</label><button type="button" class="icon" data-a="more" data-id="${b.id}" aria-label="More">${ic('plus')}</button></div>`;
const cloak = () => (hasPrivacy() && !builtIn() ? `<button type="button" class="cloak" role="switch" aria-checked="${quietly()}" data-a="hide" data-id="">${ic(quietly() ? 'shut' : 'eye', 24)}<span><b>Bet privately</b><small>${quietly() ? `Your wallet address won't show. This uses your private balance and costs ${S.privacyFee ? `${strk(S.privacyFee)} STRK` : 'a fee'} plus network costs, now and when you collect.` : `Keep your wallet address off ${slipBets().length > 1 ? 'these bets' : 'this bet'}.`}</small></span><i></i></button>` : '');
/** How to add another bet. On phones the slip is in front of the markets, so there it has to make way first. */
const addMore = () => (S.slip.length >= FULL ? '' : !wide.matches ? button('lower', '', `${ic('plus')}Add another bet`, 'more add', 'type="button"') : `<p class="sm dim">Pick YES or NO on ${S.slip.length ? 'more' : 'other'} markets to ${S.slip.length ? 'add them here' : `bet on several at once, up to ${FULL}`}.</p>`);
const have = () => (S.me && S.balance !== null && !quietly() ? `You have ${strk(spendable())} STRK. ` : '');
export function slipHTML() {
  const list = slipBets(), [b] = list;
  if (!b) return `<h2>Bet slip</h2><p class="dim">${S.ready ? 'No open markets right now.' : 'Loading markets…'}</p>`;
  if (list.length > 1) return manyHTML(list);
  const m = find(b.id), money = quietly() ? `<div class="chips three">${chips()}</div>` : `${amountBox(b, 'amt', '<span>STRK</span>')}<div class="chips">${chips()}</div>`;
  return `<form data-f="bet" class="slip"><div class="slip-h">${tile(m)}<h3 class="q">${esc(m.q)}</h3>${!wide.matches ? closer : S.slip.length ? iconButton('drop', b.id, 'close', 'Take this bet out', 'type="button"') : ''}</div>${m.creatorBet ? '<p class="sm note">The person who pitched this has bet on it.</p>' : ''}<div class="two pick">${sides(b)}</div>${money}<div id="quote" aria-live="polite">${quoteHTML()}</div>${cloak()}<button class="main full" id="go" ${S.soon ? 'disabled' : ''}>${slipLabel()}</button>${addMore()}<p class="sm dim">${have()}Bets can't be taken back.</p></form>`;
}
/** A slip with several bets, each with its own side and stake. */
function manyHTML(list) {
  const row = b => { const m = find(b.id); return `<li><div class="row-h">${tile(m, 'small')}<h3 class="q">${esc(m.q)}</h3>${iconButton('drop', b.id, 'close', 'Take this bet out', 'type="button"')}</div><div class="row-b"><div class="pick">${sides(b)}</div>${amountBox(b, `amt-${b.id}`)}</div><p class="sm dim" id="quote-${b.id}">${rowQuote(b)}</p>${m.creatorBet ? '<p class="sm dim">The person who pitched this has bet on it.</p>' : ''}</li>`; };
  return `<form data-f="bet" class="slip many"><div class="slip-t"><h2>Bet slip</h2><span class="count">${list.length}</span>${button('empty', '', 'Remove all', 'more', 'type="button"')}${wide.matches ? '' : closer}</div>
    <div class="each"><span>Stake on each</span><div class="chips${quietly() ? ' three' : ''}">${chips(' on each bet')}</div></div><ul class="rows">${list.map(row).join('')}</ul>${addMore()}${cloak()}<p class="sm dim">${have()}Each bet wins or loses by itself. Bets can't be taken back.</p>
    <div class="slip-f"><p id="total">${allRight()}</p><p class="err" role="alert"></p><button class="main full" id="go" ${S.soon ? 'disabled' : ''}>${slipLabel()}</button></div></form>`;
}
/** On phones, what is in the slip waits in a bar while somebody looks for more. */
export const miniBarHTML = () => `${ic('bets', 26)}<i>${S.slip.length}</i><span class="vh">Open your bet slip</span>`;
export const barHTML = () => { const n = S.slip.length; return n ? `<button data-a="slip" data-id=""><i>${n}</i><span><b>Bet slip</b><small>${n === 1 ? 'Tap YES or NO to add more' : `${strk(slipTotal())} STRK on ${n} bets`}</small></span>${ic('open', 22)}</button>` : ''; };
/** What a bet pays, with its own stake already in the pool. */
const paysNow = (m, yes, stake) => payout({ ...m, yes: m.yes - (yes ? stake : 0n), no: m.no - (yes ? 0n : stake) }, yes, stake);
const seeIt = hash => `<p class="sm"><a href="${esc(S.chain.config.explorer)}/tx/${esc(hash)}" target="_blank" rel="noopener">See it on Starknet</a></p>`;
/** Shown after betting, like the stub you would get at a counter. `list` holds [market, yes, stake] for each bet. */
export function ticketHTML(list, hash, quiet) {
  const [[m, yes, stake]] = list, n = list.length, total = list.reduce((sum, b) => sum + b[2], 0n), pay = list.reduce((sum, b) => sum + paysNow(...b), 0n), fact = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`, where = quiet ? ' at your private betting address' : '';
  if (n === 1) return `<div class="st">${closer}<h2>${quiet ? 'Private bet successful' : 'Bet successful'}</h2><div class="ticket"><div class="t-h">${LOGO}<span class="tag ${yes ? 'y' : 'n'}">${side(yes)}</span></div><h3 class="q">${esc(m.q)}</h3><dl>${fact('Stake', `${strk(stake)} STRK`)}${fact('Pays about', `${strk(pay)} STRK`)}${fact('Ends', day(m.close))}</dl></div><p class="sm dim">If ${side(yes)} wins, your winnings arrive by themselves${where}.</p><div class="two">${button('share', `/m/${m.id}`, `${ic('share')}Share`)}<button class="main" data-a="shut">Done</button></div>${seeIt(hash)}</div>`;
  return `<div class="st">${closer}<h2>${n} ${quiet ? 'private ' : ''}bets successful</h2><div class="ticket"><div class="t-h">${LOGO}<span class="tag">${n} bets</span></div><ul>${list.map(([x, y, s]) => `<li><span class="tag">${side(y)}</span><b class="q">${esc(x.q)}</b><span>${strk(s)} STRK</span></li>`).join('')}</ul><dl>${fact('Stake', `${strk(total)} STRK`)}${fact('If all are right', `${strk(pay)} STRK`)}${fact('First ends', day(Math.min(...list.map(b => b[0].close))))}</dl></div><p class="sm dim">Whatever you win arrives by itself${where}.</p><div class="two"><a class="btn" href="/bets">See my bets</a><button class="main" data-a="shut">Done</button></div>${seeIt(hash)}</div>`;
}

// ---- my bets
export function outcomeText(m) {
  const b = mine(m), got = winnings(m, b), staked = b.yes + b.no, wait = b.due ? ' Your payout is on its way.' : '';
  if (m.status === 'cancelled') return `<b>Called off.</b> Your ${strk(staked)} STRK came back.${wait}`;
  return got ? `<b class="good">Won.</b> You got ${strk(got)} STRK.${wait}` : `<b>Lost.</b> ${side(m.outcome)} won.`;
}
function betCard(m) {
  const b = mine(m), over = isOver(m), got = winnings(m, b), net = got - b.yes - b.no, acts = betActs(m), one = !b.yes !== !b.no;
  const right = over ? (m.status === 'cancelled' ? '<b>0</b><small>refunded</small>' : `<b class="${net > 0n ? 'good' : ''}">${net > 0n ? '+' : ''}${strk(net)}</b><small>STRK</small>`) : one ? `<b>${strk(pays(m, b, !!b.yes))}</b><small>if ${side(!!b.yes)} wins</small>` : '';
  return `<article class="bet">${tile(m)}<div>${q(m)}<p class="sm">${stakeText(m)}</p><p class="sm dim">${isOpen(m) ? `Ends ${until(m.close)}` : over ? outcomeText(m) : state(m)}</p></div><p class="right">${right}</p>${acts ? `<div class="acts">${acts}</div>` : ''}</article>`;
}
/** Balance and how things are going. Sits in the left column on wide screens. */
export function accountHTML() {
  if (!S.me) return `<div class="panel">${startHTML()}</div>`;
  const r = record(), stat = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
  return `<div class="panel acct"><p class="dim sm">Balance</p><p class="huge">${S.balance === null ? '…' : strk(spendable())} <small>test STRK</small></p><dl>${stat('In play', strk(r.inPlay))}${stat('Won', `${r.won}<span class="dim"> of ${r.won + r.lost}</span>`)}${stat('Profit', `<span class="${r.net > 0n ? 'good' : ''}">${r.net > 0n ? '+' : ''}${strk(r.net)}</span>`)}</dl></div>`;
}
const signIn = what => empty(what, 'Open a free account in seconds. No app, email or wallet needed.', `<div class="acts">${button('open', '', 'Open an account', 'main')}${button('wallet', '', 'Sign in')}</div>`);
export function betsHTML() {
  if (!S.me) return signIn('Your bets will be here');
  const all = myMarkets(), open = all.filter(m => !isOver(m)), over = all.filter(isOver), list = S.mine === 'open' ? open : over;
  const old = S.owed.list.map((o, i) => `<div class="notice"><div><p>You have <b>${strk(o.total)} STRK</b> to collect from ${o.ids.length === 1 ? 'a bet' : `${o.ids.length} bets`} on an earlier version of Privict.</p></div><div class="acts">${button('claimold', i, `Collect ${strk(o.total)} STRK${o.quiet ? ' privately' : ''}`, 'main')}</div></div>`).join('');
  const loose = S.secret?.loose ? `<div class="notice"><div><p>You have <b>${strk(S.secret.loose)} STRK</b> at your private betting address.</p></div><div class="acts">${button('sweep', '', 'Move to private balance', 'main')}</div></div>` : '';
  const tabs = `<div class="seg" role="group" aria-label="Show">${[['open', `Open (${open.length})`], ['over', `Finished (${over.length})`]].map(([k, v]) => button('mine', k, v, '', `aria-pressed="${S.mine === k}"`)).join('')}</div>`;
  const none = S.mine === 'open' ? empty('No open bets', 'Pick YES or NO on something you have a feeling about.', '<a class="btn main" href="/">See markets</a>') : empty('Nothing finished yet', 'Your results will show here.');
  return `${old}${loose}${tabs}<div class="bets">${list.map(betCard).join('') || none}</div>${!S.secret && hasPrivacy() && !builtIn() ? `<p class="sm dim">Bet privately before? ${button('findhidden', '', 'Show private bets', 'link')}</p>` : ''}`;
}

// ---- pitches
export function pitchCard(p, whole = false) {
  const open = p.status === 'voting' && now() < p.voteBy, passed = p.votes >= S.target, voted = S.votes[p.id - 1], own = you(p.author), live = p.marketId && find(p.marketId);
  const label = p.status === 'approved' ? 'Live now' : p.status === 'rejected' ? 'Not accepted' : passed ? 'Being reviewed' : open ? `Voting ends ${until(p.voteBy)}` : 'Not enough votes';
  const earned = own && live && live.status === 'settled' && hasCreator(live) ? `<p class="sm">You earned <b>${strk(creatorPart(live))} STRK</b> from it.</p>` : '';
  const title = whole ? `<h1 class="q">${esc(p.q)}</h1>` : `<h3 class="q"><a href="${live ? `/m/${live.id}` : `/p/${p.id}`}">${esc(p.q)}</a></h3>`;
  const vote = `<div class="vote">${open ? `<button data-a="vote" data-id="${p.id}" class="${voted ? 'on' : ''}" aria-pressed="${!!voted}" aria-label="${voted ? 'Remove your vote' : 'Vote for this'}">${ic('up')}<b>${p.votes}</b></button>` : `<span>${p.status === 'approved' ? ic('check') : ''}<b>${p.votes}</b></span>`}<small>of ${S.target}</small></div>`;
  return `<article class="pitch">${vote}<div>${title}<p class="meta"><span>${cleanCat(p.c)}</span><span>${own ? 'Your pitch' : `By ${short(p.author)}`}</span><span>${label}</span></p>${whole ? `<dl class="facts"><div><dt>Decided by</dt><dd>${esc(p.s)}</dd></div><div><dt>Betting would end</dt><dd>${exact(p.close)}</dd></div></dl>` : ''}${p.note && p.status === 'rejected' ? `<p class="note sm">${esc(p.note)}</p>` : ''}${earned}<div class="acts">${live ? `<a class="btn main" href="/m/${live.id}">See the market</a>` : ''}${open ? button('share', `/p/${p.id}`, `${ic('share')}Ask friends to vote`) : ''}</div></div></article>`;
}
const visible = p => !BLOCKED.test(p.q) && (p.status !== 'rejected' || you(p.author));
export function pitchesHTML() {
  const list = S.pitches.filter(visible).sort((a, b) => (b.status === 'voting') - (a.status === 'voting') || b.votes - a.votes || b.id - a.id);
  return list.map(p => pitchCard(p)).join('') || empty('No pitches yet', "Got a question people would bet on? Yours can be the first.", button('newpitch', '', 'Pitch a market', 'main'));
}
export function pitchHTML(p) {
  const back = `<div class="crumb"><a class="back" href="/pitch">${ic('back', 18)}Pitches</a>${p ? iconButton('share', `/p/${p.id}`, 'share', 'Share this pitch') : ''}</div>`;
  return back + (p && visible(p) ? pitchCard(p, true) : S.ready ? empty('Pitch not found', 'It may have been removed.', '<a class="btn main" href="/pitch">See all pitches</a>') : skeleton(1));
}

// ---- groups
const SEAL = `<span class="seal" role="img" aria-label="Sealed pick">${ic('seal', 40)}</span>`;
const openMark = yes => `<span class="tag ${yes ? 'y' : 'n'}">${side(yes)}</span>`;
export const invites = () => store.read('privict-invites', {});
/** The link holds the key to join, so only people it was sent to can get in. */
export const inviteLink = id => link(`/g/${id}${invites()[id] ? `-${invites()[id]}` : ''}`);
export const gavels = () => store.read('privict-judge-links', {});
/** Whoever says yes from this one is the judge. It has the invite code in it too, so they can read everyone's name. */
export const judgeLink = id => link(`/g/${id}-${invites()[id]}-${gavels()[id]}`);
function groupState(g) {
  const ends = groupEnds(g), m = g.marketId && find(g.marketId);
  if (g.status === 'refunded') return '<b>Refunded.</b> Everyone gets their stake back.';
  if (g.status === 'judged') { const wins = g.outcome ? g.openedYes : g.opened - g.openedYes; return `<b>${side(g.outcome)} won.</b> ${g.paid ? (wins ? 'Winners have been paid.' : 'Nobody picked it, so everyone got their stake back.') : `${g.opened < g.members ? `${g.members - g.opened} of ${plural(g.members, 'pick')} still sealed. ` : ''}Payouts by ${exact(groupPaidAt(g))}, or sooner once every pick is open.`}`; }
  if (now() < ends) return `Betting ends <b>${exact(ends)}</b>.${needsJudge(g) ? ' There is no judge yet.' : ''}`;
  if (m) return `<b>Betting has ended.</b> The market decides${m.status === 'proposed' ? `. Its result was posted: ${side(m.outcome)}` : ''}.`;
  if (now() > g.judgeBy) return '<b>There was no result in time.</b> Everyone is being refunded.';
  if (!hasJudge(g)) return `<b>Betting has ended, but there is no judge yet.</b> Without a result by ${exact(g.judgeBy)}, everyone gets their stake back.`;
  return `<b>Betting has ended.</b> ${you(g.judge) ? 'What happened? You have' : `${g.names?.[g.judge] ? esc(g.names[g.judge]) : 'The judge'} has`} until ${exact(g.judgeBy)} to enter the result.`;
}
const myPick = g => { const m = g.me, saved = savedPick(m.sealed); return !m.joined ? (you(g.judge) ? `You're the judge.${g.status === 'open' && now() < g.close ? ' Come back when betting ends, and say what happened.' : ''}` : '') : m.opened ? `You picked <b>${side(m.pick)}</b>.` : saved ? `You picked <b>${side(saved[0])}</b>. ${builtIn() ? 'Nobody in the group can see it yet.' : 'Only this device knows.'}` : builtIn() ? 'Your pick is sealed.' : 'Your pick is sealed on another device.'; };
function groupActs(g) {
  const acts = [], t = now();
  if (canOpen(g)) acts.push(button('openpick', g.id, 'Open my pick', 'main'));
  if (g.claimable && !g.paid) acts.push(button('gclaim', g.id, `Collect ${strk(g.claimable)} STRK now`));
  if (canRule(g)) acts.push(button('judge', g.id, 'It was YES', 'y', 'data-s="yes"'), button('judge', g.id, 'It was NO', 'n', 'data-s="no"'));
  if (g.status === 'judged' && !g.marketId && g.me.joined && !g.me.disputed && t < g.judgedAt + DAY) acts.push(button('gdispute', g.id, 'Dispute the judge'));
  return acts.join('');
}
export function groupCard(g) {
  const live = g.status === 'open' && now() < groupEnds(g);
  return `<article class="gc"><div class="gc-h"><b>${esc(g.name)}</b><span class="dim sm">${plural(g.members, 'person', 'people')}</span></div><h3 class="q"><a href="/g/${g.id}">${esc(groupQ(g))}</a></h3><div class="seats">${(g.secret ? SEAL : '').repeat(Math.min(g.members, 8))}${g.secret ? '' : `<span class="dim sm">Open picks: ${g.openedYes} YES, ${g.opened - g.openedYes} NO</span>`}</div><p class="sm"><b>${strk(g.stake * BigInt(g.members))} STRK pot</b>, ${strk(g.stake)} each. ${myPick(g)}</p><p class="sm dim">${groupState(g)}</p>${groupActs(g) || live ? `<div class="acts">${groupActs(g)}${live && g.me.joined ? button('share', inviteLink(g.id), `${ic('share')}Invite friends`, 'main') : ''}</div>` : ''}</article>`;
}
export const groupsHTML = () => (!S.me ? signIn('Your group bets will be here') : S.groups.map(groupCard).join('') || empty('No group bets yet', 'Pick a market or ask your own question, then send your friends a link. Everyone stakes the same.', button('newgroup', '', 'New group bet', 'main')));
export const nameField = (id, value) => `<label>Your name<input id="${id}" maxlength="20" autocomplete="nickname" value="${esc(value)}" placeholder="What your friends call you"></label><p class="sm dim">Only people with the invite link can see it.</p>`;
export const nameSheet = value => `<form class="st" data-f="name">${closer}<h2>Your name in this group</h2>${nameField('n-name', value)}<p class="err" role="alert"></p><button class="main full">Save</button></form>`;
/** Someone in a group, by the name they chose, or else by their address. Two people with the same name show theirs too. */
function member(g, account) {
  const name = g.names?.[account], same = name && Object.values(g.names).filter(n => n.toLowerCase() === name.toLowerCase()).length > 1;
  return !name ? (you(account) ? 'You' : short(account)) : `${esc(name)}${you(account) ? ' (you)' : same ? ` (${short(account)})` : ''}`;
}
/** For whoever started a group with its own question, until somebody has said yes. */
const findJudge = g => { const own = invites()[g.id] && gavels()[g.id]; return `<div class="box ask"><h2>Choose your judge</h2><p class="sm dim">Send ${own ? 'this link' : 'a link'} to someone you all trust, who isn't betting. They tap once to say yes, and enter the result after betting ends.</p><div class="acts">${own ? button('share', judgeLink(g.id), `${ic('share')}Send to your judge`, 'main') + button('copy', judgeLink(g.id), `${ic('copy')}Copy`) : button('newgavel', g.id, 'Make a link for them', 'main')}</div></div>`; };
/** For whoever opened the judge's link. */
const beJudge = (g, live) => `<form class="box join" data-f="bejudge"><h2>Will you be the judge?</h2><p>You don't bet, and it's free. ${live ? `Betting ends <b>${exact(g.close)}</b>. Then you come back and say if the answer is YES or NO.` : 'Betting has ended, so you can say if the answer is YES or NO right away.'}</p>${S.named ? nameField('j-name', S.called ?? usualName()) : ''}<p class="err" role="alert"></p><button class="main full">Be the judge</button>${S.me ? '' : `<p class="sm dim">New here? This also makes your free account.${canPasskey() ? ' You open it with your fingerprint, face or screen lock.' : ''} For people aged 18 and over.</p>${button('signin', '', 'I already have an account', 'more', 'type="button"')}`}</form>`;
/** One group. Opened from an invite link, it's also where you join. */
export function groupHTML() {
  const g = S.group, back = `<div class="crumb"><a class="back" href="/groups">${ic('back', 18)}Groups</a>${g?.me?.joined && g.status === 'open' ? iconButton('share', inviteLink(g.id), 'share', 'Share the invite') : ''}</div>`;
  if (!g) return back + skeleton(1);
  if (g.missing) return back + empty('Group not found', 'This link may be from an older version of Privict.', '<a class="btn main" href="/">See markets</a>');
  const ends = groupEnds(g), live = g.status === 'open' && now() < ends, m = g.marketId && find(g.marketId), code = invites()[g.id] || S.code, free = BigInt(g.inviteKey) === 0n, fact = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`, banned = BLOCKED.test(groupQ(g));
  const seats = `<ul class="seatlist">${(g.seats || []).map(s => { const won = g.status === 'judged' && s.opened && s.pick === g.outcome; return `<li class="${won ? 'won' : ''}">${face(s.account, 36)}<span><b>${member(g, s.account)}</b><small>${s.opened ? (won ? 'Right' : g.status === 'judged' ? 'Wrong' : 'Pick open') : 'Pick sealed'}</small>${you(s.account) && S.named && code ? button('rename', '', g.names?.[s.account] ? 'Change your name' : 'Add your name', 'more') : ''}</span>${s.opened ? openMark(s.pick) : SEAL}</li>`; }).join('')}</ul>`;
  const named = g.names?.[g.creator] && !you(g.creator) ? `<b>${esc(g.names[g.creator])}</b>` : '', asked = S.gavel && needsJudge(g) && !g.wrongLink && !g.me.joined && !banned;
  let act = '';
  if (asked) act = beJudge(g, live);
  else if (live && !g.me.joined && !you(g.judge)) {
    act = banned ? '<div class="box"><p class="err">This question breaks the rules on harm or private lives, so it can\'t be joined here.</p></div>'
      : !code && !free ? '<div class="box"><p><b>Got an invite?</b> Only people with the invite link can join. Ask someone in the group to send it to you.</p></div>'
        : g.members >= 50 ? '<div class="box"><p>This group is full.</p></div>'
          : `<form class="box join" data-f="join"><h2>What's your pick?</h2><div class="two pick">${[true, false].map(y => `<button type="button" class="${y ? 'y' : 'n'}${S.pick === y ? ' on' : ''}" data-a="gpick" data-id="" data-s="${y ? 'yes' : 'no'}" aria-pressed="${S.pick === y}">${side(y)}${m ? ` <b>${y ? pct(m) : 100 - pct(m)}%</b>` : ''}</button>`).join('')}</div>${S.named && code ? nameField('j-name', S.called ?? usualName()) : ''}<p class="sm dim">${S.gavel && g.byLink && hasJudge(g) ? 'This group already has a judge, but you can still bet. ' : ''}Everyone puts in ${strk(g.stake)} STRK, and whoever is right shares the pot. ${m ? '' : hasJudge(g) ? `${g.names?.[g.judge] ? esc(g.names[g.judge]) : 'The judge'} decides the result. ` : "If nobody agrees to be the judge, everyone gets their stake back. "}${!g.secret ? 'Everyone in the group can see picks.' : `Nobody in the group can see your pick until betting ends. ${S.me && !builtIn() ? "You'll open it then." : 'Then it opens by itself.'}`}</p><p class="err" role="alert"></p><button class="main full" ${S.pick === null ? 'disabled' : ''}>${S.pick === null ? 'Pick YES or NO' : `Join for ${strk(g.stake)} STRK`}</button>${S.me ? '' : '<p class="sm dim">New here? You choose how much to add, and your account is made with it. No app, email or wallet needed.</p>'}</form>`;
  } else if (live && g.me.joined && !code && !free) act = '<div class="box"><p><b>Want to invite more friends?</b> Open this group\'s invite link here once. You can then share it from this device too.</p></div>';
  else if (live && g.me.joined) act = `<div class="box share">${S.qr || ''}<div class="st"><h2>Invite your friends</h2><p class="sm dim">Send the link, or let them scan the code. Anyone who has it can join, and they don't need a wallet.</p><div class="acts">${button('share', inviteLink(g.id), `${ic('share')}Share link`, 'main')}${button('copy', inviteLink(g.id), `${ic('copy')}Copy`)}</div></div></div>`;
  if (needsJudge(g) && you(g.creator)) act = findJudge(g) + act;
  if (g.wrongLink && !g.me.joined) act = `<div class="box"><p><b>This judge's link doesn't work.</b> Ask ${named || 'whoever sent it'} for a new one.${live ? ' You can also bet instead.' : ''}</p></div>${act}`;
  const invited = live && !g.me.joined && !you(g.judge) && (code || free), quit = you(g.judge) && g.byLink && g.status === 'open' && now() <= g.judgeBy;
  return `${back}<div class="page"><div><p class="dim">${asked ? `${named ? `${named} asked you` : "You've been asked"} to judge a bet in <b>${esc(g.name)}</b>` : invited ? `You're invited to <b>${esc(g.name)}</b>${named ? `, started by ${named}` : ''}` : esc(g.name)}</p><h1 class="q">${esc(groupQ(g))}</h1></div>${asked ? '' : `<div class="box"><p>${groupState(g)}</p>${myPick(g) ? `<p>${myPick(g)}</p>` : ''}${groupActs(g) ? `<div class="acts">${groupActs(g)}</div>` : ''}${g.me.joined && !g.me.opened && savedPick(g.me.sealed) && g.status === 'open' && !builtIn() ? button('backup', g.id, 'Back up my pick', 'more') : ''}${quit ? `<div class="acts links">${S.named && code ? button('rename', '', g.names?.[S.me] ? 'Change your name' : 'Add your name', 'more') : ''}${button('stepdown', g.id, "I can't be the judge", 'more')}</div>` : ''}</div>`}${act}
    <dl class="facts">${fact('Pot', `${strk(g.stake * BigInt(g.members))} STRK`)}${fact('Each person', `${strk(g.stake)} STRK`)}${fact('Decided by', m ? `<a href="/m/${m.id}">The public market</a>` : !hasJudge(g) ? 'No judge yet' : member(g, g.judge))}</dl><section><h2>${plural(g.members, 'person', 'people')} in</h2>${seats}</section></div>`;
}

/** An account that only this browser knows is gone if the browser is cleared, so this says so at the right moment. */
const saveIt = () => (builtIn() && !S.wallet.account.kept ? `<div class="note"><p><b>Save your account</b></p><p class="sm">It's only in this browser for now. A code lets you open it anywhere.</p>${button('code', '', 'Get my recovery code')}</div>` : '');
/** Shown after somebody says yes to being the judge. */
export const judgingHTML = g => `<div class="st">${closer}<h2>You're the judge</h2><div class="ticket"><div class="t-h">${LOGO}<span class="tag">Judge</span></div><h3 class="q">${esc(g.q)}</h3><dl><div><dt>Betting</dt><dd>${plural(g.members, 'person', 'people')}</dd></div><div><dt>In the pot now</dt><dd>${strk(g.stake * BigInt(g.members))} STRK</dd></div><div><dt>Answer by</dt><dd>${day(g.judgeBy)}</dd></div></dl></div><p>${now() < g.close ? `Betting ends <b>${exact(g.close)}</b>. Come back after that and say what happened.` : 'Betting has ended, so you can say what happened right away.'} You'll find this under Groups.</p>${saveIt()}<button class="main full" data-a="shut">Done</button></div>`;
/** Shown after joining a group, like the ticket after a bet. */
export const joinedHTML = (g, pick, hash) => `<div class="st">${closer}<h2>You're in</h2><div class="ticket"><div class="t-h">${LOGO}<span class="tag ${pick ? 'y' : 'n'}">${side(pick)}</span></div><h3 class="q">${esc(groupQ(g))}</h3><dl><div><dt>You put in</dt><dd>${strk(g.stake)} STRK</dd></div><div><dt>In the pot now</dt><dd>${strk(g.stake * BigInt(g.members))} STRK</dd></div><div><dt>Ends</dt><dd>${day(groupEnds(g))}</dd></div></dl></div>
  <p class="sm dim">${!g.secret ? '' : builtIn() ? 'Nobody in the group can see your pick until betting ends. Then it opens by itself. ' : 'Nobody can see your pick. Come back when betting ends to open it, or it can\'t win. '}If you're right, your winnings arrive by themselves.</p>
  ${saveIt()}
  <div class="two">${button('share', inviteLink(g.id), `${ic('share')}Invite friends`)}<button class="main" data-a="shut">Done</button></div><p class="sm"><a href="${esc(S.chain.config.explorer)}/tx/${esc(hash)}" target="_blank" rel="noopener">See it on Starknet</a></p></div>`;

// ---- beside the page
const howto = (title, list) => `<div class="panel how"><h2>${title}</h2><ol>${list.map(([a, b]) => `<li><b>${a}</b><span>${b}</span></li>`).join('')}</ol></div>`;
export function besideHTML() {
  // Phones show the slip in a sheet instead, and there must only be one.
  if (['markets', 'market'].includes(S.page)) return wide.matches ? `<div class="panel" data-rail="slip">${slipHTML()}</div>` : '';
  if (['pitch', 'onepitch'].includes(S.page)) return howto('How pitching works', [['Ask a question', 'It needs a date and a website that will show the answer.'], [`Get ${plural(S.target, 'vote')}`, 'Your own vote counts. Share the link to get the rest.'], ['It gets reviewed', 'Clear questions go live. The rest are turned down, with a reason.'], ['You earn 1% of the pool', 'Paid by itself when the market settles.']]);
  if (['groups', 'group'].includes(S.page)) return howto('How group bets work', [['Pick a market, or ask your own question', 'Everyone in the group stakes the same.'], ['Send the link', "Anyone who has it can join, up to 50 people. They don't need a wallet."], ['Picks stay sealed', 'Nobody in the group sees who picked what until betting ends.'], ['Winners split the pot', 'The market decides, or a judge you choose. Payouts are automatic, and there is no fee.']]);
  if (S.page === 'bets') return howto('Getting paid', [['The result is posted', 'Most post by themselves soon after the answer is known.'], ['24 hours to dispute it', 'If a result is wrong, you can challenge it.'], ['Winnings arrive', "They're sent to your account. There's nothing to collect."]]);
  return '';
}
/** A short list of what this person has running, or what ends next. */
export function leftListHTML() {
  const open = record().open.slice(0, 4), list = open.length ? open : S.markets.filter(isOpen).sort((a, b) => a.close - b.close).slice(0, 5);
  if (!list.length) return '';
  return `<div class="panel mini"><h2>${open.length ? 'Your open bets' : 'Ending next'}</h2>${list.map(m => `<a href="/m/${m.id}">${tile(m, 'small')}<span><b class="q">${esc(m.q)}</b><small>${open.length ? stakeText(m).replace(/<\/?b>/g, '') : `Ends ${until(m.close)}`}</small></span></a>`).join('')}${open.length ? '<a class="all" href="/bets">See all your bets</a>' : ''}</div>`;
}
