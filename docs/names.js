// Names in group bets. They are scrambled with the group's invite code before they go on Starknet, so only people
// with the link can read them. Used by the app, and by api/preview.mjs for the text in chat apps.

/** The most a name can hold, in bytes. Most letters take one, and some alphabets take two or three. */
const LONGEST = 26;
const toHex = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
const sha256 = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', typeof text === 'string' ? new TextEncoder().encode(text) : text));

/** A name without extra spaces, or hidden characters that could make it look like someone else's. */
export const tidy = name => String(name).normalize('NFC').replace(/[\t\n\r]/g, ' ').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim();
/** What is wrong with a name, if anything. No name at all is fine. */
export const nameProblem = name => (new TextEncoder().encode(name).length > LONGEST ? 'Use a shorter name.' : /^(you|privict|judge)$/i.test(name) ? 'Choose another name.' : '');

/** Who can read what: a name needs the invite code, and the copy of the code needs its owner's key. */
export const forName = (code, account) => `name ${code} ${BigInt(account).toString(16)}`;
export const forCode = (key, room) => `code ${BigInt(key).toString(16)} ${BigInt(room).toString(16)}`;

/**
 * Scrambles a short text with a secret. The 32 bytes are 4 random ones, so the same text never looks the same twice,
 * then 2 to check that it was opened with the right secret, then the text.
 */
export async function lock(text, secret) {
  const words = new TextEncoder().encode(text), all = new Uint8Array(32);
  if (words.length > LONGEST) throw new Error('Use a shorter name.');
  crypto.getRandomValues(all.subarray(0, 4)); all.set((await sha256(words)).subarray(0, 2), 4); all.set(words, 6);
  await scramble(all, secret);
  return BigInt('0x' + toHex(all));
}
/** The text again, or nothing if the secret is wrong. */
export async function unlock(value, secret) {
  if (!value) return '';
  const all = Uint8Array.from(BigInt(value).toString(16).padStart(64, '0').match(/../g), b => parseInt(b, 16));
  await scramble(all, secret);
  let end = 32;
  while (end > 6 && !all[end - 1]) end--;
  const words = all.slice(6, end), check = await sha256(words);
  return end > 6 && check[0] === all[4] && check[1] === all[5] ? new TextDecoder().decode(words) : '';
}
/** Mixes everything after the random part with a hash of the secret. Doing it twice undoes it. */
async function scramble(all, secret) {
  const mask = await sha256(`privict ${toHex(all.subarray(0, 4))} ${secret}`);
  for (let i = 4; i < 32; i++) all[i] ^= mask[i - 4];
}
