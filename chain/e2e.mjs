// Runs the whole product against a local Starknet: deploy, list markets, then use the
// real app in a browser with a test wallet. Needs starknet-devnet (seed 0) on port 5050.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { chromium } from 'playwright';
import { Account } from 'starknet';
import { Chain, DAY, STRK, seal, tx } from '../docs/starknet.js';

process.env.RPC_URL = 'http://127.0.0.1:5050/rpc';
process.env.PRIVICT_SECRET = 'local test secret, never used anywhere real';
process.env.NEW_PER_RUN = '50';
const lib = await import('./lib.mjs');
const { deploy } = await import('./deploy.mjs');
const { keep } = await import('./keeper.mjs');

const originalFeed = lib.readJson(lib.FEED_FILE);
const step = name => console.log('\n== ' + name);
mkdirSync('shots', { recursive: true });
const rpc = (method, params) => fetch(process.env.RPC_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }).then(r => r.json()).then(r => { if (r.error) throw new Error(JSON.stringify(r.error)); return r.result; });

try {
  const provider = await lib.connect();
  const owner = lib.account(provider, 'owner');
  const people = (await rpc('devnet_getPredeployedAccounts', {})).map(p => new Account({ provider, address: p.address, signer: p.private_key }));
  assert.ok(people.length >= 10);
  const [alice, bob, judge, boss, friend] = people;
  await assert.rejects(deploy(), /public Starknet address/);
  process.env.ADMIN_ADDRESS = boss.address;
  step('asks for funds first');
  assert.equal(await deploy(), false);
  await rpc('devnet_mint', { address: owner.address, amount: 2000 * 1e18, unit: 'FRI' });
  step('deploys');
  assert.equal(await deploy(), true);
  assert.equal(await deploy(), false, 'second run does nothing');

  step('lists markets');
  const feed = structuredClone(originalFeed), later = h => new Date(Date.now() + h * 36e5).toISOString();
  feed.markets = feed.markets.filter(m => m.st === 'open').slice(0, 12).map((m, i) => ({ ...m, close: later(48 + i) }));
  lib.saveJson(lib.FEED_FILE, feed);
  await keep();
  let config = lib.readJson(lib.CHAIN_FILE);
  const chain = new Chain(config);
  let markets = await chain.markets();
  assert.equal(markets.length, 12);
  const [question] = (await chain.call(config.market, 'get_markets', [1, 1])).list(r => r.num());
  assert.ok(question > 0);
  await keep();
  assert.equal((await chain.markets()).length, 12, 'running twice adds nothing');

  // ---- browser
  const types = { html: 'text/html', js: 'text/javascript', json: 'application/json' };
  const server = createServer((req, res) => {
    const name = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html';
    try { const data = readFileSync(new URL('../docs/' + name, import.meta.url)); res.writeHead(200, { 'content-type': types[name.split('.').pop()] || 'text/plain' }).end(data); } catch { res.writeHead(404).end(); }
  }).listen(8080);
  const browser = await chromium.launch({ channel: 'chrome' }), errors = [];
  async function visit(person, viewport) {
    const context = await browser.newContext({ viewport }), page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.exposeFunction('walletRequest', async (type, params) => {
      if (type === 'wallet_requestAccounts') return [person.address];
      if (type === 'wallet_requestChainId') return config.chainId;
      if (type === 'wallet_addInvokeTransaction') return { transaction_hash: (await person.execute(params.calls.map(c => ({ contractAddress: c.contract_address, entrypoint: c.entry_point, calldata: c.calldata })))).transaction_hash };
      throw new Error('unexpected ' + type);
    });
    await page.addInitScript(() => { window.starknet_test = { id: 'test', name: 'Test wallet', request: ({ type, params }) => window.walletRequest(type, params) }; });
    await page.goto('http://127.0.0.1:8080/');
    await page.waitForSelector('#markets article');
    return page;
  }
  const done = async (page, words) => { await page.waitForFunction(w => document.querySelector('#toast').textContent.includes(w), words, { timeout: 60000 }).catch(async e => { throw new Error(`Waiting for "${words}". Dialog: ${await page.innerText('#dlg')}. Toast: ${await page.innerText('#toast')}`); }); };
  const tab = (page, id) => page.click(`#nav [data-id=${id}]`);
  const skip = async seconds => { await rpc('devnet_increaseTime', { time: seconds }); };

  step('Alice bets YES on a phone, Bob bets NO on a laptop');
  const phone = await visit(alice, { width: 390, height: 844 }), laptop = await visit(bob, { width: 1366, height: 850 });
  await phone.click('#wal'); await phone.waitForFunction(() => document.querySelector('#wal').textContent.includes('STRK'));
  await phone.screenshot({ path: 'shots/phone-home.png' });
  await phone.click('#markets article >> nth=0 >> [data-s=yes]');
  await phone.click('dialog [data-a=stake][data-id="2"]');
  await phone.screenshot({ path: 'shots/phone-slip.png' });
  await phone.click('dialog .main'); await done(phone, '10 STRK on YES');
  const betOn = (await chain.markets()).find(m => m.yes > 0n);
  assert.equal(betOn.yes, 10n * STRK);
  await laptop.click('#wal'); await laptop.waitForFunction(() => document.querySelector('#wal').textContent.includes('STRK'));
  await laptop.click(`#markets [data-a=bet][data-id="${betOn.id}"][data-s=no]`);
  await laptop.click('#right [data-a=stake][data-id="1"]'); await laptop.click('#right form .main'); await done(laptop, '2 STRK on NO');
  await laptop.screenshot({ path: 'shots/laptop.png' });
  assert.equal((await chain.markets())[betOn.id - 1].no, 2n * STRK);

  step('the admin wallet accepts control');
  assert.equal(await phone.evaluate(() => { location.hash = 'admin'; return document.querySelector('#v-admin').hidden; }), true, 'others cannot open the admin page');
  const office = await visit(boss, { width: 390, height: 844 });
  await office.click('#wal'); await office.waitForFunction(() => document.querySelector('#wal').textContent.includes('STRK'));
  await office.click('#wal'); await office.click('dialog [data-a=admin]');
  await office.click('[data-a=accept]'); await done(office, 'You now run Privict');
  let roles = await chain.roles();
  assert.ok(BigInt(roles.owner) === BigInt(boss.address) && BigInt(roles.pitchOwner) === BigInt(boss.address) && BigInt(roles.operator) === BigInt(owner.address) && BigInt(roles.arbiter) === BigInt(boss.address));
  const adminPage = async () => { await office.goto('http://127.0.0.1:8080/#admin'); await office.reload(); await office.waitForSelector('#v-admin:not([hidden]) .card'); };

  step('pitch, votes and approval');
  await tab(phone, 'pitch'); await phone.click('[data-a=newpitch] >> nth=0');
  await phone.fill('#p-q', 'Will a chess game between champions be drawn?'); await phone.fill('#p-s', 'FIDE result'); await phone.click('dialog form .main'); await done(phone, 'Pitch is open');
  await laptop.reload(); await laptop.waitForSelector('#markets article'); await tab(laptop, 'pitch'); await laptop.click('[data-a=vote]'); await done(laptop, 'Vote counted');
  for (const p of people.slice(2, 10)) await lib.send(p, tx.vote(config, 1, true));
  await phone.reload(); await phone.waitForSelector('#pitches article'); await phone.screenshot({ path: 'shots/phone-pitch.png' });
  await adminPage(); await office.screenshot({ path: 'shots/admin.png' });
  await office.click('[data-a=approve]'); await done(office, 'Pitch is live');
  await phone.reload(); await phone.fill('#q', 'chess'); await tab(phone, 'markets'); await phone.waitForSelector('#markets article');
  assert.match(await phone.innerText('#markets article'), /Will a chess game between champions be drawn/);
  await lib.send(alice, tx.bet(config, 13, true, STRK)); await lib.send(bob, tx.bet(config, 13, false, STRK));
  assert.equal((await chain.pitches())[0].marketId, 13);

  step('group bet');
  await tab(phone, 'groups'); await phone.click('[data-a=newgroup] >> nth=0');
  await phone.fill('#g-q', 'Will our team win on Sunday?'); await phone.fill('#g-name', 'Sunday crew'); await phone.fill('#g-j', judge.address);
  await phone.selectOption('#g-st', '5'); await phone.screenshot({ path: 'shots/phone-group-form.png' });
  await phone.click('dialog form .main'); await done(phone, 'Group created');
  await laptop.goto('http://127.0.0.1:8080/#g-1'); await laptop.reload();
  await laptop.waitForSelector('dialog form[data-f=join]'); await laptop.selectOption('#g-me', 'no'); await laptop.screenshot({ path: 'shots/laptop-join.png' });
  await laptop.click('dialog form .main'); await done(laptop, "You're in");
  const group = await chain.group(1, bob.address);
  assert.equal(group.members, 2); assert.ok(group.me.joined); assert.equal(group.me.opened, false);
  await phone.reload(); await phone.waitForSelector('#groups article'); await phone.screenshot({ path: 'shots/phone-group.png' });

  step('results, payout and dispute');
  const source = feed.markets.find(m => m.id === config.markets[betOn.id].pm); Object.assign(source, { st: 'done', r: 'yes' });
  feed.markets.find(m => m !== source).st = 'locked';
  lib.saveJson(lib.FEED_FILE, feed);
  await skip(DAY + 60);
  await keep();
  markets = await chain.markets();
  assert.equal(markets[betOn.id - 1].status, 'proposed');
  assert.equal(markets.filter(m => m.status === 'open' && m.close <= markets[betOn.id - 1].stageAt).length, 1, 'locked market stopped betting');
  await laptop.goto('http://127.0.0.1:8080/#bets'); await laptop.reload(); await laptop.waitForSelector('#bets [data-a=dispute]');
  await laptop.click('#bets [data-a=dispute]'); await laptop.click('[data-a=disputeyes]'); await done(laptop, 'Dispute sent');
  await adminPage(); await office.click('[data-a=rule][data-s=yes]'); await office.click('[data-a=ruleyes]'); await done(office, 'Final result');
  await phone.goto('http://127.0.0.1:8080/#bets'); await phone.reload(); await phone.waitForSelector('#bets [data-a=claim]'); await phone.screenshot({ path: 'shots/phone-win.png' });
  // Pool 12, fee 0.24, plus Bob's lost 5 STRK deposit.
  assert.match(await phone.innerText('#bets [data-a=claim]'), /16\.76/);
  await phone.click('#bets [data-a=claim]'); await done(phone, 'Collected');
  assert.equal((await chain.positions(alice.address, 13))[betOn.id - 1].claimed, true);

  step('group result');
  await lib.send(judge, tx.group(config, 'judge', [1, 1]));
  await phone.goto('http://127.0.0.1:8080/#groups'); await phone.reload(); await phone.waitForSelector('[data-a=openpick]'); await phone.click('[data-a=openpick]'); await done(phone, 'Pick opened');
  await skip(3 * DAY + 60); await keep();
  await phone.reload(); await phone.waitForSelector('[data-a=gclaim]'); assert.match(await phone.innerText('[data-a=gclaim]'), /10 STRK/);
  await phone.click('[data-a=gclaim]'); await done(phone, 'Collected');
  assert.equal(await seal(alice.address, true, 5n) === await seal(alice.address, false, 5n), false);

  step('the admin settles a pitched market, takes fees and hands over');
  await skip(12 * DAY); await adminPage();
  await office.click('[data-a=post][data-id="13"][data-s=no]'); await office.click('[data-a=postyes]'); await done(office, 'Result posted');
  await skip(DAY + 60); await keep();
  assert.equal((await chain.markets())[12].status, 'settled');
  await adminPage(); await office.click('[data-a=fees]'); await done(office, 'Fees collected');
  assert.equal((await chain.roles()).fees, 0n);
  await office.fill('#a-arbiter', friend.address); await office.click('form[data-f=arbiter] button'); await done(office, 'Arbiter changed');
  await office.fill('#a-owner', alice.address); await office.click('form[data-f=handover] button'); await done(office, 'Invitation sent');
  await adminPage(); await office.click('[data-a=uninvite]'); await done(office, 'Invitation withdrawn');
  roles = await chain.roles();
  assert.ok(BigInt(roles.arbiter) === BigInt(friend.address) && BigInt(roles.invited) === 0n && BigInt(roles.owner) === BigInt(boss.address));

  step('a missing question is called off');
  feed.markets = feed.markets.filter(m => m !== feed.markets.at(-1)); lib.saveJson(lib.FEED_FILE, feed); await keep();
  assert.ok((await chain.markets()).some(m => m.status === 'cancelled'));

  for (const page of [phone, laptop, office]) assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
  assert.deepEqual(errors, []);
  await browser.close(); server.close();
  console.log('\nEverything works.');
} finally {
  lib.saveJson(lib.FEED_FILE, originalFeed);
  rmSync(lib.CHAIN_FILE, { force: true });
}
process.exit(0);
