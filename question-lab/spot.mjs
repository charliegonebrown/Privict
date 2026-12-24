// Spots questions in the headlines by rule. When many papers write that someone was found guilty, "Will … be sentenced?" is worth asking.
// The rules only find candidates. The second look decides whether they make sense today (see confirm in shapes.mjs).
import { plain } from './lib.mjs';
import { CLUB, country, forms } from './names.mjs';
import { about } from './papers.mjs';

// [desk, form, what the headlines say, who they are about]
const RULES = [
  ['Crime', 'freed', /\b(?:in (?:custody|jail|prison)|behind bars|bail|remanded|detained|imprisoned|jailed)\b/i, 'people'],
  ['Crime', 'sentenced', /\b(?:found guilty|convicted|pleads? guilty|pleaded guilty|guilty verdict|(?:awaits?|faces|before) sentenc\w+|to be sentenced)\b/i, 'people'],
  ['Crime', 'guilty', /\b(?:(?:on|stands?|faces?) trial|trial (?:begins?|starts?|opens?|continues?|dates?|resumes?|set))\b/i, 'people'],
  ['Crime', 'charged', /\b(?:arrested|detained|under investigation|investigated|questioned by)\b/i, 'people'],
  ['Tech', 'goes_public', /\b(?:ipo|go(?:es|ing)? public|stock market (?:debut|listing)|public offering)\b/i, 'firms'],
];
const EARLY = /\b(?:snap|early) (?:general |parliamentary |federal |legislative )?elections?\b|\bno.confidence\b|\bgovernment (?:collapses?|falls?)\b|\bcoalition (?:collapses?|crisis|splits?|in crisis|on the brink)\b/i;
const MEETING = /\b(?:to meet|will meet|meeting (?:with|between)|summit (?:with|between)|talks (?:with|between)|face.to.face|could meet|ready to meet)\b/i;
const LINKED = /\b(?:transfer|targets?|eye(?:s|ing)?|wants?|interested in|linked with|close(?:s|r)? (?:in|to)|bid|offer|loan|in talks|race (?:to sign|for)|set to join|sign(?:ing)?|move to|chase|pursuit)\b/i;

const CLUBS = Object.entries(CLUB).map(([n, r]) => [n, new RegExp(` (?:${r}) `)]);
const HOME = /\b(?:returns?|returning|exile|extradit\w+|deport\w+)\b/i;
/** "Samsung to buy Modexus Solutions for $14.5 billion" and "Nvidia's $13B Hugging Face acquisition" both name a buyer and what it buys. */
export function dealIn(title) {
  const name = "[A-Z][\\w&.'’-]*(?: (?:[A-Z][\\w&.-]*|of|and|&)){0,3}", m = title.match(new RegExp(`^(?:The )?(${name}) (?:to (?:buy|acquire)|buys|buying|acquires|acquiring|agrees to (?:buy|acquire)|reaches (?:deal|agreement) to (?:buy|acquire)|set to (?:buy|acquire)|To (?:Buy|Acquire)|Buys|Acquires|Agrees [Tt]o (?:Buy|Acquire)) (?:[a-z][\\w-]+ ){0,4}(${name})(?= (?:[Ff]or|[Ii]n|[Aa]t|[Aa]s|[Ff]rom|[Tt]o|[Ww]ith|[Aa]mid|[Aa]fter|[Bb]y|[Tt]hrough|[Dd]eal)\\b|[,;:(]|\\s[-–]|$)`)) || title.match(new RegExp(`\\b(${name})['’]s (?:USD |US)?[$€£]?[\\d.,]+ ?(?:B|bn|billion|million|M|m)? ?(${name}) (?:deal|acquisition|takeover|buyout|purchase)\\b`));
  if (!m || /\b(?:stakes?|shares?|chips?|assets|jets?|aircraft|planes?|homes?|houses?|land|stocks?)\b/i.test(title)) return null; const [a, b] = [m[1], m[2]].map(x => x.replace(/['’]s$/, '').trim()); return a !== b && b.length > 2 ? [a, b] : null;
}
/** Counts in how many papers every combination comes up. `key` gives the combinations of one title. */
function count(papers, want, key, least = 2) {
  const groups = new Map(); for (const x of papers) { if (!want.test(x.t)) continue; for (const k of key(` ${plain(x.t)} `, x)) { const g = groups.get(k) || { sites: new Set(), t: x.t }; g.sites.add(x.d); groups.set(k, g); } }
  return [...groups].map(([k, g]) => ({ k: k.split('|'), size: g.sites.size, line: g.t })).filter(g => g.size >= least).sort((a, b) => b.size - a.size);
}
/** Is the headline about this person? "Barton denied bail" is, and "Mayor Raman announces probe" isn't. The name must come just before the words that count. */
export const subject = (title, name, want, people = []) => { const t = plain(title), last = plain(name).split(' ').at(-1), at = ` ${t} `.indexOf(` ${last} `); if (at < 0 || people.some(q => plain(q) !== plain(name) && plain(q).endsWith(` ${last}`) && ` ${t} `.includes(` ${plain(q)} `))) return false; const after = ` ${t} `.slice(at + last.length + 1).trim().split(' ').slice(0, 7).join(' '); return want.test(after) && !/^(?:s )?(?:raid|ouster|capture|removal|bets?|aides?|ally|allies|supporters?|sons?|daughters?|wife|husband|ex|brothers?|sisters?|nephew|family|lawyers?|teams?|critics?|crew)\b/.test(after) && !/^(?:s )?(?:\S+ ){0,5}(?:announces?|says?|calls?|orders?|demands?|urges?|asks?|vows?|doctors?|medical|lawyer|aide|killer|victim)\b/.test(after); };
const COURT = ['sentenced', 'freed', 'charged', 'guilty'];
// What the news must say about someone before a question about a court makes sense: after their name, or before it.
const PROOF = {
  charged: [/\b(?:arrested|detained|under investigation|investigated|accused|suspect|raided|questioned|in custody)\b/, 'arrests?|arrested|detains?|detained|fir (?:filed |registered |lodged )?against|case against|complaint against|investigations? (?:into|against|of)|probe into|accuses?'],
  guilty: [/\b(?:trial|jury|jurors?|testif\w+|on the stand|closing arguments|opening statements|verdict|pleads? not guilty)\b/, 'trial of|trying|testif\\w+ against|verdict (?:for|against)|trial (?:court|judge) (?:tells|orders|warns)'],
  sentenced: [/\b(?:found guilty|convicted|pleads? guilty|pleaded guilty|conviction|awaits? sentenc\w+|sentencing)\b/, 'convicts?|conviction of|sentencing (?:of|for)|guilty verdict (?:for|against)'],
  freed: [/\b(?:custody|jail|prison|bail|behind bars|detained|detention|imprisoned|remanded|solitary|sentence)\b/, 'jailed|imprisoned|detained|bail (?:for|to)|release of|free'],
  keeps_job: [/\b(?:resign\w*|step(?:s|ping)? (?:down|aside)|quits?|fired|sack\w*|oust\w*|pressure|scandal\w*|calls? for|succession|retire\w*|impeach\w*|replac\w*|recall|no.confidence|under fire|embattled|let you down)\b/, '$'],
  deal_closes: [/\b(?:agree[sd]?|agreement|reaches|announce[sd]?|confirms?|buys?|buying|buyout|purchase[sd]?|acquir\w+|acquisition|takeover|deal|merge[sd]?|merger)\b/, '$'],
  joins_club: [/\b(?:transfer|targets?|eye(?:s|ing)?|wants?|interest\w*|link(?:s|ed)|clos(?:e|es|ing|er) (?:in|to)|bid|offer|loan|talks|race|keen|sign(?:ing)?|move|chase|pursuit|agree\w*)\b/, '$'],
  returns: [/\b(?:returns?|exile|extradit\w+|fled|homecoming)\b/, 'extradit\w+(?: of)?|return of|exiled|fugitive'],
};
const CRIMES = 'kidnap\\w*|abduct\\w*|robbery|robbing|burglary|murder\\w*|kill\\w*|shoot\\w*|stabb\\w*|assault\\w*|attack\\w*|stalk\\w*|extort\\w*|blackmail\\w*|threat\\w*|hack\\w*|scamm\\w*|harass\\w*|defam\\w*';
/** "Trial over the robbery of Gucci Mane" and "Gucci Mane kidnapping case" are about what was done to him. He isn't the one before the court. */
export const victim = (name, news) => { const last = plain(name).split(' ').at(-1), r = new RegExp(` (?:${CRIMES}) (?:of|against|on|targeting) (?:\\S+ ){0,2}?${last} | ${last} (?:s )?(?:${CRIMES}) (?:case|trial|suspects?|plot|probe|charges?|investigation|sentence|verdict) `); return news.some(n => r.test(n.plain)); };
/** The words that matter for a form, to show the AI those headlines first. */
export const hint = form => (form === 'early_vote' ? EARLY : COURT.includes(form) ? /\b(?:arrest\w*|detain\w*|custody|jail|prison|bail|trial|court|charge[sd]?|indicted|guilty|convicted|sentenc\w+|investigat\w+|accused)\b/i : PROOF[form]?.[0] || null);
/** Do the headlines really say that about this person? A mayor who orders an investigation isn't the one being investigated. */
export function proof(form, name, news) {
  if (form === 'early_vote') return news.filter(n => EARLY.test(n.text)).length > 1;
  const [after, before] = PROOF[form] || []; if (!after) return true;
  if (form === 'joins_club' && news.filter(n => /\b(?:dismiss\w*|den(?:y|ies|ied)|rul(?:es?|ed|ing) out|angry|no interest|not interested|closes? (?:the )?door|reject\w*|snub\w*|won.t join)\b/.test(n.plain)).length >= news.length / 2) return false; const last = plain(name).split(' ').at(-1), first = new RegExp(` (?:${before}) (?:\\S+ ){0,3}?${last} `);
  const said = news.filter(n => (form === 'deal_closes' ? after.test(n.plain) && !/\b(?:could|may|might|expects?|predict\w*|speculat\w*|rumou?r\w*|would|if|why|should|analysts?|one day)\b/.test(n.plain) : ['returns', 'keeps_job', 'joins_club'].includes(form) ? n.plain.includes(` ${last} `) && after.test(n.plain) && !(form === 'joins_club' && /\b(?:urges?|urged|backs|suggests?|advis\w+|should|scholes|neville|carragher|ferdinand|keane)\b/.test(n.plain)) : subject(n.text, name, after, n.people)) || first.test(n.plain)); return said.length >= Math.max(2, news.length / 20) || said.some(n => n.wiki);
}
/** The AI is good at finding people and bad at choosing the form. So everyone it put before a court gets every court form, and the headlines decide which one fits. */
export const courtForms = list => list.filter(x => COURT.includes(x.key.form)).flatMap(x => COURT.filter(f => f !== x.key.form).map(form => ({ form, a: x.key.slots.a, line: x.key.fact || '', extra: true })));
/** Filled-in forms for one desk, most written about first: [{ form, a, b, size, line }]. */
export function spot(desk, papers, leaders = [], most = 7) {
  const out = []; for (const [d, form, want, who] of RULES) if (d === desk) for (const g of about(papers, want, who, 40)) { if (who === 'people' && papers.filter(x => want.test(x.t) && subject(x.t, g.name, want, x.p)).length < g.size / 2) continue; if (out.filter(x => x.form === form).length < most) out.push({ form, a: g.name, size: g.size, line: g.line }); }
  const bosses = leaders.map(l => ({ name: l.name, land: country(l.country) || l.country, last: ` ${plain(l.name.split(' ').at(-1))} ` })).filter(l => l.last.length > 5), lands = [...forms()], inTitle = t => bosses.filter(l => t.includes(l.last));
  if (desk === 'Tech') for (const g of count(papers, /\b(?:buy|buys|buying|acquir\w+|acquisition|deal|takeover|buyout|purchase)\b/i, (t, x) => { const d = dealIn(x.t); return d ? [d.join('|')] : []; }).slice(0, most)) out.push({ form: 'deal_closes', a: g.k[0], b: g.k[1], size: g.size, line: g.line });
  if (desk === 'Crime') {
    const people = about(papers, HOME, 'people', 40).map(g => g.name);
    for (const g of count(papers, HOME, (t, x) => people.filter(p => x.p.some(q => plain(q) === plain(p)) && t.includes(` ${plain(p).split(' ').at(-1)} `)).flatMap(p => lands.filter(([, r]) => new RegExp(` to (?:the |her |his )?(?:${r.source.trim().replace(/^\(\?:|\)$/g, '')}) `).test(t)).map(([n]) => `${p}|${n}`))).slice(0, 4)) out.push({ form: 'returns', a: g.k[0], b: g.k[1], size: g.size, line: g.line });
  }
  if (desk === 'Sport') for (const g of count(papers, /\b[A-Z]{2,5} [Ll]ockout\b/, (t, x) => [x.t.match(/\b([A-Z]{2,5}) [Ll]ockout\b/)[1] + ' lockout'], 3).slice(0, 2)) out.push({ form: 'dispute_ends', thing: g.k[0], size: g.size, line: g.line });
  if (desk === 'Politics') for (const g of count(papers, EARLY, t => lands.filter(([, r]) => r.test(t)).map(([n]) => n)).slice(0, most)) out.push({ form: 'early_vote', a: g.k[0], size: g.size, line: g.line });
  if (desk === 'World') {
    for (const g of count(papers, MEETING, t => { const l = inTitle(t); return l.length === 2 && l[0].land !== l[1].land ? [l.map(x => x.name).sort().join('|')] : []; }).slice(0, most)) out.push({ form: 'leaders_meet', a: g.k[0], b: g.k[1], size: g.size, line: g.line });
  }
  if (desk === 'Sport') {
    const players = about(papers, LINKED, 'people', 40, 2).map(g => g.name).filter(n => !/romano|ornstein|scholes|neville|carragher|ferdinand|trump/i.test(n)); // reporters and pundits
    for (const g of count(papers, LINKED, (t, x) => { const clubs = CLUBS.filter(([, r]) => r.test(t)).map(([n]) => n); return !clubs.length ? [] : players.filter(p => x.p.some(q => plain(q) === plain(p))).flatMap(p => clubs.map(c => `${p}|${c}`)); }).slice(0, 2 * most)) out.push({ form: 'joins_club', a: g.k[0], b: g.k[1], size: g.size, line: g.line });
  }
  return out.sort((a, b) => b.size - a.size);
}
