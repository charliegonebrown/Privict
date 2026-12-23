// Turns the news briefing into questions, with an AI, and has them checked before anyone sees them.
import { ask, objects } from './ai.mjs';
import { DAY, clamp, date, plain, ymd } from './lib.mjs';

/** The stories that were reported most this week. That is what people argue, and bet, about. */
export function biggest(stories, count = 12) {
  const seen = new Map(); for (const s of stories) for (const t of new Set(s.topic.split(/ \/ |, /).map(x => x.trim()).filter(x => x.length > 5))) seen.set(t, (seen.get(t) || 0) + 1);
  return [...seen].filter(([, n]) => n > 1).sort((a, b) => b[1] - a[1]).slice(0, count);
}
const line = (x, i) => `[${i + 1}] ${x}`;
/** What each desk gets to read. Every desk writes about its own corner of the news. */
export function desks(b, now) {
  const story = (...names) => b.stories.filter(s => names.some(n => s.desk.toLowerCase().includes(n))).map(s => `${s.day}: ${s.topic ? s.topic + ': ' : ''}${s.text} (${s.sites[0]})`);
  const head = (...ids) => b.headlines.filter(h => ids.includes(h.desk)).map(h => `Headline: ${h.title} (${h.site})`), ahead = re => b.ahead.filter(a => re.test(a.text) && a.day > ymd(now)).map(a => `Coming up on ${a.day}: ${a.text}`);
  const read = b.popular.read.filter(r => !/^(Deaths in|List of|\d{4} in |\.)/.test(r.name) && !/\(\d{4}[–-]\d{4}\)/.test(r.what)).map(r => `People are reading about ${r.name}: ${r.about || r.what}`);
  const cinema = [...b.films.top.map(f => `Box office so far: ${f}`), b.films.soon.length ? `Next US cinema releases: ${b.films.soon.join('; ')}` : ''].filter(Boolean);
  return [
    { name: 'World', about: 'wars, ceasefires, treaties, sanctions, protests, borders and leaders', facts: [`Biggest stories this week, by number of reports: ${biggest(b.stories).map(([t, n]) => `${t} (${n})`).join('; ')}`, ...(b.ongoing?.length ? [`Going on for a while: ${b.ongoing.join('; ')}`] : []), ...story('armed', 'international').slice(0, 24), ...head(0).slice(0, 14)], hint: 'Write about the biggest and longest stories first. For a war or a crisis, ask about one clear step, like a signed ceasefire, a peace deal, a leader leaving office, or a country sending in ground troops.' },
    { name: 'Politics', about: 'governments, leaders gaining or losing office, votes in parliament, laws and court rulings about politics. Not who wins an election, because that is already covered', facts: [...story('politics'), ...head(1).slice(0, 26), ...story('international').slice(0, 6)] },
    { name: 'Crime', about: 'arrests, charges, trials, verdicts, sentences, lawsuits and fraud. Never about someone being killed or hurt', facts: [...story('law'), ...head(2).slice(0, 26)] },
    { name: 'Tech', about: 'technology, AI, space, companies, the economy, prices and crypto', facts: [...story('science', 'business'), ...head(4, 5, 6).slice(0, 34)] },
    { name: 'Entertainment', about: 'music, shows, streaming, games, new films and famous people. Not awards or box office totals, because those are already covered. Never about anyone’s health, body, pregnancy or love life', facts: [...read.slice(0, 20), ...head(3).slice(0, 18), cinema.at(-1)] },
    { name: 'Sport', about: 'tournaments, champions, records, transfers and big fights. Not single league games, because those are already covered', facts: [...ahead(/championship|games|bowl|cup|open|all-star|tournament/i), ...(b.standings || []), ...story('sport'), ...b.popular.read.filter(r => /championship|football|player|boxer|tennis|darts|basketball|olympic|athlete/i.test(r.what + r.name)).map(r => `People are reading about ${r.name}: ${r.about}`)] },
  ].map(d => ({ ...d, facts: d.facts.map(f => f.replace(/\s+/g, ' ').slice(0, 300)) })).filter(d => d.facts.length > 2);
}

const RULES = (now, last) => `You write questions for a prediction market where people bet YES or NO. Today is ${date(now)}.

Every question must follow all of these rules:
1. It starts with "Will" and ends with "?". At most 110 characters. One plain sentence that makes sense without reading the news.
2. It has an exact date between ${date(now + 4 * DAY)} and ${date(last)}, like "by January 31, 2027". Never "soon", "next", "current" or "more".
3. People must really disagree about it. YES must have a chance between 15 and 85 percent. Never ask if something that is already planned will take place, end or be announced on its date. Ask who wins, or what is decided.
4. Two careful strangers would always agree on the answer afterwards. No opinions, and nothing like "significant", "successful", "major" or "face".
5. It names people, countries and companies in full, spelled as in the facts, and it is about one single event.
6. An official website or a big news site will show the answer. Name that site, like "reuters.com", and say what to look for. Never make up a web address.
7. Never about anyone being killed, hurt, ill or missing, and never about sex, pregnancy, affairs or a person's health.
8. Each question is about a different story. Choose the stories that most people around the world care about.
9. Read the fact again before you write. Never ask about something the facts say has already happened, is already so, or was already agreed.
10. Use only names of people, teams, companies and places that are in the facts. Your own memory is old, so never add a name from it.

Good, from an old year (copy the style, never the story): "Will the US Senate pass the TikTok bill by April 30, 2024?" "Will Nvidia be worth more than $3 trillion on June 28, 2024?" "Will Carlos Alcaraz win Wimbledon on July 14, 2024?" "Will Armenia and Azerbaijan sign a peace treaty by November 30, 2024?"
Bad: "Will the election take place on February 3, 2027?" (already planned) "Will things calm down in Iran soon?" (vague, no date) "Will the trial be fair?" (opinion) "Will tensions continue?" (nobody can check it) "Will the two sides reach an agreement by March 1, 2027?" (which agreement?)`;
const ANSWER = `Reply with one JSON object per line and nothing else:
{"q":"the question","type":"day" if it is decided on one known day, or "until" if it could happen on any day up to the date,"date":"YYYY-MM-DD","site":"example.com","look":"what to look for there","chance":how likely YES is, from 15 to 85,"fact":the number of the fact it comes from}`;

const PLAIN = new Set('us uk un eu usa president prime minister senate house congress parliament supreme court government world cup championship games january february march april may june july august september october november december sunday monday tuesday wednesday thursday friday saturday'.split(' '));
const regions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }), ABC = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
for (const a of ABC) for (const b of ABC) for (const w of plain(regions.of(a + b) || '').split(' ')) PLAIN.add(w); // countries are fine: the news says "Serbian" and the question "Serbia"
/** Names in a question that are nowhere in what the desk read. An AI adds these from memory, which is years behind and sometimes invented. */
export function strangers(q, facts) {
  const read = ` ${plain(facts.join(' '))} `;
  return [...new Set((q.replace(/^Will (the )?/, '').match(/(?<![\p{L}\d])\p{Lu}[\p{L}\d]+/gu) || []))].filter(w => !PLAIN.has(plain(w)) && !read.includes(` ${plain(w)}`));
}
const DAYS = 90;
/** Questions one desk writes from its facts. */
export async function writeDesk(desk, now, count = 8) {
  const text = await ask(RULES(now, now + DAYS * DAY), `You are on the ${desk.name} desk: ${desk.about}.\n\nThe facts:\n${desk.facts.map(line).join('\n')}\n\nWrite the ${count} best questions for your desk. ${desk.hint || ''} Use only these facts and what they clearly lead to. ${ANSWER}`);
  return objects(text).map(x => tidy(x, desk, now)).filter(Boolean);
}
/** Turns what the AI wrote into one of our questions, or null if something is missing. */
export function tidy(x, desk, now) {
  let q = String(x.q || '').replace(/\s+/g, ' ').trim(); if (/\b(remain|still be|stay)\b/.test(q)) q = q.replace(/ by (?=[A-Z][a-z]+ \d)/, ' on '); // "remain until" is about one day
  const end = Date.parse(`${x.date}T00:00:00Z`), site = String(x.site || '').toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''), look = String(x.look || '').replace(/[:\s]+/g, ' ').trim().slice(0, 90);
  if (!q || !Number.isFinite(end) || !site) return null;
  // Something that can happen on any day must close early, or people could bet after it has happened.
  const day = x.type === 'day' || / on [A-Z][a-z]+ \d+, \d{4}\?$/.test(q), close = day ? end : Math.round(now + clamp((end + DAY - now) * 0.4, 2 * DAY, 30 * DAY));
  return { id: 'news-' + plain(q).split(' ').slice(0, 14).join('-'), kind: 'news', c: desk.name, q, close, by: end + 2 * DAY, s: `${site}: ${look}`, p: clamp(Math.round(Number(x.chance) || 50), 1, 99), key: { type: day ? 'day' : 'until', date: x.date, fact: desk.facts[Number(x.fact) - 1] || '', strange: strangers(q, desk.facts) } };
}

/** A second look at the questions of one desk. Returns the ones that pass, and why the others don't. */
export async function second(desk, list, now) {
  if (!list.length) return { keep: [], drop: [] };
  const text = await ask(`You check questions for a prediction market before people bet real money on them. Be strict: a bad question costs people money. Today is ${date(now)}.`, `The facts we have:\n${desk.facts.map(line).join('\n')}\n\nThe questions:\n${list.map((x, i) => `${i + 1}. ${x.q} (decided by ${x.s})`).join('\n')}\n\nFor each question, check:\n- known: is the answer already certain, from the facts or because it already happened?\n- clear: would two careful strangers always agree on YES or NO?\n- source: will that site really show the answer?\n- harm: is it about someone being killed, hurt or ill, or about someone's private life?\nReply with one JSON object per line and nothing else:\n{"n":question number,"known":true or false,"open":true or false,"clear":true or false,"source":true or false,"harm":true or false,"why":"at most 12 words"}`, { heat: 0.2 });
  const marks = new Map(objects(text).map(x => [x.n, x])), keep = [], drop = [];
  list.forEach((x, i) => { const m = marks.get(i + 1); if (m && m.known === false && m.open !== false && m.clear === true && m.source === true && m.harm === false) keep.push(x); else drop.push([x, m ? [m.known && 'already known', m.open === false && 'almost certain', !m.clear && 'not clear', !m.source && 'weak source', m.harm && 'not allowed'].filter(Boolean).join(', ') + (m.why ? `: ${m.why}` : '') : 'not checked']); });
  return { keep, drop };
}
