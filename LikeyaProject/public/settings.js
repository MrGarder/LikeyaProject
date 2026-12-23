// Окно «Оформление»: фон сайта и музыка. Всё хранится в аккаунте и одинаково на всех устройствах.
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const tok = () => localStorage.getItem('token') || '';
  const LIB = 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?q=60&w=300';
  const BT = 'border:1px solid #2a241c;background:#0f0e0c;color:#e8dfcc;border-radius:10px;cursor:pointer;font-size:13px';
  const GOLD = 'border:0;background:#c5a059;color:#0f0e0c;font-weight:600;border-radius:10px;cursor:pointer;font-size:14px';

  // общий загрузчик файла настроек (фон или трек)
  window.lkUploadPref = async (kind, file, name) => {
    const fd = new FormData(); fd.append('kind', kind); fd.append('file', file, file.name || kind + '.jpg'); if (name) fd.append('name', name);
    const r = await fetch('/api/prefs/file', { method: 'POST', headers: { Authorization: 'Bearer ' + tok() }, body: fd });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.message || 'Не удалось загрузить файл');
    return d;
  };
  const refresh = async () => { const r = await fetch('/api/prefs', { headers: { Authorization: 'Bearer ' + tok() } }); if (r.ok) lkSetPrefs(await r.json()); };

  // плитки выбора фона (используются и в настройках чатов)
  window.lkBgTiles = (cur, { custom = true, extra = '' } = {}) => {
    const { css, names } = lkBgPresets, sel = (t) => cur && cur.type === 'preset' && cur.preset === t;
    const tile = (key) => `<button type="button" data-bgpick="${key}" style="position:relative;width:48px;height:48px;flex:none;border-radius:50%;overflow:hidden;border:2px solid ${sel(key) ? '#c5a059' : '#2a241c'};background:${key === 'library' ? `url('${LIB}') center/cover` : css[key]};cursor:pointer;padding:0" title="${names[key]}" aria-label="${names[key]}"><span style="color:#fff;font-size:16px;text-shadow:0 0 4px #000">${sel(key) ? '✓' : ''}</span></button>`;
    const isCustom = cur && cur.type === 'custom' && cur.file;
    return `<div style="display:flex;flex-wrap:wrap;gap:10px">${Object.keys(names).map(tile).join('')}${custom ? `<button type="button" data-bgup title="Своё фото" aria-label="Своё фото" style="position:relative;width:48px;height:48px;flex:none;border-radius:50%;overflow:hidden;border:2px ${isCustom ? 'solid #c5a059' : 'dashed #3a3226'};background:${isCustom ? `url('/api/prefs/file/${cur.file}') center/cover` : '#0f0e0c'};color:#e6ca85;cursor:pointer;padding:0;font-size:12px"><span style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,${isCustom ? '.45' : '0'});flex-direction:column;gap:2px"><i class="fa-solid fa-image"></i>${isCustom ? 'Заменить фото' : 'Своё фото'}</span></button>` : ''}${extra}</div>`;
  };

  window.lkOpenAppearance = () => {
    document.getElementById('lkAppear')?.remove();
    const wide = innerWidth >= 640, o = document.createElement('div');
    o.id = 'lkAppear';
    o.style.cssText = `position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.85);display:flex;justify-content:center;align-items:${wide ? 'center' : 'flex-end'};overscroll-behavior:contain`;
    o.innerHTML = `<div style="width:100%;max-width:38rem;max-height:${wide ? '90vh' : '94dvh'};overflow-y:auto;background:#181613;border:1px solid #2a241c;border-radius:${wide ? '16px' : '16px 16px 0 0'};padding:18px 16px calc(18px + env(safe-area-inset-bottom));color:#d1d5db;font-family:Montserrat,system-ui,sans-serif"><div data-body></div></div>`;
    document.body.append(o);
    const body = o.querySelector('[data-body]');
    let busy = '';
    const draw = () => {
      const p = window.lkPrefs || {}, m = p.music || { current: 'default', tracks: [] };
      const cur = m.current || 'default';
      const trackRow = (id, name, own) => `<div data-track="${esc(id)}" style="display:flex;align-items:center;gap:10px;padding:9px 10px;border:1px solid ${cur === id ? '#c5a059' : '#2a241c'};border-radius:10px;background:${cur === id ? 'rgba(197,160,89,.1)' : '#0f0e0c'};cursor:pointer;margin-bottom:6px"><i class="fa-solid ${cur === id ? 'fa-circle-check' : 'fa-music'}" style="color:#c5a059;width:18px;text-align:center"></i><span style="flex:1;min-width:0;font-size:14px;color:#f3ecda;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(name)}</span>${own ? `<button data-deltrack="${esc(id)}" aria-label="Удалить трек" style="${BT};width:34px;height:34px;color:#f87171;flex:none"><i class="fa-regular fa-trash-can"></i></button>` : ''}</div>`;
      body.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px"><b style="color:#c5a059;font-size:19px"><i class="fa-solid fa-palette" style="margin-right:8px"></i>Оформление</b><button data-x aria-label="Закрыть" style="${BT};width:40px;height:40px">✕</button></div>
        <p style="font-size:12px;color:#9ca3af;margin:0 0 14px">Настройки сохраняются в вашем аккаунте и одинаковы на всех устройствах.</p>
        <div style="font-size:13px;color:#e6ca85;font-weight:600;margin:0 0 8px">Фон сайта</div>
        ${lkBgTiles(p.bg)}
        ${p.bg && p.bg.type !== 'default' ? `<button data-bgreset style="${BT};margin-top:8px;padding:8px 12px">Вернуть стандартный фон</button>` : ''}
        <div style="font-size:13px;color:#e6ca85;font-weight:600;margin:20px 0 8px">Музыка</div>
        ${trackRow('default', 'Classical Piano — Law Theme', false)}${(m.tracks || []).map(t => trackRow(t.id, t.name, true)).join('')}
        <button data-addtrack style="${BT};width:100%;height:44px;margin-top:4px;border-style:dashed" ${busy === 'music' ? 'disabled' : ''}><i class="fa-solid fa-plus" style="margin-right:8px"></i>${busy === 'music' ? 'Загружаем…' : 'Добавить свою музыку'}</button>
        <input data-trackfile type="file" multiple accept="audio/*" style="display:none"><input data-bgfile type="file" accept="image/*" style="display:none">
        <p style="font-size:11px;color:#6b7280;margin:8px 0 0">Можно добавить до 8 треков (MP3, M4A, OGG, WAV, до 15 МБ каждый). Включать и ставить на паузу музыку можно в плеере внизу страницы.</p>
        <p data-err style="display:none;font-size:12px;color:#f87171;margin:12px 0 0"></p>
        <button data-x style="${GOLD};width:100%;height:46px;margin-top:16px">Готово</button>`;
    };
    draw();
    const err = t => { const e = body.querySelector('[data-err]'); if (e) { e.textContent = t; e.style.display = t ? 'block' : 'none'; } };
    const close = () => { o.remove(); document.removeEventListener('lkprefs', draw); document.removeEventListener('keydown', k); };
    const k = e => { if (e.key === 'Escape' && !document.body.dataset.lkCropping) close(); };
    document.addEventListener('keydown', k);
    document.addEventListener('lkprefs', draw);
    o.addEventListener('click', async e => {
      if (e.target === o || e.target.closest('[data-x]')) return close();
      try {
        const pick = e.target.closest('[data-bgpick]');
        if (pick) { await lkSavePrefs({ bg: { type: 'preset', preset: pick.dataset.bgpick } }); return; }
        if (e.target.closest('[data-bgreset]')) { await lkSavePrefs({ bg: { type: 'default' } }); return; }
        if (e.target.closest('[data-bgup]')) return body.querySelector('[data-bgfile]').click();
        if (e.target.closest('[data-addtrack]')) return body.querySelector('[data-trackfile]').click();
        const del = e.target.closest('[data-deltrack]');
        if (del) {
          e.stopPropagation();
          if (!confirm('Удалить этот трек?')) return;
          const r = await fetch('/api/prefs/music/' + del.dataset.deltrack, { method: 'DELETE', headers: { Authorization: 'Bearer ' + tok() } });
          const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.message || 'Не удалось удалить');
          lkSetPrefs(d); return;
        }
        const tr = e.target.closest('[data-track]');
        if (tr && tr.dataset.track !== ((window.lkPrefs.music || {}).current || 'default')) await lkSavePrefs({ musicCurrent: tr.dataset.track });
      } catch (ex) { err(ex.message); }
    });
    o.addEventListener('change', async e => {
      const f = e.target.files && e.target.files[0]; const files = Array.from(e.target.files && e.target.files); if (!f) return;
      const isBg = e.target.matches('[data-bgfile]'); e.target.value = '';
      try {
        err('');
        if (isBg) {
          const blob = await lkCrop(f, { aspect: 16 / 9, title: 'Фон сайта' }); if (!blob) return;
          const up = await lkLoad.wrap(() => lkUploadPref('bg', blob), { delay: 300, big: true });
          await lkSavePrefs({ bg: { type: 'custom', file: up.id } });
        } else {
          busy = 'music'; draw();
          let first;
          try { for (const a of files) { const up = await lkUploadPref('music', a, a.name); first = first || up.id; } }
          finally { await refresh(); if (first) await lkSavePrefs({ musicCurrent: first }); }
        }
      } catch (ex) { err(ex.message); }
      busy = ''; draw();
    });
  };
})();
