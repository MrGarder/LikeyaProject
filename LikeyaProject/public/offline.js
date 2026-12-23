// Скачанные материалы: хранятся в IndexedDB и открываются без интернета
(() => {
  const db = new Promise((ok, no) => { const r = indexedDB.open('likeya-offline', 1); r.onupgradeneeded = () => r.result.createObjectStore('posts', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = async (mode, fn) => { const d = await db; return new Promise((ok, no) => { const t = d.transaction('posts', mode), q = fn(t.objectStore('posts')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
  const urlsOf = p => p.type === 'IMAGES' ? (p.slidesArray || []) : p.type === 'PDF' && p.pdfData ? [p.pdfData] : [];
  const BTN = 'border:1px solid #c5a05966;color:#e6ca85;border-radius:999px;padding:9px 16px;font-size:13px;background:#14120f;cursor:pointer';
  const make = (tag, css, text) => { const e = document.createElement(tag); e.style.cssText = css || ''; if (text) e.textContent = text; return e; };
  const icon = (name, css) => { const i = make('i', css); i.className = 'fa-solid fa-' + name; return i; };
  const mb = n => (n / 1048576).toFixed(1) + ' МБ';

  const me = () => { try { const u = JSON.parse(localStorage.getItem('user')) || {}; return String(u.id || u._id || ''); } catch { return ''; } };
  const mine = p => !p.owners || p.owners.includes(me());
  const EXT = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };
  // копия в «Загрузки» телефона
  async function toPhone(p) {
    const name = String(p.title || 'material').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'material';
    for (const [i, f] of p.files.entries()) {
      const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = `${name}${p.files.length > 1 ? ' ' + (i + 1) : ''}.${EXT[f.type] || (p.type === 'PDF' ? 'pdf' : 'jpg')}`;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      await new Promise(r => setTimeout(r, 400));
    }
  }

  let bar, barT;
  function toast(text, done) {
    clearTimeout(barT);
    if (!bar) bar = make('div', 'position:fixed;left:50%;transform:translateX(-50%);bottom:calc(16px + env(safe-area-inset-bottom));z-index:120;width:max-content;max-width:calc(100% - 24px);background:#181613;border:1px solid #c5a05966;color:#f3ecda;border-radius:14px;padding:11px 16px;font-size:13px;box-shadow:0 10px 30px #000a');
    bar.textContent = text; document.body.append(bar);
    if (done) barT = setTimeout(() => bar.remove(), 3500);
  }

  async function store(p, list) {
    const urls = urlsOf(p), files = [];
    if (!urls.length) throw new Error('этот формат пока нельзя читать без интернета');
    if (p.type === 'PDF') { // просмотрщик PDF тоже нужен без интернета
      const lib = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf';
      await Promise.all([fetch(lib + '.min.js'), fetch(lib + '.worker.min.js')]);
    }
    for (const [i, u] of urls.entries()) {
      toast(`«${p.title}»: ${i + 1} из ${urls.length}`);
      const r = await fetch(u, { headers: typeof authHeaders === 'function' ? authHeaders() : {} });
      if (!r.ok || r.redirected) throw new Error('нет доступа к файлу');
      files.push(await r.blob());
    }
    const cover = p.img ? await fetch(p.img).then(r => r.ok ? r.blob() : null).catch(() => null) : null;
    const old = await tx('readonly', s => s.get(String(p.id)));
    const paid = p.price > 0 && String(p.authorId || '') !== me();   // платное остаётся только внутри приложения
    const rec = { id: String(p.id), title: p.title, type: p.type, author: p.author || '', files, cover, paid, list: list || '', at: Date.now(), owners: [...new Set([...(old?.owners || []), me()])] };
    await tx('readwrite', s => s.put(rec));
    navigator.storage?.persist?.().catch(() => {});
    return rec;
  }
  const find = id => presentations.find(x => String(x.id || x._id) === String(id));
  let busy = false;
  async function saveMany(ids, list) {
    if (busy) return toast('Подождите, ещё скачивается');
    busy = true;
    let ok = 0, why = '', last;
    for (const id of ids) {
      const p = find(id);
      try { if (!p) throw new Error('материал не найден'); last = await store(p, list); ok++; } catch (e) { why = e.message; }
    }
    busy = false;
    if (ids.length === 1 && last && !last.paid) await toPhone(last);
    toast(ok === ids.length ? 'Готово. Смотрите в разделе «Скачанные»' : `Скачано ${ok} из ${ids.length}: ${why}`, true);
  }
  window.lkSave = id => saveMany([id]);
  window.lkSavePlaylist = p => saveMany(p.items.map(i => i.id), p.title);

  function sheet(title) {
    const o = make('div', 'position:fixed;inset:0;z-index:100;background:radial-gradient(circle at 50% 0,#211c13,#0f0e0c 55%);color:#eee;overflow-y:auto;overflow-x:hidden;padding:calc(14px + env(safe-area-inset-top)) 14px 90px');
    const box = make('div', 'max-width:860px;margin:0 auto'), head = make('div', 'display:flex;align-items:center;gap:12px;margin-bottom:18px');
    const close = make('button', BTN + ';width:42px;height:42px;padding:0;flex:none'); close.append(icon('arrow-left')); close.setAttribute('aria-label', 'Назад'); o.urls = [];
    close.onclick = () => { o.urls.forEach(URL.revokeObjectURL); o.remove(); };
    head.append(close, make('b', 'color:#c5a059;font-size:21px;font-family:Cinzel,serif;min-width:0;overflow-wrap:anywhere', title));
    box.append(head); o.append(box); document.body.append(o);
    return { o, box };
  }

  function read(p) {
    const { o, box } = sheet(p.title), urls = p.files.map(f => URL.createObjectURL(f)); o.urls = urls;
    if (p.type === 'PDF') { const pdf = make('div', 'min-height:70vh'); pdf.id = 'offlinePdf'; box.append(pdf); renderPdfViewer(pdf, urls[0]); }
    else urls.forEach(u => { const img = make('img', 'display:block;width:100%;border-radius:12px;margin-bottom:10px'); img.src = u; box.append(img); });
  }

  async function library() {
    const box = document.getElementById('downloadsSection');
    if (!box) return;
    window.switchTab('downloads');
  }
  async function draw() {
    const box = document.getElementById('downloadsSection');
    const list = (await tx('readonly', s => s.getAll())).filter(mine).sort((a, b) => (a.list || '').localeCompare(b.list || '') || (b.at || 0) - (a.at || 0));
    (box.urls || []).forEach(URL.revokeObjectURL); box.urls = []; box.textContent = '';
    const h = make('h2'); h.className = 'font-serif text-2xl font-bold text-white mb-4 flex items-center gap-3';
    h.append(icon('download', 'color:#c5a059;font-size:18px'), 'Скачанные'); box.append(h);
    const size = p => p.files.reduce((n, f) => n + f.size, 0);
    if (!list.length) {
      const empty = make('div', 'text-align:center;padding:60px 16px;color:#a39a85');
      empty.append(icon('cloud-arrow-down', 'font-size:52px;color:#c5a059;opacity:.8'), make('p', 'font-size:17px;color:#f3ecda;margin:16px 0 6px', 'Здесь будет ваша библиотека'), make('p', 'font-size:13px', 'Нажмите значок скачивания на посте, и он откроется даже без интернета.'));
      return box.append(empty);
    }
    box.append(make('p', 'font-size:12px;color:#a39a85;margin:-8px 0 14px', `Материалов: ${list.length} · ${mb(list.reduce((n, p) => n + size(p), 0))} · доступны без интернета`));
    let group = null, grid;
    list.forEach(p => {
      if ((p.list || '') !== group) {
        group = p.list || '';
        if (group) box.append(make('p', 'color:#e6ca85;font-size:15px;margin:18px 0 10px', 'Плейлист: ' + group));
        grid = make('div'); grid.className = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6'; box.append(grid);
      }
      const card = make('div', 'position:relative;cursor:pointer');
      card.className = 'bg-vintage-card border border-vintage-border rounded-xl overflow-hidden';
      const pic = make('div', 'aspect-ratio:16/10;background:#2a2316;display:flex;align-items:center;justify-content:center;overflow:hidden');
      if (p.cover) { const i = make('img', 'width:100%;height:100%;object-fit:cover'); i.src = URL.createObjectURL(p.cover); box.urls.push(i.src); pic.append(i); }
      else pic.append(icon('book-open', 'font-size:30px;color:#c5a059'));
      const info = make('div', 'padding:10px 12px 12px');
      info.append(make('div', 'font-size:14px;font-weight:600;line-height:1.3;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical', p.title),
        make('div', 'font-size:11px;color:#a39a85;margin-top:5px', [p.author, mb(size(p))].filter(Boolean).join(' · ')));
      const del = make('button', 'position:absolute;top:8px;right:8px;width:32px;height:32px;border-radius:50%;border:0;background:#000b;color:#f3ecda;cursor:pointer');
      del.append(icon('trash-can')); del.setAttribute('aria-label', 'Удалить');
      del.onclick = async e => { e.stopPropagation(); if (!confirm('Удалить из скачанных?')) return; const rest = (p.owners || []).filter(x => x !== me());
        await tx('readwrite', s => rest.length ? s.put({ ...p, owners: rest }) : s.delete(p.id)); draw(); };
      card.onclick = () => read(p);
      if (!p.paid) {
        const out = make('button', BTN + ';margin:0 12px 12px', 'Сохранить в телефон');
        out.onclick = e => { e.stopPropagation(); toPhone(p); };
        info.append(out); out.style.margin = '10px 0 0';
      }
      card.append(pic, info, del); grid.append(card);
    });
  }
  window.lkOffline = library;

  document.addEventListener('DOMContentLoaded', () => {
    const fav = document.getElementById('nav-favorites');
    if (fav) {
      const a = fav.cloneNode(false); a.id = 'nav-downloads'; a.innerHTML = '<i class="fa-solid fa-download w-5 text-center"></i><span>Скачанные</span>';
      a.removeAttribute('onclick'); a.onclick = e => { e.preventDefault(); library(); };
      fav.after(a);
      const st = window.switchTab;
      window.switchTab = tab => {
        st(tab);
        const on = tab === 'downloads';
        document.getElementById('downloadsSection').classList.toggle('hidden', !on);
        if (!on) return;
        ['heroSection', 'categoriesSection', 'presentationsSection', 'aboutSection', 'playlistsSection'].forEach(i => document.getElementById(i)?.classList.add('hidden'));
        document.querySelector('main')?.scrollTo({ top: 0 }); draw();
      };
      if (!navigator.onLine) library();
    }
    const open = window.openModal; if (!open) return;
    window.openModal = id => {
      open(id);
      document.getElementById('offlineBtn')?.remove();
      const p = find(id), title = document.getElementById('modalHeaderTitle');
      if (!p || !title || !urlsOf(p).length) return;
      const b = make('button', BTN + ';margin:4px 0;display:block', 'Скачать для чтения'); b.id = 'offlineBtn'; b.onclick = () => window.lkSave(id);
      title.after(b);
    };
  });
})();
