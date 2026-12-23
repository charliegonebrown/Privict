// New accounts and the money people add. An account's key is made in its owner's browser and never comes here. This
// puts the account on Starknet and sends it free test STRK, so nobody needs a wallet, an app or a faucet to start.
import { ec } from 'starknet';
import { Chain, FEE_RESERVE, STRK, tx } from '../docs/starknet.js';
import { TOKEN, RPC, addressOf, connect, deployAccount, exists, reason, welcomer } from './lib.mjs';

/** How much can be added at once, in STRK, and by one account in a day. The app offers the same amounts. Someone who judges a
 * group bet without betting asks for 0, and only gets enough for network fees. */
export const AMOUNTS = [5, 10, 25], A_DAY = 25;
// Friends in one house, or everyone on one mobile network, can look like one place. The daily total is what protects the balance.
const PLACE = 250, DAILY = Number(process.env.GIFTS_DAILY || 800), BATCH = 5;
const chain = new Chain({ rpc: RPC, token: TOKEN });

let day = '', given = 0, people = new Map(), places = new Map(), working = false, payer = null;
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
        if (await chain.balance(me.address) < need + STRK) throw Object.assign(new Error('empty'), { plain: 'The free test STRK has run out for now. More arrives soon, so try again in 10 minutes.' });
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

/** Returns [status, body]. `key` is the account's public key, and `ip` only slows one place down. */
export async function start(key, ip, amount) {
  if (off()) return [503, { error: "New accounts are switched off right now. You can still use a Starknet wallet." }];
  if (!validKey(key) || ![0, ...AMOUNTS].includes(amount)) return [400, { error: 'That request was incomplete. Reload the page and try again.' }];
  const today = new Date().toISOString().slice(0, 10), address = addressOf(key);
  if (today !== day) { day = today; given = 0; people = new Map(); places = new Map(); }
  // Even an account without money costs something, so it counts towards the daily total.
  const had = people.get(address) || 0, here = places.get(ip) || 0, cost = amount || 1;
  if (had + amount > A_DAY) return [429, { error: had < A_DAY ? `You can add up to ${A_DAY} test STRK a day, so ${A_DAY - had} more today.` : `You've added ${A_DAY} test STRK today, which is the most in a day. Come back tomorrow for more.` }];
  if (given + cost > DAILY || here + cost > PLACE) return [429, { error: "That's all the free test STRK for today. Come back tomorrow, or use a Starknet wallet." }];
  // Count before sending, so many requests at once can't slip past the limits.
  const count = sign => { given += sign * cost; people.set(address, (people.get(address) || 0) + sign * amount); places.set(ip, (places.get(ip) || 0) + sign * cost); };
  count(1);
  try {
    const known = await exists(await connect(), address), has = known ? await chain.balance(address) : 0n;
    const total = BigInt(amount) * STRK + (has < FEE_RESERVE ? FEE_RESERVE - has : 0n);
    if (known && !total) { count(-1); return [200, { address, hash: '', amount }]; }
    const hash = await ask([...(known ? [] : [deployAccount(key)]), tx.transfer({ token: TOKEN }, address, total)], total);
    console.log(`${known ? 'Added to an account' : 'New account'}: ${amount} test STRK (${given} of ${DAILY} today)`);
    return [200, { address, hash, amount }];
  } catch (error) {
    count(-1);
    console.log('Could not add money to an account: ' + reason(error).slice(0, 200));
    return [503, { error: error.plain || "That didn't work. Try again in a minute." }];
  }
}
