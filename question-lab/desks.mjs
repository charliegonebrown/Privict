// Sorts two days of newspapers and a week of Wikipedia's world news into desks. Each desk gets the facts for its own corner, and the AI fills in forms about them (see shapes.mjs).
import { ymd } from './lib.mjs';
import { about, between, gist } from './papers.mjs';

const POLITICS = /\b(?:resign\w*|steps? down|stepping down|quits?|ousted|sacked|fired|nominat\w+|nominee|appoint\w*|coalition|snap election|early election|no.confidence|impeach\w*|cabinet|successor|leadership|bill|referendum|summit)\b/i;
const CRIME = /\b(?:charged|charges|arrest\w*|trial|sentenc\w+|convict\w*|guilty|jail\w*|prison|court|verdict|indict\w*|custody|extradit\w+|released from|pardon\w*)\b/i;
const STOCKS = /\b(?:stocks?|shares? (?:rise|fall|jump|drop|slide|gain)\w*|to buy|buy now|buy (?:it|before|in 20\d\d)|better buy|price target|dividend|investors? should|wall street|nasdaq|dow jones|coupon|\d+% off|save \$)\b/i;
const FIRMS = /\b(?:launch\w*|releas\w+|unveil\w*|ipo|go(?:es|ing)? public|acqui\w+|takeover|merge[rs]?|buys?|buyout|deal|delay\w*|expected|rumou?r\w*|leak\w*)\b/i;
const BOSSES = /\b(?:ceo|chief executive|co-?founder)\b/i;
const MOVES = /\b(?:sacked|fired|transfer|signs?|signing|joins?|contract|bid|loan|traded?|trade|title fight|bout|interested in|linked with|targets?|next (?:manager|coach))\b/i;
const CLUBS = /\b(?:coach|striker|midfielder|defender|winger|goalkeeper|forward|quarterback|pitcher|FC|premier league|la liga|serie a|bundesliga|ligue 1|nba|nfl|mlb|nhl|wnba|mls|ufc|boxing|boxer|heavyweight|formula 1|f1|arsenal|chelsea|liverpool|tottenham|spurs|man(?:chester)? (?:united|city|utd)|newcastle|barcelona|real madrid|atletico|bayern|dortmund|juventus|milan|inter|napoli|psg|lakers|warriors|knicks|celtics|yankees|dodgers|mets|cowboys|chiefs|saudi pro league)\b/i;
const SPORT = { test: t => MOVES.test(t) && CLUBS.test(t) };
const MEET = /\b(?:summit|to meet|meets?|meeting|talks with|to visit|will visit|to host|invites?|invited)\b/i, GROUND = /\b(?:troops|army|forces|rebels?|soldiers|militants|fighters|frontline)\b.*\b(?:offensive|advanc\w+|captur\w+|recaptur\w+|seiz\w+|siege|encircl\w+|control of)\b|\b(?:offensive|advanc\w+|captur\w+|recaptur\w+|seiz\w+|siege|encircl\w+|control of)\b.*\b(?:troops|army|forces|rebels?|soldiers|militants|fighters|frontline)\b/i;
const DISPUTE = /\b(?:lockout|on strike|strike (?:enters|continues|action|talks|deadline|ends)|walkout|government shutdown)\b/i;
const size = f => +(f.match(/\((\d+) papers\)/) || [])[1] || 0;
/** Long lists are read in parts, because the AI misses a lot when it gets everything at once: every second story, then the others, and then the ones most papers wrote about once more. */
export const parts = list => (list.length < 28 ? [list] : [list.filter((_, i) => i % 2 === 0), list.filter((_, i) => i % 2), [...list].filter(size).sort((a, b) => size(b) - size(a)).slice(0, 14)].filter(l => l.length > 2));
/** What each desk gets to read. Entertainment has no desk, because films, music and awards come from public lists (see ready.mjs and lists.mjs). */
export function desks(b, now) {
  const story = (...names) => b.stories.filter(s => names.some(n => s.desk.toLowerCase().includes(n))).map(s => `${s.day}: ${s.topic ? s.topic + ': ' : ''}${s.text}`), lines = (want, who, most) => about(b.papers, want, who, most).map(x => x.line);
  const ahead = re => b.ahead.filter(a => re.test(a.text) && a.day > ymd(now)).map(a => `Coming up on ${a.day}: ${a.text}`), disputes = gist(b.papers.filter(x => DISPUTE.test(x.t)).map(x => x.t), 6);
  const names = b.leaders.map(l => l.name), president = b.leaders.find(l => l.country === 'United States')?.name;
  return [
    { name: 'World', about: 'battles for towns and cities, and meetings between leaders. Wars and threats between two countries have their own desk', facts: [...story('armed', 'international').slice(0, 26), ...between(b.papers, MEET, b.leaders, 2, 14), ...between(b.papers, GROUND, [], 1, 12)] },
    { name: 'Politics', about: 'governments, jobs that are open, politicians under pressure, laws being voted on', facts: [...(b.standing || []), ...story('politics').slice(0, 14), ...lines(POLITICS, 'people', 26), ...disputes.slice(0, 4)] },
    { name: 'Crime', about: 'arrests, trials, verdicts and sentences of well-known people. Never about someone being killed or hurt', facts: [...story('law').slice(0, 14), ...lines(CRIME, 'people', 30)] },
    { name: 'Tech', about: 'companies, their products, their bosses, takeovers and shares', facts: [...story('science', 'business').slice(0, 8), ...lines({ test: t => FIRMS.test(t) && !STOCKS.test(t) }, 'firms', 30), ...lines(BOSSES, 'people', 10)] },
    { name: 'Sport', about: 'transfers, coaches under pressure, strikes and lockouts. Not games or champions, because those are already covered', facts: [...ahead(/championship|cup|open|tournament/i).slice(0, 4), ...story('sport'), ...disputes, ...lines(SPORT, 'people', 26)] },
  ].map(d => ({ ...d, names, president, facts: d.facts.map(f => f.replace(/\s+/g, ' ').slice(0, f.startsWith('How things stand') ? 700 : 420)) })).filter(d => d.facts.length > 2);
}
