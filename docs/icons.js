// Line icons, and which one fits a question. All drawn on a 24 by 24 grid.
const PATHS = {
  // app
  markets: 'M5 20v-7M10 20V9M15 20v-4M20 20V4', pitch: 'M4 10v4l11 5V5zM15 9a3 3 0 0 1 0 6M7 15.5V20h3v-3', groups: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6.5 6.5 0 0 1 3.5 6',
  bets: 'M4 6h16v4a2 2 0 0 0 0 4v4H4v-4a2 2 0 0 0 0-4zM14 6v2.5M14 10.8v2.4M14 15.5V18', search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7', close: 'M6 6l12 12M18 6L6 18',
  share: 'M12 15V4M8 7.500L12 3.500l4 4M6 11H5v9h14v-9h-1', plus: 'M12 5v14M5 12h14', minus: 'M5 12h14', check: 'M5 12.500l4.500 4.500L19 7.500', clock: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 7.500V12l3 2', copy: 'M9 9h10v11H9zM15 9V4H5v11h4', link: 'M10 14l4-4M8.500 12L6 14.500a3.500 3.500 0 0 0 5 5l2.500-2.500M15.500 12L18 9.500a3.500 3.500 0 0 0-5-5L10.500 7', out: 'M13 5h6v6M19 5l-9 9M17 14v5H5V7h5',
  pause: 'M9 5v14M15 5v14', play: 'M8 5l11 7-11 7z', eye: 'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', shut: 'M3 10.500c2 3.200 5.200 5 9 5s7-1.800 9-5M12 15.500V19M6.800 14.200L5 17M17.200 14.200L19 17', up: 'M12 19V6M6 11.500L12 5.500l6 6', admin: 'M12 3l7.500 3v5.500c0 4.500-3 7.800-7.500 9.500-4.500-1.700-7.500-5-7.500-9.500V6z', help: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM9.500 9.700a2.500 2.500 0 1 1 3.600 2.300c-.8.400-1.100.9-1.100 1.700M12 16.700v.1', qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2.500v2.500H14zM17.500 17.500H20V20h-2.500zM20 14v1M14 20h1',
  // categories
  All: 'M4 4h6.500v6.500H4zM13.500 4H20v6.500h-6.500zM4 13.500h6.500V20H4zM13.500 13.500H20V20h-6.500z', Sport: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 8.200l3.600 2.600-1.400 4.200H9.800l-1.400-4.200zM12 3.500v4.700M15.600 10.800l4.500-1.300M14.200 15l2.700 3.900M9.800 15l-2.700 3.900M8.400 10.800L3.900 9.500', Crypto: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 7l3.800 5-3.800 5-3.800-5z',
  Politics: 'M3 9l9-5 9 5zM5.500 9.500v7.500M10 9.500v7.500M14 9.500v7.500M18.500 9.500v7.500M3.500 20h17', World: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM3.500 12h17M12 3.500c4.700 4.700 4.700 12.300 0 17M12 3.500c-4.700 4.700-4.700 12.300 0 17', Entertainment: 'M4 10h16v10H4zM4 10l-.6-3.600L18.700 4l.6 3.500zM9 5.600l2.200 3.600M14 4.800l2.200 3.500', Tech: 'M7 7h10v10H7zM10 3.500V7M14 3.500V7M10 17v3.500M14 17v3.500M3.500 10H7M3.500 14H7M17 10h3.500M17 14h3.500', Crime: 'M12 4v16M7.500 20h9M5 7h14M5 7l-2.700 7h5.400zM19 7l-2.700 7h5.400z', Gossip: 'M4 5h16v11h-8l-5 4v-4H4zM8 9h8M8 12h5',
  // topics
  american: 'M4.500 19.500C3 12.500 12.500 3 19.500 4.500 21 11.500 11.500 21 4.500 19.500zM9 15l6-6M10.300 11.300l2.400 2.400M12.300 9.300l2.400 2.400', glove: 'M7.500 20.500h8M8 17.500v-3.200C5.800 13.600 4.500 12 4.500 9.800c0-1.500 1-2.400 2.300-2.400.4 0 .8.100 1.200.3C8.300 5.300 10 3.500 12.600 3.500c3.900 0 6.900 2.800 6.900 6.600 0 2.900-1.600 5-4 6.100v1.300zM8 7.700c1 .5 1.700 1.500 1.700 2.900', trophy: 'M8 4h8v5.500a4 4 0 0 1-8 0zM8 5.500H4.500V7A3.200 3.200 0 0 0 8 10M16 5.500h3.500V7a3.200 3.200 0 0 1-3.500 3M12 13.500V17M8.500 20h7M10 17h4v3h-4z',
  rise: 'M4 20h16M4 15l5-5 3.500 3L20 5M15.500 5H20v4.500', fall: 'M4 20h16M4 5l5 5 3.500-3L20 15M15.500 15H20v-4.500', peace: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM12 3.500v17M12 12l-6 6M12 12l6 6', plane: 'M21 15.500v-2l-7.500-4.700V4.500a1.500 1.500 0 0 0-3 0v4.300L3 13.500v2l7.500-2.300v4.300L8.500 19v1.500l3.500-1 3.500 1V19l-2-1.500v-4.300z', gavel: 'M13.500 4.500l6 6M10.500 7.500l6 6M14.500 3.500L9.500 8.500M20.500 9.500l-5 5M12.500 11.500L4 20M3 20.500h9', ring: 'M12 21a6.200 6.200 0 1 0 0-12.400A6.200 6.200 0 0 0 12 21zM9.300 3.500h5.400l2 2.300L12 9 7.300 5.800z',
  broken: 'M12 20S4 14.700 4 9.200A4.200 4.200 0 0 1 12 7.300a4.200 4.200 0 0 1 8 1.900C20 14.700 12 20 12 20zM12 7.300l-1.800 3.200 3 1.800-1.400 3', leave: 'M10 4H5v16h5M14.500 8l4.500 4-4.500 4M19 12H9.500', ballot: 'M4 12.500h16V20H4zM7.500 12.500V4.500h9v8M10 8.300l1.500 1.500L14.300 7', spark: 'M12 3.500l1.900 6.600 6.600 1.900-6.600 1.900L12 20.500l-1.900-6.600L3.500 12l6.600-1.900z', mic: 'M12 3.500a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0v-5a3 3 0 0 0-3-3zM5.800 11.200a6.200 6.200 0 0 0 12.400 0M12 17.500v3M9 20.500h6',
  key: 'M8 15.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 11.500h8.500v3M17 11.500v2.500', money: 'M3.500 7h17v10h-17zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM6.500 10v4M17.500 10v4', rocket: 'M12 3.500c3.500 2 4.500 6.500 3.500 11.500h-7c-1-5 0-9.500 3.500-11.500zM12 8.500v1.500M8.300 12L5 15.500V19l3.800-2M15.700 12l3.300 3.500V19l-3.800-2M12 17.500v3', person: 'M12 11.500a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20.500a7.500 7.500 0 0 1 15 0', swap: 'M4 8.500h14M14.500 5L18 8.500 14.500 12M20 15.500H6M9.500 12L6 15.500 9.500 19', ball: 'M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17zM3.500 12h17M12 3.500v17M6 6c3 3.300 3 8.700 0 12M18 6c-3 3.300-3 8.700 0 12', racket: 'M10 14.500a5.500 6 45 1 0 0-.1zM9.500 14.500L4 20', chip: 'M4 7.500h16v9H4zM7.500 16.500v3M12 16.500v3M16.500 16.500v3M8 12h.1M12 12h4', flag: 'M6 21V4M6 4.500h12l-2.500 4 2.500 4H6', heart: 'M12 20S4 14.700 4 9.200A4.200 4.200 0 0 1 12 7.300a4.200 4.200 0 0 1 8 1.900C20 14.700 12 20 12 20z', bolt: 'M13 3.500L5.500 13.500H11l-1 7 8-10.500h-5.500z', news: 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-3 0M7 9h7M7 12.500h7M7 16h4',
};
export const ic = (name, size = 20) => `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[name] || PATHS.All}"/></svg>`;

export const CATS = ['Sport', 'Crypto', 'Politics', 'World', 'Entertainment', 'Tech', 'Crime', 'Gossip'];
/** One color for each category. Only used in small places, so purple stays the main color. */
export const HUES = { Sport: '#5ee29a', Crypto: '#ffc14d', Politics: '#8fa6ff', World: '#56d6ea', Entertainment: '#ff86a8', Tech: '#b79cff', Crime: '#ff9466', Gossip: '#f593e4' };

// The first match wins, so the more specific topics come first.
const COINS = [[/\bbitcoin|\bbtc\b/i, 'BTC'], [/\bethereum|\beth(er)?\b/i, 'ETH'], [/\bsolana|\bsol\b/i, 'SOL'], [/\bxrp|ripple\b/i, 'XRP'], [/\bdogecoin|\bdoge\b/i, 'DOGE'], [/\bbnb\b/i, 'BNB'], [/\bstrk|starknet\b/i, 'STRK'], [/\bcardano\b/i, 'ADA'], [/\bhyperliquid|\bhype\b/i, 'HYPE']];
const TOPICS = [
  [/super ?bowl|big game|\bnfl\b|\b[an]fc (champion|title|wild|divisional)|\bcfp\b|college football|\b(giants|49ers|bears|bills|bulldogs|chiefs|eagles|cowboys|packers|ravens|lions)\b/i, 'american', ['Sport']],
  [/\bufc\b|\bko\b|boxing|knockout|heavyweight|\bmma\b/i, 'glove'], [/\bnba\b|basketball|lakers|celtics|ncaa men/i, 'ball', ['Sport']], [/tennis|wimbledon|grand slam|\batp\b|\bwta\b/i, 'racket', ['Sport']], [/champion|win the .*(cup|league|title)|\bcup\b/i, 'trophy', ['Sport']],
  [/halftime|concert|album|song|tour\b|grammy/i, 'mic'], [/oscar|academy awards|best (picture|director|actor|actress|supporting)|awards?\b|nobel/i, 'trophy'], [/box office|gross|revenue|opening week|\bsales\b|market cap|\bipo\b|valuation/i, 'money'],
  [/ceasefire|peace|truce|treaty/i, 'peace'], [/airspace|flight|airline|airport/i, 'plane'], [/prisoner|exchange|swap/i, 'swap'],
  [/divorce|break ?up|split\b/i, 'broken'], [/engaged|married|wedding|engagement|marry/i, 'ring'], [/dating|couple/i, 'heart'],
  [/charge[sd]?|guilty|convict|indict|pardon|sentenc|trial|court|lawsuit|custody|arrest|extradit/i, 'gavel'],
  [/\bout as\b|resign|removal|step down|fired|leave office|return to/i, 'leave'], [/election|presidential run|nominee|vote|primary|governor|senate|parliament/i, 'ballot'], [/secretary-general|prime minister|president|\bpope\b/i, 'person'],
  [/\brental|h100|gpu|nvidia|\bchip/i, 'chip', ['Tech']], [/\bai\b|grok|openai|claude|gemini|gpt|chatbot|anthropic|llm/i, 'spark'], [/launch|released?\b|rocket|spacex|starship/i, 'rocket'], [/elliptic|encryption|cryptograph|warning|hack/i, 'key'],
  [/capture|war\b|invade|troops|strike|blockade|military/i, 'flag'], [/dip to|below|fall to|crash/i, 'fall'], [/above|reach|hit \$|all.time high|price/i, 'rise'],
];
/** The picture for a question: letters for a coin, otherwise an icon. */
export function tile(m, cls = '') {
  const cat = CATS.includes(m.c) ? m.c : 'World', text = `${m.q} ${m.e || ''}`;
  const coin = cat === 'Crypto' && COINS.find(([test]) => test.test(m.q));
  const topic = TOPICS.find(([test, , only]) => (!only || only.includes(cat)) && test.test(m.q)) || TOPICS.find(([test, , only]) => (!only || only.includes(cat)) && test.test(text));
  return `<span class="tile ${cls}" style="--h:${HUES[cat]}">${coin ? `<b>${coin[1]}</b>` : ic(topic?.[1] || cat, 22)}</span>`;
}

/** The logo: an eye split in two, like the odds. */
export const LOGO = '<svg viewBox="0 10 64 44" aria-hidden="true"><path d="M30 12C18 13 8.500 21 2 32c6.500 11 16 19 28 20V43a11 11 0 0 1 0-22z" fill="#c200fb"/><path d="M34 12c12 1 21.500 9 28 20-6.500 11-16 19-28 20z" fill="#8a1fb3"/></svg>';

/** A small round picture for an address, so the same person looks the same everywhere. */
export function face(address, size = 28) {
  const n = BigInt(address || 0), turn = Number(n % 360n), a = Number((n >> 9n) % 8n), b = (a + 1 + Number((n >> 13n) % 7n)) % 8, h = Object.values(HUES);
  return `<svg class="face" width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" fill="${h[a]}"/><g transform="rotate(${turn} 14 14)"><rect y="${11 + Number((n >> 17n) % 6n)}" width="28" height="28" fill="${h[b]}"/><circle cx="${8 + Number((n >> 21n) % 12n)}" cy="14" r="${4 + Number((n >> 25n) % 4n)}" fill="#00120b"/></g></svg>`;
}
