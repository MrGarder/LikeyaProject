// Кошелёк, донаты, реклама и режим чтения на весь экран
(() => {
  const CUR = 'LK';
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const num = n => Number(n || 0).toLocaleString('ru-RU');
  const tok = () => localStorage.getItem('token') || '';
  const me = () => window.currentUser || (() => { try { return JSON.parse(localStorage.getItem('user')); } catch { return null; } })();
  const myId = () => { const u = me(); return u && String(u.id || u._id || ''); };
  const say = (t, m) => (window.showInfoModal ? showInfoModal(t, m) : alert(m));
  const api = async (url, method = 'GET', body) => {
    const r = await fetch('/api/' + url, { method, headers: { 'Content-Type': 'application/json', ...(tok() ? { Authorization: 'Bearer ' + tok() } : {}) }, body: body && JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d.message || 'Ошибка ' + r.status), { data: d });
    return d;
  };
  const needLogin = () => { if (window.openAuthModal) openAuthModal('login'); else location.href = 'index.html'; };

  // ---------- стили режима чтения ----------
  document.head.insertAdjacentHTML('beforeend', `<style>
    #presentationModal.reader{padding:0!important;background:#000!important;backdrop-filter:none!important}
    #presentationModal.reader #modalContainerBox{max-width:none!important;width:100vw!important;height:100vh!important;height:100dvh!important;border:0!important;border-radius:0!important;background:#000!important}
    #presentationModal.reader #modalContent{padding:0!important;background:#000!important;justify-content:center}
    #presentationModal.reader #pdfBox>div:first-child{display:none!important}
    #presentationModal.reader #pdfBox [data-stage]{margin-top:0!important;border-radius:0!important}
    #presentationModal.reader #modalContent button[onclick^="changeSlide"],#presentationModal.reader #modalContent .font-mono,#presentationModal.reader #modalContent .shrink-0.pt-2{display:none!important}
    #presentationModal.reader #modalContent [class*="max-h-[65vh]"]{max-height:100dvh!important}
    #presentationModal.reader #modalContent img{border:0!important;border-radius:0!important}
    #readerExit{position:fixed;top:max(12px,env(safe-area-inset-top));right:max(12px,env(safe-area-inset-right));z-index:2147483000;min-width:48px;height:48px;padding:0 14px;border-radius:24px;background:rgba(0,0,0,.72);border:1px solid rgba(197,160,89,.8);color:#e6ca85;font-size:14px;font-weight:600;line-height:1;display:none;align-items:center;justify-content:center;gap:8px;cursor:pointer;-webkit-tap-highlight-color:transparent}
    #readerExit.on{display:flex}
  </style>`);

  // ---------- общее окно ----------
  function dialog(html) {
    const o = document.createElement('div');
    o.style.cssText = 'position:fixed;inset:0;z-index:9990;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto';
    o.innerHTML = `<div class="bg-vintage-card border border-vintage-border rounded-xl w-full max-w-sm p-5 space-y-3 text-sm text-gray-300 max-h-[92vh] overflow-y-auto" style="background:#181613;border:1px solid #2a241c">${html}</div>`;
    document.body.append(o);
    const close = () => o.remove();
    o.addEventListener('click', e => { if (e.target === o || e.target.closest('[data-x]')) close(); });
    return { o, close, q: s => o.querySelector(s) };
  }
  const field = 'w-full bg-vintage-bg border border-vintage-border rounded-lg px-3 py-2.5 text-white text-base';

  // ---------- донат ----------
  window.openDonate = async ({ presId, userId, site, name, onDone }) => {
    if (!tok()) return needLogin();
    let bal = 0;
    try { bal = (await api('auth/me')).user.balance || 0; } catch (e) { return say('Ошибка', e.message); }
    const d = dialog(`<h3 class="font-serif text-xl text-gold">Поддержать${name ? ': ' + esc(name) : ''}</h3>
      <p class="text-xs text-gray-400">Ваш баланс: <b class="text-gold">${num(bal)} ${CUR}</b> · <a href="deposit.html" class="underline text-gold">Пополнить</a></p>
      <div class="grid grid-cols-4 gap-2">${[10, 50, 100, 500].map(v => `<button data-p="${v}" class="py-2 rounded-lg border border-vintage-border hover:border-gold text-gray-200">${v}</button>`).join('')}</div>
      <input data-sum type="number" inputmode="numeric" min="10" placeholder="Своя сумма, ${CUR}" class="${field}">
      <input data-msg maxlength="140" placeholder="Сообщение (необязательно)" class="${field}">
      <p data-err class="text-xs text-red-300 hidden"></p>
      <div class="flex gap-2"><button data-x class="flex-1 py-2.5 rounded-lg border border-vintage-border text-gray-300">Отмена</button>
      <button data-go class="flex-1 py-2.5 rounded-lg bg-gold text-vintage-bg font-semibold" style="background:#c5a059;color:#0f0e0c">Отправить</button></div>`);
    const sum = d.q('[data-sum]'), err = d.q('[data-err]');
    d.o.addEventListener('click', e => { const p = e.target.closest('[data-p]'); if (p) sum.value = p.dataset.p; });
    d.q('[data-go]').onclick = async ev => {
      const amount = Math.floor(Number(sum.value));
      err.classList.add('hidden');
      if (!(amount >= 10)) { err.textContent = `Минимальная сумма — 10 ${CUR}`; return err.classList.remove('hidden'); }
      ev.target.disabled = true;
      try {
        const r = await api('pay/donate', 'POST', { presId, userId, site, amount, message: d.q('[data-msg]').value });
        d.close();
        say('Спасибо!', `Донат ${num(amount)} ${CUR} отправлен.`);
        refreshWallet(r.balance); onDone && onDone();
      } catch (e) {
        ev.target.disabled = false;
        err.innerHTML = esc(e.message) + (e.data && e.data.needTopup ? ' <a href="deposit.html" class="underline">Пополнить баланс</a>' : '');
        err.classList.remove('hidden');
      }
    };
  };

  // ---------- баланс в шапке ----------
  function setPill(b) { const p = $('walletBal'); if (p) p.textContent = num(b); }
  async function refreshWallet(known) {
    if (known != null) return setPill(known);
    if (!tok()) return;
    try { setPill((await api('auth/me')).user.balance || 0); } catch { /* ignore */ }
  }
  window.refreshWallet = refreshWallet;
  const baseUI = window.renderUserUI;
  if (baseUI) window.renderUserUI = u => {
    baseUI(u);
    if (!u) return;
    $('walletPill')?.remove();
    document.getElementById('headerAuthWidget')?.firstElementChild?.insertAdjacentHTML('afterbegin',
      `<a id="walletPill" href="wallet.html" title="Кошелёк" class="inline-flex items-center gap-1 border border-gold/40 text-gold px-2.5 py-1 rounded-full text-[11px] hover:bg-gold/10"><i class="fa-solid fa-wallet"></i><b id="walletBal">${num(u.balance)}</b></a>`);
    refreshWallet();
  };

  // ---------- реклама ----------
  async function renderAds(box, slot) {
    let data = { ads: [], contact: '' };
    try { data = await api('ads?slot=' + slot); } catch { /* без рекламы */ }
    const staff = ['Администратор', 'Модератор'].includes(me()?.role);
    if (data.ads.length) {
      box.innerHTML = data.ads.map(a => `<a href="${a.go}" target="_blank" rel="noopener sponsored" class="flex items-center gap-3 bg-vintage-card border border-vintage-border rounded-xl p-3 hover:border-gold/50 transition min-w-0" style="background:#181613;border:1px solid #2a241c">
          ${a.img ? `<img src="${a.img}" alt="" loading="lazy" class="w-16 h-16 rounded-lg object-cover shrink-0">` : ''}
          <span class="min-w-0"><span class="text-[9px] uppercase tracking-widest text-gray-500">Реклама</span>
          <span class="block text-sm font-semibold text-gray-100 truncate">${esc(a.title)}</span>
          <span class="block text-xs text-gray-400 line-clamp-2">${esc(a.text)}</span></span></a>`).join('');
      box.className = 'grid gap-3 ' + (slot === 'home' ? 'sm:grid-cols-2 lg:grid-cols-3' : '');
      box.style.display = '';
    } else if (data.contact || staff) {
      box.className = 'text-center text-[11px] text-gray-500 border border-dashed border-vintage-border rounded-xl p-3';
      box.textContent = data.contact ? `Рекламное место · ${data.contact}` : 'Рекламное место свободно — добавьте рекламу в админ-панели (вкладка «Реклама»).';
      box.style.display = '';
    } else box.style.display = 'none';
  }
  function mountHomeAd() {
    const grid = $('presentationsGrid');
    if (!grid || $('adHome')) return;
    const box = document.createElement('div');
    box.id = 'adHome'; box.className = 'mb-6';
    grid.closest('section').prepend(box);
    renderAds(box, 'home');
  }

  // ---------- окно материала: донаты и реклама ----------
  let current = null;
  function postBox() {
    const b = $('modalContainerBox');
    if (!$('donateBar')) {
      const bar = document.createElement('div');
      bar.id = 'donateBar'; bar.style.display = 'none';
      bar.className = 'shrink-0 border-t border-vintage-border px-3 py-2 text-xs items-center gap-3';
      const ad = document.createElement('div');
      ad.id = 'adPost'; ad.className = 'shrink-0 px-3 py-2 border-t border-vintage-border';
      b.append(bar, ad);
    }
    return { bar: $('donateBar'), ad: $('adPost') };
  }
  async function loadBar(item) {
    const { bar } = postBox();
    bar.style.display = 'none';
    let d;
    try { d = await api('pay/post/' + item.id); } catch { return; }
    if (!current || current.id !== item.id) return;
    const mine = !!item.authorId && item.authorId === myId();
    if (!d.enabled && !mine) return;
    const pct = d.goal > 0 ? Math.min(100, Math.round(d.total / d.goal * 100)) : 0;
    const status = !d.enabled ? '<span class="text-gray-500">Донаты выключены</span>'
      : d.goal > 0 ? `<div class="flex justify-between mb-1"><span>Собрано <b class="text-gold">${num(d.total)}</b> из ${num(d.goal)} ${CUR}</span><span>${pct}%</span></div><div class="h-1.5 rounded bg-black/50 overflow-hidden"><div class="h-full bg-gold" style="width:${pct}%;background:#c5a059"></div></div>`
      : d.count ? `Поддержали: <b class="text-gold">${d.count}</b> · ${num(d.total)} ${CUR}` : 'Поддержите автора донатом';
    bar.innerHTML = `<div class="flex-1 min-w-0 text-gray-300">${status}</div>
      ${d.enabled && !mine ? `<button data-don class="shrink-0 px-4 py-2 rounded-lg font-semibold" style="background:#c5a059;color:#0f0e0c">❤ Поддержать</button>` : ''}
      ${mine ? `<button data-cfg class="shrink-0 px-3 py-2 rounded-lg border border-vintage-border text-gray-300">Настроить</button>` : ''}`;
    bar.style.display = 'flex';
    bar.querySelector('[data-don]')?.addEventListener('click', () => openDonate({ presId: item.id, name: item.author, onDone: () => loadBar(item) }));
    bar.querySelector('[data-cfg]')?.addEventListener('click', () => {
      const dlg = dialog(`<h3 class="font-serif text-xl text-gold">Донаты и доступ</h3>
        <label class="flex items-center gap-2"><input data-on type="checkbox" ${d.enabled ? 'checked' : ''}> Принимать донаты</label>
        <input data-goal type="number" inputmode="numeric" min="0" value="${d.goal || ''}" placeholder="Цель сбора, ${CUR} (необязательно)" class="${field}">
        <input data-price type="number" inputmode="numeric" min="0" max="100000" value="${d.price || ''}" placeholder="Платный доступ: цена, ${CUR} (0 — бесплатно)" class="${field}">
        <p class="text-[11px] text-gray-500">Если указана цена, читатель увидит материал только после оплаты с баланса.</p>
        <div class="flex gap-2"><button data-x class="flex-1 py-2.5 rounded-lg border border-vintage-border text-gray-300">Отмена</button><button data-save class="flex-1 py-2.5 rounded-lg font-semibold" style="background:#c5a059;color:#0f0e0c">Сохранить</button></div>`);
      dlg.q('[data-save]').onclick = async () => {
        try {
          const price = Math.max(0, Math.floor(Number(dlg.q('[data-price]').value)) || 0);
          await api('pay/post/' + item.id, 'PATCH', { enabled: dlg.q('[data-on]').checked, goal: dlg.q('[data-goal]').value, price });
          item.donations = dlg.q('[data-on]').checked; item.price = price;
          if (window.renderPresentations) renderPresentations();
          dlg.close(); loadBar(item);
        } catch (e) { say('Ошибка', e.message); }
      };
    });
  }
  // ---------- платный материал: до оплаты показывается только описание ----------
  function showPaywall(item) {
    const mc = $('modalContent');
    mc.innerHTML = `<div class="max-w-sm w-full mx-auto text-center space-y-3 py-6">
        <div class="text-5xl">🔒</div>
        <h2 class="font-serif text-2xl font-bold text-white break-words">${esc(item.title)}</h2>
        <p class="text-xs text-gray-400">Платный материал${item.author ? ' · автор ' + esc(item.author) : ''}</p>
        ${item.description ? `<p class="text-sm text-gray-300 font-serif leading-relaxed break-words">${esc(item.description)}</p>` : ''}
        <div class="font-serif text-4xl font-bold text-gold pt-2">${num(item.price)} ${CUR}</div>
        <p data-bal class="text-xs text-gray-500">&nbsp;</p>
        <p data-err class="hidden text-xs text-red-300"></p>
        <button data-unlock class="w-full py-3 rounded-lg font-semibold" style="background:#c5a059;color:#0f0e0c">Открыть доступ за ${num(item.price)} ${CUR}</button>
        <a href="deposit.html" class="block text-xs text-gold underline">Пополнить баланс</a>
      </div>`;
    const err = mc.querySelector('[data-err]'), btn = mc.querySelector('[data-unlock]');
    if (tok()) api('auth/me').then(r => { const b = mc.querySelector('[data-bal]'); if (b) b.textContent = `Ваш баланс: ${num(r.user.balance || 0)} ${CUR}`; }).catch(() => {});
    btn.onclick = async () => {
      err.classList.add('hidden'); btn.disabled = true;
      try {
        const r = await api('pay/unlock/' + item.id, 'POST');
        refreshWallet(r.balance);
        if (window.fetchPresentationsFromDB) await fetchPresentationsFromDB();
        openModal(item.id);                       // теперь материал открывается целиком
      } catch (e) {
        btn.disabled = false;
        err.innerHTML = esc(e.message) + (e.data && e.data.needTopup ? ' <a href="deposit.html" class="underline">Пополнить баланс</a>' : '');
        err.classList.remove('hidden');
      }
    };
  }

  // значок цены на карточках
  const baseCards = window.renderPresentations;
  if (baseCards) window.renderPresentations = (items = presentations) => {
    baseCards(items);
    const grid = $('presentationsGrid');
    if (!grid) return;
    [...grid.children].forEach((card, i) => {
      const it = items[i], cover = card.querySelector('.relative');
      if (!it || !(it.price > 0) || !cover) return;
      cover.insertAdjacentHTML('beforeend', `<span class="absolute bottom-3 left-3 z-10 bg-black/80 text-gold border border-gold/40 text-[11px] font-semibold px-2 py-1 rounded">${it.locked ? '🔒' : '🔓'} ${num(it.price)} ${CUR}</span>`);
    });
  };

  const baseOpen = window.openModal;
  if (baseOpen) window.openModal = id => {
    if (readerOn) exitReader();
    baseOpen(id);
    const item = presentations.find(p => p.id === id || p._id === id);
    if (!item) return;
    current = item;
    postBox(); loadBar(item); renderAds($('adPost'), 'post');
    if (item.locked) showPaywall(item);
  };

  // ---------- режим чтения на весь экран: виден только крестик ----------
  let readerOn = false, hidden = [], native = false;
  const exitBtn = document.createElement('button');
  exitBtn.id = 'readerExit'; exitBtn.setAttribute('aria-label', 'Выйти из полноэкранного режима'); exitBtn.innerHTML = '<span style="font-size:20px">✕</span><span>Выйти</span>';
  document.body.append(exitBtn);

  function enterReader() {
    const modal = $('presentationModal'), box = $('modalContainerBox'), mc = $('modalContent');
    if (!modal || !box || readerOn) return;
    readerOn = true;
    const hide = el => { hidden.push([el, el.style.display]); el.style.display = 'none'; };
    [...box.children].forEach(c => {
      if (c === mc) return;
      if (c.contains(mc)) [...c.children].forEach(x => { if (x !== mc) hide(x); });
      else hide(c);
    });
    modal.classList.add('reader');
    modal.append(exitBtn);          // кнопка внутри окна — иначе в полном экране её не видно
    exitBtn.classList.add('on');
    document.body.style.overflow = 'hidden';
    native = false;
    try { modal.requestFullscreen && modal.requestFullscreen().then(() => { native = true; }).catch(() => {}); } catch { /* не поддерживается */ }
    setTimeout(() => window.dispatchEvent(new Event('resize')), 200);
  }
  function exitReader() {
    if (!readerOn) return;
    readerOn = false;
    hidden.forEach(([el, d]) => { el.style.display = d; });
    hidden = [];
    $('presentationModal')?.classList.remove('reader');
    exitBtn.classList.remove('on');
    document.body.append(exitBtn);
    document.body.style.overflow = '';
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    setTimeout(() => window.dispatchEvent(new Event('resize')), 200);
  }
  exitBtn.onclick = exitReader;
  window.toggleFullScreenModal = () => (readerOn ? exitReader() : enterReader());
  const baseClose = window.closeModal;
  if (baseClose) window.closeModal = () => { exitReader(); baseClose(); };
  document.addEventListener('fullscreenchange', () => { if (readerOn && native && !document.fullscreenElement) exitReader(); });
  document.addEventListener('keydown', e => {
    if (!readerOn) return;
    if (e.key === 'Escape') return exitReader();
    if (window.activeSlidesList && document.querySelector('#modalContent [onclick^="changeSlide"]')) {
      const i = window.currentSlideIndex, n = window.activeSlidesList.length;
      if (e.key === 'ArrowRight' && i < n - 1) changeSlide(1);
      if (e.key === 'ArrowLeft' && i > 0) changeSlide(-1);
    }
  });
  // в режиме чтения фото-слайды листаются касанием краёв экрана (и свайпом)
  $('modalContent')?.addEventListener('click', e => {
    if (!readerOn || !e.target.closest('img') || !window.activeSlidesList) return;
    const x = e.clientX / window.innerWidth;
    clearTimeout(window._edgeTimer);
    window._edgeTimer = setTimeout(() => {          // задержка нужна, чтобы двойной тап (зум) не перелистывал слайды
      const i = window.currentSlideIndex, n = window.activeSlidesList.length;
      if (x > 0.66 && i < n - 1) changeSlide(1); else if (x < 0.34 && i > 0) changeSlide(-1);
    }, 230);
  });

  document.addEventListener('DOMContentLoaded', mountHomeAd);
  if (document.readyState !== 'loading') mountHomeAd();
})();
