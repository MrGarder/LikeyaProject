// Окно жалобы: openReport({ type: 'post' | 'user' | 'message', id, title })
(() => {
  const REASONS = {
    post: [['spam', 'Спам или реклама'], ['copyright', 'Нарушение авторских прав'], ['abuse', 'Оскорбления или травля'], ['fake', 'Недостоверная информация'], ['adult', 'Неприемлемый контент (18+)'], ['scam', 'Мошенничество'], ['other', 'Другое']],
    user: [['spam', 'Спам или рассылка'], ['abuse', 'Оскорбления или травля'], ['impersonation', 'Выдаёт себя за другого человека'], ['scam', 'Мошенничество'], ['inappropriate', 'Неприемлемое имя или фото'], ['other', 'Другое']],
    message: [['spam', 'Спам или реклама'], ['abuse', 'Оскорбления или травля'], ['threat', 'Угрозы'], ['adult', 'Неприемлемый контент (18+)'], ['scam', 'Мошенничество'], ['other', 'Другое']]
  };
  const HEAD = { post: 'Пожаловаться на материал', user: 'Пожаловаться на аккаунт', message: 'Пожаловаться на сообщение' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

  window.openReport = ({ type, id, title }) => {
    if (!REASONS[type] || !id) return;
    document.getElementById('lkReport')?.remove();
    const wide = innerWidth >= 640;
    const o = document.createElement('div');
    o.id = 'lkReport';
    o.style.cssText = `position:fixed;inset:0;z-index:95;background:rgba(0,0,0,.82);display:flex;justify-content:center;align-items:${wide ? 'center' : 'flex-end'};overscroll-behavior:contain`;
    const field = 'width:100%;background:#0f0e0c;border:1px solid #2a241c;color:#e8dfcc;border-radius:10px;font-size:16px;padding:10px 12px;outline:none;font-family:inherit';
    o.innerHTML = `<div style="width:100%;max-width:28rem;max-height:${wide ? '88vh' : '92dvh'};overflow-y:auto;background:#181613;border:1px solid #2a241c;border-radius:${wide ? '16px' : '16px 16px 0 0'};padding:18px 16px calc(18px + env(safe-area-inset-bottom));color:#d1d5db;font-family:Montserrat,system-ui,sans-serif">
      <div data-form>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px"><b style="color:#c5a059;font-size:18px"><i class="fa-regular fa-flag" style="margin-right:8px"></i>${HEAD[type]}</b><button data-x aria-label="Закрыть" style="width:40px;height:40px;border-radius:10px;border:1px solid #2a241c;background:#0f0e0c;color:#e8dfcc;cursor:pointer">✕</button></div>
        ${title ? `<p style="font-size:12px;color:#9ca3af;margin:0 0 12px;word-break:break-word">«${esc(String(title).slice(0, 80))}»</p>` : ''}
        <p style="font-size:12px;color:#9ca3af;margin:0 0 10px">Выберите причину. Жалоба уйдёт модераторам, они её проверят. Автор не узнает, кто пожаловался.</p>
        <div style="display:flex;flex-direction:column;gap:6px">${REASONS[type].map(([k, t]) => `<label style="display:flex;align-items:center;gap:10px;padding:11px 12px;border:1px solid #2a241c;border-radius:10px;background:#0f0e0c;cursor:pointer;font-size:14px"><input type="radio" name="lkReason" value="${k}" style="width:18px;height:18px;accent-color:#c5a059">${t}</label>`).join('')}</div>
        <textarea data-d maxlength="500" rows="3" placeholder="Подробности (необязательно; для «Другое» обязательно)" style="${field};margin-top:10px;resize:vertical"></textarea>
        ${type === 'message' ? '<p style="font-size:11px;color:#6b7280;margin:8px 0 0">Вместе с жалобой модераторы увидят всю переписку этого чата, включая личные сообщения, чтобы разобраться, кто нарушил.</p>' : ''}
        <p data-err style="display:none;font-size:12px;color:#f87171;margin:10px 0 0"></p>
        <div style="display:flex;gap:8px;margin-top:14px"><button data-x style="flex:1;height:46px;border-radius:10px;border:1px solid #2a241c;background:transparent;color:#d1d5db;cursor:pointer">Отмена</button><button data-send style="flex:1;height:46px;border-radius:10px;border:0;background:#c5a059;color:#0f0e0c;font-weight:600;cursor:pointer">Отправить жалобу</button></div>
      </div>
      <div data-ok style="display:none;text-align:center;padding:14px 4px">
        <div style="font-size:44px;line-height:1">✅</div>
        <b style="display:block;color:#c5a059;font-size:18px;margin:10px 0 6px">Спасибо, жалоба отправлена</b>
        <p style="font-size:13px;color:#9ca3af;margin:0 0 16px">Модераторы проверят её как можно скорее. Если нарушение подтвердится, будут приняты меры.</p>
        <button data-x style="width:100%;height:46px;border-radius:10px;border:1px solid #c5a059;background:transparent;color:#c5a059;font-weight:600;cursor:pointer">Закрыть</button>
      </div></div>`;
    document.body.append(o);
    const close = () => { o.remove(); document.removeEventListener('keydown', esc2); };
    const esc2 = e => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', esc2);
    const err = o.querySelector('[data-err]'), send = o.querySelector('[data-send]');
    const show = t => { err.textContent = t; err.style.display = 'block'; };
    o.addEventListener('click', async e => {
      if (e.target === o || e.target.closest('[data-x]')) return close();
      if (!e.target.closest('[data-send]')) return;
      const reason = o.querySelector('input[name=lkReason]:checked')?.value, details = o.querySelector('[data-d]').value.trim();
      if (!reason) return show('Выберите причину жалобы');
      if (reason === 'other' && details.length < 5) return show('Коротко опишите, что не так');
      send.disabled = true; send.style.opacity = '.6'; err.style.display = 'none';
      try {
        const r = await fetch('/api/reports', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.getItem('token') || '') }, body: JSON.stringify({ type, id, reason, details }) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.message || 'Не удалось отправить жалобу');
        o.querySelector('[data-form]').style.display = 'none'; o.querySelector('[data-ok]').style.display = 'block';
      } catch (ex) { show(ex.message); send.disabled = false; send.style.opacity = '1'; }
    });
  };
})();
