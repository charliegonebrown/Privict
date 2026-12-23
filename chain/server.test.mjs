import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const server = fileURLToPath(new URL('server.mjs', import.meta.url)), wait = ms => new Promise(r => setTimeout(r, ms));
async function withServer(port, code, check) {
  const file = join(mkdtempSync(join(tmpdir(), 'privict-')), 'updater.mjs');
  writeFileSync(file, code);
  const child = spawn(process.execPath, [server], { env: { ...process.env, PORT: port, UPDATER: file, EVERY_MS: 150, PRIVICT_SECRET: 'do-not-show-this' }, stdio: 'ignore' });
  const get = async (path = '/', options) => { const res = await fetch(`http://127.0.0.1:${port}${path}`, options); return { status: res.status, body: await res.text() }; };
  try { await wait(2000); await check(get); } finally { child.kill(); }
}

test('shows the funding address and answers monitors', () => withServer(18901, "const l='='.repeat(64);console.log(`\\n${l}\\nSEND TEST STRK\\n\\n0xabc\\n${l}\\n`,'private detail')", async get => {
  const page = await get();
  assert.equal(page.status, 200);
  assert.match(page.body, /Working\.[\s\S]*SEND TEST STRK\n\n0xabc/);
  assert.doesNotMatch(page.body, /private detail|do-not-show/);
  assert.equal((await get('/', { method: 'HEAD' })).status, 200);
  assert.equal((await get('/other')).status, 404);
}));
test('reports trouble after repeated failures, but stays up', () => withServer(18902, "console.log('secret error');process.exit(1)", async get => {
  const page = await get();
  assert.equal(page.status, 503);
  assert.doesNotMatch(page.body, /secret error/);
  assert.equal((await get('/healthz')).status, 200);
}));
test('stays responsive while an update is slow', () => withServer(18903, 'const t=Date.now();while(Date.now()-t<5000);', async get => {
  const start = Date.now(), page = await get();
  assert.match(page.body, /First update is running/);
  assert.ok(Date.now() - start < 1000);
}));
test('a failed update shows its short reason', () => withServer(18904, "const l='='.repeat(64);console.log(`\\n${l}\\nTHE UPDATE STOPPED\\n\\nwhy\\n${l}\\n`);process.exit(1)", async get => {
  assert.match((await get()).body, /THE UPDATE STOPPED\n\nwhy/);
}));
test('answers the app, and refuses requests that make no sense', () => withServer(18905, "console.log('fine')", async get => {
  const status = JSON.parse((await get('/status')).body);
  assert.ok(status.last && status.failures === 0 && status.gifts.on && status.gifts.daily === 800 && status.reviews === false); assert.doesNotMatch(JSON.stringify(status), /do-not-show|gemini|claude|tavily/i);
  const start = body => get('/start', { method: 'POST', body });
  assert.equal((await start('{"key":"0x5"}')).status, 400); assert.equal((await start('not json')).status, 400); assert.equal((await start('x'.repeat(5000))).status, 400); assert.equal((await get('/start')).status, 404);
}));
