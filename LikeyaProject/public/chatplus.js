// Видеосообщения-кружки и настройки чата (настройки хранятся на этом устройстве)
(() => {
    const $ = id => document.getElementById(id);
    const read = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
    const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* память недоступна */ } };
    const chatId = () => new URLSearchParams(location.search).get('chat');
    const el = (tag, css, text) => { const n = document.createElement(tag); n.style.cssText = css || ''; if (text) n.textContent = text; return n; };
    const gold = 'padding:10px 16px;border-radius:999px;border:0;cursor:pointer;font-weight:600;background:#c5a059;color:#15120d';
    const cover = () => { const c = el('div', 'position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.85);display:flex;flex-direction:column;gap:16px;align-items:center;justify-content:center;padding:16px'); document.body.append(c); return c; };

    window.lkPrefs = read('lkPrefs');
    window.lkName = id => read('lkNames')[id];
    const style = document.head.appendChild(el('style'));
    const apply = () => {
        const p = window.lkPrefs;
        style.textContent = `.mvid.circle{width:240px!important;height:240px;aspect-ratio:1!important;object-fit:cover;border-radius:50%;border:2px solid #c5a059}
.vwrap:has(.circle){width:240px;background:none;border-radius:50%}
.bub .tx{font-size:${+p.size || 15}px}
${p.color ? `.row.me .bub{background:${p.color}}` : ''}`;
    };
    apply();

    // кружок: камера, запись до 60 секунд, отправка или отмена
    async function circle() {
        if (!chatId()) return;
        if (!navigator.mediaDevices || !window.MediaRecorder) return alert('Ваш браузер не поддерживает запись видео');
        let stream;
        try { stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 } } }); }
        catch { return alert('Разрешите доступ к камере и микрофону в настройках браузера'); }
        const box = cover(), view = el('video', 'width:min(80vw,320px);aspect-ratio:1;object-fit:cover;border-radius:50%;border:3px solid #c5a059;transform:scaleX(-1)');
        view.muted = true; view.playsInline = true; view.srcObject = stream; view.play();
        const type = ['video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t));
        const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 900000 }), chunks = [], t0 = Date.now(), room = chatId();
        let send = false;
        const stop = ok => { send = ok; clearTimeout(limit); if (rec.state !== 'inactive') rec.stop(); };
        const limit = setTimeout(() => stop(true), 60000);
        rec.ondataavailable = e => e.data.size && chunks.push(e.data);
        rec.onstop = () => {
            stream.getTracks().forEach(t => t.stop()); box.remove();
            const dur = Math.round((Date.now() - t0) / 1000);
            if (send && dur >= 1 && room === chatId()) window.lkSendCircle(new File(chunks, `circle-${Date.now()}.${type.slice(6)}`, { type }), dur);
        };
        const ok = el('button', gold, 'Отправить'), no = el('button', gold + ';background:#3a1d1a;color:#ffb4a8', 'Отмена');
        ok.onclick = () => stop(true); no.onclick = () => stop(false);
        box.append(view, el('div', 'color:#b7ad99;font-size:13px', 'Идёт запись, до 60 секунд'), ok, no);
        rec.start(250);
    }
    const cam = el('button'); cam.className = 'cbtn'; cam.type = 'button'; cam.setAttribute('aria-label', 'Видеосообщение');
    cam.innerHTML = '<i class="fa-solid fa-video"></i>'; cam.onclick = circle;
    $('attach')?.after(cam);

    function settings() {
        const id = chatId(), back = cover(), p = window.lkPrefs, names = read('lkNames');
        const box = el('div', 'width:100%;max-width:400px;background:#181613;border:1px solid #3a3226;border-radius:18px;padding:18px;display:flex;flex-direction:column;gap:12px;color:#f3ecda');
        const row = (label, input) => { const r = el('label', 'display:flex;justify-content:space-between;align-items:center;gap:12px', label); r.append(input); box.append(r); return input; };
        const input = (type, value) => { const i = el('input', 'accent-color:#c5a059;min-width:0'); i.type = type; i.value = value; return i; };
        box.append(el('b', 'font-size:18px', 'Настройки чата'));
        const name = row('Название чата', input('text', names[id] || ''));
        name.style.cssText += ';flex:1;background:#0f0e0c;border:1px solid #2a241c;color:#fff;border-radius:10px;padding:8px;font-size:16px';
        name.placeholder = 'как было'; name.maxLength = 40;
        const size = input('range', 15); size.min = 13; size.max = 22; size.value = p.size || 15; row('Размер текста', size);
        const color = row('Цвет моих сообщений', input('color', p.color || '#3a2f17'));
        const enter = row('Отправлять по Enter', input('checkbox', '')); enter.checked = p.enter !== false;
        size.oninput = () => { p.size = size.value; apply(); };
        color.oninput = () => { p.color = color.value; apply(); };
        const done = el('button', gold, 'Сохранить');
        done.onclick = () => {
            p.enter = enter.checked; save('lkPrefs', p);
            if (name.value.trim()) names[id] = name.value.trim(); else delete names[id];
            save('lkNames', names); location.reload();
        };
        const reset = el('button', 'background:none;border:0;color:#b7ad99;cursor:pointer', 'Сбросить оформление');
        reset.onclick = () => { save('lkPrefs', {}); location.reload(); };
        box.append(done, reset); back.append(box);
        back.onclick = e => { if (e.target === back) { window.lkPrefs = read('lkPrefs'); apply(); back.remove(); } };
    }
    const gear = el('button', 'flex:none;width:40px;height:40px;border:0;background:none;color:#c5a059;cursor:pointer');
    gear.type = 'button'; gear.setAttribute('aria-label', 'Настройки чата'); gear.innerHTML = '<i class="fa-solid fa-sliders"></i>';
    gear.onclick = settings;
    $('hTitle').parentNode.parentNode.append(gear);

    // своё название в шапке чата
    const title = $('hTitle');
    new MutationObserver(() => { const n = window.lkName(chatId()); if (n && title.textContent !== n) title.textContent = n; })
        .observe(title, { childList: true });
})();
