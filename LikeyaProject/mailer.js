// Отправка писем от имени приложения. Работает через HTTPS-API (на бесплатном Render почтовые порты SMTP закрыты).
// Нужна одна из пар переменных: BREVO_API_KEY или RESEND_API_KEY, плюс MAIL_FROM_EMAIL (и по желанию MAIL_FROM_NAME).
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

async function post(url, headers, body) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000)
  });
  if (!r.ok) throw new Error(`${url} → ${r.status} ${(await r.text()).slice(0, 300)}`);
  return r.text().catch(() => '');
}

async function sendMail({ to, subject, text, html }) {
  const name = (process.env.MAIL_FROM_NAME || 'LikeyaProject').trim();
  const from = (process.env.MAIL_FROM_EMAIL || '').trim();
  const recipient = String(to || '').trim();
  if (!from) throw new Error('Не задан MAIL_FROM_EMAIL');
  if (!recipient) throw new Error('Не задан получатель письма');

  const brevoKey = (process.env.BREVO_API_KEY || '').trim();
  if (brevoKey) {
    console.log('[mail] Sending via Brevo API to:', recipient);
    const res = await post(
      'https://api.brevo.com/v3/smtp/email',
      { 'api-key': brevoKey, accept: 'application/json' },
      { sender: { name, email: from }, to: [{ email: recipient }], subject, htmlContent: html, textContent: text }
    );
    console.log('[mail] Brevo API ok:', res || 'empty');
    return res;
  }

  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    console.log('[mail] Sending via Resend API to:', recipient);
    const res = await post(
      'https://api.resend.com/emails',
      { Authorization: 'Bearer ' + resendKey },
      { from: `${name} <${from}>`, to: [recipient], subject, html, text }
    );
    console.log('[mail] Resend API ok:', res || 'empty');
    return res;
  }

  throw new Error('Почта не настроена: задайте BREVO_API_KEY (или RESEND_API_KEY) и MAIL_FROM_EMAIL');
}

// Письмо с кодом восстановления пароля
const resetMail = (code, minutes) => ({
  subject: `Код восстановления пароля: ${code}`,
  text: `Ваш код для восстановления пароля LikeyaProject: ${code}\nКод действует ${minutes} минут. Если вы не запрашивали восстановление, просто проигнорируйте это письмо.`,
  html: `<div style="background:#0f0e0c;padding:28px 12px;font-family:Arial,sans-serif">
  <div style="max-width:440px;margin:0 auto;background:#181613;border:1px solid #2a241c;border-radius:16px;padding:28px 24px;text-align:center;color:#d1d5db">
    <div style="font-family:Georgia,serif;font-size:22px;font-weight:bold;color:#c5a059;letter-spacing:1px">LikeyaProject</div>
    <div style="font-size:11px;letter-spacing:3px;color:#9ca3af;margin-top:2px">ЮРИДИЧЕСКАЯ БИБЛИОТЕКА</div>
    <p style="font-size:14px;margin:24px 0 12px">Ваш код для восстановления пароля:</p>
    <div style="font-size:36px;font-weight:bold;letter-spacing:10px;color:#e6ca85;background:#0f0e0c;border:1px solid #c5a05955;border-radius:12px;padding:14px 0">${esc(code)}</div>
    <p style="font-size:12px;color:#9ca3af;margin:20px 0 0">Код действует ${esc(minutes)} минут. Никому его не сообщайте.<br>Если вы не запрашивали восстановление — просто проигнорируйте это письмо.</p>
  </div></div>`
});

// Письмо с кодом для смены пароля из настроек аккаунта
const changeMail = (code, minutes) => {
  const m = resetMail(code, minutes);
  const fix = s => s.replace('Код восстановления пароля', 'Код для смены пароля').replace(/для восстановления пароля/g, 'для смены пароля').replace(/запрашивали восстановление/g, 'меняли пароль');
  return { subject: fix(m.subject), text: fix(m.text), html: fix(m.html) };
};

module.exports = { sendMail, resetMail, changeMail };
