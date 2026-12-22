// The admin page. Only loaded for the people who run Privict. The contracts check every action again.
import { DAY, STRK, same, tx } from './starknet.js';
import { searchQuery, suggest } from './match.js';
import { site } from './pitch.js';
import { BLOCKED, S, aiOn, cleanCat, day, esc, exact, find, isArbiter, isInvited, isOpen, isOwner, needsMe, needsResult, now, pot, side, strk, toReview, toRule } from './state.js';
import { button, closer, confirm, dialog, open } from './ui.js';

const yesNo = (a, id) => button(a, id, 'YES', 'y', 'data-s="yes"') + button(a, id, 'NO', 'n', 'data-s="no"');
const part = (title, list, none) => `<section><h2>${title}</h2><div class="list">${list.join('') || `<p class="dim">${none}</p>`}</div></section>`;
const item = (id, q, info, acts) => `<article class="box"><div><p class="sm dim">${id}</p><h3 class="q">${esc(q)}</h3></div><p class="sm dim">${info}</p>${acts ? `<div class="acts">${acts}</div>` : ''}</article>`;
const isAddress = v => /^0x[0-9a-f]{50,64}$/i.test(v);

let system = null;
/** How the updater is doing, and what is left to spend. */
export async function check() {
  const { house, market } = S.chain.config;
  const [status, balance] = await Promise.all([fetch('/status', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null), S.chain.balance(house).catch(() => null)]);
  system = { status, balance, market };
}
function systemHTML() {
  if (!system) return '<p class="dim">Checking…</p>';
  const s = system.status, late = !s?.last || Date.now() - Date.parse(s.last) > 20 * 60000;
  const row = (k, v, bad) => `<div><dt>${k}</dt><dd class="${bad ? 'warn' : ''}">${v}</dd></div>`;
  return `<dl class="facts">${row('Updater', !s ? 'Not answering' : late ? 'Running late' : s.failures ? 'Last update had a problem' : 'Working', !s || late || s.failures)}${row('Last update', s?.last ? exact(Date.parse(s.last) / 1000) : 'Unknown')}${row('Updater balance', system.balance === null ? 'Unknown' : `${strk(system.balance)} STRK`, system.balance !== null && system.balance < 100n * STRK)}${row('AI reviewer', { free: 'Gemini with Tavily', claude: 'Claude', gemini: 'Gemini' }[s?.ai] || 'No key set', s && !s.ai)}${row('Practice accounts today', s?.practice?.on ? `${s.practice.today} of ${s.practice.daily}` : 'Off')}</dl>`;
}

export function adminHTML() {
  let out = '<h1>Admin</h1><p class="dim">Only you can see this page. Every action is signed by your wallet.</p>';
  if (isInvited()) out += `<div class="box" style="margin-top:16px"><h3>You've been invited to run Privict</h3><p class="dim">Accept to take control from this wallet. Keep its recovery phrase safe, because it can't be replaced by anyone else.</p><div class="acts">${button('accept', '', 'Accept', 'main')}</div></div>`;
  if (isArbiter()) out += part('Disputes', toRule().map(m => item(`Market ${m.id}, result posted: ${side(m.outcome)}`, m.q, `Decided by: ${esc(m.s)}. ${strk(pot(m))} STRK in pool. Rule by ${exact(m.stageAt + 7 * DAY)}, or everyone is refunded.`, same(m.proposer, S.me) ? `<p class="note">You posted this result, so you can't rule on it.</p>${button('call', m.id, 'Call off and refund')}` : `${yesNo('rule', m.id)}${button('call', m.id, 'Call off')}`)), 'No disputes right now.');
  if (!isOwner()) return out;
  const live = S.markets.filter(isOpen), late = S.markets.filter(needsResult);
  out += part('Pitches to review', toReview().map(p => item(`Pitch ${p.id}, ${p.votes} votes, ${esc(cleanCat(p.c))}`, p.q, `Decided by: ${esc(p.s)}. Betting would close ${exact(p.close)}.${p.close <= now() + 3600 ? ' <b>That date has passed.</b>' : ''}${p.referred ? `<br><b>The AI passed this to you.</b> ${esc(p.note)}` : needsMe(p) ? '' : '<br>The AI will check this soon. You can decide first if you want.'}`, `${p.votes >= S.target ? button('approve', p.id, 'Approve', 'main') : ''}${button('reject', p.id, 'Reject')}`)), `Pitches appear here at ${S.target} votes.`);
  const byAI = S.pitches.filter(p => p.byAI && !p.referred).sort((a, b) => b.id - a.id).slice(0, 10);
  out += part('Decided by the AI', byAI.map(p => { const m = find(p.marketId); return item(`Pitch ${p.id}, ${p.status === 'approved' ? 'listed' : 'rejected'}`, p.q, esc(p.note), m && m.status === 'open' ? button('call', m.id, 'Call off this market') : ''); }), 'Its decisions and reasons will show here.');
  out += `<section><h2>Pitch settings</h2><div class="list"><div class="box"><h3>AI reviewer is ${aiOn() ? 'on' : 'off'}</h3><p class="sm dim">${aiOn() ? 'It lists clear pitches, rejects bad ones with a reason, and passes unclear ones to you.' : 'You decide every pitch.'}</p><div class="acts">${aiOn() ? button('aioff', '', 'Turn off') : button('aion', '', 'Turn on', 'main')}</div></div><form class="box" data-f="votes"><label>Votes a pitch needs<input id="a-votes" type="number" min="1" max="1000" required placeholder="${S.target}"></label><p class="sm dim">Now: ${S.target}. A low number is fine for testing, but anyone can vote from several accounts.</p><p class="err"></p><button>Change</button></form></div></section>`;
  if (late.length) out += part('Waiting for a result', late.map(m => item(`Market ${m.id}`, m.q, `Check: ${esc(m.s)}. Needed by ${exact(m.resolveBy)}, or everyone is refunded.${isArbiter() ? " Anyone but you can post it, because you rule on disputes." : ''}`, button('call', m.id, 'Call off'))), '');
  out += `<section><h2>System</h2><div class="box">${systemHTML()}</div></section>`;
  out += `<section><h2>Fees</h2><div class="box"><p class="huge">${strk(S.roles.fees)} <small>STRK</small></p><div class="acts">${button('fees', '', 'Collect fees', 'main', S.roles.fees ? '' : 'disabled')}</div></div></section>`;
  out += `<section><h2>People and accounts</h2><div class="list"><form class="box" data-f="arbiter"><label>Arbiter<input id="a-arbiter" autocomplete="off" required placeholder="0x…"></label><p class="sm dim wrap">Now: ${isArbiter() ? 'you' : S.roles.arbiter}. Rules on disputes. They can't post results on pitched markets.</p><p class="err"></p><button>Change arbiter</button></form><form class="box" data-f="handover"><label>Hand over admin<input id="a-owner" autocomplete="off" required placeholder="0x…"></label><p class="sm dim wrap">${BigInt(S.roles.invited) ? `Waiting for ${S.roles.invited} to accept.` : 'The new wallet has to accept before anything changes.'}</p><p class="err"></p><div class="acts"><button>Send invitation</button>${BigInt(S.roles.invited) ? button('uninvite', '', 'Withdraw', '', 'type="button"') : ''}</div></form><div class="box"><h3>Updater account</h3><p class="sm dim wrap">${S.roles.operator}</p><p class="sm dim">Lists markets, starts pools, posts results and pays winners. It can't take fees or change who is in charge. Top it up with test STRK when it runs low.</p><div class="acts">${button('copy', S.roles.operator, 'Copy address')}</div></div></div></section>`;
  out += `<details><summary>Call off an open market (${live.length})</summary><div class="calls">${live.map(m => `<div><span><b>${esc(m.q)}</b><small>Market ${m.id}, ${strk(pot(m))} STRK in pool, closes ${day(m.close)}</small></span>${button('call', m.id, 'Call off')}</div>`).join('')}</div></details>`;
  return out;
}

// ---- approving a pitch by hand, with advice from the AI and matches on Polymarket
let matches = [];
const advice = new Map();
const CHECKED = { unknown: ['Answer still unknown', 'The answer may already be known'], clear: ['Clear YES or NO', 'People could disagree on the answer'], source: ['Source fits', 'The source may not show the answer'], timing: ['Closes in time', 'The answer could come out before betting closes'], new: ['Not listed already', 'A similar market is already open'], allowed: ['Within the rules', 'It may break the market rules'] };
function adviceHTML(id) {
  const a = advice.get(id);
  if (!a || a.state === 'working') return '<p class="dim">The AI is searching the web about this pitch…</p>';
  if (a.state === 'off') return '<p class="sm dim">AI check is off. Add an AI key on Render to turn it on.</p>';
  if (a.state !== 'done') return `<p class="sm dim">${esc(a.why || "The AI check isn't available right now.")}</p>`;
  const checks = Object.entries(CHECKED).map(([k, [good, bad]]) => `<li>${a.checks?.[k] === true ? good : a.checks?.[k] === false ? `<b>${bad}</b>` : `Not sure: ${good.toLowerCase()}`}</li>`).join('');
  const pages = (a.pages || []).filter(x => /^https:\/\//.test(x.url)).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title || 'Page it read')}</a>`).join('<br>');
  return `<div class="note st"><p><b>AI advice: ${{ approve: 'looks good', fix: 'needs a closer look', reject: 'reject' }[a.advice] || 'needs a closer look'}</b></p><p>${esc(a.why)}</p><ul class="plain sm">${checks}</ul>${a.better ? `<p class="sm">Better wording: ${esc(a.better)}</p>` : ''}${pages ? `<p class="sm">${pages}</p>` : ''}${a.searched ? '' : "<p class=\"sm\">It didn't find any pages, so check this yourself.</p>"}<p class="sm dim">AI can be wrong. You decide.</p></div>`;
}
const asking = id => dialog().open && dialog().querySelector(`[data-review="${id}"]`);
async function askAdvice(id) {
  if (['done', 'off'].includes(advice.get(id)?.state)) return;
  advice.delete(id);
  for (let i = 0; i < 40 && asking(id); i++) {
    try { const res = await fetch(`/review/${id}`, { cache: 'no-store' }); if (!res.ok) throw 0; advice.set(id, await res.json()); } catch { advice.set(id, { state: 'failed' }); }
    if (advice.get(id).state !== 'working') break;
    await new Promise(r => setTimeout(r, 3000));
  }
  if (!advice.get(id) || advice.get(id).state === 'working') advice.set(id, { state: 'failed', why: 'The AI check is taking too long. Close this and try again.' });
  const box = dialog().querySelector(`[data-advice="${id}"]`);
  if (box) box.innerHTML = adviceHTML(id);
}
async function approve(id) {
  const p = S.pitches[id - 1], host = site(p.s.split(':')[0]);
  const matchCards = () => matches.map((m, i) => `<article class="box"><div><p class="sm dim">${m.exact ? '<b>Same question.</b> ' : ''}Closes ${exact(m.close)}. YES ${m.p}%.</p><h3 class="q">${esc(m.q)}</h3></div>${m.differs ? '<p class="note sm">Check carefully: a number, date or key word is different.</p>' : ''}${button('approvematch', id, 'Use this match', m.exact ? 'main' : '', `data-s="${i}"`)}</article>`).join('');
  const show = note => open(`<div class="st" data-review="${id}">${closer}<h2>Approve this pitch</h2><h3 class="q">${esc(p.q)}</h3><p>Decided by: ${esc(p.s)}${host ? `. <a href="https://${host}" target="_blank" rel="noopener noreferrer">Open ${host}</a>` : ''}</p><p class="sm"><b>Check before you approve</b></p><ul class="plain sm"><li>Is the answer still unknown today?</li><li>Will that source clearly show YES or NO?</li><li>Does betting close before the answer is out? It closes ${exact(p.close)}.</li></ul><div data-advice="${id}" aria-live="polite">${adviceHTML(id)}</div><p class="dim">${note}</p>${matchCards()}${p.close > now() + 3600 ? button('approveown', id, 'List as pitched, anyone can post the result') : '<p class="note">The date pitched has passed, so it can only be listed with a match.</p>'}</div>`);
  if (advice.get(id)?.state === 'failed') advice.delete(id);
  matches = []; show('Looking for this question on Polymarket…');
  askAdvice(id);
  let note;
  try {
    const res = await fetch('/find' + searchQuery(p.q), { signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error('Search answered ' + res.status);
    matches = suggest(await res.json(), p.q, now(), { allowed: t => !BLOCKED.test(t) });
    note = matches.length ? 'Choose a match and the result posts automatically. The market will use the wording and closing time shown here.' : 'No match found. Anyone can post the result with a deposit.';
  } catch { note = "Couldn't search Polymarket right now. Close this and try again, or list it as pitched."; }
  if (asking(id) && !S.busy) show(note);
}

/** `send` asks the wallet and waits for Starknet. */
export const actions = send => {
  const c = () => S.chain.config, next = () => S.chain.marketCount + 1;
  return {
    accept: () => send(tx.becomeAdmin(c(), S.roles, S.me), 'You now run Privict.'),
    approve: id => approve(Number(id)),
    approvematch: (id, i) => {
      const m = matches[i], p = S.pitches[id - 1], live = S.markets.find(x => x.pm === m.pm && isOpen(x));
      if (live) return send([tx.review(c(), id, live.id)], 'Already listed, so the pitch now points to that market.');
      return send([tx.createMarket(c(), { ...m, c: cleanCat(p.c), creator: p.author }, next()), tx.review(c(), id, next())], 'Pitch is live. Its result will post automatically.');
    },
    approveown: id => { const p = S.pitches[id - 1]; return send([tx.createMarket(c(), { q: p.q, s: p.s, c: cleanCat(p.c), close: p.close, creator: p.author, openResults: true }, next()), tx.review(c(), id, next())], 'Pitch is live.'); },
    aioff: () => send(tx.setReviewer(c(), 0), 'The AI reviewer is off.'),
    aion: () => send(tx.setReviewer(c(), S.roles.operator), 'The AI reviewer is on.'),
    reject: id => confirm('Reject this pitch?', S.pitches[id - 1].q, 'rejectyes', id, 'Reject'),
    rejectyes: id => send([tx.review(c(), id, 0)], 'Pitch rejected.'),
    rule: (id, s) => confirm(`Make ${s.toUpperCase()} the final result?`, `${find(id).q} This can't be changed.`, 'ruleyes', id, `Rule ${s.toUpperCase()}`, s),
    ruleyes: (id, s) => send([tx.market(c(), 'rule', [id, s === 'yes' ? 1 : 0])], 'Final result saved.'),
    call: id => confirm('Call off this market?', `${find(id).q} Everyone gets their stake back. This can't be undone.`, 'callyes', id, 'Call off'),
    callyes: id => send([tx.market(c(), 'cancel', [id])], 'Market called off.'),
    fees: () => send([tx.market(c(), 'withdraw_fees', [S.me])], 'Fees collected.'),
    uninvite: () => send(tx.inviteAdmin(c(), 0, S.roles, S.me), 'Invitation withdrawn.'),
  };
};
export const forms = send => {
  const c = () => S.chain.config, value = id => { const el = document.getElementById(id), v = el.value.trim(); return [v, () => { el.value = ''; }]; };
  return {
    async votes() {
      const n = Number(value('a-votes')[0]);
      if (!Number.isInteger(n) || n < 1 || n > 1000) return 'Choose a whole number from 1 to 1000.';
      await send(tx.setVoteTarget(c(), n), `Pitches now need ${n} ${n === 1 ? 'vote' : 'votes'}.`);
    },
    async arbiter() {
      const [to, clear] = value('a-arbiter');
      if (!isAddress(to)) return 'Enter a full Starknet address. It starts with 0x.';
      clear(); await send([tx.market(c(), 'set_arbiter', [to])], 'Arbiter changed.');
    },
    async handover() {
      const [to, clear] = value('a-owner');
      if (!isAddress(to)) return 'Enter a full Starknet address. It starts with 0x.';
      if (same(to, S.me)) return "That's already your wallet.";
      clear(); await send(tx.inviteAdmin(c(), to, S.roles, S.me), 'Invitation sent. The other wallet has to accept it.');
    },
  };
};
