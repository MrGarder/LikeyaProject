// Экран блокировки: заблокированный аккаунт не может ничего делать, даже выйти.
// Также: постоянный идентификатор устройства (для защиты от обхода блокировки) и выход при недействительной сессии.
(() => {
  // ---------- идентификатор устройства: хранится в localStorage, куке и IndexedDB сразу ----------
  const ok = v => /^[A-Za-z0-9-]{16,64}$/.test(v || '');
  const rid = () => (crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''));
  const getCookie = n => (document.cookie.match(new RegExp('(?:^|; )' + n + '=([^;]*)')) || [])[1];
  const setCookie = (n, v) => { document.cookie = `${n}=${v}; Path=/; Max-Age=${5 * 365 * 86400}; SameSite=Lax${location.protocol === 'https:' ? '; Secure' : ''}`; };
  const lsGet = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* запрещено */ } };
  const idb = (mode, val) => new Promise(res => {
    try {
      const q = indexedDB.open('likeya-dev', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('k');
      q.onerror = () => res(null);
      q.onsuccess = () => {
        try {
          const tx = q.result.transaction('k', mode === 'get' ? 'readonly' : 'readwrite'), st = tx.objectStore('k');
          if (mode === 'get') { const g = st.get('did'); g.onsuccess = () => res(g.result || null); g.onerror = () => res(null); }
          else { st.put(val, 'did'); tx.oncomplete = () => res(true); tx.onerror = () => res(null); }
        } catch { res(null); }
      };
    } catch { res(null); }
  });
  async function makeFp() {
    const p = [navigator.userAgent, navigator.language, (navigator.languages || []).join(), screen.width + 'x' + screen.height + 'x' + screen.colorDepth, devicePixelRatio,
      Intl.DateTimeFormat().resolvedOptions().timeZone, navigator.hardwareConcurrency, navigator.deviceMemory, navigator.maxTouchPoints, navigator.platform];
    try {
      const c = document.createElement('canvas'); c.width = 200; c.height = 40;
      const x = c.getContext('2d'); x.textBaseline = 'top'; x.font = '16px Arial'; x.fillStyle = '#f60'; x.fillRect(10, 5, 80, 20); x.fillStyle = '#069'; x.fillText('Likeya fp 1.0', 4, 8);
      p.push(c.toDataURL());
    } catch { /* нет canvas */ }
    try { const g = document.createElement('canvas').getContext('webgl'), e = g && g.getExtension('WEBGL_debug_renderer_info'); if (e) p.push(g.getParameter(e.UNMASKED_RENDERER_WEBGL)); } catch { /* нет webgl */ }
    const data = new TextEncoder().encode(p.join('|'));
    if (window.crypto && crypto.subtle) return [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32);
    let h = 7; for (const b of data) h = (h * 31 + b) >>> 0;
    return h.toString(16).padStart(8, '0').repeat(2);
  }
  window.deviceReady = (async () => {
    let id = [lsGet('did'), getCookie('did')].find(ok);
    if (!id) { const v = await idb('get'); if (ok(v)) id = v; }
    if (!id) id = rid();
    lsSet('did', id); setCookie('did', id); idb('put', id);
    // отпечаток считается один раз за сессию (создание canvas/WebGL на каждой странице замедляло открытие)
    let fp = ''; try { fp = sessionStorage.getItem('dfp') || ''; } catch { /* нельзя */ }
    if (!/^[a-f0-9]{16,64}$/.test(fp)) { fp = await makeFp().catch(() => ''); try { fp && sessionStorage.setItem('dfp', fp); } catch { /* нельзя */ } }
    if (fp) setCookie('dfp', fp);
    return { id, fp };
  })();

  const origFetch = window.fetch.bind(window);
  let shown = false, timer;
  const fmt = d => new Date(d).toLocaleString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  window.showBanScreen = info => {
    if (shown) return;
    shown = true;
    const o = document.createElement('div');
    o.id = 'banScreen';
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#0f0e0c;display:flex;align-items:center;justify-content:center;padding:24px;font-family:Montserrat,system-ui,sans-serif;text-align:center;overflow:auto';
    const box = document.createElement('div');
    box.style.cssText = 'max-width:420px;width:100%;border:1px solid #7f1d1d;background:#181613;border-radius:16px;padding:32px 24px;color:#d1d5db';
    const add = (tag, css, text) => { const e = document.createElement(tag); e.style.cssText = css; e.textContent = text; box.append(e); return e; };
    add('div', 'font-size:52px;line-height:1', '⛔');
    add('h1', 'font-size:24px;font-weight:700;color:#e6ca85;margin:14px 0 10px', 'Аккаунт заблокирован');
    if (info && info.reason) add('p', 'font-size:14px;margin:0 0 10px;word-break:break-word', 'Причина: ' + info.reason);
    add('p', 'font-size:14px;margin:0 0 10px;color:#f87171', info && info.until ? 'Блокировка действует до ' + fmt(info.until) : 'Блокировка бессрочная');
    add('p', 'font-size:12px;margin:0;color:#6b7280', 'Пока аккаунт заблокирован, пользоваться сайтом нельзя. Если блокировка снимется, страница обновится сама.');
    o.append(box);
    document.body.append(o);
    document.body.style.overflow = 'hidden';
    [...document.body.children].forEach(c => { if (c !== o) c.inert = true; });
    // блокировка может сняться: проверяем раз в 30 секунд (и с токеном, и без — по устройству)
    timer = setInterval(async () => {
      try {
        const t = localStorage.getItem('token');
        const r = await origFetch(t ? '/api/auth/me' : '/api/auth/device-status', t ? { headers: { Authorization: 'Bearer ' + t } } : {});
        if (t ? r.ok : !(await r.json()).banned) location.reload();
      } catch { /* нет сети */ }
    }, 30000);
  };

  window.fetch = async (...args) => {
    const r = await origFetch(...args);
    if (r.status === 403) r.clone().json().then(d => d && d.banned && showBanScreen(d)).catch(() => {});
    // сессия закрыта (вышли с этого устройства, токен устарел) — на страницу входа
    if (r.status === 401 && !/\/login\.html$/.test(location.pathname)) {
      const u = String(typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '');
      if (/\/api\//.test(u) && !/\/api\/auth\/(login|register)/.test(u)) {
        localStorage.removeItem('token'); localStorage.removeItem('user');
        location.replace('/login.html');
      }
    }
    return r;
  };

  // проверка при открытии любой страницы
  const check = () => { if (localStorage.getItem('token')) fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } }).catch(() => {}); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check); else check();
})();
