// Техподдержка: у каждого пользователя один чат; все обращения видят администраторы и модераторы
const mongoose = require('mongoose');
const { Schema } = mongoose;

const STAFF = ['Администратор', 'Модератор'];
const MAX_TEXT = 2000;

module.exports = (app, { auth, User, isOwnerEmail, sec, push }) => {
  const Thread = mongoose.model('SupportThread', new Schema({
    user: { type: Schema.Types.ObjectId, required: true, unique: true },
    status: { type: String, enum: ['open', 'closed'], default: 'open', index: true },
    userName: String, userEmail: String,
    lastText: String, lastFrom: String,
    lastAt: { type: Date, default: Date.now, index: true },
    unreadStaff: { type: Number, default: 0 },   // сколько сообщений пользователя ещё не прочитала поддержка
    unreadUser: { type: Number, default: 0 }     // сколько ответов поддержки ещё не прочитал пользователь
  }));
  const Msg = mongoose.model('SupportMessage', new Schema({
    thread: { type: Schema.Types.ObjectId, required: true, index: true },
    from: { type: String, enum: ['user', 'staff'], required: true },
    name: String,
    text: { type: String, required: true }
  }, { timestamps: true }));

  const isStaff = u => STAFF.includes(u.role) || isOwnerEmail(u.email);
  const staff = (req, res, next) => isStaff(req.user) ? next() : res.status(403).json({ message: 'Нет доступа' });
  const run = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); } };
  const isId = s => /^[a-f\d]{24}$/i.test(String(s));
  const text = v => String(v ?? '').replace(/\r\n/g, '\n').trim().slice(0, MAX_TEXT);
  const out = m => ({ id: m._id, from: m.from, name: m.name || '', text: m.text, at: m.createdAt });
  const rate = sec.limit('support', 30, 10 * 60e3);

  // ---------- пользователь ----------
  app.get('/api/support/me', auth, run(async (req, res) => {
    const t = await Thread.findOne({ user: req.user._id });
    if (!t) return res.json({ status: 'open', messages: [] });
    if (t.unreadUser) { t.unreadUser = 0; await t.save(); }
    const list = await Msg.find({ thread: t._id }).sort({ _id: 1 }).limit(500).lean();
    res.json({ status: t.status, messages: list.map(out) });
  }));

  app.post('/api/support/me', auth, rate, run(async (req, res) => {
    const body = text(req.body.text);
    if (!body) return res.status(400).json({ message: 'Напишите сообщение' });
    const u = req.user;
    let t = await Thread.findOne({ user: u._id });
    if (!t) t = new Thread({ user: u._id });
    t.userName = u.fullName || 'Без имени'; t.userEmail = u.email;
    t.status = 'open'; t.lastText = body.slice(0, 120); t.lastFrom = 'user'; t.lastAt = new Date();
    t.unreadStaff = (t.unreadStaff || 0) + 1; t.unreadUser = 0;
    await t.save();
    const m = await Msg.create({ thread: t._id, from: 'user', name: t.userName, text: body });
    res.json(out(m));
  }));

  // значок «непрочитанное»: для сотрудников — по всем обращениям, для остальных — ответы поддержки
  app.get('/api/support/unread', auth, run(async (req, res) => {
    if (isStaff(req.user)) {
      const r = await Thread.aggregate([{ $match: { unreadStaff: { $gt: 0 } } }, { $group: { _id: null, n: { $sum: '$unreadStaff' } } }]);
      return res.json({ staff: true, count: r[0]?.n || 0 });
    }
    const t = await Thread.findOne({ user: req.user._id }).select('unreadUser').lean();
    res.json({ staff: false, count: t?.unreadUser || 0 });
  }));

  // ---------- администраторы и модераторы ----------
  app.get('/api/support/threads', auth, staff, run(async (req, res) => {
    const q = req.query.status === 'closed' ? { status: 'closed' } : req.query.status === 'all' ? {} : { status: 'open' };
    const list = await Thread.find(q).sort({ lastAt: -1 }).limit(200).lean();
    res.json(list.map(t => ({ id: t._id, userId: t.user, name: t.userName, email: t.userEmail, status: t.status, last: t.lastText, lastFrom: t.lastFrom, at: t.lastAt, unread: t.unreadStaff || 0 })));
  }));

  app.get('/api/support/threads/:id', auth, staff, run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Обращение не найдено' });
    const t = await Thread.findById(req.params.id);
    if (!t) return res.status(404).json({ message: 'Обращение не найдено' });
    if (t.unreadStaff) { t.unreadStaff = 0; await t.save(); }
    const list = await Msg.find({ thread: t._id }).sort({ _id: 1 }).limit(500).lean();
    res.json({ id: t._id, userId: t.user, name: t.userName, email: t.userEmail, status: t.status, messages: list.map(out) });
  }));

  app.post('/api/support/threads/:id', auth, staff, rate, run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Обращение не найдено' });
    const body = text(req.body.text);
    if (!body) return res.status(400).json({ message: 'Напишите сообщение' });
    const t = await Thread.findById(req.params.id);
    if (!t) return res.status(404).json({ message: 'Обращение не найдено' });
    const name = (req.user.role === 'Модератор' ? 'Модератор' : 'Администратор') + (req.user.fullName ? ` · ${req.user.fullName}` : '');
    t.lastText = body.slice(0, 120); t.lastFrom = 'staff'; t.lastAt = new Date(); t.unreadUser = (t.unreadUser || 0) + 1; t.unreadStaff = 0; t.status = 'open';
    await t.save();
    const m = await Msg.create({ thread: t._id, from: 'staff', name, text: body });
    push.send([t.user], { title: 'Техподдержка ответила', body, url: '/support.html', tag: 'support' });
    res.json(out(m));
  }));

  app.post('/api/support/threads/:id/status', auth, staff, run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Обращение не найдено' });
    const status = req.body.status === 'closed' ? 'closed' : 'open';
    const t = await Thread.findByIdAndUpdate(req.params.id, { status }, { new: true });
    if (!t) return res.status(404).json({ message: 'Обращение не найдено' });
    res.json({ status: t.status });
  }));
};
