// 棋子款式。PNG 款式用圖檔；其他款式是這個專案自己畫的 SVG（100×100 座標）。

const SHAPES = {
  p: {
    body: '<path d="M36 80 C38 64 43 55 44 47 L56 47 C57 55 62 64 64 80 Z"/>' +
          '<ellipse cx="50" cy="46" rx="14" ry="4.5"/>' +
          '<circle cx="50" cy="30" r="12.5"/>' +
          '<rect x="27" y="77" width="46" height="11" rx="5.5"/>',
    face: [50, 31, 0.8],
  },
  r: {
    body: '<path d="M33 80 L36 46 L64 46 L67 80 Z"/>' +
          '<path d="M28 20 H39 V27 H45 V20 H55 V27 H61 V20 H72 V46 H28 Z"/>' +
          '<rect x="24" y="77" width="52" height="12" rx="6"/>',
    deco: '<path d="M30 46 H70" />',
    face: [50, 62, 1],
  },
  b: {
    body: '<path d="M38 56 C40 66 36 73 33 80 L67 80 C64 73 60 66 62 56 Z"/>' +
          '<ellipse cx="50" cy="54" rx="15" ry="4.5"/>' +
          '<path d="M50 15 C62 26 67 38 62 51 L38 51 C33 38 38 26 50 15 Z"/>' +
          '<circle cx="50" cy="12" r="4.5"/>' +
          '<rect x="25" y="77" width="50" height="12" rx="6"/>',
    deco: '<path d="M55 26 L46 37" />',
    face: [50, 68, 0.85],
  },
  n: {
    body: '<path d="M71 80 L31 80 C31 67 39 61 47 55 C40 55 33 58 27 55 C20 51 21 43 27 38 L41 25 C41 19 45 14 50 14 L53 20 C66 22 75 35 75 54 C75 64 73 72 71 80 Z"/>' +
          '<rect x="25" y="77" width="52" height="12" rx="6"/>',
    deco: '<circle cx="44" cy="33" r="2.6" class="dot"/><circle cx="28.5" cy="47" r="1.6" class="dot"/><path d="M57 22 C66 30 69 42 68 56" />',
    face: null,
  },
  q: {
    body: '<path d="M32 62 C34 70 32 76 30 80 L70 80 C68 76 66 70 68 62 Z"/>' +
          '<path d="M30 63 L24 31 L36 48 L37 25 L46 45 L50 21 L54 45 L63 25 L64 48 L76 31 L70 63 Z"/>' +
          '<circle cx="24" cy="29" r="4.5"/><circle cx="37" cy="23" r="4.5"/><circle cx="50" cy="18" r="4.5"/><circle cx="63" cy="23" r="4.5"/><circle cx="76" cy="29" r="4.5"/>' +
          '<rect x="24" y="77" width="52" height="12" rx="6"/>',
    deco: '<path d="M31 63 H69" />',
    face: [50, 70, 0.85],
  },
  k: {
    body: '<path d="M32 62 C34 70 32 76 30 80 L70 80 C68 76 66 70 68 62 Z"/>' +
          '<path d="M30 62 C24 52 24 40 31 35 C38 30 46 33 50 40 C54 33 62 30 69 35 C76 40 76 52 70 62 Z"/>' +
          '<rect x="46" y="8" width="8" height="24" rx="3"/><rect x="40" y="14" width="20" height="8" rx="3"/>' +
          '<rect x="24" y="77" width="52" height="12" rx="6"/>',
    deco: '<path d="M50 40 V60" /><path d="M31 62 H69" />',
    face: [50, 70, 0.85],
  },
};

const PALETTE = {
  w: { fill: '#fbfcfe', stroke: '#22304a', deco: '#22304a', shade: '#dfe7f2' },
  b: { fill: '#2c3a52', stroke: '#0f1726', deco: '#c9d8ec', shade: '#1c2638' },
};

function face(cx, cy, s, color) {
  const eye = color === 'w' ? '#22304a' : '#eef4fc';
  return `<g transform="translate(${cx} ${cy}) scale(${s})">` +
    `<ellipse cx="-6" cy="0" rx="2.6" ry="3.3" fill="${eye}"/><ellipse cx="6" cy="0" rx="2.6" ry="3.3" fill="${eye}"/>` +
    `<ellipse cx="-11" cy="5.5" rx="3.6" ry="2.2" fill="#f0a9bd" opacity=".85"/><ellipse cx="11" cy="5.5" rx="3.6" ry="2.2" fill="#f0a9bd" opacity=".85"/>` +
    `<path d="M-3 5 Q0 8 3 5" fill="none" stroke="${eye}" stroke-width="1.8" stroke-linecap="round"/></g>`;
}

function shapeSvg(type, color, style) {
  const s = SHAPES[type];
  const c = PALETTE[color];
  let inner;
  if (style === 'flat') {
    // 扁平：沒有粗外框，靠底部陰影和細邊分出層次
    const fill = color === 'w' ? '#f4f7fb' : '#24324a';
    const edge = color === 'w' ? '#7d8ea8' : '#0c1320';
    inner = `<g transform="translate(0 2.5)" fill="#000" opacity=".18">${s.body}</g>` +
      `<g fill="${fill}" stroke="${edge}" stroke-width="1.6" stroke-linejoin="round">${s.body}</g>` +
      (s.deco ? `<g fill="none" stroke="${color === 'w' ? '#a9b7cb' : '#4d5f7c'}" stroke-width="2.5" stroke-linecap="round">${s.deco.replace(/class="dot"/g, `fill="${color === 'w' ? '#22304a' : '#c9d8ec'}" stroke="none"`)}</g>` : '');
  } else {
    inner = `<g fill="${c.fill}" stroke="${c.stroke}" stroke-width="4" stroke-linejoin="round">${s.body}</g>` +
      (s.deco ? `<g fill="none" stroke="${c.deco}" stroke-width="3" stroke-linecap="round">${s.deco.replace(/class="dot"/g, `fill="${c.deco}" stroke="none"`)}</g>` : '');
    if (style === 'cute') {
      if (s.face) inner += face(s.face[0], s.face[1], s.face[2], color);
      if (type === 'n') inner += `<ellipse cx="38" cy="45" rx="3.6" ry="2.2" fill="#f0a9bd" opacity=".85"/>`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${inner}</svg>`;
}

const ZH = { k: '王', q: '后', r: '車', b: '象', n: '馬', p: '兵' };
function zhSvg(type, color) {
  const w = color === 'w';
  const bg = w ? '#fbfcfe' : '#2c3a52';
  const ring = w ? '#516d98' : '#91aed2';
  const ink = w ? '#17243a' : '#edf4fc';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
    `<circle cx="50" cy="53" r="40" fill="#000" opacity=".18"/>` +
    `<circle cx="50" cy="50" r="40" fill="${bg}" stroke="${w ? '#22304a' : '#0f1726'}" stroke-width="3"/>` +
    `<circle cx="50" cy="50" r="33" fill="none" stroke="${ring}" stroke-width="2.5"/>` +
    `<text x="50" y="51" text-anchor="middle" dominant-baseline="central" font-size="40" font-weight="700" fill="${ink}" ` +
    `font-family="'Noto Serif TC','PMingLiU','Songti TC','Noto Sans TC','Microsoft JhengHei',serif">${ZH[type]}</text></svg>`;
}

export const PIECE_SETS = [
  { id: 'round', name: '圓潤' },
  { id: 'cute', name: 'Q 版' },
  { id: 'flat', name: '扁平' },
  { id: 'zh', name: '中文字' },
  { id: 'wikipedia', name: '經典', png: true },
  { id: 'neo', name: 'Neo', png: true },
];

const cache = new Map();
// code 例如 'wN'
export function pieceSrc(set, code) {
  const key = set + code;
  if (cache.has(key)) return cache.get(key);
  const def = PIECE_SETS.find((s) => s.id === set) || PIECE_SETS[0];
  let src;
  if (def.png) src = `img/chesspieces/${def.id}/${code}.png`;
  else {
    const color = code[0];
    const type = code[1].toLowerCase();
    const svg = def.id === 'zh' ? zhSvg(type, color) : shapeSvg(type, color, def.id);
    src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }
  cache.set(key, src);
  return src;
}

export const BOARD_THEMES = [
  { id: 'mist', name: '霧藍', light: '#e6eef8', dark: '#8fa9cb' },
  { id: 'green', name: '綠色', light: '#eeeed2', dark: '#769656' },
  { id: 'wood', name: '木紋', light: '#f0d9b5', dark: '#b58863' },
  { id: 'lavender', name: '淡紫', light: '#ece8f6', dark: '#a79fc9' },
  { id: 'slate', name: '石板', light: '#d9dde3', dark: '#6f7b8d' },
  { id: 'coral', name: '珊瑚', light: '#f6e7dc', dark: '#d68f74' },
  { id: 'mint', name: '薄荷', light: '#e3f1ea', dark: '#7eb39b' },
  { id: 'night', name: '夜色', light: '#5d6f8c', dark: '#2f3c55' },
];
