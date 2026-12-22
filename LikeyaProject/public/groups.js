// Группы: кнопка создания и окно настроек группы (клик по названию)
(() => {
    const api = async (path, body) => {
        const r = await fetch('/api/chat/' + path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.message || 'Не получилось, попробуйте ещё раз');
        return d;
    };
    const el = (tag, css, text) => { const n = document.createElement(tag); n.style.cssText = css || ''; if (text) n.textContent = text; return n; };
    const field = 'width:100%;background:#0f0e0c;border:1px solid #2a241c;color:#fff;border-radius:12px;padding:11px 14px;font-size:16px';
    const btn = (text, fn, danger) => {
        const b = el('button', `padding:10px 16px;border-radius:999px;border:0;cursor:pointer;font-weight:600;background:${danger ? '#3a1d1a' : '#c5a059'};color:${danger ? '#ffb4a8' : '#15120d'}`, text);
        b.onclick = () => Promise.resolve(fn()).catch(e => alert(e.message));
        return b;
    };
    function sheet(title) {
        const back = el('div', 'position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;padding:16px');
        const box = el('div', 'width:100%;max-width:420px;max-height:85dvh;overflow-y:auto;background:#181613;border:1px solid #3a3226;border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:10px;color:#f3ecda');
        box.append(el('b', 'font-size:18px', title));
        back.append(box); back.onclick = e => e.target === back && back.remove();
        document.body.append(back);
        return box;
    }
    const go = id => location.href = 'chats.html' + (id ? '?chat=' + id : '');

    const make = btn('+ Новая группа', () => {
        const box = sheet('Новая группа'), name = el('input', field);
        name.placeholder = 'Название группы'; name.maxLength = 60;
        box.append(name, btn('Создать группу', async () => go((await api('group', { title: name.value })).id)));
        name.focus();
    });
    make.style.margin = '0 12px 8px';
    document.getElementById('listBox').before(make);

    async function settings(id) {
        const g = await api('group/' + id), boss = g.owner === g.me, box = sheet('Настройки группы');
        const act = async (a, body) => { await api(`group/${id}/${a}`, body || {}); go(a === 'leave' ? '' : id); };
        if (boss) {
            const name = el('input', field); name.value = g.name; name.maxLength = 60;
            box.append(name, btn('Сохранить название', () => act('rename', { title: name.value })));
        } else box.append(el('div', '', g.name));
        g.members.forEach(m => {
            const row = el('div', 'display:flex;justify-content:space-between;align-items:center;gap:8px');
            row.append(el('span', '', m.name + (m.id === g.owner ? ' (создатель)' : '')));
            if (boss && m.id !== g.me) row.append(btn('Убрать', () => act('remove', { user: m.id }), true));
            box.append(row);
        });
        const find = el('input', field), found = el('div', 'display:flex;flex-direction:column;gap:6px');
        find.placeholder = 'Добавить друга: имя или @username';
        let t;
        find.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
            const d = find.value.trim() ? await api('find?q=' + encodeURIComponent(find.value.trim())).catch(() => []) : [];
            const users = Array.isArray(d) ? d : d.users || [];
            found.replaceChildren(...users.map(u => btn('Добавить: ' + u.name, () => act('add', { user: u.id }))));
        }, 300); };
        box.append(find, found, btn('Выйти из группы', () => confirm('Выйти из группы?') && act('leave'), true));
    }
    document.getElementById('hTitle').parentNode.addEventListener('click', () => {
        const id = new URLSearchParams(location.search).get('chat');
        if (id && document.getElementById('hSub').textContent.startsWith('Участников')) settings(id).catch(e => alert(e.message));
    });
})();
