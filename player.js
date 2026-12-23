// Фоновая музыка: плеер есть на каждой странице, позиция и громкость запоминаются, при переходе музыка продолжается с того же места
(() => {
  const SRC = 'https://cdn.pixabay.com/download/audio/2022/05/27/audio_1808fbf07a.mp3?filename=piano-moment-114478.mp3';   // можно заменить на свой файл, например '/music.mp3'
  const KEY = 'lkAudio';
  // дорожки: стандартная и свои (добавляются в «Оформлении», хранятся в аккаунте)
  const DEFAULT = { id: 'default', name: 'Classical Piano — Law Theme', url: SRC };
  const prefs = () => { try { return (JSON.parse(localStorage.getItem('lkPrefs')) || {}).music || {}; } catch { return {}; } };
  const tracks = () => [DEFAULT, ...(prefs().tracks || [])];
  const curTrack = () => tracks().find(t => t.id === prefs().current) || DEFAULT;
  let loaded = curTrack();
  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
  const saved = read();

  const audio = new Audio();
  audio.loop = tracks().length < 2; audio.preload = 'auto'; audio.src = loaded.url;
  audio.volume = typeof saved.vol === 'number' ? Math.min(1, Math.max(0, saved.vol)) : 0.7;
  let want = !!saved.playing;                       // человек включил музыку и не выключал

  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ t: audio.currentTime || 0, playing: want, vol: audio.volume, at: Date.now(), trk: loaded.id })); } catch { /* нельзя */ } };

  // продолжаем с того места, где музыка остановилась на прошлой странице
  const startAt = saved.trk && saved.trk !== loaded.id ? 0 : (saved.t || 0) + (saved.playing ? Math.min((Date.now() - (saved.at || 0)) / 1000, 15) : 0);
  audio.addEventListener('loadedmetadata', () => {
    if (startAt > 0 && audio.duration) { try { audio.currentTime = startAt % audio.duration; } catch { /* ещё рано */ } }
    ui();
  }, { once: true });

  // браузеры запрещают звук без нажатия — тогда музыка включится при первом касании страницы
  let armed = false;
  const arm = () => {
    if (armed) return; armed = true;
    const go = e => {
      if (e.target.closest && e.target.closest('#lkPlayer')) return;
      armed = false;
      ['pointerdown', 'keydown', 'touchend'].forEach(n => document.removeEventListener(n, go, true));
      if (want) audio.play().catch(arm);
    };
    ['pointerdown', 'keydown', 'touchend'].forEach(n => document.addEventListener(n, go, true));
  };
  const tryPlay = () => audio.play().catch(arm);

  const $ = id => document.getElementById(id);
  const fmt = t => { t = Math.floor(t || 0); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
  function ui() {
    const icon = $('playIcon'); if (!icon) return;
    icon.className = audio.paused ? 'fa-solid fa-play ml-0.5' : 'fa-solid fa-pause';
    if (audio.duration) {
      $('audioProgress').style.width = (audio.currentTime / audio.duration * 100) + '%';
      $('durationTime').textContent = fmt(audio.duration);
    }
    $('currentTime').textContent = fmt(audio.currentTime);
  }
  audio.addEventListener('ended', () => { want = true; step(1); });
  ['play', 'pause', 'timeupdate', 'durationchange'].forEach(n => audio.addEventListener(n, ui));

  function labels() {
    const n = $('lkTrackName'); if (n) n.textContent = loaded.name;
    const multi = tracks().length > 1;
    audio.loop = !multi;
    ['lkPrev', 'lkNext'].forEach(id => { const b = $(id); if (b) { b.classList.toggle('hidden', !multi); b.classList.toggle('inline-flex', multi); } });
  }
  function load(t) {
    if (!t || t.id === loaded.id) { labels(); return; }
    loaded = t; audio.src = t.url; audio.load();
    audio.addEventListener('loadedmetadata', ui, { once: true });
    labels(); save();
    if (want) tryPlay();
  }
  function step(d) {
    const list = tracks(), i = list.findIndex(t => t.id === loaded.id), nx = list[(i + d + list.length) % list.length];
    if (window.lkSavePrefs) window.lkSavePrefs({ musicCurrent: nx.id }).catch(() => load(nx)); else load(nx);
  }
  // настройки изменились (на этой или на другой вкладке/после загрузки с сервера)
  document.addEventListener('lkprefs', () => { const cur = curTrack(); if (cur.id !== loaded.id) load(cur); else labels(); });
  window.lkMusic = { reload: () => load(curTrack()) };

  function toggle() {
    want = audio.paused;
    if (want) tryPlay(); else audio.pause();
    save();
  }
  function build() {
    if ($('lkPlayer')) return;
    const f = document.createElement('footer');
    f.id = 'lkPlayer';
    f.className = 'fixed bottom-0 left-0 right-0 bg-vintage-sidebar border-t border-vintage-border px-4 py-2.5 z-[60] flex items-center justify-between shadow-2xl text-xs';
    f.style.paddingBottom = 'calc(.625rem + env(safe-area-inset-bottom))';
    f.innerHTML = `
      <div class="flex items-center space-x-3 w-1/2 sm:w-1/4 min-w-[140px]">
        <button type="button" id="lkPlay" aria-label="Играть или пауза" class="w-8 h-8 rounded-full border border-gold/40 flex items-center justify-center text-gold hover:bg-gold/10 transition shrink-0"><i id="playIcon" class="fa-solid fa-play ml-0.5"></i></button>
        <button type="button" id="lkPrev" aria-label="Предыдущий трек" class="hidden sm:inline-flex w-7 h-7 rounded-full text-gold/80 hover:text-gold items-center justify-center shrink-0"><i class="fa-solid fa-backward-step text-xs"></i></button><button type="button" id="lkNext" aria-label="Следующий трек" class="hidden w-7 h-7 rounded-full text-gold/80 hover:text-gold items-center justify-center shrink-0"><i class="fa-solid fa-forward-step text-xs"></i></button>
        <div class="truncate">
          <div id="lkTrackName" class="text-gray-200 font-medium truncate text-[11px] sm:text-xs"></div>
          <div class="text-gray-500 text-[9px] sm:text-[10px] truncate">Атмосфера библиотеки LikeyaProject</div>
        </div>
      </div>
      <div class="flex-1 max-w-xl mx-2 sm:mx-4 flex items-center space-x-2 sm:space-x-3">
        <span id="currentTime" class="text-[9px] sm:text-[10px] text-gray-500 font-mono">0:00</span>
        <div id="lkSeek" class="flex-1 bg-vintage-card h-3 rounded-full cursor-pointer relative border border-vintage-border overflow-hidden"><div id="audioProgress" class="bg-gold h-full w-0 rounded-full"></div></div>
        <span id="durationTime" class="text-[9px] sm:text-[10px] text-gray-500 font-mono">0:00</span>
      </div>
      <div class="hidden sm:flex items-center justify-end space-x-2 w-1/4 text-gray-400">
        <i class="fa-solid fa-volume-high text-xs"></i>
        <input id="lkVol" type="range" min="0" max="1" step="0.05" value="${audio.volume}" aria-label="Громкость" class="w-20 accent-gold h-1">
      </div>`;
    document.body.append(f);
    if (!/(^\/$|index\.html$)/.test(location.pathname)) document.body.style.paddingBottom = 'calc(3.75rem + env(safe-area-inset-bottom))';
    $('lkPlay').onclick = toggle;
    $('lkPrev').onclick = () => step(-1); $('lkNext').onclick = () => step(1);
    labels();
    $('lkSeek').onclick = e => {
      if (!audio.duration) return;
      const r = e.currentTarget.getBoundingClientRect();
      audio.currentTime = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * audio.duration; save(); ui();
    };
    $('lkVol').oninput = e => { audio.volume = +e.target.value; save(); };
    ui();
    if (want) tryPlay();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();

  setInterval(() => { if (!audio.paused) save(); }, 1000);
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });

  // совместимость со старым кодом страниц
  window.setupAudio = () => {};
  window.toggleAudio = toggle;
  window.setVolume = v => { audio.volume = +v; save(); };
  window.seekAudio = () => {};
})();
