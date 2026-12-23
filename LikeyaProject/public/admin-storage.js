// Панель управления: занятое место и резервная копия
(async () => {
  const headers = { Authorization: 'Bearer ' + (localStorage.getItem('token') || '') };
  const r = await fetch('/api/admin/storage', { headers });
  const panel = document.getElementById('panel');
  if (!r.ok || !panel) return;
  const { used, limit } = await r.json(), mb = n => Math.round(n / 1048576), pct = Math.min(100, Math.round(used / limit * 100));
  const box = document.createElement('div');
  box.className = 'bg-vintage-card border border-vintage-border rounded-xl p-4 mb-5 text-sm';
  box.innerHTML = `<div class="flex justify-between mb-2"><span>Место в базе</span><b class="text-gold">Свободно ${mb(Math.max(0, limit - used))} МБ</b></div>
    <div class="text-xs text-gray-400 mb-2">Занято ${mb(used)} из ${mb(limit)} МБ (${pct}%)${pct > 85 ? ' · место заканчивается!' : ''}</div>
    <div class="h-2 rounded-full bg-vintage-bg overflow-hidden"><div style="height:100%;width:${pct}%;background:${pct > 85 ? '#ef4444' : '#c5a059'}"></div></div>
    <button type="button" class="mt-3 border border-gold/40 text-gold px-4 py-2 rounded-lg text-xs">Скачать резервную копию</button>`;
  panel.prepend(box);

  // подробности видит только администратор (остальным сервер ответит отказом)
  const info = await fetch('/api/admin/system', { headers });
  if (info.ok) {
    const d = await info.json(), size = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' МБ' : Math.ceil(n / 1024) + ' КБ';
    const NAMES = { users: 'Пользователи', presentations: 'Публикации', playlists: 'Плейлисты', chatgroups: 'Группы', reports: 'Жалобы' };
    const more = document.createElement('div'); more.className = 'mt-3 space-y-3';
    const section = (title, rows) => {
      const s = document.createElement('div'), h = document.createElement('b'); h.className = 'text-gold'; h.textContent = title; s.append(h);
      rows.forEach(([a, b]) => {
        const r = document.createElement('div'), l = document.createElement('span'), v = document.createElement('span');
        r.className = 'flex justify-between gap-3 py-1 border-b border-vintage-border'; l.className = 'truncate text-gray-400'; v.className = 'whitespace-nowrap';
        l.textContent = a; v.textContent = b; r.append(l, v); s.append(r);
      });
      more.append(s);
    };
    section('Что занимает место', Object.entries(d.types).sort((a, b) => b[1].size - a[1].size).map(([t, x]) => [`${t} (${x.n})`, size(x.size)]));
    section('Самые большие файлы', d.top.map(f => [f.name, size(f.size)]));
    section('Сайт', [['Новых пользователей за 7 дней', d.newUsers],
      ...Object.entries(d.counts).map(([k, n]) => [NAMES[k] || k, n])]);
    section('Сервер', [['Работает без перезапуска', `${Math.floor(d.uptime / 3600)} ч ${Math.floor(d.uptime % 3600 / 60)} мин`], ['Память', size(d.memory)]]);
    box.append(more);
  }
  const b = box.querySelector('button');
  b.onclick = async () => {
    b.disabled = true; b.textContent = 'Готовим копию…';
    try {
      const res = await fetch('/api/admin/backup', { headers });
      if (!res.ok) throw new Error(res.status === 403 ? 'Только администратор' : 'Ошибка ' + res.status);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(await res.blob()); a.download = `likeya-${new Date().toISOString().slice(0, 10)}.gz`; a.click();
      b.textContent = 'Скачано';
    } catch (e) { b.textContent = e.message; }
    b.disabled = false;
  };
})();
