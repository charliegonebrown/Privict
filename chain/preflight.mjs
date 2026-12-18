// Checks that the public Sepolia nodes, the test token and the account class are reachable.
import { Chain, STRK } from '../docs/starknet.js';
import { RPC, TOKEN } from './lib.mjs';
import { searchQuery, suggest } from '../docs/match.js';
import { findNew, get } from './polymarket.mjs';
let good = 0;
for (const url of RPC) try {
  const chain = new Chain({ rpc: [url], token: TOKEN });
  const cors = (await fetch(url, { method: 'OPTIONS', headers: { origin: 'https://charliegonebrown.github.io', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } })).headers.get('access-control-allow-origin');
  await chain.rpc('starknet_getClass', { block_id: 'latest', class_hash: '0x5b4b537eaa2399e3aa99c4e2e0208ebd6c71bc1467938cd52c798c601e43564' });
  console.log('OK', url, BigInt(await chain.rpc('starknet_chainId', [])).toString(16) === '534e5f5345504f4c4941' ? 'Sepolia' : 'WRONG CHAIN', 'browser access:', cors, 'token holds', (await chain.balance(TOKEN)) >= 0n);
  good++;
} catch (error) { console.log('FAILED', url, String(error.message).slice(0, 200)); }
if (!good) process.exit(1);
// Private betting relies on Starknet's shared privacy contracts answering in the expected shape.
const sepolia = new Chain({ rpc: RPC, token: TOKEN, chainId: '0x534e5f5345504f4c4941' });
const [one, two] = [await sepolia.shadowAddress('0x1234'), await sepolia.shadowAddress('0x1235')];
console.log('Private betting addresses:', one, two, 'privacy fee:', Number(await sepolia.privacyFee()) / 1e18, 'STRK');
if (one === two) process.exit(1);
const found = await findNew([], new Set(), Date.now(), 50);
console.log(`Polymarket: ${found.length} questions`);
for (const m of found) console.log(`  [${m.c}] ${m.p}% ${m.q}`);
if (found.length < 10) process.exit(1);
// Every question we list should be found again by searching for its own words.
let matched = 0; const tried = found.slice(0, 12);
for (const m of tried) {
  const [best] = suggest(await get('/public-search' + searchQuery(m.q)), m.q, Date.now() / 1000);
  if (best?.exact && best.pm === m.pm) matched++; else console.log('  no exact match for:', m.q, '->', best?.q);
}
console.log(`Search matched ${matched} of ${tried.length}`);
if (matched < tried.length * 0.7) process.exit(1);
