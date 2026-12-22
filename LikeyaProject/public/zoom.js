// Масштабирование: фото-слайды (щипок двумя пальцами, колесо мыши, двойной тап, перетаскивание) и встроенные сайты/ссылки (кнопки +/−)
(() => {
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const MAX = 8;
  let active = null;   // контроллер открытого слайда (для клавиш + / − / 0)

  const barHtml = `<div class="lk-zbar" data-zbar>
    <button type="button" data-zout aria-label="Уменьшить"><i class="fa-solid fa-magnifying-glass-minus"></i></button>
    <button type="button" data-zreset aria-label="Сбросить масштаб"><span data-zlabel>100%</span></button>
    <button type="button" data-zin aria-label="Увеличить"><i class="fa-solid fa-magnifying-glass-plus"></i></button>
  </div>`;

  // ---------- фото ----------
  const imageHtml = src => `<div class="lk-zstage" data-zstage><img data-zimg src="${src}" alt="" draggable="false" decoding="async">${barHtml}</div>`;

  function attachImage(stage) {
    const img = stage.querySelector('[data-zimg]'), label = stage.querySelector('[data-zlabel]');
    let s = 1, tx = 0, ty = 0;
    const ptrs = new Map();
    let multi = false, dragged = false, down = null, lastTap = { t: 0, x: 0, y: 0 }, suppress = false;

    const dims = () => {
      const W = stage.clientWidth, H = stage.clientHeight, nw = img.naturalWidth || W, nh = img.naturalHeight || H, k = Math.min(W / nw, H / nh);
      return { W, H, iw: nw * k, ih: nh * k };
    };
    const apply = anim => {
      const d = dims(), mx = Math.max(0, (d.iw * s - d.W) / 2), my = Math.max(0, (d.ih * s - d.H) / 2);
      tx = clamp(tx, -mx, mx); ty = clamp(ty, -my, my);
      img.style.transition = anim ? 'transform .24s cubic-bezier(.2,.8,.2,1)' : 'none';
      img.style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
      if (label) label.textContent = Math.round(s * 100) + '%';
      stage.classList.toggle('lk-zoomed', s > 1.01);
    };
    // fx, fy — точка относительно центра сцены, которая должна остаться на месте
    const zoomAt = (ns, fx, fy, anim) => {
      ns = clamp(ns, 1, MAX);
      tx = fx - ns * (fx - tx) / s; ty = fy - ns * (fy - ty) / s; s = ns;
      if (s <= 1.001) { s = 1; tx = 0; ty = 0; }
      apply(anim);
    };
    const rel = (x, y) => { const r = stage.getBoundingClientRect(); return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 }; };
    const pair = () => { const [a, b] = [...ptrs.values()]; return { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; };
    let prevPair = null;

    stage.addEventListener('pointerdown', e => {
      if (e.target.closest('[data-zbar]')) return e.stopPropagation();
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 1) { dragged = false; down = { x: e.clientX, y: e.clientY, t: Date.now() }; }
      if (ptrs.size === 2) { multi = true; prevPair = pair(); }
      if (s > 1 || ptrs.size > 1) e.stopPropagation();
    });
    stage.addEventListener('pointermove', e => {
      const p = ptrs.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (ptrs.size >= 2) {
        const cur = pair(), c = rel(cur.mx, cur.my);
        zoomAt(s * cur.dist / prevPair.dist, c.x, c.y);
        tx += cur.mx - prevPair.mx; ty += cur.my - prevPair.my; apply();
        prevPair = cur; dragged = true;
      } else if (s > 1) {
        tx += dx; ty += dy; apply();
        if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) dragged = true;
      } else if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) dragged = true;
      if (s > 1 || multi) e.stopPropagation();
    });
    const end = e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      const wasZoomed = s > 1 || multi;
      if (ptrs.size === 1) prevPair = null;
      if (ptrs.size === 0) {
        const isTap = !multi && !dragged && down && e.type === 'pointerup' && Date.now() - down.t < 350;
        if (isTap) {
          const now = Date.now();
          if (now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
            const c = rel(e.clientX, e.clientY);
            clearTimeout(window._edgeTimer);             // отменяем перелистывание по первому касанию
            suppress = true; lastTap.t = 0;
            zoomAt(s > 1.05 ? 1 : 2.5, c.x, c.y, true);
          } else lastTap = { t: now, x: e.clientX, y: e.clientY };
        }
        if (s < 1.05 && s !== 1) zoomAt(1, 0, 0, true);
        multi = false; down = null;
      }
      if (wasZoomed) e.stopPropagation();
    };
    stage.addEventListener('pointerup', end);
    stage.addEventListener('pointercancel', end);
    // палец или мышь отпущены за пределами сцены
    window.addEventListener('pointerup', e => { if (stage.isConnected && !stage.contains(e.target)) end(e); });
    window.addEventListener('pointercancel', e => { if (stage.isConnected && !stage.contains(e.target)) end(e); });
    // касания по краям и свайпы не должны листать слайд, пока фото увеличено или только что увеличено двойным тапом
    stage.addEventListener('click', e => {
      if (e.target.closest('[data-zbar]')) return;
      if (suppress || dragged || s > 1.01) { e.stopPropagation(); suppress = false; }
    });
    stage.addEventListener('wheel', e => {
      e.preventDefault();
      const c = rel(e.clientX, e.clientY);
      zoomAt(s * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), c.x, c.y);
    }, { passive: false });

    const step = f => zoomAt(s * f, 0, 0, true);
    stage.querySelector('[data-zbar]').addEventListener('click', e => {
      e.stopPropagation();
      if (e.target.closest('[data-zin]')) step(1.4);
      else if (e.target.closest('[data-zout]')) step(1 / 1.4);
      else if (e.target.closest('[data-zreset]')) zoomAt(1, 0, 0, true);
    });
    img.addEventListener('load', () => apply());
    window.addEventListener('resize', () => stage.isConnected && apply());
    active = { stage, step, reset: () => zoomAt(1, 0, 0, true) };
    apply();
  }

  document.addEventListener('keydown', e => {
    if (!active || !active.stage.isConnected || e.target.closest('input,textarea')) return;
    if (e.key === '+' || e.key === '=') active.step(1.4);
    else if (e.key === '-' || e.key === '_') active.step(1 / 1.4);
    else if (e.key === '0') active.reset();
  });

  // ---------- встроенные сайты и ссылки: масштаб кнопками ----------
  function attachFrame(wrap) {
    const frame = wrap.querySelector('iframe');
    if (!frame || wrap.querySelector('[data-zbar]')) return;
    wrap.insertAdjacentHTML('beforeend', barHtml);
    const label = wrap.querySelector('[data-zlabel]');
    let z = 1;
    const set = v => {
      z = clamp(Math.round(v * 100) / 100, 0.5, 3);
      frame.style.width = frame.style.height = (100 / z) + '%';
      frame.style.transform = `scale(${z})`;
      label.textContent = Math.round(z * 100) + '%';
    };
    wrap.querySelector('[data-zbar]').addEventListener('click', e => {
      if (e.target.closest('[data-zin]')) set(z + 0.25);
      else if (e.target.closest('[data-zout]')) set(z - 0.25);
      else if (e.target.closest('[data-zreset]')) set(1);
    });
  }

  window.lkZoom = { imageHtml, image: attachImage, frame: attachFrame };
})();
