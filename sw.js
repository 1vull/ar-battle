// =========================================================
// サービスワーカー：アプリ本体をキャッシュし、オフラインでも起動できるようにする
// ファイルを更新したら VERSION を上げてください（古いキャッシュが自動で消えます）
// =========================================================
const VERSION = 'arbattle-v0.2.2';
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/style.css',
  './js/main.js', './js/config.js',
  './js/core/events.js', './js/core/settings.js',
  './js/camera/camera.js',
  './js/render/renderer.js', './js/render/aim.js', './js/render/weaponModel.js', './js/render/weaponAnimator.js', './js/render/effects.js',
  './js/render/materials.js', './js/render/hands.js', './js/render/stage.js',
  './js/game/state.js', './js/game/weapon.js', './js/game/targets.js', './js/game/session.js',
  './js/audio/audio.js', './js/ui/hud.js', './js/ui/screens.js', './js/net/network.js',
  './js/vision/personDetector.js', './js/ui/personOverlay.js', './js/ui/lobby.js', './js/game/versus.js',
  './js/lib/trystero.mjs', './js/lib/qrcode.mjs',
  './js/lib/three.module.min.js', './js/lib/BufferGeometryUtils.js', './js/lib/RoomEnvironment.js', './js/lib/RoundedBoxGeometry.js',
  './fonts/barlow-condensed-latin-500-normal.woff2', './fonts/barlow-condensed-latin-600-normal.woff2', './fonts/barlow-condensed-latin-700-normal.woff2',
  './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 同じサイトのファイルだけを扱う。まずネットから取り、失敗したらキャッシュ（更新がすぐ反映される）
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    // cache: 'no-cache' … 毎回サーバーに更新を確認（変更がなければ304で軽い）
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
  );
});
