// 西洋棋復盤 — 前端
import { analyzePgn, cancelAnalysis, splitPgn, warmUpEngine, evalPosition, scoreToWinRate } from './js/analyzer.js';
import { Chess } from './js/vendor/chess.esm.js';
import { initAccount, onAccountChange, renderSignInButton, signOut, user, api } from './js/account.js';
import { fetchChessComGames, fetchLichessGames, parseGameUrl, fetchLichessGamePgn, looksLikePgn } from './js/importers.js';
import { Board, START_FEN, material } from './js/board.js';
import { PIECE_SETS, BOARD_THEMES, pieceSrc } from './js/pieces.js';
import { mascotSVG, MOOD_BY_QUALITY } from './js/mascot.js';

const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

function store(key, val) {
  try {
    if (val === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, val);
  } catch (e) { return null; }
}

const settings = {
  boardTheme: store('boardTheme2') || 'mist',
  pieceSet: store('pieceSet') || 'round',
  depth: store('depth') || '14',
  sound: store('sound') !== '0',
  coords: store('coords') !== '0',
  autoBest: store('autoBest') !== '0',
  trialAuto: store('trialAuto') !== '0',
};
if (!BOARD_THEMES.some((t) => t.id === settings.boardTheme)) settings.boardTheme = 'mist';
if (!PIECE_SETS.some((p) => p.id === settings.pieceSet)) settings.pieceSet = 'round';

const state = {
  data: [],          // 每一步的分析結果
  summary: null,
  headers: {},
  meta: null,
  startFen: START_FEN,
  idx: -1,
  showBest: false,
  trial: null,       // 試走模式
  analyzing: false,
  opening: null,
};

// ---------------------------------------------------------------
// 分類圖示
// ---------------------------------------------------------------
const ICON_BOOK = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="round"><path d="M4 5.5C6.5 4 9.5 4 12 6c2.5-2 5.5-2 8-.5V19c-2.5-1.5-5.5-1.5-8 .5-2.5-2-5.5-2-8-.5z"/><path d="M12 6v13"/></svg>';
const ICON_THUMB = '<svg viewBox="0 0 24 24" fill="#fff"><path d="M2 10h4v11H2zM8 21V10l5-8c1.6 0 2.6 1.2 2.3 2.8L14.6 9H20c1.2 0 2.1 1.1 1.9 2.3l-1.4 7.6c-.2 1.2-1.2 2.1-2.4 2.1z"/></svg>';
const Q = {
  'Book Move': { label: '開局', cls: 'q-book', icon: ICON_BOOK },
  'Best Move': { label: '最佳', cls: 'q-best', icon: '★' },
  'Excellent': { label: '很好', cls: 'q-excellent', icon: ICON_THUMB },
  'Good': { label: '不錯', cls: 'q-good', icon: '✓' },
  'Inaccuracy': { label: '不精確', cls: 'q-inaccuracy', icon: '?!' },
  'Mistake': { label: '失誤', cls: 'q-mistake', icon: '?' },
  'Blunder': { label: '大漏著', cls: 'q-blunder', icon: '??' },
};
const Q_ORDER = ['Best Move', 'Excellent', 'Good', 'Book Move', 'Inaccuracy', 'Mistake', 'Blunder'];
const isError = (q) => q === 'Inaccuracy' || q === 'Mistake' || q === 'Blunder';
const qi = (q) => (Q[q] ? `<span class="qi ${Q[q].cls}" title="${Q[q].label}">${Q[q].icon}</span>` : '');

function esc(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

// ---------------------------------------------------------------
// 初始化
// ---------------------------------------------------------------
let inited = false;
let board;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else setTimeout(init, 0);

function init() {
  if (inited) return;
  inited = true;
  $('#logo').innerHTML = mascotSVG('happy');
  $('#hello-mascot').innerHTML = mascotSVG('wave');

  board = new Board($('#board'), { pieceSet: settings.pieceSet, coords: settings.coords });
  board.el.classList.add('t-' + settings.boardTheme);
  board.setPosition(START_FEN, false);
  renderPlayers();
  setEval(50, null);

  // 主題
  applyTheme(store('theme') || 'auto');
  $('#theme-button').addEventListener('click', cycleTheme);
  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMq = () => { if ((store('theme') || 'auto') === 'auto') applyTheme('auto'); };
    mq.addEventListener ? mq.addEventListener('change', onMq) : mq.addListener(onMq);
  }

  // 面板分頁
  $$('.ptabs button').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
  $$('.src-tabs button').forEach((b) => b.addEventListener('click', () => switchSrc(b.dataset.src)));
  switchSrc(store('tab') || 'chesscom');
  $('#chesscom-user').value = store('chesscomUser') || '';
  $('#lichess-user').value = store('lichessUser') || '';
  $('#chesscom-form').addEventListener('submit', (e) => { e.preventDefault(); loadGameList('chesscom'); });
  $('#lichess-form').addEventListener('submit', (e) => { e.preventDefault(); loadGameList('lichess'); });
  $('#view-import').addEventListener('click', (e) => {
    const item = e.target.closest('.game-item');
    if (!item || !item._game) return;
    if (e.target.closest('.del')) { deleteMine(item); return; }
    $$('.game-item').forEach((n) => n.classList.remove('current'));
    item.classList.add('current');
    $('#pgn-text').value = item._game.pgn;
    runAnalysis(item._game.pgn, item._game);
  });
  $('#analyze-pgn').addEventListener('click', startPgnAnalysis);
  $('#pgn-file').addEventListener('change', function () {
    const f = this.files && this.files[0];
    if (f) readPgnFile(f);
  });
  const drop = $('#file-drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('drag'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('drag');
    const f = e.dataTransfer && e.dataTransfer.files[0];
    if (f) readPgnFile(f);
  });

  // 導覽
  $('#nav-first').addEventListener('click', () => go(-1));
  $('#nav-prev').addEventListener('click', () => go(state.idx - 1));
  $('#nav-next').addEventListener('click', () => go(state.idx + 1));
  $('#nav-last').addEventListener('click', () => go(state.data.length - 1));
  $('#nav-flip').addEventListener('click', flip);
  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input, textarea, select') || $('#settings').open) return;
    if (!state.data.length) return;
    const k = e.key;
    if (k === 'ArrowLeft') go(state.idx - 1);
    else if (k === 'ArrowRight') go(state.idx + 1);
    else if (k === 'Home') go(-1);
    else if (k === 'End') go(state.data.length - 1);
    else if (k === 'f' || k === 'F') flip();
    else return;
    e.preventDefault();
  });
  $('#moves').addEventListener('click', onMoveClick);
  $('#strip').addEventListener('click', onMoveClick);
  $('#coach-bubble').addEventListener('click', (e) => {
    if (e.target.closest('#show-best')) toggleBest();
    if (e.target.closest('#go-next')) go(state.idx + 1);
    if (e.target.closest('#try-best')) startTrial();
    if (e.target.closest('#trial-undo')) trialUndo();
    if (e.target.closest('#trial-hint')) { state.trial.hint = !state.trial.hint; renderTrial(); }
    if (e.target.closest('#trial-auto')) {
      settings.trialAuto = !settings.trialAuto; store('trialAuto', settings.trialAuto ? '1' : '0');
      state.trial.auto = settings.trialAuto; afterTrialMove();
    }
    if (e.target.closest('#trial-exit')) exitTrial();
  });
  document.addEventListener('click', (e) => {
    const g = e.target.closest('.eval-graph');
    if (!g || !state.data.length) return;
    const r = g.getBoundingClientRect();
    const n = state.data.length;
    go(Math.max(0, Math.min(n - 1, Math.round((e.clientX - r.left) / r.width * (n - 1)))));
    if (g.closest('#view-summary')) showView('review');
  });
  // 手機上在棋盤左右滑動切換棋步
  let tx = null, ty = null;
  board.el.addEventListener('touchstart', (e) => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  board.el.addEventListener('touchend', (e) => {
    if (tx == null || !state.data.length || state.trial) { tx = null; return; }
    const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) go(state.idx + (dx < 0 ? 1 : -1));
    tx = null;
  });

  setupSettings();
  setupPwa();
  setupAccount();
  handleIncoming();
}

function readPgnFile(f) {
  $('#file-name').textContent = f.name;
  f.text().then((t) => { $('#pgn-text').value = t; });
}

// ---------------------------------------------------------------
// 分頁
// ---------------------------------------------------------------
function showView(v) {
  $$('.ptabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
  $$('.pview').forEach((p) => p.classList.toggle('active', p.id === 'view-' + v));
  $('#nav').hidden = v !== 'review' && window.innerWidth > 960;
  if (v === 'review') requestAnimationFrame(() => scrollToSel(true));
}

function switchSrc(src) {
  if (!['chesscom', 'lichess', 'pgn', 'mine'].includes(src)) src = 'chesscom';
  $$('.src-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.src === src));
  $$('.src-panel').forEach((p) => p.classList.toggle('active', p.id === 'src-' + src));
  store('tab', src);
  if (src === 'mine') loadMine();
}

function setStatus(msg, isError) {
  const s = $('#status');
  s.textContent = msg || '';
  s.classList.toggle('error', !!isError);
}

// ---------------------------------------------------------------
// 匯入
// ---------------------------------------------------------------
const SPEED_ZH = { bullet: '子彈', blitz: '快棋', rapid: '快速', daily: '每日', classical: '慢棋', correspondence: '通信', ultraBullet: '超快' };

async function loadGameList(site) {
  const input = $(site === 'chesscom' ? '#chesscom-user' : '#lichess-user');
  const list = $(site === 'chesscom' ? '#chesscom-list' : '#lichess-list');
  const user = input.value.trim();
  if (!user) { input.focus(); return; }
  input.blur();
  store(site === 'chesscom' ? 'chesscomUser' : 'lichessUser', user);
  setStatus('');
  list.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
  setHello('think', '我去 ' + (site === 'chesscom' ? 'Chess.com' : 'Lichess') + ' 找找看…');
  try {
    const games = site === 'chesscom' ? await fetchChessComGames(user) : await fetchLichessGames(user);
    list.innerHTML = '';
    if (!games.length) { setHello('hmm', '這個帳號最近沒有標準西洋棋對局耶。'); return; }
    for (const g of games) {
      const d = g.date;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'game-item';
      btn.innerHTML =
        `<span class="res ${g.result}">${g.result === 'win' ? '勝' : g.result === 'draw' ? '和' : '負'}</span>` +
        `<div class="gi"><div class="pl">${esc(g.white)}${g.whiteElo ? ` <span class="elo">${g.whiteElo}</span>` : ''} vs ${esc(g.black)}${g.blackElo ? ` <span class="elo">${g.blackElo}</span>` : ''}</div>` +
        `<div class="meta">${esc(SPEED_ZH[g.speed] || g.speed || '')}．${d.getMonth() + 1}/${d.getDate()}．${esc(g.resultText)}．你執${g.myColor === 'white' ? '白' : '黑'}</div></div>` +
        `<svg class="go" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9 5l7 7-7 7"/></svg>`;
      btn._game = g;
      list.appendChild(btn);
    }
    setHello('happy', `找到 <b>${games.length}</b> 盤！點一盤，我馬上幫你分析。`);
  } catch (err) {
    console.error(err);
    list.innerHTML = '';
    setHello('sad', esc(err && err.message ? err.message : '抓取失敗，請稍後再試。'));
  }
}

function setHello(mood, html) {
  $('#hello-mascot').innerHTML = mascotSVG(mood);
  $('#hello-text').innerHTML = html;
}

async function handleIncoming() {
  const params = new URLSearchParams(location.search);
  const text = [params.get('pgn'), params.get('text'), params.get('url'), params.get('title')].filter(Boolean).join('\n');
  if (params.get('chesscom')) { switchSrc('chesscom'); $('#chesscom-user').value = params.get('chesscom'); loadGameList('chesscom'); }
  if (params.get('lichess')) { switchSrc('lichess'); $('#lichess-user').value = params.get('lichess'); loadGameList('lichess'); }
  if (text) {
    history.replaceState(null, '', location.pathname);
    switchSrc('pgn');
    $('#pgn-text').value = text;
    startPgnAnalysis();
  }
  if ('launchQueue' in window) {
    window.launchQueue.setConsumer(async (lp) => {
      if (!lp.files || !lp.files.length) return;
      const file = await lp.files[0].getFile();
      switchSrc('pgn');
      $('#pgn-text').value = await file.text();
      startPgnAnalysis();
    });
  }
}

async function startPgnAnalysis() {
  let raw = ($('#pgn-text').value || '').trim();
  const fi = $('#pgn-file');
  if (!raw && fi.files && fi.files.length) raw = (await fi.files[0].text()).trim();
  if (!raw) { switchSrc('pgn'); setStatus('請貼上 PGN、選一個 .pgn 檔，或從 Chess.com / Lichess 挑一盤。', true); return; }
  const urlMatch = raw.match(/https?:\/\/\S+/);
  const link = urlMatch ? parseGameUrl(urlMatch[0]) : null;
  if (link && !looksLikePgn(raw)) {
    if (link.site === 'lichess') {
      try {
        setStatus('正在從 Lichess 下載這盤棋…');
        raw = (await fetchLichessGamePgn(link.id)).trim();
        $('#pgn-text').value = raw;
      } catch (e) { setStatus(e.message, true); return; }
    } else {
      switchSrc('chesscom');
      setStatus('Chess.com 單盤網址沒辦法直接讀：請輸入帳號從清單挑，或在對局頁按「分享 → PGN → 複製」再貼上。', true);
      return;
    }
  }
  const games = splitPgn(raw);
  setStatus(games.length > 1 ? `這份 PGN 有 ${games.length} 盤棋，先分析第 1 盤。` : '');
  runAnalysis(games[0] || raw);
}

// ---------------------------------------------------------------
// 分析
// ---------------------------------------------------------------
async function runAnalysis(pgn, meta) {
  if (state.analyzing) cancelAnalysis();
  state.analyzing = true;
  state.meta = meta || null;
  state.data = [];
  state.idx = -1;
  state.showBest = false;

  const sum = $('#view-summary');
  sum.innerHTML = `<div class="analyzing"><div class="m">${mascotSVG('think')}</div><h3>兵兵正在想…</h3>` +
    `<p id="an-msg">第一次使用要下載約 7MB 的 Stockfish 引擎，之後會存在裝置上，離線也能用。</p>` +
    `<div class="progress"><div id="an-bar"></div></div></div>`;
  enableTabs(true, false);
  showView('summary');
  document.body.classList.add('has-game');
  if (window.innerWidth <= 960) window.scrollTo({ top: 0, behavior: 'smooth' });

  const started = Date.now();
  try {
    await warmUpEngine();
    const depth = parseInt(settings.depth, 10) || 14;
    const data = await analyzePgn(pgn, {
      depth,
      onProgress: (done, total) => {
        const bar = $('#an-bar');
        if (bar) bar.style.width = Math.round(done / total * 100) + '%';
        const msg = $('#an-msg');
        if (msg) msg.textContent = `分析第 ${done} / ${total} 個局面`;
      },
    });
    if (data.cancelled) return;
    if (data.error) { analysisFailed(data.error); return; }
    state.data = data.analysis;
    state.summary = data.summary;
    state.headers = data.headers || {};
    state.startFen = data.start_fen;
    state.opening = data.opening_name;
    orientForPlayer();
    renderPlayers();
    renderSummary(Math.round((Date.now() - started) / 1000));
    renderMoves();
    drawGraphs();
    enableTabs(true, true);
    go(-1, true);
    saveGame(pgn, data);
  } catch (err) {
    console.error(err);
    analysisFailed(String(err && err.message || err));
  } finally {
    state.analyzing = false;
  }
}

function analysisFailed(msg) {
  $('#view-summary').innerHTML = `<div class="analyzing"><div class="m">${mascotSVG('sad')}</div><h3>這盤沒辦法分析</h3><p>${esc(msg)}</p>` +
    `<button class="btn" type="button" id="back-import">回去選別盤</button></div>`;
  $('#back-import').addEventListener('click', () => showView('import'));
  enableTabs(true, false);
  if (!state.data.length) document.body.classList.remove('has-game');
}

function enableTabs(summary, review) {
  $('.ptabs [data-view="summary"]').disabled = !summary;
  $('.ptabs [data-view="review"]').disabled = !review;
}

function myColor() {
  if (state.meta && state.meta.myColor) return state.meta.myColor;
  const h = state.headers;
  const users = [store('chesscomUser'), store('lichessUser')].filter(Boolean).map((u) => u.toLowerCase());
  if (h.Black && users.includes(String(h.Black).toLowerCase())) return 'black';
  if (h.White && users.includes(String(h.White).toLowerCase())) return 'white';
  return null;
}

function orientForPlayer() {
  board.setOrientation(myColor() === 'black' ? 'black' : 'white');
  syncEvalOrientation();
}

function names() {
  const h = state.headers;
  const known = (v) => (v && v !== '?' ? v : '');
  return {
    white: known(h.White) || (state.meta && state.meta.white) || '白方',
    black: known(h.Black) || (state.meta && state.meta.black) || '黑方',
    whiteElo: h.WhiteElo && h.WhiteElo !== '?' ? h.WhiteElo : (state.meta && state.meta.whiteElo) || '',
    blackElo: h.BlackElo && h.BlackElo !== '?' ? h.BlackElo : (state.meta && state.meta.blackElo) || '',
  };
}

// ---------------------------------------------------------------
// 總結
// ---------------------------------------------------------------
function renderSummary(secs) {
  const S = state.summary;
  const n = names();
  const me = myColor();
  const W = S.White, B = S.Black;
  let line;
  if (me) {
    const mine = me === 'white' ? W : B;
    const errs = mine.Blunder + mine.Mistake;
    line = `你這盤的準確度是 <b>${mine.accuracy.toFixed(1)}%</b>。` +
      (mine.Blunder ? `有 <b class="qtext q-blunder">${mine.Blunder} 個大漏著</b>，我們一起看看。` :
        errs ? `沒有大漏著，但有 ${mine.Mistake} 個失誤可以再想想。` : '沒有失誤，下得很穩！');
  } else {
    line = `白方準確度 <b>${W.accuracy.toFixed(1)}%</b>，黑方 <b>${B.accuracy.toFixed(1)}%</b>。`;
  }
  const mood = me ? ((me === 'white' ? W : B).Blunder ? 'hmm' : 'great') : 'happy';
  const card = (side, d, nm) =>
    `<div class="ac ${side === 'white' ? 'w' : 'b'}${me === side ? ' me' : ''}"><div class="who">${side === 'white' ? '♔' : '♚'} ${esc(nm)}</div>` +
    `<div class="num">${d.accuracy.toFixed(1)}<small>%</small></div><div class="sub">準確度．ACPL ${d.acpl}</div></div>`;
  let rows = '';
  for (const k of Q_ORDER) {
    rows += `<tr><td class="n${W[k] ? '' : ' zero'}">${W[k]}</td><td><div class="lab">${qi(k)}<span class="qtext ${Q[k].cls}">${Q[k].label}</span></div></td><td class="n${B[k] ? '' : ' zero'}">${B[k]}</td></tr>`;
  }
  const o = state.opening || { en: 'Unknown Opening', zh: '未知開局' };
  const oname = esc(o.zh && o.zh !== o.en ? `${o.zh}（${o.en}）` : o.en);
  $('#view-summary').innerHTML =
    `<div class="coach"><div class="m">${mascotSVG(mood)}</div><div class="bubble">${line}</div></div>` +
    `<div class="acc">${card('white', W, n.white)}${card('black', B, n.black)}</div>` +
    `<svg class="eval-graph" viewBox="0 0 300 64" preserveAspectRatio="none" aria-label="勝率走勢，點一下跳到那一步"></svg>` +
    `<table class="qtable"><thead><tr><th>白</th><th></th><th>黑</th></tr></thead><tbody>${rows}</tbody></table>` +
    `<div class="opening">開局：<b>${oname}</b>．分析花了 ${secs} 秒</div>` +
    `<button class="btn btn-primary btn-big" id="start-review" type="button">開始復盤</button>`;
  $('#start-review').addEventListener('click', () => {
    showView('review');
    if (window.innerWidth <= 960) window.scrollTo({ top: 0, behavior: 'smooth' });
    if (state.idx < 0) go(0);
  });
}

// ---------------------------------------------------------------
// 棋譜
// ---------------------------------------------------------------
function renderMoves() {
  const rows = {};
  const order = [];
  state.data.forEach((m, i) => {
    if (!rows[m.move_number]) { rows[m.move_number] = {}; order.push(m.move_number); }
    rows[m.move_number][m.color] = i;
  });
  const cell = (i) => {
    if (i === undefined) return '<div class="mv empty"></div>';
    const m = state.data[i];
    return `<div class="mv" data-i="${i}">${isError(m.move_quality) ? qi(m.move_quality) : ''}${esc(m.move)}</div>`;
  };
  $('#moves').innerHTML = order.map((num) =>
    `<div class="mrow"><div class="no">${num}.</div>${cell(rows[num].White)}${cell(rows[num].Black)}</div>`).join('');
  $('#strip').innerHTML = state.data.map((m, i) =>
    `<div class="mv" data-i="${i}">${m.color === 'White' ? `<span class="no">${m.move_number}.</span>` : (i === 0 ? `<span class="no">${m.move_number}…</span>` : '')}` +
    `${isError(m.move_quality) ? qi(m.move_quality) : ''}${esc(m.move)}</div>`).join('');
}

function onMoveClick(e) {
  const mv = e.target.closest('.mv[data-i]');
  if (mv) go(parseInt(mv.dataset.i, 10));
}

function scrollToSel(instant) {
  const behavior = instant ? 'auto' : 'smooth';
  const sel = $('#moves .mv.sel');
  const box = $('#moves');
  if (sel && box.offsetParent) {
    const top = sel.offsetTop - box.clientHeight / 2 + sel.offsetHeight / 2;
    box.scrollTo({ top: Math.max(0, top), behavior });
  } else if (box.offsetParent) box.scrollTo({ top: 0, behavior });
  const ss = $('#strip .mv.sel');
  const strip = $('#strip');
  if (strip.offsetParent) {
    const left = ss ? ss.offsetLeft - strip.clientWidth / 2 + ss.offsetWidth / 2 : 0;
    strip.scrollTo({ left: Math.max(0, left), behavior });
  }
}

// ---------------------------------------------------------------
// 走到第 i 步（-1 = 開始局面）
// ---------------------------------------------------------------
function go(i, force) {
  if (!state.data.length) return;
  if (state.trial) { state.trial = null; board.setMovable(null); force = true; }
  i = Math.max(-1, Math.min(state.data.length - 1, i));
  if (i === state.idx && !force) return;
  const forward = i === state.idx + 1;
  state.idx = i;
  const m = state.data[i];
  state.showBest = !!(m && settings.autoBest && isError(m.move_quality) && m.best_move_uci);
  renderPosition(forward && !force);
  $$('.mv.sel').forEach((n) => n.classList.remove('sel'));
  $$(`.mv[data-i="${i}"]`).forEach((n) => n.classList.add('sel'));
  scrollToSel();
  updateGraphMarkers();
}

function renderPosition(animate) {
  const i = state.idx;
  const m = state.data[i];
  board.clearManual();
  if (!m) {
    board.setPosition(state.startFen, false);
    board.setHighlights([]);
    board.setArrows([]);
    board.setBadge(null);
    setEval(50, null);
    renderCoach();
    renderPlayers();
    return;
  }
  if (state.showBest && m.best_move_uci) {
    // 回到走這步之前的局面，畫出應該下的那一步
    board.setPosition(m.fen_before, true);
    board.setHighlights([{ sq: m.best_move_from, cls: 'hl-best' }, { sq: m.best_move_to, cls: 'hl-best' }]);
    board.setArrows([{ from: m.best_move_from, to: m.best_move_to, color: 'best' }]);
    board.setBadge(m.best_move_to, qi('Best Move'));
  } else {
    board.setPosition(m.fen, animate || i === state.idx);
    const hl = [{ sq: m.actual_move_from, cls: 'hl-move' }, { sq: m.actual_move_to, cls: 'hl-move' }];
    if (m.is_check) {
      const k = kingSquare(m.fen, m.color === 'White' ? 'b' : 'w');
      if (k) hl.push({ sq: k, cls: 'hl-check' });
    }
    board.setHighlights(hl);
    board.setArrows([]);
    board.setBadge(m.actual_move_to, qi(m.move_quality));
    if (settings.sound) playSound(m.is_check ? 'check-sound' : 'move-sound');
  }
  setEval(m.win_rate_white, m.score_cp);
  renderCoach();
  renderPlayers();
}

function toggleBest() {
  const m = state.data[state.idx];
  if (!m || !m.best_move_uci) return;
  state.showBest = !state.showBest;
  renderPosition(false);
}

// ---------------------------------------------------------------
// 試走：從更好的走法接著下，看會怎麼發展
// ---------------------------------------------------------------
function uciMove(game, uci) {
  try { return game.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] || 'q' }); } catch (e) { return null; }
}

function startTrial() {
  const m = state.data[state.idx];
  if (!m || !m.best_move_uci) return;
  const game = new Chess(m.fen_before);
  const mv = uciMove(game, m.best_move_uci);
  if (!mv) return;
  state.trial = {
    game, startFen: m.fen_before, me: m.color === 'White' ? 'w' : 'b',
    auto: settings.trialAuto, last: mv, score: null, best: null, hint: false, thinking: false, token: 0,
  };
  state.showBest = false;
  board.clearManual();
  board.setBadge(null);
  board.setArrows([]);
  board.setPosition(game.fen(), true);
  if (settings.sound) playSound('move-sound');
  afterTrialMove();
}

function exitTrial() {
  state.trial = null;
  board.setMovable(null);
  state.showBest = !!(state.data[state.idx] && state.data[state.idx].best_move_uci && settings.autoBest);
  renderPosition(false);
}

function trialMover(t) {
  return {
    targets: (sq) => {
      if (t.thinking || t.game.isGameOver()) return [];
      if (t.auto && t.game.turn() !== t.me) return [];
      const p = t.game.get(sq);
      if (!p || p.color !== t.game.turn()) return [];
      return t.game.moves({ square: sq, verbose: true }).map((x) => x.to);
    },
    move: (from, to) => {
      let mv;
      try { mv = t.game.move({ from, to, promotion: 'q' }); } catch (e) { return; }
      t.last = mv; t.hint = false;
      board.setPosition(t.game.fen(), true);
      if (settings.sound) playSound(t.game.inCheck() ? 'check-sound' : 'move-sound');
      afterTrialMove();
    },
  };
}

async function afterTrialMove() {
  const t = state.trial;
  if (!t) return;
  const tok = ++t.token;
  t.thinking = true;
  renderTrial();
  const ev = await evalPosition(t.game.fen(), Math.min(parseInt(settings.depth, 10) || 12, 14));
  if (state.trial !== t || tok !== t.token) return;
  t.score = ev.score; t.best = ev.best; t.thinking = false;
  if (t.auto && !t.game.isGameOver() && t.game.turn() !== t.me && ev.best) {
    const r = uciMove(t.game, ev.best);
    if (r) {
      t.last = r;
      board.setPosition(t.game.fen(), true);
      if (settings.sound) playSound(t.game.inCheck() ? 'check-sound' : 'move-sound');
      return afterTrialMove();
    }
  }
  renderTrial();
}

function trialUndo() {
  const t = state.trial;
  if (!t) return;
  const h = t.game.history().length;
  if (h <= 1) return;
  t.game.undo();
  // 電腦幫對手下時，退到輪到自己
  if (t.auto && t.game.turn() !== t.me && t.game.history().length > 1) t.game.undo();
  const hist = t.game.history({ verbose: true });
  t.last = hist[hist.length - 1];
  t.hint = false;
  board.setPosition(t.game.fen(), true);
  afterTrialMove();
}

function renderTrial() {
  const t = state.trial;
  if (!t) return;
  const g = t.game;
  const hl = t.last ? [{ sq: t.last.from, cls: 'hl-move' }, { sq: t.last.to, cls: 'hl-move' }] : [];
  if (g.inCheck()) {
    const k = kingSquare(g.fen(), g.turn());
    if (k) hl.push({ sq: k, cls: 'hl-check' });
  }
  board.setHighlights(hl);
  board.setArrows(t.hint && t.best ? [{ from: t.best.slice(0, 2), to: t.best.slice(2, 4), color: 'best' }] : []);
  board.setMovable(trialMover(t));
  if (t.score !== null) setEval(scoreToWinRate(t.score) * 100, t.score);
  renderTrialCoach();
}

function trialLine(t) {
  const parts = t.startFen.split(' ');
  let n = parseInt(parts[5], 10) || 1;
  let white = parts[1] === 'w';
  const out = [];
  t.game.history().forEach((san, k) => {
    if (white) out.push(`${n}.`);
    else if (k === 0) out.push(`${n}…`);
    out.push(k === 0 ? `<b>${esc(san)}</b>` : esc(san));
    if (!white) n++;
    white = !white;
  });
  return out.join(' ');
}

function renderTrialCoach() {
  const t = state.trial;
  const g = t.game;
  const meName = t.me === 'w' ? '白' : '黑';
  let text, mood = 'think';
  if (g.isCheckmate()) { text = `將死！${g.turn() === 'w' ? '黑' : '白'}方獲勝。`; mood = g.turn() === t.me ? 'sad' : 'great'; }
  else if (g.isGameOver()) { text = '和棋。'; mood = 'happy'; }
  else if (t.thinking) text = t.auto && g.turn() !== t.me ? '對手在想…' : '兵兵在算這個局面…';
  else if (!t.auto) text = `換${g.turn() === 'w' ? '白' : '黑'}方。拖曳或點棋子，兩邊都由你下。`;
  else { text = `換你（${meName}方）。拖曳或點棋子走下一步，電腦會幫對手回應。`; mood = 'happy'; }
  $('#coach-mascot').innerHTML = mascotSVG(mood);
  const canUndo = g.history().length > 1 && !t.thinking;
  $('#coach-bubble').innerHTML =
    `<div class="bh"><span class="qtext q-best">試走</span><span style="font-weight:600;color:var(--muted)">照更好的走法下下去</span>` +
    `<span class="ev">${t.score === null ? '…' : formatEval(t.score)}</span></div>` +
    `<p>${text}</p><p class="trial-line">${trialLine(t)}</p>` +
    `<div class="acts">` +
    `<button type="button" class="btn btn-sm" id="trial-undo"${canUndo ? '' : ' disabled'}>↶ 退一步</button>` +
    `<button type="button" class="btn btn-sm${t.hint ? ' on' : ''}" id="trial-hint"${t.best && !t.thinking ? '' : ' disabled'}>提示</button>` +
    `<button type="button" class="btn btn-sm${t.auto ? ' on' : ''}" id="trial-auto">電腦下對手</button>` +
    `<button type="button" class="btn btn-sm" id="trial-exit">回到對局</button></div>`;
}

function kingSquare(fen, color) {
  const rows = fen.split(' ')[0].split('/');
  const target = color === 'w' ? 'K' : 'k';
  for (let r = 0; r < 8; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (/\d/.test(ch)) { f += +ch; continue; }
      if (ch === target) return 'abcdefgh'[f] + (8 - r);
      f++;
    }
  }
  return null;
}

function playSound(id) {
  try {
    const s = document.getElementById(id);
    if (s) { s.currentTime = 0; s.play().catch(() => {}); }
  } catch (e) { /* 沒聲音就算了 */ }
}

// ---------------------------------------------------------------
// 教練（兵兵）說明
// ---------------------------------------------------------------
function renderCoach() {
  if (state.trial) return renderTrialCoach();
  const i = state.idx;
  const m = state.data[i];
  const bub = $('#coach-bubble');
  if (!m) {
    $('#coach-mascot').innerHTML = mascotSVG('wave');
    bub.innerHTML = `<div class="bh">準備好了！</div><p>按 <b>▶</b> 從第一步開始。錯的地方我會說應該怎麼下。</p>` +
      `<div class="acts"><button class="btn btn-sm btn-primary" id="go-next" type="button">開始 ▶</button></div>`;
    return;
  }
  const q = m.move_quality;
  const info = Q[q];
  const who = m.color === 'White' ? '白' : '黑';
  const moveName = `${m.move_number}${m.color === 'White' ? '.' : '…'} ${m.move}`;
  const best = m.best_move ? `<b>${esc(m.best_move)}</b>` : '';
  const drop = m.win_drop >= 1 ? `，${who}方勝率少了 ${Math.round(m.win_drop)}%` : '';
  let text;
  if (state.showBest) {
    text = `這個局面最好的是 ${best}（綠色箭頭）。再點一下回到實際下的那步。`;
  } else if (m.is_mate) {
    text = `<b>${esc(m.move)}</b> 將死，${who}方獲勝！`;
  } else {
    switch (q) {
      case 'Book Move': text = `<b>${esc(m.move)}</b> 是常見的開局走法。`; break;
      case 'Best Move': text = `<b>${esc(m.move)}</b> 是最佳著！`; break;
      case 'Excellent': text = `<b>${esc(m.move)}</b> 很好，跟最佳著幾乎一樣。`; break;
      case 'Good': text = `<b>${esc(m.move)}</b> 不錯${best ? `，不過 ${best} 更好一點` : ''}。`; break;
      case 'Inaccuracy': text = `<b>${esc(m.move)}</b> 有點不精確${drop}。可以考慮 ${best}。`; break;
      case 'Mistake': text = `<b>${esc(m.move)}</b> 是失誤${drop}。比較好的是 ${best}。`; break;
      case 'Blunder': text = `哎呀！<b>${esc(m.move)}</b> 是大漏著${drop}。應該下 ${best}。`; break;
      default: text = esc(m.move);
    }
  }
  const mood = state.showBest ? 'think' : (m.is_mate ? 'great' : MOOD_BY_QUALITY[q] || 'happy');
  $('#coach-mascot').innerHTML = mascotSVG(mood);
  const canBest = m.best_move_uci && !m.played_best && q !== 'Book Move';
  bub.innerHTML =
    `<div class="bh">${qi(q)}<span class="qtext ${info ? info.cls : ''}">${info ? info.label : ''}</span><span style="font-weight:600;color:var(--muted)">${esc(moveName)}</span>` +
    `<span class="ev">${formatEval(m.score_cp)}</span></div><p>${text}</p>` +
    (canBest ? `<div class="acts"><button type="button" class="btn btn-sm${state.showBest ? ' on' : ''}" id="show-best">${state.showBest ? '回到實際走法' : '看最佳著'}</button>` +
      (state.showBest ? `<button type="button" class="btn btn-sm btn-primary" id="try-best">照這步走下去 ▶</button>` : '') + `</div>` : '');
}

function formatEval(cp) {
  if (cp === null || cp === undefined || isNaN(cp)) return '0.0';
  if (Math.abs(cp) >= 20000) {
    const n = Math.round(30000 - Math.abs(cp));
    if (n <= 0) return cp > 0 ? '1-0' : '0-1';
    return (cp > 0 ? '+' : '−') + 'M' + n;
  }
  const v = Math.round(cp / 10) / 10;
  return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
}

// ---------------------------------------------------------------
// 勝率條、玩家列、走勢圖
// ---------------------------------------------------------------
function setEval(whitePct, cp) {
  const bar = $('#evalbar');
  bar.querySelector('.fill').style.height = whitePct + '%';
  const txt = cp == null ? '' : formatEval(cp).replace('+', '').replace('−', '');
  const whiteAhead = whitePct >= 50;
  const flipped = board.orientation === 'black';
  // 數字寫在領先那一方的那一端
  const bottom = bar.querySelector('.ev.bottom'), top = bar.querySelector('.ev.top');
  bottom.textContent = whiteAhead !== flipped ? txt : '';
  top.textContent = whiteAhead !== flipped ? '' : txt;
}

function syncEvalOrientation() {
  const flipped = board.orientation === 'black';
  const bar = $('#evalbar');
  bar.classList.toggle('flipped', flipped);
  // 翻轉後：白色從上面長下來；文字顏色跟著所在那端
  bar.querySelector('.ev.bottom').style.color = flipped ? 'var(--bar-white)' : 'var(--bar-black)';
  bar.querySelector('.ev.top').style.color = flipped ? 'var(--bar-black)' : 'var(--bar-white)';
}

function flip() {
  board.flip();
  syncEvalOrientation();
  const m = state.data[state.idx];
  setEval(m ? m.win_rate_white : 50, m ? m.score_cp : null);
  renderPlayers();
}

function renderPlayers() {
  const n = names();
  const m = state.data[state.idx];
  const fen = state.showBest && m ? m.fen_before : (m ? m.fen : state.startFen);
  const mat = material(fen);
  const res = state.headers.Result;
  const side = (color) => {
    const isW = color === 'w';
    const caps = mat.captured[color].map((c) => `<img src="${pieceSrc(settings.pieceSet, c)}" alt="">`).join('');
    const adv = isW ? mat.diff : -mat.diff;
    const won = (res === '1-0' && isW) || (res === '0-1' && !isW);
    const showTag = state.data.length && state.idx === state.data.length - 1 && res && res !== '*';
    return `<div class="av"><img src="${pieceSrc(settings.pieceSet, color + 'K')}" alt=""></div>` +
      `<div class="pinfo"><div class="pname">${esc(isW ? n.white : n.black)}${(isW ? n.whiteElo : n.blackElo) ? `<span class="elo">(${esc(isW ? n.whiteElo : n.blackElo)})</span>` : ''}</div>` +
      `<div class="caps">${caps}${adv > 0 ? `<span class="adv">+${adv}</span>` : ''}</div></div>` +
      (showTag ? `<span class="tag${won ? ' win' : ''}">${res === '1/2-1/2' ? '和棋' : won ? '勝' : '負'}</span>` : '');
  };
  const bottomColor = board.orientation === 'white' ? 'w' : 'b';
  $('#player-bottom').innerHTML = side(bottomColor);
  $('#player-top').innerHTML = side(bottomColor === 'w' ? 'b' : 'w');
}

const GW = 300, GH = 64;
function drawGraphs() {
  const n = state.data.length;
  const xs = (i) => (n === 1 ? GW : (i / (n - 1)) * GW);
  const ys = (m) => GH * (1 - (m.win_rate_white ?? 50) / 100);
  let area = `M0,${GH} L0,${GH / 2}`;
  state.data.forEach((m, i) => { area += ` L${xs(i).toFixed(1)},${ys(m).toFixed(1)}`; });
  area += ` L${GW},${GH} Z`;
  let marks = '';
  state.data.forEach((m, i) => {
    if (m.move_quality !== 'Blunder' && m.move_quality !== 'Mistake') return;
    marks += `<line x1="${xs(i).toFixed(1)}" x2="${xs(i).toFixed(1)}" y1="0" y2="${GH}" stroke="var(${m.move_quality === 'Blunder' ? '--q-blunder' : '--q-mistake'})" stroke-width="1.5" vector-effect="non-scaling-stroke" opacity=".75"/>`;
  });
  const html =
    `<rect width="${GW}" height="${GH}" fill="var(--bar-black)"/>` +
    `<path d="${area}" fill="var(--bar-white)"/>` +
    `<line x1="0" x2="${GW}" y1="${GH / 2}" y2="${GH / 2}" stroke="var(--brand)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>` +
    marks +
    `<line class="gm" x1="0" x2="0" y1="0" y2="${GH}" stroke="var(--brand)" stroke-width="3" vector-effect="non-scaling-stroke" style="display:none"/>`;
  $$('.eval-graph').forEach((g) => { g.innerHTML = html; });
  updateGraphMarkers();
}

function updateGraphMarkers() {
  const n = state.data.length;
  $$('.eval-graph .gm').forEach((mk) => {
    if (state.idx < 0 || !n) { mk.style.display = 'none'; return; }
    const x = n === 1 ? GW : (state.idx / (n - 1)) * GW;
    mk.setAttribute('x1', x); mk.setAttribute('x2', x);
    mk.style.display = '';
  });
}

// ---------------------------------------------------------------
// 設定
// ---------------------------------------------------------------
function setupSettings() {
  const dlg = $('#settings');
  $('#settings-button').addEventListener('click', () => { renderSwatches(); dlg.showModal(); });
  $('#settings-close').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  $('#depth-select').value = settings.depth;
  $('#depth-select').addEventListener('change', (e) => { settings.depth = e.target.value; store('depth', settings.depth); });
  const bindSwitch = (id, key, fn) => {
    const el = $(id);
    el.checked = settings[key];
    el.addEventListener('change', () => { settings[key] = el.checked; store(key, el.checked ? '1' : '0'); if (fn) fn(); });
  };
  bindSwitch('#opt-sound', 'sound');
  bindSwitch('#opt-coords', 'coords', () => board.setCoords(settings.coords));
  bindSwitch('#opt-autobest', 'autoBest');
  $('#board-swatches').addEventListener('click', (e) => {
    const b = e.target.closest('[data-board]');
    if (!b) return;
    board.el.classList.remove('t-' + settings.boardTheme);
    settings.boardTheme = b.dataset.board;
    board.el.classList.add('t-' + settings.boardTheme);
    store('boardTheme2', settings.boardTheme);
    renderSwatches();
  });
  $('#piece-swatches').addEventListener('click', (e) => {
    const b = e.target.closest('[data-piece]');
    if (!b) return;
    settings.pieceSet = b.dataset.piece;
    board.setPieceSet(settings.pieceSet);
    store('pieceSet', settings.pieceSet);
    renderSwatches();
    renderPlayers();
  });
}

function renderSwatches() {
  $('#board-swatches').innerHTML = BOARD_THEMES.map((t) =>
    `<button type="button" class="swatch${t.id === settings.boardTheme ? ' active' : ''}" data-board="${t.id}">` +
    `<div class="mini"><div style="background:${t.light}"></div><div style="background:${t.dark}"></div><div style="background:${t.dark}"></div><div style="background:${t.light}"></div></div>${t.name}</button>`).join('');
  $('#piece-swatches').innerHTML = PIECE_SETS.map((p) =>
    `<button type="button" class="swatch${p.id === settings.pieceSet ? ' active' : ''}" data-piece="${p.id}">` +
    `<div class="pc"><img src="${pieceSrc(p.id, 'wN')}" alt=""><img src="${pieceSrc(p.id, 'bQ')}" alt=""></div>${p.name}</button>`).join('');
}

// ---------------------------------------------------------------
// 主題
// ---------------------------------------------------------------
const THEME_LABEL = { auto: '跟隨系統', light: '淺色', dark: '深色' };
function applyTheme(mode) {
  if (mode !== 'light' && mode !== 'dark') mode = 'auto';
  const root = document.documentElement;
  if (mode === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', mode);
  const dark = mode === 'dark' || (mode === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  $('#theme-color-meta').setAttribute('content', dark ? '#101a2c' : '#edf4fc');
  const btn = $('#theme-button');
  btn.title = '外觀：' + THEME_LABEL[mode] + '（點一下切換）';
  btn.setAttribute('aria-label', btn.title);
}
function cycleTheme() {
  const order = ['auto', 'light', 'dark'];
  const next = order[(order.indexOf(store('theme') || 'auto') + 1) % 3];
  store('theme', next);
  applyTheme(next);
}

// ---------------------------------------------------------------
// PWA
// ---------------------------------------------------------------
function setupPwa() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW 註冊失敗', e));
  }
  let deferred = null;
  const btn = $('#install-button');
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; btn.hidden = false; });
  btn.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice;
    deferred = null;
    btn.hidden = true;
  });
  window.addEventListener('appinstalled', () => { btn.hidden = true; });
}

window.addEventListener('resize', () => {
  if (window.innerWidth > 960) $('#nav').hidden = !$('#view-review').classList.contains('active');
  else $('#nav').hidden = false;
});

// ---------------------------------------------------------------
// Google 登入 + 雲端對局紀錄
// ---------------------------------------------------------------
function setupAccount() {
  const box = $('#account');
  onAccountChange((u) => {
    if (u) {
      box.innerHTML = `<button type="button" class="acct-btn" id="acct-btn" aria-label="帳號" title="${esc(u.name)}">` +
        (u.picture ? `<img src="${esc(u.picture)}" alt="" referrerpolicy="no-referrer">` : `<span>${esc((u.name || '?')[0])}</span>`) + `</button>` +
        `<div class="acct-menu" id="acct-menu" hidden><div class="who"><b>${esc(u.name)}</b><small>${esc(u.email || '')}</small></div>` +
        `<button type="button" class="btn btn-sm" id="acct-mine">我的紀錄</button><button type="button" class="btn btn-sm" id="acct-out">登出</button></div>`;
    } else {
      box.innerHTML = '<div id="gsi-btn"></div>';
      renderSignInButton($('#gsi-btn'), { size: 'medium', type: window.innerWidth < 640 ? 'icon' : 'standard' });
    }
    if ($('#src-mine').classList.contains('active')) loadMine();
  });
  box.addEventListener('click', (e) => {
    const menu = $('#acct-menu');
    if (e.target.closest('#acct-btn') && menu) { menu.hidden = !menu.hidden; return; }
    if (e.target.closest('#acct-out')) { signOut(); return; }
    if (e.target.closest('#acct-mine')) { menu.hidden = true; showView('import'); switchSrc('mine'); }
  });
  document.addEventListener('click', (e) => {
    const menu = $('#acct-menu');
    if (menu && !menu.hidden && !e.target.closest('#account')) menu.hidden = true;
  });
  initAccount();
}

async function saveGame(pgn, data) {
  const u = user();
  if (!u) return;
  const h = data.headers || {};
  const m = state.meta || {};
  const meta = {
    white: m.white || h.White, black: m.black || h.Black,
    whiteElo: m.whiteElo || h.WhiteElo, blackElo: m.blackElo || h.BlackElo,
    result: m.result, resultText: m.resultText || h.Result, myColor: m.myColor, speed: m.speed,
    date: m.date instanceof Date ? m.date.toISOString() : (h.UTCDate || h.Date || ''),
  };
  const s = data.summary || {};
  try {
    await api('/api/games', {
      method: 'POST',
      body: JSON.stringify({ pgn, meta, accuracy: { w: s.White && s.White.accuracy, b: s.Black && s.Black.accuracy } }),
    });
  } catch (e) { console.warn('對局沒存到雲端：', e.message); }
}

async function loadMine() {
  const list = $('#mine-list');
  const u = user();
  if (!u) {
    list.innerHTML = '<p class="mine-note">用 Google 登入後，分析過的對局會自動存在這裡，換手機或電腦登入也看得到。</p><div id="gsi-mine"></div>';
    renderSignInButton($('#gsi-mine'), { size: 'large' });
    return;
  }
  list.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
  try {
    const { games } = await api('/api/games');
    list.innerHTML = '';
    if (!games.length) { list.innerHTML = '<p class="mine-note">還沒有紀錄。分析一盤棋，就會自動存到這裡。</p>'; return; }
    for (const g of games) {
      const d = new Date(g.date && !isNaN(Date.parse(g.date.replace(/\./g, '-'))) ? g.date.replace(/\./g, '-') : g.savedAt);
      const res = ['win', 'loss', 'draw'].includes(g.result) ? g.result : '';
      const acc = g.accuracy ? (g.myColor === 'black' ? g.accuracy.b : g.myColor === 'white' ? g.accuracy.w : null) : null;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'game-item';
      btn.innerHTML =
        `<span class="res ${res}">${res === 'win' ? '勝' : res === 'draw' ? '和' : res === 'loss' ? '負' : '棋'}</span>` +
        `<div class="gi"><div class="pl">${esc(g.white || '白方')}${g.whiteElo ? ` <span class="elo">${esc(g.whiteElo)}</span>` : ''} vs ${esc(g.black || '黑方')}${g.blackElo ? ` <span class="elo">${esc(g.blackElo)}</span>` : ''}</div>` +
        `<div class="meta">${d.getMonth() + 1}/${d.getDate()}${g.resultText ? '．' + esc(g.resultText) : ''}${acc ? `．準確度 ${Number(acc).toFixed(1)}%` : ''}</div></div>` +
        `<span class="del" role="button" tabindex="0" aria-label="刪除這筆紀錄" title="刪除">刪除</span>`;
      btn._game = { ...g, pgn: g.pgn, date: d };
      btn._id = g.id;
      list.appendChild(btn);
    }
  } catch (e) {
    list.innerHTML = `<p class="mine-note">${esc(e.message)}</p>`;
  }
}

async function deleteMine(item) {
  if (!confirm('刪除這筆紀錄？')) return;
  try {
    await api('/api/games/' + encodeURIComponent(item._id), { method: 'DELETE' });
    item.remove();
  } catch (e) { alert(e.message); }
}
