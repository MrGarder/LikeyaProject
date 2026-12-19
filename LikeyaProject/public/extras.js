// Дополнения главной страницы: PDF-просмотрщик, обложка, избранное с сервера, ссылка в админку, аватар автора
(() => {
  const STAFF = ['Администратор', 'Модератор'];
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const letterOf = s => (String(s || 'А')[0] || 'А').toUpperCase().replace(/[&<>"']/g, '');

  // ---- маленькая аватарка автора (если картинки нет — буква) ----
  window.authorFace = (item, size = 'w-5 h-5') => `<span class="relative inline-flex ${size} shrink-0 rounded-full bg-gold/20 text-gold text-[10px] font-bold items-center justify-center overflow-hidden border border-gold/30">${letterOf(item.author)}${item.authorId ? `<img src="/api/social/avatar/${item.authorId}" alt="" loading="lazy" class="absolute inset-0 w-full h-full object-cover" onerror="this.remove()">` : ''}</span>`;

  // ---- pdf.js ----
  let pdfReady;
  const loadPdfJs = () => pdfReady ||= new Promise((ok, fail) => {
    if (window.pdfjsLib) return ok(window.pdfjsLib);
    const s = document.createElement('script');
    s.src = PDFJS;
    s.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = WORKER; ok(pdfjsLib); };
    s.onerror = () => { pdfReady = null; fail(new Error('Не удалось загрузить просмотрщик PDF')); };
    document.head.append(s);
  });
  const source = url => {
    if (url.startsWith('data:')) { // старые PDF, сохранённые как base64
      const bin = atob(url.split(',')[1]);
      return { data: Uint8Array.from(bin, c => c.charCodeAt(0)) };
    }
    return { url };
  };

  // Просмотр PDF прямо на сайте: страницы листаются свайпом (справа налево — вперёд), кнопки тоже работают.
  // Страницы рисуются картинками, поэтому PDF нельзя править и он одинаково работает на телефоне.
  window.renderPdfViewer = async (box, url) => {
    const mark = box._mark = {};
    const btn = 'w-9 h-9 rounded border border-vintage-border hover:border-gold disabled:opacity-30';
    box.innerHTML = `<div class="flex items-center justify-between gap-2 bg-vintage-sidebar border border-vintage-border rounded-lg px-2 py-2 text-xs text-gold shrink-0">
        <span class="flex items-center gap-1.5"><button data-nav="-1" aria-label="Предыдущая страница" class="${btn}"><i class="fa-solid fa-chevron-left"></i></button><span data-info class="min-w-[104px] text-center">Загрузка PDF…</span><button data-nav="1" aria-label="Следующая страница" class="${btn}"><i class="fa-solid fa-chevron-right"></i></button></span>
        <span class="flex gap-1.5"><button data-z="-1" aria-label="Уменьшить" class="${btn}"><i class="fa-solid fa-minus"></i></button><button data-z="1" aria-label="Увеличить" class="${btn}"><i class="fa-solid fa-plus"></i></button></span>
      </div>
      <div data-stage class="flex-1 min-h-0 overflow-auto mt-2 bg-black/40 rounded-lg flex" style="min-height:50vh;touch-action:pan-y pinch-zoom;-webkit-touch-callout:none;user-select:none;-webkit-user-select:none"><div data-holder class="m-auto"></div></div>`;
    box.oncontextmenu = e => e.preventDefault();
    const info = box.querySelector('[data-info]'), stage = box.querySelector('[data-stage]'), holder = box.querySelector('[data-holder]');
    const navBtns = box.querySelectorAll('[data-nav]');
    try {
      const lib = await loadPdfJs();
      const pdf = await lib.getDocument(source(url)).promise;
      if (box._mark !== mark) return;
      let n = 1, zoom = 1, token = 0;
      const alive = () => box.isConnected && box._mark === mark;

      const render = async dir => {
        const t = ++token;
        const page = await pdf.getPage(n);
        if (t !== token) return;
        const base = page.getViewport({ scale: 1 });
        const fit = Math.min(Math.max(stage.clientWidth - 16, 160) / base.width, Math.max(stage.clientHeight - 16, 160) / base.height);
        const vp = page.getViewport({ scale: fit * zoom });
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const c = document.createElement('canvas');
        c.width = vp.width * dpr; c.height = vp.height * dpr;
        c.style.cssText = `width:${vp.width}px;height:${vp.height}px;background:#fff;display:block;margin:8px`;
        c.draggable = false;
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
        if (t !== token || !alive()) return;
        holder.replaceChildren(c);
        if (dir) c.animate([{ transform: `translateX(${dir * 70}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 230, easing: 'ease-out' });
        info.textContent = `Страница ${n} из ${pdf.numPages}`;
        navBtns[0].disabled = n <= 1; navBtns[1].disabled = n >= pdf.numPages;
        stage.style.touchAction = zoom > 1 ? 'auto' : 'pan-y pinch-zoom';
        if (n < pdf.numPages) pdf.getPage(n + 1).catch(() => {}); // следующая страница готовится заранее
      };
      const go = d => {
        const m = n + d;
        if (m < 1 || m > pdf.numPages) return;
        n = m; stage.scrollTo(0, 0); render(d);
      };

      // свайп: справа налево — следующая страница, слева направо — предыдущая
      let sx, sy;
      stage.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; });
      stage.addEventListener('pointerup', e => {
        if (sx == null) return;
        const dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
        if (zoom <= 1.05 && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
      });
      stage.addEventListener('pointercancel', () => { sx = null; });

      box.onclick = e => {
        const nv = e.target.closest('[data-nav]');
        if (nv) return go(+nv.dataset.nav);
        const z = e.target.closest('[data-z]'); if (!z) return;
        zoom = Math.min(3, Math.max(1, zoom + (+z.dataset.z) * 0.5));
        render(0);
      };
      const keys = e => {
        if (!alive()) return document.removeEventListener('keydown', keys);
        if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1);
      };
      document.addEventListener('keydown', keys);
      let rt;
      const resize = () => {
        if (!alive()) return window.removeEventListener('resize', resize);
        clearTimeout(rt); rt = setTimeout(() => render(0), 200);
      };
      window.addEventListener('resize', resize);
      render(0);
    } catch (err) {
      info.textContent = 'Не удалось открыть PDF';
      holder.innerHTML = `<p class="text-sm text-red-300 p-4">${String(err.message || err).replace(/[<>]/g, '')}</p>`;
    }
  };

  // Обложка PDF = его первая страница (если автор не выбрал своё фото)
  window.makePdfCover = async file => {
    const lib = await loadPdfJs();
    const pdf = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const page = await pdf.getPage(1);
    const vp = page.getViewport({ scale: 700 / page.getViewport({ scale: 1 }).width });
    const c = Object.assign(document.createElement('canvas'), { width: vp.width, height: vp.height });
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    return new Promise(r => c.toBlob(r, 'image/jpeg', 0.82));
  };

  // Фото с устройства уменьшается перед отправкой
  window.shrinkCover = async file => {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1000 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k });
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    return new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
  };

  // ---- фото-слайды: листание свайпом, кнопки «Назад/Далее» остаются ----
  const baseChange = window.changeSlide;
  window.changeSlide = d => { window._slideDir = d; baseChange(d); };
  const baseViewer = window.renderSlideViewer;
  window.renderSlideViewer = () => {
    baseViewer();
    const mc = document.getElementById('modalContent');
    const wrap = mc.firstElementChild;
    if (wrap) { wrap.dataset.swipe = '1'; wrap.style.touchAction = 'pan-y pinch-zoom'; }
    const img = mc.querySelector('img');
    if (img && window._slideDir) img.animate([{ transform: `translateX(${window._slideDir * 60}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 230, easing: 'ease-out' });
    window._slideDir = 0;
  };
  (() => {
    let sx, sy;
    const mc = document.getElementById('modalContent');
    mc.addEventListener('pointerdown', e => { sx = e.target.closest('[data-swipe]') ? e.clientX : null; sy = e.clientY; });
    mc.addEventListener('pointerup', e => {
      if (sx == null) return;
      const dx = e.clientX - sx, dy = e.clientY - sy; sx = null;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const i = window.currentSlideIndex, n = (window.activeSlidesList || []).length;
      if (dx < 0 && i < n - 1) changeSlide(1);
      else if (dx > 0 && i > 0) changeSlide(-1);
    });
  })();

  // ---- ссылка «Админ» для администратора и модераторов ----
  const baseUI = window.renderUserUI;
  window.renderUserUI = u => {
    baseUI(u);
    if (!u || !STAFF.includes(u.role)) return;
    const link = `<a href="admin.html" class="inline-flex items-center gap-1 border border-gold/40 text-gold px-2.5 py-1 rounded-full text-[11px] hover:bg-gold/10"><i class="fa-solid fa-shield-halved"></i><span class="hidden sm:inline">${u.role === 'Администратор' ? 'Админ' : 'Модератор'}</span></a>`;
    document.getElementById('headerAuthWidget')?.firstElementChild?.insertAdjacentHTML('afterbegin', link);
    document.getElementById('sidebarUserProfile')?.insertAdjacentHTML('beforeend', `<a href="admin.html" class="mt-3 block text-center border border-gold/40 text-gold py-2 rounded-lg text-xs"><i class="fa-solid fa-shield-halved mr-1"></i>Панель управления</a>`);
  };

  // ---- при открытии сайта: свежие данные аккаунта и избранное с сервера ----
  window.addEventListener('load', async () => {
    const token = localStorage.getItem('token');
    if (!token) return;
    try {
      const r = await fetch('/api/auth/me', { headers: authHeaders() });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        if (d.banned) return; // экран блокировки показывает ban.js; из аккаунта не выходим
        localStorage.removeItem('token'); localStorage.removeItem('user');
        window.currentUser = null; window.userFavorites = []; renderUserUI(null);
        if (d.banned || r.status === 403) showInfoModal('Доступ закрыт', d.message || 'Аккаунт заблокирован');
        return;
      }
      localStorage.setItem('user', JSON.stringify(d.user));
      window.currentUser = d.user;
      window.userFavorites = (d.user.favorites || []).map(String);
      document.getElementById('fav-count').innerText = window.userFavorites.length;
      renderUserUI(d.user);
      switchTab(currentTab);
    } catch { /* нет сети — остаются сохранённые данные */ }
  });
})();
