// What the app knows right now, and the small questions every screen asks about it.
import { DAY, FEE_RESERVE, STRK, creatorPart, hex, isFinal, same, share, winnings } from './starknet.js';
import { CATS } from './icons.js';

export const S = {
  // `soon` means a new version is on its way and its contracts can't be used yet.
  chain: null, clock: 0, ready: false, failed: false, soon: false, busy: false,
  // Public
  markets: [], details: [], pitches: [], target: 3, house: [], history: new Map(), rules: new Map(),
  // This person
  wallet: null, me: null, then: null, balance: null, roles: null, positions: [], votes: [], groups: [], owed: { who: '', list: [] },
  // Private betting: the address that bets for this person, its positions and any STRK left in it.
  secret: null, hide: false, privacyFee: null,
  // What is on screen
  page: 'markets', id: 0, code: '', gavel: '', group: null, named: false, called: null, cat: 'All', sort: 'popular', find: '', mine: 'open', playing: true,
  // The bet slip: bets as { id, yes, amount }, the one to suggest while there are none, and the usual stake.
  slip: [], draft: null, stake: 5,
};

export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
export const wide = matchMedia('(min-width:1000px)');
export const calm = matchMedia('(prefers-reduced-motion:reduce)');
export const onPhone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
// Same rule as the importer: no bets on people being hurt, or on their private lives.
export const BLOCKED = /\b(die|dies|died|deaths?|dead|kill\w*|murdered|assassin\w*|shot|shooting|stab\w*|kidnap\w*|suicide|overdose|injur\w*|rap(e|ed|ist)|affairs?|cheat\w*|sex\w*|nudes?|pregnan\w*|abortion|cancer|diagnos\w*)\b/i;
export const DEPOSIT = 5n * STRK;
/** Kept back for the network fee, which is paid in STRK too. */
const FEE_ROOM = (3n * STRK) / 10n;
/** Someone signed in with a Privict account, not with their own wallet. */
export const builtIn = () => !!S.wallet?.account;
/** What this person can use. Privict accounts keep a little aside for network fees, so nobody has to think about those. */
export const spendable = () => (S.balance === null || !builtIn() ? S.balance : S.balance > FEE_RESERVE ? S.balance - FEE_RESERVE : 0n);
/** True if someone can't pay this much. */
export const tooLittle = n => S.balance !== null && S.balance < BigInt(n) + (builtIn() ? FEE_RESERVE : FEE_ROOM);

/** What several bets sent together need for network fees, beyond what is kept back anyway. Each can take up to a tenth of a STRK. */
export const feeRoom = n => { const kept = S.me && !builtIn() ? FEE_ROOM : FEE_RESERVE, all = (BigInt(n) * STRK) / 10n; return all > kept ? all - kept : 0n; };

/** Browser storage. It can be empty or refuse to work, so nothing depends on it. BigInts are saved as "12n". */
export const store = {
  get: key => { try { return localStorage.getItem(key); } catch { return null; } },
  set: (key, value) => { try { localStorage.setItem(key, value); } catch { /* private mode, or full */ } },
  read: (key, other = null) => { try { return JSON.parse(store.get(key), (_, v) => (typeof v === 'string' && /^\d+n$/.test(v) ? BigInt(v.slice(0, -1)) : v)) ?? other; } catch { return other; } },
  save: (key, value) => store.set(key, JSON.stringify(value, (_, v) => (typeof v === 'bigint' ? `${v}n` : v))),
};

// ---- words and numbers
export const now = () => Math.floor(Date.now() / 1000) + S.clock;
export const strk = v => { const n = Number((v * 100n) / STRK) / 100; return n.toLocaleString('en', { maximumFractionDigits: Math.abs(n) < 100 ? 2 : 0 }); };
export const short = a => '0x' + hex(a).slice(2).padStart(64, '0').slice(0, 4) + '…' + hex(a).slice(-4);
export const day = t => new Date(t * 1000).toLocaleDateString('en', { month: 'short', day: 'numeric', ...(new Date(t * 1000).getFullYear() !== new Date().getFullYear() && t - now() > 200 * DAY && { year: 'numeric' }) });
export const exact = t => new Date(t * 1000).toLocaleString('en', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
export const side = yes => (yes ? 'YES' : 'NO');
export const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** "35 min", "22 hours", "9 days", or the date when it is far away. */
export function until(t) {
  const left = Math.max(0, t - now());
  if (left < 3600) return `in ${Math.max(1, Math.round(left / 60))} min`;
  if (left < 2 * DAY) return `in ${plural(Math.round(left / 3600), 'hour')}`;
  return left < 14 * DAY ? `in ${Math.round(left / DAY)} days` : day(t);
}
export function ago(t) {
  const gone = Math.max(0, now() - t);
  if (gone < 60) return 'just now';
  if (gone < 3600) return `${Math.round(gone / 60)} min ago`;
  return gone < 2 * DAY ? `${plural(Math.round(gone / 3600), 'hour')} ago` : gone < 14 * DAY ? `${Math.round(gone / DAY)} days ago` : day(t);
}

// ---- markets
export const cleanCat = c => (CATS.includes(c) ? c : 'World');
export const find = id => S.markets.find(m => m.id === Number(id));
export const isOpen = m => m.status === 'open' && m.close > now();
export const isOver = m => m.status === 'settled' || m.status === 'cancelled';
export const pot = m => m.yes + m.no;
/** YES share of the pool, or the guide odds while it is empty. */
export const pct = m => share(m);
/** What Privict itself put in to start this pool. */
export const houseStake = m => { const h = S.house[m.id - 1]; return h ? h.yes + h.no : 0n; };
export const people = m => Math.max(0, m.people - (houseStake(m) ? 1 : 0));
const crowd = m => pot(m) - houseStake(m);
export const byPool = (a, b) => Number(crowd(b) > crowd(a)) - Number(crowd(b) < crowd(a)) || a.close - b.close;
export const hasCreator = m => !!m.creator && BigInt(m.creator) !== 0n;
export const needsResult = m => m.openResults && m.status === 'open' && m.close <= now() && now() <= m.resolveBy;
/** Where a market can be shared. */
export const link = path => location.origin + path;

// ---- the bet slip
/** The most bets one slip takes. They are sent together, so either all of them go through or none. */
export const FULL = 10;
export const inSlip = id => S.slip.find(b => b.id === Number(id));
/** What the slip shows: the bets somebody picked or, while there are none, one to start from. Nothing until the markets are here. */
export const slipBets = () => (!S.markets.length ? [] : S.slip.length || !S.draft ? S.slip : [S.draft]);
export const slipTotal = () => slipBets().reduce((sum, b) => sum + BigInt(b.amount || 0) * STRK, 0n);
/** These bets come from the private address. */
export const quietly = () => S.hide && !!S.secret;

// ---- this person's bets
const NONE = { yes: 0n, no: 0n, claimable: 0n, claimed: false };
export const publicBet = m => S.positions[m.id - 1] || NONE;
export const hiddenBet = m => S.secret?.positions[m.id - 1] || NONE;
export const due = p => (p.claimed ? 0n : p.claimable);
/** Public and private bets on a market together. */
export function mine(m) {
  const a = publicBet(m), b = hiddenBet(m), left = due(a) + due(b);
  return { yes: a.yes + b.yes, no: a.no + b.no, due: left, paid: !left && (a.claimed || b.claimed) };
}
export const hasStake = m => { const b = mine(m); return b.yes + b.no > 0n; };
export const myMarkets = () => (S.me ? S.markets.filter(m => hasStake(m) || mine(m).due).reverse() : []);
export const hiddenDue = () => S.markets.filter(m => due(hiddenBet(m)));
/** How betting has gone so far, counting only finished markets. */
export function record() {
  const all = myMarkets(), over = all.filter(m => m.status === 'settled');
  let won = 0, net = 0n;
  for (const m of over) { const b = mine(m), got = winnings(m, b); if (m.outcome ? b.yes : b.no) won++; net += got - b.yes - b.no; }
  for (const p of S.pitches) { const m = S.me && same(p.author, S.me) && find(p.marketId); if (m && m.status === 'settled' && hasCreator(m)) net += creatorPart(m); }
  return { open: all.filter(m => !isOver(m)), won, lost: over.length - won, net, inPlay: all.filter(m => !isOver(m)).reduce((sum, m) => sum + mine(m).yes + mine(m).no, 0n) };
}

// ---- who may do what. The contracts check every one of these again.
export const isOwner = () => !!S.roles && same(S.roles.owner, S.me);
export const isArbiter = () => !!S.roles && same(S.roles.arbiter, S.me);
export const isInvited = () => !!S.roles && [S.roles.invited, S.roles.pitchInvited].some(x => BigInt(x) !== 0n && same(x, S.me));
export const canAdmin = () => !!S.me && (isOwner() || isArbiter() || isInvited());
/** Pitches are decided by the updater's AI while it holds the reviewer role. */
export const aiOn = () => !!S.roles && BigInt(S.roles.reviewer) !== 0n;
export const needsMe = p => p.referred || !aiOn() || p.votes < S.target;
export const toReview = () => (isOwner() ? S.pitches.filter(p => p.status === 'voting' && (p.votes >= S.target || (now() < p.voteBy && BLOCKED.test(p.q)))) : []);
export const toRule = () => (isArbiter() ? S.markets.filter(m => m.status === 'disputed') : []);
export const waiting = () => toReview().filter(needsMe).length + toRule().length + (isInvited() ? 1 : 0);

// ---- groups
/** The question a group bets on. Groups that follow a market use the market's own words. */
export const groupQ = g => (g.marketId ? find(g.marketId)?.q || 'Loading…' : g.q);
/** When betting in a group ends. A market can stop early, and then its groups stop too. */
export const groupEnds = g => { const m = g.marketId && find(g.marketId); return m ? (m.status === 'open' ? Math.min(g.close, m.close) : 0) : g.close; };
export const groupPaidAt = g => Math.max(g.marketId ? 0 : g.judgedAt + DAY, g.opened === g.members ? 0 : g.judgedAt + 3 * DAY);
/** The salt is needed to open a sealed pick. It is kept on the device that made the pick. Privict accounts can work theirs out again. */
export const savedPick = sealed => (sealed ? store.read('privict-picks', {})[hex(sealed)] : null);
/** True when someone should open their pick themselves. The updater does it for Privict accounts, so they only see this if it is late. */
export const canOpen = g => g.secret && g.me.joined && !g.me.opened && g.status !== 'refunded' && now() >= groupEnds(g) + (builtIn() ? 900 : 0) && (g.status === 'open' || now() < g.judgedAt + 3 * DAY)
  && !(g.status === 'judged' && savedPick(g.me.sealed) && !!savedPick(g.me.sealed)[0] !== g.outcome);

/** Some groups find their judge with a link. Until someone says yes, there is none. */
export const hasJudge = g => BigInt(g.judge) !== 0n;
export const needsJudge = g => !!g.byLink && !hasJudge(g) && g.status === 'open' && now() <= g.judgeBy;
/** Betting has ended, and it's up to this person to say what happened. */
export const canRule = g => !!S.me && !g.marketId && same(g.judge, S.me) && g.status === 'open' && now() >= g.close && now() <= g.judgeBy;

/** What someone called themselves in the last group they joined, so they don't have to type it again. */
export const usualName = () => store.get('privict-name') || '';

// ---- things waiting for this person
export const seen = () => store.read('privict-seen', []);
const canCheck = m => m.status === 'proposed' && now() < m.stageAt + DAY && hasStake(m);
export function alerts() {
  if (!S.me) return [];
  const list = [], known = seen(), add = (key, item) => { if (!known.includes(`${S.me}:${key}`)) list.push({ key: `${S.me}:${key}`, ...item }); };
  for (const g of S.groups) if (canRule(g)) list.push({ kind: 'rule', g });
    else if (needsJudge(g) && now() >= g.close && same(g.creator, S.me)) list.push({ kind: 'nojudge', g });
    else if (canOpen(g)) list.push({ kind: 'open', g });
  for (const m of S.markets) {
    if (canCheck(m)) add(`${m.id}:${m.stageAt}`, { kind: 'result', m });
    else if (isOver(m) && hasStake(m) && isFinal(m) && now() - (m.stageAt || m.close) < 21 * DAY) add(`${m.id}:over`, { kind: 'over', m });
  }
  for (const p of S.pitches) if (same(p.author, S.me) && p.status !== 'voting') add(`p${p.id}`, { kind: 'pitch', p });
  if (builtIn() && !S.wallet.account.kept && (S.groups.length || myMarkets().length)) list.push({ kind: 'save' });
  return list;
}
