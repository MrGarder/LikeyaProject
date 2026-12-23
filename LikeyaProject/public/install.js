// Предложение установить приложение (показывается только в браузере, не в уже установленном приложении)
(() => {
  // Если появится настоящий APK-файл, положите его в папку public и впишите путь, например '/likeya.apk'
  const APK_URL = '';

  const KEY = 'installPromptHiddenAt', WEEK = 7 * 864e5;
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (standalone) return;
  if (Date.now() - (+localStorage.getItem(KEY) || 0) < WEEK) return;

  const ua = navigator.userAgent;
  const isIOS = /iphone|ipad|ipod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /android/i.test(ua);
  let deferred = null, bar = null;

  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; });
  window.addEventListener('appinstalled', () => { localStorage.setItem(KEY, Date.now() + 3650 * 864e5); hide(); });

  const hide = (remember) => {
    if (remember) localStorage.setItem(KEY, Date.now());
    if (!bar) return;
    bar.style.transform = 'translateY(140%)'; bar.style.opacity = '0';
    setTimeout(() => bar && bar.remove(), 400);
    bar = null;
  };

  function show() {
    if (bar || document.getElementById('banScreen')) return;
    let how = '', action = '';
    if (deferred) {
      how = 'Откроется как обычное приложение — с иконкой на экране и без адресной строки.';
      action = '<button data-inst class="flex-1 bg-gold text-vintage-bg font-semibold py-2.5 rounded-lg text-sm">Установить</button>';
    } else if (isIOS) {
      how = 'Нажмите «Поделиться» <span style="font-size:15px">⬆️</span> внизу экрана и выберите «На экран “Домой”».';
    } else if (isAndroid || /mobile/i.test(ua)) {
      how = 'Откройте меню браузера (⋮) и выберите «Установить приложение» или «Добавить на главный экран».';
    } else return; // на компьютере без поддержки установки ничего не показываем
    if (APK_URL && isAndroid) action += `<a href="${APK_URL}" download class="flex-1 text-center border border-gold/50 text-gold py-2.5 rounded-lg text-sm">Скачать APK</a>`;

    bar = document.createElement('div');
    bar.className = 'fixed z-40 left-3 right-3 bottom-3 sm:left-auto sm:right-4 sm:bottom-4 sm:w-96 bg-vintage-card border border-gold/40 rounded-xl p-4 shadow-2xl';
    bar.style.cssText = 'transform:translateY(140%);opacity:0;transition:transform .45s ease,opacity .45s ease';
    bar.innerHTML = `<div class="flex items-start gap-3">
        <img src="/icons/icon-192.png" alt="" class="w-12 h-12 rounded-xl shrink-0">
        <div class="min-w-0 flex-1">
          <div class="font-serif text-lg font-bold text-gold leading-tight">Скачайте приложение</div>
          <p class="text-xs text-gray-300 mt-1">${how}</p>
        </div>
        <button data-later aria-label="Закрыть" class="text-gray-500 hover:text-gray-300 px-1 text-lg leading-none">✕</button>
      </div>
      <div class="flex gap-2 mt-3">${action}<button data-later class="${action ? '' : 'flex-1 '}px-4 py-2.5 rounded-lg border border-vintage-border text-gray-300 text-sm">Не сейчас</button></div>`;
    document.body.append(bar);
    requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.transform = 'none'; bar.style.opacity = '1'; }));

    bar.addEventListener('click', async e => {
      if (e.target.closest('[data-later]')) return hide(true);
      if (e.target.closest('[data-inst]') && deferred) {
        deferred.prompt();
        const { outcome } = await deferred.userChoice.catch(() => ({}));
        deferred = null;
        hide(outcome !== 'accepted');
      }
    });
  }

  window.addEventListener('load', () => setTimeout(show, 3500));
})();
