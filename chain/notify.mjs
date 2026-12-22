// Optional: posts result alerts to a Telegram channel. Does nothing until both settings exist.
// Only public market information is sent, never who bet.
const API = process.env.TELEGRAM_API || 'https://api.telegram.org';
const SITE = 'https://privict.vercel.app/bets';

const until = t => new Date(t * 1000).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
export const texts = {
  result: (m, yes, at) => `Result posted: ${yes ? 'YES' : 'NO'}\n\n${m.q}\n\nIf you bet on this and the result is wrong, you can dispute it until ${until(at + 86400)}.\n${SITE}`,
  disputed: m => `Result disputed\n\n${m.q}\n\nThe arbiter has until ${until(m.stageAt + 7 * 86400)} to decide. If there's no decision, everyone gets their stake back.`,
  paid: m => `Final result: ${m.outcome ? 'YES' : 'NO'}\n\n${m.q}\n\nWinners are being paid now. There's nothing to collect.\n${SITE}`,
  off: m => `Market called off\n\n${m.q}\n\nEveryone gets their stake back.\n${SITE}`,
};

/** A failed alert is logged but never stops an update. The bot's token is never logged. */
export async function notify(text) {
  const token = process.env.TELEGRAM_TOKEN?.trim(), chat = process.env.TELEGRAM_CHAT?.trim();
  if (!token || !chat) return false;
  try {
    const res = await fetch(`${API}/bot${token}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: chat, text, link_preview_options: { is_disabled: true } }), signal: AbortSignal.timeout(15000) });
    if (res.ok) return true;
    console.log(`Telegram refused an alert (${res.status}). Check the bot is an admin of the channel.`);
  } catch { console.log('Could not reach Telegram to send an alert.'); }
  return false;
}
