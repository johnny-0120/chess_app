// 離線快取：程式本體 network-first（拿得到新版就用新版），引擎與圖片 cache-first
const VERSION = 'v7-2026-12-01';
const SHELL = `shell-${VERSION}`;
const ASSETS = `assets-${VERSION}`;

const SHELL_FILES = [
  './', 'index.html', 'app.js', 'manifest.webmanifest',
  'css/app.css', 'js/analyzer.js', 'js/importers.js', 'js/vendor/chess.esm.js',
  'js/board.js', 'js/pieces.js', 'js/mascot.js', 'js/account.js',
  'icons/icon-192.png',
  'sounds/move-self.mp3', 'sounds/check.mp3',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== ASSETS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Chess.com / Lichess API 不快取
  if (url.pathname.startsWith('/api/')) return;     // 雲端紀錄不快取

  const isAsset = /\/(engine|img)\//.test(url.pathname);
  if (isAsset) {
    event.respondWith(
      caches.open(ASSETS).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // 導覽請求（含分享 ?text=...）一律回首頁
  const key = req.mode === 'navigate' ? new Request(new URL('./', self.location).href) : req;
  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) caches.open(SHELL).then((c) => c.put(key, res.clone()));
        return res;
      })
      .catch(() => caches.match(key).then((hit) => hit || caches.match('index.html')))
  );
});
