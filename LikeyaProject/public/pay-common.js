// Общее для страниц пополнения и вывода
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const num = n => Number(n || 0).toLocaleString('ru-RU');
async function api(url, method = 'GET', body) {
  const r = await fetch('/api/' + url, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (localStorage.getItem('token') || '') }, body: body && JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.message || 'Ошибка ' + r.status);
  return d;
}
function flash(text, ok) {
  const m = $('msg');
  m.textContent = text;
  m.className = 'text-xs rounded-lg px-3 py-2 ' + (ok ? 'bg-green-500/10 text-green-300' : 'bg-red-500/10 text-red-300');
  m.scrollIntoView({ block: 'nearest' });
}
// фото уменьшается в браузере до 1000 px и сжимается в JPEG
const shrink = file => new Promise((ok, fail) => {
  const img = new Image(), url = URL.createObjectURL(file);
  img.onload = () => {
    const k = Math.min(1, 1000 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: img.width * k, height: img.height * k });
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    ok(c.toDataURL('image/jpeg', 0.75));
  };
  img.onerror = () => fail(new Error('Не удалось открыть фото'));
  img.src = url;
});
