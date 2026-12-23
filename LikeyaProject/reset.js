// Восстановление пароля: код из 6 цифр приходит на почту, вводится в приложении
const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { sendMail, resetMail } = require('./mailer');

const CODE_MINUTES = 10, MAX_ATTEMPTS = 5, RESEND_MS = 60e3;

module.exports = (app, { User, sec, JWT_SECRET }) => {
  const schema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    hash: String,
    attempts: { type: Number, default: 0 },
    sentAt: Date,
    expiresAt: Date
  });
  schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });   // просроченные коды удаляет сама база
  const ResetCode = mongoose.model('ResetCode', schema);

  const hashOf = (userId, code) => crypto.createHash('sha256').update(`${JWT_SECRET}:reset:${userId}:${code}`).digest('hex');
  const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const findUser = async email => await User.findOne({ email }) || await User.findOne({ emailKey: sec.emailKey(email) });

  // 1) запрос кода. Ответ всегда одинаковый — нельзя узнать, есть ли такая почта в базе
  app.post('/api/auth/forgot', sec.limit('forgot', 6, 15 * 60e3), async (req, res) => {
    const ok = { ok: true, message: 'Если аккаунт с такой почтой есть, мы отправили на неё код из 6 цифр.' };
    try {
      const email = String(req.body.email || '').trim().toLowerCase();
      if (!EMAIL.test(email)) return res.status(400).json({ message: 'Введите настоящий e-mail' });
      const user = await findUser(email);
      if (!user || /@oauth\.local$/.test(user.email) || user.banned) return res.json(ok);
      const prev = await ResetCode.findOne({ user: user._id });
      if (prev && prev.sentAt && Date.now() - prev.sentAt < RESEND_MS) return res.json(ok);

      const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
      await ResetCode.findOneAndUpdate({ user: user._id },
        { hash: hashOf(user._id, code), attempts: 0, sentAt: new Date(), expiresAt: new Date(Date.now() + CODE_MINUTES * 60e3) },
        { upsert: true, new: true });
      try { await sendMail({ to: user.email, ...resetMail(code, CODE_MINUTES) }); }
      catch (e) { console.error('🔴 Письмо с кодом не отправлено:', e.message); await ResetCode.deleteOne({ user: user._id }); }
      res.json(ok);
    } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); }
  });

  // 2) проверка кода и установка нового пароля
  app.post('/api/auth/reset', sec.limit('reset', 12, 15 * 60e3), async (req, res) => {
    const bad = () => res.status(400).json({ message: 'Неверный или просроченный код' });
    try {
      const email = String(req.body.email || '').trim().toLowerCase();
      const code = String(req.body.code || '').replace(/\D/g, '');
      const password = String(req.body.password || '');
      if (!EMAIL.test(email) || code.length !== 6) return bad();
      if (password.length < 6) return res.status(400).json({ message: 'Пароль — не короче 6 символов' });
      const user = await findUser(email);
      if (!user) return bad();
      // счётчик попыток растёт атомарно: перебор кода невозможен
      const rc = await ResetCode.findOneAndUpdate({ user: user._id, expiresAt: { $gt: new Date() } }, { $inc: { attempts: 1 } }, { new: true });
      if (!rc) return bad();
      if (rc.attempts > MAX_ATTEMPTS) { await rc.deleteOne(); return bad(); }
      if (!same(rc.hash, hashOf(user._id, code))) return bad();

      user.password = await bcrypt.hash(password, 10);
      await user.save();
      await rc.deleteOne();
      await sec.Session.deleteMany({ user: user._id });   // на всякий случай выходим со всех устройств
      res.json({ ok: true });
    } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); }
  });
};
