// Keeps the updater running on a free web service. An uptime monitor should open "/"
// every 5 minutes so the service doesn't go to sleep.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { provider, review } from './review.mjs';

// Loaded on the side, so the server answers at once while the Starknet library is still starting.
const welcome = import('./welcome.mjs').catch(error => { console.log('New accounts are off: ' + error.message); return null; });
const EVERY = Number(process.env.EVERY_MS || 5 * 60_000), LIMIT = 15 * 60_000;
const script = process.env.UPDATER || fileURLToPath(new URL('updater.mjs', import.meta.url));
let running = false, since = '', last = null, failures = 0, notice = '';

// Each update runs in its own process, so a slow or stuck one can't block this server.
function update() {
  if (running) return;
  running = true;
  let output = '';
  const began = String(Math.floor(Date.now() / 1000));
  const child = spawn(process.execPath, [script], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, SINCE: since } });
  const timer = setTimeout(() => child.kill('SIGKILL'), LIMIT);
  for (const stream of [child.stdout, child.stderr]) stream.on('data', data => { process.stdout.write(data); output = (output + data).slice(-20000); });
  child.on('error', error => console.log('Could not start the updater: ' + error.message));
  child.on('close', code => {
    clearTimeout(timer);
    running = false; last = new Date(); failures = code === 0 ? 0 : failures + 1;
    if (code === 0) since = began;
    // Only show the boxed message: which address to fund, or the contract addresses.
    notice = output.match(/={20,}\n([\s\S]*?)\n={20,}/)?.[1] || '';
  });
}

const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' }); res.end(JSON.stringify(body)); };
/** Reads a small JSON request, or gives null. */
const read = req => new Promise(done => {
  let text = '';
  req.on('data', part => { if (text.length <= 1000) text += part; });
  req.on('end', () => { try { done(text.length > 1000 ? null : JSON.parse(text)); } catch { done(null); } });
  for (const trouble of ['error', 'close']) req.on(trouble, () => done(null));
});

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/start' && req.method === 'POST') {
    const body = await read(req), ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
    return json(res, ...(await (await welcome)?.start(String(body?.key || ''), ip, body?.amount) || [503, { error: "New accounts aren't available right now. You can still use a Starknet wallet." }]));
  }
  if (path === '/status') return json(res, 200, { last: last?.toISOString() || null, failures, running, gifts: (await welcome)?.status() || { on: false }, reviews: !!provider() });
  const asked = path.match(/^\/review\/(\d{1,6})$/);
  if (asked && req.method === 'GET') {
    return json(res, ...review(Number(asked[1])));
  }
  if (path !== '/' && path !== '/healthz') return res.writeHead(404).end();
  // "/" reports trouble after 3 failed updates in a row, so the monitor can alert you.
  const down = path === '/' && failures >= 3;
  res.writeHead(down ? 503 : 200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' });
  if (path === '/healthz') return res.end('ok');
  const state = !last ? 'First update is running. Refresh in a minute.' : failures ? `The last ${failures === 1 ? 'update' : failures + ' updates'} had a problem. See the logs.` : 'Working.';
  res.end(`Privict updater\n\n${state}\n${last ? `Last update: ${last.toUTCString()}\n` : ''}${notice ? `\n${notice}\n` : ''}`);
}).listen(Number(process.env.PORT || 10000), '0.0.0.0', () => console.log('Privict updater is running.'));

update();
setInterval(update, EVERY);
