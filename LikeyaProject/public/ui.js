// Общие мелочи интерфейса: плавный переход между страницами и значок «есть новые сообщения техподдержки»
(() => {
  // плавное затухание при переходе на другую страницу сайта (музыка при этом не прерывается)
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if ((a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    let u; try { u = new URL(a.href, location.href); } catch { return; }
    if (u.origin !== location.origin || !/(\.html|\/)$/.test(u.pathname)) return;
    if (u.pathname === location.pathname && u.search === location.search) return;   // якорь на этой же странице
    e.preventDefault();
    document.documentElement.classList.add('lk-leave');
    setTimeout(() => { location.href = u.href; }, 140);
  });
  window.addEventListener('pageshow', () => document.documentElement.classList.remove('lk-leave'));


  const tk = () => localStorage.getItem('token');
  // ---------- загрузка: показывается только если что-то грузится заметно долго ----------
  const lkLoad = (() => {
    let n = 0, full = false, t, el, kill;
    const make = () => { el = document.createElement('div'); el.id = 'lkLoader'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<div class="lk-bar"></div><div class="lk-spin"><div class="lk-ring"></div><span>Загрузка…</span></div>'; document.body.append(el); };
    const paint = () => { if (!el) make(); el.classList.toggle('full', full); el.classList.add('on'); clearTimeout(kill); kill = setTimeout(off, 15000); };
    const off = () => { clearTimeout(t); n = 0; full = false; if (el) el.classList.remove('on', 'full'); };
    return {
      // delay — через сколько мс показать (быстрое соединение: ничего не мигает); big — затемнение со значком
      start(delay = 450, big = false) {
        n++; if (big) full = true;
        if (n === 1) { clearTimeout(t); t = setTimeout(paint, delay); }
        else if (el && el.classList.contains('on') && big) paint();
        let ended = false;
        return () => { if (ended) return; ended = true; n = Math.max(0, n - 1); if (!n) off(); };
      },
      async wrap(job, { delay = 450, big = false } = {}) { const done = this.start(delay, big); try { return await (typeof job === 'function' ? job() : job); } finally { done(); } },
      reset: off
    };
  })();
  window.lkLoad = lkLoad;
  window.addEventListener('pageshow', () => lkLoad.reset());

  // медленный ответ сервера: тонкая полоса сверху (опрос в фоне не считается)
  const QUIET = /\/api\/(chat\/(messages|list|unread|find|file)|support\/unread|social\/(reading|notifications|stats|seen)|auth\/me|prefs)/;
  const f0 = window.fetch.bind(window);
  window.fetch = (...a) => {
    const url = String(typeof a[0] === 'string' ? a[0] : (a[0] && a[0].url) || '');
    if (!/^\/api\//.test(url.replace(location.origin, '')) || QUIET.test(url)) return f0(...a);
    const done = lkLoad.start(900, false);
    return f0(...a).finally(done);
  };

  // ---------- личные настройки (фон, музыка, фоны чатов): хранятся в аккаунте ----------
  const BG = {
    library: null,
    night: 'linear-gradient(160deg,#0b1020 0%,#16204a 55%,#05070f 100%)',
    wine: 'linear-gradient(160deg,#1c0a10 0%,#4a1424 55%,#0d0407 100%)',
    forest: 'linear-gradient(160deg,#07140f 0%,#14402e 55%,#040b08 100%)',
    graphite: 'linear-gradient(160deg,#141414 0%,#2b2b2e 55%,#09090a 100%)',
    dawn: 'linear-gradient(160deg,#150d24 0%,#3d2160 55%,#0a0612 100%)',
    sand: 'linear-gradient(160deg,#1a1408 0%,#4a3a17 55%,#0c0904 100%)',
    ocean: 'linear-gradient(160deg,#04141b 0%,#0d4a5c 55%,#020a0e 100%)',
    plum: 'linear-gradient(160deg,#1a0a1c 0%,#4b1d52 55%,#0b040c 100%)',
    emerald: 'linear-gradient(160deg,#031612 0%,#0b5c4a 55%,#020b09 100%)',
    coffee: 'linear-gradient(160deg,#170e09 0%,#4a2e1d 55%,#0a0604 100%)',
    midnight: 'linear-gradient(160deg,#05060a 0%,#111a2e 55%,#000000 100%)',
    rose: 'linear-gradient(160deg,#1f0b12 0%,#6b2942 55%,#10050a 100%)',
    steel: 'linear-gradient(160deg,#0e1318 0%,#33465a 55%,#070a0d 100%)'
  };
  const BG_NAMES = { library: 'Библиотека', night: 'Ночь', wine: 'Вино', forest: 'Лес', graphite: 'Графит', dawn: 'Рассвет', sand: 'Песок', ocean: 'Океан', plum: 'Слива', emerald: 'Изумруд', coffee: 'Кофе', midnight: 'Полночь', rose: 'Роза', steel: 'Сталь' };
  window.lkBgPresets = { css: BG, names: BG_NAMES };
  window.lkBgCss = p => !p || p.type === 'default' ? null : p.type === 'preset' ? (BG[p.preset] || null) : p.type === 'custom' && p.file ? `url("/api/prefs/file/${p.file}")` : null;
  const readPrefs = () => { try { return JSON.parse(localStorage.getItem('lkPrefs')) || {}; } catch { return {}; } };
  window.lkPrefs = readPrefs();
  const paintBg = () => { const v = lkBgCss(window.lkPrefs.bg); if (v) document.documentElement.style.setProperty('--lk-bg', v); else document.documentElement.style.removeProperty('--lk-bg'); };
  const setPrefs = d => { window.lkPrefs = d || {}; try { localStorage.setItem('lkPrefs', JSON.stringify(window.lkPrefs)); } catch { /* нельзя */ } paintBg(); document.dispatchEvent(new CustomEvent('lkprefs')); };
  window.lkSetPrefs = setPrefs;
  window.lkSavePrefs = async patch => {
    const r = await fetch('/api/prefs', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tk() }, body: JSON.stringify(patch) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message || 'Не удалось сохранить');
    setPrefs(d); return d;
  };
  paintBg();
  if (tk() && !/login\.html$/.test(location.pathname)) {
    fetch('/api/prefs', { headers: { Authorization: 'Bearer ' + tk() } }).then(r => r.ok ? r.json() : null).then(d => { if (d) setPrefs(d); }).catch(() => {});
  }

  // переход на другую страницу: если ответ идёт долго, показываем загрузку
  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if ((a.target && a.target !== '_self') || a.hasAttribute('download')) return;
    let u; try { u = new URL(a.href, location.href); } catch { return; }
    if (u.origin !== location.origin || !/(\.html|\/)$/.test(u.pathname)) return;
    if (u.pathname === location.pathname && u.search === location.search) return;
    lkLoad.start(450, true);
  }, true);

  // значок непрочитанных сообщений поддержки: <span data-support-badge class="hidden"></span>
  const token = () => localStorage.getItem('token');
  async function badge() {
    if (!token() || document.hidden || !document.querySelector('[data-support-badge]')) return;
    try {
      const r = await fetch('/api/support/unread', { headers: { Authorization: 'Bearer ' + token() } });
      if (!r.ok) return;
      const d = await r.json();
      document.querySelectorAll('[data-support-badge]').forEach(el => { el.textContent = d.count > 99 ? '99+' : d.count; el.classList.toggle('hidden', !d.count); });
    } catch { /* нет сети */ }
  }
  async function chatBadge() {
    if (!token() || document.hidden || !document.querySelector('[data-chat-badge]')) return;
    try {
      const r = await fetch('/api/chat/unread', { headers: { Authorization: 'Bearer ' + token() } });
      if (!r.ok) return;
      const d = await r.json();
      document.querySelectorAll('[data-chat-badge]').forEach(el => { el.textContent = d.count > 99 ? '99+' : d.count; el.classList.toggle('hidden', !d.count); });
    } catch { /* нет сети */ }
  }
  window.lkBadge = badge;
  window.addEventListener('load', () => setTimeout(() => { badge(); chatBadge(); }, 700));
  setInterval(() => { badge(); chatBadge(); }, 45000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { badge(); chatBadge(); } });

  // ---------- телефон: свайп для меню и кнопка «наверх» (только на главной) ----------
  const sb = document.getElementById('sidebar');
  if (sb && typeof window.toggleSidebar === 'function') {
    let sx = 0, sy = 0, tracking = false;
    const isOpen = () => !sb.classList.contains('-translate-x-full');
    const modalOpen = () => [...document.querySelectorAll('[id$="Modal"]')].some(m => !m.classList.contains('hidden'));
    document.addEventListener('touchstart', e => {
      if (innerWidth >= 768 || e.touches.length !== 1 || modalOpen()) { tracking = false; return; }
      const t = e.touches[0]; sx = t.clientX; sy = t.clientY;
      tracking = isOpen() || sx < 22;   // открыть можно свайпом от левого края
    }, { passive: true });
    document.addEventListener('touchend', e => {
      if (!tracking) return; tracking = false;
      const t = e.changedTouches[0], dx = t.clientX - sx, dy = Math.abs(t.clientY - sy);
      if (dy > 60) return;
      if (!isOpen() && dx > 70) window.toggleSidebar();
      else if (isOpen() && dx < -70) window.toggleSidebar();
    }, { passive: true });
  }
  if (document.getElementById('presentationsGrid')) {
    const up = document.createElement('button');
    up.id = 'lkUp'; up.type = 'button'; up.setAttribute('aria-label', 'Наверх'); up.innerHTML = '<i class="fa-solid fa-chevron-up"></i>';
    document.addEventListener('DOMContentLoaded', () => document.body.append(up));
    const main = () => document.querySelector('main');
    const top = () => Math.max(window.scrollY, (main() || {}).scrollTop || 0);
    const check = () => up.classList.toggle('show', top() > 700);
    window.addEventListener('scroll', check, { passive: true });
    document.addEventListener('scroll', check, { passive: true, capture: true });
    up.onclick = () => { window.scrollTo({ top: 0 }); const m = main(); if (m) m.scrollTo({ top: 0 }); };
  }
})();
