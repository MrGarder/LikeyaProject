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
