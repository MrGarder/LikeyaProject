// Дополнения главной страницы: PDF-просмотрщик, обложка, избранное с сервера, ссылка в админку, аватар автора
(() => {
  const STAFF = ['Администратор', 'Модератор'];
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const letterOf = s => (String(s || 'А')[0] || 'А').toUpperCase().replace(/[&<>"']/g, '');

  // ---- маленькая аватарка автора (если картинки нет — буква) ----
  window.authorFace = (item, size = 'w-7 h-7') => `<span class="relative inline-flex ${size} shrink-0 rounded-full bg-gold/20 text-gold text-xs font-bold items-center justify-center overflow-hidden border border-gold/40">${letterOf(item.author)}${item.authorId ? `<img src="/api/social/avatar/${item.authorId}" alt="" loading="lazy" decoding="async" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" onerror="this.remove()">` : ''}</span>`;

  // ---- окно выбора страницы (для PDF и фото-слайдов): быстрый переход и сетка всех страниц ----
  window.lkPagePicker = ({ total, current, onPick, title = 'Страницы' }) => {
    document.getElementById('lkPicker')?.remove();
    const wide = innerWidth >= 640;
    const o = document.createElement('div');
    o.id = 'lkPicker';
    o.style.cssText = `position:fixed;inset:0;z-index:130;background:rgba(0,0,0,.82);display:flex;justify-content:center;align-items:${wide ? 'center' : 'flex-end'};overscroll-behavior:contain`;
    const b = 'border:1px solid #2a241c;background:#0f0e0c;color:#e8dfcc;border-radius:10px;font-size:14px;cursor:pointer';
    o.innerHTML = `<div style="width:100%;max-width:30rem;max-height:${wide ? '80vh' : '88dvh'};display:flex;flex-direction:column;background:#181613;border:1px solid #2a241c;border-radius:${wide ? '16px' : '16px 16px 0 0'};padding:16px 16px calc(16px + env(safe-area-inset-bottom));color:#d1d5db;font-family:Montserrat,system-ui,sans-serif">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px"><b style="color:#c5a059;font-size:17px">${title} <span style="color:#6b7280;font-weight:400;font-size:13px">· всего ${total}</span></b><button data-x aria-label="Закрыть" style="${b};width:40px;height:40px">✕</button></div>
      <div style="display:flex;gap:8px;margin-bottom:10px"><input data-n type="number" inputmode="numeric" min="1" max="${total}" placeholder="Номер страницы" style="flex:1;min-width:0;${b};padding:0 12px;height:44px;font-size:16px"><button data-go style="height:44px;padding:0 18px;border-radius:10px;border:0;background:#c5a059;color:#0f0e0c;font-weight:600;cursor:pointer">Перейти</button></div>
      ${total > 20 ? `<div style="display:flex;gap:6px;margin-bottom:10px;flex-wrap:wrap">${[['В начало', 1], ['−10', current - 10], ['+10', current + 10], ['В конец', total]].map(([t, v]) => `<button data-p="${Math.min(total, Math.max(1, v))}" style="${b};flex:1;min-width:72px;height:38px;font-size:13px">${t}</button>`).join('')}</div>` : ''}
      <div data-grid style="overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:6px;padding:2px">${Array.from({ length: total }, (_, i) => i + 1).map(i => `<button data-p="${i}" ${i === current ? 'data-cur' : ''} style="${b};height:44px;${i === current ? 'background:#c5a059;color:#0f0e0c;border-color:#c5a059;font-weight:700' : ''}">${i}</button>`).join('')}</div>
    </div>`;
    document.body.append(o);
    const close = () => { o.remove(); document.removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    const pick = v => { v = Math.round(+v); if (!(v >= 1 && v <= total)) return false; close(); if (v !== current) onPick(v); return true; };
    const inp = o.querySelector('[data-n]');
    o.addEventListener('click', e => {
      if (e.target === o || e.target.closest('[data-x]')) return close();
      const pb = e.target.closest('[data-p]'); if (pb) return pick(pb.dataset.p);
      if (e.target.closest('[data-go]') && !pick(inp.value)) { inp.style.borderColor = '#f87171'; inp.focus(); }
    });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') o.querySelector('[data-go]').click(); });
    document.addEventListener('keydown', esc);
    o.querySelector('[data-cur]')?.scrollIntoView({ block: 'center' });
  };

  // фото-слайды: «Слайд 5 из 245» открывает список всех страниц
  window.openSlidePicker = () => {
    const n = (window.activeSlidesList || []).length, cur = window.currentSlideIndex + 1;
    lkPagePicker({ total: n, current: cur, title: 'Все слайды', onPick: v => { window._slideDir = v > cur ? 1 : -1; window.currentSlideIndex = v - 1; renderSlideViewer(); } });
  };

  window.reportCurrent = () => {
    const id = window.openedId, it = (typeof presentations !== 'undefined' ? presentations : []).find(p => (p.id || p._id) === id);
    if (id) openReport({ type: 'post', id, title: it && it.title });
  };

  // ---- «Поделиться»: Telegram, WhatsApp, VK и другие ----
  window.shareMaterial = id => {
    id = id || window.openedId;
    const item = (typeof presentations !== 'undefined' ? presentations : []).find(p => p.id === id || p._id === id);
    if (!item) return;
    const url = `${location.origin}/?post=${encodeURIComponent(item.id || item._id)}`;
    const text = `«${item.title}» — материал в библиотеке LikeyaProject`;
    const U = encodeURIComponent(url), T = encodeURIComponent(text);
    const targets = [
      ['Telegram', 'fa-brands fa-telegram', '#29a9eb', `https://t.me/share/url?url=${U}&text=${T}`],
      ['WhatsApp', 'fa-brands fa-whatsapp', '#25d366', `https://wa.me/?text=${encodeURIComponent(text + '\n' + url)}`],
      ['VK', 'fa-brands fa-vk', '#4c75a3', `https://vk.com/share.php?url=${U}&title=${T}`],
      ['Facebook', 'fa-brands fa-facebook', '#1877f2', `https://www.facebook.com/sharer/sharer.php?u=${U}`],
      ['X (Twitter)', 'fa-brands fa-twitter', '#1d9bf0', `https://twitter.com/intent/tweet?text=${T}&url=${U}`],
      ['Почта', 'fa-solid fa-envelope', '#c5a059', `mailto:?subject=${T}&body=${encodeURIComponent(text + '\n' + url)}`]
    ];
    document.getElementById('lkShare')?.remove();
    const wide = innerWidth >= 640, b = 'border:1px solid #2a241c;background:#0f0e0c;color:#e8dfcc;border-radius:12px;cursor:pointer';
    const o = document.createElement('div');
    o.id = 'lkShare';
    o.style.cssText = `position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.82);display:flex;justify-content:center;align-items:${wide ? 'center' : 'flex-end'}`;
    o.innerHTML = `<div style="width:100%;max-width:26rem;background:#181613;border:1px solid #2a241c;border-radius:${wide ? '16px' : '16px 16px 0 0'};padding:18px 16px calc(18px + env(safe-area-inset-bottom));color:#d1d5db;font-family:Montserrat,system-ui,sans-serif">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px"><b style="color:#c5a059;font-size:17px">Поделиться</b><button data-x aria-label="Закрыть" style="${b};width:40px;height:40px">✕</button></div>
      <p style="font-size:12px;color:#9ca3af;margin:0 0 14px;word-break:break-word">${text.replace(/[<>&]/g, '')}</p>
      ${navigator.share ? `<button data-native style="${b};width:100%;height:46px;margin-bottom:10px;background:#c5a059;color:#0f0e0c;border-color:#c5a059;font-weight:600"><i class="fa-solid fa-share-nodes" style="margin-right:8px"></i>Выбрать приложение…</button>` : ''}
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">${targets.map(([n, ic, col, href]) => `<a href="${href}" target="_blank" rel="noopener" style="${b};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;height:76px;text-decoration:none;font-size:12px"><i class="${ic}" style="font-size:24px;color:${col}"></i>${n}</a>`).join('')}</div>
      <div style="display:flex;gap:8px;margin-top:12px"><input data-link readonly value="${url}" style="flex:1;min-width:0;${b};padding:0 10px;height:44px;font-size:13px;color:#9ca3af"><button data-copy style="height:44px;padding:0 16px;border-radius:12px;border:1px solid #c5a059;background:transparent;color:#c5a059;font-weight:600;cursor:pointer">Копировать</button></div>
      <p style="font-size:11px;color:#6b7280;margin:10px 0 0">Получатель откроет материал после входа на сайт.</p>
    </div>`;
    document.body.append(o);
    const close = () => { o.remove(); document.removeEventListener('keydown', esc); };
    const esc = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc);
    o.addEventListener('click', async e => {
      if (e.target === o || e.target.closest('[data-x]')) return close();
      if (e.target.closest('a[href]')) return setTimeout(close, 200);
      if (e.target.closest('[data-native]')) { try { await navigator.share({ title: item.title, text, url }); close(); } catch { /* закрыли окно */ } return; }
      const c = e.target.closest('[data-copy]'); if (!c) return;
      try { await navigator.clipboard.writeText(url); }
      catch { const i = o.querySelector('[data-link]'); i.select(); document.execCommand('copy'); }
      c.textContent = 'Скопировано ✓';
    });
  };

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

  // Просмотр PDF прямо на сайте: страницы листаются свайпом (справа налево — вперёд) и кнопками.
  // Масштаб: щипок двумя пальцами, двойной тап, колесо мыши с Ctrl, кнопки +/−, клавиши + − 0. Страница перерисовывается
  // в нужном масштабе, поэтому текст остаётся чётким. PDF нельзя править, и он одинаково работает на телефоне.
  window.renderPdfViewer = async (box, url) => {
    const mark = box._mark = {};
    const btn = 'w-9 h-9 rounded border border-vintage-border hover:border-gold disabled:opacity-30';
    box.innerHTML = `<div class="flex flex-wrap items-center justify-between gap-2 bg-vintage-sidebar border border-vintage-border rounded-lg px-2 py-2 text-xs text-gold shrink-0">
        <span class="flex items-center gap-1.5"><button data-nav="-1" aria-label="Предыдущая страница" class="${btn}"><i class="fa-solid fa-chevron-left"></i></button><span data-info data-pages class="min-w-[64px] text-center cursor-pointer underline decoration-dotted underline-offset-4">Загрузка PDF…</span><button data-nav="1" aria-label="Следующая страница" class="${btn}"><i class="fa-solid fa-chevron-right"></i></button><button data-pages aria-label="Все страницы" title="Все страницы и переход к нужной" class="${btn}"><i class="fa-solid fa-table-cells"></i></button></span>
        <span class="flex items-center gap-1.5"><button data-z="-1" aria-label="Уменьшить" class="${btn}"><i class="fa-solid fa-minus"></i></button><button data-z="0" aria-label="Сбросить масштаб" class="h-9 min-w-[48px] px-1 rounded border border-vintage-border hover:border-gold"><span data-zl>100%</span></button><button data-z="1" aria-label="Увеличить" class="${btn}"><i class="fa-solid fa-plus"></i></button></span>
      </div>
      <div data-stage class="flex-1 min-h-0 overflow-auto mt-2 bg-black/40 rounded-lg flex" style="min-height:50vh;touch-action:none;overscroll-behavior:contain;-webkit-touch-callout:none;user-select:none;-webkit-user-select:none"><div data-holder class="m-auto"></div></div>`;
    box.oncontextmenu = e => e.preventDefault();
    const info = box.querySelector('[data-info]'), stage = box.querySelector('[data-stage]'), holder = box.querySelector('[data-holder]'), zl = box.querySelector('[data-zl]');
    const navBtns = box.querySelectorAll('[data-nav]');
    const MAXZ = 5;
    try {
      const lib = await loadPdfJs();
      const pdf = await lib.getDocument(source(url)).promise;
      if (box._mark !== mark) return;
      let n = 1, zoom = 1, token = 0;
      const alive = () => box.isConnected && box._mark === mark;
      const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

      // anchor: { cx, cy, fx, fy } — точка экрана и её положение на странице (доли ширины/высоты), которая должна остаться на месте
      const render = async (dir, anchor) => {
        const t = ++token;
        const page = await pdf.getPage(n);
        if (t !== token) return;
        const base = page.getViewport({ scale: 1 });
        const fit = Math.min(Math.max(stage.clientWidth - 16, 160) / base.width, Math.max(stage.clientHeight - 16, 160) / base.height);
        const vp = page.getViewport({ scale: fit * zoom });
        const dpr = Math.min(window.devicePixelRatio || 1, 3);
        const c = document.createElement('canvas');
        c.width = Math.round(vp.width * dpr); c.height = Math.round(vp.height * dpr);
        c.style.cssText = `width:${vp.width}px;height:${vp.height}px;background:#fff;display:block;margin:8px`;
        c.draggable = false;
        await page.render({ canvasContext: c.getContext('2d'), viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : null }).promise;
        if (t !== token || !alive()) return;
        holder.replaceChildren(c);
        if (anchor) {     // оставляем под пальцем ту же точку страницы
          const r = c.getBoundingClientRect();
          stage.scrollLeft += r.left + anchor.fx * r.width - anchor.cx;
          stage.scrollTop += r.top + anchor.fy * r.height - anchor.cy;
        }
        if (dir) c.animate([{ transform: `translateX(${dir * 70}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 230, easing: 'ease-out' });
        info.textContent = `${n} из ${pdf.numPages}`;
        zl.textContent = Math.round(zoom * 100) + '%';
        navBtns[0].disabled = n <= 1; navBtns[1].disabled = n >= pdf.numPages;
        stage.style.cursor = zoom > 1.01 ? 'grab' : '';
        if (n < pdf.numPages) pdf.getPage(n + 1).catch(() => {}); // следующая страница готовится заранее
      };
      const go = d => {
        const m = n + d;
        if (m < 1 || m > pdf.numPages) return;
        n = m; stage.scrollTo(0, 0); render(d);
      };
      // изменить масштаб, сохранив точку (cx, cy) на месте
      const setZoom = (z, cx, cy, instant) => {
        z = clamp(Math.round(z * 100) / 100, 1, MAXZ);
        if (z <= 1.04) z = 1;
        if (z === zoom && !instant) return;
        const cv = holder.firstElementChild, r = cv && cv.getBoundingClientRect();
        const sr = stage.getBoundingClientRect();
        if (cx == null) { cx = sr.left + sr.width / 2; cy = sr.top + sr.height / 2; }
        const anchor = r && r.width ? { cx, cy, fx: (cx - r.left) / r.width, fy: (cy - r.top) / r.height } : null;
        zoom = z; zl.textContent = Math.round(zoom * 100) + '%';
        render(0, anchor);
      };

      // касания: одним пальцем листаем (свайп) или двигаем увеличенную страницу, двумя — масштабируем щипком
      const ptrs = new Map();
      let down = null, moved = false, multi = false, pinch = null, lastTap = { t: 0, x: 0, y: 0 };
      const two = () => { const [a, b] = [...ptrs.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
      stage.addEventListener('pointerdown', e => {
        ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (ptrs.size === 1) { down = { x: e.clientX, y: e.clientY, t: Date.now() }; moved = false; }
        if (ptrs.size === 2) {
          multi = true;
          const p = two(), cv = holder.firstElementChild, r = cv && cv.getBoundingClientRect();
          pinch = { d: p.d, z: zoom, scale: 1, cx: p.x, cy: p.y, anchor: r && r.width ? { cx: p.x, cy: p.y, fx: (p.x - r.left) / r.width, fy: (p.y - r.top) / r.height } : null };
          if (cv) cv.style.transformOrigin = pinch.anchor ? `${pinch.anchor.fx * 100}% ${pinch.anchor.fy * 100}%` : '50% 50%';
        }
      });
      stage.addEventListener('pointermove', e => {
        const p = ptrs.get(e.pointerId); if (!p) return;
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        p.x = e.clientX; p.y = e.clientY;
        if (ptrs.size >= 2 && pinch) {
          const cur = two(), cv = holder.firstElementChild;
          pinch.scale = clamp(pinch.z * cur.d / pinch.d, 1, MAXZ) / pinch.z;
          if (cv) cv.style.transform = `scale(${pinch.scale})`;      // мгновенный отклик, чёткая страница — после отпускания
          moved = true;
        } else if (zoom > 1.01) {
          stage.scrollLeft -= dx; stage.scrollTop -= dy;
          if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) moved = true;
        } else if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) moved = true;
      });
      const up = e => {
        if (!ptrs.has(e.pointerId)) return;
        ptrs.delete(e.pointerId);
        if (pinch && ptrs.size < 2) {
          const cv = holder.firstElementChild, z = pinch.z * pinch.scale, a = pinch.anchor;
          pinch = null;
          if (cv) { cv.style.transform = ''; }
          zoom = clamp(z, 1, MAXZ); if (zoom <= 1.04) zoom = 1;
          zl.textContent = Math.round(zoom * 100) + '%';
          render(0, a);
        }
        if (ptrs.size === 0) {
          if (!multi && !moved && down && e.type === 'pointerup' && Date.now() - down.t < 350) {      // двойной тап: 100% ⇄ 250%
            const now = Date.now();
            if (now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) { lastTap.t = 0; setZoom(zoom > 1.05 ? 1 : 2.5, e.clientX, e.clientY); }
            else lastTap = { t: now, x: e.clientX, y: e.clientY };
          } else if (!multi && down && e.type === 'pointerup' && zoom <= 1.05) {   // свайп: справа налево — следующая страница
            const dx = e.clientX - down.x, dy = e.clientY - down.y;
            if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
          }
          multi = false; down = null;
        }
      };
      stage.addEventListener('pointerup', up);
      stage.addEventListener('pointercancel', up);
      window.addEventListener('pointerup', e => { if (alive() && !stage.contains(e.target)) up(e); });
      stage.addEventListener('wheel', e => {
        if (!e.ctrlKey && zoom <= 1.01) return;                    // обычная прокрутка колесом работает как раньше
        if (e.ctrlKey) { e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY); }
      }, { passive: false });

      box.onclick = e => {
        if (e.target.closest('[data-pages]')) return lkPagePicker({ total: pdf.numPages, current: n, title: 'Все страницы', onPick: v => { const d = v > n ? 1 : -1; n = v; stage.scrollTo(0, 0); render(d); } });
        const nv = e.target.closest('[data-nav]');
        if (nv) return go(+nv.dataset.nav);
        const z = e.target.closest('[data-z]'); if (!z) return;
        const k = +z.dataset.z;
        setZoom(k === 0 ? 1 : zoom * (k > 0 ? 1.4 : 1 / 1.4));
      };
      const keys = e => {
        if (!alive()) return document.removeEventListener('keydown', keys);
        if (e.target.closest && e.target.closest('input,textarea')) return;
        if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1);
        else if (e.key === '+' || e.key === '=') setZoom(zoom * 1.4);
        else if (e.key === '-' || e.key === '_') setZoom(zoom / 1.4);
        else if (e.key === '0') setZoom(1);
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
    const vp = page.getViewport({ scale: 1400 / page.getViewport({ scale: 1 }).width });
    const c = Object.assign(document.createElement('canvas'), { width: vp.width, height: vp.height });
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    return new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
  };

  // Фото с устройства уменьшается перед отправкой
  window.shrinkCover = async file => {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 2400 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k });
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    return new Promise(r => c.toBlob(r, 'image/jpeg', 0.92));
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
        location.replace('/login.html'); // сессия закрыта — нужен новый вход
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
