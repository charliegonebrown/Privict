// Checks that the public Sepolia nodes, the test token and the account class are reachable.
import { Chain, STRK } from '../docs/starknet.js';
import { RPC, TOKEN } from './lib.mjs';
import { findNew } from './polymarket.mjs';
let good = 0;
for (const url of RPC) try {
  const chain = new Chain({ rpc: [url], token: TOKEN });
  const cors = (await fetch(url, { method: 'OPTIONS', headers: { origin: 'https://charliegonebrown.github.io', 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' } })).headers.get('access-control-allow-origin');
  await chain.rpc('starknet_getClass', { block_id: 'latest', class_hash: '0x5b4b537eaa2399e3aa99c4e2e0208ebd6c71bc1467938cd52c798c601e43564' });
  console.log('OK', url, BigInt(await chain.rpc('starknet_chainId', [])).toString(16) === '534e5f5345504f4c4941' ? 'Sepolia' : 'WRONG CHAIN', 'browser access:', cors, 'token holds', (await chain.balance(TOKEN)) >= 0n);
  good++;
} catch (error) { console.log('FAILED', url, String(error.message).slice(0, 200)); }
if (!good) process.exit(1);
const found = await findNew([], new Set(), Date.now(), 50);
console.log(`Polymarket: ${found.length} questions`);
for (const m of found) console.log(`  [${m.c}] ${m.p}% ${m.q}`);
if (found.length < 10) process.exit(1);
