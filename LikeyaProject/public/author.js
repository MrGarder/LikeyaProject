// Инструменты автора: обрезка обложки при публикации, редактирование публикации и плейлисты
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const tok = () => localStorage.getItem('token') || '';
  const me = () => window.currentUser || JSON.parse(localStorage.getItem('user') || 'null') || {};
  const myId = () => String(me().id || me()._id || '');
  const NOIMG = 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?q=80&w=600';
  const api = async (url, method = 'GET', body) => {
    const r = await fetch('/api/' + url, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok() }, body: body && JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message || 'Ошибка ' + r.status);
    return d;
  };
  const info = (t, b) => (window.showInfoModal ? showInfoModal(t, b) : alert(t + '\n' + b));
  const pubs = () => (typeof presentations !== 'undefined' ? presentations : []);
  const isMine = p => !!p && (!!p.authorId && p.authorId === myId());

  // общие стили
  const F = 'width:100%;background:#0f0e0c;border:1px solid #2a241c;color:#e8dfcc;border-radius:10px;font-size:16px;padding:10px 12px;outline:none;font-family:inherit';
  const BT = 'border:1px solid #2a241c;background:#0f0e0c;color:#e8dfcc;border-radius:10px;cursor:pointer;font-size:13px';
  const GOLD = 'border:0;background:#c5a059;color:#0f0e0c;font-weight:600;border-radius:10px;cursor:pointer;font-size:14px';
  function overlay(inner, { z = 100, max = '36rem' } = {}) {
    const wide = innerWidth >= 640, o = document.createElement('div');
    o.style.cssText = `position:fixed;inset:0;z-index:${z};background:rgba(0,0,0,.85);display:flex;justify-content:center;align-items:${wide ? 'center' : 'flex-end'};overscroll-behavior:contain`;
    o.innerHTML = `<div data-box style="width:100%;max-width:${max};max-height:${wide ? '90vh' : '94dvh'};overflow-y:auto;background:#181613;border:1px solid #2a241c;border-radius:${wide ? '16px' : '16px 16px 0 0'};padding:18px 16px calc(18px + env(safe-area-inset-bottom));color:#d1d5db;font-family:Montserrat,system-ui,sans-serif">${inner}</div>`;
    document.body.append(o);
    const close = () => { o.remove(); document.removeEventListener('keydown', k); };
    const k = e => { if (e.key === 'Escape' && !document.body.dataset.lkCropping) close(); };
    document.addEventListener('keydown', k);
    o.addEventListener('mousedown', e => { if (e.target === o) o._down = true; });
    o.addEventListener('click', e => { if (e.target === o && o._down) close(); o._down = false; });
    o.close = close;
    return o;
  }
  const head = (t, sub) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:${sub ? 4 : 12}px"><b style="color:#c5a059;font-size:18px;min-width:0;word-break:break-word">${t}</b><button data-x aria-label="Закрыть" style="${BT};width:40px;height:40px;flex:none">✕</button></div>${sub ? `<p style="font-size:12px;color:#9ca3af;margin:0 0 12px">${sub}</p>` : ''}`;
  const label = t => `<label style="display:block;font-size:12px;color:#9ca3af;margin:12px 0 4px">${t}</label>`;


  // ================= 0. главная: окна «Горизонтальные» и «Вертикальные» =================
  window.lkOrient = 'all'; let lastItems = null;
  const baseRender = window.renderPresentations;
  if (typeof baseRender === 'function' && $('winH')) {
    window.renderPresentations = (items) => {
      items = items || pubs(); lastItems = items;
      const H = items.filter(p => p.orientation !== 'vertical'), V = items.filter(p => p.orientation === 'vertical'), m = window.lkOrient;
      const showH = m === 'h' || (m === 'all' && (H.length || !V.length)), showV = m === 'v' || (m === 'all' && V.length > 0);
      $('winH').classList.toggle('hidden', !showH); $('winV').classList.toggle('hidden', !showV);
      if (showH) baseRender(H, 'presentationsGrid');
      if (showV) baseRender(V, 'presentationsGridV');
      $('countH').textContent = H.length ? plWord(H.length) : ''; $('countV').textContent = V.length ? plWord(V.length) : '';
      const cnt = $('presentationsCount'); if (cnt) cnt.textContent = (m === 'h' ? H : m === 'v' ? V : items).length;
      if (typeof window.lkRenderPlaylists === 'function') window.lkRenderPlaylists();
    };
    document.addEventListener('click', e => {
      const t = e.target.closest('[data-orient]'); if (!t) return;
      window.lkOrient = t.dataset.orient;
      document.querySelectorAll('[data-orient]').forEach(b => { const on = b === t; b.classList.toggle('border-gold', on); b.classList.toggle('bg-gold/10', on); b.classList.toggle('text-gold', on); b.classList.toggle('border-vintage-border', !on); b.classList.toggle('text-gray-300', !on); });
      window.renderPresentations(lastItems || pubs());
    });
    // окно материала: вертикальные открываются в «телефонной» рамке
    if (typeof window.openModal === 'function') {
      const om = window.openModal;
      window.openModal = id => {
        om(id);
        const it = pubs().find(p => p.id === id || p._id === id), box = document.querySelector('#presentationModal > div');
        if (box) box.classList.toggle('lk-vertical', !!it && it.orientation === 'vertical');
      };
    }
  }

  setTimeout(() => { if (typeof window.renderPresentations === 'function' && $('winH') && pubs().length) window.renderPresentations(lastItems || pubs()); }, 0);

  // ================= 1. обложка при публикации: сначала обрезка =================
  let lastCoverFile = null;
  function coverPreview() {
    const inp = $('presCoverFile'); if (!inp) return;
    let box = $('presCoverPreview');
    if (!box) { box = document.createElement('div'); box.id = 'presCoverPreview'; inp.after(box); }
    if (!window.lkCoverBlob) { box.innerHTML = ''; return; }
    box.innerHTML = `<div style="display:flex;align-items:center;gap:10px;margin-top:8px"><img src="${URL.createObjectURL(window.lkCoverBlob)}" alt="" style="width:120px;height:60px;object-fit:cover;border-radius:8px;border:1px solid rgba(197,160,89,.5)"><div style="display:flex;flex-direction:column;gap:6px"><button type="button" data-recrop style="${BT};padding:6px 10px">Изменить обрезку</button><button type="button" data-uncover style="${BT};padding:6px 10px;color:#f87171">Убрать</button></div></div>`;
  }
  document.addEventListener('change', async e => {
    if (e.target.id !== 'presCoverFile') return;
    const f = e.target.files[0];
    if (!f) { window.lkCoverBlob = null; return coverPreview(); }
    lastCoverFile = f;
    const blob = await lkCrop(f, { aspect: 2, title: 'Обложка' });
    if (blob) window.lkCoverBlob = blob; else { e.target.value = ''; window.lkCoverBlob = null; }
    coverPreview();
  });
  document.addEventListener('click', async e => {
    if (e.target.closest('[data-recrop]') && lastCoverFile) { const b = await lkCrop(lastCoverFile, { aspect: 2, title: 'Обложка' }); if (b) { window.lkCoverBlob = b; coverPreview(); } }
    else if (e.target.closest('[data-uncover]')) { window.lkCoverBlob = null; const i = $('presCoverFile'); if (i) i.value = ''; coverPreview(); }
  });
  if (typeof window.openUploadModal === 'function') {
    const ou = window.openUploadModal;
    window.openUploadModal = (...a) => { window.lkCoverBlob = null; const i = $('presCoverFile'); if (i) i.value = ''; coverPreview(); return ou(...a); };
  }

  // ================= 2. редактирование публикации =================
  window.lkEdit = id => {
    const it = pubs().find(p => p.id === id || p._id === id);
    if (!it) return info('Материал не найден', 'Обновите страницу и попробуйте ещё раз.');
    if (!isMine(it)) return info('Нет доступа', 'Изменять материал может только его автор.');
    const cats = typeof CATEGORIES !== 'undefined' ? CATEGORIES : [];
    const typeNote = { IMAGES: 'Загрузите новые фотографии слайдов: все прежние будут заменены.', PDF: 'Загрузите новый PDF-файл: прежний будет заменён.', FOLDER: 'Выберите папку с обновлённым сайтом: прежние файлы будут заменены.', LINK: '' }[it.type];
    const fileInput = { IMAGES: '<input data-f="files" type="file" accept="image/*" multiple>', PDF: '<input data-f="files" type="file" accept="application/pdf">', FOLDER: '<input data-f="files" type="file" webkitdirectory directory multiple>' }[it.type] || '';
    const o = overlay(`${head('Изменить публикацию')}
      ${label('Название')}<input data-f="title" maxlength="120" value="${esc(it.title)}" style="${F}">
      ${cats.length ? `${label('Категория')}<select data-f="category" style="${F}">${cats.map(c => `<option value="${esc(c.id)}" ${c.id === it.category ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : ''}
      ${label('Формат')}<select data-f="orientation" style="${F}"><option value="horizontal" ${it.orientation !== 'vertical' ? 'selected' : ''}>Горизонтальный (для компьютера)</option><option value="vertical" ${it.orientation === 'vertical' ? 'selected' : ''}>Вертикальный (для телефона)</option></select>
      ${label('Описание')}<textarea data-f="description" rows="3" style="${F};resize:vertical">${esc(it.description || '')}</textarea>
      ${label('Обложка')}<div style="display:flex;align-items:center;gap:12px"><img data-cover src="${esc(it.img || NOIMG)}" alt="" style="width:140px;height:70px;object-fit:cover;border-radius:8px;border:1px solid #2a241c;background:#000"><div><button type="button" data-pick style="${BT};padding:9px 14px">Выбрать новую</button><p style="font-size:11px;color:#6b7280;margin:6px 0 0">Откроется обрезка: выберите нужную часть фото.</p></div></div><input data-coverfile type="file" accept="image/*" style="display:none">
      ${it.type === 'LINK' ? `${label('Адрес сайта')}<input data-f="externalUrl" value="${esc(it.externalUrl || '')}" style="${F}">` : ''}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><div>${label('Цена, сом (0 — бесплатно)')}<input data-f="price" type="number" inputmode="numeric" min="0" value="${it.price || 0}" style="${F}"></div><div>${label('Цель сбора, сом')}<input data-f="donationGoal" type="number" inputmode="numeric" min="0" value="${it.donationGoal || 0}" style="${F}"></div></div>
      <label style="display:flex;align-items:center;gap:10px;margin-top:12px;font-size:14px;cursor:pointer"><input data-f="donations" type="checkbox" ${it.donations ? 'checked' : ''} style="width:20px;height:20px;accent-color:#c5a059">Принимать донаты</label>
      ${fileInput ? `<details style="margin-top:14px;border:1px solid #2a241c;border-radius:10px;padding:10px 12px"><summary style="cursor:pointer;font-size:14px;color:#e6ca85">Заменить файлы презентации</summary><p style="font-size:12px;color:#9ca3af;margin:10px 0">${typeNote}</p><div style="font-size:13px">${fileInput}</div></details>` : ''}
      <p data-err style="display:none;font-size:12px;color:#f87171;margin:12px 0 0"></p>
      <div style="display:flex;gap:8px;margin-top:16px"><button data-x style="${BT};flex:1;height:46px;font-size:14px">Отмена</button><button data-save style="${GOLD};flex:1;height:46px">Сохранить</button></div>`);
    let newCover = null;
    const err = o.querySelector('[data-err]'), save = o.querySelector('[data-save]');
    const val = k => o.querySelector(`[data-f="${k}"]`);
    o.addEventListener('click', async e => {
      if (e.target.closest('[data-x]')) return o.close();
      if (e.target.closest('[data-pick]')) return o.querySelector('[data-coverfile]').click();
      if (!e.target.closest('[data-save]')) return;
      const title = val('title').value.trim();
      if (!title) { err.textContent = 'Введите название'; err.style.display = 'block'; return; }
      const fd = new FormData();
      fd.append('title', title);
      if (val('category')) { fd.append('category', val('category').value); const c = cats.find(x => x.id === val('category').value); if (c) fd.append('catName', c.name); }
      fd.append('description', val('description').value);
      fd.append('orientation', val('orientation').value);
      fd.append('price', Math.max(0, Math.floor(Number(val('price').value)) || 0));
      fd.append('donationGoal', Math.max(0, Math.floor(Number(val('donationGoal').value)) || 0));
      fd.append('donations', val('donations').checked ? '1' : '0');
      if (val('externalUrl')) fd.append('externalUrl', val('externalUrl').value.trim());
      if (newCover) fd.append('cover', newCover, 'cover.jpg');
      const files = val('files') ? Array.from(val('files').files) : [];
      if (files.length) {
        if (it.type === 'FOLDER') { if (!files.some(f => /\.html?$/i.test(f.name))) { err.textContent = 'В выбранной папке не найден index.html'; err.style.display = 'block'; return; } files.forEach(f => fd.append('paths', f.webkitRelativePath || f.name)); }
        files.forEach(f => fd.append('files', f));
      }
      save.disabled = true; save.textContent = files.length ? 'Загружаем файлы…' : 'Сохраняем…'; err.style.display = 'none';
      try {
        const r = await fetch('/api/presentations/' + (it.id || it._id), { method: 'PUT', headers: { Authorization: 'Bearer ' + tok() }, body: fd });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.message || 'Ошибка ' + r.status);
        o.close();
        if (typeof fetchPresentationsFromDB === 'function') await fetchPresentationsFromDB();
        const open = $('presentationModal') && !$('presentationModal').classList.contains('hidden');
        if (open && typeof openModal === 'function') openModal(it.id || it._id);
        info('Готово', 'Изменения сохранены.');
      } catch (ex) { err.textContent = ex.message; err.style.display = 'block'; save.disabled = false; save.textContent = 'Сохранить'; }
    });
    o.querySelector('[data-coverfile]').addEventListener('change', async ev => {
      const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
      const b = await lkCrop(f, { aspect: 2, title: 'Обложка' });
      if (b) { newCover = b; o.querySelector('[data-cover]').src = URL.createObjectURL(b); }
    });
  };
  // ссылка из профиля: /?edit=<id>
  const qEdit = new URLSearchParams(location.search).get('edit');
  if (qEdit && /^[a-f\d]{24}$/i.test(qEdit)) { let n = 0; const t = setInterval(() => { if (pubs().length || ++n > 40) { clearInterval(t); if (pubs().length) lkEdit(qEdit); } }, 250); }

  // ================= 3. плейлисты =================
  const collage = covers => {
    const c = covers.length ? covers : [NOIMG], im = u => `<img src="${esc(u)}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover;display:block">`;
    const g = 'display:grid;gap:2px;width:100%;height:100%;';
    if (c.length === 1) return `<div style="${g}">${im(c[0])}</div>`;
    if (c.length === 2) return `<div style="${g}grid-template-columns:1fr 1fr">${c.map(im).join('')}</div>`;
    if (c.length === 3) return `<div style="${g}grid-template-columns:1.4fr 1fr;grid-template-rows:1fr 1fr"><div style="grid-row:1/3">${im(c[0])}</div><div>${im(c[1])}</div><div>${im(c[2])}</div></div>`;
    return `<div style="${g}grid-template-columns:1fr 1fr;grid-template-rows:1fr 1fr">${c.slice(0, 4).map(im).join('')}</div>`;
  };
  const plWord = n => { const m = n % 10, h = n % 100; return n + (h > 10 && h < 15 ? ' материалов' : m === 1 ? ' материал' : m > 1 && m < 5 ? ' материала' : ' материалов'); };
  window.lkPlaylistCard = (p, { mine = false, wide = false } = {}) => `<div data-pl="${esc(p.id)}" style="${wide ? '' : 'flex:none;width:250px;scroll-snap-align:start;'}cursor:pointer;background:rgba(24,22,19,.9);border:1px solid #2a241c;border-radius:14px;overflow:hidden;position:relative" class="lk-plcard">
      <div style="height:128px;background:#000;position:relative">${p.cover ? `<img src="${esc(p.cover)}" alt="" loading="lazy" decoding="async" style="width:100%;height:100%;object-fit:cover;display:block">` : collage(p.covers || [])}<span style="position:absolute;right:8px;bottom:8px;background:rgba(0,0,0,.75);color:#e6ca85;font-size:11px;padding:3px 9px;border-radius:999px;border:1px solid rgba(197,160,89,.4)"><i class="fa-solid fa-layer-group" style="margin-right:5px"></i>${plWord(p.count)}</span></div>
      <div style="padding:10px 12px 12px"><div style="color:#f3ecda;font-weight:600;font-size:14px;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:36px">${esc(p.title)}</div><div style="font-size:11px;color:#8b8372;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.ownerName || '')}</div></div>
      ${mine ? `<div style="position:absolute;top:8px;left:8px;display:flex;gap:6px"><button data-pl-edit="${esc(p.id)}" aria-label="Изменить плейлист" style="${BT};width:34px;height:34px;background:rgba(0,0,0,.75)"><i class="fa-solid fa-pen"></i></button><button data-pl-del="${esc(p.id)}" aria-label="Удалить плейлист" style="${BT};width:34px;height:34px;background:rgba(0,0,0,.75);color:#f87171"><i class="fa-regular fa-trash-can"></i></button></div>` : ''}
    </div>`;

  // --- главная ---
  let homeList = [];
  window.lkRenderPlaylists = () => {
    const box = $('playlistsRow'); if (!box) return;
    const m = window.lkOrient, list = homeList.filter(p => m === 'v' ? p.vCount > 0 : m === 'h' ? p.hCount > 0 : true);
    const em = $('playlistsEmpty');
    em.textContent = homeList.length ? 'В этом формате плейлистов пока нет.' : 'Здесь появятся подборки авторов. Опубликовали несколько материалов на одну тему? Соберите из них плейлист: нажмите «Создать».';
    em.classList.toggle('hidden', list.length > 0);
    box.innerHTML = list.map(p => lkPlaylistCard(p, {})).join('');
    box.classList.toggle('hidden', !list.length);
  };
  async function loadHome() {
    if (!$('playlistsRow') || !tok()) return;
    try { homeList = await api('playlists'); lkRenderPlaylists(); } catch { /* нет сети */ }
  }
  window.lkLoadPlaylists = loadHome;
  document.addEventListener('DOMContentLoaded', loadHome);
  if (typeof window.switchTab === 'function') {
    const st = window.switchTab;
    window.switchTab = tab => { st(tab); const s = $('playlistsSection'); if (s) s.classList.toggle('hidden', tab !== 'playlists'); };
  }

  // --- просмотр плейлиста ---
  window.lkOpenPlaylist = async id => {
    let p;
    try { p = await api('playlists/' + id); } catch (e) { return info('Плейлист', e.message); }
    const onIndex = typeof openModal === 'function' && !!$('presentationModal');
    const rows = p.items.map((it, i) => `<div data-pl-item="${esc(it.id)}" style="display:flex;gap:12px;align-items:center;padding:8px;border:1px solid #2a241c;border-radius:12px;background:#0f0e0c;cursor:pointer;margin-bottom:8px"><span style="width:22px;text-align:center;color:#8b8372;font-size:13px;flex:none">${i + 1}</span><img src="${esc(it.img || NOIMG)}" alt="" loading="lazy" style="width:84px;height:48px;object-fit:cover;border-radius:8px;flex:none;background:#000"><div style="min-width:0;flex:1"><div style="color:#f3ecda;font-size:14px;font-weight:600;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(it.title)}</div><div style="font-size:11px;color:#8b8372;margin-top:2px">${esc(it.type)} · ${it.slides || 0} стр.${it.paid ? ' · платный' : ''}</div></div><i class="fa-solid fa-chevron-right" style="color:#c5a059;font-size:12px"></i></div>`).join('');
    const o = overlay(`${head(esc(p.title))}
      <p style="font-size:12px;color:#9ca3af;margin:0 0 4px">Автор: <a href="profile.html?id=${esc(p.ownerId)}" style="color:#e6ca85">${esc(p.ownerName)}</a> · ${plWord(p.count)}</p>
      ${p.cover ? `<img src="${esc(p.cover)}" alt="" style="width:100%;aspect-ratio:2/1;object-fit:cover;border-radius:12px;margin:8px 0 4px;border:1px solid #2a241c">` : ''}
      ${p.description ? `<p style="font-size:14px;color:#d1d5db;margin:8px 0 0;line-height:1.5;white-space:pre-wrap;word-break:break-word">${esc(p.description)}</p>` : ''}
      <div style="display:flex;gap:8px;margin:14px 0">${p.items.length ? `<button data-start style="${GOLD};flex:1;height:44px"><i class="fa-solid fa-play" style="margin-right:8px"></i>Смотреть по порядку</button>` : ''}${p.mine ? `<button data-edit style="${BT};height:44px;padding:0 14px"><i class="fa-solid fa-pen"></i></button>` : ''}${p.canDelete ? `<button data-del style="${BT};height:44px;padding:0 14px;color:#f87171"><i class="fa-regular fa-trash-can"></i></button>` : ''}</div>
      ${rows || '<p style="color:#6b7280;font-size:14px">В плейлисте пока нет материалов.</p>'}`, { z: 98, max: '40rem' });
    const go = itemId => {
      window.lkPlaylist = { id: p.id, title: p.title, items: p.items.map(i => i.id) };
      o.close();
      if (onIndex) openModal(itemId); else location.href = '/?post=' + itemId;
    };
    o.addEventListener('click', async e => {
      if (e.target.closest('[data-x]')) return o.close();
      const it = e.target.closest('[data-pl-item]'); if (it) return go(it.dataset.plItem);
      if (e.target.closest('[data-start]')) return go(p.items[0].id);
      if (e.target.closest('[data-edit]')) { o.close(); return lkPlaylistEditor(p); }
      if (e.target.closest('[data-del]')) {
        if (!confirm('Удалить плейлист «' + p.title + '»? Сами публикации останутся.')) return;
        try { await api('playlists/' + p.id, 'DELETE'); o.close(); changed(); } catch (ex) { info('Ошибка', ex.message); }
      }
    });
  };

  // --- создание и изменение плейлиста ---
  window.lkPlaylistEditor = async (pl) => {
    let all = pubs();
    if (!all.length) { try { all = await (await fetch('/api/presentations', { headers: { Authorization: 'Bearer ' + tok() } })).json(); } catch { all = []; } }
    const mine = all.filter(isMine), byId = new Map(mine.map(p => [String(p.id || p._id), p]));
    if (!mine.length) return info('Плейлист', 'Сначала опубликуйте хотя бы один материал, и его можно будет добавить в плейлист.');
    let sel = pl ? pl.items.map(i => String(i.id)).filter(i => byId.has(i)) : [];
    const o = overlay(`${head(pl ? 'Изменить плейлист' : 'Новый плейлист', 'Соберите несколько своих публикаций на одну тему. Читатели смогут открыть их по порядку.')}
      ${label('Название')}<input data-t maxlength="60" value="${esc(pl?.title || '')}" placeholder="Например: Конституционное право. Весь курс" style="${F}">
      ${label('Описание (необязательно)')}<textarea data-d rows="2" maxlength="300" style="${F};resize:vertical">${esc(pl?.description || '')}</textarea>
      ${label('Обложка плейлиста')}<div data-covbox></div><input data-covfile type="file" accept="image/*" style="display:none">
      <div data-lists></div>
      <p data-err style="display:none;font-size:12px;color:#f87171;margin:12px 0 0"></p>
      <div style="display:flex;gap:8px;margin-top:16px"><button data-x style="${BT};flex:1;height:46px;font-size:14px">Отмена</button><button data-save style="${GOLD};flex:1;height:46px">${pl ? 'Сохранить' : 'Создать плейлист'}</button></div>`, { z: 100, max: '40rem' });
    const row = (p, acts) => `<div style="display:flex;gap:10px;align-items:center;padding:6px;border:1px solid #2a241c;border-radius:10px;background:#0f0e0c;margin-bottom:6px"><img src="${esc(p.img || NOIMG)}" alt="" style="width:64px;height:38px;object-fit:cover;border-radius:6px;flex:none;background:#000"><span style="flex:1;min-width:0;font-size:13px;color:#f3ecda;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${esc(p.title)}</span>${acts}</div>`;
    const sm = 'width:36px;height:36px;flex:none;';
    const draw = () => {
      const rest = mine.filter(p => !sel.includes(String(p.id || p._id)));
      o.querySelector('[data-lists]').innerHTML = `<div style="font-size:12px;color:#9ca3af;margin:14px 0 6px">В плейлисте: ${sel.length}</div>${sel.map((id, i) => row(byId.get(id), `<button data-up="${i}" ${i ? '' : 'disabled'} aria-label="Выше" style="${BT};${sm}${i ? '' : 'opacity:.35'}">↑</button><button data-down="${i}" ${i < sel.length - 1 ? '' : 'disabled'} aria-label="Ниже" style="${BT};${sm}${i < sel.length - 1 ? '' : 'opacity:.35'}">↓</button><button data-rm="${i}" aria-label="Убрать" style="${BT};${sm}color:#f87171">✕</button>`)).join('') || '<p style="font-size:13px;color:#6b7280;margin:0 0 6px">Пока пусто. Добавьте публикации из списка ниже.</p>'}
        ${rest.length ? `<div style="font-size:12px;color:#9ca3af;margin:14px 0 6px">Ваши публикации</div>${rest.map(p => row(p, `<button data-add="${esc(p.id || p._id)}" aria-label="Добавить" style="${BT};${sm}color:#e6ca85">＋</button>`)).join('')}` : ''}`;
    };
    let coverBlob = null, removeCover = false;
    const drawCover = () => {
      const src = coverBlob ? URL.createObjectURL(coverBlob) : (!removeCover && pl && pl.cover) ? pl.cover : '';
      o.querySelector('[data-covbox]').innerHTML = `<div style="display:flex;align-items:center;gap:12px"><div style="width:140px;height:70px;flex:none;border-radius:8px;overflow:hidden;border:1px solid #2a241c;background:#000;display:flex;align-items:center;justify-content:center;color:#6b7280;font-size:11px;text-align:center">${src ? `<img src="${esc(src)}" alt="" style="width:100%;height:100%;object-fit:cover">` : 'Коллаж из обложек публикаций'}</div><div style="display:flex;flex-direction:column;gap:6px"><button type="button" data-covpick style="${BT};padding:8px 12px">${src ? 'Заменить фото' : 'Выбрать своё фото'}</button>${src ? `<button type="button" data-covclear style="${BT};padding:8px 12px;color:#f87171">Убрать</button>` : ''}</div></div>`;
    };
    drawCover();
    o.querySelector('[data-covfile]').addEventListener('change', async ev => {
      const f = ev.target.files[0]; ev.target.value = ''; if (!f) return;
      const b = await lkCrop(f, { aspect: 2, title: 'Обложка плейлиста' });
      if (b) { coverBlob = b; removeCover = false; drawCover(); }
    });
    draw();
    const err = o.querySelector('[data-err]'), save = o.querySelector('[data-save]');
    o.addEventListener('click', async e => {
      if (e.target.closest('[data-x]')) return o.close();
      if (e.target.closest('[data-covpick]')) return o.querySelector('[data-covfile]').click();
      if (e.target.closest('[data-covclear]')) { coverBlob = null; removeCover = true; return drawCover(); }
      const t = e.target.closest('[data-up],[data-down],[data-rm],[data-add]');
      if (t) {
        const d = t.dataset;
        if (d.add) sel.push(d.add);
        else if (d.rm != null) sel.splice(+d.rm, 1);
        else if (d.up != null) { const i = +d.up; [sel[i - 1], sel[i]] = [sel[i], sel[i - 1]]; }
        else if (d.down != null) { const i = +d.down; [sel[i + 1], sel[i]] = [sel[i], sel[i + 1]]; }
        return draw();
      }
      if (!e.target.closest('[data-save]')) return;
      const title = o.querySelector('[data-t]').value.trim();
      if (title.length < 2) { err.textContent = 'Введите название плейлиста'; err.style.display = 'block'; return; }
      if (!sel.length) { err.textContent = 'Добавьте в плейлист хотя бы одну публикацию'; err.style.display = 'block'; return; }
      save.disabled = true; err.style.display = 'none';
      try {
        const body = { title, description: o.querySelector('[data-d]').value, items: sel };
        const r = pl ? await api('playlists/' + pl.id, 'PUT', body) : await api('playlists', 'POST', body);
        const pid = pl ? pl.id : r.id;
        if (coverBlob) {
          const fd = new FormData(); fd.append('cover', coverBlob, 'cover.jpg');
          const cr = await fetch('/api/playlists/' + pid + '/cover', { method: 'POST', headers: { Authorization: 'Bearer ' + tok() }, body: fd });
          if (!cr.ok) { const d = await cr.json().catch(() => ({})); throw new Error('Плейлист сохранён, но обложку загрузить не удалось: ' + (d.message || cr.status)); }
        } else if (removeCover && pl && pl.cover) await api('playlists/' + pid + '/cover', 'DELETE');
        o.close(); changed();
      } catch (ex) { err.textContent = ex.message; err.style.display = 'block'; save.disabled = false; }
    });
  };
  const changed = () => { loadHome(); if (typeof window.lkPlaylistsChanged === 'function') window.lkPlaylistsChanged(); };

  // ================= 4. панель над публикацией: кнопки автора и навигация по плейлисту =================
  window.lkBarExtra = id => {
    const it = pubs().find(p => p.id === id || p._id === id);
    let h = '';
    const pl = window.lkPlaylist, i = pl ? pl.items.indexOf(id) : -1;
    if (pl && i >= 0) {
      const dis = 'opacity:.35;pointer-events:none;';
      h += `<span style="display:inline-flex;align-items:center;gap:6px;border:1px solid rgba(197,160,89,.4);border-radius:999px;padding:3px 4px 3px 12px;color:#e6ca85;max-width:100%"><i class="fa-solid fa-layer-group"></i><button data-pl-open="${esc(pl.id)}" style="max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:inherit">${esc(pl.title)}</button><span style="color:#8b8372">${i + 1}/${pl.items.length}</span><button data-pl-nav="${esc(pl.items[i - 1] || '')}" aria-label="Предыдущий" style="${BT};width:30px;height:30px;${i ? '' : dis}">‹</button><button data-pl-nav="${esc(pl.items[i + 1] || '')}" aria-label="Следующий" style="${BT};width:30px;height:30px;${i < pl.items.length - 1 ? '' : dis}">›</button></span>`;
    }
    if (isMine(it)) h += `<button data-edit-pub="${esc(id)}" style="${BT};padding:6px 12px"><i class="fa-solid fa-pen" style="margin-right:6px"></i>Изменить</button>`;
    return h;
  };
  document.addEventListener('click', e => {
    const ed = e.target.closest('[data-edit-pub]'); if (ed) return lkEdit(ed.dataset.editPub);
    const nav = e.target.closest('[data-pl-nav]'); if (nav && nav.dataset.plNav) return openModal(nav.dataset.plNav);
    const op = e.target.closest('[data-pl-open]'); if (op) return lkOpenPlaylist(op.dataset.plOpen);
    const ne = e.target.closest('[data-pl-new]'); if (ne) return lkPlaylistEditor();
    const pe = e.target.closest('[data-pl-edit]');
    if (pe) { e.stopPropagation(); return api('playlists/' + pe.dataset.plEdit).then(lkPlaylistEditor).catch(x => info('Ошибка', x.message)); }
    const pd = e.target.closest('[data-pl-del]');
    if (pd) { e.stopPropagation(); if (!confirm('Удалить этот плейлист? Сами публикации останутся.')) return; return api('playlists/' + pd.dataset.plDel, 'DELETE').then(changed).catch(x => info('Ошибка', x.message)); }
    const pl = e.target.closest('[data-pl]'); if (pl) return lkOpenPlaylist(pl.dataset.pl);
  });
})();
