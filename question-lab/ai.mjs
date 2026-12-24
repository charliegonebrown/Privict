// Talks to whichever AI is set up. Any service that speaks the usual chat format works:
//   AI_URL   where it is, like http://127.0.0.1:8080/v1 (a free model running on this machine)
//            or https://generativelanguage.googleapis.com/v1beta/openai (Google's Gemini)
//   AI_KEY   its key, if it needs one      AI_MODEL   the model's name
import http from 'node:http';
import https from 'node:https';
const url = () => (process.env.AI_URL || '').replace(/\/$/, '');
export const hasAI = () => !!url();
export const used = { calls: 0, words: 0, seconds: 0 };
export async function ask(system, user, { max = 2600, heat = 0.6 } = {}) {
  const t = Date.now(), body = { model: process.env.AI_MODEL || 'local', temperature: heat, max_tokens: max, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] };
  if (/gpt-oss/.test(body.model)) body.reasoning_effort = 'low';
  // A free model on a small machine must answer straight away, without thinking out loud first.
  if (/127\.0\.0\.1|localhost/.test(url())) body.chat_template_kwargs = { enable_thinking: false };
  const raw = await post(url() + '/chat/completions', body, { ...(process.env.AI_KEY && { authorization: `Bearer ${process.env.AI_KEY}` }) });
  const data = JSON.parse(raw), text = data.choices?.[0]?.message?.content || '';
  used.calls++; used.words += data.usage?.completion_tokens || 0; used.seconds += (Date.now() - t) / 1000;
  return text;
}
/** Node's own fetch gives up after five minutes, and a slow model can need longer. */
function post(where, body, headers) {
  return new Promise((done, fail) => {
    const req = (where.startsWith('https') ? https : http).request(where, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, timeout: 25 * 60_000 }, res => { let out = ''; res.setEncoding('utf8').on('data', c => { out += c; }).on('end', () => (res.statusCode < 300 ? done(out) : fail(new Error(`The AI answered ${res.statusCode}: ${out.slice(0, 200)}`)))); });
    req.on('timeout', () => req.destroy(new Error('The AI took too long.'))).on('error', fail).end(JSON.stringify(body));
  });
}
/** Pulls every {...} object out of a reply, whatever is written around them. */
export function objects(text, keys = ['q', 'form', 'happened', 'fighting']) {
  const out = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{') continue;
    let depth = 0, quoted = false, j = i;
    for (; j < text.length; j++) { const c = text[j]; if (quoted) { if (c === '\\') j++; else if (c === '"') quoted = false; } else if (c === '"') quoted = true; else if (c === '{') depth++; else if (c === '}' && !--depth) break; }
    try { const x = JSON.parse(text.slice(i, j + 1)); if (x && keys.some(k => typeof x[k] === 'string')) { out.push(x); i = j; } else if (x && typeof x.n === 'number') { out.push(x); i = j; } } catch { /* not a whole object, look inside it */ }
  }
  return out;
}
