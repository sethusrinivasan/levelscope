/**
 * Rebuild Levelwise's editable SVG artwork and optimized PNG exports.
 * Requires Node.js, ImageMagick 7 with SVG support, fontconfig, and pnpm install.
 * All numbers are synthetic, not fetched market data or a user's holdings.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const exportsDir = join(here, 'exports');
const sourcesDir = join(here, 'sources');
const temporary = join(root, 'generated-artifacts/thumbnails');
for (const directory of [exportsDir, sourcesDir, temporary]) mkdirSync(directory, { recursive: true });
const require = createRequire(join(root, 'artifacts/levelwise/package.json'));
const fontDirectory = dirname(require.resolve('@expo-google-fonts/inter/package.json'));
const fontConfig = join(temporary, 'fonts.conf');
const escape = (value) => String(value).replace(/[&<>"']/g, (v) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[v]);
writeFileSync(fontConfig, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd"><fontconfig><include ignore_missing="yes">/etc/fonts/fonts.conf</include><dir>${escape(fontDirectory)}</dir></fontconfig>`);
const renderEnv = { ...process.env, FONTCONFIG_FILE: fontConfig };
const icon = execFileSync('magick', [
  join(root, 'artifacts/levelwise/assets/images/icon.png'), '-resize', '160x160',
  '-strip', '-define', 'png:compression-level=9', 'PNG:-',
]).toString('base64');
const C = { paper: '#F3EEE3', card: '#FBF8F1', teal: '#1F4E5A', ink: '#1B2230',
  muted: '#6E6A61', border: '#DDD4C2', green: '#2E7D6B', greenSoft: '#DCEBE3',
  red: '#B04A36', redSoft: '#F2DED6', gold: '#C8912E', paleGold: '#F4E6C8' };
const text = (x, y, content, size = 24, color = C.ink, weight = 400, extra = '') =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" font-weight="${weight}" ${extra}>${escape(content)}</text>`;
const rect = (x, y, w, h, fill, radius = 0, extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${radius}" fill="${fill}" ${extra}/>`;
const line = (x1, y1, x2, y2, color, width = 1, extra = '') =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}" ${extra}/>`;
function pill(x, y, width, label, dark = false) {
  return rect(x, y, width, 42, dark ? '#365F68' : '#E8E1D2', 21)
    + text(x + width / 2, y + 27, label, 17, dark ? C.paper : C.teal, 700, 'text-anchor="middle"');
}
function brand(square, dark) {
  const x = square ? 64 : 88, y = square ? 54 : 60, color = dark ? C.paper : C.teal;
  return `<image x="${x}" y="${y}" width="66" height="66" href="data:image/png;base64,${icon}" clip-path="url(#icon-clip)"/>`
    + text(x + 84, y + 45, 'Levelwise', 36, color, 700, 'letter-spacing="-1"')
    + `<circle cx="${x + 268}" cy="${y + 36}" r="4" fill="${C.gold}"/>`;
}
function footer(w, h, dark, note = 'Illustrative data • Not financial advice') {
  const pad = w === 1080 ? 64 : 88, color = dark ? '#D8E3DF' : C.muted;
  return line(pad, h - 75, w - pad, h - 75, dark ? '#567780' : C.border)
    + text(pad, h - 36, 'Data from Yahoo Finance', 18, color)
    + text(w - pad, h - 36, note, 17, color, 400, 'text-anchor="end"');
}
function graphCard(x, y, w, h) {
  const px = x + 30, right = x + w - 30, top = y + 102, bottom = y + h - 120;
  const py = (price) => bottom - (price - 118) / 18 * (bottom - top);
  let svg = rect(x, y, w, h, C.card, 24, `stroke="${C.border}"`)
    + text(px, y + 40, 'DAILY PRICE STUDY', 18, C.muted, 700, 'letter-spacing="2"')
    + pill(right - 88, y + 18, 88, 'NVDA');
  for (const p of [120, 124, 128, 132, 136]) svg += line(px, py(p), right, py(p), '#E4DCCB');
  for (const [price, color, label] of [[132, C.red, 'Resistance'], [122, C.green, 'Support']]) {
    svg += rect(px, py(price) - 12, right - px, 24, color === C.red ? C.redSoft : C.greenSoft, 3)
      + line(px, py(price), right, py(price), color, 1.5, 'stroke-dasharray="5 6"')
      + text(right - 10, py(price) - 20, `${label} ${price.toFixed(2)}`, 17, color, 700, 'text-anchor="end"');
  }
  const closes = [123, 124, 122.5, 123.3, 125.2, 124.2, 123.6, 125.1, 126.3, 127.3, 125.8, 126.6, 128.2, 129.5, 128.3, 129.3, 130.6, 129.6, 128.6, 127.3, 126.6, 127.1, 127.9, 127.1, 126.8, 127.6, 128.9, 129.4, 128.3, 128];
  const step = (right - px) / (closes.length + 1);
  closes.forEach((close, i) => {
    const open = i ? closes[i - 1] : 122.5, cx = px + (i + 1) * step;
    const color = close >= open ? C.green : C.red;
    svg += line(cx, py(Math.max(open, close) + .7), cx, py(Math.min(open, close) - .6), color, 1.6)
      + rect(cx - step * .27, Math.min(py(open), py(close)), step * .54,
        Math.max(3, Math.abs(py(open) - py(close))), color, 1);
  });
  svg += line(px, py(128), right, py(128), C.teal, 1, 'stroke-dasharray="3 4"');
  const tileW = (w - 76) / 2;
  for (const [offset, label, value, color, soft] of [
    [0, 'SUPPORT', '122.00', C.green, C.greenSoft],
    [tileW + 16, 'RESISTANCE', '132.00', C.red, C.redSoft],
  ]) {
    svg += rect(px + offset, y + h - 88, tileW, 65, soft, 10)
      + text(px + offset + 15, y + h - 62, label, 14, color, 700, 'letter-spacing="1"')
      + text(px + offset + tileW - 15, y + h - 39, value, 26, C.ink, 700, 'text-anchor="end"');
  }
  return svg;
}
function evidenceCard(x, y, w, h) {
  const split = w / h > 1.7, px = x + 32, methodsX = split ? x + w * .49 : px;
  const methodsTop = split ? y + 100 : y + 261;
  let svg = rect(x, y, w, h, C.card, 24)
    + text(px, y + 43, 'A LEVEL, EXPLAINED', 18, C.muted, 700, 'letter-spacing="2"')
    + text(px, y + 127, '122.00', split ? 64 : 74, C.teal, 700, 'letter-spacing="-2"')
    + text(px, y + 160, 'USD • Illustrative support', 18, C.muted)
    + pill(px, y + 182, 182, 'Weight 3 / 4');
  [0, 1, 2, 3].forEach((n) => {
    svg += rect(px + 200 + n * 22, y + 195, 14, 14, n < 3 ? C.green : C.border, 3);
  });
  if (!split) svg += line(px, y + 245, x + w - 32, y + 245, C.border);
  const rows = [['Swing extreme', '121.90'], ['Floor pivot', '122.00'], ['Moving average', '122.10']];
  rows.forEach(([name, price], i) => {
    const yy = methodsTop + i * 53;
    svg += `<circle cx="${methodsX + 5}" cy="${yy + 9}" r="4" fill="${C.green}"/>`
      + text(methodsX + 22, yy + 17, name, 20, C.ink, 400)
      + text(x + w - 32, yy + 17, price, 20, C.ink, 700, 'text-anchor="end"');
  });
  svg += text(px, y + h - 64, '3 supporting method families', 19, C.teal, 700)
    + text(px, y + h - 30, 'Weight counts methods, not certainty.', 18, C.muted);
  return svg;
}
function portfolioCard(x, y, w, h) {
  const px = x + 30, right = x + w - 30;
  let svg = rect(x, y, w, h, C.card, 24, `stroke="${C.border}"`)
    + text(px, y + 40, 'EXAMPLE PORTFOLIO / USD', 18, C.muted, 700, 'letter-spacing="1.7"')
    + text(px, y + 83, 'Current value', 20, C.muted)
    + text(px - 2, y + 148, '7,160.00', 66, C.teal, 700, 'letter-spacing="-2"')
    + text(right, y + 106, '+360.00', 28, C.green, 700, 'text-anchor="end"')
    + text(right, y + 144, '+5.29%', 25, C.green, 700, 'text-anchor="end"')
    + text(px, y + 191, 'Invested 6,800.00', 22, C.ink)
    + text(right, y + 191, 'Unrealized P/L', 18, C.muted, 400, 'text-anchor="end"')
    + line(px, y + 214, right, y + 214, C.border);
  const rows = [['NVDA', '10 shares', '1,280.00', '+80.00', C.green],
    ['MSFT', '5 shares', '1,960.00', '−40.00', C.red],
    ['AMZN', '20 shares', '3,920.00', '+320.00', C.green]];
  rows.forEach(([ticker, shares, value, change, color], i) => {
    const yy = y + 254 + i * 66;
    svg += rect(px, yy - 15, 6, 40, color, 3)
      + text(px + 20, yy, ticker, 24, C.ink, 700)
      + text(px + 20, yy + 23, shares, 16, C.muted)
      + text(x + w * .64, yy + 4, value, 23, C.ink, 700, 'text-anchor="end"')
      + text(right, yy + 4, change, 23, color, 700, 'text-anchor="end"');
  });
  svg += text(px, y + h - 26, 'Illustrative holdings • Unrealized gains and losses', 16, C.muted);
  return svg;
}
const concepts = [
  { id: '01-overview', name: 'A clearer view of every stock', dark: false,
    eyebrow: 'STOCK ANALYSIS, MADE READABLE', headline: ['Know your', 'price levels.'],
    landscape: ['Daily charts. Support and resistance.', 'The math behind the calculations.'],
    square: 'Daily charts. Price levels. Explainable math.', card: graphCard },
  { id: '02-level-weights', name: 'Price levels with evidence', dark: true,
    eyebrow: 'SUPPORT / RESISTANCE / WEIGHT', headline: ['Price levels.', 'With evidence.'],
    landscape: ['Inspect the methods behind a level.', 'Understand its weight, not just its price.'],
    square: 'Inspect the methods behind each level.', card: evidenceCard },
  { id: '03-portfolio', name: 'Your watchlist and your positions', dark: false,
    eyebrow: 'WATCHLIST + PORTFOLIO', headline: ['Your watchlist.', 'Your positions.'],
    landscape: ['Track shares, cost and unrealized P/L.', 'Import or export your portfolio as CSV.'],
    square: 'Track holdings. Import and export as CSV.', card: portfolioCard },
];
function artwork(concept, square) {
  const w = square ? 1080 : 1600, h = square ? 1080 : 900, x = square ? 64 : 88;
  const { dark } = concept, main = dark ? C.paper : C.ink, sub = dark ? '#D8E3DF' : C.muted;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-labelledby="title desc">
<title id="title">Levelwise — ${escape(concept.name)}</title>
<desc id="desc">Promotional illustration, not an app screenshot. All displayed charts, prices and holdings are synthetic examples. Data in the app is from Yahoo Finance and may be delayed. Not financial advice.</desc>
<defs><clipPath id="icon-clip"><rect x="${x}" y="${square ? 54 : 60}" width="66" height="66" rx="16"/></clipPath></defs>
<g font-family="Inter, Arial, sans-serif">`
    + rect(0, 0, w, h, dark ? C.teal : C.paper)
    + rect(w - 16, 0, 16, h, C.gold)
    + brand(square, dark);
  if (!square) svg += pill(1312, 76, 200, 'iPhone + Android', dark);
  const eyebrowY = square ? 185 : 230, titleY = square ? 274 : 331, size = square ? 73 : 77;
  svg += text(x, eyebrowY, concept.eyebrow, square ? 18 : 17, dark ? '#E6C78C' : C.teal, 700, 'letter-spacing="2"')
    + text(x - 3, titleY, concept.headline[0], size, main, 700, 'letter-spacing="-3"')
    + text(x - 3, titleY + (square ? 84 : 91), concept.headline[1], size, dark ? '#E6C78C' : C.teal, 700, 'letter-spacing="-3"');
  if (square) {
    svg += text(x, 413, concept.square, 25, sub)
      + concept.card(64, 458, 952, concept.id === '01-overview' ? 478 : 474)
      + footer(w, h, dark);
  } else {
    concept.landscape.forEach((content, i) => { svg += text(x, 486 + i * 38, content, 25, sub); });
    if (concept.id === '01-overview') svg += pill(x, 628, 168, 'Daily charts') + pill(x + 181, 628, 166, 'Price levels') + pill(x + 360, 628, 198, 'Explainable math');
    if (concept.id === '02-level-weights') {
      svg += text(x, 643, 'Swing • Pivot • Fibonacci • EMA', 24, C.paper, 700)
        + text(x, 680, 'Each method family contributes at most 1.', 21, '#D8E3DF');
    }
    if (concept.id === '03-portfolio') {
      svg += pill(x, 625, 168, 'Import CSV') + pill(x + 182, 625, 168, 'Export CSV')
        + text(x, 710, 'NVDA   MSFT   AMZN   PLTR   GOOG   HOOD', 19, C.teal, 700);
    }
    svg += concept.card(808, 205, 704, 542) + footer(w, h, dark);
  }
  return svg + '</g></svg>\n';
}
const manifest = { brand: 'Levelwise', data: 'Synthetic illustrations; no real quotes or personal holdings',
  font: 'Inter (installed app dependency; editable SVGs use system fallback if absent)', images: [] };
for (const concept of concepts) {
  for (const square of [false, true]) {
    const variant = square ? 'square' : 'landscape', id = `${concept.id}-${variant}`;
    const source = `sources/${id}.svg`, output = `exports/${id}.png`;
    writeFileSync(join(here, source), artwork(concept, square));
    execFileSync('magick', [join(here, source), '-background', C.paper, '-alpha', 'remove',
      '-strip', '-define', 'png:color-type=2', '-define', 'png:compression-level=9',
      join(here, output)], { env: renderEnv, stdio: ['ignore', 'pipe', 'pipe'] });
    const bytes = readFileSync(join(here, output));
    manifest.images.push({ id, title: concept.name, variant, width: square ? 1080 : 1600,
      height: square ? 1080 : 900, source, output, bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex') });
  }
}
writeFileSync(join(here, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
// A self-contained, printable review gallery; finished PNGs can be downloaded individually.
const galleryItems = manifest.images.map((image) => {
  const uri = `data:image/png;base64,${readFileSync(join(here, image.output)).toString('base64')}`;
  return `<figure><img src="${uri}" width="${image.width}" height="${image.height}" alt="${escape(image.title)} — ${image.variant}"><figcaption><strong>${escape(image.title)}</strong><span>${image.width} × ${image.height} · ${image.variant}</span><a download="levelwise-${image.id}.png" href="#">Download PNG</a></figcaption></figure>`;
}).join('\n');
writeFileSync(join(here, 'gallery.html'), `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Levelwise — thumbnail collection</title><style>*{box-sizing:border-box}body{margin:0;padding:40px 5vw;background:#F3EEE3;color:#1B2230;font:16px/1.5 system-ui,sans-serif}header{max-width:1100px;margin:0 auto 30px}h1{font-size:36px;color:#1F4E5A;margin:0}p{max-width:75ch}main{max-width:1600px;margin:auto;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px}figure{margin:0;background:#FBF8F1;border:1px solid #DDD4C2;border-radius:16px;overflow:hidden}img{display:block;width:100%;height:auto}figcaption{display:flex;gap:6px;flex-direction:column;padding:20px}span{color:#6E6A61}a{color:#1F4E5A;font-weight:600}@media(max-width:750px){main{grid-template-columns:1fr}body{padding:24px 16px}}@media print{a{display:none}figure{break-inside:avoid}}</style><header><h1>Levelwise / thumbnail collection</h1><p>Three concepts, each composed for landscape and square. These are promotional illustrations, not screenshots. All figures are synthetic examples, not personal holdings or current market data. The app uses Yahoo Finance data, which may be delayed. Not financial advice.</p><noscript><p>To save an image without JavaScript, open its image menu and select Save image.</p></noscript></header><main>${galleryItems}</main><script>for(const link of document.querySelectorAll('a[download]'))link.href=link.closest('figure').querySelector('img').src;</script></html>\n`);
// Keep the compact contact sheet suitable for a quick visual review.
const sheet = join(here, 'contact-sheet.png');
const miniatures = manifest.images.map((image) => {
  const output = join(temporary, `${image.id}.png`);
  execFileSync('magick', [join(here, image.output), '-resize', '480x480', '-background', C.paper,
    '-gravity', 'center', '-extent', '500x510', output], { env: renderEnv });
  return output;
});
execFileSync('magick', ['montage', ...miniatures, '-tile', '2x3', '-geometry', '+0+0',
  '-background', C.paper, '-strip', sheet], { env: renderEnv });
for (const image of manifest.images) {
  if (!existsSync(join(here, image.output))) throw new Error(`Missing ${image.output}`);
}
console.log(`Created ${manifest.images.length} PNGs, editable SVGs, gallery and contact sheet.`);
