// Draws a QR code, so friends in the same room can scan a group's invite. Text of up to 106 bytes.
const VERSIONS = [null, [16, 10, 1], [28, 16, 1], [44, 26, 1], [64, 18, 2], [86, 24, 2], [108, 16, 4]]; // data bytes, error bytes per block, blocks (level M)
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x = x << 1 ^ (x & 128 ? 0x11d : 0); }
const times = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);
/** Reed-Solomon error correction for one block. */
function correct(data, count) {
  let poly = [1];
  for (let i = 0; i < count; i++) { const next = [...poly, 0]; poly.forEach((c, j) => { next[j + 1] ^= times(c, EXP[i]); }); poly = next; }
  const rest = [...data, ...Array(count).fill(0)];
  for (let i = 0; i < data.length; i++) { const lead = rest[i]; if (lead) poly.forEach((c, j) => { rest[i + j] ^= times(c, lead); }); }
  return rest.slice(data.length);
}
const MASKS = [(r, c) => (r + c) % 2, r => r % 2, (r, c) => c % 3, (r, c) => (r + c) % 3, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2, (r, c) => ((r * c) % 2) + ((r * c) % 3), (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2];

/** The dark squares, as rows of true and false. */
export function modules(text) {
  const bytes = [...new TextEncoder().encode(text)], version = VERSIONS.findIndex(v => v && v[0] >= bytes.length + 2);
  if (version < 0) throw new Error('Too long for a QR code');
  const [room, errors, blocks] = VERSIONS[version], size = version * 4 + 17;
  // Data: byte mode, length, the text, then padding.
  let bits = '0100' + bytes.length.toString(2).padStart(8, '0') + bytes.map(b => b.toString(2).padStart(8, '0')).join('') + '0000';
  bits = bits.slice(0, room * 8).padEnd(Math.ceil(Math.min(bits.length, room * 8) / 8) * 8, '0');
  const data = bits.match(/.{8}/g).map(b => parseInt(b, 2));
  for (let i = 0; data.length < room; i++) data.push(i % 2 ? 17 : 236);
  const each = room / blocks, parts = Array.from({ length: blocks }, (_, i) => data.slice(i * each, (i + 1) * each)), extra = parts.map(p => correct(p, errors));
  const stream = [...Array.from({ length: each }, (_, i) => parts.map(p => p[i])), ...Array.from({ length: errors }, (_, i) => extra.map(e => e[i]))].flat().map(b => b.toString(2).padStart(8, '0')).join('') + '0000000';

  const grid = Array.from({ length: size }, () => Array(size).fill(false)), fixed = grid.map(r => r.map(() => false));
  const put = (r, c, dark) => { if (r >= 0 && c >= 0 && r < size && c < size) { grid[r][c] = !!dark; fixed[r][c] = true; } };
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) { const d = Math.max(Math.abs(r - 3), Math.abs(c - 3)); put(r0 + r, c0 + c, d !== 2 && d < 4); }
  if (version > 1) for (let r = -2; r < 3; r++) for (let c = -2; c < 3; c++) put(size - 7 + r, size - 7 + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  for (let i = 8; i < size - 8; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  /** Which mask is used, written twice around the corners. */
  const format = mask => {
    let rest = mask << 10; for (let i = 14; i >= 10; i--) if (rest >> i & 1) rest ^= 0x537 << (i - 10);
    const code = (mask << 10 | rest) ^ 0x5412, bit = i => code >> i & 1;
    for (let i = 0; i < 6; i++) put(i, 8, bit(i)); put(7, 8, bit(6)); put(8, 8, bit(7)); put(8, 7, bit(8)); for (let i = 9; i < 15; i++) put(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) put(8, size - 1 - i, bit(i)); for (let i = 8; i < 15; i++) put(size - 15 + i, 8, bit(i)); put(size - 8, 8, 1);
  };
  format(0);
  let at = 0;
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) { if (right === 6) right = 5; for (let n = 0; n < size; n++) for (const c of [right, right - 1]) { const r = up ? size - 1 - n : n; if (!fixed[r][c]) grid[r][c] = stream[at++] === '1'; } }

  /** Lower is easier to scan: no long runs, no big blocks, about half dark. */
  const score = g => {
    let bad = 0, dark = 0;
    const line = get => { let run = 1, text = ''; for (let i = 0; i < size; i++) { text += get(i) ? 1 : 0; if (i && get(i) === get(i - 1)) { run++; if (run === 5) bad += 3; else if (run > 5) bad++; } else run = 1; } for (const m of ['10111010000', '00001011101']) for (let i = text.indexOf(m); i >= 0; i = text.indexOf(m, i + 1)) bad += 40; };
    for (let r = 0; r < size; r++) { line(i => g[r][i]); line(i => g[i][r]); for (let c = 0; c < size; c++) { dark += g[r][c]; if (r && c && g[r][c] === g[r - 1][c] && g[r][c] === g[r][c - 1] && g[r][c] === g[r - 1][c - 1]) bad += 3; } }
    return bad + Math.floor(Math.abs(dark * 20 / size / size - 10)) * 10;
  };
  let best = null;
  MASKS.forEach((mask, i) => { format(i); const g = grid.map((row, r) => row.map((v, c) => (fixed[r][c] ? v : v !== (mask(r, c) === 0)))), s = score(g); if (!best || s < best.s) best = { s, g }; });
  return best.g;
}
export function qr(text) {
  let g; try { g = modules(text); } catch { return ''; }
  const path = g.flatMap((row, r) => row.map((on, c) => (on ? `M${c + 3} ${r + 3}h1v1h-1z` : ''))).join('');
  return `<svg class="qr" viewBox="0 0 ${g.length + 6} ${g.length + 6}" role="img" aria-label="QR code for the invite link" shape-rendering="crispEdges"><rect width="100%" height="100%" rx="2" fill="#f5f0f7"/><path d="${path}" fill="#00120b"/></svg>`;
}
