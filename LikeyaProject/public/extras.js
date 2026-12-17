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

  // Просмотр PDF прямо на сайте: страницы рисуются картинками, поэтому PDF нельзя править и он одинаково работает на телефоне
  window.renderPdfViewer = async (box, url) => {
    const mark = box._mark = {};
    box.innerHTML = `<div class="flex items-center justify-between gap-2 bg-vintage-sidebar border border-vintage-border rounded-lg px-3 py-2 text-xs text-gold shrink-0">
        <span data-info>Загрузка PDF…</span>
        <span class="flex gap-2"><button data-z="-1" class="w-8 h-8 rounded border border-vintage-border hover:border-gold" aria-label="Уменьшить"><i class="fa-solid fa-minus"></i></button><button data-z="1" class="w-8 h-8 rounded border border-vintage-border hover:border-gold" aria-label="Увеличить"><i class="fa-solid fa-plus"></i></button></span>
      </div>
      <div data-scroll class="flex-1 min-h-0 overflow-auto mt-2 bg-black/40 rounded-lg p-2" style="-webkit-touch-callout:none;user-select:none;-webkit-user-select:none"></div>`;
    box.oncontextmenu = e => e.preventDefault();
    box.style.minHeight = '60vh';
    const info = box.querySelector('[data-info]'), scroll = box.querySelector('[data-scroll]');
    try {
      const lib = await loadPdfJs();
      const pdf = await lib.getDocument(source(url)).promise;
      if (box._mark !== mark) return;
      const first = await pdf.getPage(1);
      let zoom = 1, io;
      const draw = () => {
        io && io.disconnect();
        scroll.innerHTML = '';
        const w = Math.max(200, scroll.clientWidth - 16) * zoom;
        const base = first.getViewport({ scale: 1 });
        const scale = w / base.width;
        const holders = [];
        io = new IntersectionObserver(async es => {
          for (const e of es) {
            if (!e.isIntersecting || e.target._done) continue;
            e.target._done = true;
            const page = await pdf.getPage(+e.target.dataset.n);
            const vp = page.getViewport({ scale });
            const dpr = Math.min(window.devicePixelRatio || 1, 2);
            const c = document.createElement('canvas');
            c.width = vp.width * dpr; c.height = vp.height * dpr;
            c.style.width = vp.width + 'px'; c.style.height = vp.height + 'px';
            c.draggable = false;
            e.target.style.height = vp.height + 'px';
            e.target.append(c);
            await page.render({ canvasContext: c.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
          }
        }, { root: scroll, rootMargin: '700px 0px' });
        for (let i = 1; i <= pdf.numPages; i++) {
          const h = document.createElement('div');
          h.dataset.n = i;
          h.style.cssText = `width:${w}px;height:${base.height * scale}px;background:#fff;margin:0 auto 10px`;
          scroll.append(h); holders.push(h); io.observe(h);
        }
        const upd = () => {
          const y = scroll.scrollTop + scroll.clientHeight / 3;
          const cur = holders.findIndex(h => h.offsetTop + h.offsetHeight > y) + 1;
          info.textContent = `Страница ${cur || 1} из ${pdf.numPages}`;
        };
        scroll.onscroll = upd; upd();
      };
      draw();
      box.onclick = e => {
        const z = e.target.closest('[data-z]'); if (!z) return;
        zoom = Math.min(3, Math.max(0.6, zoom + (+z.dataset.z) * 0.25));
        draw();
      };
    } catch (err) {
      info.textContent = 'Не удалось открыть PDF';
      scroll.innerHTML = `<p class="text-sm text-red-300 p-4">${String(err.message || err).replace(/[<>]/g, '')}</p>`;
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
