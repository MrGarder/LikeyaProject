// Service worker: делает сайт устанавливаемым приложением.
// Данные (/api, /files, /view, /auth) никогда не кэшируются, как и перенаправления на вход — материалы всегда берутся с сервера.
const CACHE = 'likeya-shell-v15';
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(['/', '/offline.js', '/app.js', '/ban.js', '/ui.css', '/tailwind.css', '/player.js', '/zoom.js', '/ui.js', '/report.js', '/crop.js', '/author.js', '/settings.js', '/push.js', '/install.js', '/extras.js', '/money.js', '/social.js'].map(u => c.add(u))))); });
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

// ---------- уведомления ----------
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { /* пустое */ }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    // этот чат уже открыт на экране — не дублируем
    if (d.url && d.url.includes('?chat=') && list.some(c => c.focused && c.url.endsWith(d.url))) return;
    return self.registration.showNotification(d.title || 'LikeyaProject', { body: d.body || '', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png', tag: d.tag, renotify: !!d.tag, data: { url: d.url || '/' } });
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async list => {
    const same = list.find(c => c.url === url);
    if (same) return same.focus();
    return self.clients.openWindow(url);
  }));
});
