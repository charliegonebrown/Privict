// Wars, threats, blockades and closed borders. The AI never chooses a question here: it only says how things stand between two sides, and the rules turn that into questions.
import { ask, objects } from './ai.mjs';
import { date, plain } from './lib.mjs';
import { country, finder, pattern, say } from './names.mjs';
import { gist } from './papers.mjs';
import { SHAPES, already, lookup, question, related } from './shapes.mjs';

// Headlines about Hamas often say Gaza, or the Palestinians.
const WIDE = { Hamas: 'hamas|gaza|gazans?|palestin[a-z]{1,4}' }, ways = name => WIDE[name] || pattern(name), names = name => { const r = new RegExp(` (?:${ways(name)}) `); return WIDE[name] ? t => r.test(t) : finder(name, 'side'); };
const bare = name => say(name).replace(/^the /, '');
const STATE = (a, b) => ({
  fighting: `"both" if each of them attacked the other with weapons in the last weeks, "${a}" if only ${a} attacked ${b}, "${b}" if only ${b} attacked ${a}, "no" if neither did. An attack on somebody else, or on somebody else's base in their country, doesn't count`,
  ceasefire: '"yes" if a ceasefire without an end date between them is in force, even if it is sometimes broken, "short" if there is only a truce for a few days or for one town, "no" if there is none or it has collapsed',
  peace_talks: '"yes" if they are talking about a deal to end a war between the two of them, "no" if not',
  threat: `who threatens to attack the other, or prepares for it: "${a}", "${b}", "both" or "no"`,
  invasion: `who may soon send soldiers into the other's land: "${a}", "${b}" or "no"`,
  blockade: `who is blocking the other's ports, ships or planes right now: "${a}", "${b}" or "no"`,
  closed_border: `who has closed its border with the other: "${a}", "${b}", "both" or "no"`,
});
const ARMS = /\b(?:strikes?|attack\w*|military|bomb\w*|invade|invasion|war|missiles?|drills?|exercises?|troops|naval|airstrikes?|weapons?)\b/, MONEY = /\b(?:aid|withdraw\w*|pull ?out|pull|halt|cuts?|funding|sanctions|tariffs?)\b/;
const AIMS = 'threat\\w*|warns?|warned|vows?|vowed|plans?|planning|prepar\\w*|ready|may|could|might|consider\\w*|weighs?|drills?|exercises?|pressure|escalat\\w*|military (?:action|activity|options?|campaign)|invade|invasion|action against';
// "Poland may shoot down Russian missiles" is about what Russia sends, so it isn't a threat against Russia.
const THEIRS = '(?:missiles?|drones?|attacks?|strikes?|threats?|aggression|invasion|incursions?|sabotage|spy|spies|jets?|ships?|planes?|aircraft|tankers?|oil|gas|money|assets)';
// "Trump urges Israel to not strike Iran" and "Possible Israeli strike on Iran" are talk about an attack that hasn't come.
const TALK = /\b(?:possible|potential|looming|imminent|planned|hold off|delay\w*|urges?|urged|opposes?|opposed|against|shouldn t|should not|don t|not (?:to )?(?:strike|attack|bomb|hit)|to not|considers?|considering|weighs?|weighing|if|could|may|might|support for|green light|approval|ahead of|readies|poised)\b/;
/** How many different stories a list of headlines tells. Fifty papers can print the same one. */
export const stories = titles => gist(titles, 40).length;
/** How many different headlines say that the first one threatens or prepares something against the second: "U.S. ramps up planning for strikes on Cuba". In "Iran vows revenge after a strike in Iraq", Iraq is only the place. */
export function aims(news, a, b) {
  const [A, B] = [ways(a), ways(b)], plan = new RegExp(` (?:${A}) (?:\\S+ ){0,9}?(?:${AIMS}) (?:\\S+ ){0,7}?(?<!\\b(?:in|inside|from|via) )(?:${B}) (?!${THEIRS} )`), talk = new RegExp(` (?:${A}) (?:\\S+ ){0,3}?(?:strikes?|attack|bomb|hit|military action) (?:(?:on|against|inside) )?(?:${B}) (?!${THEIRS} )`);
  return stories(news.filter(n => !MONEY.test(n.plain) && ((plan.test(n.plain) && ARMS.test(n.plain)) || (talk.test(n.plain) && TALK.test(n.plain)))).map(n => n.text));
}
// Palestinians who are attacked while picking olives aren't Hamas attacking.
const ARMED = { Hamas: 'hamas|palestinian (?:militants?|gunm[ae]n|fighters?|rockets?)' };
const HIT = 'strikes?|struck|hits?|attacks?|attacked|bombs?|bombed|shells|shelled|pounds?|pounded|targets|targeted|launch(?:es|ed)|fires|fired|kills?|killed|raids?|raided';
/** How many headlines say that the first one has just attacked the second: "Ukrainian drones hit a Russian refinery". A "Kuwait drone attack" happened in Kuwait, so one attack needs the other form of the name: "Kuwaiti attack". */
export function hits(news, a, b) {
  const r = new RegExp(` (${ARMED[a] || ways(a)}) ((?:\\S+ ){0,6}?)(${HIT}) ((?:\\S+ ){0,6}?)(?:${ways(b)}) `), other = /^(?:in|at|during) |\b(?:by|from|as|while|when|says?|said|claims?|blames?|accuses?|intercepts?|intercepted|repels?|shoots?|shot|downs|downed|warns?|fears?|condemns?|slams|after|under|over|amid|if|will|could|may|might|should|not|no|vows?|threat\w*|plans?)\b/;
  return news.filter(n => { const m = n.plain.match(r); return m && !other.test(m[2]) && !other.test(m[4]) && !(/^(?:strike|attack|raid)$/.test(m[3]) && m[1] === plain(a) && !/^united /.test(m[1])); }).length;
}
/** Everything the headlines and Wikipedia's page titles say about two sides, counted. */
export function evidence(news, pages, [a, b]) {
  const both = news.filter(n => [a, b].every(x => names(x)(n.plain))), some = r => both.filter(n => r.test(n.plain)).length, border = /\bborder\b.*\b(?:clos\w+|shut\w*|seals?|sealed)\b|\b(?:clos\w+|shuts?|seals?)\b.*\bborder\b/;
  return {
    aims: { [a]: aims(both, a, b), [b]: aims(both, b, a) }, hits: { [a]: hits(both, a, b), [b]: hits(both, b, a) },
    ceasefire: some(/\b(?:ceasefire|cease fire|truce)\b/) || +pages.some(p => /ceasefire|truce/i.test(p.title) || (/\b202[5-9]\b/.test(p.title) && /ceasefire/i.test(p.text))),
    // "Israel keeps violating the Gaza ceasefire" says that there is one.
    truce: some(/\b(?:violat\w+|breach\w*|break\w*|broke|despite|fragile|shaky|tested|under) (?:\S+ ){0,4}?(?:ceasefire|truce)\b|\b(?:ceasefire|truce) (?:\S+ ){0,3}?(?:violat\w+|breach\w*|holds|holding|tested|in place|in force|agreement signed)\b/),
    // A truce for one town, or over Christmas, isn't the end of the fighting.
    local: some(/\b(?:local|localised|localized|partial|energy|holiday|christmas|easter|ramadan|olympic|temporary|humanitarian) (?:\S+ ){0,3}?(?:ceasefire|truce)\b|\b(?:one city|city|town) (?:\S+ )?(?:ceasefire|truce)\b|\b(?:ceasefire|truce) (?:\S+ ){0,3}?(?:in|for) (?:\S+ ){0,3}?(?:city|town|village)\b/),
    // Wikipedia names a real war after both sides, with the year: "2026 Afghanistan–Pakistan war".
    named: +pages.some(p => /^20(?:2[5-9]|3\d)\b.*\b(?:war|conflict|clashes|offensive)\b/i.test(p.title) && new RegExp(`^\\d{4} (?:(?:${pattern(a)}) (?:${pattern(b)})|(?:${pattern(b)}) (?:${pattern(a)})) `).test(` ${plain(p.title)} `.trimStart())),
    // "2026 Iran war" is a page about a war one of them is in.
    inWar: +pages.some(p => /^20(?:2[5-9]|3\d)\b.*\bwar$/i.test(p.title) && [a, b].some(x => names(x)(` ${plain(p.title)} `))),
    blockade: some(/(?<!\b(?:tech|technology|technological|chips?|digital|information|media|data|trade) )\b(?:blockade|embargo)\b/) || +pages.some(p => /\b(?:blockade|embargo)\b/i.test(p.title)),
    border: some(border), reopens: both.filter(n => border.test(n.plain) && /\b(?:for (?:the next |another )?(?:\d+|two|three|four|five|six|nine|twelve) (?:days?|weeks?|months?)|until|temporarily)\b/.test(n.plain)).length,
  };
}
/** The questions that fit how things stand. Two looks must agree, or the headlines must back up the one that saw it. `heard` counts those headlines. */
export function fitting([a, b], looks, heard = {}) {
  const other = x => (x === a ? b : a), times = (k, ...v) => looks.filter(s => v.includes(s[k])).length, seldom = n => n < (looks.length > 2 ? 2 : 1), out = [], land = [a, b].every(country);
  const by = (k, x, enough) => { const n = times(k, x, 'both'); return n >= 2 || (n === 1 && enough && !times(k, other(x))); }, turned = x => [x, other(x)], loud = (x, k) => (heard.aims?.[x] ?? 0) >= (times(k, x, 'both') === looks.length ? 2 : 3), hurt = x => (heard.hits?.[x] ?? 0) >= 3;
  // A threat needs three different headlines, or two when every look saw it.
  // A war: the AI saw attacks twice, and the headlines tell of attacks from either side, or Wikipedia names this year's war after the two of them. For armed groups it is enough that the AI saw both attack twice.
  const hit = x => heard.hits?.[x] ?? 0, saw = times('fighting', 'both'), war = times('fighting', a, b, 'both') >= 2 && ((hurt(a) && hurt(b)) || (saw > 0 && heard.named > 0) || (saw >= 2 && ((hit(a) > 0 && hit(b) > 0) || !land)));
  // Only sides that fight, or did lately, can break a ceasefire or make peace. Someone who helps them to talk can't.
  const foes = times('fighting', a, b, 'both') > 0 || hit(a) + hit(b) >= 3 || heard.named > 0, small = (heard.local ?? 0) >= 2;
  // While both keep attacking, whatever they agreed on isn't a full ceasefire, unless every look says that it is.
  const said = times('ceasefire', 'yes'), agreed = small || (hurt(a) && hurt(b) && said < looks.length) ? 0 : said, calm = foes && (agreed >= 2 || (!small && !times('ceasefire', 'short') && (heard.truce >= 2 || (agreed > 0 && heard.truce > 0))));
  for (const x of [a, b]) if (!war && by('threat', x) && loud(x, 'threat') && seldom(times('fighting', x, 'both'))) out.push(['attack', ...turned(x)]);
  if (calm && (heard.ceasefire > 0 || heard.truce > 0)) out.push(['ceasefire_ends', a, b]); else if (!calm && war && seldom(agreed)) out.push(['ceasefire', a, b]);
  if ((war || (calm && land) || (heard.inWar && saw > 0 && times('fighting', a, b, 'both') >= 2)) && times('peace_talks', 'yes') >= 2) out.push(['peace_deal', a, b]);
  for (const x of [a, b]) { if (!war && by('invasion', x) && country(x) && loud(x, 'invasion')) out.push(['troops', ...turned(x)]); if (heard.blockade > 0 && by('blockade', x, heard.blockade >= 2)) out.push(['blockade_ends', ...turned(x)]); if (land && heard.border > 0 && !heard.reopens && by('closed_border', x, heard.border >= 2)) out.push(['border_opens', ...turned(x)]); }
  return out;
}
/** Looks twice at how things stand between every two rivals, each time with other pages and headlines, and a third time at everything when the two don't agree. */
export async function conflicts(rivals, news, now, each = 3) {
  const good = [], bad = [], states = [], year = new Date(now).getUTCFullYear();
  for (const r of rivals) {
    const [a, b] = r.sides, [A, B] = [bare(a), bare(b)], keys = STATE(A, B), fields = Object.keys(keys), read = v => { const p = plain(v || '').replace(/^the /, ''), c = country(p); return [a, b].find(x => c === x || p === plain(x) || p === plain(bare(x))) || (['both', 'yes', 'short'].includes(p) ? p : p ? 'no' : null); };
    const look = async (pages, lines) => {
      const told = [...pages.map(p => `(Wikipedia, "${p.title}", updated ${p.day}) ${p.text}`), ...lines];
      const text = await ask(`You check facts for a prediction market. You only trust the text you are given. Today is ${date(now)}.`, `What Wikipedia and this week's news say about ${A} and ${B}:\n${told.map(t => `- ${t}`).join('\n')}\n\nHow do things stand between ${A} and ${B} today, according to that text? Old wars don't count. Reply with one line of JSON and nothing else:\n{${Object.entries(keys).map(([k, v]) => `"${k}": ${v}`).join(',\n')}}`, { heat: 0 });
      const m = objects(text)[0]; return m && Object.fromEntries(fields.map(k => [k, read(m[k])]));
    };
    const pages = [await lookup(`${a} ${b} conflict ${year}`, 2), await lookup(`${a} ${b} war ceasefire talks ${year}`, 2)], seen = [...new Set(pages.flat().map(p => p.title))], looks = [];
    for (const n of [0, 1]) looks.push(await look(pages[n], r.lines.filter((_, i) => i < 3 || i % 2 === n)));
    if (!looks.every(Boolean) || fields.some(k => looks[0][k] !== looks[1][k])) looks.push(await look(seen.map(t => pages.flat().find(p => p.title === t)).slice(0, 3), r.lines));
    const valid = looks.filter(Boolean);
    const heard = evidence(news, pages.flat(), r.sides);
    states.push({ sides: r.sides, size: r.size, looks, heard, seen }); const fits = valid.length > 1 ? fitting(r.sides, valid, heard) : [];
    let kept = 0; for (const [f, x, y] of fits) {
      const q = question(f, { a: x, b: y }, { a: say(x), b: say(y) }, 'World', now, r.lines[0] || ''), all = related(q, news), over = all.find(n => already(SHAPES[f], n.text)); q.key.seen = seen; q.key.told = Math.max(all.length, r.size);
      if (over) bad.push([q, `Already happened: ${over.text.slice(0, 110)}`]); else if (kept >= each) bad.push([q, 'Enough about these two already.']); else { good.push(q); kept++; }
    }
    if (!fits.length) bad.push([{ q: `${say(a)} and ${say(b)}`, p: 50, s: '' }, valid.length > 1 ? 'No form fits these two today.' : 'Not checked.']);
  }
  return { good, bad, states };
}
