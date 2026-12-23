// Collects every fact a run needs.
import { banks, games, orders, prices, quakes, weather } from './sources.mjs';
export async function facts(now) {
  const [g, p, w, b, q, o] = [await games(), await prices(now), await weather(), await banks(now), await quakes(), await orders(now)];
  return { games: g, prices: p, weather: w, banks: b, quakes: q, orders: o };
}
