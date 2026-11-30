// 瀏覽器內的 Stockfish 分析（取代原本 Render 上的 server.py）
// 結果格式和舊版 /analyze API 相同，前端顯示邏輯不用改。
import { Chess } from './vendor/chess.esm.js';

// 多執行緒版實測會卡住，統一用單執行緒版（所有瀏覽器、iPhone 都能跑）
const ENGINE_FILE = 'engine/stockfish-17.1-lite-single-03e3232.js';
const MATE_SCORE = 30000;

export const MINI_OPENING_BOOK = {
  "1. e4 e5 2. Nf3 Nc6 3. Bb5": { en: "Ruy Lopez", zh: "西班牙開局", ply: 5 },
  "1. e4 e5 2. Nf3 Nc6 3. Bc4": { en: "Italian Game", zh: "義大利開局", ply: 5 },
  "1. d4 Nf6 2. c4 e6 3. Nc3 Bb4": { en: "Nimzo-Indian Defense", zh: "尼姆佐-印度防禦", ply: 5 },
  "1. d4 Nf6 2. c4 g6 3. Nc3 Bg7": { en: "King's Indian Defense", zh: "王翼印度防禦", ply: 5 },
  "1. d4 Nf6 2. c4 e6 3. Nf3 b6": { en: "Queen's Indian Defense", zh: "后翼印度防禦", ply: 5 },
  "1. d4 d5 2. c4 dxc4": { en: "Queen's Gambit Accepted", zh: "后翼棄兵 (接受)", ply: 4 },
  "1. d4 d5 2. c4 c6": { en: "Queen's Gambit Declined: Slav Defense", zh: "后翼棄兵 (斯拉夫)", ply: 4 },
  "1. d4 d5 2. c4 e6": { en: "Queen's Gambit Declined: Orthodox Defense", zh: "后翼棄兵 (正統)", ply: 4 },
  "1. e4 e5 2. Nf3 Nc6 3. d4": { en: "Scotch Game", zh: "蘇格蘭開局", ply: 5 },
  "1. e4 e5 2. Nf3 Nc6": { en: "King's Knight Opening", zh: "王翼馬開局", ply: 4 },
  "1. e4 e5 2. Nf3": { en: "King's Knight Opening", zh: "王翼馬開局", ply: 3 },
  "1. e4 e5 2. f4": { en: "King's Gambit", zh: "王翼棄兵", ply: 3 },
  "1. d4 d5 2. c4": { en: "Queen's Gambit", zh: "后翼棄兵", ply: 3 },
  "1. d4 d5 2. Bf4": { en: "London System", zh: "倫敦體系", ply: 3 },
  "1. d4 Nf6 2. Bf4": { en: "London System", zh: "倫敦體系", ply: 3 },
  "1. e4 c5": { en: "Sicilian Defense", zh: "西西里防禦", ply: 2 },
  "1. e4 e6": { en: "French Defense", zh: "法蘭西防禦", ply: 2 },
  "1. e4 c6": { en: "Caro-Kann Defense", zh: "卡羅-卡恩防禦", ply: 2 },
  "1. e4 d5": { en: "Scandinavian Defense", zh: "斯堪地那維亞防禦", ply: 2 },
  "1. e4 d6": { en: "Pirc Defense", zh: "皮爾茨防禦", ply: 2 },
  "1. e4 g6": { en: "Modern Defense", zh: "現代防禦", ply: 2 },
  "1. e4 Nf6": { en: "Alekhine's Defense", zh: "阿廖欣防禦", ply: 2 },
  "1. e4 e5": { en: "Open Game", zh: "開放性開局", ply: 2 },
  "1. d4 d5": { en: "Closed Game", zh: "封閉性開局", ply: 2 },
  "1. d4 Nf6": { en: "Indian Defense", zh: "印度防禦", ply: 2 },
  "1. d4 f5": { en: "Dutch Defense", zh: "荷蘭防禦", ply: 2 },
  "1. c4 e5": { en: "English Opening: Reversed Sicilian", zh: "英國式開局 (反西西里)", ply: 2 },
  "1. c4 c5": { en: "English Opening: Symmetrical", zh: "英國式開局 (對稱)", ply: 2 },
  "1. Nf3 d5": { en: "Réti Opening", zh: "列蒂開局", ply: 2 },
  "1. f4 d5": { en: "Bird's Opening", zh: "伯德開局", ply: 2 },
  "1. e4": { en: "King's Pawn Game", zh: "王兵開局", ply: 1 },
  "1. d4": { en: "Queen's Pawn Game", zh: "后兵開局", ply: 1 },
  "1. Nf3": { en: "Réti Opening", zh: "列蒂開局", ply: 1 },
  "1. c4": { en: "English Opening", zh: "英國式開局", ply: 1 },
  "1. g3": { en: "King's Fianchetto Opening", zh: "王翼側翼開局", ply: 1 },
  "1. f4": { en: "Bird's Opening", zh: "伯德開局", ply: 1 },
};
const UNKNOWN_OPENING = { en: "Unknown Opening", zh: "未知開局", ply: 0 };

export function acplToElo(acpl) {
  if (acpl <= 0) acpl = 1;
  return Math.round(Math.max(800, Math.min(3000, 1800 - (acpl - 70) * 10)));
}

// 白方勝率（0~1）。和 Lichess 相同的換算曲線；殺棋直接視為 0 / 1
export function scoreToWinRate(cp) {
  if (cp >= MATE_SCORE - 1000) return 1;
  if (cp <= -MATE_SCORE + 1000) return 0;
  cp = Math.max(Math.min(cp, 1500), -1500);
  return 1 / (1 + Math.exp(-0.00368208 * cp));
}

// 依「走這步之後，自己勝率掉了多少」分級（跟 chess.com 的 expected points 同概念）。
// 用勝率而不是 centipawn：大優時少贏 2 兵不算失誤、大劣時亂走也不會一直被標大漏著。
export function moveQuality(drop) {
  if (drop <= 0.01) return "Best Move";
  if (drop <= 0.025) return "Excellent";
  if (drop <= 0.05) return "Good";
  if (drop <= 0.10) return "Inaccuracy";
  if (drop <= 0.20) return "Mistake";
  return "Blunder";
}

// 單步準確度（Lichess 公式，輸入是勝率百分點的掉幅）
function moveAccuracy(dropPct) {
  const a = 103.1668 * Math.exp(-0.04354 * Math.max(0, dropPct)) - 3.1669;
  return Math.max(0, Math.min(100, a));
}

// ---------------------------------------------------------------
// Stockfish Web Worker 包裝
// ---------------------------------------------------------------
class Engine {
  constructor() {
    this.threads = 1;
    this.worker = new Worker(ENGINE_FILE);
    this.listeners = new Set();
    this.worker.onmessage = (e) => {
      const line = typeof e.data === 'string' ? e.data : String(e.data);
      for (const fn of [...this.listeners]) fn(line);
    };
    this.worker.onerror = (e) => { console.error('Stockfish 錯誤', e.message || e); };
    this.ready = this.init();
  }
  send(cmd) { this.worker.postMessage(cmd); }
  waitFor(pred, onLine) {
    return new Promise((resolve) => {
      const fn = (line) => {
        if (onLine) onLine(line);
        if (pred(line)) { this.listeners.delete(fn); resolve(line); }
      };
      this.listeners.add(fn);
    });
  }
  async init() {
    const uciok = this.waitFor((l) => l.startsWith('uciok'));
    this.send('uci');
    await uciok;
    this.send('setoption name Hash value 64');
    this.send('ucinewgame');
    await this.isReady();
  }
  async isReady() {
    const r = this.waitFor((l) => l.startsWith('readyok'));
    this.send('isready');
    await r;
  }
  // 回傳 { score: 白方視角 centipawn, best: uci 字串 }
  async analyse(fen, depth, whiteToMove) {
    await this.ready;
    let last = null;
    const done = this.waitFor((l) => l.startsWith('bestmove'), (line) => {
      if (!line.startsWith('info') || line.indexOf(' score ') < 0) return;
      if (/ multipv [2-9]/.test(line)) return;
      const m = line.match(/ score (cp|mate) (-?\d+)/);
      if (!m) return;
      const v = parseInt(m[2], 10);
      if (m[1] === 'cp') last = v;
      else last = v > 0 ? MATE_SCORE - v : (v < 0 ? -MATE_SCORE - v : -MATE_SCORE);
    });
    this.send(`position fen ${fen}`);
    this.send(`go depth ${depth}`);
    const bestLine = await done;
    const best = bestLine.split(/\s+/)[1];
    let score = last == null ? 0 : last;
    if (!whiteToMove) score = -score;
    return { score, best: best && best !== '(none)' ? best : null };
  }
  stop() { this.send('stop'); }
}

let engine = null;
let runId = 0;

export function engineInfo() {
  return engine ? { threads: engine.threads } : null;
}

export function warmUpEngine() {
  if (!engine) engine = new Engine();
  return engine.ready;
}

// 一個 PGN 檔可能有多盤棋，切成陣列
export function splitPgn(text) {
  const clean = text.replace(/\r\n?/g, '\n').trim();
  return clean.split(/\n\s*\n(?=\[Event )/).map((p) => p.trim()).filter(Boolean);
}

function detectOpening(headers, sans) {
  // 1. 開局庫比對（決定前幾手算 Book Move）
  let info = null;
  let prefix = '';
  for (let i = 0; i < Math.min(10, sans.length); i++) {
    const num = Math.floor(i / 2) + 1;
    prefix += i % 2 === 0 ? `${num}. ${sans[i]} ` : `${sans[i]} `;
    const key = prefix.trim();
    if (MINI_OPENING_BOOK[key]) info = MINI_OPENING_BOOK[key];
  }
  const ply = info ? info.ply : 0;
  // 2. 名稱優先用 PGN 標頭（Lichess: Opening；Chess.com: ECOUrl）
  let name = null;
  if (headers.Opening) name = { en: headers.Opening, zh: '' };
  else if (headers.ECOUrl) {
    const slug = headers.ECOUrl.split('/').pop() || '';
    if (slug) name = { en: decodeURIComponent(slug).replace(/-/g, ' '), zh: '' };
  }
  if (name && info && name.en.startsWith(info.en)) name.zh = info.zh;
  if (!name) name = info ? { en: info.en, zh: info.zh } : { en: UNKNOWN_OPENING.en, zh: UNKNOWN_OPENING.zh };
  return { name, ply };
}

function uciToSan(fen, uci) {
  try {
    const c = new Chess(fen);
    const mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || undefined });
    return mv ? mv.san : uci;
  } catch (e) { return uci; }
}

function terminalScore(fen) {
  const c = new Chess(fen);
  if (c.isCheckmate()) return c.turn() === 'w' ? -MATE_SCORE : MATE_SCORE;
  if (c.isDraw() || c.isStalemate()) return 0;
  return null;
}

/**
 * 分析一盤棋。
 * @param {string} pgnText
 * @param {{depth:number, onProgress?:(done:number,total:number)=>void}} opts
 */
export async function analyzePgn(pgnText, opts = {}) {
  const depth = opts.depth || 14;
  const myRun = ++runId;

  const game = new Chess();
  try {
    game.loadPgn(pgnText);
  } catch (e) {
    return { error: '無法解析 PGN：' + (e && e.message ? e.message : e) };
  }
  const headers = game.getHeaders ? game.getHeaders() : game.header();
  const history = game.history({ verbose: true });
  if (history.length === 0) return { error: '這份 PGN 沒有任何棋步。' };

  const startFen = history[0].before;
  const fens = [startFen, ...history.map((m) => m.after)];
  const sans = history.map((m) => m.san);
  const { name: openingName, ply: bookPly } = detectOpening(headers, sans);

  if (!engine) engine = new Engine();
  await engine.ready;
  if (myRun !== runId) return { cancelled: true };
  engine.send('ucinewgame');
  await engine.isReady();

  // 每個局面只分析一次：evals[i] = 第 i 個局面的評分與最佳著
  const evals = new Array(fens.length);
  for (let i = 0; i < fens.length; i++) {
    if (myRun !== runId) return { cancelled: true };
    const term = terminalScore(fens[i]);
    if (term !== null) evals[i] = { score: term, best: null };
    else evals[i] = await engine.analyse(fens[i], depth, fens[i].split(' ')[1] === 'w');
    if (opts.onProgress) opts.onProgress(i + 1, fens.length);
  }

  const summary = {};
  for (const p of ['White', 'Black']) {
    summary[p] = { "Book Move": 0, "Best Move": 0, Excellent: 0, Good: 0, Inaccuracy: 0, Mistake: 0, Blunder: 0, total_loss: 0, move_count: 0, acpl: 0, elo: 0, accuracy: 0, acc_sum: 0, acc_n: 0 };
  }

  // centipawn 損失只拿來算 ACPL；殺棋分數夾到 ±1000，避免一步就把平均拉爆
  const clamp = (s) => Math.max(-1000, Math.min(1000, s));
  const fullmove = parseInt(startFen.split(' ')[5] || '1', 10);
  const blackFirst = startFen.split(' ')[1] === 'b';

  const analysis = history.map((mv, i) => {
    const isWhite = mv.color === 'w';
    const player = isWhite ? 'White' : 'Black';
    const before = evals[i];
    const after = evals[i + 1];
    let quality;
    let bestSan = null, bestFrom = null, bestTo = null;
    // 走這步的人視角的勝率
    const pov = (score) => (isWhite ? scoreToWinRate(score) : 1 - scoreToWinRate(score));
    const winBefore = pov(before.score);
    const winAfter = pov(after.score);
    let drop = Math.max(0, winBefore - winAfter);

    if (before.best) {
      bestSan = uciToSan(fens[i], before.best);
      bestFrom = before.best.slice(0, 2);
      bestTo = before.best.slice(2, 4);
    }
    const playedBest = !!before.best && before.best.slice(0, 4) === mv.from + mv.to &&
      (before.best.length < 5 || before.best[4] === (mv.promotion || ''));

    if (i < bookPly) {
      quality = 'Book Move';
      summary[player]['Book Move'] += 1;
    } else {
      if (playedBest) drop = 0;
      quality = moveQuality(drop);
      // 原本沒有被強制將死，走完卻變成會被將死 → 一律算大漏著
      const moverMatedAfter = isWhite ? after.score <= -MATE_SCORE + 1000 : after.score >= MATE_SCORE - 1000;
      const moverMatedBefore = isWhite ? before.score <= -MATE_SCORE + 1000 : before.score >= MATE_SCORE - 1000;
      if (!playedBest && moverMatedAfter && !moverMatedBefore) quality = 'Blunder';
      const cpLoss = playedBest ? 0 : Math.max(0, isWhite ? clamp(before.score) - clamp(after.score) : clamp(after.score) - clamp(before.score));
      summary[player].move_count += 1;
      summary[player].total_loss += cpLoss;
      summary[player][quality] += 1;
    }
    summary[player].acc_sum += moveAccuracy(i < bookPly ? 0 : drop * 100);
    summary[player].acc_n += 1;

    const wr = scoreToWinRate(after.score);
    return {
      move_number: fullmove + Math.floor((i + (blackFirst ? 1 : 0)) / 2),
      color: player,
      move: mv.san,
      fen: mv.after,
      fen_before: fens[i],
      score_cp: after.score,
      score_before: before.score,
      win_rate_white: Math.round(wr * 1000) / 10,
      win_rate_black: Math.round((1 - wr) * 1000) / 10,
      win_drop: Math.round(drop * 1000) / 10,
      move_quality: quality,
      played_best: playedBest,
      best_move: bestSan,
      best_move_uci: before.best,
      best_move_from: bestFrom,
      best_move_to: bestTo,
      actual_move_from: mv.from,
      actual_move_to: mv.to,
      piece: mv.piece,
      captured: mv.captured || null,
      is_check: mv.san.includes('+') || mv.san.includes('#'),
      is_mate: mv.san.includes('#'),
      is_capture: !!mv.captured,
      is_castle: mv.san.startsWith('O-O'),
    };
  });

  for (const p of ['White', 'Black']) {
    const s = summary[p];
    if (s.move_count > 0) s.acpl = Math.round(s.total_loss / s.move_count);
    s.accuracy = s.acc_n ? Math.round(s.acc_sum / s.acc_n * 10) / 10 : 0;
    s.elo = acplToElo(s.acpl);
    delete s.acc_sum; delete s.acc_n;
  }

  return { status: 'success', analysis, summary, opening_name: openingName, start_fen: startFen, headers };
}

// 試走模式用：分析單一局面，回傳 { score: 白方視角 cp, best: uci }
let evalChain = Promise.resolve();
export function evalPosition(fen, depth = 12) {
  if (!engine) engine = new Engine();
  const job = evalChain.then(() => {
    const term = terminalScore(fen);
    if (term !== null) return { score: term, best: null };
    return engine.analyse(fen, depth, fen.split(' ')[1] === 'w');
  });
  evalChain = job.catch(() => {});
  return job;
}

export function cancelAnalysis() {
  runId++;
  if (engine) engine.stop();
}
