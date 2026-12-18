// index.html の cupSVG() をそのまま使って、各カスタムのカップの絵（SVG）を書き出す
// 使い方: node tools/cups.mjs site > cups.json   （build_pages.py が呼ぶので、ふだんは直接使わない）
import fs from 'node:fs';
import path from 'node:path';

const site = process.argv[2] || 'site';
const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
const a = html.indexOf('/* ================= COLOR / FLAVOR');
const b = html.indexOf('/* ================= STATE');
if (a < 0 || b < 0) throw new Error('index.html の目印（COLOR / FLAVOR・STATE）が見つかりません');
const code = html.slice(a, b);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const make = new Function('esc', code + '\nreturn {cupSVG, palette, model};');
const { cupSVG, palette } = make(esc);

// 明るいテーマの色に置き換えて、CSSがなくても描けるようにする
const VARS = { '--paper': '#fffdf8', '--cupline': '#5a3a2a', '--steam': '#b9a193', '--glass': '#ffffff' };
const fix = s => s.replace(/var\((--[a-z]+)\)/g, (m, v) => VARS[v] || '#000')
  .replace(/ class="[^"]*"/g, '')
  .replace(/ style="[^"]*"/g, '')
  .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');

const data = JSON.parse(fs.readFileSync(path.join(site, 'customs.json'), 'utf8'));
const out = {};
for (const [i, it0] of (data.items || []).entries()) {
  const it = { ...it0, id: String(it0.id || 'item-' + i), customs: Array.isArray(it0.customs) ? it0.customs : [], tags: Array.isArray(it0.tags) ? it0.tags : [] };
  // 氷の回転は style で付いているので、transform 属性に直してから class/style を消す
  let svg = cupSVG(it).replace(/<rect class="ice" style="--r:(-?\d+)deg;[^"]*" x="([\d.]+)" y="([\d.]+)"/g,
    (m, r, x, y) => `<rect transform="rotate(${r} ${+x + 8.5} ${+y + 8.5})" x="${x}" y="${y}"`);
  out[it.id] = { svg: fix(svg), tint: palette(it).t, base: palette(it).b };
}
process.stdout.write(JSON.stringify(out));
