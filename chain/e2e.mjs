// Runs the whole product against a local Starknet: deploy, list markets, then use the
// real app in a browser with a test wallet. Needs starknet-devnet (seed 0) on port 5050.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { Account } from 'starknet';
import { review } from './review.mjs';
import { Chain, DAY, PRIVACY, STRK, hex, tx, winnings } from '../docs/starknet.js';

process.env.RPC_URL = 'http://127.0.0.1:5050/rpc';
process.env.PRIVICT_SECRET = 'local test secret, never used anywhere real';
process.env.POLYMARKET_API = 'http://127.0.0.1:8099';
Object.assign(process.env, { TELEGRAM_API: 'http://127.0.0.1:8098', TELEGRAM_TOKEN: 'test', TELEGRAM_CHAT: '@test' });
const sentAlerts = [];
createServer((req, res) => { let body = ''; req.on('data', d => body += d).on('end', () => { sentAlerts.push(JSON.parse(body).text); res.end('{}'); }); }).listen(8098);
const lib = await import('./lib.mjs');
const { run } = await import('./updater.mjs');
const welcome = await import('./welcome.mjs');
const { plan } = await import('./deploy.mjs');

// A stand-in for Polymarket: 12 questions across categories.
const later = h => new Date(Date.now() + h * 36e5).toISOString();
const topics = { sports: ['Will Rovers win the cup final?', 'Will the tennis final go to five sets?', 'Will a rookie top the scoring chart?'], crypto: ['Will Bitcoin reach a new high?', 'Will Ethereum fees double?'], politics: ['Will the budget pass by spring?', 'Will turnout beat the last vote?'], geopolitics: ['Will the two countries sign a treaty?'], movies: ['Will the space film open first?', 'Will the sequel score above 80?'], tech: ['Will the new phone launch early?', 'Will the rocket fly again soon?'] };
let n = 0;
const questions = Object.entries(topics).flatMap(([tag, list]) => list.map(question => ({ tag, title: 'Event ' + ++n, m: { id: String(1000 + n), question, description: `Resolves to "Yes" if it happens.\n\nRule ${n}.`, outcomes: '["Yes","No"]', outcomePrices: '["0.6","0.4"]', active: true, closed: false, acceptingOrders: true, endDate: later(48 + n), volumeNum: 100 - n, resolutionSource: 'https://www.example.org/x' } })));
createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/public-search') return res.end(JSON.stringify({ events: questions.filter(q => q.tag === 'pitched').map(q => ({ title: q.title, markets: [q.m] })) }));
  const id = url.pathname.match(/^\/markets\/(\d+)$/)?.[1], found = questions.find(q => q.m.id === id);
  if (id && !found) return res.writeHead(404).end();
  res.end(JSON.stringify(id ? found.m : questions.filter(q => q.tag === url.searchParams.get('tag_slug')).map(q => ({ slug: 'e', title: q.title, markets: [q.m] }))));
}).listen(8099);
const keep = async () => { const result = await run({ limit: 50 }); assert.equal(result?.failed, 0); return result; };

const CHAIN_FILE = new URL('../docs/chain.json', import.meta.url), HOME = 'http://127.0.0.1:8080';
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
  // The addresses are saved before the contracts exist, so one publish is enough.
  const { config } = plan(owner.address, boss.address), chain = new Chain(config);
  writeFileSync(CHAIN_FILE, JSON.stringify({ ...config, market: '0x123' }));
  await assert.rejects(run(), /aren't the ones in this version, so nothing was deployed/);
  writeFileSync(CHAIN_FILE, JSON.stringify(config));

  // ---- browser
  const types = { html: 'text/html', css: 'text/css', svg: 'image/svg+xml', js: 'text/javascript', json: 'application/json', woff2: 'font/woff2', png: 'image/png' };
  // The AI service answers with a fixed reply. Everything around it is the real code.
  const fine = { unknown: true, clear: true, source: true, timing: true, new: true, allowed: true };
  let aiSays = () => fine;
  process.env.ANTHROPIC_API_KEY = 'test'; process.env.TRIES_FILE = '/tmp/privict-e2e-tries.json'; rmSync(process.env.TRIES_FILE, { force: true }); process.env.CLAUDE_URL = 'http://127.0.0.1:8101/';
  createServer((req, res) => { let body = ''; req.on('data', d => body += d).on('end', () => {
    assert.match(body, /PITCH>>>/);
    res.end(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'web_search_tool_result', content: [{ url: 'https://www.fide.com/x', title: 'FIDE calendar' }] }, { type: 'text', text: JSON.stringify({ advice: 'approve', why: 'The <b>game</b> has not been played yet.', checks: aiSays(body), better: '', pages: ['https://www.fide.com/x'] }) }] }));
  }); }).listen(8101);
  // What Vercel and Render do on the live site.
  const server = createServer(async (req, res) => {
    const { pathname } = new URL(req.url, HOME), json = (code, body) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    if (pathname === '/start') { let body = ''; for await (const d of req) body += d; { const { key, amount } = JSON.parse(body); return json(...await welcome.start(key, req.socket.remoteAddress, amount)); } }
    if (pathname === '/status') return json(200, { last: new Date().toISOString(), failures: 0, gifts: welcome.status(), reviews: true });
    if (pathname.startsWith('/review/')) return json(200, review(Number(pathname.split('/')[2]))[1]);
    if (pathname.startsWith('/rules/') || pathname === '/find') return fetch(process.env.POLYMARKET_API + (pathname === '/find' ? '/public-search' + req.url.slice(5) : '/markets/' + pathname.slice(7))).then(async r => res.writeHead(r.status).end(await r.text()));
    const read = name => readFileSync(new URL('../docs/' + name, import.meta.url)), name = pathname.slice(1) || 'index.html';
    try { const data = read(name); res.writeHead(200, { 'content-type': types[name.split('.').pop()] || 'text/plain' }).end(data); } catch { /\.\w+$/.test(name) ? res.writeHead(404).end() : res.writeHead(200, { 'content-type': 'text/html' }).end(read('index.html')); }
  }).listen(8080);
  const browser = await chromium.launch({ channel: 'chrome' }), errors = [], privateRequests = [];
  const asCalls = calls => calls.map(c => ({ contractAddress: c.contract_address, entrypoint: c.entry_point, calldata: c.calldata }));
  const PHONE = { width: 390, height: 844 }, LAPTOP = { width: 1366, height: 850 };
  const connected = page => page.waitForFunction(() => document.querySelector('#wal').textContent.includes('STRK'), null, { timeout: 30000 });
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
    await page.goto(HOME); await page.waitForSelector('#markets .mc'); await page.click('#wal'); await connected(page);
    return page;
  }
  const said = (page, where, words, timeout = 60000) => page.waitForFunction(([s, w]) => document.querySelector(s)?.textContent.includes(w), [where, words], { timeout }).catch(async () => { throw new Error(`Waiting for "${words}" in ${where}. Dialog: ${await page.innerText('#dlg').catch(() => '')}. Toast: ${await page.innerText('#toast')}. Page: ${(await page.innerText('main')).slice(0, 600)}`); });
  const done = (page, words) => said(page, '#toast', words);
  const go = async (page, path) => { await page.goto(HOME + path); if (await page.evaluate(() => !!localStorage.getItem('privict-wallet'))) await connected(page); };
  const skip = async seconds => { await rpc('devnet_increaseTime', { time: seconds }); };

  step('the site waits for its contracts');
  const early = await (await browser.newContext({ viewport: PHONE })).newPage(); early.on('pageerror', e => errors.push(e.message)); await early.goto(HOME);
  await said(early, '#alerts', 'Privict is being upgraded'); await early.click('#markets [data-a=bet]:visible >> nth=0'); assert.ok(await early.isDisabled('#go')); assert.equal(await early.innerText('#go'), 'Opens soon');
  await early.click('#dlg [data-a=shut] >> nth=0'); await early.click('#nav a[href="/groups"]'); await said(early, '#view', 'Back in a few minutes'); await early.click('#nav a[href="/"]'); await early.screenshot({ path: 'shots/phone-soon.png' });

  step('asks for funds first');
  assert.equal(await run(), null);
  await rpc('devnet_mint', { address: owner.address, amount: 3000 * 1e18, unit: 'FRI' });
  step('deploys, lists markets, starts their pools and sets money aside for new people');
  assert.deepEqual((await keep()).config, config);
  const market = async id => (await chain.markets())[id - 1];
  await early.evaluate(() => dispatchEvent(new Event('visibilitychange'))); await said(early, '#markets', 'Will Rovers win the cup final?'); await early.waitForSelector('#start:not([hidden])'); assert.ok(!(await early.isVisible('#alerts')), 'the site opens by itself'); await early.close();
  let markets = await chain.markets();
  assert.equal(markets.length, 12);
  assert.ok(BigInt(config.house) === BigInt(owner.address) && markets.every(m => m.yes === 12n * STRK && m.no === 8n * STRK && m.people === 1 && m.bets === 2), 'every pool starts with 20 STRK, split like the odds');
  const listed = await chain.details(1, 12), first = listed[0], source = id => questions.find(q => q.m.id === listed[id - 1].pm), rule = id => source(id).m.description.split('\n\n')[1];
  assert.ok(first.pm && first.q.endsWith('?') && first.c === 'Sport' && first.guide === 60 && first.e.startsWith('Event'));
  assert.equal(await chain.balance(lib.welcomer(provider).address), 400n * STRK);
  await keep();
  markets = await chain.markets();
  assert.ok(markets.length === 12 && markets.every(m => m.bets === 2), 'running twice adds nothing');
  rmSync(CHAIN_FILE);
  assert.deepEqual((await keep()).config, config, 'finds the same contracts without a saved file');
  writeFileSync(CHAIN_FILE, JSON.stringify(config));

  step('Alice bets on a phone, Bob on a laptop');
  const phone = await visit(alice, PHONE), laptop = await visit(bob, LAPTOP), M = 3;
  await phone.screenshot({ path: 'shots/phone-home.png' });
  await phone.click('#cats [data-c=Sport]'); assert.equal(await phone.locator('#markets .mc').count(), 3); await phone.click('#cats [data-c=All]');
  await go(phone, `/m/${M}`); await said(phone, '#view', rule(M)); await phone.click('#view .split [data-s=yes]');
  await phone.fill('#amt', '7'); await said(phone, '#go', 'Bet 7 STRK on YES'); await said(phone, '#quote', '9.7'); await phone.click('#dlg [data-a=stake][data-id="10"]'); await said(phone, '#quote', '13.36');
  await phone.screenshot({ path: 'shots/phone-slip.png' });
  await phone.click('#go'); await phone.waitForSelector('.yay', { timeout: 60000 }); assert.match(await phone.textContent('.yay'), /Bet successful10 STRK on YES/); await phone.waitForTimeout(1000); await phone.screenshot({ path: 'shots/phone-success.png' }); await phone.waitForSelector('.yay', { state: 'detached' }); assert.match(await phone.innerText('#dlg'), /Bet successful[\s\S]*YES[\s\S]*10 STRK/); await phone.screenshot({ path: 'shots/phone-ticket.png' });
  assert.equal((await market(M)).yes, 22n * STRK);
  await laptop.click(`#markets [data-a=bet][data-id="${M}"][data-s=no]:visible >> nth=0`); await laptop.fill('#amt', '2'); await said(laptop, '#go', 'Bet 2 STRK on NO');
  await laptop.click('#go'); await laptop.waitForSelector('#dlg .ticket', { timeout: 60000 }); await laptop.click('#dlg .main');
  await laptop.screenshot({ path: 'shots/laptop.png' });
  let m = await market(M); assert.ok(m.no === 10n * STRK && m.people === 3 && m.bets === 4);
  assert.deepEqual((await chain.bets(M, 4)).slice(2).map(b => [BigInt(b.account), b.yes, b.amount]), [[BigInt(alice.address), true, 10n * STRK], [BigInt(bob.address), false, 2n * STRK]]);
  await laptop.fill('#amt', '99999'); await laptop.click('#go'); await said(laptop, '#beside', 'You need more test STRK');

  step('connecting a wallet');
  const android = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36';
  async function bare(setup, agent, path = '/') {
    const context = await browser.newContext({ viewport: PHONE, ...(agent && { userAgent: agent }) }), page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    if (setup) await page.addInitScript(setup, [alice.address, config.chainId]);
    await page.goto(HOME + path); await page.waitForSelector(path === '/' ? '#markets .mc' : '#view h1'); return page;
  }
  const none = await bare(null, android, '/m/2'); await none.click('#wal'); await said(none, '#dlg', 'Open a free account'); await none.click('#dlg [data-a=wallets]'); await none.waitForSelector('[data-app=braavos]');
  assert.equal(await none.getAttribute('[data-app=braavos]', 'href'), 'https://link.braavos.app/dapp/127.0.0.1:8080/m/2', 'the wallet app opens the same page'); assert.match(await none.getAttribute('[data-app=xverse]', 'href'), /^https:\/\/connect\.xverse\.app\/browser\?url=http%3A.*%2Fm%2F2$/);
  const desk = await bare(); await desk.click('#wal'); await desk.click('#dlg [data-a=wallets]'); await said(desk, '#dlg', 'Get Ready X');
  // A wallet that appears a moment after the page still connects without another click.
  const slow = await bare(([a, c]) => setTimeout(() => { window.starknet_late = { id: 'late', name: 'Late', request: async ({ type }) => type === 'wallet_requestAccounts' ? [a] : c }; }, 900));
  await slow.click('#wal'); await connected(slow);
  // A wallet that announces itself, and the one used last time is chosen over the other.
  const two = ([a, c]) => { const request = async ({ type }) => type === 'wallet_requestAccounts' ? [a] : c; window.starknet_a = { id: 'a', name: 'First', request }; const w = { name: 'Second', features: { 'starknet:walletApi': { id: 'b', request } } }, tell = api => api.register(w); addEventListener('wallet-standard:app-ready', e => tell(e.detail)); };
  const both = await bare(two); await both.click('#wal'); await both.waitForSelector('[data-a=pick]'); assert.equal(await both.locator('[data-a=pick]').count(), 2); await both.click('[data-a=pick][data-id="1"]'); await connected(both);
  assert.equal(await both.evaluate(() => localStorage.getItem('privict-wallet')), 'b'); await both.reload(); await connected(both);
  // Inside a wallet app's browser it connects by itself, but not again after a disconnect.
  const inside = await bare(([a, c]) => { window.starknet_x = { id: 'x', name: 'X', request: async ({ type }) => type === 'wallet_requestAccounts' ? [a] : c }; }, android);
  await connected(inside); await inside.click('#wal'); await inside.click('#dlg [data-a=disconnect]'); await inside.reload(); await inside.waitForSelector('#markets .mc'); await inside.waitForTimeout(1500);
  assert.match(await inside.innerText('#wal'), /Sign in/);

  step('the bet slip makes way, and more bets go in');
  const touch = await (await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true })).newPage(); touch.on('pageerror', e => errors.push(e.message));
  const finger = await touch.context().newCDPSession(touch), poke = (type, y) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 195, y }] });
  const pull = async by => { const y = (await touch.locator('#dlg').boundingBox()).y + 40; await poke('touchStart', y); for (let i = 1; i <= 10; i++) { await poke('touchMove', y + (by * i) / 10); await touch.waitForTimeout(16); } await poke('touchEnd'); await touch.waitForTimeout(500); };
  const slipIs = () => touch.evaluate(() => { const d = document.querySelector('#dlg'); return d.open ? (d.matches(':modal') && !d.dataset.at ? 'open' : 'mixed up') : document.querySelector('#slipbar').hidden ? 'gone' : `waiting with ${document.querySelector('#slipbar i').textContent}`; });
  const second = '#markets [data-a=bet][data-s=yes]:visible >> nth=3';
  await touch.goto(HOME); await touch.waitForSelector('#markets .mc'); await touch.tap('#markets [data-a=bet][data-s=no]:visible >> nth=0'); await touch.waitForSelector('#dlg .slip'); await touch.waitForTimeout(400); await touch.tap('#dlg [data-a=stake][data-id="10"]');
  await pull(25); assert.equal(await slipIs(), 'open', 'a small pull springs back');
  await pull(260); assert.equal(await slipIs(), 'waiting with 1', 'the bet is kept'); await touch.screenshot({ path: 'shots/phone-slipbar.png' });
  await touch.tap(second); assert.equal(await slipIs(), 'waiting with 2', 'a tap adds the next one'); assert.equal(await touch.getAttribute(second, 'aria-pressed'), 'true');
  await touch.tap(second); assert.equal(await slipIs(), 'waiting with 1', 'and takes it out again'); await touch.tap(second);
  await touch.tap('#slipbar button'); await touch.waitForTimeout(400); assert.equal(await touch.innerText('#go'), 'Place 2 bets for 20 STRK', 'the next one gets the same stake'); await touch.screenshot({ path: 'shots/phone-slip-two.png' });
  await touch.tap('#dlg [data-a=shut]'); await touch.waitForTimeout(400); assert.equal(await slipIs(), 'waiting with 2', 'X keeps several bets'); await touch.reload(); await touch.waitForSelector('#slipbar:not([hidden])'); assert.equal(await slipIs(), 'waiting with 2', 'and so does loading the page again');
  await touch.tap('#slipbar button'); await touch.waitForTimeout(400); await touch.tap('#dlg [data-a=empty]'); await touch.waitForTimeout(400); assert.equal(await slipIs(), 'gone'); await touch.close();

  step('adding money is all it takes to get an account');
  const inBrowser = page => page.evaluate(() => JSON.parse(localStorage.getItem('privict-accounts') || '[]')), party = async (page, words) => { await page.waitForSelector('.yay', { timeout: 90000 }); assert.match(await page.textContent('.yay'), words); await page.waitForSelector('.yay', { state: 'detached' }); };
  // A browser without passkeys, like the ones inside chat apps. One tap makes the account, adds the money and places the bet.
  const guest = await bare(null, android, '/m/5');
  await guest.click('#view .split [data-s=no]'); await guest.click('#go'); await said(guest, '#dlg', 'This bet costs 5 STRK'); assert.doesNotMatch(await guest.innerText('#dlg'), /fingerprint/);
  await guest.click('#dlg [data-a=amount][data-id="10"]'); await guest.screenshot({ path: 'shots/phone-add.png' }); await guest.click('#dlg .main'); await party(guest, /Bet successful5 STRK on NO/); await guest.click('#dlg .main');
  const [own] = await inBrowser(guest); assert.ok(own.ready && !own.kept);
  assert.equal((await chain.positions(own.address, 12))[4].no, 5n * STRK); assert.match(await guest.innerText('#wal'), /^4\.\d+ STRK|^5 STRK/, 'the money for network fees is not shown');
  await guest.reload(); await connected(guest); await guest.click('#wal'); await said(guest, '#dlg', "it's only in this browser"); await guest.screenshot({ path: 'shots/phone-account.png' });
  await guest.click('#dlg [data-a=code]'); const code = await guest.inputValue('#dlg textarea'); assert.match(code, /^privict-account-[0-9a-f]{64}$/);
  const moved = await bare(null, android); await moved.click('#wal'); await moved.click('#dlg [data-a=signin]'); await moved.fill('#c-code', code.replace(/.$/, c => (c === '1' ? '2' : '1'))); await moved.click('#dlg .main'); await said(moved, '#dlg .err', "doesn't open an account");
  await moved.fill('#c-code', code); await moved.click('#dlg .main'); await connected(moved); assert.equal((await inBrowser(moved))[0].address, own.address, 'the code opens it on another phone');
  await moved.click('#wal'); await moved.click('#dlg [data-a=sendout]'); await moved.fill('#s-to', people[7].address); await moved.fill('#s-n', '1.5'); const purse = await chain.balance(people[7].address); await moved.click('#dlg .main'); await said(moved, '#dlg', 'Send 1.5 STRK?'); await moved.click('#dlg [data-a=sendyes]'); await done(moved, 'Sent 1.5 STRK'); assert.equal(await chain.balance(people[7].address) - purse, 15n * STRK / 10n); await moved.close();
  const codes = await Promise.all([['0x5', 5], ['hello', 5], [own.pub, 7], [own.pub, 25]].map(([key, amount]) => welcome.start(key, 'x', amount))); assert.deepEqual(codes.map(c => c[0]), [400, 400, 400, 429]); assert.match(codes[3][1].error, /so 15 more today/); assert.equal((await welcome.start(own.pub, 'x', 0))[1].hash, '', 'nothing to send to someone who can pay their fees'); assert.equal(welcome.status().today, 10);

  step('a fingerprint opens the same account again');
  const LOCAL = 'http://localhost:8080', reader = { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, hasPrf: true, automaticPresenceSimulation: true, isUserVerified: true };
  async function withFingerprint(path) {
    const page = await (await browser.newContext({ viewport: PHONE, userAgent: android })).newPage(), cdp = await page.context().newCDPSession(page); page.on('pageerror', e => errors.push(e.message));
    await cdp.send('WebAuthn.enable'); await cdp.send('WebAuthn.addVirtualAuthenticator', { options: reader });
    await page.goto(LOCAL + path); await page.waitForSelector(path === '/' ? '#markets .mc' : '#view h1'); return page;
  }
  const ada = await withFingerprint('/'); await ada.click('#start [data-a=open]'); await said(ada, '#dlg', 'fingerprint, face or screen lock'); await ada.screenshot({ path: 'shots/phone-open.png' }); await ada.click('#dlg .main'); await done(ada, 'You have 10 STRK');
  const [adas] = await inBrowser(ada); assert.equal(adas.kept, 'passkey'); await ada.click('#wal'); await ada.click('#dlg [data-a=disconnect]'); assert.deepEqual(await inBrowser(ada), [], 'signing out leaves nothing behind');
  await ada.click('#wal'); await ada.click('#dlg [data-a=signin]'); await connected(ada); assert.equal((await inBrowser(ada))[0].address, adas.address); assert.match(await ada.innerText('#wal'), /10 STRK/);

  step('ten bets in one slip');
  const many = await bare(null, android), put10 = [1, 2, 4, 5, 6, 7, 8, 9, 10, 11], tapOn = (page, id, s) => page.click(`#markets [data-a=bet][data-id="${id}"][data-s=${s}]:visible >> nth=0`);
  await many.click('#sorts [data-id=fresh]'); for (const [i, id] of put10.entries()) { await tapOn(many, id, i % 2 ? 'no' : 'yes'); if (!i) { await many.click('#dlg .add'); await many.waitForFunction(() => !document.querySelector('#dlg').open); } }
  await tapOn(many, 12, 'yes'); await done(many, 'Your slip is full'); assert.equal(await many.innerText('#slipbar i'), '10');
  await many.click('#slipbar button'); await many.click('.each [data-id="1"]'); await many.click('.rows li:nth-child(3) [data-a=more]'); await said(many, '#go', 'Place 10 bets for 11 STRK'); await many.screenshot({ path: 'shots/phone-slip-ten.png' });
  await many.click('#go'); await said(many, '#dlg', 'These bets cost 11 STRK, and up to 0.5 more goes to network fees'); await many.click('#dlg .main'); await party(many, /10 bets successful11 STRK in total/); await many.screenshot({ path: 'shots/phone-ticket-ten.png', fullPage: true });
  const [lots] = await inBrowser(many), spread = await chain.positions(lots.address, 12); assert.deepEqual(put10.map(id => [spread[id - 1].yes, spread[id - 1].no].map(x => Number(x / STRK))), put10.map((_, i) => (i % 2 ? [0, 1] : [i === 2 ? 2 : 1, 0])), 'every bet landed on its own market');
  assert.ok(await many.isHidden('#slipbar'), 'the slip is empty afterwards');
  const used = await chain.rpc('starknet_getTransactionReceipt', { transaction_hash: (await many.getAttribute('#dlg a[href*="/tx/"]', 'href')).split('/').pop() }); console.log('   ten bets together:', JSON.stringify(used.execution_resources), 'fee', Number(BigInt(used.actual_fee.amount) * 10000n / STRK) / 10000, 'STRK');
  // Room is kept for a tenth of a STRK for each bet. Wallets reserve 2.25 times what they expect to pay, so one bet may use up to about four million units.
  assert.ok(Number(used.execution_resources.l2_gas) / 10 < 4e6, 'ten bets fit in the room kept for fees'); await many.close();

  step('a private bet');
  await go(phone, '/m/2'); await phone.click('#view .split [data-s=yes]'); await phone.click('#dlg [data-a=hide]');
  await said(phone, '#dlg', 'works with the latest Ready X or Xverse'); await phone.click('#dlg [data-a=shut] >> nth=0');
  const shade = people[5], quiet = await visit(friend, PHONE, shade), last = 12;
  await go(quiet, `/m/${last}`); await quiet.click('#view .split [data-s=no]'); await quiet.click('#dlg [data-a=hide]');
  await quiet.waitForSelector('#dlg [data-a=hide][aria-checked=true]'); assert.match(await quiet.innerText('#dlg'), /costs 2 STRK/); assert.equal(await quiet.locator('#dlg .chips button').count(), 3, 'private stakes come in three sizes');
  await quiet.click('#dlg [data-a=stake][data-id="2"]'); await quiet.screenshot({ path: 'shots/phone-private.png' });
  await quiet.click('#go'); await said(quiet, '#dlg h2', 'Private bet successful'); await quiet.waitForSelector('.yay', { state: 'detached' });
  assert.deepEqual(privateRequests[0].map(a => a.type), ['withdraw', 'shadow_account_invoke']);
  assert.deepEqual(privateRequests[0][1].collect_policy, { type: 'exact', amount: '0x0' });
  assert.equal((await chain.positions(friend.address, 12))[last - 1].no, 0n, 'the wallet itself has no bet');
  assert.equal((await chain.positions(shade.address, 12))[last - 1].no, 2n * STRK);
  await go(quiet, '/bets'); await said(quiet, '#bets', '2 STRK on NO (private)'); await quiet.screenshot({ path: 'shots/phone-private-bets.png' });
  // Two at once, in one private transaction.
  await go(quiet, '/'); await quiet.click('#sorts [data-id=fresh]'); await tapOn(quiet, 6, 'yes'); await quiet.click('#dlg .add'); await quiet.waitForFunction(() => !document.querySelector('#dlg').open); await tapOn(quiet, 7, 'no'); await quiet.click('#slipbar button');
  await quiet.click('#dlg [data-a=hide]'); await quiet.waitForSelector('#dlg [data-a=hide][aria-checked=true]'); await quiet.click('.each [data-id="1"]'); await said(quiet, '#go', 'Place 2 private bets for 2 STRK'); await quiet.click('#go'); await said(quiet, '#dlg h2', '2 private bets successful'); await quiet.waitForSelector('.yay', { state: 'detached' });
  assert.deepEqual([privateRequests.length, BigInt(privateRequests[1][0].amount), privateRequests[1][1].calls.length], [2, 2n * STRK, 3]); assert.deepEqual(await chain.positions(shade.address, 12).then(p => [p[5].yes, p[6].no]), [STRK, STRK]);

  step('market pages, links, search and help');
  await go(laptop, `/m/${M}`); await laptop.waitForSelector('#view .chart'); await said(laptop, '#view', 'started the pool'); assert.match(await laptop.innerText('#view'), /You have 2 STRK on NO[\s\S]*Source example\.org/); await said(laptop, '#view', rule(M)); await laptop.screenshot({ path: 'shots/laptop-market.png', fullPage: true });
  await laptop.click('.back'); await laptop.waitForSelector('#home:not([hidden])'); assert.equal(new URL(laptop.url()).pathname, '/'); await laptop.goBack(); await laptop.waitForSelector('#view .chart'); assert.equal(new URL(laptop.url()).pathname, `/m/${M}`);
  await laptop.fill('#q', 'rocket'); await said(laptop, '#found', 'rocket'); assert.equal(await laptop.locator('#markets .mc').count(), 1); await laptop.fill('#q', '');
  await laptop.click('[data-a=sort][data-id=ended]'); await said(laptop, '#markets', 'No ended markets yet'); await laptop.click('[data-a=sort][data-id=popular]');
  assert.match(await laptop.innerText('footer'), /Explore[\s\S]*Help[\s\S]*About[\s\S]*Contract[\s\S]*18\+/); assert.doesNotMatch(await laptop.innerText('body'), /testnet|test network/i);
  await laptop.click('footer a[href="/help#money"]'); await said(laptop, '#view', 'Never send real STRK'); await laptop.click('footer a[href="/help#results"]'); await said(laptop, '#view', 'Then winners are paid automatically');
  for (const [from, to] of [[`/#m-${M}`, `/m/${M}`], ['/#pitch', '/pitch'], ['/#help-fees', '/help#fees']]) { await laptop.goto('about:blank'); await laptop.goto(HOME + from); await laptop.waitForFunction(p => location.pathname + location.hash === p, to); }
  await go(phone, '/'); await phone.mouse.move(5, 5); await phone.evaluate(() => document.activeElement.blur());
  await phone.waitForFunction(() => document.querySelector('#feat').scrollLeft > 100, null, { timeout: 25000 }); // the top cards take turns
  assert.equal(await phone.locator('#feat .hero').count(), 6);
  process.chdir('..');
  const { default: preview } = await import('../api/preview.mjs'); let seen; await preview({ query: { kind: 'm', id: String(M) } }, { setHeader() {}, status() { return this; }, send(x) { seen = x; } }); process.chdir('chain');
  assert.ok(seen.includes(`<title>${listed[M - 1].q} | Privict</title>`) && seen.includes('YES 69%, NO 31%'), 'a shared link shows the question');

  step('the admin wallet accepts control');
  await go(phone, '/admin'); await said(phone, '#view', 'only for the people who run Privict');
  const office = await visit(boss, PHONE);
  await office.click('#wal'); await office.click('#dlg a[href="/admin"]');
  await office.click('[data-a=accept]'); await done(office, 'You now run Privict');
  let roles = await chain.roles();
  assert.ok(BigInt(roles.owner) === BigInt(boss.address) && BigInt(roles.pitchOwner) === BigInt(boss.address) && BigInt(roles.operator) === BigInt(owner.address) && BigInt(roles.arbiter) === BigInt(boss.address));
  const adminPage = async () => { await go(office, '/admin'); await said(office, '#view', 'People and accounts'); };
  await adminPage(); await said(office, '#view', 'Test STRK given to new people today45 of 800');

  step('pitch, votes and approval');
  await go(phone, '/pitch'); await phone.click('[data-a=newpitch] >> nth=0');
  await phone.fill('#p-q', 'Will a chess game between champions be drawn this year?'); await phone.fill('#p-s', 'Official source'); await phone.fill('#p-l', 'Game result, last move'); await phone.click('#dlg form .main');
  await said(phone, '#dlg .err', '"this year" isn\'t exact'); await phone.fill('#p-q', 'Will a chess game between champions be drawn by December 31, 2035?'); await phone.click('#dlg form .main');
  await said(phone, '#dlg .err', 'Enter the website'); await phone.fill('#p-s', 'https://www.fide.com/games'); await phone.screenshot({ path: 'shots/phone-pitch-form.png' }); await phone.click('#dlg form .main'); await done(phone, 'Your pitch is open');
  await phone.waitForFunction(() => location.pathname === '/p/1'); await phone.screenshot({ path: 'shots/phone-pitch.png' });
  await go(laptop, '/p/1'); await laptop.click('[data-a=vote]'); await done(laptop, 'Vote counted');
  await lib.send(people[2], tx.vote(config, 1, true));
  aiSays = () => ({ ...fine, clear: null }); await keep(); aiSays = () => fine;
  assert.equal((await chain.reviews(1))[0].referred, true, 'an unclear pitch goes to the admin'); assert.equal((await chain.pitches())[0].status, 'voting');
  await adminPage(); assert.match(await office.innerText('#view'), /The AI passed this to you\. Not clear enough to list by itself/); await office.screenshot({ path: 'shots/admin.png' });
  await office.click('[data-a=approve]'); await said(office, '#dlg', 'No match found'); await said(office, '#dlg', 'AI advice: looks good');
  assert.match(await office.innerText('[data-advice]'), /The <b>game<\/b> has not/); assert.equal(await office.getAttribute('[data-advice] a', 'href'), 'https://www.fide.com/x'); await office.screenshot({ path: 'shots/admin-advice.png' }); await office.click('[data-a=approveown]'); await done(office, 'Pitch is live');
  const P = (await chain.pitches())[0].marketId; assert.equal(P, 13);
  await go(phone, '/'); await phone.click('#searcher'); await phone.fill('#q', 'chess'); await said(phone, '#markets', 'Will a chess game between champions be drawn');
  await lib.send(alice, tx.bet(config, P, true, STRK)); await lib.send(bob, tx.bet(config, P, false, STRK)); await keep();
  m = await market(P); assert.ok(m.yes === 6n * STRK && m.no === 6n * STRK, 'a pitched pool starts with 10 STRK');
  await go(phone, '/bets'); await said(phone, '#alerts', 'Your pitch is live');

  step('a group bet that settles itself');
  const G = 4;
  await go(phone, `/m/${G}`); await phone.click('[data-a=friends]'); await phone.fill('#g-name', 'Sunday crew'); await phone.fill('#g-you', '  Alice   Adé '); await phone.check('[name=g-st][value="5"]'); await phone.click('#dlg form .main'); await said(phone, '#dlg .err', 'Choose YES or NO');
  await phone.click('#g-pick [data-s=yes]'); await phone.screenshot({ path: 'shots/phone-group-form.png' }); await phone.click('#dlg form .main'); await done(phone, 'Group created');
  await phone.waitForSelector('#view .qr'); const invite = await phone.getAttribute('.share [data-a=copy]', 'data-id'); assert.match(invite, /^http:\/\/127\.0\.0\.1:8080\/g\/1-[A-Za-z0-9]{12}$/); await said(phone, '#view', 'Alice Adé (you)'); await phone.screenshot({ path: 'shots/phone-group.png', fullPage: true });
  await go(laptop, '/g/1'); await said(laptop, '#view', 'Only people with the invite link can join'); assert.doesNotMatch(await laptop.innerText('#view'), /Alice/, 'names need the invite link');
  const door = (await chain.group(1)).inviteKey, [hidden] = await chain.names(door, [alice.address]); assert.ok(hidden.name && !Buffer.from(hidden.name.toString(16).padStart(64, '0'), 'hex').includes('Alice'), 'the name is scrambled on Starknet');
  await assert.rejects(lib.send(bob, tx.joinGroup(config, 1, { stake: 5n * STRK, sealed: 7n })), /NOT_INVITED|4e4f545f494e5649544544/i, 'guessing the number is not enough');
  await go(laptop, new URL(invite).pathname.replace(/.$/, c => (c === 'Q' ? 'R' : 'Q'))); await laptop.click('.join [data-s=no]'); await laptop.click('.join .main'); await said(laptop, '.join .err', "This invite link isn't right");
  await go(laptop, new URL(invite).pathname); await said(laptop, '#view', 'started by Alice Adé'); await laptop.fill('#j-name', 'Privict'); await laptop.click('.join [data-s=no]'); await laptop.click('.join .main'); await said(laptop, '.join .err', 'Choose another name'); await laptop.fill('#j-name', 'Bob'); await laptop.screenshot({ path: 'shots/laptop-join.png' }); await laptop.click('.join .main'); await party(laptop, /You're in/); await laptop.click('#dlg .main');
  await said(laptop, '#view', 'Bob (you)'); await laptop.click('[data-a=rename]'); await laptop.fill('#n-name', 'Alice Adé'); await laptop.click('#dlg .main'); await done(laptop, 'Your name is saved'); await said(laptop, '#view', 'Alice Adé (you)'); await said(laptop, '#view', 'Alice Adé (0x'); // two with one name can be told apart
  const card = async id => { let page; process.chdir('..'); try { await preview({ query: { kind: 'g', id } }, { setHeader() {}, status() { return this; }, send(x) { page = x; } }); } finally { process.chdir('chain'); } return page; };
  assert.match(await card(new URL(invite).pathname.slice(3)), /You&#39;re invited to bet in Sunday crew, started by Alice Adé\./); assert.match(await card('1'), /invited to bet in Sunday crew\. Same stake/, 'without the link the preview names nobody');
  await laptop.click('[data-a=rename]'); await laptop.fill('#n-name', ''); await laptop.click('#dlg .main'); await done(laptop, 'Your name is gone'); await said(laptop, '#view', 'Add your name'); assert.equal((await chain.names(door, [bob.address]))[0].name, 0n);
  // A friend who has never heard of Starknet: pick, add money, and they're in.
  const newbie = await withFingerprint(new URL(invite).pathname); await said(newbie, '#view', "You're invited to Sunday crew"); await newbie.screenshot({ path: 'shots/phone-invited.png', fullPage: true });
  await newbie.fill('#j-name', 'Chidi'); await newbie.click('.join [data-s=no]'); await newbie.click('.join .main'); await said(newbie, '#dlg', 'Joining costs 5 STRK'); await newbie.click('#dlg .main'); await party(newbie, /You're in5 STRK on NO/); await newbie.screenshot({ path: 'shots/phone-joined.png' }); await newbie.click('#dlg .main'); await said(newbie, '#view', '3 people in');
  const [friendly] = await inBrowser(newbie); assert.equal((await chain.group(1, friendly.address)).me.joined, true);
  // On a new device the account brings back their pick, everyone's names and the link to share.
  await newbie.evaluate(() => { localStorage.removeItem('privict-picks'); localStorage.removeItem('privict-invites'); }); await newbie.goto(LOCAL + '/g/1'); await said(newbie, '#view', 'You picked NO'); await said(newbie, '#view', 'Chidi (you)'); await said(newbie, '#view', 'Alice Adé'); await newbie.waitForFunction(code => document.querySelector('.share [data-a=copy]')?.dataset.id.endsWith(code), new URL(invite).pathname);
  await go(guest, new URL(invite).pathname); await guest.click('.join [data-s=yes]'); await guest.click('.join .main'); await said(guest, '#dlg', 'How much do you want to add?'); await guest.click('#dlg .main'); await party(guest, /You're in/); await said(guest, '#dlg', 'Save your account');
  let group = await chain.group(1, bob.address);
  assert.ok(group.members === 4 && group.me.joined && !group.me.opened && !group.me.pick && group.opened === 0 && group.secret, 'nobody can see the picks');

  step('a group with its own question and a judge');
  await go(phone, '/groups'); await phone.click('[data-a=newgroup] >> nth=0'); await phone.click('[data-a=ownquestion]');
  await phone.fill('#g-q', 'Will our team win on Sunday?'); await phone.fill('#g-name', 'Film night'); await phone.check('[name=g-st][value="2"]'); await phone.click('#g-pick [data-s=no]'); await phone.uncheck('#g-secret'); await phone.click('#dlg form .main'); await done(phone, 'Group created. Now choose your judge.');
  await phone.waitForSelector('#view .qr'); const [forJudge, forFriends] = await phone.$$eval('#view .acts [data-a=copy]', list => list.map(b => new URL(b.dataset.id).pathname)); assert.ok(forJudge.startsWith(forFriends + '-') && /^\/g\/2-\w{12}-\w{12}$/.test(forJudge)); await phone.screenshot({ path: 'shots/phone-choose-judge.png', fullPage: true });
  assert.match(await card(forJudge.slice(3)), /Alice Adé asked you to be the judge in Film night\. You don&#39;t bet, and it&#39;s free\./); assert.match(await card(forFriends.slice(3)), /You&#39;re invited to bet in Film night, started by Alice Adé\./);
  await go(laptop, forFriends); await said(laptop, '#view', 'There is no judge yet.'); await laptop.click('.join [data-s=yes]'); await laptop.click('.join .main'); await party(laptop, /You're in/); await laptop.click('#dlg .main');
  group = await chain.group(2, bob.address); assert.ok(!group.secret && group.opened === 2 && group.openedYes === 1 && group.me.pick);
  const lost = await withFingerprint(forJudge.slice(0, -2)); await said(lost, '#view', "This judge's link doesn't work. Ask Alice Adé for a new one."); assert.deepEqual(await inBrowser(lost), []); // nobody opens an account for nothing
  // The judge has never used Privict either. One tap makes them an account, without money to bet, and the judge.
  const referee = await withFingerprint(forJudge); await said(referee, '#view', 'Alice Adé asked you to judge a bet in Film night'); await referee.fill('#j-name', 'Tunde'); await referee.screenshot({ path: 'shots/phone-be-judge.png', fullPage: true }); await referee.click('.join .main'); await party(referee, /You're the judgeFilm night/); await referee.screenshot({ path: 'shots/phone-judge.png' }); await referee.click('#dlg .main'); await said(referee, '#view', "You're the judge. Come back when betting ends"); assert.match(await referee.innerText('#wal'), /^0 STRK/);
  const [ref] = await inBrowser(referee), left = await chain.balance(ref.address); assert.equal(BigInt((await chain.judges([2]))[0]), BigInt(ref.address)); assert.ok(left > STRK / 5n && left < STRK / 2n, `a judge gets enough for network fees and no more, and has ${Number(left) / 1e18} left`);
  await assert.rejects(lib.send(judge, [tx.beJudge(config, 2, [1, 1])]), /JUDGE_TAKEN|4a554447455f54414b454e/i, 'the link works once');
  await go(laptop, '/g/2'); await said(laptop, '#view', 'Tunde'); await go(phone, '/g/2'); await said(phone, '#view', 'Tunde'); assert.doesNotMatch(await phone.innerText('#view'), /Choose your judge/);
  // Groups from before judges had links still name one directly.
  const soon = await chain.now() + 3600; await lib.send(people[6], tx.createGroup(config, { name: 'Older crew', q: 'Does a pasted address still work?', judge: judge.address, stake: STRK, close: soon, judgeBy: soon + 7 * DAY, yes: true }));
  assert.deepEqual((await chain.groupsOf(judge.address)).map(g => [g.id, !!g.byLink]), [[3, false]]); assert.deepEqual((await chain.groupsOf(ref.address)).map(g => [g.id, g.byLink]), [[2, true]]);

  step('results, a dispute, and automatic payouts');
  Object.assign(source(M).m, { closed: true, outcomePrices: '["1","0"]' }); Object.assign(source(G).m, { closed: true, outcomePrices: '["0","1"]' });
  source(5).m.acceptingOrders = false;
  await skip(DAY + 60); const told0 = sentAlerts.length; await keep();
  assert.ok((await market(M)).status === 'proposed' && (await market(G)).status === 'proposed');
  assert.ok(sentAlerts.length === told0 + 2 && sentAlerts.some(a => a.startsWith('Result posted: YES') && a.includes(listed[M - 1].q)), 'one Telegram alert for each result');
  m = await market(5); assert.ok(m.status === 'open' && m.close <= (await market(M)).stageAt, 'a market whose answer is known stopped betting');
  await go(laptop, '/bets'); await said(laptop, '#alerts', 'You picked the other side'); await laptop.screenshot({ path: 'shots/laptop-alert.png' });
  await go(office, '/'); assert.ok(!(await office.innerText('#alerts')).includes('Result posted'), 'people who did not bet see no alert');
  await go(laptop, `/m/${M}`); await laptop.click('#view [data-a=dispute]'); await laptop.click('[data-a=disputeyes]'); await done(laptop, 'Dispute sent');
  // Betting has closed, so sealed picks open. The two people with Privict accounts didn't have to do anything. Alice and Bob use their own wallets, so they press a button.
  group = await chain.group(1, friendly.address); assert.ok(group.opened === 2 && group.openedYes === 1 && group.me.opened && !group.me.pick, 'the updater opens picks for Privict accounts');
  await go(phone, '/'); await said(phone, '#alerts', 'Open your pick in Sunday crew'); await phone.click('#alerts [data-a=openpick]'); await done(phone, 'Your pick is open');
  await go(laptop, '/g/1'); await laptop.click('#view [data-a=openpick]'); await done(laptop, 'Your pick is open');
  group = await chain.group(1); assert.ok(group.opened === 4 && group.openedYes === 2);
  await referee.goto(LOCAL + '/'); await said(referee, '#alerts', 'Film night is waiting for you'); await referee.screenshot({ path: 'shots/phone-judge-alert.png' }); await referee.click('#alerts a.main'); await said(referee, '#view', 'What happened?'); await referee.click('#view [data-a=judge][data-s=no]'); await referee.click('[data-a=judgeyes]'); await done(referee, 'Result entered'); await said(referee, '#view', 'NO won.');
  await lib.send(judge, [tx.rule(config, await chain.group(3), true)]);
  await adminPage(); await office.click(`[data-a=rule][data-id="${M}"][data-s=yes]`); await office.click('[data-a=ruleyes]'); await done(office, 'Final result');
  m = await market(M); const stakes = (await chain.positions(alice.address, 12))[M - 1], expected = winnings(m, stakes);
  // Pool 32, fee 0.64, plus Bob's lost 5 STRK deposit. Alice has 10 of the 22 on YES.
  assert.equal(expected, (10n * (36n * STRK + 36n * STRK / 100n)) / 22n);
  let before = await chain.balance(alice.address); await keep();
  assert.equal(await chain.balance(alice.address) - before, expected, 'winnings arrive without pressing anything');
  m = await market(M); assert.ok(m.paid === m.bets && (await chain.positions(alice.address, 12))[M - 1].claimed);
  await go(phone, '/bets'); await said(phone, '#alerts', `You won 16.52 STRK`); await phone.click('[data-a=mine][data-id=over]'); await said(phone, '#bets', 'Won. You got 16.52 STRK'); await phone.screenshot({ path: 'shots/phone-win.png' });
  const three = [alice, bob, friendly]; before = await Promise.all(three.map(p => chain.balance(p.address)));
  await skip(DAY + 60); await keep();
  assert.equal((await market(G)).status, 'settled'); group = await chain.group(1); assert.ok(group.status === 'judged' && !group.outcome && group.paid, 'the group followed its market');
  assert.ok((await chain.group(2)).paid && (await chain.group(3)).paid);
  const after = await Promise.all(three.map(p => chain.balance(p.address)));
  assert.deepEqual(after.map((x, i) => x - before[i]), [4n * STRK, 10n * STRK, 10n * STRK], 'both pots were paid out, also to the friend who never came back');
  await newbie.reload(); await connected(newbie); assert.match(await newbie.innerText('#wal'), /10 STRK|9\.\d+ STRK/); await newbie.screenshot({ path: 'shots/phone-paid.png' });
  await go(laptop, '/g/1'); await said(laptop, '#view', 'NO won. Winners have been paid.'); await laptop.screenshot({ path: 'shots/laptop-group.png' });

  step('anyone posts a pitched result, the admin rules on the dispute, and takes fees');
  await skip(12 * DAY); await adminPage();
  await go(office, `/m/${P}`); assert.ok(!(await office.isVisible('[data-a=post]')), 'the arbiter cannot post');
  const pitchedMarket = await market(P); assert.ok(pitchedMarket.creatorBet && pitchedMarket.openResults && BigInt(pitchedMarket.creator) === BigInt(alice.address));
  await go(phone, `/m/${P}`); await phone.waitForSelector('#view [data-a=post]'); await phone.screenshot({ path: 'shots/phone-post.png' });
  await phone.click('#view [data-a=post][data-s=yes]'); await phone.click('[data-a=postyes]'); await done(phone, 'Result posted');
  const told = sentAlerts.length; await keep(); assert.ok(sentAlerts.length > told, 'bettors hear about results that other people post');
  await go(laptop, `/m/${P}`); assert.match(await laptop.innerText('#view'), /Has bet on this/);
  await laptop.click('#view [data-a=dispute]'); await laptop.click('[data-a=disputeyes]'); await done(laptop, 'Dispute sent');
  await adminPage(); const wallets = () => Promise.all([chain.balance(alice.address), chain.balance(bob.address)]), [a0, b0] = await wallets();
  await office.click(`[data-a=rule][data-id="${P}"][data-s=no]`); await office.click('[data-a=ruleyes]'); await done(office, 'Final result');
  const [a1, b1] = await wallets(); // pool 12 STRK, fee 0.24
  assert.equal(a1 - a0, 12n * STRK / 100n, 'the creator earns half of the fee'); assert.equal(b1 - b0, 5n * STRK + 6n * STRK / 100n, 'the disputer gets the lost deposit and the reward');
  await keep(); const [, b2] = await wallets(); // Bob has 1 of the 6 on NO, and his own deposit comes back.
  assert.equal(b2 - b1, 5n * STRK + (STRK * (12n * STRK - 24n * STRK / 100n)) / (6n * STRK));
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
  await go(phone, '/pitch'); await phone.click('[data-a=newpitch] >> nth=0');
  await phone.fill('#p-q', 'Will the harbour bridge be reopened before 4,000 crossings?'); await phone.press('#p-q', 'Tab');
  await phone.waitForSelector('#p-m .note'); await phone.screenshot({ path: 'shots/phone-match.png' });
  await phone.click('[data-a=usematch]'); assert.equal(await phone.inputValue('#p-q'), topic.m.question); assert.ok(await phone.isDisabled('#p-d'));
  await phone.fill('#p-q', 'Will something else happen?'); assert.ok(!(await phone.isDisabled('#p-d')), 'new wording undoes the match');
  await phone.fill('#p-q', 'harbour bridge reopened before 5k crossings?'); await phone.press('#p-q', 'Tab');
  await phone.waitForSelector('#p-m .main'); await phone.click('[data-a=usematch]'); await phone.click('#dlg form > .main'); await done(phone, 'Your pitch is open');
  for (const p of people.slice(1, 3)) await lib.send(p, tx.vote(config, 2, true));
  await adminPage(); await office.click('[data-a=approve]'); await office.waitForSelector('[data-a=approvematch].main'); await office.screenshot({ path: 'shots/admin-match.png' });
  await office.click('[data-a=approvematch]'); await done(office, 'post automatically');
  const id = (await chain.pitches())[1].marketId, [label] = await chain.details(id, id);
  assert.ok(label.pm === '2001' && label.q === topic.m.question && label.s === 'Polymarket result');
  assert.equal((await market(id)).close, Math.floor(Date.parse(ends) / 1000));
  await lib.send(alice, tx.bet(config, id, true, STRK)); await lib.send(bob, tx.bet(config, id, false, STRK));
  Object.assign(topic.m, { closed: true, outcomePrices: '["1","0"]' }); await keep();
  m = await market(id); assert.ok(m.status === 'proposed' && m.outcome, 'the updater posts the result');
  await skip(DAY + 60); const prior = await chain.balance(alice.address); await keep(); m = await market(id);
  assert.ok(m.status === 'settled' && m.paid === m.bets);
  assert.equal(await chain.balance(alice.address) - prior, STRK / 50n + winnings(m, { yes: STRK, no: 0n }), 'the creator is paid on matched pitches too');

  step('the AI lists and rejects pitches by itself');
  const far = await chain.now() + 20 * DAY, pitched = (await chain.pitches()).length, put = async q => { await lib.send(alice, tx.pitch(config, q, 'fide.com: Game result, last move', 'World', far)); const n = (await chain.pitches()).length; for (const p of people.slice(1, 3)) await lib.send(p, tx.vote(config, n, true)); };
  await put('Will a rook be sacrificed in the final by December 31, 2036?'); await put('Will the 2026 final be played by December 31, 2036?');
  aiSays = body => ({ ...fine, unknown: !body.includes('2026 final') }); await keep();
  const [yes, no] = (await chain.pitches()).slice(pitched), [why, because] = (await chain.reviews(pitched + 2)).slice(pitched);
  assert.ok(yes.status === 'approved' && why.byAI && no.status === 'rejected' && because.byAI); assert.match(because.note, /^The answer is already known\./);
  const made = await market(yes.marketId); assert.ok(made.openResults && BigInt(made.creator) === BigInt(alice.address) && made.status === 'open' && made.bets === 2, 'listed and its pool started in one go');
  await go(phone, '/pitch'); await said(phone, '#pitches', 'Not accepted'); await said(phone, '#pitches', 'The answer is already known'); await phone.screenshot({ path: 'shots/phone-rejected.png' });
  for (const path of ['/pitch', '/p/1', '/help']) { await go(phone, path); assert.doesNotMatch(await phone.innerText('body'), /\bAI\b|artificial|gemini|claude/i, `${path} doesn't say how pitches are checked`); }
  await adminPage(); await office.click('[data-a=aioff]'); await done(office, 'The AI reviewer is off'); await office.fill('#a-votes', '2'); await office.click('[data-f=votes] button'); await done(office, 'Pitches now need 2 votes');
  await put('Will a bishop be promoted in the final by December 31, 2036?'); await keep();
  assert.equal((await chain.pitches()).at(-1).status, 'voting', 'nothing is decided while the AI is off');
  await adminPage(); await office.screenshot({ path: 'shots/admin-ai.png', fullPage: true }); await office.click('[data-a=aion]'); await done(office, 'The AI reviewer is on');
  await lib.send(people[6], tx.bet(config, yes.marketId, false, STRK));
  await office.click(`#view .box:has-text("rook") [data-a=call]`); await office.click('#dlg .main'); await done(office, 'Market called off'); assert.equal((await market(yes.marketId)).status, 'cancelled');

  step('a missing question is called off and refunded');
  assert.equal((await market(last)).status, 'open');
  // The market the admin just called off hasn't been paid yet, so it can stand in for an earlier contract.
  const back = await visit(people[6], PHONE); await back.route('**/chain.json', route => route.fulfill({ json: { ...config, old: [{ market: config.market, count: yes.marketId }] } }));
  await go(back, '/bets'); await back.waitForSelector('#bets [data-a=claimold]'); assert.match(await back.innerText('#bets .notice'), /1 STRK to collect from a bet on an earlier version/); await back.screenshot({ path: 'shots/phone-old.png' });
  await back.click('#bets [data-a=claimold]'); await done(back, 'Collected to your wallet'); await back.waitForFunction(() => !document.querySelector('[data-a=claimold]'));
  assert.equal((await chain.positions(people[6].address, yes.marketId))[yes.marketId - 1].claimed, true);
  questions.splice(questions.findIndex(q => q.m.id === listed[last - 1].pm), 1);
  const off = async () => (await chain.markets()).filter(x => x.status === 'cancelled').length, before2 = await off(), held = await chain.balance(shade.address); await keep();
  assert.equal(await off(), before2 + 1); m = await market(last); assert.ok(m.status === 'cancelled' && m.paid === m.bets);
  assert.equal(await chain.balance(shade.address) - held, 2n * STRK, 'the private address got its stake back');
  await go(quiet, '/bets'); await quiet.click('#bets [data-a=sweep]'); await done(quiet, 'Moved to your private balance');
  const [out, sweep] = privateRequests.at(-1); assert.ok(out.type === 'transfer' && out.amount === 'OPEN' && BigInt(out.recipient) === BigInt(friend.address) && sweep.type === 'shadow_account_invoke' && sweep.collect_policy.type === 'all');
  await quiet.click('#wal'); await quiet.click('#dlg [data-a=disconnect]'); assert.equal(await quiet.evaluate(() => localStorage.getItem('privict-shadow')), '{}', 'disconnecting forgets the private address');
  const saved = questions.splice(0); await keep();
  assert.equal(await off(), before2 + 1, 'a Polymarket outage calls nothing off');
  questions.push(...saved);

  step('nothing overflows, every control has a name, and a saved copy opens at once');
  for (const [page, paths] of [[phone, ['/', `/m/${M}`, '/pitch', '/groups', '/g/1', '/bets', '/help']], [laptop, ['/', `/m/${P}`, '/groups', '/bets']], [office, ['/admin']]]) for (const path of paths) {
    await go(page, path); await page.waitForTimeout(400);
    assert.deepEqual(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, [...document.querySelectorAll('button,a,input,select')].filter(e => e.checkVisibility() && !(e.ariaLabel || e.textContent.trim() || e.labels?.length || e.placeholder)).map(e => e.outerHTML.slice(0, 120)), [...document.querySelectorAll('[id]')].map(e => e.id).filter((x, i, all) => all.indexOf(x) !== i)]), [0, [], []], path);
    // The word "close" isn't used in the app. Questions and rules are Polymarket's own words.
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.checkVisibility() && !e.closest('.q,.rules') && [...e.childNodes].some(n => n.nodeType === 3 && /\bclos/i.test(n.data))).map(e => e.textContent)), [], path);
  }
  await phone.route('**/rpc', route => route.abort()); await phone.goto(HOME); await phone.waitForSelector('#markets .mc', { timeout: 3000 }); await said(phone, '#alerts', "Starknet isn't answering");
  assert.deepEqual(errors, []);
  await browser.close(); server.close();
  console.log('\nEverything works.');
} finally {
  rmSync(CHAIN_FILE, { force: true });
}
process.exit(0);
