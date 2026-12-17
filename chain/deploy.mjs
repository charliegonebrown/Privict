// Puts the three contracts on Starknet. Run it from the Deploy workflow.
import { json } from 'starknet';
import { readFileSync } from 'node:fs';
import { STRK, u256 } from '../docs/starknet.js';
import { CHAIN_FILE, RPC, TOKEN, account, balance, connect, readJson, saveJson, say, strk } from './lib.mjs';

const NEEDED = 60n * STRK;

export async function deploy() {
  if (readJson(CHAIN_FILE) && process.env.REDEPLOY !== 'true') {
    say('Privict is already deployed. Tick "Start again" to deploy a new copy. Bets in the old one stay there.');
    return false;
  }
  const provider = await connect();
  const owner = account(provider, 'owner'), arbiter = account(provider, 'arbiter');
  const funds = await balance(owner.address);
  if (funds < NEEDED) {
    say(`### One step left\n\nSend at least **${strk(NEEDED)} test STRK** to this address, then run Deploy again:\n\n\`${owner.address}\`\n\nUse https://faucet.starknet.io and choose Sepolia. It has ${strk(funds)} STRK now. Never send real STRK to it.`);
    return false;
  }
  await owner.ensureDeployed();

  const classes = {};
  for (const name of ['PrivictMarket', 'PrivictPitches', 'PrivictGroups']) {
    const file = kind => json.parse(readFileSync(new URL(`../contracts/target/dev/privict_${name}.${kind}.json`, import.meta.url), 'utf8'));
    const result = await owner.declareIfNot({ contract: file('contract_class'), casm: file('compiled_contract_class') });
    if (result.transaction_hash) await provider.waitForTransaction(result.transaction_hash);
    classes[name] = result.class_hash;
    console.log(name, result.class_hash);
  }
  // One transaction, so either all three exist or none do.
  const { transaction_hash, contract_address } = await owner.deploy([
    { classHash: classes.PrivictMarket, constructorCalldata: [owner.address, owner.address, arbiter.address, TOKEN, ...u256(STRK), ...u256(5n * STRK), 200] },
    { classHash: classes.PrivictPitches, constructorCalldata: [owner.address, 10] },
    { classHash: classes.PrivictGroups, constructorCalldata: [TOKEN] },
  ]);
  const receipt = await provider.waitForTransaction(transaction_hash);
  if (receipt.execution_status === 'REVERTED') throw new Error(receipt.revert_reason);
  const [market, pitches, groups] = contract_address;
  saveJson(CHAIN_FILE, {
    network: 'Starknet Sepolia', chainId: '0x534e5f5345504f4c4941', rpc: RPC, explorer: 'https://sepolia.voyager.online',
    token: TOKEN, market, pitches, groups, markets: {},
  });
  say(`### Privict is on Starknet\n\n- Markets: \`${market}\`\n- Pitches: \`${pitches}\`\n- Groups: \`${groups}\`\n\nBalance left for running it: ${strk(await balance(owner.address))} test STRK.`);
  return true;
}

if (process.argv[1]?.endsWith('deploy.mjs')) await deploy();
