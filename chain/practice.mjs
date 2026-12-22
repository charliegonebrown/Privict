// Practice accounts: anyone can try Privict without a wallet. The key is made in the visitor's
// browser and never comes here. This puts the account on Starknet and sends it some test STRK.
import { ec } from 'starknet';
import { Chain, DAY, STRK, tx } from '../docs/starknet.js';
import { TOKEN, RPC, addressOf, connect, deployAccount, exists, reason, welcomer } from './lib.mjs';

const GIFT = 20n * STRK, REFILL = 10n * STRK, LOW = 3n * STRK;
const DAILY = Number(process.env.PRACTICE_DAILY || 40), PER_PERSON = 3, BATCH = 5;
const chain = new Chain({ rpc: RPC, token: TOKEN });

let day = '', given = 0, people = new Map(), refilled = new Map(), working = false, payer = null;
const queue = [];
const off = () => process.env.PRACTICE === 'off' || !process.env.PRIVICT_SECRET;
/** Shown to the admin. */
export const status = () => ({ on: !off(), today: given, daily: DAILY });

/** Sends what people asked for, a few at a time and never two at once, because each transaction needs the one before it. */
async function work() {
  if (working) return;
  working = true;
  try {
    const me = payer ||= welcomer(await connect()), provider = me.provider;
    while (queue.length) {
      const group = queue.splice(0, BATCH);
      try {
        const need = group.reduce((sum, g) => sum + g.amount, 0n);
        if (await chain.balance(me.address) < need + STRK) throw Object.assign(new Error('empty'), { plain: "Practice accounts have run out of test STRK. More arrives soon, so try again in 10 minutes." });
        const calls = group.flatMap(g => g.calls).map(c => ({ contractAddress: c.contract_address, entrypoint: c.entry_point, calldata: c.calldata }));
        const { transaction_hash: hash } = await me.execute(calls, { tip: 0n });
        group.forEach(g => g.resolve(hash));
        await provider.waitForTransaction(hash, { retryInterval: 1500 });
      } catch (error) { payer = null; group.forEach(g => g.reject(error)); }
    }
  } catch (error) { queue.splice(0).forEach(g => g.reject(error)); } finally { working = false; }
}
const ask = (calls, amount) => new Promise((resolve, reject) => { queue.push({ calls, amount, resolve, reject }); work(); });

const validKey = key => { try { return /^0x[0-9a-f]{1,64}$/i.test(key) && !!ec.starkCurve.ProjectivePoint.fromHex('02' + key.slice(2).padStart(64, '0')); } catch { return false; } };

/** Returns [status, body]. `ip` only slows one person down. The daily limit is what protects the balance. */
export async function start(key, ip) {
  if (off()) return [503, { error: "Practice accounts are switched off right now. You can still connect a wallet." }];
  if (!validKey(key)) return [400, { error: 'That request was incomplete. Reload the page and try again.' }];
  const today = new Date().toISOString().slice(0, 10), address = addressOf(key);
  if (today !== day) { day = today; given = 0; people = new Map(); }
  for (const [who, at] of refilled) if (Date.now() - at > DAY * 1000) refilled.delete(who);
  const busy = [429, { error: "That's all the practice STRK for today. Come back tomorrow, or connect a wallet." }];
  let counted = false;
  try {
    const known = await exists(await connect(), address);
    if (known) {
      if (await chain.balance(address) >= LOW) return [200, { address }];
      if (refilled.has(address)) return [429, { error: 'You can get more test STRK once a day.' }];
    } else if ((people.get(ip) || 0) >= PER_PERSON) return busy;
    if (given >= DAILY) return busy;
    // Count before sending, so many requests at once can't slip past the limit.
    given++; counted = true;
    if (known) refilled.set(address, Date.now()); else people.set(ip, (people.get(ip) || 0) + 1);
    const amount = known ? REFILL : GIFT;
    const hash = await ask([...(known ? [] : [deployAccount(key)]), tx.transfer({ token: TOKEN }, address, amount)], amount);
    console.log(`Practice account ${known ? 'topped up' : 'started'} (${given} of ${DAILY} today)`);
    return [200, { address, hash, amount: Number(amount / STRK) }];
  } catch (error) {
    if (counted) { given--; refilled.delete(address); }
    console.log('Could not start a practice account: ' + reason(error).slice(0, 200));
    return [503, { error: error.plain || "That didn't work. Try again in a minute, or connect a wallet." }];
  }
}
