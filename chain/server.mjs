// Keeps the updater running on a free web service. An uptime monitor should open "/"
// every 5 minutes so the service doesn't go to sleep.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { review } from './review.mjs';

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

createServer((req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const asked = path.match(/^\/review\/(\d{1,6})$/);
  if (asked && req.method === 'GET') {
    const [status, body] = review(Number(asked[1]));
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' });
    return res.end(JSON.stringify(body));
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
