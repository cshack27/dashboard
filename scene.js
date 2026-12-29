// A living version of the dashboard picture: the sun and moon follow the real
// time of day, the sky follows the real weather, and a few things move.
//
// Preview any moment by adding this to the page address:  ?time=17:30&weather=snow
// (weather can be clear, partly cloudy, cloudy, light rain, heavy rain, snow, fog or storm)

// ---- Easy things to change ----
const SUN = '#e9a15b';
const MOON = '#f3ead6';
const BIRDS_EVERY = [45, 100];   // seconds between flocks, shortest and longest
const BREEZE_EVERY = 14;         // seconds between gusts in the trees
const FRAMES = 10;               // drawings per second

// Sky top, sky middle, sky bottom, far ridge, mountain, snow, hills, trees, water
const THEMES = {
  Forest: ['#33595a','#7fa08c','#efc08a','#5d8583','#3b5f63','#f3ead6','#2b5145','#10241c','#5d8a83'],
  Autumn: ['#7a4a48','#d0805a','#f6cf93','#a8695a','#6b4247','#fbe9cb','#a34a2b','#3a2023','#c98560'],
  Dusk:   ['#2f3563','#7a6396','#f0a59a','#5b5a8c','#3c4070','#f4e3ea','#30365f','#141730','#7b6d9f'],
  Slate:  ['#4d6b86','#8fb1c4','#dfe6e4','#7591a8','#4a6078','#ffffff','#3a5262','#1b2733','#7fa3b8']
};

// ---- Setup ----
const W = 92, H = 164;           // the picture is only this many squares, scaled up
const frame = document.getElementById('pic');
const canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
canvas.style.cssText = 'position:absolute;inset:0';
canvas.setAttribute('role', 'img');
frame.style.position = 'relative';
const saved = key => { try { return JSON.parse(localStorage.getItem('dash.' + key)); } catch { return null; } };
const preview = new URLSearchParams(location.search);
const still = matchMedia('(prefers-reduced-motion: reduce)');

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * clamp(t)).toString(16).padStart(2, '0')).join(''); };
const dots = seed => { for (let i = 0; i < 9; i++) seed = (seed + 77) * 16807 % 2147483647; return () => (seed = seed * 16807 % 2147483647) / 2147483647; }; // the same "random" numbers every time
const layer = () => Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d');
const px = (g, x, y, w, h, color) => { g.fillStyle = color; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); };

// ---- What time is it, and where is the sun? ----
function clock() {
  const now = new Date(), asked = /^(\d{1,2}):?(\d{2})?$/.exec(preview.get('time') || '');
  const minute = asked ? asked[1] * 60 + +(asked[2] || 0) : now.getHours() * 60 + now.getMinutes();
  const { lat = 47.2529, lon = -122.4443 } = saved('cfg') || {};
  const day = Math.floor((now - new Date(now.getFullYear(), 0, 0)) / 864e5), rad = Math.PI / 180;
  const tilt = -23.44 * Math.cos(2 * Math.PI / 365 * (day + 10)) * rad;
  const b = 2 * Math.PI / 364 * (day - 81), wobble = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const noon = 720 - 4 * lon - wobble - now.getTimezoneOffset();
  const half = Math.acos(clamp((Math.cos(90.833 * rad) - Math.sin(lat * rad) * Math.sin(tilt)) / (Math.cos(lat * rad) * Math.cos(tilt)), -1, 1)) / rad * 4;
  const rise = noon - half, set = noon + half, up = minute >= rise && minute <= set;
  const past = up ? (minute - rise) / (set - rise) : ((minute - set + 1440) % 1440) / (1440 - set + rise);
  return {
    minute, up,
    x: 7 + past * 78, y: 82 - Math.sin(past * Math.PI) * 62,          // an arc from left to right
    dark: up ? 0 : clamp(Math.min(Math.abs(minute - set), Math.abs(minute - rise), 1440 - Math.abs(minute - set), 1440 - Math.abs(minute - rise)) / 50),
    gold: clamp(1 - Math.min(Math.abs(minute - rise), Math.abs(minute - set)) / 75)
  };
}

// ---- What is the weather? Read from the words already on the page ----
function weather() {
  let now = document.getElementById('sky')?.textContent || '';
  if (/weather/i.test(now)) now = saved('sky') || '';
  else if (now && now !== saved('sky')) localStorage.setItem('dash.sky', JSON.stringify(now));
  const text = (preview.get('weather') || now).toLowerCase();
  const maybe = /chance/.test(text), has = words => !maybe && words.test(text);
  const w = { text, storm: has(/thunder|storm/), snow: has(/snow|flurr|sleet/), fog: has(/fog|haze|mist|smoke/), clouds: 1 };
  w.rain = !w.snow && (w.storm || has(/rain|drizzle|shower/));
  w.amount = /heavy/.test(text) || w.storm ? 90 : /light|drizzle/.test(text) ? 28 : 55;
  if (/partly/.test(text)) w.clouds = 4;
  else if (/mostly (clear|sunny)/.test(text)) w.clouds = 2;
  else if (/clear|sunny/.test(text)) w.clouds = 0;
  else if (/cloudy|overcast/.test(text) || maybe || w.rain || w.snow) w.clouds = 11;
  w.grey = w.clouds > 10 || w.fog;
  return w;
}

// ---- Parts that hold still, redrawn once a minute ----
const sky = layer(), land = layer();
let color, trees = [];
function paint(t, w) {
  const c = (THEMES[saved('cfg')?.theme] || THEMES.Forest).map((v, i) => {
    if (i === 1) v = mix(v, '#d9796a', t.gold * .4);
    if (i === 2) v = mix(v, '#f2a65a', t.gold * .6);
    if (w.grey) v = mix(v, i < 3 ? '#8d9aa0' : '#6d7c82', i < 3 ? .62 : .22);
    return mix(v, '#0a1026', t.dark * [.82, .78, .7, .62, .6, .45, .62, .5, .6][i]);
  });
  const [top, middle, bottom, far, rock, snow, hill, tree, water] = c;
  color = { snow, hill, tree, water, glow: bottom, cloud: mix(w.grey ? '#c3cbcd' : '#fbf3e4', '#0a1026', t.dark * .68), dimCloud: mix(w.storm ? '#59646c' : '#9aa6aa', '#0a1026', t.dark * .68) };

  for (let y = 0; y < 100; y++) for (let x = 0; x < W; x++) {          // dotted sky, like old game art
    const v = y / 84 * 6, step = Math.floor(v) + ((v % 1) > [.2, .7, .95, .45][x % 2 + y % 2 * 2] ? 1 : 0), s = Math.min(step, 6) / 6;
    px(sky, x, y, 1, 1, s < .5 ? mix(top, middle, s * 2) : mix(middle, bottom, s * 2 - 1));
  }
  let r = dots(7);
  if (t.dark > .4 && !w.grey) for (let i = 0; i < 40; i++) px(sky, r() * W, r() * 58, 1, 1, mix(top, '#f3ead6', t.dark * (.4 + r() * .5)));

  land.clearRect(0, 0, W, H);
  const ridge = (base, tall, f, p, fill, to) => { for (let x = 0; x < W; x++) { const y = Math.round(base + Math.sin(x * f + p) * tall + Math.sin(x * f * 2.7 + p) * tall * .4); px(land, x, y, 1, to - y, fill); } };
  r = dots(11);
  ridge(76, 4, .09, 1, far, 110);
  for (let x = 0; x < W; x++) {                                         // the mountain
    const d = Math.abs(x - 38), y = Math.round(40 + (d < 6 ? d * .25 : 1.5 + (d - 6) * 1.02) + r() * 1.6);
    if (y >= 106) continue;
    px(land, x, y, 1, 106 - y, rock);
    const line = Math.round(y + Math.max(0, (w.snow ? 34 : 24) - d * .62) + x * 5 % 7);
    if (line > y) px(land, x, y, 1, Math.min(line, 100) - y, snow);
    if (x > 38) for (let k = y + 2; k < line; k++) if ((x + k) % 3 === 0) px(land, x, k, 1, 1, far);
  }
  ridge(98, 3, .12, 2, hill, 122);
  px(land, 0, 118, W, 46, water);

  r = dots(23); trees = [];                                             // position, base, height, color
  for (let x = 0; x < W; x += 4) trees.push([Math.round(x + r() * 3), 121, Math.round(9 + r() * 9), hill]);
  for (let x = -1; x < W; x += 5) if (x < 30 || x > 68) trees.push([x, Math.round(124 + r() * 3), Math.round(16 + r() * 12), tree]);
  trees.push([9, 160, 58, tree], [22, 163, 40, tree], [84, 162, 50, tree], [72, 164, 28, tree]);
  canvas.setAttribute('aria-label', `Pixel drawing of a snowy mountain and lake, ${t.up ? 'day' : 'night'}${w.text ? ', ' + w.text : ''}`);
}

// ---- Parts that move, redrawn every frame ----
const cloudShapes = Array.from({ length: 14 }, (_, i) => { const r = dots(i * 97 + 5); return { x: (i * 41) % 130, y: 5 + r() * 34, w: 16 + r() * 16, speed: .25 + r() * .35 }; });
const specks = Array.from({ length: 90 }, (_, i) => { const r = dots(i * 53 + 9); return { x: r() * W, y: r() * H, speed: .8 + r() * .5 }; });
let flock = null, nextFlock = 6, nextFlash = 8, flash = 0;

function draw(g, s, t, w) {                                              // s = seconds since the page opened
  g.drawImage(sky.canvas, 0, 0);

  if (!w.grey) {                                                         // sun or moon
    const body = t.up ? mix(SUN, '#f06b45', t.gold * .45) : MOON;
    for (let y = -6; y <= 6; y++) for (let x = -6; x <= 6; x++) if (x * x + y * y < 38) px(g, t.x + x, t.y + y, 1, 1, body);
    if (!t.up) for (const [x, y] of [[-2, -2], [-1, -2], [2, 1], [-1, 3]]) px(g, t.x + x, t.y + y, 1, 1, '#cfc6b4');
  }
  for (const [i, c] of cloudShapes.slice(0, w.clouds).entries()) {       // clouds
    const wide = w.grey ? c.w * 1.6 : c.w, x = (c.x + s * c.speed) % (W + 60) - 45, fill = w.grey && i % 2 ? color.dimCloud : color.cloud;
    px(g, x, c.y, wide, 2, fill); px(g, x + wide * .2, c.y - 2, wide * .5, 2, fill);
    if (w.grey) px(g, x + wide * .1, c.y + 2, wide * .7, 2, fill);
  }
  if (w.storm && !still.matches) {                                       // one soft flash now and then
    if (s > nextFlash) { flash = 1; nextFlash = s + 18 + Math.random() * 25; }
    if (flash > .05) {
      g.fillStyle = `rgba(230,235,255,${flash * .25})`; g.fillRect(0, 0, W, 100);
      if (flash > .5) { let x = 66; for (let y = 34; y < 82; y += 4) { px(g, x, y, 1, 4, '#fff6d8'); x += (y / 4 | 0) % 2 ? 3 : -2; } }
      flash *= .8;
    }
  }

  if (flock) {                                                           // birds
    const x = flock.from + (s - flock.start) * 8 * flock.way;
    flock.birds.forEach(([bx, by], i) => {
      const X = x - bx * flock.way, Y = flock.y + by + Math.sin(s * 1.3 + i), wing = Math.floor(s * 4 + i) % 2 ? -1 : 1;
      px(g, X, Y, 1, 1, color.tree); px(g, X - 1, Y, 1, 1, color.tree); px(g, X + 1, Y, 1, 1, color.tree);
      px(g, X - 2, Y + wing, 1, 1, color.tree); px(g, X + 2, Y + wing, 1, 1, color.tree);
    });
    if (x < -30 || x > W + 30) { flock = null; nextFlock = s + BIRDS_EVERY[0] + Math.random() * (BIRDS_EVERY[1] - BIRDS_EVERY[0]); }
  } else if (s > nextFlock && t.dark < .5 && !w.storm && w.amount < 90 && !still.matches) {
    const way = Math.random() < .5 ? 1 : -1;
    flock = { start: s, way, from: way > 0 ? -5 : W + 5, y: 14 + Math.random() * 18, birds: [[0, 0], [6, -3], [7, 4], [13, -5], [14, 7]].slice(0, 3 + Math.random() * 3 | 0) };
  }

  g.drawImage(land.canvas, 0, 0);

  const r = dots(31), light = t.up ? mix(SUN, '#ffffff', .35) : MOON;    // light on the water
  for (let i = 0; i < 46; i++) { const y = 120 + r() * 40, x = r() * W + Math.sin(s * .6 + i) * 1.5; px(g, x, y, 3 + r() * 8, 1, r() < .4 ? color.glow : color.hill); }
  if (!w.grey) for (let y = 120; y < 152; y += 2) px(g, t.x - 3 + Math.sin(s * 1.1 + y) * 2, y, 6 - (y - 120) / 8, 1, light);

  const gust = Math.max(0, Math.sin(s / BREEZE_EVERY * Math.PI * 2)) ** 3 * (w.storm ? 1.8 : 1);
  for (const [x, base, tall, fill] of trees) {                           // trees bend more near the top
    const lean = (gust * (1 + Math.sin(s * 2 - x * .06) * .6)) * tall / 24;
    for (let i = 0; i < tall; i++) { const half = Math.round(i % 5 * .55 + i * .2), bend = lean * ((tall - i) / tall) ** 1.6; px(g, Math.round(x + bend) - half, base - tall + i, half * 2 + 1, 1, fill); }
    px(g, x, base, 1, 3, fill);
  }
  for (let x = 0; x < W; x++) { const y = Math.round(153 + Math.sin(x * .08 + 4) * 3 + Math.sin(x * .216 + 4) * 1.2); px(g, x, y, 1, H - y, w.snow ? mix(color.snow, color.tree, .25) : color.tree); }

  if (w.fog) for (let band = 0; band < 4; band++) {                       // drifting fog
    const y = 62 + band * 21 + Math.sin(s * .2 + band) * 2;
    for (let k = 0; k < 13; k++) { g.fillStyle = color.cloud; g.globalAlpha = .42 * (1 - Math.abs(k - 6) / 7); g.fillRect(0, Math.round(y + k), W, 1); }
    g.globalAlpha = 1;
  }
  if (w.rain || w.snow) for (const p of specks.slice(0, w.amount)) {      // rain or snow
    if (w.snow) px(g, (p.x + Math.sin(s * .8 + p.y) * 3 + W) % W, (p.y + s * 9 * p.speed) % H, 1, 1, mix('#ffffff', '#8a94b0', t.dark * .4));
    else { g.globalAlpha = .6; px(g, (p.x - s * 14 * p.speed % W + W) % W, (p.y + s * 95 * p.speed) % H, 1, 4, mix('#dbe8ec', '#7d8cab', t.dark * .5)); g.globalAlpha = 1; }
  }
}

// ---- Keep it running ----
const g = canvas.getContext('2d'), began = performance.now();
let last = 0, painted = '', t, w;
function loop(now) {
  requestAnimationFrame(loop);                                            // pauses by itself when the tab is hidden
  if (now - last < (still.matches ? 5000 : 1000 / FRAMES) - 4 && last) return;
  last = now;
  if (saved('pic')) return canvas.remove();                               // you chose your own photo
  if (!canvas.isConnected) frame.append(canvas);
  t = clock(); w = weather();
  const key = [t.minute, w.text, saved('cfg')?.theme].join();
  if (key !== painted) { painted = key; paint(t, w); }
  draw(g, still.matches ? 1 : (now - began) / 1000, t, w);
}
requestAnimationFrame(loop);
