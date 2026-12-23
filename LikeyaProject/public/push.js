// Включение уведомлений на этом устройстве
(() => {
  const token = () => localStorage.getItem('token') || '';
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const api = async (path, body) => {
    const r = await fetch('/api/push/' + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() }, body: body && JSON.stringify(body) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || 'Ошибка ' + r.status);
    return r.json();
  };
  const bytes = s => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

  async function subscribe() {
    await navigator.serviceWorker.register('/sw.js');
    const reg = await navigator.serviceWorker.ready;
    const { key } = await api('key');
    const sub = await reg.pushManager.getSubscription() || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) });
    await api('subscribe', sub.toJSON());
  }

  // вызывается по нажатию: браузер разрешает спрашивать только после действия человека
  window.lkEnablePush = async () => {
    if (!supported) return void alert('Этот браузер не умеет показывать уведомления. На iPhone сначала добавьте сайт на экран «Домой» и откройте его оттуда.');
    try {
      if (await Notification.requestPermission() !== 'granted') return void alert('Уведомления запрещены. Разрешите их в настройках браузера для этого сайта.');
      await subscribe();
      document.getElementById('lkPushAsk')?.remove();
    } catch (e) { alert('Не удалось включить уведомления: ' + e.message); }
  };

  if (!token() || !supported) return;
  if (Notification.permission === 'granted') return void subscribe().catch(() => {});
  if (Notification.permission !== 'default' || Date.now() - (+localStorage.getItem('lkPushLater') || 0) < 7 * 864e5) return;

  const bar = document.createElement('div');
  bar.id = 'lkPushAsk';
  bar.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:calc(10px + env(safe-area-inset-top));z-index:120;width:calc(100% - 20px);max-width:420px;display:flex;gap:10px;align-items:center;background:#181613;border:1px solid #c5a059;border-radius:14px;padding:10px 12px;color:#f3ecda;font-size:13px;box-shadow:0 10px 30px #000a';
  bar.innerHTML = '<span style="flex:1">🔔 Получать уведомления о сообщениях и ответах?</span><button data-on style="border:0;border-radius:999px;background:#c5a059;color:#15120d;font-weight:600;padding:8px 14px;cursor:pointer">Включить</button><button data-off aria-label="Позже" style="border:0;background:none;color:#a39a85;cursor:pointer;font-size:16px">✕</button>';
  bar.querySelector('[data-on]').onclick = window.lkEnablePush;
  bar.querySelector('[data-off]').onclick = () => { localStorage.setItem('lkPushLater', Date.now()); bar.remove(); };
  document.body.append(bar);
})();
