// Fits the two numbers that turn a rating gap into football odds, and shows how good the odds are for every league.
import { games, LEAGUES } from './sources.mjs';
import { DRAW, chances, rate } from './questions.mjs';
const all = await games();
/** Predicts every finished game this season using only what was known before it. */
function replay(league) {
  const own = all.filter(g => g.league === league && g.score), out = [], r = new Map(), get = t => r.get(t) ?? 1500; let fresh = false;
  for (const g of own) {
    if (g.now && !fresh) { fresh = true; for (const [t, x] of r) r.set(t, 1500 + (x - 1500) * 0.7); }
    const [a, b] = g.score, d = get(g.home) + league.home - get(g.away), got = a > b ? 1 : a < b ? 0 : 0.5, e = 1 / (1 + 10 ** (-d / 400));
    if (g.now && (league.draws || got !== 0.5)) out.push([d, got]);
    const size = a === b ? 1 : Math.log(Math.abs(a - b) + 1) * (2.2 / ((got ? d : -d) * 0.001 + 2.2)), move = league.k * size * (got - e);
    r.set(g.home, get(g.home) + move); r.set(g.away, get(g.away) - move);
  }
  return out;
}
const loss = (rows, draws) => rows.reduce((s, [d, got]) => { const [h, x, a] = chances(d, draws); return s - Math.log(Math.max(1e-6, got === 1 ? h : got === 0 ? a : x)); }, 0) / rows.length;
const foot = LEAGUES.filter(l => l.draws).flatMap(replay); let best = [9];
for (let slope = 0.003; slope < 0.009; slope += 0.0002) for (let gap = 0.4; gap < 0.8; gap += 0.02) { Object.assign(DRAW, { slope, gap }); const l = loss(foot, true); if (l < best[0]) best = [l, slope, gap]; }
console.log('football games', foot.length, 'best', best.map(x => +x.toFixed(4))); Object.assign(DRAW, { slope: best[1], gap: best[2] });
for (const l of LEAGUES) { const rows = replay(l); if (rows.length) console.log(l.id.padEnd(13), rows.length, 'games, our odds', loss(rows, l.draws).toFixed(3), 'guessing', (() => { const n = [0, 0.5, 1].map(v => rows.filter(r => r[1] === v).length / rows.length); return -n.reduce((s, x) => s + (x ? x * Math.log(x) : 0), 0); })().toFixed(3), '| favourite wins', Math.round(100 * rows.filter(([d, g]) => (d > 0 ? g === 1 : g === 0)).length / rows.length) + '%'); }
