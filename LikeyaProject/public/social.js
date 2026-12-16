(() => {
  let stats = {}, notes = [];
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const stat = id => stats[id] || { likes: 0, comments: 0, liked: false };
  const byLikes = list => [...list].sort((a, b) => stat(b.id).likes - stat(a.id).likes);
  const api = async (url, method = 'GET', body) => {
    const headers = { 'Content-Type': 'application/json' };
    if (localStorage.getItem('token')) Object.assign(headers, authHeaders());
    const r = await fetch(`${API_URL}/social/${url}`, { method, headers, body: body && JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.message);
    return d;
  };
  // действие, требующее входа
  const act = async fn => {
    if (!window.currentUser) return openAuthModal('login');
    try { await fn(); } catch (e) { showInfoModal('Ошибка', e.message); }
  };
  const btn = 'px-3 py-1.5 rounded-lg border border-vintage-border hover:border-gold transition';
  const likeHtml = id => `<button data-like="${id}" aria-label="Лайк" class="${btn} ${stat(id).liked ? 'text-gold' : 'text-gray-400'}"><i class="${stat(id).liked ? 'fa-solid' : 'fa-regular'} fa-heart"></i> <span>${stat(id).likes}</span></button>`;

  async function refresh() {
    stats = await api('stats').catch(() => stats);
    document.querySelectorAll('[data-like]').forEach(b => b.outerHTML = likeHtml(b.dataset.like));
    document.querySelectorAll('[data-count]').forEach(e => e.textContent = stat(e.dataset.count).comments);
    renderPopularWidget();
  }

  // карточки: лайки, комментарии, ссылка на канал
  const cards = renderPresentations;
  window.renderPresentations = (items = presentations) => {
    cards(items);
    [...document.getElementById('presentationsGrid').children].forEach((card, i) => {
      const id = items[i]?.id;
      if (!id) return;
      const name = card.querySelector('[title^="Автор"]');
      if (name) { name.dataset.channel = id; name.classList.add('cursor-pointer', 'underline'); }
      card.insertAdjacentHTML('beforeend', `<div class="px-4 pb-3 flex items-center gap-2 text-xs">${likeHtml(id)}<button data-open="${id}" class="${btn} text-gray-400"><i class="fa-regular fa-comment"></i> <span data-count="${id}">${stat(id).comments}</span></button></div>`);
    });
  };

  // популярное = по лайкам
  const widget = renderPopularWidget;
  window.renderPopularWidget = () => {
    const saved = presentations;
    presentations = byLikes(saved);
    try { widget(); } finally { presentations = saved; }
  };
  const tabs = switchTab;
  window.switchTab = tab => { tabs(tab); if (tab === 'popular') renderPresentations(byLikes(presentations)); };

  // окно материала: автор, лайк, комментарии
  const panel = document.createElement('div');
  panel.className = 'border-t border-vintage-border pt-3 mt-3 text-xs space-y-2 overflow-y-auto shrink-0';
  panel.style.maxHeight = '35vh';
  async function showPanel(id) {
    const list = await api(`comments/${id}`).catch(() => []);
    const item = presentations.find(p => p.id === id);
    panel.dataset.id = id;
    panel.innerHTML = `<div class="flex items-center justify-between gap-2"><button data-channel="${id}" class="text-gold underline">${esc(item?.author || 'Автор')}</button>${likeHtml(id)}</div>
      ${list.map(c => `<div class="flex justify-between gap-3 bg-vintage-bg/60 rounded-lg p-2"><div class="min-w-0 break-words"><b class="text-gold">${esc(c.name)}</b><p class="text-gray-300 whitespace-pre-wrap">${esc(c.text)}</p></div>${c.canDelete ? `<button data-del="${c.id}" aria-label="Удалить комментарий" class="text-red-400 self-start"><i class="fa-solid fa-trash"></i></button>` : ''}</div>`).join('') || '<p class="text-gray-500">Комментариев пока нет. Напишите первым.</p>'}
      <div class="flex gap-2"><input maxlength="1000" placeholder="Ваш комментарий" class="flex-1 min-w-0 bg-vintage-bg border border-vintage-border rounded px-3 py-2 text-white"><button data-send class="bg-gold text-vintage-bg font-semibold px-4 rounded-lg">Отправить</button></div>`;
  }
  const open = openModal;
  window.openModal = id => {
    open(id);
    document.getElementById('modalContent').after(panel);
    panel.innerHTML = '';
    showPanel(id);
  };

  // канал автора и уведомления
  const box = document.createElement('div');
  box.className = 'fixed inset-0 z-40 bg-black/85 flex items-center justify-center p-4 hidden';
  document.body.append(box);
  const show = html => {
    box.innerHTML = `<div class="bg-vintage-card border border-vintage-border rounded-xl w-full max-w-lg max-h-[85vh] overflow-y-auto p-5 space-y-3 text-sm text-gray-300"><button data-close class="float-right text-gray-400">Закрыть</button>${html}</div>`;
    box.classList.remove('hidden');
  };
  const row = (id, title, extra) => `<button data-open="${id}" class="block w-full text-left ${btn}"><span class="text-gray-100">${esc(title)}</span><span class="block text-xs text-gray-500">${esc(extra)}</span></button>`;
  async function channel(presId) {
    try {
      const c = await api(`channel/${presId}`);
      const items = presentations.filter(p => c.items.includes(p.id));
      closeModal();
      show(`<h2 class="font-serif text-2xl font-bold text-gold">${esc(c.name)}</h2>
        <p class="text-xs text-gray-400">${esc(c.role)}. Подписчиков: ${c.subscribers}. Публикаций: ${items.length}</p>
        ${c.mine ? '' : `<button data-sub="${c.authorId}" data-pres="${presId}" class="bg-gold text-vintage-bg font-semibold px-4 py-2 rounded-lg text-xs">${c.subscribed ? 'Отписаться' : 'Подписаться'}</button>`}
        ${items.map(p => row(p.id, p.title, `${p.date || ''}, лайков: ${stat(p.id).likes}`)).join('')}`);
    } catch (e) { showInfoModal('Канал', e.message); }
  }

  const bell = document.createElement('button');
  bell.className = 'fixed right-4 bottom-24 z-30 bg-vintage-card border border-gold text-gold rounded-full min-w-[48px] h-12 px-3 hidden';
  bell.setAttribute('aria-label', 'Уведомления');
  document.body.append(bell);
  async function loadNotes() {
    bell.classList.toggle('hidden', !window.currentUser);
    notes = window.currentUser ? await api('notifications').catch(() => []) : [];
    const n = notes.filter(x => x.unread).length;
    bell.innerHTML = `<i class="fa-solid fa-bell"></i>${n ? ` <b>${n}</b>` : ''}`;
  }
  bell.onclick = async () => {
    await loadNotes();
    show(`<h2 class="font-serif text-xl font-bold text-gold">Уведомления</h2>${notes.map(x => row(x.presId, `${x.unread ? '● ' : ''}${x.title}`, `${x.author}, ${new Date(x.date).toLocaleDateString('ru-RU')}`)).join('') || '<p>Подпишитесь на автора, и его новые публикации появятся здесь.</p>'}`);
    await api('seen', 'POST').catch(() => {});
    loadNotes();
  };

  document.addEventListener('click', async e => {
    if (e.target === box || e.target.closest('[data-close]')) return box.classList.add('hidden');
    const t = e.target.closest('[data-like],[data-open],[data-channel],[data-send],[data-del],[data-sub]');
    if (!t) return;
    const d = t.dataset, id = panel.dataset.id;
    if (d.like) act(async () => { await api(`like/${d.like}`, 'POST'); await refresh(); });
    else if (d.channel) channel(d.channel);
    else if (d.open) {
      box.classList.add('hidden');
      if (!presentations.some(p => p.id === d.open)) await fetchPresentationsFromDB();
      openModal(d.open);
    } else if ('send' in d) act(async () => {
      const text = panel.querySelector('input').value.trim();
      if (!text) return;
      t.disabled = true;
      try { await api(`comments/${id}`, 'POST', { text }); await showPanel(id); await refresh(); } finally { t.disabled = false; }
    });
    else if (d.del) act(async () => { await api(`comment/${d.del}`, 'DELETE'); await showPanel(id); await refresh(); });
    else if (d.sub) act(async () => { await api(`subscribe/${d.sub}`, 'POST'); await channel(d.pres); loadNotes(); });
  });

  const userUI = window.renderUserUI;
  window.renderUserUI = u => { userUI(u); refresh(); loadNotes(); };
  setInterval(loadNotes, 60000);
})();
