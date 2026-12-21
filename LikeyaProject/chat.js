// Чаты: два закреплённых общих чата (русский и английский) и личные переписки. Сообщения подгружаются опросом (без сокетов).
const mongoose = require('mongoose');
const { Schema, Types } = mongoose;

const ROOMS = {
  ru: { title: 'Русский чат', desc: 'Общение на русском языке' },
  en: { title: 'English chat', desc: 'Talk to everyone in English' }
};
const MAX_TEXT = 1000;
const STAFF = ['Администратор', 'Модератор'];

module.exports = (app, { auth, User, isOwnerEmail, sec }) => {
  const Msg = mongoose.model('ChatMessage', (() => {
    const s = new Schema({ room: { type: String, required: true }, user: { type: Schema.Types.ObjectId, required: true }, name: String, text: { type: String, required: true } }, { timestamps: true });
    s.index({ room: 1, _id: -1 });
    return s;
  })());
  const DM = mongoose.model('ChatDM', (() => {
    const s = new Schema({ a: Schema.Types.ObjectId, b: Schema.Types.ObjectId, lastText: String, lastAt: { type: Date, default: Date.now }, lastFrom: Schema.Types.ObjectId, unreadA: { type: Number, default: 0 }, unreadB: { type: Number, default: 0 } });
    s.index({ a: 1, b: 1 }, { unique: true });
    s.index({ a: 1, lastAt: -1 }); s.index({ b: 1, lastAt: -1 });
    return s;
  })());
  const Read = mongoose.model('ChatRead', (() => {
    const s = new Schema({ user: Schema.Types.ObjectId, room: String, at: Date });
    s.index({ user: 1, room: 1 }, { unique: true });
    return s;
  })());

  const isId = v => /^[a-f\d]{24}$/i.test(String(v));
  const isStaff = u => STAFF.includes(u.role) || isOwnerEmail(u.email);
  const run = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); } };
  const text = v => String(v ?? '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_TEXT);
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const people = async ids => new Map((await User.find({ _id: { $in: [...new Set(ids.map(String))] } }).select('fullName username banned').lean()).map(u => [String(u._id), u]));

  // доступ к чату: общий (ru / en) или личный (id переписки, где вы участник)
  async function access(room, me) {
    if (ROOMS[room]) return { key: room, dm: null };
    if (!isId(room)) return null;
    const dm = await DM.findById(room);
    if (!dm || ![String(dm.a), String(dm.b)].includes(String(me))) return null;
    return { key: 'dm:' + dm._id, dm };
  }
  const shape = (m, p, me, canMod) => ({
    id: m._id, userId: m.user, name: p?.fullName || m.name || 'Пользователь', username: p?.username || '', text: m.text, at: m.createdAt,
    mine: String(m.user) === String(me), canDelete: String(m.user) === String(me) || canMod
  });

  // ---------- список чатов ----------
  app.get('/api/chat/list', auth, run(async (req, res) => {
    const me = req.user._id;
    const rooms = [];
    for (const [key, r] of Object.entries(ROOMS)) {
      const last = await Msg.findOne({ room: key }).sort({ _id: -1 }).lean();
      const rd = await Read.findOneAndUpdate({ user: me, room: key }, { $setOnInsert: { at: new Date() } }, { upsert: true, new: true });
      const unread = await Msg.countDocuments({ room: key, createdAt: { $gt: rd.at }, user: { $ne: me } });
      rooms.push({ id: key, title: r.title, desc: r.desc, pinned: true, unread, last: last ? { name: (await people([last.user])).get(String(last.user))?.fullName || last.name, text: last.text.slice(0, 120), at: last.createdAt } : null });
    }
    const dms = await DM.find({ $or: [{ a: me }, { b: me }], lastText: { $exists: true } }).sort({ lastAt: -1 }).limit(100).lean();
    const pm = await people(dms.map(d => String(d.a) === String(me) ? d.b : d.a));
    const list = dms.map(d => {
      const isA = String(d.a) === String(me), pid = String(isA ? d.b : d.a), p = pm.get(pid);
      return { id: d._id, peer: { id: pid, name: p?.fullName || 'Пользователь', username: p?.username || '', banned: !!p?.banned }, last: { text: d.lastText, at: d.lastAt, mine: String(d.lastFrom) === String(me) }, unread: isA ? d.unreadA : d.unreadB };
    });
    res.json({ rooms, dms: list, unreadTotal: list.reduce((n, d) => n + d.unread, 0) });
  }));

  // значок «непрочитанные личные сообщения»
  app.get('/api/chat/unread', auth, run(async (req, res) => {
    const me = String(req.user._id);
    const dms = await DM.find({ $or: [{ a: me }, { b: me }] }).select('a unreadA unreadB').lean();
    res.json({ count: dms.reduce((n, d) => n + (String(d.a) === me ? d.unreadA : d.unreadB), 0) });
  }));

  // ---------- сообщения ----------
  app.get('/api/chat/messages/:room', auth, run(async (req, res) => {
    const me = req.user._id, acc = await access(req.params.room, me);
    if (!acc) return res.status(404).json({ message: 'Чат не найден' });
    const { after, before } = req.query;
    let list, more = false;
    if (isId(after)) list = await Msg.find({ room: acc.key, _id: { $gt: after } }).sort({ _id: 1 }).limit(100).lean();
    else {
      const q = { room: acc.key }; if (isId(before)) q._id = { $lt: before };
      list = await Msg.find(q).sort({ _id: -1 }).limit(41).lean();
      more = list.length > 40; list = list.slice(0, 40).reverse();
    }
    if (!isId(before)) {   // открытый чат считается прочитанным
      if (acc.dm) await DM.updateOne({ _id: acc.dm._id }, { [String(acc.dm.a) === String(me) ? 'unreadA' : 'unreadB']: 0 });
      else await Read.updateOne({ user: me, room: acc.key }, { at: new Date() }, { upsert: true });
    }
    const pm = await people(list.map(m => m.user));
    const canMod = isStaff(req.user) && !acc.dm;
    const out = { messages: list.map(m => shape(m, pm.get(String(m.user)), me, canMod)), more };
    if (acc.dm) { const pid = String(acc.dm.a) === String(me) ? acc.dm.b : acc.dm.a, p = (await people([pid])).get(String(pid)); out.peer = { id: pid, name: p?.fullName || 'Пользователь', username: p?.username || '', banned: !!p?.banned }; }
    res.json(out);
  }));

  app.post('/api/chat/messages/:room', auth, sec.limit('chat-send', 40, 60e3), run(async (req, res) => {
    const me = req.user, acc = await access(req.params.room, me._id);
    if (!acc) return res.status(404).json({ message: 'Чат не найден' });
    const body = text(req.body.text);
    if (!body) return res.status(400).json({ message: 'Напишите сообщение' });
    if (acc.dm) {
      const isA = String(acc.dm.a) === String(me._id), pid = isA ? acc.dm.b : acc.dm.a;
      const peer = await User.findById(pid).select('banned').lean();
      if (!peer || peer.banned) return res.status(400).json({ message: 'Этому пользователю сейчас нельзя написать' });
      await DM.updateOne({ _id: acc.dm._id }, { lastText: body.slice(0, 120), lastAt: new Date(), lastFrom: me._id, $inc: { [isA ? 'unreadB' : 'unreadA']: 1 } });
    }
    const m = await Msg.create({ room: acc.key, user: me._id, name: me.fullName || 'Пользователь', text: body });
    res.json(shape(m, me, me._id, false));
  }));

  app.delete('/api/chat/message/:id', auth, run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Сообщение не найдено' });
    const m = await Msg.findById(req.params.id);
    if (!m) return res.status(404).json({ message: 'Сообщение не найдено' });
    const own = String(m.user) === String(req.user._id), mod = isStaff(req.user) && !m.room.startsWith('dm:');
    if (!own && !mod) return res.status(403).json({ message: 'Нет прав на удаление' });
    await m.deleteOne();
    res.json({ ok: true });
  }));

  // ---------- личные переписки ----------
  app.post('/api/chat/dm/:userId', auth, sec.limit('chat-dm', 60, 3600e3), run(async (req, res) => {
    const to = req.params.userId;
    if (!isId(to)) return res.status(404).json({ message: 'Пользователь не найден' });
    if (String(to) === String(req.user._id)) return res.status(400).json({ message: 'Нельзя написать самому себе' });
    const peer = await User.findById(to).select('fullName username banned').lean();
    if (!peer || peer.banned) return res.status(404).json({ message: 'Пользователь не найден или заблокирован' });
    const [a, b] = [String(req.user._id), String(to)].sort();
    const dm = await DM.findOneAndUpdate({ a, b }, { $setOnInsert: { lastAt: new Date() } }, { upsert: true, new: true });
    res.json({ id: dm._id, peer: { id: peer._id, name: peer.fullName || 'Пользователь', username: peer.username || '' } });
  }));

  // поиск человека по имени или @username
  app.get('/api/chat/find', auth, sec.limit('chat-find', 90, 60e3), run(async (req, res) => {
    const q = String(req.query.q || '').trim().replace(/^@/, '').slice(0, 30);
    if (q.length < 2) return res.json([]);
    const rx = esc(q);
    const found = await User.find({ _id: { $ne: req.user._id }, banned: { $ne: true }, $or: [{ fullName: new RegExp(rx, 'i') }, { username: new RegExp('^' + rx.toLowerCase()) }] }).select('fullName username').limit(10).lean();
    res.json(found.map(u => ({ id: u._id, name: u.fullName || 'Пользователь', username: u.username || '' })));
  }));
};
