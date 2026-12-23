// Polymarket, only as a yardstick: what people bet on there, to compare our own questions with.
// This file is for testing. A product that doesn't use Polymarket must never import it.
import { DAY, load, ymd } from './lib.mjs';
const API = 'https://gamma-api.polymarket.com';
const market = m => ({ id: m.id, q: m.question, o: m.outcomes, p: m.outcomePrices, v24: Math.round(m.volume24hr || 0), v: Math.round(m.volumeNum || 0), end: m.endDate, from: m.startDate, start: m.gameStartTime, type: m.sportsMarketType, closed: m.closed, live: m.active && m.acceptingOrders !== false && !m.closed, g: m.groupItemTitle, src: m.resolutionSource });
const event = e => ({ id: e.id, t: e.title, s: e.slug, ser: e.seriesSlug || e.series?.[0]?.slug, tags: (e.tags || []).map(t => t.slug), v24: Math.round(e.volume24hr || 0), v: Math.round(e.volume || 0), end: e.endDate, start: e.startTime, teams: (e.teams || []).map(t => t.name), d: String(e.description || '').slice(0, 700), m: (e.markets || []).map(market).filter(m => !m.type || ['moneyline', 'draw'].includes(m.type)) });
async function pages(name, query, most, size = 50) { const all = []; for (let o = 0; o < most; o += size) { const part = await load(`${name}-${o}.json`, `${API}/events?limit=${size}&offset=${o}&${query}`, { cut: x => x.map(event) }); if (!part) break; all.push(...part); if (part.length < size) break; } return all; }
/** The busiest open events, by the money bet in the last 24 hours. */
export const busiest = (most = 600) => pages('pm-open', 'active=true&closed=false&order=volume24hr&ascending=false', most);
/** Finished events of one type from the last days. */
export const finished = (tag, now, days = 7, most = 300) => pages(`pm-done-${tag}`, `closed=true&tag_slug=${tag}&end_date_min=${ymd(now - days * DAY)}T00:00:00Z&end_date_max=${new Date(now).toISOString().slice(0, 19)}Z&order=volume&ascending=false`, most);
