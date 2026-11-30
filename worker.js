// 西洋棋復盤 — 後端：Google 登入後把分析過的對局存到 KV
// 只有 /api/* 會進到這裡，其他都是靜態檔。
const MAX_GAMES = 200;
const MAX_PGN = 60000;

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

// 驗證 Google ID token（交給 Google 的 tokeninfo 檢查簽章與期限），回傳使用者 id
async function verify(request, env) {
  const auth = request.headers.get('Authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return null;
  const r = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token));
  if (!r.ok) return null;
  const info = await r.json();
  if (info.aud !== env.GOOGLE_CLIENT_ID) return null;
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(info.iss)) return null;
  if (Number(info.exp) * 1000 < Date.now()) return null;
  return info.sub || null;
}

const clip = (v, n = 80) => (typeof v === 'string' ? v.slice(0, n) : v == null ? '' : String(v).slice(0, n));

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);

    const sub = await verify(request, env);
    if (!sub) return json({ error: '請重新登入' }, 401);
    const key = 'u:' + sub;
    const list = (await env.GAMES.get(key, 'json')) || [];

    if (url.pathname === '/api/games' && request.method === 'GET') {
      return json({ games: list });
    }

    if (url.pathname === '/api/games' && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch (e) { return json({ error: '格式錯誤' }, 400); }
      const pgn = typeof body.pgn === 'string' ? body.pgn.trim() : '';
      if (!pgn || pgn.length > MAX_PGN) return json({ error: 'PGN 無效' }, 400);
      const m = body.meta || {};
      const entry = {
        id: crypto.randomUUID(),
        savedAt: Date.now(),
        pgn,
        white: clip(m.white), black: clip(m.black),
        whiteElo: clip(m.whiteElo, 8), blackElo: clip(m.blackElo, 8),
        result: clip(m.result, 8), resultText: clip(m.resultText, 40),
        myColor: clip(m.myColor, 8), speed: clip(m.speed, 20),
        date: clip(m.date, 40),
        accuracy: body.accuracy && typeof body.accuracy === 'object'
          ? { w: Number(body.accuracy.w) || 0, b: Number(body.accuracy.b) || 0 } : null,
      };
      // 同一盤棋重複分析只留最新一筆
      const next = [entry, ...list.filter((g) => g.pgn !== pgn)].slice(0, MAX_GAMES);
      await env.GAMES.put(key, JSON.stringify(next));
      return json({ ok: true, id: entry.id });
    }

    const del = url.pathname.match(/^\/api\/games\/([\w-]+)$/);
    if (del && request.method === 'DELETE') {
      await env.GAMES.put(key, JSON.stringify(list.filter((g) => g.id !== del[1])));
      return json({ ok: true });
    }

    return json({ error: 'not found' }, 404);
  },
};
