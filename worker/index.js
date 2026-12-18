// スタバ カスタム帳：人気ランキング用の小さなサーバー（Cloudflare Worker）
// - ふつうのページ・画像・音声は site/ の静的ファイルがそのまま返る（この Worker は通らない）
// - /api/rank … 人気ランキング（お気に入り・飲んだ！の数）を返す
// - /api/vote … お気に入り・飲んだ！が押されたら数を足す／外されたら引く
// 個人を特定できる情報は保存しない（IPは日付と混ぜて一方向に変換したものを2日だけ持ち、二重カウント防止にだけ使う）

const KINDS = new Set(['fav', 'drank']);
const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store', ...extra },
  });

let idCache = { at: 0, ids: null };
async function validIds(env, origin) {
  if (idCache.ids && Date.now() - idCache.at < 5 * 60 * 1000) return idCache.ids;
  const r = await env.ASSETS.fetch(new Request(origin + '/customs.json'));
  const d = await r.json();
  idCache = { at: Date.now(), ids: new Set((d.items || []).map((it, i) => String(it.id || 'item-' + i))) };
  return idCache.ids;
}

async function hashOf(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].slice(0, 12).map(x => x.toString(16).padStart(2, '0')).join('');
}

const today = () => new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);

async function rank(env) {
  const { results } = await env.DB.prepare(
    `SELECT id, SUM(CASE WHEN kind='fav' THEN n ELSE 0 END) AS fav, SUM(CASE WHEN kind='drank' THEN n ELSE 0 END) AS drank
     FROM counts GROUP BY id HAVING fav + drank > 0 ORDER BY fav * 2 + drank DESC, id LIMIT 30`
  ).all();
  return results.map(r => ({ id: r.id, fav: Math.max(0, r.fav | 0), drank: Math.max(0, r.drank | 0) }));
}

async function vote(req, env, origin) {
  // よそのサイトからの書き込みを断る
  const from = req.headers.get('origin');
  if (from && from !== origin) return json({ error: 'forbidden' }, 403);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'bad json' }, 400); }
  const id = String(body?.id || ''), kind = String(body?.kind || ''), on = body?.on !== false;
  if (!/^[a-z0-9-]{1,80}$/.test(id) || !KINDS.has(kind)) return json({ error: 'bad request' }, 400);
  if (!(await validIds(env, origin)).has(id)) return json({ error: 'unknown id' }, 404);

  const day = today();
  const ip = req.headers.get('cf-connecting-ip') || '0';
  const h = await hashOf(`${ip}|${day}|${env.SALT || 'coffeecustom'}`);

  if (on) {
    const r = await env.DB.prepare('INSERT OR IGNORE INTO votes (h, id, kind, day) VALUES (?, ?, ?, ?)').bind(h, id, kind, day).run();
    if (r.meta.changes === 1) {
      await env.DB.prepare('INSERT INTO counts (id, kind, n) VALUES (?, ?, 1) ON CONFLICT(id, kind) DO UPDATE SET n = n + 1').bind(id, kind).run();
    }
  } else {
    const r = await env.DB.prepare('DELETE FROM votes WHERE h = ? AND id = ? AND kind = ?').bind(h, id, kind).run();
    if (r.meta.changes === 1) {
      await env.DB.prepare('UPDATE counts SET n = MAX(0, n - 1) WHERE id = ? AND kind = ?').bind(id, kind).run();
    }
  }
  // 古い二重カウント防止の記録をたまに消す
  if (Math.random() < 0.05) {
    const old = new Date(Date.now() + 9 * 36e5 - 2 * 864e5).toISOString().slice(0, 10);
    await env.DB.prepare('DELETE FROM votes WHERE day < ?').bind(old).run();
  }
  return json({ ok: true });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname === '/api/rank') {
        if (req.method !== 'GET') return json({ error: 'method' }, 405);
        return json({ items: await rank(env) }, 200, { 'cache-control': 'public, max-age=60' });
      }
      if (url.pathname === '/api/vote') {
        if (req.method !== 'POST') return json({ error: 'method' }, 405);
        return await vote(req, env, url.origin);
      }
    } catch (e) {
      return json({ error: 'server' }, 500);
    }
    return env.ASSETS.fetch(req);
  },
};
