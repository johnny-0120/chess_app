// 吉祥物「兵兵」：圓滾滾的小兵，表情跟著棋步品質變化。
// mood: happy | great | think | hmm | sad | oops | wave

const INK = '#17243a';

function eyes(mood) {
  switch (mood) {
    case 'great':
      return `<path d="M42 53 Q47 46 52 53 M68 53 Q73 46 78 53" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>`;
    case 'oops':
      return `<circle cx="47" cy="51" r="6.5" fill="#fff" stroke="${INK}" stroke-width="2.4"/><circle cx="73" cy="51" r="6.5" fill="#fff" stroke="${INK}" stroke-width="2.4"/>` +
        `<circle cx="47" cy="52" r="2.4" fill="${INK}"/><circle cx="73" cy="52" r="2.4" fill="${INK}"/>`;
    case 'sad':
      return `<ellipse cx="47" cy="53" rx="3.4" ry="4.2" fill="${INK}"/><ellipse cx="73" cy="53" rx="3.4" ry="4.2" fill="${INK}"/>` +
        `<path d="M40 45 L51 48 M80 45 L69 48" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`;
    case 'think':
      return `<ellipse cx="48" cy="50" rx="3.4" ry="4.4" fill="${INK}"/><ellipse cx="74" cy="50" rx="3.4" ry="4.4" fill="${INK}"/>` +
        `<circle cx="49.2" cy="48.4" r="1.2" fill="#fff"/><circle cx="75.2" cy="48.4" r="1.2" fill="#fff"/>`;
    case 'hmm':
      return `<path d="M42 52 H52" stroke="${INK}" stroke-width="3.2" stroke-linecap="round"/><ellipse cx="73" cy="52" rx="3.4" ry="4.4" fill="${INK}"/>`;
    default:
      return `<ellipse cx="47" cy="52" rx="3.6" ry="4.6" fill="${INK}"/><ellipse cx="73" cy="52" rx="3.6" ry="4.6" fill="${INK}"/>` +
        `<circle cx="48.4" cy="50.2" r="1.3" fill="#fff"/><circle cx="74.4" cy="50.2" r="1.3" fill="#fff"/>`;
  }
}

function mouth(mood) {
  switch (mood) {
    case 'great':
      return `<path d="M52 61 Q60 61 68 61 Q67 71 60 71 Q53 71 52 61 Z" fill="${INK}"/><path d="M55.5 67.5 Q60 65 64.5 67.5 Q62 70.5 60 70.5 Q58 70.5 55.5 67.5 Z" fill="#f28da6"/>`;
    case 'oops':
      return `<ellipse cx="60" cy="66" rx="4.2" ry="5.2" fill="${INK}"/>`;
    case 'sad':
      return `<path d="M54 67 Q60 61 66 67" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`;
    case 'think':
      return `<path d="M56 65 H64" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`;
    case 'hmm':
      return `<path d="M53 65 Q56.5 62.5 60 65 T67 65" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>`;
    default:
      return `<path d="M53 62 Q60 69 67 62" fill="none" stroke="${INK}" stroke-width="2.8" stroke-linecap="round"/>`;
  }
}

function extras(mood) {
  switch (mood) {
    case 'great':
      return `<g fill="#f3c94b" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round">` +
        `<path d="M16 26 l3 6 6 1 -4.5 4 1 6 -5.5 -3 -5.5 3 1 -6 -4.5 -4 6 -1 Z"/>` +
        `<path d="M101 16 l2.2 4.4 4.6 .7 -3.3 3.1 .8 4.6 -4.3 -2.3 -4.3 2.3 .8 -4.6 -3.3 -3.1 4.6 -.7 Z"/></g>`;
    case 'oops':
      return `<path d="M88 30 C92 38 95 42 91 46 C87 49 83 45 85 40 Z" fill="#bfe0ff" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>` +
        `<path d="M14 40 L22 44 M12 52 L21 52" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>`;
    case 'sad':
      return `<path d="M86 34 C89 40 91 43 88 46 C85 48 82 45 84 41 Z" fill="#bfe0ff" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>`;
    case 'think':
      return `<g fill="${INK}"><circle cx="96" cy="22" r="2.6"/><circle cx="104" cy="16" r="3"/><circle cx="113" cy="9" r="3.4"/></g>`;
    case 'hmm':
      return `<path d="M98 20 q4 -8 9 -3 q3 4 -3 7 v4" fill="none" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/><circle cx="104" cy="33" r="1.8" fill="${INK}"/>`;
    default:
      return '';
  }
}

function arms(mood) {
  const L = mood === 'great' || mood === 'wave'
    ? `<path d="M37 92 C28 86 24 78 26 72" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><circle cx="26" cy="70" r="5.5" fill="#91aed2" stroke="${INK}" stroke-width="3"/>`
    : `<ellipse cx="33" cy="98" rx="6" ry="8" fill="#91aed2" stroke="${INK}" stroke-width="3" transform="rotate(20 33 98)"/>`;
  const R = mood === 'great'
    ? `<path d="M83 92 C92 86 96 78 94 72" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><circle cx="94" cy="70" r="5.5" fill="#91aed2" stroke="${INK}" stroke-width="3"/>`
    : mood === 'think'
      ? `<path d="M84 96 C80 88 76 82 72 77" fill="none" stroke="${INK}" stroke-width="3" stroke-linecap="round"/><circle cx="71" cy="75" r="5" fill="#91aed2" stroke="${INK}" stroke-width="3"/>`
      : `<ellipse cx="87" cy="98" rx="6" ry="8" fill="#91aed2" stroke="${INK}" stroke-width="3" transform="rotate(-20 87 98)"/>`;
  return L + R;
}

export function mascotSVG(mood = 'happy', opts = {}) {
  const title = opts.title ? `<title>${opts.title}</title>` : '';
  return `<svg class="mascot-svg mood-${mood}" viewBox="0 0 120 132" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="兵兵">${title}` +
    `<ellipse cx="60" cy="126" rx="32" ry="5" fill="#17243a" opacity=".12"/>` +
    `<g class="m-body">` +
    arms(mood) +
    // 身體
    `<path d="M33 118 C33 98 43 86 47 81 L73 81 C77 86 87 98 87 118 Z" fill="#91aed2" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>` +
    `<path d="M47 116 C47 104 52 96 60 94 C68 96 73 104 73 116 Z" fill="#edf4fc" opacity=".9"/>` +
    // 底座
    `<rect x="25" y="113" width="70" height="13" rx="6.5" fill="#516d98" stroke="${INK}" stroke-width="3"/>` +
    // 圍巾
    `<path d="M40 80 Q60 90 80 80 L81 87 Q60 97 39 87 Z" fill="#b4adcf" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>` +
    `<path d="M70 89 L77 103 L67 100 Z" fill="#b4adcf" stroke="${INK}" stroke-width="2.4" stroke-linejoin="round"/>` +
    // 頭
    `<circle cx="60" cy="52" r="31" fill="#a8c0df" stroke="${INK}" stroke-width="3"/>` +
    `<path d="M38 38 Q45 27 57 25" fill="none" stroke="#edf4fc" stroke-width="4" stroke-linecap="round" opacity=".8"/>` +
    // 頭頂小呆毛
    `<path d="M60 21 C57 13 61 8 67 10 C63 12 62 16 64 20" fill="#a8c0df" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>` +
    // 腮紅
    `<ellipse cx="40" cy="63" rx="5.5" ry="3.4" fill="#f0a9bd" opacity=".8"/><ellipse cx="80" cy="63" rx="5.5" ry="3.4" fill="#f0a9bd" opacity=".8"/>` +
    eyes(mood) + mouth(mood) +
    `</g>` + extras(mood) +
    `</svg>`;
}

export const MOOD_BY_QUALITY = {
  'Book Move': 'happy',
  'Best Move': 'great',
  'Excellent': 'happy',
  'Good': 'happy',
  'Inaccuracy': 'hmm',
  'Mistake': 'sad',
  'Blunder': 'oops',
};
