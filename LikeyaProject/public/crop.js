// Обрезка обложки: двигайте фото пальцем или мышью, приближайте щипком, колесом или ползунком.
// lkCrop(file, { aspect }) → Promise<Blob | null>  (null — человек отменил)
(() => {
  const ASPECTS = [['2:1', 2, 'Как в каталоге'], ['16:9', 16 / 9, ''], ['4:3', 4 / 3, ''], ['1:1', 1, '']];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  window.lkCrop = (file, { aspect = 2, title = 'Обложка' } = {}) => new Promise(done => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onerror = () => { URL.revokeObjectURL(url); alert('Не удалось открыть это изображение. Выберите файл JPG, PNG или WebP.'); done(null); };
    img.onload = () => start();
    img.src = url;

    function start() {
      const nw = img.naturalWidth, nh = img.naturalHeight;
      let ratio = aspect, s = 1, x = 0, y = 0, vw = 0, vh = 0, minS = 1;
      const o = document.createElement('div');
      o.style.cssText = 'position:fixed;inset:0;z-index:120;background:rgba(0,0,0,.9);display:flex;align-items:center;justify-content:center;padding:12px;font-family:Montserrat,system-ui,sans-serif;overscroll-behavior:contain';
      const b = 'border:1px solid #2a241c;background:#0f0e0c;color:#e8dfcc;border-radius:10px;cursor:pointer;font-size:13px';
      o.innerHTML = `<div style="width:100%;max-width:560px;max-height:100%;overflow-y:auto;background:#181613;border:1px solid #2a241c;border-radius:16px;padding:16px;color:#d1d5db">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="color:#c5a059;font-size:17px">${title}: обрезка</b><button data-x aria-label="Закрыть" style="${b};width:38px;height:38px">✕</button></div>
        <p style="font-size:12px;color:#9ca3af;margin:0 0 10px">Перетащите фото, чтобы выбрать нужную часть. Приблизить можно щипком, колесом мыши или ползунком.</p>
        <div data-frame style="position:relative;width:100%;overflow:hidden;border-radius:10px;border:1px solid rgba(197,160,89,.6);background:#000;touch-action:none;cursor:grab;user-select:none;-webkit-user-select:none">
          <img data-img src="${url}" alt="" draggable="false" style="position:absolute;left:0;top:0;max-width:none;transform-origin:0 0;-webkit-user-drag:none">
          <div style="position:absolute;inset:0;pointer-events:none;background:linear-gradient(rgba(255,255,255,.22),rgba(255,255,255,.22)) 33.33% 0/1px 100% no-repeat,linear-gradient(rgba(255,255,255,.22),rgba(255,255,255,.22)) 66.66% 0/1px 100% no-repeat,linear-gradient(rgba(255,255,255,.22),rgba(255,255,255,.22)) 0 33.33%/100% 1px no-repeat,linear-gradient(rgba(255,255,255,.22),rgba(255,255,255,.22)) 0 66.66%/100% 1px no-repeat"></div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;margin:12px 0 8px"><span style="font-size:16px;color:#9ca3af">−</span><input data-zoom type="range" min="1" max="4" step="0.01" value="1" aria-label="Масштаб" style="flex:1;accent-color:#c5a059;height:28px"><span style="font-size:16px;color:#9ca3af">+</span></div>
        <div data-asp style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px">${ASPECTS.map(([t, v, h]) => `<button data-a="${v}" style="${b};padding:8px 12px">${t}${h ? ` <span style="color:#8b8372;font-size:11px">${h}</span>` : ''}</button>`).join('')}</div>
        <div style="display:flex;gap:8px"><button data-x style="${b};flex:1;height:46px;font-size:14px">Отмена</button><button data-ok style="flex:1;height:46px;border-radius:10px;border:0;background:#c5a059;color:#0f0e0c;font-weight:600;font-size:14px;cursor:pointer">Готово</button></div>
      </div>`;
      document.body.append(o);
      document.body.dataset.lkCropping = '1';
      const frame = o.querySelector('[data-frame]'), im = o.querySelector('[data-img]'), zoom = o.querySelector('[data-zoom]');

      const apply = () => {
        x = clamp(x, vw - nw * s, 0); y = clamp(y, vh - nh * s, 0);
        im.style.transform = `translate(${x}px,${y}px) scale(${s})`;
        zoom.value = String(clamp(s / minS, 1, 4));
      };
      const layout = (reset) => {
        vw = frame.clientWidth; frame.style.height = Math.round(vw / ratio) + 'px'; vh = frame.clientHeight;
        minS = Math.max(vw / nw, vh / nh);
        if (reset) { s = minS; x = (vw - nw * s) / 2; y = (vh - nh * s) / 2; }
        else s = Math.max(s, minS);
        apply();
      };
      const zoomAt = (ns, cx, cy) => { ns = clamp(ns, minS, minS * 4); x = cx - (cx - x) * ns / s; y = cy - (cy - y) * ns / s; s = ns; apply(); };
      const mark = () => o.querySelectorAll('[data-a]').forEach(bt => { const on = Math.abs(+bt.dataset.a - ratio) < 0.001; bt.style.borderColor = on ? '#c5a059' : '#2a241c'; bt.style.color = on ? '#c5a059' : '#e8dfcc'; bt.style.background = on ? 'rgba(197,160,89,.12)' : '#0f0e0c'; });
      layout(true); mark();
      new ResizeObserver(() => layout(false)).observe(frame);

      // перетаскивание и щипок
      const ptrs = new Map(); let prev = null;
      const pair = () => { const [a, c] = [...ptrs.values()]; return { d: Math.hypot(a.x - c.x, a.y - c.y) || 1, mx: (a.x + c.x) / 2, my: (a.y + c.y) / 2 }; };
      const rel = (px, py) => { const r = frame.getBoundingClientRect(); return [px - r.left, py - r.top]; };
      frame.addEventListener('pointerdown', e => { frame.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (ptrs.size === 2) prev = pair(); frame.style.cursor = 'grabbing'; });
      frame.addEventListener('pointermove', e => {
        const p = ptrs.get(e.pointerId); if (!p) return;
        const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
        if (ptrs.size >= 2 && prev) { const cur = pair(), [cx, cy] = rel(cur.mx, cur.my); zoomAt(s * cur.d / prev.d, cx, cy); x += cur.mx - prev.mx; y += cur.my - prev.my; apply(); prev = cur; }
        else { x += dx; y += dy; apply(); }
      });
      const up = e => { ptrs.delete(e.pointerId); prev = null; if (!ptrs.size) frame.style.cursor = 'grab'; };
      frame.addEventListener('pointerup', up); frame.addEventListener('pointercancel', up);
      frame.addEventListener('wheel', e => { e.preventDefault(); const [cx, cy] = rel(e.clientX, e.clientY); zoomAt(s * Math.exp(-e.deltaY * 0.0015), cx, cy); }, { passive: false });
      zoom.addEventListener('input', () => zoomAt(minS * +zoom.value, vw / 2, vh / 2));

      const close = blob => { URL.revokeObjectURL(url); o.remove(); setTimeout(() => { delete document.body.dataset.lkCropping; }, 50); document.removeEventListener('keydown', key); done(blob); };
      const key = e => { if (e.key === 'Escape') close(null); };
      document.addEventListener('keydown', key);
      o.addEventListener('click', e => {
        if (e.target.closest('[data-x]')) return close(null);
        const a = e.target.closest('[data-a]');
        if (a) { ratio = +a.dataset.a; layout(true); mark(); zoom.value = '1'; return; }
        if (!e.target.closest('[data-ok]')) return;
        const W = Math.min(1400, Math.round(vw / s)), H = Math.round(W / ratio);
        const c = document.createElement('canvas'); c.width = W; c.height = H;
        const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
        g.drawImage(img, -x / s, -y / s, vw / s, vh / s, 0, 0, W, H);
        c.toBlob(bl => close(bl), 'image/jpeg', 0.9);
      });
    }
  });
})();
