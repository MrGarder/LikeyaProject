// Свой видеоплеер в стиле сайта. Подключается ко всем <video data-lkv>, в том числе появившимся позже.
(() => {
    const css = `
.lkv{position:relative;user-select:none;-webkit-tap-highlight-color:transparent;border:1px solid rgba(197,160,89,.35)}
.lkv video{cursor:pointer}
.lkv button{border:0;background:none;color:#f3ecda;cursor:pointer;padding:0;flex:none}
.lkv .big{position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:58px;height:58px;border-radius:50%;background:rgba(15,14,12,.7);border:1.5px solid #c5a059;color:#e6ca85;font-size:20px}
.lkv .bar{position:absolute;left:0;right:0;bottom:0;padding:18px 10px 6px;background:linear-gradient(transparent,rgba(10,9,7,.92));transition:opacity .25s;font:11px Montserrat,sans-serif;color:#d8ceb8}
.lkv .row2{display:flex;align-items:center;gap:6px}
.lkv .row2 button{min-width:30px;height:30px;font-size:13px}
.lkv .row2 span{flex:1;white-space:nowrap}
.lkv input{-webkit-appearance:none;appearance:none;display:block;width:100%;height:18px;margin:0;background:none;cursor:pointer}
.lkv input::-webkit-slider-runnable-track{height:3px;border-radius:3px;background:linear-gradient(90deg,#c5a059 var(--p,0%),rgba(255,255,255,.25) var(--p,0%))}
.lkv input::-webkit-slider-thumb{-webkit-appearance:none;width:12px;height:12px;margin-top:-4.5px;border-radius:50%;background:#e6ca85}
.lkv input::-moz-range-track{height:3px;background:rgba(255,255,255,.25)}
.lkv input::-moz-range-progress{height:3px;background:#c5a059}
.lkv input::-moz-range-thumb{width:12px;height:12px;border:0;background:#e6ca85}
.lkv.playing .big{display:none}
.lkv.idle .bar{opacity:0;pointer-events:none}
.lkv:fullscreen{width:100%!important;height:100%;display:flex;align-items:center;justify-content:center;border:0;border-radius:0}
.lkv:fullscreen video{width:100%!important;height:100%!important;max-height:100%!important;object-fit:contain}`;
    document.head.appendChild(document.createElement('style')).textContent = css;
    const time = s => isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00';

    function build(v) {
        if (v.dataset.ready) return;
        v.dataset.ready = 1; v.controls = false;
        const box = v.parentNode; box.classList.add('lkv');
        box.insertAdjacentHTML('beforeend', '<button type="button" class="big" aria-label="Смотреть"><i class="fa-solid fa-play"></i></button><div class="bar"><input type="range" min="0" max="1000" value="0" aria-label="Перемотка"><div class="row2"><button type="button" data-v="play" aria-label="Пуск или пауза"><i class="fa-solid fa-play"></i></button><span></span><button type="button" data-v="speed" aria-label="Скорость">1×</button><button type="button" data-v="mute" aria-label="Звук"><i class="fa-solid fa-volume-high"></i></button><button type="button" data-v="full" aria-label="На весь экран"><i class="fa-solid fa-expand"></i></button></div></div>');
        const range = box.querySelector('input'), label = box.querySelector('span'), playIcon = box.querySelector('[data-v=play] i');
        let hide, tap = 0;
        const wake = () => { clearTimeout(hide); box.classList.remove('idle'); if (!v.paused) hide = setTimeout(() => box.classList.add('idle'), 2500); };
        const toggle = () => v.paused ? v.play().catch(() => {}) : v.pause();
        const draw = () => {
            const p = v.duration ? v.currentTime / v.duration : 0;
            range.value = p * 1000; range.style.setProperty('--p', p * 100 + '%');
            label.textContent = `${time(v.currentTime)} / ${time(v.duration)}`;
        };
        const state = () => { box.classList.toggle('playing', !v.paused); playIcon.className = 'fa-solid fa-' + (v.paused ? 'play' : 'pause'); wake(); };
        ['timeupdate', 'loadedmetadata', 'durationchange'].forEach(t => v.addEventListener(t, draw));
        ['play', 'pause', 'ended'].forEach(t => v.addEventListener(t, state));
        range.addEventListener('input', () => { if (v.duration) v.currentTime = v.duration * range.value / 1000; draw(); wake(); });
        box.addEventListener('pointermove', wake);
        box.addEventListener('click', e => {
            e.stopPropagation();
            const b = e.target.closest('button'), act = b?.dataset.v;
            if (b?.classList.contains('big') || act === 'play') return toggle();
            if (act === 'speed') { v.playbackRate = { 1: 1.5, 1.5: 2, 2: 1 }[v.playbackRate] || 1; b.textContent = v.playbackRate + '×'; }
            if (act === 'mute') { v.muted = !v.muted; b.firstChild.className = 'fa-solid fa-volume-' + (v.muted ? 'xmark' : 'high'); }
            if (act === 'full') {
                if (document.fullscreenElement) document.exitFullscreen();
                else if (box.requestFullscreen) box.requestFullscreen();
                else v.webkitEnterFullscreen?.();   // iPhone разрешает только системный полный экран
            }
            if (e.target === v) {
                // одно нажатие: пауза или пуск; двойное по краю: перемотка на 10 секунд
                const now = Date.now(), r = v.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
                if (now - tap < 300 && (x < .35 || x > .65)) v.currentTime += x < .5 ? -10 : 10;
                toggle(); tap = now;
            }
            wake();
        });
        draw();
    }
    const scan = () => document.querySelectorAll('video[data-lkv]:not([data-ready])').forEach(build);
    new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
    scan();
})();
