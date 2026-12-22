// Service worker: делает сайт устанавливаемым приложением.
// Данные (/api, /files, /view, /auth) никогда не кэшируются, как и перенаправления на вход — материалы всегда берутся с сервера.
const CACHE = 'likeya-shell-v15';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(['/', '/offline.js', '/ban.js', '/ui.css', '/tailwind.css', '/player.js']))); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin && /^\/(api|files|sites|view|auth)\//.test(url.pathname)) return;
  if (req.headers.has('range')) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res && !res.redirected && (res.ok || res.type === 'opaque')) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('/')))
  );
});
