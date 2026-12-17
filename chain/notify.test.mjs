import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

const got = []; let code = 200;
const server = createServer((req, res) => { let body = ''; req.on('data', d => body += d).on('end', () => { got.push([req.url, JSON.parse(body)]); res.writeHead(code).end('{}'); }); });
await new Promise(r => server.listen(0, r));
process.env.TELEGRAM_API = `http://127.0.0.1:${server.address().port}`;
const { notify, texts } = await import('./notify.mjs');
test.after(() => server.close());

test('stays quiet until it is set up', async () => { assert.equal(await notify('x'), false); assert.equal(got.length, 0); });
test('sends an alert, and a refusal never throws or leaks the token', async t => {
  Object.assign(process.env, { TELEGRAM_TOKEN: '123:secret', TELEGRAM_CHAT: '@privict' });
  assert.equal(await notify(texts.result({ q: 'Will it rain?' }, true, 1766016000)), true);
  assert.equal(got[0][1].chat_id, '@privict'); assert.match(got[0][1].text, /YES[\s\S]*Will it rain\?[\s\S]*dispute it until/);
  const log = t.mock.method(console, 'log', () => {}); code = 403;
  assert.equal(await notify('x'), false);
  assert.ok(log.mock.calls.length === 1 && !JSON.stringify(log.mock.calls.map(c => c.arguments)).includes('secret'));
});
