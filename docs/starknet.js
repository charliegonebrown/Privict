// Small Starknet helpers shared by the app and the scripts. No dependencies.

// starknet_keccak of each read function's name. Checked in chain/test.mjs.
export const SELECTORS = {
  balance_of: '0x35a73cd311a05d46deda634c5ee045db92f811b4e74bca4437fcb5302b7af33',
  get_markets: '0x36b1bda145bdc1366b78f6ebfb1e112aeb951d634c9893bf5323accbf17652f',
  get_positions: '0x11d36cbfd547c62e3fc6ba653912ac7c485719ac0cb2d6fd368921ecfa8ce59',
  market_count: '0x34b53bfc209bd95471a64893a17d5f18812ef65e53cf785999990babfc31eb8',
  get_pitches: '0x20ffc70076dc35683a59c32bb2c194e4b21cd84e96038a180cd6c7b63f667b2',
  get_votes: '0x2d3b6c05bfaffaf4c2c46d2cbcb9061dd4aeeec09fc16da40ee1e40ba4dd555',
  get_reviews: '0x1a0c6766ad330043bf9864a71dc29fe764879f1c621a74ddc590725283e9390',
  get_reviewer: '0x190c346e5a1d9b9ba7987711bbd38c1711faf7eb4107b3bd8c9bbcd51fc893e',
  pitch_count: '0x23f59c6f3af23910116c23a56d1995e2678e033efe28fe209fd86e2ecd49274',
  vote_target: '0x3b3e871ab76f36117aa3682b91409adda3bdcccc18eb542396ad13ac5d64313',
  get_group: '0xfbea6f069341c78d39c04bb1914e4c9bdb1c356fc4f7c5191e767dc8c46d65',
  get_member: '0x21b5b7cfe30232401156f5f7190c568ba381f6266e15b8a9d93ad1022895b08',
  get_bets: '0x95c05776c5726dffd853d226b483a0937e5d08feb495fd7b5ada9040d7d3fc',
  get_groups: '0xbe943a02922a0b2f77ac5ac6331f61d52630f625debefeafc79a6e94dfe990',
  get_groups_of: '0x2ae1f2cd1c7cb237ff6ad6251335149edfa3227d454129eec09fc2914607c59',
  get_seats: '0x32d4acfd5d5d6600f44a213ecfb6bed2b059a140590348b0f1240d3ba14a7c5',
  claimable: '0x1261a436e7327a572711c5f0f8d807b8482285b3805e342566a434fcb843956',
  group_count: '0xfc6b162bb6a9e6b01e97cba3998e0daf59763370b76723200c0d572275720b',
  get_roles: '0xcc01db6b962e0e97fb664e4be8868e734bbfdc96c6929be3ea8db9fb42a82c',
  get_owners: '0x37b1420a8a3db9d8a7cfbeb9e8b3a45377230ca52cd55fdcd7b685ab5b7d7',
  fees_accrued: '0xc9162399c8cf613da179fa05687ca9be74f169eac9c85b6e7f3c17284ecb2a',
  get_details: '0x320fd3c65e13a766848bb334fb34a6e43986ce8ac8740ed79174ca0324aab27',
  get_shadow_accounts: '0x21108f52038fd171399fadd200a5243018cee55ae27e6a44e948df18d4b779f',
  get_fee_amount: '0x3d323cd692ad43935b81ce230c47bfc57f69656249c5a33fe5223c17dd32ed2',
  get_public_key: '0x1a35984e05126dbecb7c3bb9929e7dd9106d460c59b1633739a5c733a5fb13b',
  get_names: '0x3d336624e31f83884ff60c0308844cee3e7221fa5499994138fd8aea3e8b',
  key_of: '0x7e5fe828f315fc3382a80d302daf43931b1b24c6701eb6f6b45a6cb482f3b7',
  get_judges: '0x2fb31249d540860e423b93700a11e672e76b8d0155a46d1b359d20556262ea2',
  judged_by: '0x17c279e623b83c219b769224ed0cf58242d1b390d0c20eec74631fbc5cd6fec',
};
export const STRK = 10n ** 18n;
export const DAY = 86400;
// The kind of account Privict makes for itself and for people without a wallet: OpenZeppelin's.
export const ACCOUNT_CLASS = '0x5b4b537eaa2399e3aa99c4e2e0208ebd6c71bc1467938cd52c798c601e43564';
/** Kept in every Privict account for network fees, on top of what people add. The dearest thing they can do, starting a group, costs about 0.2. */
export const FEE_RESERVE = STRK / 2n;

/** Starknet's shared privacy contracts, by network. Source: strk20.starknet.io/docs/contract-addresses */
export const PRIVACY = {
  '0x534e5f5345504f4c4941': {
    pool: '0x254a6b2997ef52e9f830ce1f543f6b29768295e8d17e2267d672c552cfe0d91',
    shadows: '0x10a2285310c107c731d997afc147afb7495daff6397c2d242133d9fe8d9b147',
  },
};
// The name a private betting address is made from. Changing it would cut people off from their private bets.
export const SHADOW_NAME = 'privict';
const LOW = (1n << 128n) - 1n;

export const hex = v => '0x' + BigInt(v).toString(16);
export const same = (a, b) => { try { return BigInt(a) === BigInt(b); } catch { return false; } };
export const u256 = v => [hex(BigInt(v) & LOW), hex(BigInt(v) >> 128n)];
export const bool = v => (v ? '0x1' : '0x0');
export const shortString = s => hex('0x' + ([...new TextEncoder().encode(s)].map(b => b.toString(16).padStart(2, '0')).join('') || '0'));

/** Encodes text as a Cairo ByteArray. */
export function text(s) {
  const bytes = [...new TextEncoder().encode(s)], words = [];
  const felt = part => (part.length ? hex('0x' + part.map(b => b.toString(16).padStart(2, '0')).join('')) : '0x0');
  const full = Math.floor(bytes.length / 31);
  for (let i = 0; i < full; i++) words.push(felt(bytes.slice(i * 31, i * 31 + 31)));
  const rest = bytes.slice(full * 31);
  return [hex(full), ...words, felt(rest), hex(rest.length)];
}

const bytesOf = (value, length) => {
  const h = BigInt(value).toString(16).padStart(length * 2, '0');
  return Array.from({ length }, (_, i) => parseInt(h.slice(i * 2, i * 2 + 2), 16));
};

class Reader {
  constructor(felts) { this.felts = felts; this.at = 0; }
  felt() { return BigInt(this.felts[this.at++]); }
  num() { return Number(this.felt()); }
  bool() { return this.felt() === 1n; }
  addr() { return hex(this.felt()); }
  u256() { const low = this.felt(); return low + (this.felt() << 128n); }
  text() {
    const bytes = [];
    for (let n = this.num(); n > 0; n--) bytes.push(...bytesOf(this.felt(), 31));
    const word = this.felt(), length = this.num();
    if (length) bytes.push(...bytesOf(word, length));
    return new TextDecoder().decode(new Uint8Array(bytes));
  }
  short() { const v = this.felt().toString(16); return new TextDecoder().decode(new Uint8Array(bytesOf('0x' + v, Math.ceil(v.length / 2)))); }
  list(read) { return Array.from({ length: this.num() }, () => read(this)); }
}

/** Labels kept on-chain with each market: "pm:<Polymarket id>|<category>|<odds when listed>|<event>". */
export const makeTag = ({ pm, c, p, e }) => [pm ? `pm:${pm}` : 'pitch', c, p ?? 50, e || ''].join('|');
export function readTag(tag) {
  const [kind = '', c = '', p, ...e] = tag.split('|'), odds = Number(p);
  return { pm: kind.startsWith('pm:') ? kind.slice(3) : null, c, guide: odds >= 1 && odds <= 99 ? odds : 50, e: e.join('|') };
}

const MARKET_STATUS = ['open', 'proposed', 'disputed', 'settled', 'cancelled'];
export const decode = {
  market: r => ({
    close: r.num(), resolveBy: r.num(), stageAt: r.num(), yes: r.u256(), no: r.u256(), status: MARKET_STATUS[r.num()],
    outcome: r.bool(), proposer: r.addr(), disputer: r.addr(), bond: r.u256(), bondReturned: r.bool(),
    creator: r.addr(), creatorBet: r.bool(), openResults: r.bool(), deposit: r.u256(), people: r.num(), bets: r.num(), paid: r.num(),
  }),
  bet: r => ({ account: r.addr(), yes: r.bool(), amount: r.u256(), at: r.num() }),
  details: r => ({ q: r.text(), s: r.text(), ...readTag(r.text()) }),
  position: r => ({ yes: r.u256(), no: r.u256(), claimable: r.u256(), claimed: r.bool() }),
  pitch: r => ({
    author: r.addr(), q: r.text(), s: r.text(), c: r.short(), close: r.num(), voteBy: r.num(), votes: r.num(),
    status: ['voting', 'approved', 'rejected'][r.num()], marketId: r.num(),
  }),
  review: r => ({ byAI: r.bool(), referred: r.bool(), note: r.text() }),
  group: r => ({
    name: r.text(), q: r.text(), creator: r.addr(), judge: r.addr(), marketId: r.num(), stake: r.u256(), close: r.num(), judgeBy: r.num(), judgedAt: r.num(),
    members: r.num(), disputes: r.num(), opened: r.num(), openedYes: r.num(), status: ['open', 'judged', 'refunded'][r.num()], outcome: r.bool(),
    secret: r.bool(), inviteKey: r.addr(), paid: r.bool(),
  }),
  member: r => ({ joined: r.bool(), opened: r.bool(), pick: r.bool(), disputed: r.bool(), claimed: r.bool(), sealed: r.u256() }),
  ownGroup: r => ({ id: r.num(), ...decode.group(r), me: decode.member(r), claimable: r.u256() }),
  seat: r => ({ account: r.addr(), opened: r.bool(), pick: r.bool(), claimed: r.bool() }),
};

/** Nothing about these markets can change any more. */
export const isFinal = m => (m.status === 'settled' || m.status === 'cancelled') && m.paid === m.bets;

/** Asks one node. Errors from Starknet itself are marked `final`, because every node would say the same. */
async function ask(url, method, params) {
  const res = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error('Node answered ' + res.status);
  const body = await res.json();
  // Codes below zero are about the node, such as a rate limit.
  if (body.error) throw Object.assign(new Error(body.error.message + ' ' + JSON.stringify(body.error.data ?? '')), { code: body.error.code, final: body.error.code > 0 });
  return body.result;
}

/** Reads from Starknet. If a node fails or is slow, the next one is asked too, and the first answer wins. */
export class Chain {
  constructor(config, { slow = 2500 } = {}) { this.config = config; this.node = 0; this.slow = slow; }
  rpc(method, params) {
    const nodes = this.config.rpc, first = this.node;
    return new Promise((resolve, reject) => {
      let asked = 0, waiting = 0, done = false, last, timer;
      const finish = (end, value) => { if (!done) { done = true; clearTimeout(timer); end(value); } };
      const next = () => {
        clearTimeout(timer);
        if (done) return;
        if (asked === nodes.length) { if (!waiting) finish(reject, last); return; }
        const node = (first + asked++) % nodes.length;
        waiting++;
        ask(nodes[node], method, params).then(
          result => { if (!done) this.node = node; finish(resolve, result); },
          error => { waiting--; last = error; if (error.final) finish(reject, error); else next(); },
        );
        timer = setTimeout(next, this.slow);
      };
      next();
    });
  }
  async call(address, name, calldata = []) {
    return new Reader(await this.rpc('starknet_call', {
      request: { contract_address: address, entry_point_selector: SELECTORS[name], calldata: calldata.map(hex) }, block_id: 'latest',
    }));
  }
  async now() { return (await this.rpc('starknet_getBlockWithTxHashes', { block_id: 'latest' })).timestamp; }
  async balance(account) { return (await this.call(this.config.token, 'balance_of', [account])).u256(); }
  /** `keep` is an object for pages that can't change any more, so they are only read once. */
  async pages(address, name, count, read, { before = [], keep = null, final = null } = {}) {
    const size = 25, parts = [];
    for (let first = 1; first <= count; first += size) {
      const id = [name, ...before.map(hex), first].join();
      parts.push(keep?.[id] || this.call(address, name, [...before, first, size]).then(r => {
        const list = r.list(read);
        if (keep && final && list.length === size && list.every((x, i) => final(x, first - 1 + i))) keep[id] = list;
        return list;
      }));
    }
    return (await Promise.all(parts)).flat();
  }
  async markets(keep = null) {
    const count = this.marketCount = (await this.call(this.config.market, 'market_count')).num();
    return (await this.pages(this.config.market, 'get_markets', count, decode.market, { keep, final: isFinal })).map((m, i) => ({ id: i + 1, ...m }));
  }
  /** Every bet on a market, oldest first. */
  async bets(id, count) {
    const parts = [];
    for (let first = 1; first <= count; first += 100) parts.push(this.call(this.config.market, 'get_bets', [id, first, 100]).then(r => r.list(decode.bet)));
    return (await Promise.all(parts)).flat();
  }
  /** Questions and labels, starting from market `first`. They never change, so callers can keep them. */
  async details(first, count) {
    const parts = [];
    for (let at = first; at <= count; at += 20) parts.push(this.call(this.config.market, 'get_details', [at, 20]).then(r => r.list(decode.details)));
    return (await Promise.all(parts)).flat();
  }
  /** Give `markets` and `keep` to read finished ones only once. */
  positions(account, count, markets = null, keep = null) {
    return this.pages(this.config.market, 'get_positions', count, decode.position, { before: [account], keep, final: markets && ((p, i) => markets[i] && isFinal(markets[i]) && !p.claimable) });
  }
  async pitches() {
    const count = (await this.call(this.config.pitches, 'pitch_count')).num();
    return (await this.pages(this.config.pitches, 'get_pitches', count, decode.pitch)).map((p, i) => ({ id: i + 1, ...p }));
  }
  votes(account, count) { return this.pages(this.config.pitches, 'get_votes', count, r => r.bool(), { before: [account] }); }
  reviews(count) { return this.pages(this.config.pitches, 'get_reviews', count, decode.review); }
  async voteTarget() { return (await this.call(this.config.pitches, 'vote_target')).num(); }
  async group(id, account = 0) {
    const g = this.config.groups;
    const [group, member, claimable] = await Promise.all([
      this.call(g, 'get_group', [id]), this.call(g, 'get_member', [id, account]), this.call(g, 'claimable', [id, account])]);
    return (await this.withJudges([{ id, ...decode.group(group), me: decode.member(member), claimable: claimable.u256() }]))[0];
  }
  /** Groups that an account created, joined or judges, newest first. */
  async groupsOf(account) {
    const [own, judged] = await Promise.all([this.call(this.config.groups, 'get_groups_of', [account, 0, 40]).then(r => r.list(decode.ownGroup)), this.judgedBy(account).catch(() => [])]);
    return [...await this.withJudges(own), ...await Promise.all(judged.filter(id => !own.some(g => g.id === id)).map(id => this.group(id, account)))].sort((a, b) => b.id - a.id);
  }
  /** The public half of the key inside the link that a group's judge gets. */
  async judgeKey(g) { return (await this.call(this.config.judges, 'key_of', [g.creator, g.inviteKey])).addr(); }
  /** Who said yes to judging these groups, from the judge's link. Zero while nobody has. */
  async judges(ids) { return (await this.call(this.config.judges, 'get_judges', [ids.length, ...ids])).list(r => r.addr()); }
  async judgedBy(account) { return this.config.judges ? (await this.call(this.config.judges, 'judged_by', [account])).list(r => r.num()).slice(-40) : []; }
  /** Groups that find their judge with a link have the judges contract in that place. This puts in the person instead. */
  async withJudges(groups) {
    const asking = groups.filter(g => this.config.judges && same(g.judge, this.config.judges)), found = asking.length ? await this.judges(asking.map(g => g.id)) : [];
    asking.forEach((g, i) => Object.assign(g, { judge: found[i], byLink: true }));
    return groups;
  }
  async seats(id) { return (await this.call(this.config.groups, 'get_seats', [id])).list(decode.seat); }
  /** Scrambled names, one for each account. `room` is the group's invite key. See names.js. */
  async names(room, accounts) { return (await this.call(this.config.names, 'get_names', [room, accounts.length, ...accounts])).list(r => ({ name: r.u256(), memo: r.u256() })); }
  /** All groups, for the updater. `keep` remembers the ones that are paid. */
  async allGroups(keep = null) { return (await this.pages(this.config.groups, 'get_groups', await this.groupCount(), decode.group, { keep, final: g => g.paid })).map((g, i) => ({ id: i + 1, ...g })); }
  /** Who runs Privict: the admin, anyone invited to take over, the updater and the arbiter. */
  async roles() {
    const { market, pitches } = this.config;
    const [roles, owners, pitchOwners, fees, reviewer] = await Promise.all([
      this.call(market, 'get_roles'), this.call(market, 'get_owners'), this.call(pitches, 'get_owners'), this.call(market, 'fees_accrued'), this.call(pitches, 'get_reviewer')]);
    return {
      operator: roles.addr(), arbiter: roles.addr(), owner: owners.addr(), invited: owners.addr(),
      pitchOwner: pitchOwners.addr(), pitchInvited: pitchOwners.addr(), fees: fees.u256(), reviewer: reviewer.addr(),
    };
  }
  /** The betting address Privict sees for someone's private bets. The commitment comes from their wallet. */
  async shadowAddress(commitment) {
    const r = await this.call(PRIVACY[hex(this.config.chainId)].shadows, 'get_shadow_accounts', [commitment, 0, 1, 0]);
    if (r.num() !== 1 || r.num() !== 0) throw new Error("Couldn't find your private betting address. Try again.");
    const address = r.addr();
    if (BigInt(address) === 0n) throw new Error("Couldn't find your private betting address. Try again.");
    return address;
  }
  /** What the privacy pool charges for each private transaction. */
  async privacyFee() { return (await this.call(PRIVACY[hex(this.config.chainId)].pool, 'get_fee_amount')).felt(); }
  async groupCount() { return (await this.call(this.config.groups, 'group_count')).num(); }
  /** Waits until a transaction is in a block. Throws if it failed. */
  async wait(hash, tries = 90) {
    for (let i = 0; i < tries; i++) {
      await new Promise(r => setTimeout(r, i < 5 ? 1000 : 2500));
      let receipt;
      try { receipt = await this.rpc('starknet_getTransactionReceipt', { transaction_hash: hash }); } catch { continue; }
      if (receipt.execution_status === 'REVERTED') throw new Error(receipt.revert_reason || 'The transaction failed.');
      if (receipt.finality_status !== 'PRE_CONFIRMED') return receipt;
    }
    throw new Error('Still waiting for Starknet. Check your wallet in a minute.');
  }
}

const call = (contract_address, entry_point, calldata = []) => ({ contract_address, entry_point, calldata: calldata.map(hex) });
/** Every transaction the app and the scripts send. */
export const tx = {
  bet: (c, id, yes, amount) => tx.bets(c, [[id, yes, amount]]),
  /** Several bets at once, each as [market, yes, amount]. */
  bets: (c, list) => [call(c.token, 'approve', [c.market, ...u256(list.reduce((sum, b) => sum + b[2], 0n))]), ...list.map(([id, yes, amount]) => call(c.market, 'bet', [id, bool(yes), ...u256(amount)]))],
  dispute: (c, id, bond) => [call(c.token, 'approve', [c.market, ...u256(bond)]), call(c.market, 'dispute', [id])],
  claim: (c, id) => [call(c.market, 'claim', [id])],
  // Pays everyone in a finished market. Anyone can send it.
  payOut: (c, id, count) => call(c.market, 'pay_out', [id, count]),
  market: (c, name, args) => call(c.market, name, args),
  // `expectedId` stops a label landing on the wrong market if two are listed at once.
  createMarket: (c, m, expectedId) => call(c.market, 'create_market', [...text(m.q), ...text(m.s), ...text(makeTag(m)), m.close, m.close + 45 * DAY, expectedId, m.creator || 0, bool(m.openResults)]),
  // Anyone can post the result of a market with open results, by paying a deposit.
  post: (c, id, yes, deposit) => [call(c.token, 'approve', [c.market, ...u256(deposit)]), call(c.market, 'propose_result', [id, bool(yes)])],
  pitch: (c, q, s, category, close) => [call(c.pitches, 'pitch', [...text(q), ...text(s), shortString(category), close])],
  vote: (c, id, on) => [call(c.pitches, on ? 'vote' : 'unvote', [id])],
  review: (c, id, marketId, note = '') => call(c.pitches, marketId ? 'approve' : 'reject', [id, ...(marketId ? [marketId] : []), ...text(note)]),
  refer: (c, id, note) => call(c.pitches, 'refer', [id, ...text(note)]),
  setReviewer: (c, to) => [call(c.pitches, 'set_reviewer', [to])],
  setVoteTarget: (c, votes) => [call(c.pitches, 'set_vote_target', [votes])],
  // A group follows a market (`marketId`), or has its own question and a judge. A pick is shown (`yes`) or `sealed`, never both.
  createGroup: (c, g) => [call(c.token, 'approve', [c.groups, ...u256(g.stake)]),
    call(c.groups, 'create', [...text(g.name), ...text(g.marketId ? '' : g.q), g.marketId ? 0 : g.judge, g.marketId || 0, ...u256(g.stake), g.close, g.marketId ? 0 : g.judgeBy, g.inviteKey || 0, bool(!g.sealed && g.yes), ...u256(g.sealed || 0n)])],
  joinGroup: (c, id, { stake, yes, sealed, invite = [0, 0] }) => [call(c.token, 'approve', [c.groups, ...u256(stake)]), call(c.groups, 'join', [id, bool(!sealed && yes), ...u256(sealed || 0n), ...invite])],
  openPick: (c, id, account, pick, salt) => [call(c.groups, 'open_pick', [id, account, bool(pick), ...u256(salt)])],
  group: (c, name, args) => [call(c.groups, name, args)],
  setName: (c, room, name, memo = 0n) => call(c.names, 'set_name', [room, ...u256(name), ...u256(memo)]),
  // A group with its own question has the judges contract as its judge, until someone says yes from the judge's link.
  askJudge: (c, room, key) => call(c.judges, 'ask', [room, key]),
  beJudge: (c, id, proof) => call(c.judges, 'accept', [id, ...proof]),
  stepDown: (c, id) => call(c.judges, 'step_down', [id]),
  rule: (c, g, yes) => (g.byLink ? call(c.judges, 'rule', [g.id, bool(yes)]) : call(c.groups, 'judge', [g.id, bool(yes)])),
  // A contract can be replaced while the other stays, so each is only asked to do what it still needs.
  inviteAdmin: (c, to, r, me) => [
    ...(same(r.owner, me) && !same(r.invited, to) ? [call(c.market, 'propose_owner', [to])] : []),
    ...(same(r.pitchOwner, me) && !same(r.pitchInvited, to) ? [call(c.pitches, 'propose_owner', [to])] : []),
  ],
  becomeAdmin: (c, r, me) => [
    ...(same(r.invited, me) ? [call(c.market, 'accept_owner')] : []),
    ...(same(r.pitchInvited, me) ? [call(c.pitches, 'accept_owner')] : []),
  ],
  transfer: (c, to, amount) => call(c.token, 'transfer', [to, ...u256(amount)]),
};

/**
 * Wraps calls so the person's private betting address makes them, not their wallet.
 * `fund` moves STRK there from their private balance first. `collect` moves everything it holds back afterwards.
 */
export const shadow = (c, calls, { address, fund = 0n, collect = null }) => [
  ...(fund ? [{ type: 'withdraw', token: c.token, amount: hex(fund), recipient: address }] : []),
  ...(collect ? [{ type: 'transfer', token: c.token, amount: 'OPEN', recipient: collect }] : []),
  { type: 'shadow_account_invoke', dapp_name: SHADOW_NAME, nonce: '0x0', calls, collect_policy: collect ? { type: 'all' } : { type: 'exact', amount: '0x0' } },
];

const sha256 = async bytes => BigInt('0x' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))].map(b => b.toString(16).padStart(2, '0')).join(''));
/** Hides a group pick: SHA-256 of salt, account and pick. Same as `seal` in groups.cairo. */
export const seal = (account, pick, salt) => sha256([...bytesOf(salt, 32), ...bytesOf(account, 32), 0, 0, 0, pick ? 1 : 0]);
/**
 * The salt for a Privict account's pick in one group. It comes from a secret that only two sides can work out: the
 * account, with its own key and the updater's public one, and the updater the other way round. So the updater can
 * open the pick when betting ends, and its owner can find it again on any device.
 */
export function pickSalt(ec, key, otherPublic, inviteKey) {
  const shared = ec.starkCurve.ProjectivePoint.fromHex('02' + hex(otherPublic).slice(2).padStart(64, '0')).multiply(BigInt(key)).toAffine().x;
  return sha256([...new TextEncoder().encode('privict-pick'), ...bytesOf(shared, 32), ...bytesOf(inviteKey, 32)]);
}
export const newSalt = () => BigInt('0x' + [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join(''));

/** The 2% fee, taken only from what the losing side staked, so winners always get their stake back. */
const feeFor = (m, yes) => { const fee = ((m.yes + m.no) * 200n) / 10000n, lost = yes ? m.no : m.yes; return fee < lost ? fee : lost; };
/** The creator earns 1% of the pool, and whoever is right about an open result earns 0.5%. */
export const creatorPart = (m, yes = m.outcome) => feeFor(m, yes) / 2n;
export const posterPart = (m, yes = m.outcome) => feeFor(m, yes) / 4n;

/** What a stake gets back from a shared pool if its side wins. */
export function payout(market, yes, amount) {
  const m = yes ? { yes: market.yes + amount, no: market.no } : { yes: market.yes, no: market.no + amount };
  return (amount * (m.yes + m.no - feeFor(m, yes))) / (yes ? m.yes : m.no);
}

/** What someone got, or will get, from a finished market, without their dispute deposit. */
export function winnings(m, position) {
  if (m.status === 'cancelled') return position.yes + position.no;
  const [pool, own] = m.outcome ? [m.yes, position.yes] : [m.no, position.no];
  return pool && own ? (own * (m.yes + m.no - feeFor(m, m.outcome) + (m.bondReturned ? 0n : m.bond))) / pool : 0n;
}

/** The YES share of a pool in percent, after adding `extra` to one side. */
export function share(m, yes = true, extra = 0n) {
  const y = m.yes + (yes ? extra : 0n), all = m.yes + m.no + extra;
  return all ? Math.round(Number((y * 1000n) / all) / 10) : m.guide;
}
