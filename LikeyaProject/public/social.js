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

  // окно материала: комментарии скрыты и открываются сбоку (на телефоне снизу)
  const content = document.getElementById('modalContent');
  const wrap = document.createElement('div');
  wrap.className = 'flex-1 min-h-0 flex flex-col md:flex-row';
  content.before(wrap); wrap.append(content); content.classList.add('min-h-0', 'min-w-0');
  const panel = document.createElement('div');
  panel.className = 'hidden shrink-0 overflow-y-auto p-3 text-xs space-y-2 border-t md:border-t-0 md:border-l border-vintage-border h-[45%] md:h-auto md:w-80';
  wrap.append(panel);
  const toggle = document.createElement('button');
  toggle.className = 'shrink-0 border-t border-vintage-border py-2 text-xs text-gold';
  toggle.innerHTML = '<i class="fa-regular fa-comments"></i> Комментарии';
  toggle.onclick = () => panel.classList.toggle('hidden');
  wrap.after(toggle);
  let replyTo = null;
  async function showPanel(id) {
    const list = await api(`comments/${id}`).catch(() => []);
    if (panel.dataset.id !== id) return;
    const item = presentations.find(p => p.id === id);
    replyTo = null;
    const one = c => `<div class="bg-vintage-bg/60 rounded-lg p-2 break-words ${c.parent ? 'ml-5' : ''}"><button data-user="${c.userId}" class="text-gold font-bold">${esc(c.name)}</button>
      <p class="text-gray-300 whitespace-pre-wrap">${c.replyName ? `<span class="text-gray-500">@${esc(c.replyName)} </span>` : ''}${esc(c.text)}</p>
      <button data-reply="${c.id}" data-name="${esc(c.name)}" class="text-gray-500">Ответить</button>${c.canDelete ? ` <button data-del="${c.id}" class="text-red-400 ml-3">Удалить</button>` : ''}</div>`;
    const tree = list.filter(c => !c.parent).map(c => one(c) + list.filter(r => r.parent === c.id).map(one).join('')).join('');
    panel.innerHTML = `<div class="flex items-center justify-between gap-2"><button data-channel="${id}" class="text-gold underline">${esc(item?.author || 'Автор')}</button>${likeHtml(id)}</div>
      ${tree || '<p class="text-gray-500">Комментариев пока нет.</p>'}
      <div class="flex gap-2"><input maxlength="1000" placeholder="Ваш комментарий" class="flex-1 min-w-0 bg-vintage-bg border border-vintage-border rounded px-3 py-2 text-white"><button data-send class="bg-gold text-vintage-bg font-semibold px-3 rounded-lg"><i class="fa-solid fa-paper-plane"></i></button></div>`;
  }
  const open = openModal;
  window.openModal = id => {
    open(id);
    panel.dataset.id = id;
    panel.innerHTML = '';
    panel.classList.add('hidden');
    showPanel(id);
  };

  // быстрые слайды: соседние загружаются заранее
  const viewer = renderSlideViewer;
  window.renderSlideViewer = () => {
    viewer();
    const s = window.activeSlidesList, i = window.currentSlideIndex;
    [s[i + 1], s[i + 2], s[i - 1]].filter(Boolean).forEach(src => new Image().src = src);
  };

  // сжимаем картинки перед загрузкой
  async function shrink(file) {
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) return file;
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k });
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(img, 0, 0, c.width, c.height);
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    return b && b.size < file.size ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  }
  const save = savePresentationToDB;
  window.savePresentationToDB = async fd => {
    if (fd.get('type') === 'IMAGES') {
      const files = fd.getAll('files');
      fd.delete('files');
      for (const f of files) fd.append('files', await shrink(f).catch(() => f));
    }
    return save(fd);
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
  const person = u => `<button data-user="${u.id}" class="${btn} mr-1">${esc(u.name)}</button>`;
  const section = (title, html) => `<h3 class="text-gold pt-2">${title}</h3>${html || '<p class="text-gray-500">Пока пусто</p>'}`;
  async function profile(userId) {
    try {
      const u = await api(`user/${userId}`);
      closeModal();
      const posts = list => list.map(p => row(p.id, p.title, `лайков: ${stat(p.id).likes}`)).join('');
      show(`<h2 class="font-serif text-2xl font-bold text-gold">${esc(u.name)}</h2>
        <p class="text-xs text-gray-400">${esc(u.role)}. Подписчиков: ${u.followers.length}. Подписок: ${u.following.length}. Получено лайков: ${u.likes}</p>
        ${u.mine ? '' : `<button data-sub="${u.id}" class="bg-gold text-vintage-bg font-semibold px-4 py-2 rounded-lg text-xs">${u.subscribed ? 'Отписаться' : 'Подписаться'}</button>`}
        ${section('Публикации', posts(u.posts))}${section('Подписчики', u.followers.map(person).join(''))}${section('Подписки', u.following.map(person).join(''))}
        ${u.liked ? section('Мне понравилось', posts(u.liked)) : ''}`);
    } catch (e) { showInfoModal('Профиль', e.message); }
  }
  const channel = presId => api(`author/${presId}`).then(a => profile(a.id)).catch(e => showInfoModal('Профиль', e.message));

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
    const t = e.target.closest('[data-like],[data-open],[data-channel],[data-send],[data-del],[data-sub],[data-user],[data-reply]');
    if (!t) return;
    const d = t.dataset, id = panel.dataset.id;
    if (d.like) act(async () => { await api(`like/${d.like}`, 'POST'); await refresh(); });
    else if (d.channel) channel(d.channel);
    else if (d.user) profile(d.user);
    else if (d.reply) {
      replyTo = d.reply;
      const input = panel.querySelector('input');
      input.placeholder = `Ответ для ${d.name}`; input.focus();
    }
    else if (d.open) {
      box.classList.add('hidden');
      if (!presentations.some(p => p.id === d.open)) await fetchPresentationsFromDB();
      openModal(d.open);
    } else if ('send' in d) act(async () => {
      const text = panel.querySelector('input').value.trim();
      if (!text) return;
      t.disabled = true;
      try { await api(`comments/${id}`, 'POST', { text, replyTo }); await showPanel(id); await refresh(); } finally { t.disabled = false; }
    });
    else if (d.del) act(async () => { await api(`comment/${d.del}`, 'DELETE'); await showPanel(id); await refresh(); });
    else if (d.sub) act(async () => { await api(`subscribe/${d.sub}`, 'POST'); await profile(d.sub); loadNotes(); });
  });

  const userUI = window.renderUserUI;
  window.renderUserUI = u => { userUI(u); refresh(); loadNotes(); };
  setInterval(loadNotes, 60000);
  const q = new URLSearchParams(location.search);
  if (q.get('user')) profile(q.get('user'));
  if (q.get('post')) fetchPresentationsFromDB().then(() => openModal(q.get('post')));
})();
