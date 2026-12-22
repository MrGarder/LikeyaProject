// Скачанные материалы: хранятся в IndexedDB и открываются без интернета
(() => {
  const db = new Promise((ok, no) => { const r = indexedDB.open('likeya-offline', 1); r.onupgradeneeded = () => r.result.createObjectStore('posts', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = async (mode, fn) => { const d = await db; return new Promise((ok, no) => { const t = d.transaction('posts', mode), q = fn(t.objectStore('posts')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
  const urlsOf = p => p.type === 'IMAGES' ? (p.slidesArray || []) : p.type === 'PDF' && p.pdfData ? [p.pdfData] : [];
  const BTN = 'border:1px solid #c5a059;color:#c5a059;border-radius:999px;padding:8px 14px;font-size:13px;background:#14120f';
  const make = (tag, css, text) => { const e = document.createElement(tag); e.style.cssText = css; if (text) e.textContent = text; return e; };

  async function save(p, btn) {
    btn.disabled = true;
    try {
      const urls = urlsOf(p), files = [];
      if (p.type === 'PDF') { // просмотрщик PDF тоже нужен без интернета
        const lib = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf';
        await Promise.all([fetch(lib + '.min.js'), fetch(lib + '.worker.min.js')]);
      }
      for (const [i, u] of urls.entries()) {
        btn.textContent = `Скачиваю ${i + 1} из ${urls.length}…`;
        const r = await fetch(u, { headers: typeof authHeaders === 'function' ? authHeaders() : {} });
        if (!r.ok || r.redirected) throw new Error('нет доступа к файлу');
        files.push(await r.blob());
      }
      await tx('readwrite', s => s.put({ id: String(p.id), title: p.title, type: p.type, author: p.author || '', files }));
      btn.textContent = 'Скачано';
    } catch (e) { btn.disabled = false; btn.textContent = 'Скачать для чтения'; alert('Не удалось скачать: ' + e.message); }
  }

  function sheet(title) {
    const o = make('div', 'position:fixed;inset:0;z-index:100;background:#0f0e0c;color:#eee;overflow-y:auto;padding:calc(14px + env(safe-area-inset-top)) 14px 40px');
    const box = make('div', 'max-width:720px;margin:0 auto'), head = make('div', 'display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px');
    const close = make('button', BTN, 'Закрыть'); o.urls = [];
    close.onclick = () => { o.urls.forEach(URL.revokeObjectURL); o.remove(); };
    head.append(make('b', 'color:#c5a059;font-size:19px', title), close);
    box.append(head); o.append(box); document.body.append(o);
    return { o, box };
  }

  function read(p) {
    const { o, box } = sheet(p.title), urls = p.files.map(f => URL.createObjectURL(f)); o.urls = urls;
    if (p.type === 'PDF') { const pdf = make('div', 'min-height:70vh'); pdf.id = 'offlinePdf'; box.append(pdf); renderPdfViewer(pdf, urls[0]); }
    else urls.forEach(u => { const img = make('img', 'width:100%;border-radius:10px;margin-bottom:10px'); img.src = u; box.append(img); });
  }

  async function library() {
    const { o, box } = sheet('Скачанные');
    const list = await tx('readonly', s => s.getAll());
    if (!list.length) box.append(make('p', 'color:#999;text-align:center;padding:30px 0', 'Пока пусто. Откройте пост и нажмите «Скачать для чтения».'));
    list.forEach(p => {
      const row = make('div', 'display:flex;gap:10px;align-items:center;border:1px solid #2a241c;border-radius:14px;padding:12px;margin-bottom:10px');
      const open = make('button', BTN, 'Читать'), del = make('button', BTN, 'Удалить');
      open.onclick = () => read(p);
      del.onclick = async () => { if (!confirm('Удалить из скачанных?')) return; await tx('readwrite', s => s.delete(p.id)); row.remove(); };
      row.append(make('span', 'flex:1;min-width:0', p.title), open, del);
      box.append(row);
    });
  }
  window.lkOffline = library;

  document.addEventListener('DOMContentLoaded', () => {
    const fav = document.getElementById('nav-favorites');
    if (fav) {
      const a = fav.cloneNode(false); a.id = 'nav-offline'; a.innerHTML = '<i class="fa-solid fa-download w-5 text-center"></i><span>Скачанные</span>';
      a.removeAttribute('onclick'); a.onclick = e => { e.preventDefault(); library(); };
      fav.after(a);
    }
    const open = window.openModal; if (!open) return;
    window.openModal = id => {
      open(id);
      document.getElementById('offlineBtn')?.remove();
      const p = presentations.find(x => String(x.id) === String(id)), title = document.getElementById('modalHeaderTitle');
      if (!p || !title || !urlsOf(p).length) return;
      const b = make('button', BTN + ';margin:4px 0;display:block', 'Скачать для чтения'); b.id = 'offlineBtn'; b.onclick = () => save(p, b);
      title.after(b);
    };
  });
})();
