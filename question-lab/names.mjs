// Names of countries, people and things, and how to find them in a text.
import { plain } from './lib.mjs';

const SAME = { usa: 'United States', us: 'United States', 'u s': 'United States', america: 'United States', 'the united states': 'United States', uk: 'United Kingdom', britain: 'United Kingdom', 'great britain': 'United Kingdom', drc: 'DR Congo', 'dr congo': 'DR Congo', 'democratic republic of the congo': 'DR Congo', 'democratic republic of congo': 'DR Congo', uae: 'United Arab Emirates', turkiye: 'Turkey', turkey: 'Turkey', 'czech republic': 'Czechia', burma: 'Myanmar', myanmar: 'Myanmar', palestine: 'Palestine', 'ivory coast': 'Ivory Coast', 'taliban government': 'Afghanistan', 'afghan taliban': 'Afghanistan', 'houthi led government': 'Houthis', houthi: 'Houthis', houthis: 'Houthis', 'hong kong': 'Hong Kong', 'republic of the congo': 'Republic of the Congo' };
const regions = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' }), COUNTRY = new Map();
for (let i = 65; i < 91; i++) for (let j = 65; j < 91; j++) { const n = regions.of(String.fromCharCode(i, j)); if (n && !/[()]| - |SAR|Outlying|world|union|eurozone|pseudo/i.test(n)) COUNTRY.set(plain(n), n); }
for (const [k, v] of Object.entries(SAME)) COUNTRY.set(k, v);
export const country = name => COUNTRY.get(plain(String(name).replace(/^the /i, ''))) || null;
const THE = /^(United|Philippines|Netherlands|Bahamas|Maldives|Houthis|Republic|Gambia)/, SHORT = { 'United States': 'the US', 'United Kingdom': 'the UK' };
/** How a country or a group is written inside a sentence. */
export const say = n => SHORT[n] || (THE.test(n) || /\b(?:rebels|forces|fighters|militants)$/i.test(n) ? `the ${n}` : n);
const FORMS = { 'United States': 'us|u s|united states|america|americans?', 'United Kingdom': 'uk|u k|united kingdom|british|britain', Houthis: 'houthis?', Netherlands: 'netherlands|dutch', France: 'france|french', Israel: 'israel|israelis?', 'DR Congo': 'drc|dr congo|democratic republic of the congo|(?<!republic of the )congo|congolese', 'Republic of the Congo': '(?<!democratic )republic of the congo|brazzaville', Georgia: 'tbilisi', Jordan: 'jordan|jordanians?', Chad: 'chad|chadians?', Jersey: 'saint helier', China: 'china|chinese|beijing', Spain: 'spain|spanish', Italy: 'italy|italians?', Turkey: 'turkey|turkish|turkiye', Russia: 'russians?|russia|russo|kremlin', Niger: 'niger|nigeriens?', Peru: 'peru|peruvians?', Germany: 'germany|germans?', Poland: 'poland|polish', Greece: 'greece|greek', Denmark: 'denmark|danish', Switzerland: 'switzerland|swiss', Philippines: 'philippines?|filipinos?', 'Saudi Arabia': 'saudi arabia|saudis?', Ukraine: 'ukraine|ukrainians?|kyiv', Iran: 'iran|iranians?|tehran|irgc', 'North Korea': 'north korea|north koreans?|pyongyang', Afghanistan: 'afghanistan|afghans?|taliban', Venezuela: 'venezuela|venezuelans?|caracas', Taiwan: 'taiwan|taiwanese|taipei' };
/** The clubs people follow most, and how newspapers write them. */
export const CLUB = { Arsenal: 'arsenal', Chelsea: 'chelsea', Liverpool: 'liverpool', Tottenham: 'tottenham|spurs', 'Manchester United': 'man(?:chester)? u(?:nited|td)', 'Manchester City': 'man(?:chester)? city', Newcastle: 'newcastle', 'Aston Villa': 'aston villa', Everton: 'everton', 'West Ham': 'west ham', Barcelona: 'barcelona|barca', 'Real Madrid': 'real madrid', 'Atletico Madrid': 'atletico madrid', 'Bayern Munich': 'bayern', 'Borussia Dortmund': 'dortmund', Juventus: 'juventus|juve', 'AC Milan': 'ac milan', 'Inter Milan': 'inter milan', Napoli: 'napoli', PSG: 'psg|paris saint germain', Galatasaray: 'galatasaray', Fenerbahce: 'fenerbahce', 'Al Hilal': 'al hilal', 'Al Nassr': 'al nassr', 'Al Ittihad': 'al ittihad', 'Inter Miami': 'inter miami', Celtic: 'celtic', Rangers: 'rangers' };
/** All the ways a country is written: "Iran", "Iranian". */
export const stem = n => { if (FORMS[n]) return FORMS[n]; if (!country(n)) return null; const w = plain(n); return w.length > 5 && /[aey]$/.test(w) ? `${w}|${w.slice(0, -1)}[a-z]{1,4}` : `${w}(?:n|ns|an|ans|ian|ians|i|is|ese|s)?`; };
/** Makes a test that finds a name the way a reader would: "Iranian" counts for Iran, and a last name counts for a person. It takes plain text with a space on both sides. */
export function finder(name, type) {
  const f = stem(name); if (f) { const r = new RegExp(` (?:${f}) `); return t => r.test(t); }
  if (type === 'club') { const own = Object.entries(CLUB).find(([n, r]) => plain(n) === plain(name) || new RegExp(`^(?:${r})$`).test(plain(name))); if (own) { const r = new RegExp(` (?:${own[1]}) `); return t => r.test(t); } }
  const words = plain(name).split(' '); if (type === 'person') return t => t.includes(` ${words.at(-1)} `);
  const need = words.filter(w => w.length > 2 && !/^(?:the|for|and)$/.test(w)), slack = need.length > 3 ? 1 : 0; return t => need.filter(w => t.includes(` ${w}`)).length >= need.length - slack;
}
export const mentions = (text, name, type) => finder(name, type)(` ${plain(text)} `);
/** The words a club goes by, like "man utd" and "manchester united". */
export const club = name => Object.entries(CLUB).find(([n, r]) => plain(n) === plain(name) || new RegExp(`^(?:${r})$`).test(plain(name)))?.[1] || plain(name);
/** The words to look for when a headline is about this name. */
export const pattern = name => stem(name) || plain(name);
/** Every country with the pattern that finds it, made once. */
let made = null; export function forms() { if (!made) { made = new Map(); for (const n of new Set(COUNTRY.values())) { const f = stem(n); if (f) made.set(n, new RegExp(` (?:${f}) `)); } } return made; }
