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
  window.lkBadge = badge;
  window.addEventListener('load', () => setTimeout(badge, 700));
  setInterval(badge, 45000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) badge(); });
})();
