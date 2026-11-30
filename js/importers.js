// 從 Chess.com / Lichess 公開 API 匯入對局（不需要登入、不需要金鑰）

function cleanUser(u) {
  return (u || '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?(chess\.com\/member|lichess\.org\/@)\//i, '').replace(/\/.*$/, '');
}

const RESULT_ZH = { win: '勝', checkmated: '被將死', resigned: '認輸', timeout: '超時', stalemate: '逼和', agreed: '議和', repetition: '重複和', insufficient: '子力不足和', '50move': '50 步和', abandoned: '放棄', timevsinsufficient: '超時和', lose: '負' };

export async function fetchChessComGames(username, limit = 40) {
  const user = cleanUser(username).toLowerCase();
  if (!user) throw new Error('請輸入 Chess.com 帳號');
  const r = await fetch(`https://api.chess.com/pub/player/${encodeURIComponent(user)}/games/archives`);
  if (r.status === 404) throw new Error(`找不到 Chess.com 帳號「${user}」`);
  if (!r.ok) throw new Error(`Chess.com 回應錯誤（${r.status}）`);
  const { archives = [] } = await r.json();
  const games = [];
  for (const url of archives.slice().reverse()) {
    if (games.length >= limit) break;
    const res = await fetch(url);
    if (!res.ok) continue;
    const data = await res.json();
    for (const g of (data.games || []).slice().reverse()) {
      if (!g.pgn || (g.rules && g.rules !== 'chess')) continue;
      const meWhite = g.white.username.toLowerCase() === user;
      const me = meWhite ? g.white : g.black;
      games.push({
        source: 'Chess.com',
        white: g.white.username, black: g.black.username,
        whiteElo: g.white.rating, blackElo: g.black.rating,
        myColor: meWhite ? 'white' : 'black',
        result: me.result === 'win' ? 'win' : (['agreed', 'repetition', 'stalemate', 'insufficient', '50move', 'timevsinsufficient'].includes(me.result) ? 'draw' : 'loss'),
        resultText: RESULT_ZH[me.result] || me.result,
        speed: g.time_class,
        date: new Date((g.end_time || 0) * 1000),
        url: g.url,
        pgn: g.pgn,
      });
      if (games.length >= limit) break;
    }
  }
  return games;
}

export async function fetchLichessGames(username, limit = 40) {
  const user = cleanUser(username);
  if (!user) throw new Error('請輸入 Lichess 帳號');
  const r = await fetch(`https://lichess.org/api/games/user/${encodeURIComponent(user)}?max=${limit}&pgnInJson=true&opening=true&clocks=false&evals=false`, {
    headers: { Accept: 'application/x-ndjson' },
  });
  if (r.status === 404) throw new Error(`找不到 Lichess 帳號「${user}」`);
  if (r.status === 429) throw new Error('Lichess 暫時限制請求，請一分鐘後再試');
  if (!r.ok) throw new Error(`Lichess 回應錯誤（${r.status}）`);
  const text = await r.text();
  return text.split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((g) => g.pgn && g.variant === 'standard').map((g) => {
    const w = g.players.white, b = g.players.black;
    const wName = (w.user && w.user.name) || (w.aiLevel ? `Stockfish Lv${w.aiLevel}` : '匿名');
    const bName = (b.user && b.user.name) || (b.aiLevel ? `Stockfish Lv${b.aiLevel}` : '匿名');
    const meWhite = wName.toLowerCase() === user.toLowerCase();
    const myColor = meWhite ? 'white' : 'black';
    return {
      source: 'Lichess',
      white: wName, black: bName, whiteElo: w.rating, blackElo: b.rating,
      myColor,
      result: !g.winner ? 'draw' : (g.winner === myColor ? 'win' : 'loss'),
      resultText: !g.winner ? '和' : (g.winner === myColor ? '勝' : '負'),
      speed: g.speed,
      date: new Date(g.createdAt),
      url: `https://lichess.org/${g.id}`,
      pgn: g.pgn,
    };
  });
}

// 貼上的是網址：Lichess 對局可直接抓 PGN
export function parseGameUrl(text) {
  const s = (text || '').trim();
  const li = s.match(/^https?:\/\/(?:www\.)?lichess\.org\/([a-zA-Z0-9]{8})/);
  if (li) return { site: 'lichess', id: li[1] };
  const cc = s.match(/^https?:\/\/(?:www\.)?chess\.com\/(?:[a-z-]+\/)?game\/(?:live|daily)\/(\d+)/i)
    || s.match(/^https?:\/\/(?:www\.)?chess\.com\/(?:analysis\/)?game\/(?:live|daily)\/(\d+)/i);
  if (cc) return { site: 'chesscom', id: cc[1] };
  return null;
}

export async function fetchLichessGamePgn(id) {
  const r = await fetch(`https://lichess.org/game/export/${id}?clocks=false&evals=false&opening=true`, {
    headers: { Accept: 'application/x-chess-pgn' },
  });
  if (!r.ok) throw new Error(`抓不到這盤 Lichess 對局（${r.status}）`);
  return r.text();
}

export function looksLikePgn(text) {
  const s = (text || '').trim();
  return /\[Event |\[White |\b1\.\s*[a-hNBRQKO]/.test(s);
}
