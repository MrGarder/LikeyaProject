// Жалобы на публикации, аккаунты и сообщения чата. Все жалобы попадают в панель управления (вкладка «Жалобы»).
const mongoose = require('mongoose');
const { Schema, Types } = mongoose;

const LABELS = {
  spam: 'Спам или реклама', copyright: 'Нарушение авторских прав', abuse: 'Оскорбления или травля', fake: 'Недостоверная информация',
  adult: 'Неприемлемый контент (18+)', scam: 'Мошенничество', impersonation: 'Выдаёт себя за другого человека',
  inappropriate: 'Неприемлемое имя или фото', threat: 'Угрозы', other: 'Другое'
};
const REASONS = {
  post: ['spam', 'copyright', 'abuse', 'fake', 'adult', 'scam', 'other'],
  user: ['spam', 'abuse', 'impersonation', 'scam', 'inappropriate', 'other'],
  message: ['spam', 'abuse', 'threat', 'adult', 'scam', 'other']
};
const STAFF = ['Администратор', 'Модератор'];

module.exports = (app, { auth, User, isOwnerEmail, sec, clean }) => {
  const Report = mongoose.model('Report', (() => {
    const s = new Schema({
      type: { type: String, enum: Object.keys(REASONS), required: true },
      target: { type: String, required: true },          // id публикации, аккаунта или сообщения
      targetUser: String,                                // чей это материал / кто написал
      targetTitle: String, snippet: String,
      reason: { type: String, required: true }, details: String,
      reporter: { type: Schema.Types.ObjectId, required: true }, reporterName: String,
      status: { type: String, enum: ['open', 'resolved', 'dismissed'], default: 'open', index: true },
      handledBy: String, handledNote: String, handledAt: Date
    }, { timestamps: true });
    s.index({ reporter: 1, type: 1, target: 1, status: 1 });
    s.index({ type: 1, target: 1, status: 1 });
    return s;
  })());

  // копия чата на момент жалобы: остаётся, даже если сообщения потом изменят, сотрут или удалят весь чат
  const ReportChat = mongoose.model('ReportChat', (() => {
    const s = new Schema({
      report: { type: Schema.Types.ObjectId, required: true, unique: true }, room: String, roomTitle: String,
      messages: [{ _id: false, id: String, user: String, name: String, text: String, at: Date, pres: String, files: [{ _id: false, id: String, kind: String, name: String }] }],
      files: [String], cut: Boolean
    }, { timestamps: true });
    s.index({ files: 1 });
    return s;
  })());
  const BEFORE = 1000, AFTER = 500;   // столько сообщений до и после нарушения попадает в копию
  const pack = m => ({ id: String(m._id), user: String(m.user), name: m.name || '', text: m.text || '', at: m.createdAt, pres: m.pres || '', files: (m.files || []).map(f => ({ id: f.id, kind: f.kind, name: f.name })) });

  async function roomTitle(room) {
    if (room === 'ru') return 'Русский чат';
    if (room === 'en') return 'English chat';
    if (room.startsWith('g:')) return 'Группа «' + ((await mongoose.model('ChatGroup').findById(room.slice(2)).lean())?.title || '') + '»';
    const dm = await mongoose.model('ChatDM').findById(room.slice(3)).lean();
    const users = dm ? await User.find({ _id: { $in: [dm.a, dm.b] } }).select('fullName').lean() : [];
    return 'Личная переписка: ' + users.map(u => u.fullName || 'Пользователь').join(' и ');
  }
  async function snapshot(report, m) {
    const Msg = mongoose.model('ChatMessage');
    const before = await Msg.find({ room: m.room, _id: { $lte: m._id } }).sort({ _id: -1 }).limit(BEFORE + 1).lean();
    const after = await Msg.find({ room: m.room, _id: { $gt: m._id } }).sort({ _id: 1 }).limit(AFTER + 1).lean();
    const list = [...before.slice(0, BEFORE).reverse(), ...after.slice(0, AFTER)].map(pack);
    await ReportChat.create({ report, room: m.room, roomTitle: await roomTitle(m.room), messages: list, files: list.flatMap(x => x.files.map(f => f.id)), cut: before.length > BEFORE || after.length > AFTER });
  }

  const isId = v => /^[a-f\d]{24}$/i.test(String(v));
  const run = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); } };
  const staff = (req, res, next) => (STAFF.includes(req.user.role) || isOwnerEmail(req.user.email)) ? next() : res.status(403).json({ message: 'Нет доступа' });

  // справочник причин для клиента
  app.get('/api/reports/reasons', auth, (req, res) => res.json(Object.fromEntries(Object.entries(REASONS).map(([t, list]) => [t, list.map(k => ({ key: k, label: LABELS[k] }))]))));

  // ---------- отправить жалобу ----------
  app.post('/api/reports', auth, sec.limit('report', 20, 3600e3), run(async (req, res) => {
    const type = String(req.body.type || ''), id = String(req.body.id || ''), reason = String(req.body.reason || '');
    if (!REASONS[type] || !isId(id)) return res.status(400).json({ message: 'Не удалось определить, на что жалоба' });
    if (!REASONS[type].includes(reason)) return res.status(400).json({ message: 'Выберите причину жалобы' });
    const details = clean(req.body.details).replace(/\s+/g, ' ').slice(0, 500);
    if (reason === 'other' && details.length < 5) return res.status(400).json({ message: 'Коротко опишите, что не так' });
    const me = req.user, mine = String(me._id);
    const doc = { type, target: id, reason, details, reporter: me._id, reporterName: me.fullName || 'Пользователь' };
    let msg = null;

    if (type === 'post') {
      const p = await mongoose.model('Presentation').findById(id).select('title authorId authorEmail').lean();
      if (!p) return res.status(404).json({ message: 'Материал уже удалён' });
      const owner = p.authorId || String((await User.findOne({ email: p.authorEmail }).select('_id').lean())?._id || '');
      if (owner === mine) return res.status(400).json({ message: 'Нельзя жаловаться на свой материал' });
      Object.assign(doc, { targetUser: owner, targetTitle: p.title });
    } else if (type === 'user') {
      const u = await User.findById(id).select('fullName').lean();
      if (!u) return res.status(404).json({ message: 'Аккаунт не найден' });
      if (id === mine) return res.status(400).json({ message: 'Нельзя жаловаться на себя' });
      Object.assign(doc, { targetUser: id, targetTitle: u.fullName || 'Без имени' });
    } else {
      const m = await mongoose.model('ChatMessage').findById(id).lean();
      if (!m) return res.status(404).json({ message: 'Сообщение уже удалено' });
      if (String(m.user) === mine) return res.status(400).json({ message: 'Нельзя жаловаться на своё сообщение' });
      if (m.room.startsWith('dm:')) {   // личную переписку может видеть только её участник
        const dm = await mongoose.model('ChatDM').findById(m.room.slice(3)).lean();
        if (!dm || ![String(dm.a), String(dm.b)].includes(mine)) return res.status(403).json({ message: 'Нет доступа к этому сообщению' });
      }
      if (m.room.startsWith('g:') && !(await mongoose.model('ChatGroup').exists({ _id: m.room.slice(2), members: mine }))) return res.status(403).json({ message: 'Нет доступа к этому сообщению' });
      Object.assign(doc, { targetUser: String(m.user), targetTitle: m.name || 'Пользователь', snippet: String(m.text || '').slice(0, 300) || (m.files && m.files.length ? '[вложение: ' + m.files[0].kind + ']' : m.pres ? '[публикация]' : ''), details: details });
      doc.details = details;
      msg = m;
    }
    if (await Report.exists({ reporter: me._id, type, target: id, status: 'open' })) return res.status(400).json({ message: 'Вы уже отправляли жалобу на это. Модераторы её рассматривают.' });
    const created = await Report.create(doc);
    if (msg) {
      try { await snapshot(created._id, msg); }
      catch (e) { await created.deleteOne(); throw e; }   // без переписки жалобу не принимаем: пусть отправят ещё раз
    }
    res.json({ ok: true });
  }));

  // ---------- панель управления ----------
  app.get('/api/admin/reports', auth, staff, run(async (req, res) => {
    const st = req.query.status;
    const q = st === 'done' ? { status: { $ne: 'open' } } : st === 'all' ? {} : { status: 'open' };
    if (REASONS[req.query.type]) q.type = req.query.type;
    const list = await Report.find(q).sort({ createdAt: -1 }).limit(200).lean();
    const open = await Report.aggregate([{ $match: { status: 'open' } }, { $group: { _id: { t: '$type', id: '$target' }, n: { $sum: 1 } } }]);
    const cnt = new Map(open.map(x => [x._id.t + ':' + x._id.id, x.n]));
    res.json({
      openTotal: await Report.countDocuments({ status: 'open' }),
      items: list.map(r => ({
        id: r._id, type: r.type, target: r.target, targetUser: r.targetUser, title: r.targetTitle, snippet: r.snippet,
        reason: r.reason, reasonLabel: LABELS[r.reason] || r.reason, details: r.details,
        reporterId: r.reporter, reporterName: r.reporterName, status: r.status, at: r.createdAt,
        handledBy: r.handledBy, handledNote: r.handledNote, handledAt: r.handledAt, sameTarget: cnt.get(r.type + ':' + r.target) || 0
      }))
    });
  }));

  // переписка по жалобе — только для администраторов и модераторов и только по отправленной жалобе
  app.get('/api/admin/reports/:id/chat', auth, staff, run(async (req, res) => {
    const r = isId(req.params.id) && await Report.findById(req.params.id).lean();
    const snap = r && await ReportChat.findOne({ report: r._id }).lean();
    if (!snap) return res.status(404).json({ message: 'По этой жалобе переписка не сохранена (она отправлена до обновления)' });
    const Msg = mongoose.model('ChatMessage');
    const live = new Map((await Msg.find({ _id: { $in: snap.messages.map(m => m.id) } }).select('text').lean()).map(m => [String(m._id), m.text || '']));
    // что написали в этом чате уже после жалобы (пока она не рассмотрена)
    const last = snap.messages[snap.messages.length - 1];
    const later = r.status === 'open' && last ? (await Msg.find({ room: snap.room, _id: { $gt: last.id } }).sort({ _id: 1 }).limit(200).lean()).map(pack) : [];
    const shape = (m, extra) => ({ ...m, files: m.files.map(f => ({ ...f, url: '/api/chat/file/' + f.id })), ...extra });
    res.json({
      title: snap.roomTitle, cut: !!snap.cut, target: r.target, targetUser: r.targetUser, reporter: String(r.reporter),
      messages: [
        ...snap.messages.map(m => shape(m, { deleted: !live.has(m.id), nowText: live.has(m.id) && live.get(m.id) !== m.text ? live.get(m.id) : null })),
        ...later.map(m => shape(m, { later: true }))
      ]
    });
  }));

  // после решения убираем вложения, которые хранились только ради жалобы
  async function dropOrphans(r) {
    const ids = (await Report.find({ type: r.type, target: r.target }).select('_id').lean()).map(x => x._id);
    const files = (await ReportChat.find({ report: { $in: ids } }).select('files').lean()).flatMap(x => x.files);
    if (!files.length || !mongoose.connection.db) return;
    const open = (await Report.find({ status: 'open', type: 'message' }).select('_id').lean()).map(x => x._id);
    const held = new Set((await ReportChat.find({ report: { $in: open }, files: { $in: files } }).select('files').lean()).flatMap(x => x.files));
    const used = new Set((await mongoose.model('ChatMessage').find({ 'files.id': { $in: files } }).select('files.id').lean()).flatMap(m => m.files.map(f => f.id)));
    const bucket = new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'materials' });
    for (const id of new Set(files)) if (!held.has(id) && !used.has(id)) await bucket.delete(new Types.ObjectId(id)).catch(() => {});
  }

  app.post('/api/admin/reports/:id/close', auth, staff, run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Жалоба не найдена' });
    const r = await Report.findById(req.params.id);
    if (!r) return res.status(404).json({ message: 'Жалоба не найдена' });
    const status = req.body.action === 'resolved' ? 'resolved' : 'dismissed';
    const note = clean(req.body.note).slice(0, 300);
    const by = (req.user.role === 'Модератор' ? 'Модератор' : 'Администратор') + ' · ' + (req.user.fullName || 'без имени');
    // закрываем и остальные открытые жалобы на то же самое
    const done = await Report.updateMany({ type: r.type, target: r.target, status: 'open' }, { status, handledBy: by, handledNote: note, handledAt: new Date() });
    res.json({ closed: done.modifiedCount });
    dropOrphans(r).catch(e => console.error(e));
  }));
};
