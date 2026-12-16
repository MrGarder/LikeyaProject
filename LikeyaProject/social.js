// Подписки, уведомления, лайки, комментарии, каналы авторов
const mongoose = require('mongoose');
const { Schema, Types } = mongoose;
const ref = { type: Schema.Types.ObjectId, required: true };

const subS = new Schema({ user: ref, author: ref, since: { type: Date, default: Date.now }, seenAt: { type: Date, default: Date.now } });
subS.index({ user: 1, author: 1 }, { unique: true });
const likeS = new Schema({ user: ref, pres: ref });
likeS.index({ user: 1, pres: 1 }, { unique: true });
const Sub = mongoose.model('Sub', subS);
const Like = mongoose.model('Like', likeS);
const Comment = mongoose.model('Comment', new Schema({ pres: ref, user: ref, name: String, text: { type: String, required: true, maxlength: 1000 } }, { timestamps: true }));

module.exports = (app, { auth, Presentation, User }) => {
  const run = fn => async (req, res) => {
    try { await fn(req, res); } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); }
  };
  // гости тоже видят счётчики
  const maybe = (req, res, next) => req.headers.authorization ? auth(req, res, next) : next();
  const getPres = async id => Types.ObjectId.isValid(id) ? Presentation.findById(id).select('authorEmail title') : null;

  app.get('/api/social/stats', maybe, run(async (req, res) => {
    const out = {};
    const at = id => out[id] ||= { likes: 0, comments: 0, liked: false };
    const count = M => M.aggregate([{ $group: { _id: '$pres', n: { $sum: 1 } } }]);
    (await count(Like)).forEach(x => at(x._id).likes = x.n);
    (await count(Comment)).forEach(x => at(x._id).comments = x.n);
    if (req.user) (await Like.find({ user: req.user._id })).forEach(l => at(l.pres).liked = true);
    res.json(out);
  }));

  app.post('/api/social/like/:id', auth, run(async (req, res) => {
    if (!await getPres(req.params.id)) return res.status(404).json({ message: 'Материал не найден' });
    const q = { user: req.user._id, pres: req.params.id };
    if (!(await Like.deleteOne(q)).deletedCount) await Like.updateOne(q, q, { upsert: true });
    res.json({});
  }));

  app.get('/api/social/comments/:id', maybe, run(async (req, res) => {
    const p = await getPres(req.params.id);
    if (!p) return res.json([]);
    const list = await Comment.find({ pres: p._id }).sort({ _id: 1 });
    res.json(list.map(c => ({
      id: c._id, name: c.name, text: c.text, date: c.createdAt,
      canDelete: !!req.user && (String(c.user) === String(req.user._id) || p.authorEmail === req.user.email)
    })));
  }));

  app.post('/api/social/comments/:id', auth, run(async (req, res) => {
    const p = await getPres(req.params.id);
    const text = String(req.body.text || '').trim().slice(0, 1000);
    if (!p || !text) return res.status(400).json({ message: 'Напишите комментарий' });
    await Comment.create({ pres: p._id, user: req.user._id, name: req.user.fullName || 'Пользователь', text });
    res.json({});
  }));

  // удалить может только комментатор или автор публикации
  app.delete('/api/social/comment/:id', auth, run(async (req, res) => {
    const c = Types.ObjectId.isValid(req.params.id) && await Comment.findById(req.params.id);
    if (!c) return res.status(404).json({ message: 'Комментарий не найден' });
    const p = await getPres(String(c.pres));
    if (String(c.user) !== String(req.user._id) && p?.authorEmail !== req.user.email)
      return res.status(403).json({ message: 'Нет прав на удаление' });
    await c.deleteOne();
    res.json({});
  }));

  app.get('/api/social/channel/:presId', maybe, run(async (req, res) => {
    const p = await getPres(req.params.presId);
    const a = p?.authorEmail && await User.findOne({ email: p.authorEmail });
    if (!a) return res.status(404).json({ message: 'У этого материала нет канала автора' });
    const items = await Presentation.find({ authorEmail: a.email }).select('_id');
    res.json({
      authorId: a._id, name: a.fullName, role: a.role, items: items.map(i => String(i._id)),
      subscribers: await Sub.countDocuments({ author: a._id }),
      subscribed: !!req.user && !!await Sub.exists({ user: req.user._id, author: a._id }),
      mine: !!req.user && String(a._id) === String(req.user._id)
    });
  }));

  app.post('/api/social/subscribe/:authorId', auth, run(async (req, res) => {
    const author = req.params.authorId;
    if (!Types.ObjectId.isValid(author) || author === String(req.user._id))
      return res.status(400).json({ message: 'Нельзя подписаться' });
    const q = { user: req.user._id, author };
    if (!(await Sub.deleteOne(q)).deletedCount) await Sub.create(q);
    res.json({});
  }));

  // уведомления = публикации авторов, вышедшие после подписки
  app.get('/api/social/notifications', auth, run(async (req, res) => {
    const list = [];
    for (const s of await Sub.find({ user: req.user._id })) {
      const a = await User.findById(s.author);
      if (!a) continue;
      const items = await Presentation.find({ authorEmail: a.email, _id: { $gt: Types.ObjectId.createFromTime(Math.floor(s.since / 1000)) } })
        .select('title').sort({ _id: -1 }).limit(20);
      items.forEach(p => list.push({ presId: p._id, title: p.title, author: a.fullName, date: p._id.getTimestamp(), unread: p._id.getTimestamp() > s.seenAt }));
    }
    res.json(list.sort((x, y) => y.date - x.date).slice(0, 30));
  }));

  app.post('/api/social/seen', auth, run(async (req, res) => {
    await Sub.updateMany({ user: req.user._id }, { seenAt: new Date() });
    res.json({});
  }));
};
