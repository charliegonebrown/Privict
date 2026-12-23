// What chat apps and search engines get for a market, pitch or group link: the normal page, with
// the question in its title. People never come here. vercel.json only sends known bots.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const file = name => readFileSync(join(process.cwd(), 'docs', name), 'utf8');
const SELECTORS = {
  get_details: '0x320fd3c65e13a766848bb334fb34a6e43986ce8ac8740ed79174ca0324aab27',
  get_markets: '0x36b1bda145bdc1366b78f6ebfb1e112aeb951d634c9893bf5323accbf17652f',
  get_pitches: '0x20ffc70076dc35683a59c32bb2c194e4b21cd84e96038a180cd6c7b63f667b2',
  get_group: '0xfbea6f069341c78d39c04bb1914e4c9bdb1c356fc4f7c5191e767dc8c46d65',
  get_names: '0x3d336624e31f83884ff60c0308844cee3e7221fa5499994138fd8aea3e8b',
};
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

async function call(config, contract, name, args) {
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'starknet_call', params: { request: { contract_address: contract, entry_point_selector: SELECTORS[name], calldata: args.map(a => '0x' + BigInt(a).toString(16)) }, block_id: 'latest' } });
  for (const url of config.rpc.slice(0, 2)) try {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body, signal: AbortSignal.timeout(2500) }), { result } = await res.json();
    if (result) return result.map(BigInt);
  } catch { /* try the next one */ }
  throw new Error('No answer');
}
/** Reads one Cairo text at position `at`. Returns the text and where the next value starts. */
function text(felts, at) {
  const bytes = [], add = (v, n) => { const h = v.toString(16).padStart(n * 2, '0'); for (let i = 0; i < n; i++) bytes.push(parseInt(h.slice(i * 2, i * 2 + 2), 16)); }, words = Number(felts[at]);
  for (let i = 1; i <= words; i++) add(felts[at + i], 31);
  const rest = Number(felts[at + words + 2]);
  if (rest) add(felts[at + words + 1], rest);
  return [new TextDecoder().decode(new Uint8Array(bytes)), at + words + 3];
}
async function market(config, id) {
  const [words, m] = await Promise.all([call(config, config.market, 'get_details', [id, 1]), call(config, config.market, 'get_markets', [id, 1])]);
  if (!words[0]) throw new Error('No such market');
  const [question] = text(words, 1), [yes, no] = [m[4] + (m[5] << 128n), m[6] + (m[7] << 128n)], status = Number(m[8]), all = yes + no;
  const odds = all ? Math.round(Number((yes * 1000n) / all) / 10) : 50;
  return { question, line: status === 3 ? `The result is in: ${m[9] ? 'YES' : 'NO'}.` : status === 4 ? 'This market was called off.' : `YES ${odds}%, NO ${100 - odds}%. What do you think?` };
}
/** What the person who started a group calls themselves. The invite link that was shared is what makes it readable. */
async function starter(config, room, account, code) {
  const { forName, tidy, unlock } = await import('../docs/names.js'), [, low, high] = await call(config, config.names, 'get_names', [room, 1, account]);
  return tidy(await unlock(low + (high << 128n), forName(code, account)));
}
const LOOK = {
  m: market,
  async p(config, id) {
    const f = await call(config, config.pitches, 'get_pitches', [id, 1]);
    if (!f[0]) throw new Error('No such pitch');
    return { question: text(f, 2)[0], line: 'Vote for this question to become a market on Privict.' };
  },
  async g(config, id, code, judge) {
    const f = await call(config, config.groups, 'get_group', [id]), [name, next] = text(f, 0), [own, after] = text(f, next), marketId = Number(f[after + 2]);
    const [question, by] = await Promise.all([marketId ? market(config, marketId).then(m => m.question) : own, code ? starter(config, f[after + 15], f[after], code).catch(() => '') : '']);
    if (judge) return { question, line: `${by ? `${by} asked you` : "You've been asked"} to be the judge in ${name}. You don't bet, and it's free.` };
    return { question, line: `You're invited to bet in ${name}${by ? `, started by ${by}` : ''}. Same stake each, sealed picks, and no wallet needed.` };
  },
};

export default async function handler(req, res) {
  let page = file('index.html');
  try {
    const { kind, id } = req.query, [, digits, code, judge] = String(id).match(/^(\d{1,9})(?:-([A-Za-z0-9]{6,40})(?:-([A-Za-z0-9]{6,40}))?)?/) || [], number = Number(digits);
    if (!LOOK[kind] || !number) throw new Error('Not a page with a preview');
    const { question, line } = await LOOK[kind](JSON.parse(file('chain.json')), number, code, judge);
    const title = esc(question), about = esc(line);
    page = page.replace(/<title>.*?<\/title>/, `<title>${title} | Privict</title>`).replace(/(<meta name="description" content=")[^"]*/, `$1${about}`).replace(/(<meta property="og:title" content=")[^"]*/, `$1${title}`).replace(/(<meta property="og:description" content=")[^"]*/, `$1${about}`);
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=120, stale-while-revalidate=3600');
  } catch { res.setHeader('Cache-Control', 'no-store'); }
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.status(200).send(page);
}
