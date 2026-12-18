/* =========================================================
   barista.js — ミニチュアバリスタが1杯を作るアニメーション
   customs.json の各ドリンク（hot / フラペチーノ / color / customs）から
   その場で工程を組み立てて Canvas に描く。動画ファイルは使わない。
   ・index.html から BaristaShow.setItem(item, model(item)) で現在のドリンクを受け取る
   ・#bsOpen ボタンで再生画面を開く
   ========================================================= */
(() => {
'use strict';
const PI = Math.PI, TAU = PI * 2;
const cl = x => x < 0 ? 0 : x > 1 ? 1 : x;
const ease = x => { x = cl(x); return x * x * (3 - 2 * x); };
const seg = (t, a, b) => ease((t - a) / (b - a));
const lerp = (a, b, t) => a + (b - a) * t;
const hx = h => { h = String(h || '#000').trim().replace(/^#/, ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) || 0); };
const mixc = (a, b, t) => { t = cl(t); const A = hx(a), B = hx(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
const rgba = (h, a) => { const [r, g, b] = hx(h); return `rgba(${r},${g},${b},${a})`; };

/* ---------- 固定パレット（画風ルール） ---------- */
const K = {
  bg: '#2B1B14', glass: '#CFE4EC', hl: '#FFFFFF', ice: '#DCE8EC',
  whip: '#FFFDF7', whips: '#E6DDD0', milk: '#F7F1E5',
  hat: '#FFFFFF', skin: '#D9A782', uni: '#4A352A', uni2: '#2E2018', hair: '#2E1A12',
  bucket: '#8FBCD0', bucket2: '#6FA0B6', wood: '#A8713F', wood2: '#8A5A32',
  metal: '#9AA3AD', gold: '#B8862F', gold2: '#8C6421', rope: '#C9A66B',
  esp: '#3A1D10', honey: '#F2B632', star: '#FFD84D'
};

/* ---------- レシピ（ドリンクデータ → 工程） ---------- */
const VERB = {
  ice: '氷を入れる', shot: 'エスプレッソを入れる', teabag: '紅茶を入れる', matcha: '抹茶を入れる',
  coffee: 'コーヒーを注ぐ', milk: 'ミルクを注ぐ', syrup: 'シロップを入れる', whip: 'ホイップをのせる',
  drizzle: 'ソースをかける', chips: 'チップをのせる', powder: 'パウダーをふる', honey: 'はちみつをかける', spark: '仕上げ'
};
function recipe(it, m) {
  const name = String(it.drink || '');
  const labels = (it.customs || []).map(c => String(c.label || ''));
  const P = m.P, hot = m.hot, frap = m.frap;
  const cup = hot ? 'mug' : frap ? 'frap' : 'glass';
  const steps = [];
  // ① 滑車：最初の材料
  let first;
  if (!hot && (frap || m.ice > 0)) first = 'ice';
  else if (!hot) first = /ラテ|モカ|マキアート/.test(name) ? 'shot' : P.fl === 'tea' ? 'teabag' : P.fl === 'matcha' ? 'matcha' : 'coffee';
  else if (P.fl === 'tea' || /ティー|紅茶|チャイ|ほうじ茶/.test(name) && P.fl !== 'matcha') first = 'teabag';
  else if (P.fl === 'matcha') first = 'matcha';
  else if (/ドリップ|アメリカーノ|コーヒー/.test(name) && !/ラテ|モカ|マキアート/.test(name)) first = 'coffee';
  else first = 'shot';
  steps.push({ k: first, who: 1, label: VERB[first], base: true });
  // ② バケツ：ミルク
  const milkFx = m.fx.find(f => f.k === 'milk');
  const milky = /ラテ|ミルク|フラペチーノ|マキアート|モカ|クリーム/.test(name) || labels.some(l => /ミルク/.test(l)) || !!milkFx;
  if (milky) steps.push({ k: 'milk', who: 2, label: milkFx ? milkFx.label : VERB.milk, c: milkFx ? milkFx.c : K.milk, base: !milkFx, fxi: milkFx && milkFx.i });
  // ③ フラペチーノはもともとホイップ
  if (m.whipBase) steps.push({ k: 'whip', who: 3, label: VERB.whip, base: true, more: false });
  // カスタム（customs の順）
  for (const f of m.fx) {
    if (f.k === 'milk') continue;
    if (f.k === 'iceLess' || f.k === 'iceMore') { if (steps[0].k === 'ice') steps[0].label = `${VERB.ice}（${f.label}）`; continue; }
    if (f.k === 'spark' && /ミルク/.test(f.label)) {
      const ms = steps.find(s => s.k === 'milk');
      if (ms) { if (ms.base) { ms.label = f.label; ms.base = false; ms.fxi = f.i; } }
      else steps.splice(1, 0, { k: 'milk', who: 2, label: f.label, c: K.milk, fxi: f.i });
      continue;
    }
    const s = { i: f.i, label: f.label, fxi: f.i };
    switch (f.k) {
      case 'whip': if (m.whipBase || steps.some(x => x.k === 'whip')) Object.assign(s, { k: 'whipMore', who: 3 }); else Object.assign(s, { k: 'whip', who: 3, more: !!f.more }); break;
      case 'shot': Object.assign(s, { k: 'shot', who: 1 }); break;
      case 'syrup': Object.assign(s, { k: 'syrup', who: 2, c: f.c }); break;
      case 'drizzle': Object.assign(s, { k: 'drizzle', who: 4, c: f.c, thick: !!f.thick }); break;
      case 'chips': Object.assign(s, { k: 'chips', who: 4 }); break;
      case 'powder': Object.assign(s, { k: 'powder', who: 4, c: f.c }); break;
      case 'honey': Object.assign(s, { k: 'honey', who: 4, c: K.honey }); break;
      default: Object.assign(s, { k: 'spark', who: 4 });
    }
    steps.push(s);
  }
  // 重大3：ホイップの工程はトッピング（ソース・チップ等）より前に並べる
  const TOP = new Set(['drizzle', 'honey', 'chips', 'powder', 'spark']);
  const firstTop = steps.findIndex(x => TOP.has(x.k));
  if (firstTop >= 0) {
    const whips = steps.filter((x, i) => i > firstTop && (x.k === 'whip' || x.k === 'whipMore'));
    if (whips.length) { const rest = steps.filter(x => !whips.includes(x)); rest.splice(firstTop, 0, ...whips); steps.length = 0; steps.push(...rest); }
  }
  // 色の初期値（中8）
  steps.forEach(x => { if ((x.k === 'syrup' || x.k === 'drizzle' || x.k === 'powder') && !x.c) x.c = x.k === 'powder' ? '#9a4f22' : x.k === 'syrup' ? '#ffd27a' : '#7a4a2c'; });
  return {
    it, cup, hot, frap, P, steps, hasWhip: m.whip > 0,
    whipBig: m.whip >= 2,
    ice: cup === 'glass' ? Math.max(0, m.ice) : 0,
    seed: String(it.id || it.title || 'x')
  };
}

/* ---------- 時間割 ---------- */
const DUR = { ice: 2.0, shot: 2.0, teabag: 2.2, matcha: 2.0, coffee: 2.0, milk: 2.6, syrup: 1.8, whip: 2.2, whipMore: 1.6, drizzle: 2.0, chips: 1.8, powder: 1.8, honey: 1.8, spark: 1.4 };
const INTRO = .6, OUTRO = 1.6;
function timeline(R) {
  let t = INTRO;
  const tl = R.steps.map(s => { const d = DUR[s.k] || 1.8; const o = { ...s, t0: t, t1: t + d }; t += d; return o; });
  return { tl, total: t + OUTRO };
}
const prog = (st, t) => st ? cl((t - st.t0) / (st.t1 - st.t0)) : 0;

/* ---------- 乱数 ---------- */
function rng(seed) { let h = 2166136261; for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h += 0x6D2B79F5; let t = h; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

/* ---------- 器の形（論理座標 800×800） ---------- */
function geom(cup) {
  if (cup === 'mug') return { cx: 400, gt: 420, gb: 720, w0: 150, w1: 138, surf: 452, handle: true };
  if (cup === 'frap') return { cx: 400, gt: 330, gb: 720, w0: 128, w1: 98, surf: 360 };
  return { cx: 400, gt: 318, gb: 720, w0: 118, w1: 104, surf: 372 };
}
const halfW = (G, y) => G.w0 - (y - G.gt) / (G.gb - G.gt) * (G.w0 - G.w1);

/* ---------- 描画の小道具 ---------- */
let X; // 2D context
const fill = c => { X.fillStyle = c; X.fill(); };
function circle(x, y, r, c) { if (r <= 0) return; X.beginPath(); X.arc(x, y, r, 0, TAU); fill(c); }
function ell(x, y, rx, ry, c) { if (rx <= 0 || ry <= 0) return; X.beginPath(); X.ellipse(x, y, rx, ry, 0, 0, TAU); fill(c); }
function rr(x, y, w, h, r, c) { X.beginPath(); X.roundRect ? X.roundRect(x, y, w, h, r) : X.rect(x, y, w, h); fill(c); }
function poly(pts, c) { X.beginPath(); pts.forEach((p, i) => i ? X.lineTo(p[0], p[1]) : X.moveTo(p[0], p[1])); X.closePath(); fill(c); }
function line(pts, c, w, a = 1) { X.beginPath(); pts.forEach((p, i) => i ? X.lineTo(p[0], p[1]) : X.moveTo(p[0], p[1])); X.strokeStyle = a < 1 ? rgba(c, a) : c; X.lineWidth = w; X.lineCap = 'round'; X.lineJoin = 'round'; X.stroke(); }
function quad(a, c1, b, col, w) { X.beginPath(); X.moveTo(a[0], a[1]); X.quadraticCurveTo(c1[0], c1[1], b[0], b[1]); X.strokeStyle = col; X.lineWidth = w; X.lineCap = 'round'; X.stroke(); }
function drop(x, y, s, c, ang = 0) { X.save(); X.translate(x, y); X.rotate(ang); X.beginPath(); X.moveTo(0, -s * 1.6); X.bezierCurveTo(s * 1.1, -s * .2, s, s, 0, s); X.bezierCurveTo(-s, s, -s * 1.1, -s * .2, 0, -s * 1.6); fill(c); X.restore(); }
function star(x, y, s, c) { X.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? s * .3 : s, a = i * PI / 4 - PI / 2; X.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } X.closePath(); fill(c); }

function cube(x, y, s, rot, a = 1) {
  X.save(); X.translate(x, y); X.rotate(rot);
  const p = []; for (let i = 0; i < 6; i++) p.push([Math.cos(PI / 6 + i * PI / 3) * s, Math.sin(PI / 6 + i * PI / 3) * s]);
  poly(p, rgba(K.ice, .2 * a)); poly([[0, 0], p[3], p[4], p[5]], rgba(K.ice, .28 * a));
  X.beginPath(); p.forEach((q, i) => i ? X.lineTo(q[0], q[1]) : X.moveTo(q[0], q[1])); X.closePath();
  for (const q of [p[1], p[3], p[5]]) { X.moveTo(0, 0); X.lineTo(q[0], q[1]); }
  X.strokeStyle = rgba(K.ice, .95 * a); X.lineWidth = 2.6; X.lineJoin = 'round'; X.stroke();
  line([[p[4][0] * .55 + 4, p[4][1] * .55 + 7], [p[5][0] * .55 - 2, p[5][1] * .55 + 5]], K.hl, 3.5, .85 * a);
  X.restore();
}

/* バリスタ（顔は小さく横向き。最後に喜ぶ演出はしない） */
function barista(x, fy, al, ar, flip = 1, s = .82) {
  X.save(); X.translate(x, fy); X.scale(s, s);
  for (const dx of [-6, 6]) { rr(dx - 4, -34, 8, 34, 3, K.uni2); rr(dx - 5 + flip * 2, -5, 12, 6, 3, K.uni2); }
  poly([[-13, -80], [13, -80], [16, -32], [-16, -32]], K.uni);
  poly([[-8, -78], [8, -78], [9, -64], [14, -62], [13, -24], [-13, -24], [-14, -62], [-9, -64]], K.hat);
  line([[14, -60], [20, -52]], K.hat, 2.5);
  const hands = [];
  for (const [side, a] of [[-1, al], [1, ar]]) {
    const sx = side * 12, sy = -76;
    const ex = sx + side * 17 * Math.sin(a * .85), ey = sy + 17 * Math.cos(a * .85);
    const hx_ = sx + side * 34 * Math.sin(a), hy_ = sy + 34 * Math.cos(a);
    line([[sx, sy], [ex, ey], [hx_, hy_]], K.uni, 8); circle(hx_, hy_, 5, K.skin);
    hands.push([x + hx_ * s, fy + hy_ * s]);
  }
  rr(-4, -86, 8, 8, 2, K.skin); circle(0, -95, 12, K.skin);
  X.beginPath(); X.arc(0, -97, 12.5, PI * 1.02, PI * 1.98); fill(K.hair);
  rr(flip > 0 ? -13 : 6, -100, 7, 13, 3, K.hair);
  circle(flip * 4, -95, 1.8, K.uni2);
  rr(-11, -128, 22, 24, 3, K.hat); circle(-8, -129, 8, K.hat); circle(0, -134, 9.5, K.hat); circle(8, -129, 8, K.hat);
  X.restore();
  return hands;
}
function bucket(x, y, tilt, s = 1) {
  X.save(); X.translate(x, y); X.rotate(tilt); X.scale(s, s);
  poly([[-20, -22], [20, -22], [15, 16], [-15, 16]], K.bucket); poly([[7, -22], [20, -22], [15, 16], [5, 16]], K.bucket2);
  ell(0, -22, 20, 4.5, K.bucket2);
  X.beginPath(); X.arc(0, -22, 20, PI, TAU); X.strokeStyle = K.metal; X.lineWidth = 2.4; X.stroke();
  X.restore();
  return [x + Math.cos(tilt) * 22 - Math.sin(tilt) * -22, y + Math.sin(tilt) * 22 + Math.cos(tilt) * -22];
}
function pitcher(x, y, tilt, c) {
  X.save(); X.translate(x, y); X.rotate(tilt);
  rr(-12, -18, 24, 32, 6, K.hl); rr(-12, -18, 24, 9, 4, c); poly([[10, -18], [20, -24], [12, -10]], K.hl);
  X.restore();
  return [x + Math.cos(tilt) * 20 - Math.sin(tilt) * -24, y + Math.sin(tilt) * 20 + Math.cos(tilt) * -24];
}
function squeeze(x, y, ang, c) {
  X.save(); X.translate(x, y); X.rotate(ang);
  rr(-11, -28, 22, 46, 7, c); rr(-11, -28, 6, 46, 3, 'rgba(255,255,255,.45)');
  poly([[-7, 18], [7, 18], [2.5, 34], [-2.5, 34]], K.hl);
  X.restore();
  return [x - Math.sin(ang) * 34, y + Math.cos(ang) * 34];
}
function shaker(x, y, ang, c) {
  X.save(); X.translate(x, y); X.rotate(ang);
  rr(-12, -20, 24, 34, 6, K.metal); rr(-12, -20, 24, 8, 3, '#C9CED3'); rr(-9, -4, 18, 14, 3, c);
  X.restore();
}
function pbag(hand, tip) {
  const dx = tip[0] - hand[0], dy = tip[1] - hand[1], L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, nx = -uy, ny = ux, W = 18;
  const b = [hand[0] - ux * 12, hand[1] - uy * 12], n = [tip[0] - ux * 14, tip[1] - uy * 14];
  X.beginPath(); X.moveTo(b[0] + nx * W, b[1] + ny * W);
  X.quadraticCurveTo(b[0] + ux * L * .45 + nx * W, b[1] + uy * L * .45 + ny * W, n[0] + nx * 4, n[1] + ny * 4);
  X.lineTo(n[0] - nx * 4, n[1] - ny * 4);
  X.quadraticCurveTo(b[0] + ux * L * .45 - nx * W, b[1] + uy * L * .45 - ny * W, b[0] - nx * W, b[1] - ny * W);
  X.quadraticCurveTo(b[0] - ux * 14, b[1] - uy * 14, b[0] + nx * W, b[1] + ny * W); fill(K.hl);
  line([[b[0] + nx * 9 + ux * 10, b[1] + ny * 9 + uy * 10], [n[0] - ux * 16 + nx * 3, n[1] - uy * 16 + ny * 3]], K.whips, 3);
  line([n, tip], K.metal, 6); circle(hand[0], hand[1], 4.5, K.skin);
}

/* ---------- マーブル（低解像度で計算して拡大） ---------- */
const MB = { cv: null, ctx: null, img: null, w: 0, h: 0, colX: null, colYw: null };
function marble(G, R, t, m, settle, surf, layers) {
  const sc = .5; // 論理1pxあたりの計算ピクセル
  const x0 = G.cx - G.w0, w = Math.ceil(G.w0 * 2 * sc), y0 = surf, hMax = Math.ceil((G.gb - G.surf + 12) * sc), h = Math.min(hMax, Math.ceil((G.gb - surf) * sc));
  if (!MB.cv) { MB.cv = document.createElement('canvas'); MB.ctx = MB.cv.getContext('2d'); }
  if (MB.w !== w || MB.h !== hMax) { MB.cv.width = w; MB.cv.height = hMax; MB.w = w; MB.h = hMax; MB.img = MB.ctx.createImageData(w, hMax); }
  const D = MB.img.data;
  const cBase = hx(R.P.b), cMid = hx(mixc(R.P.b, layers.milkC, .35)), cLight = hx(layers.milkC), cDark = hx(R.P.a);
  const tt = t < 0 ? 0 : t;
  const reach = m * (G.gb - surf), px0 = G.cx - 46;
  const sp = 30 + 240 * settle;
  const pool = 120 * settle;
  // 列ごとの値（Xだけで決まるもの）は1回だけ計算する
  if (!MB.colX || MB.colX.length !== w) { MB.colX = new Float32Array(w); MB.colYw = new Float32Array(w); }
  for (let i = 0; i < w; i++) { const Xp = x0 + i / sc; MB.colX[i] = Xp; MB.colYw[i] = 24 * Math.sin(Xp * .021 - .7 * tt) + 10 * Math.sin(Xp * .053 + tt); }
  for (let j = 0; j < h; j++) {
    const Y = y0 + j / sc;
    // 行ごとの値（Yだけで決まるもの）
    const xoff = 30 * Math.sin(Y * .018 + .8 * tt) + 14 * Math.sin(Y * .047 - 1.2 * tt);
    const px = px0 + 26 * Math.sin(Y * .025 + tt * 1.2);
    const d = reach - (Y - surf), dv = d > 60 ? 1 : d > 0 ? d / 60 : 0;
    const B = cl((Y - (G.gb - pool)) / 80), top = cl((Y - surf - 10 - 40 * settle) / 45);
    const hw = halfW(G, Y) + 2;
    for (let i = 0; i < w; i++) {
      const Xp = MB.colX[i], k = (j * w + i) * 4;
      if (Math.abs(Xp - G.cx) > hw) { D[k + 3] = 0; continue; } // 器の外は描かない
      const xw = Xp + xoff, yw = Y + MB.colYw[i];
      const g = .5 + .5 * Math.sin(xw * .034 + 1.9 * Math.sin(yw * .026 + .35 * tt)) * Math.cos(yw * .016 - .3 * tt + .9 * Math.sin(xw * .018));
      const Ap = dv * cl(1.3 - Math.abs(Xp - px) / sp);
      const A = (Ap > B ? Ap : B) * top;
      const v = A * (.52 + .78 * (g - .5)) + .24 * B;
      const c = v > .62 ? cLight : v > .45 ? cMid : v > .3 ? cDark : cBase;
      D[k] = c[0]; D[k + 1] = c[1]; D[k + 2] = c[2]; D[k + 3] = 255;
    }
  }
  MB.ctx.putImageData(MB.img, 0, 0, 0, 0, w, h);
  X.imageSmoothingEnabled = true; X.imageSmoothingQuality = 'high';
  X.drawImage(MB.cv, 0, 0, w, h, x0, y0, G.w0 * 2, h / sc);
}

/* ---------- クリーム ---------- */
function creamTop(G, x, w, big) {
  const hw = G.w0 + 14, d = Math.abs(x - G.cx); if (d > hw) return G.gt;
  const peak = G.gt - (150 + 40 * big) * w;
  return G.gt - (G.gt - peak) * Math.pow(1 - d / hw, 1.1);
}
function cream(G, w, big) {
  const hw0 = G.w0 + 14, tiers = 4, step = (150 + 40 * big) / tiers;
  for (let i = 0; i < tiers; i++) {
    const g = cl(w * tiers - i); if (g <= 0) break;
    const ty = G.gt - 6 - i * step * .95, hw = (hw0 - i * hw0 / 4.6) * lerp(.45, 1, ease(g)), hh = 30 + 6 * big - i * 3;
    ell(G.cx, ty, hw, hh * g, K.whip);
    for (let j = 0; j < 6; j++) circle(G.cx + (j - 2.5) / 2.5 * hw * .8, ty - hh * .5 * g, hh * .6 * g, K.whip);
    if (g > .4) { X.beginPath(); X.moveTo(G.cx - hw * .75, ty + hh * .1); X.quadraticCurveTo(G.cx, ty + hh * .75 * g, G.cx + hw * .6, ty + hh * .15); X.strokeStyle = K.whips; X.lineWidth = 4; X.lineCap = 'round'; X.stroke(); }
  }
  if (w > .95) drop(G.cx + 2, G.gt - (150 + 40 * big) + 16, 14, K.whip, .3);
}
function zigPath(G, big, hasWhip, surf) {
  const pts = [];
  if (hasWhip) {
    const top = G.gt - (150 + 40 * big), H = G.gt - top;
    for (let i = 0; i <= 80; i++) { const u = i / 80, y = G.gt - 26 - u * (H - 60), hw = (y - top) / H * (G.w0 + 14) * .72; pts.push([G.cx + hw * Math.sin(u * 3.5 * PI - PI / 2), y + 5 * Math.cos(u * 3.5 * PI)]); }
  } else {
    for (let i = 0; i <= 80; i++) { const u = i / 80; pts.push([G.cx - (G.w0 - 24) + u * (G.w0 - 24) * 2, surf + 6 + 8 * Math.sin(u * 7 * PI)]); }
  }
  return pts;
}

/* ---------- 1コマ描画 ---------- */
function frame(S, t) {
  const R = S.R, G = S.G, rnd = rng(R.seed);
  const TL = S.tl, find = k => TL.find(s => s.k === k);
  const stepAt = TL.find(s => t >= s.t0 && t < s.t1) || null;
  X.fillStyle = K.bg; X.fillRect(0, 0, 800, 800);

  // 状態を工程から集計
  const milkS = find('milk'), m = milkS ? seg(prog(milkS, t), .2, 1) : 0;
  const settle = milkS ? seg(t, milkS.t0 + (milkS.t1 - milkS.t0) * .55, milkS.t1 + 1.2) : 0;
  const milkC = milkS && milkS.c ? milkS.c : K.milk;
  let surf = G.surf - 10 * m;
  const shots = TL.filter(s => s.k === 'shot' && !s.base);
  const shotBand = shots.reduce((a, s) => a + 16 * seg(prog(s, t), .5, .9), 0);
  const whipS = TL.filter(s => s.k === 'whip' || s.k === 'whipMore');
  let wGrow = 0; whipS.forEach(s => { wGrow = Math.max(wGrow, s.k === 'whip' ? seg(prog(s, t), .15, .95) : wGrow); });
  const whipMoreS = find('whipMore'), big = whipMoreS ? seg(prog(whipMoreS, t), .15, .95) : (R.whipBig ? 1 : 0);
  const creamOn = wGrow > 0;
  const tAnim = Math.min(t, (milkS ? milkS.t1 + 1.2 : 0)) + Math.max(0, t - (milkS ? milkS.t1 + 1.2 : 0)) * .25;

  // 滑車・梁（奥）
  line([[96, 772], [96, 134]], K.wood, 12); line([[84, 140], [392, 140]], K.wood, 14); line([[96, 190], [150, 140]], K.wood2, 7);
  rr(80, 764, 34, 10, 3, K.wood2);
  const PUL = [372, 162];
  line([[PUL[0], 140], PUL], K.wood2, 5); circle(PUL[0], PUL[1], 14, K.gold); circle(PUL[0], PUL[1], 5, K.gold2);

  // ① の吊り荷
  const s1 = TL.find(s => s.who === 1 && t >= s.t0 - .05 && t < s.t1) || null;
  let hang = null;
  if (s1) {
    const u = prog(s1, t), lowY = G.gt - 70;
    if (s1.k === 'ice') {
      if (u < .55) hang = { y: lerp(200, lowY, seg(u, 0, .5)), k: 'ice' };
      else if (u < .72) hang = { y: lerp(lowY, surf + 16, ((u - .55) / .17) ** 2), k: 'ice', falling: true };
    } else {
      hang = { y: Math.max(PUL[1] + 46, lerp(200, lowY - 10, seg(u, 0, .4)) - lerp(0, 60, seg(u, .85, 1))), k: s1.k, tilt: seg(u, .4, .55) * (1 - seg(u, .8, .9)) };
    }
  }

  // 器の中身（クリップ）
  const glassPath = (inset = 0) => { X.beginPath(); X.moveTo(G.cx - G.w0 + inset, G.gt); X.lineTo(G.cx + G.w0 - inset, G.gt); X.lineTo(G.cx + G.w1 - inset, G.gb - inset); X.lineTo(G.cx - G.w1 + inset, G.gb - inset); X.closePath(); };
  let zigHead = null; // 注ぐ線の行き先（重大2：器の中を描く前に用意）
  X.save(); glassPath(6); X.clip();
  X.fillStyle = R.P.b; X.fillRect(0, surf, 800, 800);
  if (m > 0) marble(G, R, tAnim, m, settle, surf, { milkC });
  X.fillStyle = mixc(R.P.b, '#ffffff', .25); X.fillRect(0, surf, 800, 6);
  // 1杯目の材料の効果
  const s0 = TL[0], u0 = prog(s0, t);
  if (s0.k !== 'ice' && u0 > .5) {
    const a = seg(u0, .5, .85), fade = 1 - seg(t, s0.t1 - .2, s0.t1 + .9);
    const col = s0.k === 'teabag' ? R.P.a : s0.k === 'matcha' ? '#6A9A3C' : K.esp;
    if (fade > 0) for (let i = 0; i < 3; i++) {
      const x = G.cx - 46 + i * 44, pts = [];
      for (let k = 0; k <= 12; k++) { const y = surf + 6 + k / 12 * (60 + 200 * a); pts.push([x + 22 * Math.sin(y * .03 + t * 1.5 + i * 2) * (k / 12), y]); }
      line(pts, col, 16 * a * fade);
    }
  }
  // 追加ショット：上に濃い帯
  if (shotBand > 0) { X.fillStyle = K.esp; X.beginPath(); X.moveTo(G.cx - G.w0, surf); for (let x = -G.w0; x <= G.w0; x += 10) X.lineTo(G.cx + x, surf + shotBand + 5 * Math.sin(x * .05 + t)); X.lineTo(G.cx + G.w0, surf); X.fill(); }
  // シロップ：色のついたリボン
  TL.filter(s => s.k === 'syrup').forEach((s, j) => {
    const a = seg(prog(s, t), .3, 1); if (a <= 0) return;
    const pts = []; for (let y = surf + 8; y < surf + 8 + (G.gb - surf - 30) * a; y += 8) pts.push([G.cx + 20 - j * 30 + 34 * Math.sin(y * .03 + j * 2 + t * .8), y]);
    if (pts.length > 1) { line(pts, mixc(s.c, '#000000', .15), 16); line(pts, s.c, 9); }
  });
  // はちみつ：表面の金色（ホイップなしのとき）
  if (!creamOn) TL.filter(s => s.k === 'honey').forEach(s => { const a = seg(prog(s, t), .3, .9); if (a > 0) { const pts = zigPath(G, false, false, surf).slice(0, Math.round(80 * a) + 1); line(pts, K.honey, 7); if (stepAt === s) zigHead = pts[pts.length - 1]; } });
  // 氷
  const iceN = R.ice;
  for (let i = 0; i < iceN; i++) {
    const x = G.cx - 60 + ((i * 53 + rnd() * 30) % 120), y = surf + 40 + (i % 3) * 90 + rnd() * 30;
    cube(x + 3 * Math.sin(t * .8 + i), y + 3 * Math.sin(t * 1.3 + i), 36 + rnd() * 8, rnd() * 1.2 - .6);
  }
  // 落とした氷
  const iceS = find('ice');
  if (iceS && t >= iceS.t0 + (iceS.t1 - iceS.t0) * .72) {
    const ts = t - (iceS.t0 + (iceS.t1 - iceS.t0) * .72);
    const melt = R.cup === 'frap' ? 1 - seg(ts, .6, 1.6) : 1;
    if (melt > 0) cube(G.cx - 10, surf + 26 + 3 * Math.sin(t * 2) - 14 * Math.exp(-ts * 4) * Math.cos(ts * 12), 46 * melt, -.35, melt);
  } else if (hang && hang.falling && hang.y > surf) cube(G.cx - 10, hang.y, 46, -.35);
  // 壁を伝うソース（ホイップなし）
  if (!creamOn) TL.filter(s => s.k === 'drizzle').forEach(s => {
    const a = seg(prog(s, t), .3, 1);
    [-1, 1].forEach((sd, j) => { const L = a * (140 - j * 30); if (L > 0) { const x0 = G.cx + sd * (G.w0 - 14); line([[x0, surf], [x0 - sd * 4, surf + L]], s.c, s.thick ? 9 : 6); } });
  });
  X.restore();

  // 吊り荷（器より上）
  if (hang) {
    const hx_ = G.cx - 10;
    if (hang.k === 'ice') {
      if (!hang.falling) { line([[PUL[0] + 12, PUL[1]], [hx_ + 10, hang.y - 46]], K.rope, 2.5); cube(hx_, hang.y, 46, 0); }
      else if (hang.y <= surf) cube(hx_, hang.y, 46, -.35 * cl((hang.y - (G.gt - 70)) / 60));
    } else {
      line([[PUL[0] + 12, PUL[1]], [hx_ + 10, hang.y - 30]], K.rope, 2.5);
      X.save(); X.translate(hx_, hang.y); X.rotate(-(hang.tilt || 0) * 1.6);
      if (hang.k === 'teabag') { rr(-22, -26, 44, 52, 6, '#EFE6D6'); rr(-22, -26, 44, 14, 6, R.P.a); }
      else if (hang.k === 'matcha') { X.beginPath(); X.ellipse(0, 0, 32, 22, 0, 0, PI); fill('#E8E0D2'); ell(0, 0, 32, 7, '#6A9A3C'); }
      else { rr(-22, -20, 44, 40, 8, K.hl); X.beginPath(); X.arc(26, 0, 10, -PI / 2, PI / 2); X.strokeStyle = K.hl; X.lineWidth = 5; X.stroke(); ell(0, -20, 22, 5, hang.k === 'coffee' ? '#2A140A' : K.esp); }
      X.restore();
      if (hang.tilt > .3) quad([hx_ - 22, hang.y - 14], [hx_ - 40, hang.y + 10], [hx_ - 20, surf], hang.k === 'teabag' ? R.P.a : hang.k === 'matcha' ? '#6A9A3C' : K.esp, 10);
    }
  } else line([[PUL[0] + 12, PUL[1]], [PUL[0] + 12, 210]], K.rope, 2.5);

  // しぶき
  if (iceS) {
    const tImp = iceS.t0 + (iceS.t1 - iceS.t0) * .72, st = t - tImp;
    if (st >= 0 && st <= .8) {
      for (let i = 0; i < 11; i++) {
        const a = -PI / 2 + (i - 5) * .26, v = 230 + (i % 3) * 60, px = G.cx - 10 + Math.cos(a) * v * st, py = surf + Math.sin(a) * v * st + 820 * st * st;
        if (py < surf + 3) drop(px, py, 6 - (i % 3) * 1.2, i % 2 ? R.P.a : mixc(R.P.b, '#ffffff', .3), Math.atan2(Math.sin(a) * v + 1640 * st, Math.cos(a) * v) - PI / 2);
      }
      X.beginPath(); X.ellipse(G.cx - 10, surf, 28 + 170 * st, (28 + 170 * st) * .1, 0, 0, TAU); X.strokeStyle = rgba(K.ice, cl(1 - st / .7)); X.lineWidth = 3; X.stroke();
    }
  }

  // 器
  glassPath(); X.fillStyle = rgba(K.glass, .08); X.fill(); X.strokeStyle = K.glass; X.lineWidth = 6; X.lineJoin = 'round'; X.stroke();
  X.beginPath(); X.ellipse(G.cx, G.gt, G.w0, 7, 0, 0, TAU); X.strokeStyle = K.glass; X.lineWidth = 4; X.stroke();
  rr(G.cx - G.w1, G.gb - 14, G.w1 * 2, 14, 4, K.glass);
  if (G.handle) { X.beginPath(); X.ellipse(G.cx + G.w0 + 6, G.gt + 120, 44, 70, 0, -PI / 2, PI / 2); X.strokeStyle = K.glass; X.lineWidth = 14; X.stroke(); }
  line([[G.cx + G.w0 - 24, G.gt + 40], [G.cx + G.w1 - 22, G.gb - 70]], K.hl, 7, .55);
  line([[G.cx + G.w0 - 42, G.gt + 40], [G.cx + G.w0 - 43, G.gt + 100]], K.hl, 3, .45);
  if (!R.hot) [[G.cx + G.w0 - 12, G.gt + 120], [G.cx + G.w0 - 18, G.gt + 230], [G.cx - G.w0 + 14, G.gt + 190]].forEach(([x, y], i) => drop(x, y + (i === 1 ? (t * 10) % 50 : 0), 4, K.hl));

  // 湯気
  if (R.hot) {
    const base = creamOn ? creamTop(G, G.cx, wGrow, big) - 10 : G.gt - 14;
    for (let i = 0; i < 3; i++) {
      const ph = (t * .45 + i / 3) % 1, pts = [];
      for (let k = 0; k <= 10; k++) pts.push([G.cx + (i - 1) * 40 + Math.sin(k * .6 + t * 2 + i) * 6, base - ph * 70 - k * 4]);
      line(pts, '#E9DDD0', 4, .5 * Math.sin(ph * PI));
    }
  }

  // ホイップ
  if (creamOn) cream(G, wGrow, big);

  // ホイップの上のトッピング
  const onTop = creamOn;
  TL.filter(s => s.k === 'drizzle' || (s.k === 'honey' && onTop)).forEach(s => {
    if (!onTop && s.k === 'drizzle') return;
    const a = seg(prog(s, t), .25, .9); if (a <= 0) return;
    const path = zigPath(G, big, true, surf), n = Math.max(1, Math.round(80 * a)), pts = path.slice(0, n + 1);
    const c = s.c || K.honey;
    line(pts, mixc(c, '#000000', .25), s.thick ? 17 : 14); line(pts, c, s.thick ? 12 : 10);
    for (let i = 6; i < pts.length - 1; i += 11) circle(pts[i][0] - 3, pts[i][1] - 4, 2.6, 'rgba(255,255,255,.75)');
    if (stepAt === s) zigHead = pts[pts.length - 1];
  });
  if (!onTop) TL.filter(s => s.k === 'drizzle').forEach(s => { const a = seg(prog(s, t), .25, .9); if (a > 0) { const pts = zigPath(G, false, false, surf).slice(0, Math.round(80 * a) + 1); line(pts, s.c, s.thick ? 9 : 7); if (stepAt === s) zigHead = pts[pts.length - 1]; } });
  const topY = x => onTop ? creamTop(G, x, wGrow, big) : surf;
  TL.filter(s => s.k === 'chips' || s.k === 'powder' || s.k === 'spark').forEach(s => {
    const u = prog(s, t); if (u <= .2) return;
    const r2 = rng(R.seed + s.k + s.t0);
    const n = s.k === 'chips' ? 16 : s.k === 'powder' ? 34 : 6;
    for (let i = 0; i < n; i++) {
      const rx = r2(), ry = r2(), rd = r2(), ra = r2(); // 粒ごとに必ず4回使う（位置がずれない）
      const x = G.cx + (rx - .5) * (onTop ? 200 : (G.w0 - 20) * 2), ty = topY(x) - 4 - ry * 8, delay = .2 + rd * .45;
      if (u < delay) continue;
      const f = cl((u - delay) / .25), y = lerp(G.gt - 170, ty, f * f);
      if (s.k === 'chips') { X.save(); X.translate(x, y); X.rotate(ra * 2); rr(-5, -4, 10, 8, 2, '#3A1D10'); X.restore(); }
      else if (s.k === 'powder') circle(x, y, 2.4, s.c);
      else if (f >= 1 && u < 1) star(x, ty - 60 * ra, 9 * Math.sin(cl((u - delay - .25) / .5) * PI), K.star);
    }
  });

  // 小屋・はしご
  const ladder = mirror => {
    const xm = x => mirror ? 800 - x : x, topX = G.cx - G.w0 - 6, topY = G.gt - 70;
    const A = [[topX - 150, 772], [topX - 40, topY]], B = [[topX - 110, 772], [topX - 6, topY + 8]];
    line([[xm(A[0][0]), A[0][1]], [xm(A[1][0]), A[1][1]]], K.wood, 8); line([[xm(B[0][0]), B[0][1]], [xm(B[1][0]), B[1][1]]], K.wood, 8);
    for (let y = topY + 20; y < 770; y += 37) { const fa = (772 - y) / (772 - A[1][1]), fb = (772 - y) / (772 - B[1][1]); line([[xm(lerp(A[0][0], A[1][0], fa)), y], [xm(lerp(B[0][0], B[1][0], fb)), y]], K.wood2, 6); }
  };
  ladder(false); ladder(true);

  // バリスタ4人の位置
  const LX = G.cx - G.w0 - 30, topFeet = G.gt - 40, midFeet = G.gt + 92;
  const P1 = [176, 134], P2 = [LX - 34, midFeet], P3 = [LX + 2, topFeet], P4 = [800 - LX - 2, topFeet];
  const busy = w => stepAt && stepAt.who === w ? stepAt : null;
  const idle = (k) => .45 + .05 * Math.sin(t * 2 + k);

  // ①
  { const s = busy(1), pull = s ? Math.sin(t * 9) * .18 * (1 - seg(prog(s, t), .5, .6)) : 0;
    const hand = barista(P1[0], P1[1], .5, (s ? 2.3 : 1.9) + pull, 1)[1];
    line([[PUL[0] - 12, PUL[1]], hand], K.rope, 2.5); }
  // ②
  { const s = busy(2); let h;
    if (s && (s.k === 'milk' || s.k === 'syrup')) {
      const u = prog(s, t), lift = seg(u, 0, .15) * (1 - seg(u, .9, 1)), tilt = seg(u, .12, .25) * 1.2 * (1 - seg(u, .82, .92));
      h = barista(P2[0], P2[1], .5, lerp(1.2, 2.6, lift), 1)[1];
      const lip = s.k === 'milk' ? bucket(h[0] + 14, h[1] - 12, tilt) : pitcher(h[0] + 12, h[1] - 10, tilt, s.c);
      const f = seg(u, .2, .3) * (1 - seg(u, .78, .86));
      if (f > 0) { const end = [lerp(lip[0], G.cx - 46, f), lerp(lip[1], surf + 2, f)]; quad(lip, [lip[0] + 26, lip[1] + 4], end, s.k === 'milk' ? milkC : s.c, s.k === 'milk' ? 12 : 7); }
    } else { barista(P2[0], P2[1], idle(2), idle(3), 1); }
    if (!(s && s.k === 'milk')) bucket(P2[0] - 32, P2[1] + 70, 0, .9);
  }
  // ③
  { const s = busy(3); const h = barista(P3[0], P3[1], .5, s ? 2.75 : 1.5, 1)[1];
    let tip;
    if (s) { const u = prog(s, t), ww = s.k === 'whip' ? seg(u, .15, .95) : 1, a = t * 9, rad = lerp(110, 14, s.k === 'whip' ? ww : u), tx = G.cx + Math.cos(a) * rad; tip = [tx, creamTop(G, tx, s.k === 'whip' ? ww : 1, big) - 14]; }
    else tip = [h[0] + 24, h[1] + 40];
    pbag(h, tip);
  }
  // ④
  { const s = busy(4); const u = s ? prog(s, t) : 0;
    const h = barista(P4[0], P4[1], s ? lerp(1.3, 2.4, seg(u, 0, .15)) : 1.4, idle(4), -1)[0];
    if (s) {
      if (s.k === 'drizzle' || s.k === 'honey') {
        const pour = seg(u, .15, .25) * (1 - seg(u, .9, 1));
        const tip = squeeze(h[0] - 4, h[1] - 4, lerp(.3, 2.3, pour), s.c || K.honey);
        if (zigHead && pour > .5) quad(tip, [(tip[0] + zigHead[0]) / 2, Math.min(tip[1], zigHead[1]) - 10], zigHead, s.c || K.honey, 4.5);
      } else if (s.k === 'chips' || s.k === 'powder') shaker(h[0] - 10, h[1] - 6 + Math.sin(t * 30) * 4 * (u > .15 && u < .85 ? 1 : 0), 2.4, s.k === 'chips' ? '#3A1D10' : s.c);
      else star(h[0] - 6, h[1] - 10, 12, K.star);
    }
  }
  return stepAt;
}

/* ---------- プレイヤー ---------- */
let R = null, S = null, raf = 0, t0 = 0, playing = false, lastStep = null, lastT = 0, ended = false;
const $ = id => document.getElementById(id);
const RM = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function setItem(it, model) { try { R = recipe(it, model); } catch (e) { R = null; console.warn('BaristaShow.setItem error:', e); } const b = $('bsOpen'); if (b) b.hidden = !R; }
function stepsHTML() {
  return S.tl.map((s, i) => `<li data-i="${i}"><b>${['', '①', '②', '③', '④'][s.who]}</b>${esc(s.label)}</li>`).join('');
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let CTX = null;
function size() { // open() とサイズ変更のときだけ呼ぶ（毎コマ読むと再レイアウトが起きる）
  const cv = $('bsCanvas'), d = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth || 360;
  if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(w * d); }
  CTX = cv.getContext('2d');
}
function draw(t) {
  if (!CTX) size(); X = CTX; X.setTransform(X.canvas.width / 800, 0, 0, X.canvas.height / 800, 0, 0);
  const st = frame(S, t);
  $('bsBar').style.width = (cl(t / S.total) * 100) + '%';
  if (st !== lastStep) {
    lastStep = st;
    $('bsSteps').querySelectorAll('li').forEach((li, i) => { const s = S.tl[i], on = s === st; li.classList.toggle('on', on); li.classList.toggle('done', t >= s.t1); if (on) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current'); });
  }
}
function loop(now) {
  if (!playing) return;
  const t = (now - t0) / 1000;
  if (t >= S.total) { draw(S.total - .01); lastT = S.total; playing = false; ended = true; $('bsPlay').textContent = 'もう一度'; return; }
  draw(t); lastT = t; raf = requestAnimationFrame(loop);
}
function play(from = 0) { cancelAnimationFrame(raf); playing = true; ended = false; lastT = from; lastStep = undefined; t0 = performance.now() - from * 1000; $('bsPlay').textContent = '一時停止'; raf = requestAnimationFrame(loop); }
function open() {
  if (!R) return;
  const G = geom(R.cup), tl = timeline(R);
  S = { R, G, tl: tl.tl, total: tl.total }; lastStep = undefined; lastT = 0; ended = false;
  $('bsTitle').textContent = R.it.title || '';
  $('bsSteps').innerHTML = stepsHTML();
  CTX = null;
  const ov = $('bsOv'); ov.hidden = false; requestAnimationFrame(() => { if (!ov.hidden) ov.classList.add('on'); });
  size();
  if (RM()) { playing = false; ended = true; lastT = S.total; draw(S.total - .01); $('bsPlay').textContent = '再生'; }
  else play(0);
  $('bsClose').focus({ preventScroll: true });
}
function close() { cancelAnimationFrame(raf); playing = false; const ov = $('bsOv'); ov.classList.remove('on'); ov.hidden = true; $('bsOpen')?.focus({ preventScroll: true }); }
function toggle() {
  if (!S) return;
  if (playing) { playing = false; cancelAnimationFrame(raf); $('bsPlay').textContent = '再生'; }
  else play(ended ? 0 : lastT);
}
function init() {
  if (!['bsOv', 'bsClose', 'bsPlay', 'bsCanvas', 'bsTitle', 'bsSteps', 'bsBar'].every(id => $(id))) return;
  $('bsOpen')?.addEventListener('click', open);
  $('bsClose').addEventListener('click', close);
  $('bsPlay').addEventListener('click', toggle);
  $('bsCanvas').addEventListener('click', toggle);
  addEventListener('keydown', e => {
    if ($('bsOv').hidden) return;
    if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); }
    else if (e.key === ' ' && e.target === document.body) { e.preventDefault(); toggle(); }
    else if (e.key === 'Tab') { // 再生画面の中だけでフォーカスを回す
      const f = [$('bsClose'), $('bsPlay')], i = f.indexOf(document.activeElement);
      const next = i === -1 ? (e.shiftKey ? f.length - 1 : 0) : (i + (e.shiftKey ? f.length - 1 : 1)) % f.length;
      e.preventDefault(); e.stopPropagation(); f[next].focus();
    }
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) toggle(); });
  addEventListener('resize', () => { if (S && !$('bsOv').hidden) { size(); if (!playing) draw(lastT); } });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
window.BaristaShow = { setItem, open, close, _frame: (it, model, t, cv) => { const r = recipe(it, model), G = geom(r.cup), tl = timeline(r), keep = X; X = cv.getContext('2d'); X.setTransform(cv.width / 800, 0, 0, cv.height / 800, 0, 0); frame({ R: r, G, tl: tl.tl, total: tl.total }, t); X = keep; return { total: tl.total, steps: tl.tl.map(s => [s.k, s.who, s.label, +s.t0.toFixed(2)]) }; } };
})();
