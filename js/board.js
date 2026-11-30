// 自製棋盤：格子、棋子、高亮、箭頭、分類圖示全部用同一套「每格 12.5%」座標，
// 不管棋盤多大都不會錯位（舊版 chessboard.js 實際格子比箭頭圖層小幾個像素，越靠邊越歪）。
import { pieceSrc } from './pieces.js';

const FILES = 'abcdefgh';
const NS = 'http://www.w3.org/2000/svg';

function parseFen(fen) {
  const map = {};
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) { f += parseInt(ch, 10); continue; }
      const color = ch === ch.toUpperCase() ? 'w' : 'b';
      map[FILES[f] + (8 - r)] = color + ch.toUpperCase();
      f++;
    }
  });
  return map;
}

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export class Board {
  constructor(el, opts = {}) {
    this.el = el;
    this.orientation = 'white';
    this.pieceSet = opts.pieceSet || 'round';
    this.coords = opts.coords !== false;
    this.map = {};
    this.els = {};
    this.autoArrows = [];
    this.manualArrows = [];
    this.manualCircles = [];
    this.highlights = [];
    this.badge = null;
    this.build();
    this.bindPointer();
  }

  build() {
    this.el.classList.add('cb');
    this.el.innerHTML = '';
    this.sqLayer = document.createElement('div');
    this.sqLayer.className = 'cb-squares';
    this.squares = {};
    for (let i = 0; i < 64; i++) {
      const d = document.createElement('div');
      d.className = 'cb-sq';
      this.sqLayer.appendChild(d);
    }
    this.pieceLayer = document.createElement('div');
    this.pieceLayer.className = 'cb-pieces';
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('class', 'cb-arrows');
    this.svg.setAttribute('viewBox', '0 0 800 800');
    this.badgeEl = document.createElement('div');
    this.badgeEl.className = 'cb-badge';
    this.el.append(this.sqLayer, this.pieceLayer, this.svg, this.badgeEl);
    this.layoutSquares();
  }

  // 依方向把 a1..h8 對應到格子
  xy(sq) {
    const f = sq.charCodeAt(0) - 97;
    const r = parseInt(sq[1], 10) - 1;
    return this.orientation === 'white' ? { x: f, y: 7 - r } : { x: 7 - f, y: r };
  }

  layoutSquares() {
    const kids = this.sqLayer.children;
    this.squares = {};
    for (let y = 0; y < 8; y++) {
      for (let x = 0; x < 8; x++) {
        const d = kids[y * 8 + x];
        const f = this.orientation === 'white' ? x : 7 - x;
        const r = this.orientation === 'white' ? 7 - y : y;
        const sq = FILES[f] + (r + 1);
        d.dataset.sq = sq;
        d.className = 'cb-sq ' + ((f + r) % 2 === 0 ? 'dark' : 'light');
        let html = '';
        if (this.coords) {
          if (x === 0) html += `<span class="cb-rank">${r + 1}</span>`;
          if (y === 7) html += `<span class="cb-file">${FILES[f]}</span>`;
        }
        d.innerHTML = html;
        this.squares[sq] = d;
      }
    }
    this.applyHighlights();
  }

  setCoords(on) { this.coords = on; this.layoutSquares(); }

  setOrientation(o) {
    if (o === this.orientation) return;
    this.orientation = o;
    this.layoutSquares();
    for (const sq in this.els) this.place(this.els[sq], sq);
    this.renderArrows();
    this.renderBadge();
  }

  flip() { this.setOrientation(this.orientation === 'white' ? 'black' : 'white'); }

  setPieceSet(set) {
    this.pieceSet = set;
    for (const sq in this.els) this.els[sq].src = pieceSrc(set, this.map[sq]);
  }

  place(img, sq) {
    const { x, y } = this.xy(sq);
    img.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
  }

  makePiece(code, sq) {
    const img = document.createElement('img');
    img.className = 'cb-piece';
    img.alt = '';
    img.draggable = false;
    img.src = pieceSrc(this.pieceSet, code);
    this.place(img, sq);
    this.pieceLayer.appendChild(img);
    return img;
  }

  setPosition(fen, animate = true) {
    const next = parseFen(fen === 'start' ? START_FEN : fen);
    const prev = this.map;
    const els = {};
    const removed = [];
    const added = [];
    for (const sq in prev) {
      if (next[sq] === prev[sq]) els[sq] = this.els[sq];
      else removed.push(sq);
    }
    for (const sq in next) if (next[sq] !== prev[sq]) added.push(sq);

    // 同種棋子就近配對 → 動畫移過去
    const dist = (a, b) => Math.hypot(a.charCodeAt(0) - b.charCodeAt(0), a[1] - b[1]);
    const freeRemoved = removed.slice();
    for (const to of added) {
      const code = next[to];
      let best = -1, bd = 99;
      freeRemoved.forEach((from, i) => {
        if (prev[from] !== code) return;
        const d = dist(from, to);
        if (d < bd) { bd = d; best = i; }
      });
      if (animate && best >= 0) {
        const from = freeRemoved.splice(best, 1)[0];
        const img = this.els[from];
        img.classList.add('moving');
        this.place(img, to);
        img.addEventListener('transitionend', () => img.classList.remove('moving'), { once: true });
        els[to] = img;
      } else {
        els[to] = this.makePiece(code, to);
      }
    }
    for (const sq of freeRemoved) {
      const img = this.els[sq];
      if (!img) continue;
      if (animate) {
        img.classList.add('fading');
        setTimeout(() => img.remove(), 200);
      } else img.remove();
    }
    if (!animate) this.pieceLayer.querySelectorAll('.cb-piece').forEach((n) => { if (!Object.values(els).includes(n)) n.remove(); });
    this.map = next;
    this.els = els;
  }

  // [{sq, cls}]
  setHighlights(list) {
    this.highlights = list || [];
    this.applyHighlights();
  }

  applyHighlights() {
    for (const sq in this.squares) this.squares[sq].classList.remove('hl-move', 'hl-best', 'hl-bad', 'hl-check');
    for (const h of this.highlights) if (this.squares[h.sq]) this.squares[h.sq].classList.add(h.cls);
  }

  // 自動箭頭（分析用）：[{from, to, color}]
  setArrows(list) {
    this.autoArrows = list || [];
    this.renderArrows();
  }

  clearManual() {
    this.manualArrows = [];
    this.manualCircles = [];
    this.renderArrows();
  }

  arrowShape(from, to) {
    const a = this.xy(from), b = this.xy(to);
    const c = (p) => ({ x: p.x * 100 + 50, y: p.y * 100 + 50 });
    const pts = [c(a)];
    const dx = b.x - a.x, dy = b.y - a.y;
    // 馬的走法畫成 L 形：先走長邊再轉彎
    if ((Math.abs(dx) === 1 && Math.abs(dy) === 2) || (Math.abs(dx) === 2 && Math.abs(dy) === 1)) {
      pts.push(Math.abs(dy) === 2 ? c({ x: a.x, y: b.y }) : c({ x: b.x, y: a.y }));
    }
    pts.push(c(b));
    return pts;
  }

  arrowSvg(from, to, cls) {
    const pts = this.arrowShape(from, to);
    const n = pts.length;
    const end = pts[n - 1], prev = pts[n - 2];
    const len = Math.hypot(end.x - prev.x, end.y - prev.y);
    const ux = (end.x - prev.x) / len, uy = (end.y - prev.y) / len;
    const headLen = 34, headW = 21, shaft = 7.5;
    const tip = { x: end.x + ux * 8, y: end.y + uy * 8 };
    const base = { x: tip.x - ux * headLen, y: tip.y - uy * headLen };
    // 起點從格子中心往前推一點，看起來比較像從棋子身上出發
    const s0 = pts[0], s1 = pts[1];
    const sl = Math.hypot(s1.x - s0.x, s1.y - s0.y);
    const start = { x: s0.x + (s1.x - s0.x) / sl * 16, y: s0.y + (s1.y - s0.y) / sl * 16 };
    const line = [start, ...pts.slice(1, -1), base].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const head = [
      tip,
      { x: base.x - uy * headW, y: base.y + ux * headW },
      { x: base.x + uy * headW, y: base.y - ux * headW },
    ].map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    return `<g class="arrow ${cls}"><polyline points="${line}" fill="none" stroke-width="${shaft * 2}" stroke-linejoin="round" stroke-linecap="butt"/>` +
      `<polygon points="${head}"/></g>`;
  }

  renderArrows() {
    let html = '';
    for (const c of this.manualCircles) {
      const { x, y } = this.xy(c);
      html += `<circle class="ring" cx="${x * 100 + 50}" cy="${y * 100 + 50}" r="44"/>`;
    }
    for (const a of this.autoArrows) html += this.arrowSvg(a.from, a.to, a.color || 'best');
    for (const a of this.manualArrows) html += this.arrowSvg(a.from, a.to, 'user');
    this.svg.innerHTML = html;
  }

  // 分類圖示放在格子右上角（chess.com 式）
  setBadge(sq, html, cls) {
    this.badge = sq ? { sq, html, cls } : null;
    this.renderBadge();
  }

  renderBadge() {
    const b = this.badge;
    if (!b) { this.badgeEl.style.display = 'none'; return; }
    const { x, y } = this.xy(b.sq);
    // 最右邊一排 / 最上面一排往內縮，避免被裁掉
    const left = Math.min(x * 12.5 + 12.5 - 2.6, 100 - 5.2);
    const top = Math.max(y * 12.5 - 2.4, 0);
    this.badgeEl.style.display = '';
    this.badgeEl.style.left = left + '%';
    this.badgeEl.style.top = top + '%';
    this.badgeEl.className = 'cb-badge ' + (b.cls || '');
    this.badgeEl.innerHTML = b.html;
    this.badgeEl.classList.remove('pop');
    void this.badgeEl.offsetWidth;
    this.badgeEl.classList.add('pop');
  }

  squareAt(clientX, clientY) {
    const r = this.el.getBoundingClientRect();
    const x = Math.floor((clientX - r.left) / r.width * 8);
    const y = Math.floor((clientY - r.top) / r.height * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    const f = this.orientation === 'white' ? x : 7 - x;
    const rank = this.orientation === 'white' ? 7 - y : y;
    return FILES[f] + (rank + 1);
  }

  // 試走模式：mover = { targets(sq) => [sq...], move(from, to) }；null = 關掉
  setMovable(mover) {
    this.mover = mover || null;
    this.el.classList.toggle('movable', !!mover);
    this.select(null);
  }

  select(sq) {
    this.selected = sq;
    const targets = sq && this.mover ? this.mover.targets(sq) : [];
    for (const s in this.squares) this.squares[s].classList.remove('hl-sel', 'hl-dot', 'hl-cap');
    if (!sq) return;
    if (this.squares[sq]) this.squares[sq].classList.add('hl-sel');
    for (const t of targets) if (this.squares[t]) this.squares[t].classList.add(this.map[t] ? 'hl-cap' : 'hl-dot');
  }

  tryMove(from, to) {
    if (!this.mover || !from || !to || from === to) return false;
    if (!this.mover.targets(from).includes(to)) return false;
    this.select(null);
    this.mover.move(from, to);
    return true;
  }

  // 右鍵拖曳畫箭頭、右鍵點一下畫圈；左鍵點一下清掉
  // 試走模式下左鍵點選或拖曳棋子走棋
  bindPointer() {
    let start = null;
    let dragFrom = null;
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    this.el.addEventListener('pointerdown', (e) => {
      if (e.button === 2) { start = this.squareAt(e.clientX, e.clientY); return; }
      if (e.button === 0 && (this.manualArrows.length || this.manualCircles.length)) this.clearManual();
      if (e.button !== 0 || !this.mover) return;
      const sq = this.squareAt(e.clientX, e.clientY);
      if (this.selected && this.tryMove(this.selected, sq)) return;
      if (sq && this.mover.targets(sq).length) { this.select(sq); dragFrom = sq; }
      else this.select(null);
    });
    this.el.addEventListener('pointerup', (e) => {
      if (e.button === 0 && dragFrom) {
        const end = this.squareAt(e.clientX, e.clientY);
        if (end !== dragFrom) this.tryMove(dragFrom, end);
        dragFrom = null;
        return;
      }
      if (e.button !== 2 || !start) return;
      const end = this.squareAt(e.clientX, e.clientY);
      if (end) {
        if (end === start) {
          const i = this.manualCircles.indexOf(end);
          if (i >= 0) this.manualCircles.splice(i, 1); else this.manualCircles.push(end);
        } else {
          const i = this.manualArrows.findIndex((a) => a.from === start && a.to === end);
          if (i >= 0) this.manualArrows.splice(i, 1); else this.manualArrows.push({ from: start, to: end });
        }
        this.renderArrows();
      }
      start = null;
    });
  }
}

// 從 FEN 算雙方被吃掉的子和子力差（給玩家列用）
const VALUE = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const START_COUNT = { P: 8, N: 2, B: 2, R: 2, Q: 1, K: 1 };
export function material(fen) {
  const map = parseFen(fen);
  const count = { w: { P: 0, N: 0, B: 0, R: 0, Q: 0, K: 0 }, b: { P: 0, N: 0, B: 0, R: 0, Q: 0, K: 0 } };
  for (const sq in map) count[map[sq][0]][map[sq][1]]++;
  const captured = { w: [], b: [] }; // captured.w = 白方吃掉的黑子
  let wv = 0, bv = 0;
  for (const t of ['Q', 'R', 'B', 'N', 'P']) {
    wv += count.w[t] * VALUE[t];
    bv += count.b[t] * VALUE[t];
    for (let i = count.b[t]; i < START_COUNT[t]; i++) captured.w.push('b' + t);
    for (let i = count.w[t]; i < START_COUNT[t]; i++) captured.b.push('w' + t);
  }
  return { captured, diff: wv - bv };
}
