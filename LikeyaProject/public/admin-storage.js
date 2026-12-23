// Панель управления: занятое место и резервная копия
(async () => {
  const headers = { Authorization: 'Bearer ' + (localStorage.getItem('token') || '') };
  const r = await fetch('/api/admin/storage', { headers });
  const panel = document.getElementById('panel');
  if (!r.ok || !panel) return;
  const { used, limit } = await r.json(), mb = n => Math.round(n / 1048576), pct = Math.min(100, Math.round(used / limit * 100));
  const box = document.createElement('div');
  box.className = 'bg-vintage-card border border-vintage-border rounded-xl p-4 mb-5 text-sm';
  box.innerHTML = `<div class="flex justify-between mb-2"><span>Место в базе</span><b class="text-gold">${mb(used)} из ${mb(limit)} МБ</b></div>
    <div class="h-2 rounded-full bg-vintage-bg overflow-hidden"><div style="height:100%;width:${pct}%;background:${pct > 85 ? '#ef4444' : '#c5a059'}"></div></div>
    <button type="button" class="mt-3 border border-gold/40 text-gold px-4 py-2 rounded-lg text-xs">Скачать резервную копию</button>`;
  panel.prepend(box);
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
