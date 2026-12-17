// Экран блокировки: заблокированный аккаунт не может ничего делать, даже выйти.
(() => {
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
    if (localStorage.getItem('token')) {
      timer = setInterval(async () => {
        try {
          const r = await origFetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } });
          if (r.ok) location.reload();
        } catch { /* нет сети */ }
      }, 30000);
    }
  };

  window.fetch = async (...args) => {
    const r = await origFetch(...args);
    if (r.status === 403) r.clone().json().then(d => d && d.banned && showBanScreen(d)).catch(() => {});
    return r;
  };

  // проверка при открытии любой страницы
  const check = () => { if (localStorage.getItem('token')) fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + localStorage.getItem('token') } }).catch(() => {}); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', check); else check();
})();
