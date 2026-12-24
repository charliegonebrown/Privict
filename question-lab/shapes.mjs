// Fixed shapes for questions about the news. The AI only picks a story and fills in the names.
// The wording, the date and the source are ours, so every question can be settled the same way by anyone.
import { ask, objects } from './ai.mjs';
import { CARDS, readCard } from './cards.mjs';
import { DAY, PAST, date, load, pageThen, plain, ymd } from './lib.mjs';
import { club, country, finder, mentions, pattern, say } from './names.mjs';
import { gist } from './papers.mjs';
import { dates, early } from './ready.mjs';
import { hint, proof, victim } from './spot.mjs';

// ---- the shapes
// q: the question   when: what must be true today, or the question makes no sense   look: what settles it
// done: words in a headline that say it has already happened   times: how many headlines must say so (one, unless set)
// far: uses the later date   p: a rough chance of YES   same: how such a question sounds elsewhere, only used to compare
const two = { a: 'side', b: 'side' }, who = { a: 'person' }, its = name => (/s$/.test(name) && /houthis|rebels|forces|fighters|militants/i.test(name) ? 'their' : 'its');
export const SHAPES = {
  ceasefire_ends: { desk: ['Rivals'], slots: two, q: (x, d) => `Will the ceasefire between ${x.a} and ${x.b} end by ${d}?`, when: x => `a ceasefire without an end date between ${x.a} and ${x.b} is in force right now. A short truce for a holiday doesn't count`, look: 'Either side says it is over, or attacks the other', p: 25, same: /ceasefire (?:continues|holds|ends|broken|through)|effective ceasefire/, find: x => `${x.a} ${x.b} ceasefire` },
  ceasefire: { desk: ['Rivals'], slots: two, q: (x, d) => `Will ${x.a} and ${x.b} agree to a full ceasefire by ${d}?`, when: x => `${x.a} and ${x.b} are attacking each other these weeks, and no lasting ceasefire between them is in force. A short truce for a holiday doesn't count`, look: 'Both sides agree to stop fighting, with no end date', p: 20, same: /ceasefire (?:by|before|agreement|deal|in)|ceasefire/, not: /continues|through|holds/, find: x => `${x.a} ${x.b} war ceasefire` },
  peace_deal: { desk: ['Rivals'], slots: two, q: (x, d) => `Will ${x.a} and ${x.b} sign a peace deal by ${d}?`, when: x => `${x.a} and ${x.b} fought a war against each other this year, or are still fighting it, and haven't signed a peace deal yet`, look: 'A peace agreement signed by both sides', far: true, p: 12, same: /peace (?:deal|agreement|treaty)|nuclear deal|final .*deal/, find: x => `${x.a} ${x.b} peace negotiations` },
  attack: { desk: ['Rivals'], slots: two, q: (x, d) => `Will ${x.a} carry out a military strike on ${x.b === 'the US' ? 'US forces' : x.b} by ${d}?`, when: x => `${x.a} has threatened to attack ${x.b} or is planning it, and hasn't attacked it in the last weeks`, look: 'A strike confirmed by either government', p: 22, same: /military action|strikes?|attack|military clash/, find: x => `${x.a} ${x.b} strikes threat` },
  troops: { desk: ['Rivals'], slots: two, q: (x, d) => `Will ${x.a} send ground troops into ${x.b} by ${d}?`, when: x => `people fear that ${x.a} will invade ${x.b}, and it has no ground troops fighting there now`, look: 'Ground troops reported by several big news agencies', far: true, p: 12, same: /invade|invasion|ground (?:troops|forces)|troops/, find: x => `${x.a} ${x.b} invasion` },
  takes_city: { desk: ['World'], slots: { a: 'side', place: 'place' }, q: (x, d) => `Will ${x.a} take full control of ${x.place} by ${d}?`, when: x => `${x.a} is advancing on ${x.place} and doesn't control it yet`, look: 'Full control reported by a big news agency', p: 22, same: /captures?|takes?|control/, find: x => `${x.a} ${x.place} offensive` },
  leaders_meet: { desk: ['World', 'Politics'], slots: { a: 'person', b: 'person' }, q: (x, d) => `Will ${x.a} and ${x.b} meet in person by ${d}?`, when: x => `a meeting between ${x.a} and ${x.b} is planned or talked about, and they haven't just met`, look: 'A meeting in person, with photos', p: 22, same: /meet/, find: x => `${x.a} ${x.b} meeting summit`, done: /\bmet\b|\b(?:after|following|during|from) (?:\S+ ){0,4}(?:meeting|talks|summit)\b|\bmeets with\b|(?<!\b(?:to|will|could|may|might|should) )\bmeets? (?:in|for|at)\b/i },
  blockade_ends: { desk: ['Rivals'], slots: two, q: (x, d) => `Will ${x.a} lift ${its(x.a)} blockade of ${x.b} by ${d}?`, when: x => `${x.a} is blockading ${x.b} right now`, look: 'An official end of the blockade', p: 18, same: /blockade/, find: x => `${x.a} blockade of ${x.b}`, done: /\b(?:lifts|lifted|ends|ended) (?:\S+ ){0,3}blockade\b/i },
  border_opens: { desk: ['Rivals'], slots: { a: 'country', b: 'country' }, q: (x, d) => `Will ${x.a} fully reopen ${its(x.a)} border with ${x.b} by ${d}?`, when: x => `${x.a} has closed its border with ${x.b}, or part of it`, look: 'An official reopening of every crossing', p: 30, same: /border/, find: x => `${x.a} ${x.b} border closure`, done: /\breopen(?:s|ed) (?:\S+ ){0,3}border\b|\bborder (?:\S+ ){0,3}reopen(?:s|ed)\b/i },
  keeps_job: { desk: ['Politics', 'Tech', 'Sport'], slots: { a: 'person', job: 'job' }, q: (x, d) => `Will ${x.a} still be ${x.job} on ${d}?`, when: x => `${x.a} is ${x.job} now, and is under pressure to leave`, look: 'Who holds the job on that day', far: true, day: true, p: 75, same: /\bout\b|resign|leaves?|fired|removed/, find: x => `${x.a} ${x.job}`, done: /\b(?:resigns|resigned|steps down|stepped down|quits|ousted|sacked|fired)\b/i, times: 3 },
  new_job: { desk: ['Politics', 'Tech', 'Sport'], slots: { a: 'person', job: 'job' }, q: (x, d) => `Will ${x.a} become ${x.job} by ${d}?`, when: x => `the job of ${x.job} is open or about to open, and ${x.a} is one of the favourites`, look: 'An official appointment', far: true, p: 30, same: /next|new|become|nominee|winner/, find: x => `${x.job} ${x.a}`, done: /\b(?:appointed|named|elected|sworn in|confirmed as|takes over|hired)\b/i, times: 2 },
  job_filled: { desk: ['Politics', 'World'], slots: { job: 'job' }, q: (x, d) => `Will a new ${x.job} be chosen by ${d}?`, when: x => `the job of ${x.job} is empty, or held by someone temporary`, look: 'An official choice of a permanent successor', far: true, p: 45, same: /next|new|selected|chosen/, find: x => `${x.job} selection` },
  early_vote: { desk: ['Politics'], slots: { a: 'country' }, q: (x, d) => `Will ${x.a} call an early election by ${d}?`, when: x => `the government of ${x.a} is in trouble, and an early election is being talked about`, look: 'An official date for an early election', p: 20, same: /snap election|early election|election called/, find: x => `${x.a} snap election government crisis`, done: /\b(?:calls|called|announces|announced|sets) (?:an? )?(?:snap|early) (?:\S+ )?election\b/i },
  charged: { desk: ['Crime'], slots: who, q: (x, d) => `Will ${x.a} be formally charged by ${d}?`, when: x => `${x.a} has been arrested or is under investigation, and hasn't been charged or indicted yet`, look: 'Formal charges in court documents', p: 35, same: /charged|indicted/, find: x => `${x.a}`, done: /\b(?:indicted|indictment|indicts|charged|charges|arraigned|faces trial)\b/i },
  guilty: { desk: ['Crime'], slots: who, q: (x, d) => `Will ${x.a} be found guilty by ${d}?`, when: x => `the trial of ${x.a} has started, or a court has set a date for it in the next three months, and there is no verdict yet`, look: 'A guilty verdict in court', p: 40, same: /guilty|convicted|verdict/, find: x => `${x.a} trial`, far: true, done: /\b(?:found guilty|convicted|convicts|pleads guilty|pleaded guilty|acquitted|cleared of)\b/i },
  sentenced: { desk: ['Crime'], slots: who, q: (x, d) => `Will ${x.a} be sentenced by ${d}?`, when: x => `${x.a} has been found guilty and is waiting for the sentence`, look: 'A sentence given in court', far: true, p: 45, same: /sentenced|prison/, find: x => `${x.a}`, done: /\bsentenced\b|\bjailed for\b|\bfined?\b|\bprobation\b|\bspared (?:jail|prison)\b|\b(?:gets|given|handed) (?:\S+ ){0,2}(?:years?|months|life)\b/i },
  freed: { desk: ['Crime', 'Politics'], slots: who, q: (x, d) => `Will ${x.a} be released from custody by ${d}?`, when: x => `${x.a} is in prison or custody now, and may well get out in the next months: a hearing, a bail request, a deal or the end of the sentence is coming up`, look: 'A confirmed release', p: 20, same: /released|custody|freed/, find: x => `${x.a}`, done: /\b(?:released|freed|out on bail|granted bail|walks free)\b/i },
  becomes_law: { desk: ['Politics', 'Crime', 'Tech'], slots: { thing: 'thing', a: 'country' }, q: (x, d) => `Will the ${x.thing.replace(/^the /i, '')} become law in ${x.a} by ${d}?`, when: x => `the ${x.thing.replace(/^the /i, '')} is being voted on in ${x.a} and isn't law yet`, look: 'Signed, or in force', p: 22, same: /law|signed|pass/, find: x => `${x.thing}`, done: /\binto law\b|\bbecomes law\b|\bbecame law\b|\bsigns (?:\S+ ){0,3}(?:bill|act)\b/i },
  signs_bill: { desk: ['Politics'], slots: { a: 'person', thing: 'thing' }, q: (x, d) => `Will ${x.a} sign the ${x.thing.replace(/^the /i, '')} by ${d}?`, when: x => `the ${x.thing.replace(/^the /i, '')} has passed parliament or Congress and is waiting for ${x.a} to sign it`, look: 'Signed by hand, not vetoed', p: 50, same: /sign|veto/, find: x => `${x.thing}`, done: /\b(?:signs|signed|vetoes|vetoed)\b/i },
  returns: { desk: ['Politics', 'Crime'], slots: { a: 'person', b: 'country' }, q: (x, d) => `Will ${x.a} return to ${x.b} by ${d}?`, when: x => `${x.a} has fled or lives outside ${x.b}, and a return or an extradition is being talked about`, look: 'Seen in the country by big news agencies', far: true, p: 12, same: /return|extradit/, find: x => `${x.a} ${x.b} return extradition`, done: /\b(?:returned|extradited|arrives|arrived)\b/i },
  comes_out: { desk: ['Tech'], slots: { a: 'company', thing: 'thing' }, q: (x, d) => `Will ${x.a} release ${x.thing} by ${d}?`, when: x => `${x.a} is expected to release ${x.thing}, and it isn't out yet`, look: 'Anyone can get it', far: true, p: 35, same: /released?|launch/, find: x => `${x.thing} ${x.a}`, done: /\b(?:launches|launched|releases|released|now available|rolls out|rolled out)\b/i, times: 2 },
  goes_public: { desk: ['Tech'], slots: { a: 'company' }, q: (x, d) => `Will shares of ${x.a} start trading on a stock market by ${d}?`, when: x => `${x.a} plans to sell its shares on a stock market for the first time, and hasn't yet`, look: 'The first day of trading', far: true, p: 25, same: /ipo|public/, find: x => `${x.a} initial public offering`, done: /\b(?:debuts?|lists|listed) (?:on|at)\b|\b(?:starts|begins|started|began) trading\b|\bmakes (?:\S+ ){0,2}debut\b|\b(?:to list|lists|listing) (?:today|tomorrow)\b|\ballotment\b/i },
  deal_closes: { desk: ['Tech'], slots: { a: 'company', b: 'company' }, q: (x, d) => `Will ${x.a} complete its takeover of ${x.b} by ${d}?`, when: x => `${x.a} has agreed or offered to buy ${x.b}, and the deal isn't completed yet`, look: 'The companies say the deal is completed', far: true, p: 40, same: /acqui|merger|takeover|buys?/, find: x => `${x.a} acquisition of ${x.b}`, done: /\b(?:completes?|completed|closes|closed|finali[sz]es) (?:\S+ ){0,4}(?:acquisition|takeover|merger|deal|purchase|buyout)\b/i },
  dispute_ends: { desk: ['Sport', 'Tech', 'Politics'], slots: { thing: 'thing' }, q: (x, d) => `Will the ${x.thing.replace(/^the /i, '')} end by ${d}?`, when: x => `the ${x.thing.replace(/^the /i, '')} is a strike, lockout or shutdown that is going on now, and nobody has set the day it ends`, look: 'Both sides say it is over', p: 30, same: /end|over|deal/, find: x => `${x.thing}`, done: /\b(?:ends|ended|is over|called off|agreement reached|reach(?:es)? (?:\S+ ){0,2}(?:deal|agreement))\b/i, times: 2 },
  joins_club: { desk: ['Sport'], slots: { a: 'person', b: 'club' }, q: (x, d) => `Will ${x.a} join ${x.b} by ${d}?`, when: x => `${x.a} is in talks or strongly linked with a move to ${x.b}`, look: 'Announced by the club', p: 30, same: /join|transfer|sign|next team/, find: x => `${x.a} ${x.b}`, done: /\b(?:signs for|has signed|have signed|joins|completes? (?:\S+ ){0,2}(?:move|transfer|switch)|unveiled|seals?)\b|\bofficial:/i },
};
const TYPES = { side: 'a country, or an armed group like Hamas', country: 'a country', person: 'the full name of someone famous', job: 'the job, written like "CEO of Nvidia"', place: 'a town or city', thing: 'its exact name, like "GPT-7" or "Online Safety Bill"', company: 'a company', club: 'a sports club' };
const NOT_JOB = /^(?:president|prime minister|king|queen|chancellor|supreme leader|emir|premier)\b|^(?:us |u\.s\. |united states |american )?(?:secretary of|(?:\S+['’]s )?(?:defen[cs]e|war|treasury|homeland security|commerce|energy|health|education|labor|agriculture|transportation|interior|housing|pentagon) (?:secretary|chief|boss)|attorney general|(?:fbi|cia) director|director of (?:the )?(?:fbi|cia|national intelligence))|president of|prime minister of/i;

const RULES = now => `You help a prediction market where people bet YES or NO. You don't write questions, you only fill in forms. Today is ${date(now)}.`;
/** Asks the AI to fill in the best forms for one desk. Returns our own questions, and what was wrong with the others. */
export async function fill(desk, now, count = 8) {
  const own = Object.entries(SHAPES).filter(([, s]) => s.desk.includes(desk.name)), { soon, far } = dates(now), blank = s => Object.fromEntries(Object.keys(s.slots).map(k => [k, k.toUpperCase()]));
  const forms = own.map(([name, s]) => `- ${name} (${Object.entries(s.slots).map(([k, t]) => `${k}: ${TYPES[t]}`).join('; ')}). "${s.q(blank(s), date(s.far ? far : soon))}" Only when ${s.when(blank(s))}.`).join('\n');
  const text = await ask(RULES(now), `You are on the ${desk.name} desk: ${desk.about}.\n\nThe facts:\n${desk.facts.map((x, i) => `[${i + 1}] ${x}`).join('\n')}\n\nThe forms:\n${forms}\n\nFill in the ${count} best forms. Rules:\n1. Choose the stories that most people in the world are talking about. "(41 papers)" tells you how many newspapers wrote about someone. One form for each story.\n2. Use a form only when the facts show that its "only when" is true today. Never use it for something that has already happened.\n3. Use only names that are in the facts, written in full. Your own memory is old, so never add a name from it.\n4. People must be famous: politicians, bosses, stars, athletes. Never a private person, a victim or a child.\n5. If only a few stories fit, fill in fewer forms.\nReply with one JSON object per line and nothing else, like this:\n{"form":"${own[0][0]}",${Object.keys(own[0][1].slots).map(k => `"${k}":"…"`).join(',')},"fact":the number of the fact}`, { heat: 0.3 });
  const good = [], bad = [];
  for (const x of objects(text)) {
    let r = build(x, desk, now); if (/new US Congress/.test(r.why || '') && desk.president) { const y = build({ ...x, form: 'signs_bill', a: desk.president }, desk, now); if (y.question) r = y; }
    if (r.question) { if (!good.some(g => g.id === r.question.id)) good.push(r.question); } else bad.push([{ q: asked(x, now), p: 50, s: '' }, r.why]); }
  return { good, bad };
}
/** What a form that was thrown away would have asked, so a person can still read it. */
function asked(x, now) { const shape = SHAPES[x.form], { soon, far } = dates(now); if (!shape || Object.keys(shape.slots).some(k => !x[k])) return JSON.stringify(x).slice(0, 160); return shape.q(Object.fromEntries(Object.keys(shape.slots).map(k => [k, String(x[k])])), date(shape.far ? far : soon)); }
/** "Macron" is Emmanuel Macron: a leader we know, or someone whose full name is in the news. */
function fullName(v, desk) {
  const own = (desk.names || []).filter(n => plain(n).split(' ').at(-1) === plain(v)); if (own.length === 1) return own[0];
  const seen = new Map(); for (const [, n] of (desk.all || desk.facts).join(' ').matchAll(new RegExp(`((?:\\p{Lu}[\\p{L}'’-]+ ){1,2}${v.replace(/[^\p{L}'’-]/gu, '')})(?![\\p{L}])`, 'gu'))) seen.set(n, (seen.get(n) || 0) + 1);
  const [best] = [...seen].filter(([n]) => !/^(?:President|Prime|Minister|Mr|Mrs|King|Pope|Sir|The|New|Former|Governor|Senator|Coach|CEO) /.test(n)).sort((a, b) => b[1] - a[1]); return best?.[0] || null;
}
const SECOND = 'Resources|Solutions|Group|Holdings?|Bank|Technolog(?:y|ies)|Energy|Pharma(?:ceuticals)?|Therapeutics|Systems|Networks|Industries|Partners|Capital|Financial|Motors|Airlines|Foods|Brands|Media|Entertainment|Studios|Labs|Health(?:care)?|Materials|International|Petroleum|Mining|Minerals|Metals|Steel|Power|Renewables';
/** "EQT to buy Range Resources" is about Range Resources, not about a firm called Range. */
export function wholeName(v, text) { const at = v.replace(/[^\p{L}\p{N} ]/gu, '.'), more = [...text.matchAll(new RegExp(`(?<![\\p{L}])${at}(?: (${SECOND}))?(?![\\p{L}])`, 'gu'))], big = more.filter(m => m[1]); return big.length && big.length >= more.length / 2 ? `${v} ${big[0][1]}` : v; }
/** Is this whole name in the facts, with at most two names more in the middle? */
const named = (v, facts) => { const w = plain(v).split(' '); return facts.includes(` ${w.join(' ')} `) || new RegExp(` ${w[0]} (?:\\S+ ){0,2}?${w.at(-1)} `).test(facts); };
/** Turns one filled-in form into a question, or says why it can't be one. */
export function build(x, desk, now) {
  const shape = SHAPES[x.form]; if (!shape) return { why: 'Used a form that doesn’t exist.' };
  const facts = ` ${plain((desk.all || desk.facts).join(' '))} `, slots = {}, names = {};
  for (const [k, type] of Object.entries(shape.slots)) {
    let v = String(x[k] || '').replace(/\s+/g, ' ').replace(/^["“]|["”.]$/g, '').trim(); if (!v || v.length > 60 || /^(unknown|none|n\/a|…)$/i.test(v)) return { why: 'Left part of the form empty.' };
    if (type === 'country' || type === 'side') { const c = country(v); if (!c && type === 'country') return { why: `${v} isn't a country.` }; if (c) v = c; else if (!facts.includes(` ${plain(v)}`)) return { why: `Never read about ${v}.` }; }
    else if (type === 'person' && (!v.includes(' ') || /^(?:van|von|de|da|di|del|della|le|la|el|al|bin|ibn|ter|dos|den)\b/i.test(v))) v = fullName(v, desk) || v.split(' ').at(-1);
    // The AI may mix two people up, like "Benjamin Eisenkot". Then the last name decides who is meant.
    else if (type === 'person' && !(desk.names || []).includes(v) && !named(v, facts)) v = fullName(v.split(' ').at(-1), desk) || v;
    if (type === 'person' && !/^\p{Lu}\S*(?: (?:(?:van|von|der|den|de|da|di|del|della|dos|du|la|le|el|al|bin|ibn|bint|ten|ter|y) )*(?:\p{Lu}|al-|el-)\S*)+$/u.test(v)) return { why: `${v} isn't a full name.` };
    if (type === 'job' && !/\b(?:c[efot]o|chief|president|chair\w*|director|head|coach|manager|minister|secretary|leader|speaker|governor|mayor|commissioner|judge|justice|pope|archbishop|ambassador|envoy|general|captain|editor|host|owner|attorney|senator|premier|superintendent|principal|officer|chancellor|commander|treasurer|boss|king|queen)\b/i.test(v)) return { why: `"${v}" isn't a job.` };
    if (type === 'person' ? !((desk.names || []).includes(v) && facts.includes(` ${plain(v).split(' ').at(-1)}`)) && !named(v, facts) : !['country', 'side'].includes(type) && !plain(v).split(' ').filter(w => w.length > 3).every(w => facts.includes(` ${w.slice(0, 6)}`))) return { why: `Never read about ${v}.` };
    if (type === 'place' && !v.split(' ').every(w => /^\p{Lu}|^(?:of|the|al|de|el|la)$/u.test(w))) return { why: `"${v}" isn't the name of a place.` };
    if (type === 'place' && /\b(?:strip|province|region|state|district|county|oblast|border|valley|north|south|east|west)\b/i.test(v)) return { why: `"${v}" isn't a town or a city.` };
    if (type === 'job') { v = v.replace(/^the /i, ''); if (NOT_JOB.test(v)) return { why: 'Leaders and ministers already have their own questions.' }; }
    if (type === 'thing') v = v.replace(/^(?:the|an?) /i, '');
    if (type === 'company') v = wholeName(v, (desk.all || desk.facts).join(' '));
    slots[k] = v; names[k] = ['country', 'side'].includes(type) ? say(v) : v;
  }
  if (names.a && names.a === names.b) return { why: 'Both sides are the same.' };
  if (x.form === 'deal_closes' && /\b(?:stakes?|interests?|shares|assets|division|unit|chips?)\b/i.test(slots.b)) return { why: 'Not a whole company.' };
  if (x.form === 'dispute_ends' && /\b(?:general|national|nationwide|one.day|24.hour)\b.*\bstrikes?\b/i.test(slots.thing)) return { why: 'A general strike is over in a day.' };
  if (x.form === 'dispute_ends' && /^(?:the )?(?:government )?shutdown$/i.test(slots.thing)) return { why: 'Doesn’t say in which country.' };
  if (/\b(?:interim|caretaker|acting|temporary)\b/i.test(slots.job || '')) return { why: 'That is a temporary job.' };
  if (/['’]s (?:next|new)\b|\b(?:next|new)\b/i.test(slots.job || '')) return { why: 'That isn’t the name of a job.' };
  // A product has a proper name of a few words, and a law is called a bill, an act or something like it.
  if (x.form === 'comes_out' && (plain(slots.thing).startsWith(plain(slots.a)) || slots.thing.split(' ').length > 5 || !slots.thing.split(' ').every(w => /^[\p{Lu}\d]|^i[A-Z]|^(?:of|the|and|for)$/u.test(w)) || /\b(?:that|which|model|new)\b/i.test(slots.thing))) return { why: `"${slots.thing}" isn't the name of a product.` };
  if (x.form === 'comes_out' && /^(?:spacex|nasa|rocket lab|blue origin|isro|united launch alliance)$/i.test(slots.a)) return { why: 'Rockets are launched, not released.' };
  if (['becomes_law', 'signs_bill'].includes(x.form) && !/\b(?:bill|act|law|amendment|budget|treaty|code)\b/i.test(slots.thing)) return { why: `"${slots.thing}" isn't the name of a law.` };
  if (x.form === 'dispute_ends' && (!/\b(?:strike|lockout|government shutdown|walkout|stoppage)\b/i.test(slots.thing) || /\b(?:air|drone|missile|military|nuclear)\b/i.test(slots.thing))) return { why: `"${slots.thing}" isn't a strike or a lockout.` };
  const { soon, far } = dates(now), end = shape.far ? far : soon;
  // A US bill that isn't law when a new Congress starts, on January 3 of every odd year, is dead.
  if (x.form === 'becomes_law' && slots.a === 'United States') { const y = new Date(end).getUTCFullYear(); if (y % 2 && end >= Date.UTC(y, 0, 3) && now < Date.UTC(y, 0, 3)) return { why: 'This bill dies when the new US Congress starts.' }; }
  return { question: question(x.form, slots, names, desk.name, now, desk.facts[Number(x.fact) - 1] || '') };
}
const ONE_WAY = new Set(['attack', 'troops', 'blockade_ends', 'border_opens', 'joins_club', 'deal_closes']);
/** Players move in January or in the summer, so those questions end with the next transfer window. */
const windowEnds = now => { const d = new Date(now), y = d.getUTCFullYear(), m = d.getUTCMonth(); return m === 0 && d.getUTCDate() < 25 ? Date.UTC(y, 0, 31) : m < 8 && !(m === 7 && d.getUTCDate() > 20) ? Date.UTC(y, 7, 31) : Date.UTC(y + 1, 0, 31); };
/** Puts the names into the shape. */
export function question(name, slots, names, c, now, fact) {
  const shape = SHAPES[name], { soon, far } = dates(now), end = name === 'joins_club' ? windowEnds(now) : shape.far ? far : soon, q = shape.q(names, date(end)), parts = Object.values(slots).map(v => plain(v).replace(/\bun\b/, 'united nations').replace(/\bus\b/, 'united states').split(' ').filter(w => !/^(?:of|the|for|and|in)$/.test(w)).sort().join(' ')), key = [name, ...(ONE_WAY.has(name) ? parts : parts.sort())].join(' ');
  return { id: `news-${key.replace(/ /g, '-')}`, kind: 'news', c, q: q[0].toUpperCase() + q.slice(1), close: shape.day ? Math.round(now + (end - now) * 0.5) : early(now, end), by: end + 2 * DAY, s: `${name === 'becomes_law' && slots.a === 'United States' ? 'congress.gov' : 'reuters.com'}: ${shape.look}`, p: shape.p, rough: true, key: { form: name, slots, names, date: ymd(end), fact } };
}

// ---- the second look, with fresh facts about exactly this question
const WORTH_READING = /\b(?:20(?:2[6-9]|3\d)|ceasefire|truce|blockade|peace|agreement|trial|verdict|sentenc\w+|charged|indicted|arrest\w*|resign\w*|acqui\w+|merger|offering|currently|as of|ongoing|scheduled|expected|elected|appointed)\b/gi;
/** The first sentence of a text, and the ones after it that say how things stand today. */
export function digest(text, most = 1000) {
  const all = String(text || '').replace(/\s+/g, ' ').trim().split(/(?<=[a-z0-9)"”][.!?]) (?=[A-Z"“])/), score = all.map((t, i) => (i ? new Set((t.match(WORTH_READING) || []).map(w => w.toLowerCase())).size + i / all.length : 99)), take = new Set(); let size = 0;
  for (const i of all.map((_, n) => n).sort((a, b) => score[b] - score[a])) { const t = all[i].slice(0, 420); if (size + t.length > most) continue; take.add(i); size += t.length; }
  return all.map((t, i) => [t.slice(0, 420), i]).filter(([, i]) => take.has(i)).reduce((out, [t, i], n, list) => out + (n && list[n - 1][1] < i - 1 ? ' … ' : n ? ' ' : '') + t, '');
}
/** What Wikipedia says about a story today: the introductions of the best matching pages. */
export async function lookup(query, keep = 2) {
  const got = await load(`look-${plain(query).replace(/ /g, '-').slice(0, 80)}.json`, `https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=3&prop=extracts%7Crevisions&exintro=1&explaintext=1&exlimit=3&rvprop=timestamp`, { cut: r => (r.query?.pages || []).sort((a, b) => a.index - b.index).map(p => ({ title: p.title, day: p.revisions?.[0]?.timestamp?.slice(0, 10) || '', text: String(p.extract || '').slice(0, 9000) })) });
  const list = PAST ? (await Promise.all((got || []).map(p => pageThen(p.title)))).filter(Boolean) : got || [];
  return list.filter(p => p.text.length > 60).slice(0, keep).map(p => ({ ...p, text: digest(p.text) }));
}
/** Has this person or company a page of its own on Wikipedia? If not, hardly anyone would bet on it. */
export function known(pages, name, type) {
  const words = plain(name.replace(/\b(?:inc|ltd|plc|corp|corporation|company|group|holdings|limited|jr|sr)\b\.?/gi, '')).split(' ').filter(Boolean); if (!words.length) return false;
  return pages.some(p => { const t = ` ${plain(p.title.replace(/\(.*\)/, ''))} `; return type === 'person' ? words.every(w => t.includes(` ${w} `)) : t.startsWith(` ${words[0]} `) && (words.length === 1 || t.trim().split(' ').length === 1 || t.includes(` ${words[1]} `) || words[0].length > 6); });
}
// Last names that are also ordinary words or places.
const WORDS = new Set('angel baker banks bell best bishop black brand brown bush church cook cross day fields ford fox gates glass green hall hill hunter justice king knight lake law little long love may miller moon mills nice north page park parks pike power powers price reed rice rich rivers rose sharp short small snow star stone strong summers swift sun walker waters west white wild winter winters wise wolf wood woods young'.split(' '));
/** The news that names everyone in the question: [{ text, wiki }]. `news` holds each line with its plain words, made once. */
export function related(x, news) {
  const shape = SHAPES[x.key.form], tests = Object.entries(x.key.slots).filter(([k]) => k !== 'job' || !x.key.slots.a).map(([k, v]) => {
    const find = finder(v, shape.slots[k]); if (shape.slots[k] !== 'person') return n => find(n.plain);
    // "Tate McRae" is not Andrew Tate: when the newspaper's own list names somebody else with that last name, the title is about them.
    const full = plain(v), words = full.split(' '), last = words.at(-1), near = p => { const w = p.split(' '); return w.length > 1 && (w.every(k => words.includes(k)) || words.every(k => w.includes(k))); };
    const name = new RegExp(`(?<!\\p{L})${last}(?!\\p{L})`, 'giu'), capital = t => (t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(name) || []).some(m => /^\p{Lu}/u.test(m));
    return n => {
      if (!find(n.plain)) return false; const same = (n.people || []).filter(p => p.split(' ').includes(last)); if (same.length) return same.some(near);
      // "Whiskey brand" isn't Russell Brand, and "Pike County" isn't Christa Pike: without the full name, the newspaper's own list must be empty and the name must look like one.
      return n.plain.includes(` ${full} `) || (!n.people?.length && !WORDS.has(last) && capital(n.text));
    };
  });
  return news.filter(n => tests.every(t => t(n)));
}
/** `papers` is what papers() gives: titles with the people in them. */
export const lines = (stories, papers) => [...stories.map(text => ({ text, wiki: true, plain: ` ${plain(text)} ` })), ...papers.map(x => ({ text: x.t, people: (x.p || []).map(plain), plain: ` ${plain(x.t)} ` }))];
/** The pages about the story, and the page of the first person or company in it. */
export async function about(x) {
  const shape = SHAPES[x.key.form], own = Object.entries(shape.slots).find(([, t]) => ['person', 'company'].includes(t)), story = shape.find(x.key.slots), pages = await lookup(story); if (!own || known(pages, x.key.slots[own[0]], own[1])) return pages;
  const [page] = await lookup(x.key.slots[own[0]], 1); return page && !pages.some(p => p.title === page.title) ? [...pages, page] : pages;
}
// A headline with one of these words is about what may happen, not about what did.
const HEDGE = /\b(?:to be|will|could|may|might|should|would|set to|expected|ahead of|before|calls? for|called for|urged?s?|won.t|not|isn.t|den(?:y|ies|ied)|refused?s?|if|whether|when|plans?|planning|planned|awaits?|awaiting|why|how|who|fears?|threatens?|next (?:week|month|year)|upcoming|expects?|later this (?:week|month|year)|soon|reinstat\w+|returns? as|back as)\b|\?/i;
const DARK = /\b(?:death row|execut(?:ed|ion)|gangsters?|gang leader|terroris\w*|last rites|funeral|dead|died|dies|deaths?|murder\w*|kill(?:ed|er|ing|s)?|massacre|mass shoot\w+|shooter|gunman|manslaughter|rape[ds]?|rapist|sex\w*|child abuse|death penalty|death case|domestic violence|trafficking)\b/i;
/** Does this headline say that the thing has already happened? */
export const already = (shape, text) => !!shape.done && shape.done.test(text) && !HEDGE.test(text);
/** Nine headlines for the AI: first the ones that are about this very thing, then some others. */
function headlines(form, all) { const want = hint(form), near = all.filter(n => SHAPES[form].same.test(n.plain) || want?.test(n.text)), top = gist(near.map(n => n.text), 6); return [...top, ...gist(all.filter(n => !near.includes(n)).map(n => n.text), 9 - top.length)]; }
const share = (all, r) => all.filter(n => r.test(n.text)).length / all.length;
const PART = [[/\b(?:early|first half of|q[12]|first quarter of|second quarter of) (?:in )?(20\d\d)\b/i, 2], [/\b(?:mid|middle of|summer of)[- ](20\d\d)\b/i, 5], [/\b(?:late|end of|second half of|q[34]|third quarter of|fourth quarter of|autumn of|fall of) (?:in )?(20\d\d)\b/i, 8]];
/** Does this text name a time after our date? "Late 2027" is after January 31, 2027. */
export const later = (text, day) => PART.some(([r, month]) => { const m = text.match(r); return m && Date.UTC(+m[1], month, 1) > Date.parse(day); });
/** Reasons to leave a question out that need no AI: only the headlines about it, and the Wikipedia pages found for it. */
export function refuse(x, all, pages) {
  const { form, slots } = x.key, shape = SHAPES[form], some = r => all.some(n => r.test(n.text)), court = shape.desk.includes('Crime');
  if (all.length < 2) return 'Hardly anyone writes about it.';
  // Wikipedia's own news is enough. From newspapers, some forms need a few.
  // "Bolsonaro arrives in Miami" isn't a return to Brazil.
  const home = form === 'returns' && new RegExp(` (?:returns?|returned|arrives?|arrived|extradited|deported|lands|landed|back) (?:\\S+ ){0,3}?(?:to|in) (?:the |her |his |their |native |home )?(?:${pattern(slots.b)}) `);
  const over = all.filter(n => already(shape, n.text) && (!home || home.test(n.plain))); if (over.length >= (shape.times || 1) || over.some(n => n.wiki)) return `Already happened: ${over[0].text.slice(0, 110)}`;
  if (form === 'dispute_ends') {
    // A strike with a date or a length is over in a day or two. A lockout that began on a date isn't.
    if (all.some(n => !/\b(?:lockout|shutdown|began|begun|started|since)\b/i.test(n.text) && /\b(?:\d+|one|two|three).(?:hour|day)s?\b|\bannounced for\b|\b(?:will|to|plans? to|set to) (?:go on )?(?:strike|walk out)\b|\bon (?:new year|christmas|boxing|st stephen|(?:january|february|march|april|may|june|july|august|september|october|november|december) \d)\b/i.test(n.text))) return 'A short strike.';
    if (!all.some(n => n.wiki || /\b(?:during|amid|amidst|ongoing|continues|enters|day \d+|week \d+|month \d+|since)\b/i.test(n.text)) || share(all, /\b(?:avoid\w*|avert\w*|loom\w*|potential|possible|deadline|brink|threat\w*)\b/i) > 0.25) return 'It hasn’t started yet.';
  }
  if (court) {
    if (shape.slots.a === 'person' && ['charged', 'guilty', 'sentenced', 'freed'].includes(form) && victim(slots.a, all)) return 'Is the victim in that case, not the accused.';
    // Courts are fine to bet on, but not when the story is about a killing or abuse, or about somebody's private life.
    if (share(all, DARK) >= 0.25) return 'The story is about a killing or abuse.';
    if (share(all, /\b(?:impeach\w*|senate (?:votes?|convicts?))\b/i) > 0.33 || pages.some(p => /impeachment/i.test(p.title) && plain(p.title).includes(plain(slots.a || '-').split(' ').at(-1)))) return 'That is an impeachment, not a court case.';
    if (share(all, /\b(?:split|break.?up|ex.(?:wife|husband|girlfriend|boyfriend|partner)|divorce|affair)\b|['’]s ex\b/i) >= 0.25) return 'The story is about someone’s private life.';
  }
  // "Speaker Johnson says he will step aside" has already settled it. "Calls for Schumer to step down" hasn't.
  if (form === 'keeps_job' && all.filter(n => /\b(?:(?:will|to|’ll|'ll) (?:step (?:down|aside)|leave|retire|resign)|steps? aside|(?:won.t|will not|not) (?:to )?(?:seek|run|return)|out as|(?:he|she).s out|last day)\b/i.test(n.text) && !/\b(?:calls?|urge\w*|demand\w*|pressure|should|must|asks?|asked|wants?|refus\w*|could|may|might|if|whether|tells?|push\w*)\b|\?/i.test(n.text)).length >= Math.max(2, all.length * 0.1)) return 'Is leaving already.';
  // Someone returns to the country the headlines name, not to the one they are hiding in.
  if (form === 'returns' && !all.some(n => new RegExp(` (?:return\\w*|back|home|extradit\\w*|deport\\w*) (?:\\S+ ){0,2}?to (?:the |her |his |their )?(?:${pattern(slots.b)}) `).test(n.plain))) return 'Nobody says they would go there.';
  if (form === 'charged' && share(all, /\b(?:released|freed|let go|deported)\b/i) >= 0.08) return 'Was let go already.';
  // Someone taken away at a march is home by the evening.
  if (form === 'charged') { const held = all.filter(n => /\b(?:arrest\w*|detain\w*|custody|held)\b/i.test(n.text)); if (held.filter(n => /\b(?:briefly|protest\w*|march|rally|demonstrat\w+|sit-in|picket\w*|stir)\b/i.test(n.text)).length >= Math.max(1, held.length / 2)) return 'Held at a protest, not over a crime.'; }
  // Someone who takes the police to court isn't on trial.
  if (form === 'guilty' && share(all, /\b(?:pleas?|petitions?|writ|appeals?|challenges?|sues?|lawsuit)\b(?! (?:not )?guilty)/i) >= 0.25) return 'Is the one who went to court.';
  if (form === 'guilty' && some(/\b(?:ICC|International Criminal Court|The Hague)\b/)) return 'Trials in The Hague take years.';
  // Once people can order the shares, the first day of trading is only days away.
  if (form === 'goes_public' && some(/\b(?:price band|anchor (?:book|round|investors?)|lot size|gmp|gr[ea]y market|allotment|(?:over|under)?subscribed|subscription (?:on|status|opens|closes)|\d+% subscri\w+)\b/i)) return 'Its first day of trading is set already.';
  // "NLC India Renewables files for an IPO" isn't about a firm called India Renewables.
  if (form === 'goes_public' && all.filter(n => new RegExp(`(?<![\\w'’])(?!(?:US|UK|EU|UN|CEO|CFO|AI|IPO|FDA|FTC|SEC|NYSE|DOJ|TV|VP|PM|MP)\\b)[A-Z]{2,6} ${slots.a.replace(/[^\w ]/g, '.')}`).test(n.text)).length) return 'That isn’t its whole name.';
  // At a summit, or next Tuesday: then everybody knows the day.
  if (form === 'leaders_meet' && share(all, /\b(?:at|for|in|during|sidelines of) (?:the )?(?:\S+ )?(?:G ?20|G ?7|NATO|BRICS|COP ?\d+|Davos|APEC|ASEAN|SCO|UNGA|EU)\b|\b(?:next|this) week\b|\btomorrow\b|\bon (?:mon|tues|wednes|thurs|fri|satur|sun)day\b/i) >= 0.15) return 'The day is known already.';
  // "Barcelona happy to sell Araujo to Liverpool": Barcelona is where the player leaves.
  if (form === 'joins_club' && all.some(n => new RegExp(` (?:${club(slots.b)}) (?:(?:(?:are|is|were|happy|ready|open|willing|prepared|set|want|wants|decides?|agree|to|board|chiefs|could|may|will|now|reportedly) ){0,5}(?:sell|sells|selling|offload|offloads|offloading|part ways with)|gives? (?:\\S+ ){1,3}(?:the )?green light) `).test(n.plain))) return 'That club is the one that sells.';
  // "Meta buys Conductor" is often done on the same day. A deal that still has to close is one they agree on, or that somebody has to approve. And someone must have heard of the firm.
  if (form === 'deal_closes' && !some(/\b(?:to (?:buy|acquire|merge|purchase)|agree[sd]?|agreement|will (?:buy|acquire)|set to|antitrust|regulators?|review|scrutin\w+|approv\w+|shareholders?|expected to close|buyout of|under fire)\b/i)) return 'Is probably done already.';
  if (form === 'deal_closes' && x.key.date && some(/\b(?:close|closes|complete[sd]?|conclude|finali[sz]e|expected|intent)\b/i) && all.some(n => later(n.text, x.key.date))) return 'Closes later than that.';
  if (form === 'deal_closes' && !known(pages, slots.b, 'company') && !some(/\b(?:billion|bn|[\d.]+ ?B)\b/i)) return 'Hardly anyone knows that firm.';
  if (form === 'comes_out' && some(/\b(?:launch\w*|releas\w*|arriv\w*|coming|available|on sale)\b (?:\S+ ){0,4}?(?:this|in|on|from) (?:early |mid |late )?(?:january|february|march|april|may|june|july|august|september|october|november|december)\b/i)) return 'The month is known already.';
  if (form === 'comes_out' && all.filter(n => n.plain.includes(` ${plain(slots.thing)} `)).length < 2) return 'Nobody calls it that.';
  if (!proof(form, slots.a || '', all)) return 'The headlines don’t say that.';
  const who = Object.entries(shape.slots).filter(([, t]) => ['person', 'company'].includes(t)); return who.length && !who.some(([k, t]) => known(pages, slots[k], t)) ? 'Has no page on Wikipedia.' : null;
}
/** Reads the latest about every question and keeps the ones that still make sense today: first the rules, and then a card about how things stand (see cards.mjs). */
export async function confirm(list, news, now) {
  const keep = [], drop = [], cards = new Map();
  for (const x of list) {
    const pages = await about(x), all = related(x, news), told = [...pages.map(p => `(Wikipedia, "${p.title}", updated ${p.day}) ${p.text}`), ...all.filter(n => n.wiki).slice(0, 4).map(n => n.text), ...headlines(x.key.form, all.filter(n => !n.wiki)).map(t => `(headline) ${t}`)];
    x.key.seen = pages.map(p => p.title); x.key.told = all.length; x.key.read = told.map(t => t.slice(0, 260));
    const no = refuse(x, all, pages); if (no) { drop.push([x, no]); continue; }
    // Someone's court case is looked up once, whatever we want to ask about it.
    const card = CARDS[x.key.form], fields = card.ask(x.key.names), names = Object.keys(fields), id = card.same && `${card.same} ${plain(x.key.slots.a)}`; let s = cards.get(id);
    if (!s) {
      const text = await ask(`You check facts for a prediction market. You only trust the text you are given. Today is ${date(now)}.`, `What Wikipedia and this week's news say:\n${told.map(t => `- ${t}`).join('\n')}\n\nHow do things stand today, according to that text? If it doesn't say, write "unknown". Reply with one line of JSON and nothing else:\n{${names.map(k => `"${k}": ${fields[k]}`).join(',\n')}}`, { heat: 0 });
      s = readCard(text, names); if (!s) { drop.push([x, `Not checked, because the AI wrote: ${text.replace(/\s+/g, ' ').slice(0, 160)}`]); continue; } if (id) cards.set(id, s);
    }
    x.key.card = s; const why = card.fits(s, x.key.slots); if (why) drop.push([x, why]); else keep.push(x);
  }
  return { keep, drop };
}
/** Is this open event about the same thing as one of our filled-in forms? Only used to compare. */
export function sameStory(title, x) { const shape = SHAPES[x.key?.form]; if (!shape) return false; const t = plain(title); return shape.same.test(t) && !(shape.not && shape.not.test(t)) && Object.entries(x.key.slots).filter(([k]) => k !== 'job' || !x.key.slots.a).every(([k, v]) => mentions(title, v, shape.slots[k])); }
export { country, mentions, say };
