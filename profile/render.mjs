// Draws every profile card in light and dark into profile/cards/ and writes README.md.
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as simpleIcons from 'simple-icons';
import subsetFont from 'subset-font';

const root = new URL('./', import.meta.url);
const repo = new URL('../', root);
const config = JSON.parse(await readFile(new URL('config.json', root), 'utf8'));

let data = null;
try {
  data = JSON.parse(await readFile(new URL('data/github.json', root), 'utf8'));
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
const sample = !data;

const THEMES = {
  light: { bg: '#F0F7FF', border: '#CBE2FA', text: '#0B1E36', muted: '#4B6B8F', sq: ['#E2EFFC', '#99D5FA', '#38BDF8', '#0EA5E9', '#0369A1'] },
  dark: { bg: '#08121E', border: '#162B45', text: '#F0F7FF', muted: '#89A8C9', sq: ['#102238', '#0C4A6E', '#0284C7', '#38BDF8', '#7DD3FC'] },
};
const LOOP = 12; // seconds: build, hold, clear
const FULL = 1280;
const HALF = 630;

// ---------- small helpers ----------
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const unesc = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const delay = (s) => ` style="animation-delay:${s.toFixed(2)}s"`;
const num = (n) => n.toLocaleString('en-US');
const width = (str, size) => str.length * size * 0.6; // JetBrains Mono advance is 0.6em
const fmtDate = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const hex = (c) => c.match(/\w\w/g).map((h) => parseInt(h, 16));
const luminance = (c) => { const [r, g, b] = hex(c); return 0.299 * r + 0.587 * g + 0.114 * b; };
const mix = (a, b, k) => '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * k).toString(16).padStart(2, '0')).join('').toUpperCase();
// n colours spread evenly along the non-empty squares of a theme, weakest first
const ramp = (t, n) => Array.from({ length: n }, (_, i) => {
  const stops = t.sq.slice(1), x = (i / (n - 1)) * (stops.length - 1), j = Math.min(Math.floor(x), stops.length - 2);
  return mix(stops[j], stops[j + 1], x - j);
});
const seeded = (seed) => { let a = [...seed].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32; }; };
function wrap(text, max) {
  const lines = [''];
  for (const word of text.split(' ')) {
    if (lines.at(-1) && (lines.at(-1) + ' ' + word).length > max) lines.push(word);
    else lines[lines.length - 1] = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
  }
  return lines;
}
const sampleTag = (t, w) => `<rect x="${w - 128}" y="18" width="9" height="9" rx="2" fill="${t.sq[3]}"/><text x="${w - 112}" y="27" font-size="12" class="m">Sample data</text>`;

// ---------- icons ----------
const iconByTitle = new Map(Object.values(simpleIcons).filter((i) => i?.path).map((i) => [i.title.toLowerCase(), i]));
const LINE_ICONS = { // drawn on a 24x24 grid for logos simple-icons does not ship
  'c#': 'M12 2.5l8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3zM10 9v6M14 9v6M8 11h8M8 13h8',
  playwright: 'M7 4.5v15L19.5 12z',
  linkedin: 'M4 4h16v16H4zM8 10.5V17M8 7.2v.1M11.5 17v-6.5M11.5 13.2a2.7 2.7 0 0 1 5.4 0V17',
  default: 'M4 4h16v16H4zM10 9l-3 3 3 3M14 9l3 3-3 3',
};
function icon(name, x, y, size, color) {
  const si = iconByTitle.get(name.toLowerCase());
  const s = size / 24;
  if (si) return `<path transform="translate(${x} ${y}) scale(${s})" d="${si.path}" fill="${color}"/>`;
  const d = LINE_ICONS[name.toLowerCase()] ?? LINE_ICONS.default;
  return `<path transform="translate(${x} ${y}) scale(${s})" d="${d}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
}

// ---------- 5x7 pixel font ----------
const GLYPHS = Object.fromEntries(`A0e11111f111111 B1e11111e11111e C0e11101010110e D1e11111111111e E1f10101e10101f F1f10101e101010
G0e11101711110f H1111111f111111 I0e04040404040e J0702020202120c K11121418141211 L1010101010101f M111b1515111111
N11111915131111 O0e11111111110e P1e11111e101010 Q0e11111115120d R1e11111e141211 S0f10100e01011e T1f040404040404
U1111111111110e V11111111110a04 W1111111515150a X11110a040a1111 Y1111110a040404 Z1f01020408101f 00e11131519110e
1040c040404040e 20e11010204081f 31f02040201110e 402060a121f0202 51f101e0101110e 60608101e11110e 71f010204080808
80e11110e11110e 90e11110f01020c -0000001f000000 .00000000000c0c`
  .split(/\s+/).map((g) => [g[0], g.slice(1).match(/../g).map((h) => parseInt(h, 16))]));

// ---------- photo ----------
async function photoLevels() {
  const { path, crop } = config.photo;
  let img = sharp(fileURLToPath(new URL(path, repo)));
  img = crop ? img.extract({ left: crop.left, top: crop.top, width: crop.size, height: crop.size }).resize(40, 40)
    : img.resize(40, 40, { fit: 'cover', position: sharp.strategy.attention });
  const px = await img.removeAlpha().raw().toBuffer();
  const rgb = (i) => [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]];
  // Background = colour of the photo's edges, flooded inwards while pixels stay close to it.
  const edge = [];
  for (let i = 0; i < 40; i++) edge.push(i, 1560 + i, i * 40, i * 40 + 39);
  const med = [0, 1, 2].map((c) => edge.map((i) => rgb(i)[c]).sort((a, b) => a - b)[edge.length >> 1]);
  const near = (i) => Math.hypot(...rgb(i).map((v, c) => v - med[c])) < 40;
  // A busy background (trees, a street) is not one colour: then keep every pixel.
  const spread = edge.map((i) => Math.hypot(...rgb(i).map((v, c) => v - med[c]))).sort((a, b) => a - b)[edge.length >> 1];
  const bg = new Uint8Array(1600), stack = spread < 12 ? edge.filter(near) : [];
  while (stack.length) {
    const i = stack.pop();
    if (bg[i]) continue;
    bg[i] = 1;
    const x = i % 40, y = (i / 40) | 0;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]])
      if (nx >= 0 && ny >= 0 && nx < 40 && ny < 40 && !bg[ny * 40 + nx] && near(ny * 40 + nx)) stack.push(ny * 40 + nx);
  }
  // Rank brightness so the 7 shades are evenly used (keeps contrast in dark or flat photos).
  const lum = (i) => luminance('#' + rgb(i).map((v) => v.toString(16).padStart(2, '0')).join(''));
  const fg = [...Array(1600).keys()].filter((i) => !bg[i]).sort((a, b) => lum(a) - lum(b));
  const levels = new Int8Array(1600).fill(-1);
  fg.forEach((i, r) => { levels[i] = Math.floor((r / fg.length) * 7); });
  return levels;
}

// ---------- stats from data ----------
function streaks(cal) {
  let longest = { len: 0 }, run = null;
  cal.forEach((d, i) => {
    if (d.count > 0) { run = run ? { ...run, len: run.len + 1, end: i } : { len: 1, start: i, end: i }; if (run.len > longest.len) longest = run; }
    else run = null;
  });
  let end = cal.length - 1;
  if (cal[end].count === 0) end--; // today without contributions does not break the streak yet
  let start = end + 1;
  while (start > 0 && cal[start - 1].count > 0) start--;
  const current = end >= start ? { len: end - start + 1, start, end } : { len: 0 };
  return { longest, current };
}
function languageCells(langs) {
  const total = Object.values(langs).reduce((a, b) => a + b, 0);
  const sorted = Object.entries(langs).sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 5);
  const rest = sorted.slice(5).reduce((a, [, v]) => a + v, 0);
  if (rest) top.push(['Other', rest]);
  // largest remainder so the cells add up to exactly 100
  const rows = top.map(([name, v]) => ({ name, exact: (v / total) * 100 }));
  rows.forEach((r) => { r.cells = Math.floor(r.exact); });
  let left = 100 - rows.reduce((a, r) => a + r.cells, 0);
  [...rows].sort((a, b) => (b.exact % 1) - (a.exact % 1)).forEach((r) => { if (left > 0) { r.cells++; left--; } });
  return rows;
}

// ---------- cards ----------
function header(t, levels) {
  let s = '';
  const shades = ramp(t, 7).sort((a, b) => luminance(a) - luminance(b)); // darkest first: light pixels stay light in both themes
  for (let i = 0; i < 1600; i++) {
    const x = i % 40, y = (i / 40) | 0;
    s += `<rect class="p" x="${40 + x * 8.5}" y="${40 + y * 8.5}" width="7" height="7" rx="1.6" fill="${levels[i] < 0 ? t.sq[0] : shades[levels[i]]}"${delay((x + y) * 0.025)}/>`;
  }
  const name = config.name.toUpperCase();
  const nameCols = name.length * 6 - 1, cols = Math.max(55, nameCols + 2), rows = 9;
  const cell = Math.min(14, Math.floor(810 / cols)), X = 430, Y = 96, off = Math.floor((cols - nameCols) / 2);
  const lit = new Set();
  [...name].forEach((ch, k) => (GLYPHS[ch] ?? []).forEach((bits, r) => {
    for (let c = 0; c < 5; c++) if (bits & (16 >> c)) lit.add(`${off + k * 6 + c},${r + 1}`);
  }));
  const rand = seeded(config.username);
  let base = '', noise = '', glow = '', clip = '';
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
    const x = X + c * cell, y = Y + r * cell, sq = `x="${x}" y="${y}" width="${cell - 2}" height="${cell - 2}" rx="2"`;
    base += `<rect ${sq} fill="${t.sq[0]}"/>`;
    const lvl = rand() < 0.45 ? 0 : 1 + Math.floor(rand() * 4);
    if (lvl) noise += `<rect class="nz" ${sq} fill="${t.sq[lvl]}"${delay(c * 0.025)}/>`;
    if (lit.has(`${c},${r}`)) {
      glow += `<rect class="p" ${sq} fill="${t.sq[rand() < 0.2 ? 3 : 4]}"${delay(1.3 + c * 0.04 + r * 0.01)}/>`;
      clip += `<rect ${sq}/>`;
    }
  }
  const textY = Y + rows * cell;
  return `${s}<text x="${X}" y="${Y - 20}" font-size="15" class="m">@${esc(config.username)}</text>${base}${noise}${glow}
<defs><clipPath id="nm">${clip}</clipPath><linearGradient id="sg"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".65"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<g clip-path="url(#nm)"><rect class="sw" x="${X}" y="${Y}" width="160" height="${rows * cell}" fill="url(#sg)"/></g>
<text class="f b" x="${X}" y="${textY + 50}" font-size="22"${delay(2.6)}>${esc(config.role)}</text>
<rect class="p" x="${X}" y="${textY + 76}" width="12" height="12" rx="2" fill="${t.sq[3]}"${delay(2.9)}/><text class="f m" x="${X + 22}" y="${textY + 87}" font-size="17"${delay(2.9)}>${esc(config.location)}</text>
<text class="f m" x="${X}" y="${textY + 140}" font-size="13"${delay(3.1)}>Less</text>${t.sq.map((c, i) => `<rect class="p" x="${X + 44 + i * 18}" y="${textY + 129}" width="13" height="13" rx="2" fill="${c}"${delay(3.1 + i * 0.08)}/>`).join('')}<text class="f m" x="${X + 140}" y="${textY + 140}" font-size="13"${delay(3.5)}>More</text>`;
}

function about(t) {
  const items = config.about, top = 96, step = 72;
  let s = `${[2, 3, 4].map((c, i) => `<rect x="${24 + i * 20}" y="22" width="12" height="12" rx="2" fill="${t.sq[c]}"/>`).join('')}
<text x="96" y="33" font-size="15" class="m">$ git log --graph</text><rect x="1" y="54" width="${FULL - 2}" height="1" fill="${t.border}"/>
<rect class="gr" x="58" y="${top - 6}" width="2" height="${(items.length - 1) * step}" fill="${t.sq[2]}"/>`;
  items.forEach((it, i) => {
    const y = top + i * step, d = 0.3 + i * 0.6;
    const hash = createHash('sha1').update(it.text).digest('hex').slice(0, 7);
    const head = i === 0 ? ` (<tspan class="b" fill="${t.sq[4]}">HEAD -&gt; main</tspan>)` : '';
    s += `<rect class="p" x="52" y="${y - 13}" width="14" height="14" rx="3" fill="${t.sq[i === 0 ? 4 : 3]}"${delay(d)}/>
<text class="f" x="84" y="${y}" font-size="15"${delay(d + 0.1)}><tspan class="a b">${hash}</tspan>${head}<tspan class="m"> · ${esc(it.when)}</tspan></text>
<text class="f" x="84" y="${y + 26}" font-size="16"${delay(d + 0.25)}>${esc(it.text)}</text>`;
  });
  return s;
}

function stack(t) {
  const tile = 136, gap = 16;
  let s = `<text x="40" y="48" font-size="20" class="b">Tech stack</text><text x="${40 + width('Tech stack ', 20)}" y="48" font-size="15" class="m">$ ls ~/stack</text>`;
  config.stack.forEach((name, i) => {
    const x = 40 + (i % 8) * (tile + gap), y = 76 + Math.floor(i / 8) * (tile + gap);
    const size = name.length > 12 ? 11 : 13;
    s += `<g class="fl"${delay(0.2 + i * 0.14)}><rect x="${x}" y="${y}" width="${tile}" height="${tile}" rx="10" fill="${t.sq[0]}" stroke="${t.border}"/>
${icon(name, x + tile / 2 - 24, y + 26, 48, t.sq[4])}<text x="${x + tile / 2}" y="${y + 112}" font-size="${size}" text-anchor="middle">${esc(name)}</text></g>`;
  });
  return s;
}

const STATS = [['commits', 'Commits'], ['pullRequests', 'PRs'], ['issues', 'Issues'], ['stars', 'Stars'], ['repos', 'Repos']];
function stats(t) {
  const max = Math.max(...STATS.map(([k]) => data[k])), colW = (HALF - 60) / STATS.length, base = 300, maxRows = 8;
  let s = `<text x="30" y="44" font-size="20" class="b">GitHub stats</text>`;
  STATS.forEach(([k, label], i) => {
    const v = data[k], cx = 30 + colW * i + colW / 2;
    const rows = v <= 0 ? 0 : Math.max(1, Math.round((maxRows * Math.log10(v + 1)) / Math.log10(max + 1))); // log scale keeps small numbers visible
    for (let r = 0; r < Math.max(rows, 1); r++) for (const dx of [-24, 2]) {
      const fill = rows ? t.sq[1 + Math.floor((r * 4) / maxRows)] : t.sq[0];
      s += `<rect class="dr" x="${cx + dx}" y="${base - (r + 1) * 26}" width="22" height="22" rx="3" fill="${fill}"${delay(0.2 + i * 0.35 + r * 0.1)}/>`;
    }
    const topY = base - Math.max(rows, 1) * 26 - 12, d = 0.2 + i * 0.35 + rows * 0.1 + 0.2;
    s += `<text class="f b" x="${cx}" y="${topY}" font-size="18" text-anchor="middle"${delay(d)}>${num(v)}</text>
<text x="${cx}" y="${base + 30}" font-size="14" text-anchor="middle" class="m">${label}</text>`;
  });
  return s + (sample ? sampleTag(t, HALF) : '');
}

function languages(t) {
  const rows = languageCells(data.languages), colors = ramp(t, rows.length).reverse();
  let s = `<text x="30" y="44" font-size="20" class="b">Languages</text>`, i = 0;
  rows.forEach((r, k) => {
    for (let n = 0; n < r.cells; n++, i++)
      s += `<rect class="p" x="${30 + (i % 10) * 26}" y="${70 + Math.floor(i / 10) * 26}" width="22" height="22" rx="3" fill="${colors[k]}"${delay(0.2 + i * 0.025)}/>`;
    const y = 92 + k * 40;
    s += `<rect class="p" x="320" y="${y - 14}" width="16" height="16" rx="3" fill="${colors[k]}"${delay(0.4 + k * 0.3)}/>
<text class="f" x="346" y="${y}" font-size="15"${delay(0.4 + k * 0.3)}>${esc(r.name)}</text><text class="f m" x="${HALF - 30}" y="${y}" font-size="15" text-anchor="end"${delay(0.4 + k * 0.3)}>${r.exact.toFixed(1)}%</text>`;
  });
  return s + (sample ? sampleTag(t, HALF) : '');
}

function streak(t) {
  const cal = data.calendar, firstDow = new Date(`${cal[0].date}T00:00:00Z`).getUTCDay();
  const max = Math.max(1, ...cal.map((d) => d.count)), X = 40, Y = 84, c = 16;
  const { longest, current } = streaks(cal);
  const pos = (i) => [X + Math.floor((i + firstDow) / 7) * c, Y + ((i + firstDow) % 7) * c];
  let s = `<text x="40" y="44" font-size="20" class="b">Contributions</text>`, month = -1, lastX = -99;
  cal.forEach((d, i) => {
    const [x, y] = pos(i), m = new Date(`${d.date}T00:00:00Z`).getUTCMonth();
    if (((i + firstDow) % 7 === 0 || i === 0) && m !== month) {
      if (x - lastX >= 3 * c) { s += `<text x="${x}" y="${Y - 10}" font-size="11" class="m">${fmtDate(d.date).slice(0, 3)}</text>`; lastX = x; }
      month = m;
    }
    const lvl = d.count ? Math.min(4, Math.ceil((d.count / max) * 4)) : 0;
    s += `<rect class="p" x="${x}" y="${y}" width="13" height="13" rx="2.5" fill="${t.sq[lvl]}"${delay(Math.floor((i + firstDow) / 7) * 0.03)}/>`;
  });
  const step = Math.min(0.12, 4 / Math.max(longest.len, 1));
  for (let i = longest.start; longest.len && i <= longest.end; i++) {
    const [x, y] = pos(i);
    s += `<rect class="p" x="${x - 1}" y="${y - 1}" width="15" height="15" rx="3" fill="none" stroke="${t.text}" stroke-width="1.5"${delay(2 + (i - longest.start) * step)}/>`;
  }
  const range = (r) => (r.len ? `${fmtDate(cal[r.start].date)} - ${fmtDate(cal[r.end].date)}` : 'No streak yet');
  const days = (n) => `${num(n)} day${n === 1 ? '' : 's'}`;
  [['Total contributions', num(data.totalContributions), range({ len: 1, start: 0, end: cal.length - 1 })],
    ['Current streak', days(current.len), range(current)],
    ['Longest streak', days(longest.len), range(longest)]].forEach(([label, value, sub], k) => {
    const y = 56 + k * 76, d = 1.2 + k * 0.4;
    s += `<rect class="p" x="930" y="${y - 10}" width="10" height="10" rx="2" fill="${t.sq[2 + k]}"${delay(d)}/><text class="f m" x="948" y="${y}" font-size="13"${delay(d)}>${label}</text>
<text class="f b" x="930" y="${y + 32}" font-size="28"${delay(d + 0.1)}>${value}</text><text class="f m" x="930" y="${y + 52}" font-size="12"${delay(d + 0.2)}>${sub}</text>`;
  });
  return s + (sample ? sampleTag(t, FULL) : '');
}

function projectsHeading(t) {
  return `<text x="40" y="58" font-size="26" class="b">Projects</text><text x="${40 + width('Projects ', 26)}" y="58" font-size="15" class="m">$ ls ~/projects</text>
${Array.from({ length: 24 }, (_, i) => `<rect class="p" x="${FULL - 40 - (24 - i) * 18}" y="38" width="14" height="14" rx="2.5" fill="${t.sq[1 + ((i * 7) % 4)]}"${delay(i * 0.06)}/>`).join('')}`;
}

function project(t, p) {
  const lines = wrap(p.description, 64).slice(0, 3);
  let s = Array.from({ length: 5 }, (_, i) => `<rect class="p" x="${30 + i * 16}" y="26" width="12" height="12" rx="2" fill="${t.sq[1 + i % 4]}"${delay(i * 0.08)}/>`).join('');
  s += `<text class="f b a" x="30" y="76" font-size="20"${delay(0.4)}>${esc(p.name)}</text>`;
  lines.forEach((l, i) => { s += `<text class="f" x="30" y="${108 + i * 22}" font-size="14"${delay(0.6 + i * 0.15)}>${esc(l)}</text>`; });
  s += `<rect class="p" x="30" y="${176}" width="12" height="12" rx="2" fill="${t.sq[4]}"${delay(1.1)}/><text class="f m" x="50" y="187" font-size="13"${delay(1.1)}>${esc(p.language)}</text>`;
  let x = 50 + width(p.language, 13) + 20;
  p.tags.forEach((tag, i) => {
    const w = width(tag, 12) + 18;
    s += `<g class="f"${delay(1.3 + i * 0.15)}><rect x="${x}" y="171" width="${w}" height="22" rx="4" fill="${t.sq[0]}" stroke="${t.border}"/><text x="${x + 9}" y="186" font-size="12" class="m">${esc(tag)}</text></g>`;
    x += w + 8;
  });
  return s;
}

function link(t, l) {
  return `<g class="p"${delay(0.2)}>${icon(l.name, 22, 22, 28, t.sq[4])}</g><text class="f b" x="66" y="43" font-size="19"${delay(0.4)}>${esc(l.name)}</text>
${[0, 1, 2].map((i) => `<rect class="p" x="${250 + i * 12}" y="31" width="8" height="8" rx="1.5" fill="${t.sq[2 + i]}"${delay(0.6 + i * 0.1)}/>`).join('')}`;
}

function footer(t) {
  const n = 50;
  let s = `<text class="f" x="40" y="52" font-size="16"${delay(0.1)}><tspan class="a">$</tspan> git push origin main</text>`;
  for (let i = 0; i < n; i++) {
    const x = 40 + i * 22;
    s += `<rect x="${x}" y="76" width="18" height="18" rx="3" fill="${t.sq[0]}"/><rect class="p" x="${x}" y="76" width="18" height="18" rx="3" fill="${t.sq[1 + Math.floor((i * 4) / n)]}"${delay(0.6 + i * 0.04)}/>`;
  }
  return s + `<text class="f m" x="${40 + n * 22 + 10}" y="91" font-size="14"${delay(2.6)}>100%</text>
<text class="f" x="40" y="132" font-size="16"${delay(2.9)}>Everything up-to-date</text>`;
}

// ---------- svg assembly ----------
const fontFiles = await Promise.all([400, 700].map((w) =>
  readFile(new URL(`../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff2`, root))));

async function fontCss(body) {
  const text = unesc([...body.matchAll(/<text[^>]*>([\s\S]*?)<\/text>/g)].map((m) => m[1].replace(/<[^>]+>/g, '')).join('')) + ' ';
  const fonts = await Promise.all(fontFiles.map((f) => subsetFont(f, text, { targetFormat: 'woff2' })));
  return fonts.map((f, i) => `@font-face{font-family:JBM;font-weight:${[400, 700][i]};src:url(data:font/woff2;base64,${f.toString('base64')}) format('woff2')}`).join('');
}

const css = (t) => `text{font-family:JBM,ui-monospace,Menlo,Consolas,monospace;fill:${t.text}}.m{fill:${t.muted}}.a{fill:${t.sq[4]}}.b{font-weight:700}
.p,.f,.fl,.dr,.gr,.nz,.sw{animation-duration:${LOOP}s;animation-iteration-count:infinite;animation-fill-mode:backwards}
.p{animation-name:pop;transform-box:fill-box;transform-origin:center}.fl{animation-name:flip;transform-box:fill-box;transform-origin:center}
.f{animation-name:fade}.dr{animation-name:drop}.gr{animation-name:grow;transform-box:fill-box;transform-origin:top}
.nz{animation-name:noise;opacity:0}.sw{animation-name:sweep;transform:translateX(-200px)}
@keyframes pop{0%{opacity:0;transform:scale(0);animation-timing-function:cubic-bezier(.3,1.6,.6,1)}4%,86%{opacity:1;transform:scale(1)}91%,100%{opacity:0;transform:scale(0)}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}5%,86%{opacity:1;transform:scaleX(1)}91%,100%{opacity:0;transform:scaleX(0)}}
@keyframes fade{0%{opacity:0}5%,86%{opacity:1}91%,100%{opacity:0}}
@keyframes drop{0%{opacity:0;transform:translateY(-160px);animation-timing-function:cubic-bezier(.5,0,.9,.5)}5%,86%{opacity:1;transform:translateY(0)}91%,100%{opacity:0}}
@keyframes grow{0%{transform:scaleY(0)}22%,86%{transform:scaleY(1)}91%,100%{transform:scaleY(0)}}
@keyframes noise{0%{opacity:0}3%,12%{opacity:1}22%,100%{opacity:0}}
@keyframes sweep{0%,32%{transform:translateX(-200px)}52%,100%{transform:translateX(1000px)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}}`;

async function svg(w, h, t, title, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>
<style>${await fontCss(body)}${css(t)}</style>
<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="12" fill="${t.bg}" stroke="${t.border}"/>
${body}</svg>`;
}

// ---------- sample data (only used when profile/data/github.json is missing) ----------
function sampleData() {
  const rand = seeded('sample'), end = new Date(), start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 364 - start.getUTCDay());
  const calendar = [];
  for (const d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1))
    calendar.push({ date: d.toISOString().slice(0, 10), count: rand() < 0.4 ? 0 : Math.floor(rand() * 9) });
  return { commits: 420, pullRequests: 48, issues: 12, stars: 30, repos: 24, followers: 10, totalContributions: calendar.reduce((a, d) => a + d.count, 0), calendar,
    languages: { TypeScript: 40, 'C#': 30, Python: 15, JavaScript: 10, CSS: 5 } };
}

// ---------- build ----------
if (sample) data = sampleData();
const levels = await photoLevels();
const { longest, current } = streaks(data.calendar);
const langs = languageCells(data.languages);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const note = sample ? ' (sample data)' : '';
const cards = [
  { file: 'header', w: FULL, h: 420, alt: `${config.name}, ${config.role}, ${config.location}`, body: (t) => header(t, levels) },
  { file: 'about', w: FULL, h: 96 + config.about.length * 72, alt: `About me, newest first: ${config.about.map((a) => `${a.when}: ${a.text}`).join('. ')}`, body: about },
  { file: 'stack', w: FULL, h: 76 + Math.ceil(config.stack.length / 8) * 152 + 20, alt: `Tech stack: ${config.stack.join(', ')}`, body: stack },
  { file: 'stats', w: HALF, h: 360, width: '49%', alt: `GitHub stats${note}: ${STATS.map(([k, l]) => `${num(data[k])} ${l.toLowerCase()}`).join(', ')}`, body: stats },
  { file: 'languages', w: HALF, h: 360, width: '49%', alt: `Languages${note}: ${langs.map((r) => `${r.name} ${r.exact.toFixed(1)}%`).join(', ')}`, body: languages },
  { file: 'streak', w: FULL, h: 290, alt: `Contributions${note}: ${num(data.totalContributions)} in the last year, current streak ${current.len} days, longest streak ${longest.len} days`, body: streak },
  { file: 'projects', w: FULL, h: 90, alt: 'Projects', body: projectsHeading },
  ...config.projects.map((p) => ({ file: `project-${slug(p.name)}`, w: HALF, h: 220, width: '49%', href: p.url, alt: `${p.name}: ${p.description} (${p.language})`, body: (t) => project(t, p) })),
  ...config.links.map((l) => ({ file: `link-${slug(l.name)}`, w: 300, h: 70, width: '23%', href: l.url, alt: l.name, body: (t) => link(t, l) })),
  { file: 'footer', w: FULL, h: 160, alt: 'git push origin main: Everything up-to-date', body: footer },
];

const outDir = new URL('cards/', root);
await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });
for (const c of cards) for (const [mode, t] of Object.entries(THEMES)) {
  const out = await svg(c.w, c.h, t, c.alt, c.body(t));
  await sharp(Buffer.from(out)).png().toBuffer(); // throws if the SVG is not valid XML/SVG
  await writeFile(new URL(`${c.file}-${mode}.svg`, outDir), out);
}

const picture = (c) => {
  const img = `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${c.file}-dark.svg"><img src="profile/cards/${c.file}-light.svg" width="${c.width ?? '100%'}" alt="${esc(c.alt)}"></picture>`;
  return c.href ? `<a href="${esc(c.href)}">${img}</a>` : img;
};
// group consecutive cards of the same width on one line
const lines = [];
for (const c of cards) {
  const last = lines.at(-1);
  if (c.width && last?.[0].width === c.width) last.push(c);
  else lines.push([c]);
}
await writeFile(new URL('README.md', repo), `<!-- Generated by profile/render.mjs from profile/config.json. Edit those, not this file. -->
${lines.map((g) => `<p align="center">\n${g.map(picture).join('\n')}\n</p>`).join('\n\n')}
`);
console.log(`Rendered ${cards.length * 2} cards${sample ? ' with sample data' : ''} and README.md.`);
