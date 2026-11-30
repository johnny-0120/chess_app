// 西洋棋復盤 — 前端邏輯
import { analyzePgn, cancelAnalysis, splitPgn, warmUpEngine, engineInfo } from './js/analyzer.js';
import { fetchChessComGames, fetchLichessGames, parseGameUrl, fetchLichessGamePgn, looksLikePgn } from './js/importers.js';

var isMuted = false;
var board = null;
var currentAnalysisData = [];
var currentMoveIndex = -1;
var currentStartFen = 'start';
var currentBoardTheme = 'green';
var currentPieceTheme = 'wikipedia';
var rightClickStartSquare = null;
var analyzing = false;

function store(key, val) {
    try { if (val === undefined) return localStorage.getItem(key); localStorage.setItem(key, val); } catch (e) { return null; }
}

$(function () {
    // --- 1. 載入設定 ---
    var savedPieceTheme = store('pieceTheme');
    if (savedPieceTheme && ['wikipedia', 'neo'].includes(savedPieceTheme)) {
        currentPieceTheme = savedPieceTheme;
        $('#piece-theme-select').val(savedPieceTheme);
    }
    var savedBoardTheme = store('boardTheme');
    if (savedBoardTheme) {
        currentBoardTheme = savedBoardTheme;
        $('#board-theme-select').val(savedBoardTheme);
    }
    var savedDepth = store('depth');
    if (savedDepth) $('#depth-select').val(savedDepth);
    $('#chesscom-user').val(store('chesscomUser') || '');
    $('#lichess-user').val(store('lichessUser') || '');
    var savedTab = store('tab');
    if (savedTab) switchTab(savedTab);

    // --- 2. 棋盤 ---
    sizeBoard();
    board = Chessboard('myBoard', {
        position: 'start',
        draggable: false,
        pieceTheme: pieceThemePath()
    });
    applyBoardTheme(currentBoardTheme);
    var resizeTimer = null;
    $(window).on('resize', function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
            sizeBoard();
            board.resize();
            if (currentMoveIndex >= 0) showMove(currentMoveIndex, true);
        }, 120);
    });

    // --- 3. 事件 ---
    $('.tabs button').on('click', function () { switchTab($(this).data('tab')); });
    $('#analyze-button').on('click', startAnalysis);
    $('#depth-select').on('change', function () { store('depth', $(this).val()); });
    $('#prev-move').on('click', function () { showMove(currentMoveIndex - 1); });
    $('#next-move').on('click', function () { showMove(currentMoveIndex + 1); });
    $('#first-move').on('click', function () { showMove(-1); });
    $('#last-move').on('click', function () { showMove(currentAnalysisData.length - 1); });
    $('#theme-button').on('click', cycleTheme);
    applyTheme(store('theme') || 'auto');
    if (window.matchMedia) {
        var mq = window.matchMedia('(prefers-color-scheme: dark)');
        var onMq = function () { if ((store('theme') || 'auto') === 'auto') applyTheme('auto'); };
        if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq);
    }
    $('#eval-graph').on('click', function (e) {
        var n = currentAnalysisData.length;
        if (!n) return;
        var rect = this.getBoundingClientRect();
        var x = (e.clientX - rect.left) / rect.width;
        showMove(Math.max(0, Math.min(n - 1, Math.round(x * (n - 1)))));
    });
    var $drop = $('#file-drop');
    $drop.on('dragover', function (e) { e.preventDefault(); $drop.addClass('drag'); });
    $drop.on('dragleave drop', function () { $drop.removeClass('drag'); });
    $drop.on('drop', function (e) {
        e.preventDefault();
        var f = e.originalEvent.dataTransfer && e.originalEvent.dataTransfer.files[0];
        if (!f) return;
        $('#file-name').text(f.name);
        f.text().then(function (t) { $('#pgn-text-input').val(t); });
    });
    $(document).on('keydown', function (e) {
        if ($(e.target).is('input, textarea, select')) return;
        if (e.key === 'ArrowLeft') { showMove(currentMoveIndex - 1); e.preventDefault(); }
        if (e.key === 'ArrowRight') { showMove(currentMoveIndex + 1); e.preventDefault(); }
        if (e.key === 'Home') { showMove(-1); e.preventDefault(); }
        if (e.key === 'End') { showMove(currentAnalysisData.length - 1); e.preventDefault(); }
    });
    $('#flip-board-button').on('click', function () {
        board.flip();
        showMove(currentMoveIndex, true);
    });
    $('#mute-toggle-button').on('click', function () {
        isMuted = !isMuted;
        $(this).toggleClass('muted', isMuted).attr('aria-pressed', String(isMuted));
    });
    $('#summary-toggle').on('click', function () { setSummaryOpen(!$('#summary-box').hasClass('open')); });
    $('#analysis-container').on('click', '.move-item-col', function () {
        var index = $(this).data('index');
        if (typeof index !== 'undefined') showMove(parseInt(index, 10));
    });
    $('#board-theme-select').on('change', function () { applyBoardTheme($(this).val()); });
    $('#piece-theme-select').on('change', function () { applyPieceTheme($(this).val()); });

    $('#chesscom-form').on('submit', function (e) { e.preventDefault(); loadGameList('chesscom'); });
    $('#lichess-form').on('submit', function (e) { e.preventDefault(); loadGameList('lichess'); });
    $('#input-section').on('click', '.game-item', function () {
        var g = $(this).data('game');
        if (!g) return;
        $('.game-item').removeClass('current');
        $(this).addClass('current');
        if (window.innerWidth <= 1180) {
            var el = document.getElementById('board-section');
            if (el && el.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        $('#pgn-text-input').val(g.pgn);
        runAnalysis(g.pgn, g);
    });
    $('#pgn-file-input').on('change', function () {
        var f = this.files && this.files[0];
        if (!f) return;
        $('#file-name').text(f.name);
        f.text().then(function (t) { $('#pgn-text-input').val(t); });
    });

    // 右鍵畫箭頭
    var $boardContainer = $('#board-container-wrapper');
    $boardContainer.on('contextmenu', function (e) { e.preventDefault(); });
    $boardContainer.on('mousedown', function (e) {
        if (e.which !== 3) return;
        var $square = $(e.target).closest('[data-square]');
        if ($square.length) rightClickStartSquare = $square.data('square');
    });
    $boardContainer.on('mouseup', function (e) {
        if (e.which !== 3) return;
        var $square = $(e.target).closest('[data-square]');
        if (rightClickStartSquare && $square.length) {
            var endSquare = $square.data('square');
            if (endSquare === rightClickStartSquare) clearManualArrows();
            else drawArrow(rightClickStartSquare, endSquare, 'orange');
        } else if (!rightClickStartSquare && !$square.length) {
            clearManualArrows();
        }
        rightClickStartSquare = null;
    });

    setupPwa();
    handleIncoming();
});

// =========================================
//  匯入
// =========================================

function switchTab(tab) {
    if (!['chesscom', 'lichess', 'pgn'].includes(tab)) return;
    $('.tabs button').removeClass('active').filter('[data-tab="' + tab + '"]').addClass('active');
    $('.tab-panel').removeClass('active');
    $('#tab-' + tab).addClass('active');
    store('tab', tab);
}

var SPEED_ZH = { bullet: '子彈', blitz: '快棋', rapid: '快速', daily: '每日', classical: '慢棋', correspondence: '通信', ultraBullet: '超快' };

async function loadGameList(site) {
    var $input = $(site === 'chesscom' ? '#chesscom-user' : '#lichess-user');
    var $list = $(site === 'chesscom' ? '#chesscom-list' : '#lichess-list');
    var user = $input.val().trim();
    if (!user) { $input.trigger('focus'); return; }
    store(site === 'chesscom' ? 'chesscomUser' : 'lichessUser', user);
    setStatus('正在抓取 ' + (site === 'chesscom' ? 'Chess.com' : 'Lichess') + ' 對局…');
    $list.empty();
    try {
        var games = site === 'chesscom' ? await fetchChessComGames(user) : await fetchLichessGames(user);
        if (!games.length) { setStatus('這個帳號最近沒有標準西洋棋對局。'); return; }
        games.forEach(function (g) {
            var d = g.date;
            var dateStr = d.getFullYear() + '/' + (d.getMonth() + 1) + '/' + d.getDate();
            var $btn = $('<button type="button" class="game-item"></button>');
            $btn.html(
                '<span class="res ' + g.result + '">' + escapeHTML(g.resultText) + '</span><div class="gi-body">' +
                '<div class="players">' + escapeHTML(g.white) + (g.whiteElo ? ' <span class="elo">' + g.whiteElo + '</span>' : '') + ' vs ' +
                escapeHTML(g.black) + (g.blackElo ? ' <span class="elo">' + g.blackElo + '</span>' : '') + '</div>' +
                '<div class="meta">' + escapeHTML(SPEED_ZH[g.speed] || g.speed || '') + '．' + dateStr + '．你執' + (g.myColor === 'white' ? '白' : '黑') + '</div></div>'
            );
            $btn.data('game', g);
            $list.append($btn);
        });
        setStatus('找到 ' + games.length + ' 盤，點一盤開始分析。');
    } catch (err) {
        console.error(err);
        setStatus(err && err.message ? err.message : '抓取失敗，請稍後再試。', true);
    }
}

// PWA 分享 / 網址參數 / 檔案開啟
async function handleIncoming() {
    var params = new URLSearchParams(location.search);
    var text = [params.get('pgn'), params.get('text'), params.get('url'), params.get('title')].filter(Boolean).join('\n');
    if (params.get('chesscom')) { switchTab('chesscom'); $('#chesscom-user').val(params.get('chesscom')); loadGameList('chesscom'); }
    if (params.get('lichess')) { switchTab('lichess'); $('#lichess-user').val(params.get('lichess')); loadGameList('lichess'); }
    if (text) {
        history.replaceState(null, '', location.pathname);
        switchTab('pgn');
        $('#pgn-text-input').val(text);
        startAnalysis();
    }
    if ('launchQueue' in window) {
        window.launchQueue.setConsumer(async function (launchParams) {
            if (!launchParams.files || !launchParams.files.length) return;
            var file = await launchParams.files[0].getFile();
            var t = await file.text();
            switchTab('pgn');
            $('#pgn-text-input').val(t);
            startAnalysis();
        });
    }
}

// =========================================
//  分析
// =========================================

async function startAnalysis() {
    var raw = ($('#pgn-text-input').val() || '').trim();
    var fileInput = $('#pgn-file-input')[0];
    if (!raw && fileInput.files && fileInput.files.length) raw = (await fileInput.files[0].text()).trim();
    if (!raw) { switchTab('pgn'); setStatus('請貼上 PGN、上傳 PGN 檔，或從 Chess.com / Lichess 挑一盤。', true); return; }

    // 文字裡有網址？
    var urlMatch = raw.match(/https?:\/\/\S+/);
    var link = urlMatch ? parseGameUrl(urlMatch[0]) : null;
    if (link && !looksLikePgn(raw)) {
        if (link.site === 'lichess') {
            try {
                setStatus('正在從 Lichess 下載這盤棋…');
                raw = (await fetchLichessGamePgn(link.id)).trim();
                $('#pgn-text-input').val(raw);
            } catch (e) { setStatus(e.message, true); return; }
        } else {
            switchTab('chesscom');
            setStatus('Chess.com 單盤網址無法直接讀取：請輸入你的帳號從清單挑，或在對局頁按「分享 → PGN → 複製」再貼上。', true);
            return;
        }
    }

    var games = splitPgn(raw);
    if (games.length > 1) setStatus('這份 PGN 有 ' + games.length + ' 盤棋，先分析第 1 盤。');
    runAnalysis(games[0] || raw);
}

async function runAnalysis(pgnString, meta) {
    if (analyzing) cancelAnalysis();
    analyzing = true;
    var depth = parseInt($('#depth-select').val(), 10) || 14;
    var $container = $('#analysis-container');
    $container.html('<div class="empty-state"><div class="big">⏳</div><h3>分析中…</h3><p>第一次使用要下載約 7MB 的 Stockfish 引擎，之後會快取在裝置上、離線也能用。</p></div>');
    drawEvalGraph();
    $('#analyze-button').prop('disabled', true).text('分析中…');
    $('#progress').show().children().css('width', '0%');

    currentAnalysisData = [];
    currentMoveIndex = -1;
    removeHighlights();
    clearAutoArrows();
    clearManualArrows();
    $('#analysis-summary-content').html('<p class="hint" style="margin:0">分析中…</p>');
    setSummaryOpen(false);
    $('#opening-name-display').text('');
    setStatus('啟動引擎…');

    var started = Date.now();
    try {
        await warmUpEngine();
        var info = engineInfo();
        var data = await analyzePgn(pgnString, {
            depth: depth,
            onProgress: function (done, total) {
                $('#progress > div').css('width', Math.round(done / total * 100) + '%');
                setStatus('分析中：' + done + ' / ' + total + ' 個局面' + (info && info.threads > 1 ? '（' + info.threads + ' 執行緒）' : ''));
            }
        });
        if (data.cancelled) return;
        if (data.error) {
            $container.html('<div class="empty-state"><div class="big">⚠️</div><h3>無法分析</h3><p>' + escapeHTML(data.error) + '</p></div>');
            setStatus(data.error, true);
            return;
        }
        currentStartFen = data.start_fen;
        currentAnalysisData = data.analysis;
        setGameTitle(data.headers, meta);
        orientForPlayer(data.headers, meta);
        displayAnalysis(currentAnalysisData);
        displaySummary(data.summary);
        var o = data.opening_name || { en: 'Unknown Opening', zh: '未知開局' };
        var openingHTML = escapeHTML(o.en);
        if (o.zh && o.zh.trim() !== '' && o.zh !== o.en) openingHTML += ' / ' + escapeHTML(o.zh);
        $('#opening-name-display').html(openingHTML);
        drawEvalGraph();
        setSummaryOpen(true);
        setStatus('完成！花了 ' + Math.round((Date.now() - started) / 1000) + ' 秒。用 ← → 逐步看。');
    } catch (err) {
        console.error(err);
        $container.html('<div class="empty-state"><div class="big">⚠️</div><h3>發生錯誤</h3><p>' + escapeHTML(String(err && err.message || err)) + '</p></div>');
        setStatus('分析失敗，請重新整理再試。', true);
    } finally {
        analyzing = false;
        $('#analyze-button').prop('disabled', false).text('分析 PGN');
        $('#progress').hide();
    }
}

function setGameTitle(h, meta) {
    h = h || {};
    var known = function (v) { return v && v !== '?' ? v : ''; };
    var w = known(h.White) || (meta && meta.white) || '白方';
    var b = known(h.Black) || (meta && meta.black) || '黑方';
    var we = h.WhiteElo ? ' <span class="elo">' + escapeHTML(h.WhiteElo) + '</span>' : '';
    var be = h.BlackElo ? ' <span class="elo">' + escapeHTML(h.BlackElo) + '</span>' : '';
    var res = h.Result && h.Result !== '*' ? '<span class="result">' + escapeHTML(h.Result) + '</span>' : '';
    $('#game-title').html('<span class="pl">♔ ' + escapeHTML(w) + we + '</span><span class="vs">vs</span><span class="pl">♚ ' + escapeHTML(b) + be + '</span>' + res);
}

function orientForPlayer(h, meta) {
    var want = 'white';
    if (meta && meta.myColor) want = meta.myColor;
    else {
        var u = ((store('chesscomUser') || '') + '|' + (store('lichessUser') || '')).toLowerCase().split('|').filter(Boolean);
        if (h && h.Black && u.includes(String(h.Black).toLowerCase())) want = 'black';
    }
    if (board.orientation() !== want) board.orientation(want);
}

function setStatus(msg, isError) {
    $('#status').text(msg || '').toggleClass('error', !!isError);
}

// =========================================
//  棋盤尺寸
// =========================================

function sizeBoard() {
    var $wrap = $('#board-container-wrapper');
    var avail = $('#board-section').width() || 560;
    var isNarrow = window.innerWidth <= 700;
    var pad = isNarrow ? 24 : 40;
    var maxByHeight = isNarrow ? 9999 : Math.max(280, window.innerHeight - 250);
    var size = Math.min(560, avail - pad, maxByHeight);
    size = Math.max(240, Math.floor(size / 8) * 8);
    $wrap.css({ width: size + 'px', height: size + 'px' });
}

// =========================================
//  高亮與箭頭 (SVG，座標固定在 560 的 viewBox)
// =========================================

function highlightSquare(square, cssClass) { $('#myBoard .square-' + square).addClass(cssClass); }
function removeHighlights() { $('#myBoard .square-55d63').removeClass('highlight-last-move highlight-best-move highlight-actual-move'); }
function clearAutoArrows() { $('#arrow-overlay .auto-arrow').remove(); }
function clearManualArrows() { $('#arrow-overlay .manual-arrow').remove(); }

function squareToCoords(square) {
    var file = square.charCodeAt(0) - 97;
    var rank = parseInt(square.charAt(1), 10) - 1;
    var s = 70;
    if (board.orientation() === 'white') return { x: file * s + s / 2, y: (7 - rank) * s + s / 2 };
    return { x: (7 - file) * s + s / 2, y: rank * s + s / 2 };
}

function drawArrow(from, to, colorType) {
    if (!from || !to || from === 'N/A' || to === 'N/A') return;
    var start = squareToCoords(from);
    var end = squareToCoords(to);
    var green = colorType === 'green';
    var line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', start.x); line.setAttribute('y1', start.y);
    line.setAttribute('x2', end.x); line.setAttribute('y2', end.y);
    line.setAttribute('stroke', green ? '#22c55e' : '#f97316');
    line.setAttribute('stroke-width', '8');
    line.setAttribute('stroke-opacity', '0.6');
    line.setAttribute('marker-end', green ? 'url(#arrowhead-green)' : 'url(#arrowhead-orange)');
    line.setAttribute('pointer-events', 'none');
    line.setAttribute('class', green ? 'arrow auto-arrow' : 'arrow manual-arrow');
    document.getElementById('arrow-overlay').appendChild(line);
}

// =========================================
//  顯示棋步
// =========================================

function showMove(index, forceRedraw) {
    var maxIndex = currentAnalysisData.length - 1;
    if (index < -1) index = -1;
    if (index > maxIndex) index = maxIndex;
    if (index === currentMoveIndex && !forceRedraw) return;
    currentMoveIndex = index;

    removeHighlights();
    clearAutoArrows();
    $('#analysis-container .move-item-col').removeClass('selected');
    updateGraphMarker(index);

    if (index === -1) {
        board.position(currentStartFen, false);
        updateWinRateDisplay(50, 50, null);
        $('#analysis-container').stop().animate({ scrollTop: 0 }, 150);
        return;
    }

    var moveData = currentAnalysisData[index];
    if (!moveData) return;
    board.position(moveData.fen, !forceRedraw);

    if (!isMuted && !forceRedraw) {
        try {
            var sound = document.getElementById(moveData.is_check ? 'check-sound' : 'move-sound');
            if (sound) { sound.currentTime = 0; sound.play().catch(function () {}); }
        } catch (e) {}
    }

    updateWinRateDisplay(moveData.win_rate_white, moveData.win_rate_black, moveData.score_cp);
    var $moveCol = $('#analysis-container .move-item-col[data-index="' + index + '"]');
    $moveCol.addClass('selected');
    scrollToMove($moveCol.closest('.move-pair'));

    highlightSquare(moveData.actual_move_from, 'highlight-last-move');
    highlightSquare(moveData.actual_move_to, 'highlight-last-move');
    if (moveData.move_quality && moveData.move_quality !== 'Best Move' && moveData.move_quality !== 'Book Move') {
        drawArrow(moveData.best_move_from, moveData.best_move_to, 'green');
    }
}

function scrollToMove($element) {
    var $container = $('#analysis-container');
    if (!$element || $element.length === 0) return;
    var top = $element[0].offsetTop - 60;
    $container.stop().animate({ scrollTop: Math.max(0, top) }, 150);
}

function formatEval(cp) {
    if (cp === null || cp === undefined || isNaN(cp)) return '0.0';
    if (Math.abs(cp) >= 20000) {
        var n = Math.round(30000 - Math.abs(cp));
        if (n <= 0) return '#';
        return (cp > 0 ? '+' : '−') + 'M' + n;
    }
    var v = cp / 100;
    return (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1);
}

function updateWinRateDisplay(white, black, cp) {
    $('#wr-white').text(Math.round(white) + '%');
    $('#wr-black').text(Math.round(black) + '%');
    $('#eval-text').text(formatEval(cp));
    $('#white-bar').css('width', white + '%');
}

// =========================================
//  勝率走勢圖
// =========================================

var GRAPH_W = 300, GRAPH_H = 64;

function drawEvalGraph() {
    var svg = document.getElementById('eval-graph');
    if (!svg) return;
    var n = currentAnalysisData.length;
    if (!n) { svg.innerHTML = ''; svg.classList.add('empty'); return; }
    svg.classList.remove('empty');
    var pts = [[0, GRAPH_H / 2]];
    currentAnalysisData.forEach(function (m, i) {
        var x = n === 1 ? GRAPH_W : (i / (n - 1)) * GRAPH_W;
        var y = GRAPH_H * (1 - (m.win_rate_white || 50) / 100);
        pts.push([x, y]);
    });
    // 白方優勢 = 下方填色（白色面積）
    var area = 'M0,' + GRAPH_H + ' ' + pts.map(function (p) { return 'L' + p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' ') + ' L' + GRAPH_W + ',' + GRAPH_H + ' Z';
    var marks = '';
    currentAnalysisData.forEach(function (m, i) {
        var q = m.move_quality;
        if (q !== 'Blunder' && q !== 'Mistake') return;
        var x = n === 1 ? GRAPH_W : (i / (n - 1)) * GRAPH_W;
        var y = GRAPH_H * (1 - (m.win_rate_white || 50) / 100);
        marks += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="2.6" fill="var(' + (q === 'Blunder' ? '--q-blunder' : '--q-mistake') + ')" vector-effect="non-scaling-stroke" />';
    });
    svg.innerHTML =
        '<rect x="0" y="0" width="' + GRAPH_W + '" height="' + GRAPH_H + '" fill="var(--bar-black)" />' +
        '<path d="' + area + '" fill="var(--bar-white)" />' +
        '<line x1="0" y1="' + GRAPH_H / 2 + '" x2="' + GRAPH_W + '" y2="' + GRAPH_H / 2 + '" stroke="var(--q-good)" stroke-opacity=".5" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" />' +
        marks +
        '<line id="eval-marker" x1="0" y1="0" x2="0" y2="' + GRAPH_H + '" stroke="var(--accent)" stroke-width="2" vector-effect="non-scaling-stroke" style="display:none" />';
}

function updateGraphMarker(index) {
    var mk = document.getElementById('eval-marker');
    var n = currentAnalysisData.length;
    if (!mk || !n) return;
    if (index < 0) { mk.style.display = 'none'; return; }
    var x = n === 1 ? GRAPH_W : (index / (n - 1)) * GRAPH_W;
    mk.setAttribute('x1', x); mk.setAttribute('x2', x);
    mk.style.display = '';
}

// =========================================
//  主題 / 總結開合
// =========================================

var THEME_LABEL = { auto: '跟隨系統', light: '淺色', dark: '深色' };

function applyTheme(mode) {
    if (mode !== 'light' && mode !== 'dark') mode = 'auto';
    var root = document.documentElement;
    if (mode === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', mode);
    var dark = mode === 'dark' || (mode === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    $('#theme-color-meta').attr('content', dark ? '#121412' : '#f6f6f3');
    $('#theme-button .lbl').text(THEME_LABEL[mode]);
    $('#theme-button').attr('title', '目前：' + THEME_LABEL[mode] + '（點一下切換）');
}

function cycleTheme() {
    var order = ['auto', 'light', 'dark'];
    var cur = store('theme') || 'auto';
    var next = order[(order.indexOf(cur) + 1) % order.length];
    store('theme', next);
    applyTheme(next);
}

function setSummaryOpen(open) {
    $('#summary-box').toggleClass('open', open);
    $('#summary-toggle').attr('aria-expanded', String(open));
    $('#analysis-summary-content').stop(true, true)[open ? 'slideDown' : 'slideUp'](180);
}

function displayAnalysis(results) {
    var $container = $('#analysis-container');
    $container.html('');
    if (results.length === 0) { $container.append('<p>沒有找到任何棋步。</p>'); return; }
    var $list = $("<div class='move-list-container'></div>");
    var order = [];
    var movesByNum = {};
    results.forEach(function (m, i) {
        if (!movesByNum[m.move_number]) { movesByNum[m.move_number] = {}; order.push(m.move_number); }
        movesByNum[m.move_number][m.color] = Object.assign({}, m, { originalIndex: i });
    });
    order.forEach(function (num) {
        var $pair = $("<div class='move-pair'><div class='move-number'>" + num + '.</div></div>');
        $pair.append(createMoveColHTML(movesByNum[num].White));
        $pair.append(createMoveColHTML(movesByNum[num].Black));
        $list.append($pair);
    });
    $container.append($list);
    showMove(-1, true);
}

function createMoveColHTML(data) {
    if (!data) return "<div class='move-item-col'></div>";
    var quality = data.move_quality || '';
    var bestMove = data.best_move || '';
    var suffix = '';
    if (quality === 'Inaccuracy') suffix = ' inaccuracy';
    if (quality === 'Mistake') suffix = ' mistake';
    if (quality === 'Blunder') suffix = ' blunder';
    var info = QUALITY_INFO[quality];
    var detail = '';
    if (info) {
        detail = '<span class="qb ' + info.cls + '" title="' + info.label + '">' + info.sym + '</span><span class="q-label">' + info.label + '</span>';
        if (suffix && bestMove) detail += '<span class="best-alt">最佳：<b>' + escapeHTML(bestMove) + '</b></span>';
    }
    return "<div class='move-item-col" + suffix + "' data-index=\"" + data.originalIndex + '"><span class="move-san">' + escapeHTML(data.move) + '</span>' + detail + '</div>';
}

var QUALITY_INFO = {
    'Book Move': { sym: '書', label: '開局', cls: 'q-book' },
    'Best Move': { sym: '★', label: '最佳', cls: 'q-best' },
    'Excellent': { sym: '!', label: '很好', cls: 'q-excellent' },
    'Good': { sym: '✓', label: '不錯', cls: 'q-good' },
    'Inaccuracy': { sym: '?!', label: '不精確', cls: 'q-inaccuracy' },
    'Mistake': { sym: '?', label: '失誤', cls: 'q-mistake' },
    'Blunder': { sym: '??', label: '大漏著', cls: 'q-blunder' }
};

function displaySummary(summary) {
    var W = summary.White, B = summary.Black;
    var keys = ['Book Move', 'Best Move', 'Excellent', 'Good', 'Inaccuracy', 'Mistake', 'Blunder'];
    var card = function (sym, name, d) {
        return '<div class="pcard"><div class="pname">' + sym + ' ' + name + '</div><div class="pelo">' + d.elo + '</div><div class="pacpl">ACPL ' + d.acpl + '</div></div>';
    };
    var html = '<div class="pcards">' + card('♔', '白方', W) + card('♚', '黑方', B) + '</div>';
    html += '<table class="sum-table"><thead><tr><th></th>';
    keys.forEach(function (k) { var i = QUALITY_INFO[k]; html += '<th title="' + i.label + '"><span class="qb ' + i.cls + '">' + i.sym + '</span></th>'; });
    html += '</tr></thead><tbody>';
    [['白', W], ['黑', B]].forEach(function (row) {
        html += '<tr><td>' + row[0] + '</td>';
        keys.forEach(function (k) { var v = row[1][k]; html += '<td' + (v ? '' : ' class="zero"') + '>' + v + '</td>'; });
        html += '</tr>';
    });
    html += '</tbody></table><div class="sum-legend">書 開局．★ 最佳．! 很好．✓ 不錯．?! 不精確．? 失誤．?? 大漏著</div>';
    $('#analysis-summary-content').html(html);
}

// =========================================
//  主題
// =========================================

function pieceThemePath() { return 'img/chesspieces/' + currentPieceTheme + '/{piece}.png'; }

function applyBoardTheme(theme) {
    $('#myBoard').removeClass('board-theme-wood board-theme-green board-theme-blue board-theme-grey').addClass('board-theme-' + theme);
    currentBoardTheme = theme;
    store('boardTheme', theme);
}

function applyPieceTheme(theme) {
    if (!board) return;
    var fen = board.fen();
    var orientation = board.orientation();
    $('#myBoard').empty();
    currentPieceTheme = theme;
    board = Chessboard('myBoard', { position: fen, orientation: orientation, draggable: false, pieceTheme: pieceThemePath() });
    applyBoardTheme(currentBoardTheme);
    if (currentMoveIndex >= 0) setTimeout(function () { showMove(currentMoveIndex, true); }, 50);
    store('pieceTheme', theme);
}

function escapeHTML(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function (m) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
}

// =========================================
//  PWA
// =========================================

function setupPwa() {
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
        navigator.serviceWorker.register('sw.js').catch(function (e) { console.warn('SW 註冊失敗', e); });
    }
    var deferred = null;
    window.addEventListener('beforeinstallprompt', function (e) {
        e.preventDefault();
        deferred = e;
        $('#install-button').show();
    });
    $('#install-button').on('click', async function () {
        if (!deferred) return;
        deferred.prompt();
        await deferred.userChoice;
        deferred = null;
        $('#install-button').hide();
    });
    window.addEventListener('appinstalled', function () { $('#install-button').hide(); });
}
