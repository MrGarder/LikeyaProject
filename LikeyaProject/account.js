// Аккаунт: смена имени и username (не чаще раза в 7 дней) и смена пароля (по коду из письма или по старому паролю)
const crypto = require('crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { sendMail, changeMail } = require('./mailer');

const WAIT = 7 * 864e5, CODE_MINUTES = 10, MAX_ATTEMPTS = 5, RESEND_MS = 60e3;
const USERNAME = /^[a-z][a-z0-9_]{2,19}$/;
const RESERVED = new Set(['admin', 'administrator', 'moderator', 'support', 'system', 'root', 'likeya', 'likeyaproject', 'help', 'staff', 'owner']);

module.exports = (app, { auth, User, sec, clean, JWT_SECRET }) => {
  const schema = new mongoose.Schema({
    user: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true },
    hash: String, attempts: { type: Number, default: 0 }, sentAt: Date, expiresAt: Date
  });
  schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  const PwdCode = mongoose.model('PwdChangeCode', schema);

  const run = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); } };
  const hashOf = (id, code) => crypto.createHash('sha256').update(`${JWT_SECRET}:pwdchange:${id}:${code}`).digest('hex');
  const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
  const realEmail = u => !/@oauth\.local$/.test(u.email);
  const mask = e => e.replace(/^(.).*(@.*)$/, (_, a, d) => a + '•••' + d);
  const nextAt = d => d && d.getTime() + WAIT > Date.now() ? new Date(d.getTime() + WAIT) : null;
  const when = d => d.toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bishkek' });
  const info = u => ({
    name: u.fullName || '', username: u.username || '',
    nameNextAt: nextAt(u.nameChangedAt), usernameNextAt: nextAt(u.usernameChangedAt),
    email: realEmail(u) ? mask(u.email) : '', hasEmail: realEmail(u)
  });
  const dropOtherSessions = (req) => sec.Session.deleteMany({ user: req.user._id, sid: { $ne: req.session && req.session.sid } });

  app.get('/api/account/me', auth, run(async (req, res) => res.json(info(req.user))));

  // ---------- имя ----------
  app.put('/api/account/name', auth, sec.limit('acc-name', 10, 3600e3), run(async (req, res) => {
    const name = clean(req.body.name).replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 40) return res.status(400).json({ message: 'Имя — от 2 до 40 символов' });
    const u = req.user;
    if (name === (u.fullName || '')) return res.status(400).json({ message: 'Это имя у вас уже стоит' });
    const n = nextAt(u.nameChangedAt);
    if (n) return res.status(429).json({ message: `Имя можно менять раз в 7 дней. Следующая смена будет доступна ${when(n)}.`, nextAt: n });
    u.fullName = name; u.nameChangedAt = new Date();
    await u.save();
    await mongoose.model('Presentation').updateMany({ $or: [{ authorId: String(u._id) }, { authorEmail: u.email }] }, { author: name });
    res.json({ ...info(u), fullName: name });
  }));

  // ---------- username ----------
  app.put('/api/account/username', auth, sec.limit('acc-user', 15, 3600e3), run(async (req, res) => {
    const v = String(req.body.username || '').trim().replace(/^@/, '').toLowerCase();
    if (!USERNAME.test(v)) return res.status(400).json({ message: 'Username — от 3 до 20 символов: латинские буквы, цифры и «_», начинается с буквы' });
    if (RESERVED.has(v)) return res.status(400).json({ message: 'Этот username занять нельзя' });
    const u = req.user;
    if (v === u.username) return res.status(400).json({ message: 'Этот username у вас уже стоит' });
    const n = u.username ? nextAt(u.usernameChangedAt) : null;
    if (n) return res.status(429).json({ message: `Username можно менять раз в 7 дней. Следующая смена будет доступна ${when(n)}.`, nextAt: n });
    if (await User.exists({ username: v, _id: { $ne: u._id } })) return res.status(400).json({ message: 'Такой username уже занят' });
    const first = !u.username;
    u.username = v; if (!first) u.usernameChangedAt = new Date();   // первый выбор username таймер не запускает
    try { await u.save(); } catch (e) { if (e.code === 11000) return res.status(400).json({ message: 'Такой username уже занят' }); throw e; }
    res.json(info(u));
  }));

  // ---------- пароль: способ 1 — по старому паролю ----------
  app.post('/api/account/password/old', auth, sec.limit('pwd-old', 8, 15 * 60e3), run(async (req, res) => {
    const oldP = String(req.body.oldPassword || ''), newP = String(req.body.newPassword || '');
    if (newP.length < 6) return res.status(400).json({ message: 'Новый пароль — не короче 6 символов' });
    const u = req.user;
    const ok = u.password.startsWith('$2') ? await bcrypt.compare(oldP, u.password) : u.password === oldP;
    if (!ok) return res.status(400).json({ message: 'Старый пароль указан неверно' });
    if (oldP === newP) return res.status(400).json({ message: 'Новый пароль должен отличаться от старого' });
    u.password = await bcrypt.hash(newP, 10); await u.save();
    await dropOtherSessions(req);
    res.json({ ok: true });
  }));

  // ---------- пароль: способ 2 — код из письма ----------
  app.post('/api/account/password/code', auth, sec.limit('pwd-code', 6, 15 * 60e3), run(async (req, res) => {
    const u = req.user;
    if (!realEmail(u)) return res.status(400).json({ message: 'К этому аккаунту не привязана почта. Смените пароль по старому паролю.' });
    const prev = await PwdCode.findOne({ user: u._id });
    if (prev && prev.sentAt && Date.now() - prev.sentAt < RESEND_MS) return res.status(429).json({ message: 'Код уже отправлен. Повторить можно через минуту.' });
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    await PwdCode.findOneAndUpdate({ user: u._id },
      { hash: hashOf(u._id, code), attempts: 0, sentAt: new Date(), expiresAt: new Date(Date.now() + CODE_MINUTES * 60e3) }, { upsert: true, new: true });
    try { await sendMail({ to: u.email, ...changeMail(code, CODE_MINUTES) }); }
    catch (e) {
      console.error('🔴 Письмо с кодом смены пароля не отправлено:', e.message);
      await PwdCode.deleteOne({ user: u._id });
      return res.status(500).json({ message: 'Не удалось отправить письмо. Попробуйте позже или смените пароль по старому паролю.' });
    }
    res.json({ ok: true, sentTo: mask(u.email), minutes: CODE_MINUTES });
  }));

  app.post('/api/account/password/confirm', auth, sec.limit('pwd-confirm', 12, 15 * 60e3), run(async (req, res) => {
    const bad = () => res.status(400).json({ message: 'Неверный или просроченный код' });
    const code = String(req.body.code || '').replace(/\D/g, ''), newP = String(req.body.newPassword || '');
    if (code.length !== 6) return bad();
    if (newP.length < 6) return res.status(400).json({ message: 'Новый пароль — не короче 6 символов' });
    const u = req.user;
    const rc = await PwdCode.findOneAndUpdate({ user: u._id, expiresAt: { $gt: new Date() } }, { $inc: { attempts: 1 } }, { new: true });
    if (!rc) return bad();
    if (rc.attempts > MAX_ATTEMPTS) { await rc.deleteOne(); return bad(); }
    if (!same(rc.hash, hashOf(u._id, code))) return bad();
    u.password = await bcrypt.hash(newP, 10); await u.save();
    await rc.deleteOne();
    await dropOtherSessions(req);
    res.json({ ok: true });
  }));
};
