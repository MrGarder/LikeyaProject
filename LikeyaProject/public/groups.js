// Группы: кнопка создания и окно настроек группы (клик по названию)
(() => {
    const api = async (path, body) => {
        const headers = { Authorization: 'Bearer ' + (localStorage.getItem('token') || ''), 'Content-Type': 'application/json' };
        const r = await fetch('/api/chat/' + path, body ? { method: 'POST', headers, body: JSON.stringify(body) } : { headers });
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
        const g = await api('group/' + id), boss = g.owner === g.me, can = boss || g.admins.includes(g.me), box = sheet('Информация о группе');
        const act = async (a, body) => { await api(`group/${id}/${a}`, body || {}); go(a === 'leave' ? '' : id); };
        const face = (name, src, size) => {
            const a = el('span', `position:relative;flex:none;width:${size}px;height:${size}px;border-radius:50%;overflow:hidden;background:#3a2f17;color:#e6ca85;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:${size * .4}px`, (name || '?')[0].toUpperCase());
            if (src) { const i = el('img', 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover'); i.src = src; i.onerror = () => i.remove(); a.append(i); }
            return a;
        };
        const head = el('div', 'display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center');
        const photo = face(g.name, g.photo, 96);
        head.append(photo, el('b', 'font-size:20px', g.name), el('span', 'font-size:12px;color:#a39a85', 'Участников: ' + g.count));
        if (g.about && !can) head.append(el('div', 'font-size:14px;white-space:pre-wrap', g.about));
        box.append(head);
        if (can) {
            const file = el('input', 'display:none'); file.type = 'file'; file.accept = 'image/jpeg,image/png,image/webp';
            file.onchange = async () => {
                const fd = new FormData(); fd.append('files', file.files[0]);
                const r = await fetch(`/api/chat/group/${id}/photo`, { method: 'POST', headers: { Authorization: 'Bearer ' + localStorage.getItem('token') }, body: fd });
                if (r.ok) go(id); else alert((await r.json().catch(() => ({}))).message || 'Не удалось загрузить фото');
            };
            const name = el('input', field); name.value = g.name; name.maxLength = 60;
            const about = el('textarea', field); about.value = g.about; about.maxLength = 255; about.rows = 2; about.placeholder = 'Описание группы';
            box.append(file, btn('Сменить фото', () => file.click()), name, about, btn('Сохранить', async () => { await api(`group/${id}/about`, { about: about.value }); await act('rename', { title: name.value }); }));
        }
        g.members.forEach(m => {
            const row = el('div', 'display:flex;align-items:center;gap:10px'), boss2 = g.admins.includes(m.id);
            const info = el('div', 'flex:1;min-width:0');
            info.append(el('div', '', m.name), el('div', 'font-size:12px;color:#c5a059', m.id === g.owner ? 'создатель' : boss2 ? 'админ' : ''));
            row.append(face(m.name, '/api/social/avatar/' + m.id, 38), info);
            if (boss && m.id !== g.me) row.append(btn(boss2 ? '− админ' : '+ админ', () => act('admin', { user: m.id })));
            if (can && m.id !== g.me && m.id !== g.owner && (boss || !boss2)) row.append(btn('✕', () => confirm(`Убрать ${m.name}?`) && act('remove', { user: m.id }), true));
            box.append(row);
        });
        const find = el('input', field), found = el('div', 'display:flex;flex-direction:column;gap:6px');
        find.placeholder = 'Добавить участника: имя или @username';
        let t;
        find.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
            const users = find.value.trim() ? await api('find?q=' + encodeURIComponent(find.value.trim())).catch(() => []) : [];
            found.replaceChildren(...users.map(u => btn('Добавить: ' + u.name, () => act('add', { user: u.id }))));
        }, 300); };
        box.append(find, found, btn('Выйти из группы', () => confirm('Выйти из группы?') && act('leave'), true));
    }

    // изменение своего сообщения
    window.lkEdited = (id, text) => {
        const bub = document.querySelector(`[data-bub="${id}"]`), tx = bub?.querySelector('.tx');
        if (!tx || tx.textContent === text) return;
        tx.textContent = text;
        bub.querySelector('.tm').prepend('изменено · ');
    };
    window.lkEdit = (id, old) => {
        const box = sheet('Изменить сообщение'), area = el('textarea', field);
        area.value = old; area.maxLength = 1000; area.rows = 5;
        box.append(area, btn('Сохранить', async () => {
            const d = await api(`message/${id}/edit`, { text: area.value });
            window.lkEdited(id, d.text); box.parentNode.remove();
        }));
        area.focus();
    };
    document.getElementById('hTitle').parentNode.addEventListener('click', () => {
        const id = new URLSearchParams(location.search).get('chat');
        if (id && document.getElementById('hSub').textContent.startsWith('Участников')) settings(id).catch(e => alert(e.message));
    });
})();
