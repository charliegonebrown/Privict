// Runs the whole product against a local Starknet: deploy, list markets, then use the
// real app in a browser with a test wallet. Needs starknet-devnet (seed 0) on port 5050.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { Account } from 'starknet';
import { review } from './review.mjs';
import { Chain, DAY, PRIVACY, STRK, hex, seal, tx } from '../docs/starknet.js';

process.env.RPC_URL = 'http://127.0.0.1:5050/rpc';
process.env.PRIVICT_SECRET = 'local test secret, never used anywhere real';
process.env.POLYMARKET_API = 'http://127.0.0.1:8099';
Object.assign(process.env, { TELEGRAM_API: 'http://127.0.0.1:8098', TELEGRAM_TOKEN: 'test', TELEGRAM_CHAT: '@test' });
const sentAlerts = [];
createServer((req, res) => { let body = ''; req.on('data', d => body += d).on('end', () => { sentAlerts.push(JSON.parse(body).text); res.end('{}'); }); }).listen(8098);
const lib = await import('./lib.mjs');
const { run } = await import('./updater.mjs');

// A stand-in for Polymarket: 12 questions across categories.
const later = h => new Date(Date.now() + h * 36e5).toISOString();
const topics = { sports: ['Will Rovers win the cup final?', 'Will the tennis final go to five sets?', 'Will a rookie top the scoring chart?'], crypto: ['Will Bitcoin reach a new high?', 'Will Ethereum fees double?'], politics: ['Will the budget pass by spring?', 'Will turnout beat the last vote?'], geopolitics: ['Will the two countries sign a treaty?'], movies: ['Will the space film open first?', 'Will the sequel score above 80?'], tech: ['Will the new phone launch early?', 'Will the rocket fly again soon?'] };
let n = 0;
const questions = Object.entries(topics).flatMap(([tag, list]) => list.map(question => ({ tag, title: 'Event ' + ++n, m: { id: String(1000 + n), question, outcomes: '["Yes","No"]', outcomePrices: '["0.6","0.4"]', active: true, closed: false, acceptingOrders: true, endDate: later(48 + n), volumeNum: 100 - n, resolutionSource: 'https://www.example.org/x' } })));
createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/public-search') return res.end(JSON.stringify({ events: questions.filter(q => q.tag === 'pitched').map(q => ({ title: q.title, markets: [q.m] })) }));
  const id = url.pathname.match(/^\/markets\/(\d+)$/)?.[1], found = questions.find(q => q.m.id === id);
  if (id && !found) return res.writeHead(404).end();
  res.end(JSON.stringify(id ? found.m : questions.filter(q => q.tag === url.searchParams.get('tag_slug')).map(q => ({ slug: 'e', title: q.title, markets: [q.m] }))));
}).listen(8099);
const keep = async () => { const result = await run({ limit: 50 }); assert.equal(result?.failed, 0); return result; };

const CHAIN_FILE = new URL('../docs/chain.json', import.meta.url);
rmSync(CHAIN_FILE, { force: true }); // the live site's addresses; this test deploys its own
const step = name => console.log('\n== ' + name);
mkdirSync('shots', { recursive: true });
const rpc = (method, params) => fetch(process.env.RPC_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }).then(r => r.json()).then(r => { if (r.error) throw new Error(JSON.stringify(r.error)); return r.result; });

try {
  const provider = await lib.connect();
  const owner = lib.updater(provider);
  const people = (await rpc('devnet_getPredeployedAccounts', {})).map(p => new Account({ provider, address: p.address, signer: p.private_key }));
  assert.ok(people.length >= 10);
  const [alice, bob, judge, boss, friend] = people;
  await assert.rejects(run(), /public Starknet address/);
  process.env.ADMIN_ADDRESS = boss.address;
  step('asks for funds first');
  assert.equal(await run(), null);
  await rpc('devnet_mint', { address: owner.address, amount: 2000 * 1e18, unit: 'FRI' });
  step('deploys and lists markets');
  const { config } = await keep();
  writeFileSync(CHAIN_FILE, JSON.stringify(config));
  const chain = new Chain(config);
  let markets = await chain.markets();
  assert.equal(markets.length, 12);
  const first = (await chain.details(1, 12))[0];
  assert.ok(first.pm && first.q.endsWith('?') && first.c === 'Sport' && first.guide === 60 && first.e.startsWith('Event'));
  await keep();
  assert.equal((await chain.markets()).length, 12, 'running twice adds nothing');
  rmSync(CHAIN_FILE);
  assert.deepEqual((await keep()).config, config, 'finds the same contracts without a saved file');
  writeFileSync(CHAIN_FILE, JSON.stringify(config));

  // ---- browser
  const types = { html: 'text/html', css: 'text/css', svg: 'image/svg+xml', js: 'text/javascript', json: 'application/json' };
  // The AI service answers with a fixed reply. Everything around it is the real code.
  const fine = { unknown: true, clear: true, source: true, timing: true, new: true, allowed: true };
  let aiSays = () => fine;
  process.env.ANTHROPIC_API_KEY = 'test'; process.env.TRIES_FILE = '/tmp/privict-e2e-tries.json'; rmSync(process.env.TRIES_FILE, { force: true }); process.env.CLAUDE_URL = 'http://127.0.0.1:8101/';
  createServer((req, res) => { let body = ''; req.on('data', d => body += d).on('end', () => {
    assert.match(body, /PITCH>>>/);
    res.end(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'web_search_tool_result', content: [{ url: 'https://www.fide.com/x', title: 'FIDE calendar' }] }, { type: 'text', text: JSON.stringify({ advice: 'approve', why: 'The <b>game</b> has not been played yet.', checks: aiSays(body), better: '', pages: ['https://www.fide.com/x'] }) }] }));
  }); }).listen(8101);
  const server = createServer((req, res) => {
    if (req.url.startsWith('/review/')) return res.end(JSON.stringify(review(Number(req.url.split('/')[2]))[1]));
    if (req.url.startsWith('/find?')) return fetch(process.env.POLYMARKET_API + '/public-search' + req.url.slice(5)).then(r => r.text()).then(t => res.end(t)); // Vercel does this on the live site
    const name = new URL(req.url, 'http://x').pathname.slice(1) || 'index.html';
    try { const data = readFileSync(new URL('../docs/' + name, import.meta.url)); res.writeHead(200, { 'content-type': types[name.split('.').pop()] || 'text/plain' }).end(data); } catch { res.writeHead(404).end(); }
  }).listen(8080);
  const browser = await chromium.launch({ channel: 'chrome' }), errors = [], privateRequests = [];
  const asCalls = calls => calls.map(c => ({ contractAddress: c.contract_address, entrypoint: c.entry_point, calldata: c.calldata }));
  // `hidden` gives this person a wallet with a private balance. That account stands in for their private betting address.
  async function visit(person, viewport, hidden) {
    const context = await browser.newContext({ viewport }), page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    await page.exposeFunction('walletRequest', async (type, params) => {
      if (type === 'wallet_requestAccounts') return [person.address];
      if (type === 'wallet_requestChainId') return config.chainId;
      if (type === 'wallet_addInvokeTransaction') return { transaction_hash: (await person.execute(asCalls(params.calls))).transaction_hash };
      if (type === 'wallet_supportedWalletApi') return hidden ? ['0.7.2', '0.10.4'] : ['0.7.2'];
      if (hidden && type === 'wallet_strk20ShadowAccountCommitment') { assert.deepEqual(params, { dapp_name: 'privict' }); return '0xabc'; }
      if (hidden && type === 'wallet_strk20InvokeTransaction') {
        privateRequests.push(params.actions);
        const fund = params.actions.find(a => a.type === 'withdraw'), run = params.actions.at(-1);
        if (fund) await lib.send(person, [tx.transfer(config, fund.recipient, BigInt(fund.amount))]);
        return { transaction_hash: (await hidden.execute(asCalls(run.calls))).transaction_hash };
      }
      throw new Error('unexpected ' + type);
    });
    await page.addInitScript(() => { window.starknet_test = { id: 'test', name: 'Test wallet', request: ({ type, params }) => window.walletRequest(type, params) }; });
    if (hidden) await page.route('**/rpc', async route => {
      const body = route.request().method() === 'POST' ? route.request().postDataJSON() : null, to = body?.method === 'starknet_call' ? hex(body.params.request.contract_address) : '';
      const result = { [PRIVACY[hex(config.chainId)].shadows]: ['0x1', '0x0', hex(hidden.address), '0x0'], [PRIVACY[hex(config.chainId)].pool]: [hex(2n * STRK)] }[to];
      return result ? route.fulfill({ headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: 1, result }) }) : route.continue();
    });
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
  await laptop.click(`#v-markets [data-a=bet][data-id="${betOn.id}"][data-s=no]`);
  await laptop.click('#right [data-a=stake][data-id="1"]'); await laptop.click('#right form .main'); await done(laptop, '2 STRK on NO');
  await laptop.screenshot({ path: 'shots/laptop.png' });
  assert.equal((await chain.markets())[betOn.id - 1].no, 2n * STRK);

  step('connecting a wallet');
  const android = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36';
  async function bare(setup, agent) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, ...(agent && { userAgent: agent }) }), page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    if (setup) await page.addInitScript(setup, [alice.address, config.chainId]);
    await page.goto('http://127.0.0.1:8080/'); await page.waitForSelector('#markets article'); return page;
  }
  const connected = page => page.waitForFunction(() => document.querySelector('#wal').textContent.includes('STRK'), null, { timeout: 20000 });
  const none = await bare(null, android); await none.click('#wal'); await none.waitForSelector('[data-app=braavos]');
  assert.equal(await none.getAttribute('[data-app=braavos]', 'href'), 'https://link.braavos.app/dapp/127.0.0.1:8080'); assert.match(await none.getAttribute('[data-app=xverse]', 'href'), /^https:\/\/connect\.xverse\.app\/browser\?url=http%3A/);
  const desk = await bare(); await desk.click('#wal'); await desk.waitForFunction(() => document.querySelector('#dlg').textContent.includes('No wallet found'));
  // A wallet that appears only after the click still connects without another click.
  const slow = await bare(([a, c]) => addEventListener('click', () => setTimeout(() => { window.starknet_late = { id: 'late', name: 'Late', request: async ({ type }) => type === 'wallet_requestAccounts' ? [a] : c }; }, 400), { once: true }));
  await slow.click('#wal'); await connected(slow);
  // A wallet that announces itself, and the one used last time is chosen over the other.
  const two = ([a, c]) => { const request = async ({ type }) => type === 'wallet_requestAccounts' ? [a] : c; window.starknet_a = { id: 'a', name: 'First', request }; const w = { name: 'Second', features: { 'starknet:walletApi': { id: 'b', request } } }, tell = api => api.register(w); addEventListener('wallet-standard:app-ready', e => tell(e.detail)); };
  const both = await bare(two); await both.click('#wal'); await both.waitForSelector('[data-a=pick]'); assert.equal(await both.locator('[data-a=pick]').count(), 2); await both.click('[data-a=pick][data-id="1"]'); await connected(both);
  assert.equal(await both.evaluate(() => localStorage.getItem('privict-wallet')), 'b'); await both.reload(); await connected(both);
  // Inside a wallet app's browser it connects by itself, but not again after a disconnect.
  const inside = await bare(([a, c]) => { window.starknet_x = { id: 'x', name: 'X', request: async ({ type }) => type === 'wallet_requestAccounts' ? [a] : c }; }, android);
  await connected(inside); await inside.click('#wal'); await inside.click('dialog [data-a=disconnect]'); await inside.reload(); await inside.waitForSelector('#markets article'); await inside.waitForTimeout(1500);
  assert.match(await inside.innerText('#wal'), /Connect/);

  step('a private bet');
  await phone.click('#markets article >> nth=0 >> [data-s=yes]'); await phone.click('dialog [data-a=hide]');
  await phone.waitForFunction(() => document.querySelector('#dlg').textContent.includes('needs Ready X or Xverse')); await phone.click('dialog [data-a=shut]');
  const shade = people[5], quiet = await visit(friend, { width: 390, height: 844 }, shade), last = (await chain.details(1, 12)).findIndex(d => d.pm === '1012') + 1;
  await quiet.click('#wal'); await quiet.waitForFunction(() => document.querySelector('#wal').textContent.includes('STRK'));
  await quiet.goto(`http://127.0.0.1:8080/#m-${last}`); await quiet.reload(); await quiet.waitForFunction(() => document.querySelector('#wal').textContent.includes('STRK'));
  await quiet.click(`#v-market [data-a=bet][data-s=no]`); await quiet.click('dialog [data-a=stake][data-id="1"]'); await quiet.click('dialog [data-a=hide]');
  await quiet.waitForSelector('dialog [data-a=hide][aria-checked=true]'); assert.match(await quiet.innerText('dialog'), /costs 2 STRK/); await quiet.screenshot({ path: 'shots/phone-private.png' });
  await quiet.click('dialog .main'); await done(quiet, '2 STRK on NO, privately');
  assert.deepEqual(privateRequests[0].map(a => a.type), ['withdraw', 'shadow_account_invoke']);
  assert.deepEqual(privateRequests[0][1].collect_policy, { type: 'exact', amount: '0x0' });
  assert.equal((await chain.positions(friend.address, 12))[last - 1].no, 0n, 'the wallet itself has no bet');
  assert.equal((await chain.positions(shade.address, 12))[last - 1].no, 2n * STRK);
  const back = await visit(people[6], { width: 390, height: 844 });
  await lib.send(people[6], tx.bet(config, last, false, STRK)); // collected at the end, as if from an earlier contract
  await tab(quiet, 'bets'); assert.match(await quiet.innerText('#bets'), /2 STRK on NO \(private\)/); await quiet.screenshot({ path: 'shots/phone-private-bets.png' });

  step('market pages, sorting and help');
  await phone.mouse.move(5, 5); await phone.evaluate(() => document.activeElement.blur());
  await phone.waitForFunction(() => document.querySelector('#feat').scrollLeft > 100, null, { timeout: 25000 }); // the top cards take turns
  assert.equal(await phone.locator('#feat .feature').count(), 5);
  await laptop.click('.feature h2 a'); await laptop.waitForSelector('#v-market:not([hidden]) .steps'); assert.match(await laptop.innerText('#v-market'), /Your bet:[\s\S]*2 STRK on NO/); await laptop.screenshot({ path: 'shots/laptop-market.png' });
  await laptop.reload(); await laptop.waitForSelector('#v-market .split'); await laptop.click('.back'); await laptop.waitForSelector('#v-markets:not([hidden])');
  await laptop.click('[data-a=sort][data-id=ended]'); assert.match(await laptop.innerText('#markets'), /No ended markets yet/); await laptop.click('[data-a=sort][data-id=popular]');
  await laptop.click('footer a[href="#help-results"]'); await laptop.waitForSelector('#help-results'); await laptop.goto('http://127.0.0.1:8080/#markets'); await laptop.reload(); await laptop.waitForSelector('#markets article');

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
  await tab(phone, 'pitch'); await phone.click('#v-pitch [data-a=newpitch] >> nth=0');
  await phone.fill('#p-q', 'Will a chess game between champions be drawn this year?'); await phone.fill('#p-s', 'Official source'); await phone.fill('#p-l', 'Game result, last move'); await phone.click('dialog form .main');
  await phone.waitForFunction(() => document.querySelector('#err').textContent.includes('"this year" isn\'t exact')); await phone.fill('#p-q', 'Will a chess game between champions be drawn by December 31, 2035?'); await phone.click('dialog form .main');
  await phone.waitForFunction(() => document.querySelector('#err').textContent.includes('Enter the website')); await phone.fill('#p-s', 'https://www.fide.com/games'); await phone.screenshot({ path: 'shots/phone-pitch-form.png' }); await phone.click('dialog form .main'); await done(phone, 'Pitch is open');
  await laptop.reload(); await laptop.waitForSelector('#markets article'); await tab(laptop, 'pitch'); await laptop.click('[data-a=vote]'); await done(laptop, 'Vote counted');
  for (const p of people.slice(2, 10)) await lib.send(p, tx.vote(config, 1, true));
  await phone.reload(); await phone.waitForSelector('#pitches article'); await phone.screenshot({ path: 'shots/phone-pitch.png' });
  aiSays = () => ({ ...fine, clear: null }); await keep(); aiSays = () => fine;
  assert.equal((await chain.reviews(1))[0].referred, true, 'an unclear pitch goes to the admin'); assert.equal((await chain.pitches())[0].status, 'voting');
  await adminPage(); assert.match(await office.innerText('#v-admin'), /The AI passed this to you\. The AI couldn't settle this/); await office.screenshot({ path: 'shots/admin.png' });
  await office.click('[data-a=approve]'); await office.waitForFunction(() => document.querySelector('#dlg').textContent.includes('No match found')); await office.waitForFunction(() => document.querySelector('#dlg').textContent.includes('AI advice: looks good'));
  assert.match(await office.innerText('[data-advice]'), /The <b>game<\/b> has not/); assert.equal(await office.getAttribute('[data-advice] a', 'href'), 'https://www.fide.com/x'); await office.screenshot({ path: 'shots/admin-advice.png' }); await office.click('[data-a=approveown]'); await done(office, 'Pitch is live');
  await phone.reload(); await phone.waitForSelector('#pitches article'); await tab(phone, 'markets'); await phone.fill('#q', 'chess'); await phone.waitForSelector('#markets article');
  assert.match(await phone.innerText('#markets article'), /Will a chess game between champions be drawn/);
  await lib.send(alice, tx.bet(config, 13, true, STRK)); await lib.send(bob, tx.bet(config, 13, false, STRK));
  assert.equal((await chain.pitches())[0].marketId, 13);

  step('group bet');
  await tab(phone, 'groups'); await phone.click('#v-groups [data-a=newgroup] >> nth=0');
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
  const listed = await chain.details(1, 12), source = questions.find(q => q.m.id === listed[betOn.id - 1].pm);
  Object.assign(source.m, { closed: true, outcomePrices: '["1","0"]' });
  questions.find(q => q !== source).m.acceptingOrders = false;
  await skip(DAY + 60);
  await keep();
  markets = await chain.markets();
  assert.equal(markets[betOn.id - 1].status, 'proposed');
  assert.ok(sentAlerts.length === 1 && sentAlerts[0].startsWith('Result posted: YES') && sentAlerts[0].includes(listed[betOn.id - 1].q), 'one Telegram alert');
  await laptop.goto('http://127.0.0.1:8080/'); await laptop.reload(); await laptop.waitForSelector('#alerts [data-a=checkresults]');
  assert.match(await laptop.innerText('#alerts'), /Result posted: YES[\s\S]*You picked the other side/); await laptop.screenshot({ path: 'shots/laptop-alert.png' });
  assert.ok(!(await office.isVisible('#alerts')), 'people who did not bet see no alert');
  await laptop.click('#alerts [data-a=checkresults]'); await laptop.waitForSelector('#bets [data-a=dispute]'); assert.ok(!(await laptop.isVisible('#alerts')));
  assert.equal(markets.filter(m => m.status === 'open' && m.close <= markets[betOn.id - 1].stageAt).length, 1, 'locked market stopped betting');
  await laptop.goto('http://127.0.0.1:8080/#bets'); await laptop.reload(); await laptop.waitForSelector('#bets [data-a=dispute]');
  await laptop.click('#bets [data-a=dispute]'); await laptop.click('[data-a=disputeyes]'); await done(laptop, 'Dispute sent');
  await adminPage(); await office.click('[data-a=rule][data-s=yes]'); await office.click('[data-a=ruleyes]'); await done(office, 'Final result');
  await phone.goto('http://127.0.0.1:8080/#bets'); await phone.reload(); await phone.waitForSelector('#bets [data-a=claim]'); await phone.screenshot({ path: 'shots/phone-win.png' });
  // Pool 12, fee 0.24, plus Bob's lost 5 STRK deposit.
  assert.match(await phone.innerText('#bets [data-a=claim]'), /16\.76/);
  await phone.click('#bets [data-a=claim]'); await done(phone, 'Collected');
  assert.equal((await chain.positions(alice.address, 13))[betOn.id - 1].claimed, true);

  await run({ limit: 50 }); assert.ok(sentAlerts.length >= 1);

  step('group result');
  await lib.send(judge, tx.group(config, 'judge', [1, 1]));
  await phone.goto('http://127.0.0.1:8080/#groups'); await phone.reload(); await phone.waitForSelector('[data-a=openpick]'); await phone.click('[data-a=openpick]'); await done(phone, 'Pick opened');
  await skip(3 * DAY + 60); await keep();
  await phone.reload(); await phone.waitForSelector('[data-a=gclaim]'); assert.match(await phone.innerText('[data-a=gclaim]'), /10 STRK/);
  await phone.click('[data-a=gclaim]'); await done(phone, 'Collected');
  assert.equal(await seal(alice.address, true, 5n) === await seal(alice.address, false, 5n), false);

  step('anyone posts a pitched result, the admin rules on the dispute, and takes fees');
  await skip(12 * DAY); await adminPage();
  assert.ok(!(await office.isVisible('[data-a=post]')), 'the arbiter cannot post');
  const pitchedMarket = (await chain.markets())[12]; assert.ok(pitchedMarket.creatorBet && pitchedMarket.openResults && BigInt(pitchedMarket.creator) === BigInt(alice.address));
  await phone.goto('http://127.0.0.1:8080/#bets'); await phone.reload(); await phone.waitForSelector('#bets [data-a=post][data-id="13"]'); await phone.screenshot({ path: 'shots/phone-post.png' });
  await phone.click('#bets [data-a=post][data-id="13"][data-s=yes]'); await phone.click('[data-a=postyes]'); await done(phone, 'Result posted');
  const told = sentAlerts.length; await keep(); assert.ok(sentAlerts.length > told, 'bettors hear about results that other people post');
  await laptop.goto('http://127.0.0.1:8080/#bets'); await laptop.reload(); await laptop.waitForSelector('#bets [data-a=dispute][data-id="13"]');
  assert.match(await laptop.innerText('#bets'), /has bet on it|Result posted: YES/);
  await laptop.click('#bets [data-a=dispute][data-id="13"]'); await laptop.click('[data-a=disputeyes]'); await done(laptop, 'Dispute sent');
  await adminPage(); const wallets = () => Promise.all([chain.balance(alice.address), chain.balance(bob.address)]), [a0, b0] = await wallets();
  await office.click('[data-a=rule][data-id="13"][data-s=no]'); await office.click('[data-a=ruleyes]'); await done(office, 'Final result');
  const [a1, b1] = await wallets(); // pool 2 STRK, fee 0.04
  assert.equal(a1 - a0, STRK / 50n, 'the creator earns half of the fee'); assert.equal(b1 - b0, 5n * STRK + STRK / 100n, 'the disputer gets the lost deposit and the reward');
  assert.equal((await chain.markets())[12].status, 'settled');
  await adminPage(); await office.click('[data-a=fees]'); await done(office, 'Fees collected');
  assert.equal((await chain.roles()).fees, 0n);
  await office.fill('#a-arbiter', friend.address); await office.click('form[data-f=arbiter] button'); await done(office, 'Arbiter changed');
  await office.fill('#a-owner', alice.address); await office.click('form[data-f=handover] button'); await done(office, 'Invitation sent');
  await adminPage(); await office.click('[data-a=uninvite]'); await done(office, 'Invitation withdrawn');
  roles = await chain.roles();
  assert.ok(BigInt(roles.arbiter) === BigInt(friend.address) && BigInt(roles.invited) === 0n && BigInt(roles.owner) === BigInt(boss.address));

  step('a pitch matched to Polymarket settles by itself');
  const ends = new Date((await chain.now() + 20 * DAY) * 1000).toISOString();
  const topic = { tag: 'pitched', title: 'Harbour bridge', m: { ...questions[0].m, id: '2001', question: 'Harbour bridge reopened before 5,000 crossings?', outcomePrices: '["0.4","0.6"]', closed: false, acceptingOrders: true, endDate: ends } };
  questions.unshift(topic);
  await phone.reload(); await phone.waitForSelector('#pitches article', { state: 'attached' }); await tab(phone, 'pitch'); await phone.click('#v-pitch [data-a=newpitch] >> nth=0');
  await phone.fill('#p-q', 'Will the harbour bridge be reopened before 4,000 crossings?'); await phone.press('#p-q', 'Tab');
  await phone.waitForSelector('#p-m .note'); await phone.screenshot({ path: 'shots/phone-match.png' });
  await phone.click('[data-a=usematch]'); assert.equal(await phone.inputValue('#p-q'), topic.m.question); assert.ok(await phone.isDisabled('#p-d'));
  await phone.fill('#p-q', 'Will something else happen?'); assert.ok(!(await phone.isDisabled('#p-d')), 'new wording undoes the match');
  await phone.fill('#p-q', 'harbour bridge reopened before 5k crossings?'); await phone.press('#p-q', 'Tab');
  await phone.waitForSelector('#p-m .main'); await phone.click('[data-a=usematch]'); await phone.click('dialog form .two:last-child .main'); await done(phone, 'Pitch is open');
  for (const p of people.slice(1, 10)) await lib.send(p, tx.vote(config, 2, true));
  await adminPage(); await office.click('[data-a=approve]'); await office.waitForSelector('[data-a=approvematch].main'); await office.screenshot({ path: 'shots/admin-match.png' });
  await office.click('[data-a=approvematch]'); await done(office, 'post automatically');
  const id = (await chain.pitches())[1].marketId, [label] = await chain.details(id, id);
  assert.ok(label.pm === '2001' && label.q === topic.m.question && label.s === 'Polymarket result');
  assert.equal((await chain.markets())[id - 1].close, Math.floor(Date.parse(ends) / 1000));
  await lib.send(alice, tx.bet(config, id, true, STRK)); await lib.send(bob, tx.bet(config, id, false, STRK));
  Object.assign(topic.m, { closed: true, outcomePrices: '["1","0"]' }); await keep();
  let own = (await chain.markets())[id - 1]; assert.ok(own.status === 'proposed' && own.outcome, 'the updater posts the result');
  await skip(DAY + 60); const early = await chain.balance(alice.address); await keep();
  assert.equal((await chain.markets())[id - 1].status, 'settled');
  assert.equal((await chain.balance(alice.address)) - early, STRK / 50n, 'the creator is paid on matched pitches too');

  step('the AI lists and rejects pitches by itself');
  const later = await chain.now() + 20 * DAY, pitched = (await chain.pitches()).length, put = async q => { await lib.send(alice, tx.pitch(config, q, 'fide.com: Game result, last move', 'World', later)); const n = (await chain.pitches()).length; for (const p of people.slice(1, 3)) await lib.send(p, tx.vote(config, n, true)); };
  await put('Will a rook be sacrificed in the final by December 31, 2036?'); await put('Will the 2026 final be played by December 31, 2036?');
  aiSays = body => ({ ...fine, unknown: !body.includes('2026 final') }); await keep();
  const [yes, no] = (await chain.pitches()).slice(pitched), [why, reason] = (await chain.reviews(pitched + 2)).slice(pitched);
  assert.ok(yes.status === 'approved' && why.byAI && no.status === 'rejected' && reason.byAI); assert.match(reason.note, /^The answer is already known\./);
  const made = (await chain.markets())[yes.marketId - 1]; assert.ok(made.openResults && BigInt(made.creator) === BigInt(alice.address) && made.status === 'open');
  await phone.reload(); await phone.waitForSelector('#pitches article', { state: 'attached' }); await phone.waitForFunction(() => document.querySelector('#wal').textContent.includes('STRK')); await tab(phone, 'pitch');
  assert.match(await phone.innerText('#pitches'), /Not accepted[\s\S]*The answer is already known/); await phone.screenshot({ path: 'shots/phone-rejected.png' });
  await adminPage(); await office.click('[data-a=aioff]'); await done(office, 'The AI reviewer is off'); await office.fill('#a-votes', '2'); await office.click('[data-f=votes] button'); await done(office, 'Pitches now need 2 votes');
  await put('Will a bishop be promoted in the final by December 31, 2036?'); await keep();
  assert.equal((await chain.pitches()).at(-1).status, 'voting', 'nothing is decided while the AI is off');
  await adminPage(); await office.screenshot({ path: 'shots/admin-ai.png', fullPage: true }); await office.click('[data-a=aion]'); await done(office, 'The AI reviewer is on');
  await office.click(`#v-admin .card:has-text("rook") [data-a=call]`); await office.click('dialog .main'); await done(office, 'Market called off'); assert.equal((await chain.markets())[yes.marketId - 1].status, 'cancelled');

  step('a missing question is called off');
  const gone = questions.findLastIndex(q => !q.m.closed); questions.splice(gone, 1);
  const before = (await chain.markets()).filter(m => m.status === 'cancelled').length; await keep();
  assert.equal((await chain.markets()).filter(m => m.status === 'cancelled').length, before + 1);
  assert.equal((await chain.markets())[last - 1].status, 'cancelled');
  await quiet.goto('http://127.0.0.1:8080/#bets'); await quiet.reload(); await quiet.waitForSelector('#bets [data-a=claimhidden]'); assert.match(await quiet.innerText('#bets [data-a=claimhidden]'), /Collect 2 STRK privately/);
  await quiet.click('#bets [data-a=claimhidden]'); await done(quiet, 'Collected to your private balance');
  assert.deepEqual(privateRequests[1].map(a => a.type), ['transfer', 'shadow_account_invoke']); assert.ok(privateRequests[1][0].amount === 'OPEN' && BigInt(privateRequests[1][0].recipient) === BigInt(friend.address) && privateRequests[1][1].collect_policy.type === 'all');
  assert.equal((await chain.positions(shade.address, 12))[last - 1].claimed, true);
  await quiet.click('#wal'); await quiet.click('dialog [data-a=disconnect]'); assert.equal(await quiet.evaluate(() => localStorage.getItem('privict-shadow')), '{}', 'disconnecting forgets the private address');
  await back.route('**/chain.json', route => route.fulfill({ json: { ...config, old: [config.market] } }));
  await back.goto('http://127.0.0.1:8080/#bets'); await back.reload(); await back.click('#wal'); await back.waitForFunction(() => document.querySelector('#wal').textContent.includes('STRK'));
  await back.waitForSelector('#bets [data-a=claimold]'); assert.match(await back.innerText('#bets .notice'), /1 STRK to collect from a bet on an earlier version/); await back.screenshot({ path: 'shots/phone-old.png' });
  await back.click('#bets [data-a=claimold]'); await done(back, 'Collected to your wallet'); await back.waitForFunction(() => !document.querySelector('[data-a=claimold]'));
  assert.equal((await chain.positions(people[6].address, 12))[last - 1].claimed, true);
  const saved = questions.splice(0); await keep();
  assert.equal((await chain.markets()).filter(m => m.status === 'cancelled').length, before + 1, 'a Polymarket outage calls nothing off');
  questions.push(...saved);

  for (const page of [phone, laptop, office, quiet]) assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
  assert.deepEqual(errors, []);
  await browser.close(); server.close();
  console.log('\nEverything works.');
} finally {
  rmSync(CHAIN_FILE, { force: true });
}
process.exit(0);
