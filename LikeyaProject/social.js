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
const Comment = mongoose.model('Comment', new Schema({ pres: ref, user: ref, name: String, parent: Schema.Types.ObjectId, replyName: String, text: { type: String, required: true, maxlength: 1000 } }, { timestamps: true }));

const CommentLike = mongoose.model('CommentLike', (() => { const x = new Schema({ user: ref, comment: ref }); x.index({ user: 1, comment: 1 }, { unique: true }); return x; })());

const Note = mongoose.model('Note', new Schema({ user: ref, fromName: String, kind: String, pres: ref, text: String, read: { type: Boolean, default: false } }, { timestamps: true }));

const Profile = mongoose.model('Profile', new Schema({ user: { ...ref, unique: true }, avatar: String, cover: String }));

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
    const ids = list.map(c => c._id);
    const counts = new Map((await CommentLike.aggregate([{ $match: { comment: { $in: ids } } }, { $group: { _id: '$comment', n: { $sum: 1 } } }])).map(x => [String(x._id), x.n]));
    const mine = new Set(req.user ? (await CommentLike.find({ user: req.user._id, comment: { $in: ids } })).map(x => String(x.comment)) : []);
    res.json(list.map(c => ({
      likes: counts.get(String(c._id)) || 0, liked: mine.has(String(c._id)),
      id: c._id, userId: c.user, parent: c.parent, replyName: c.replyName, name: c.name, text: c.text, date: c.createdAt,
      canDelete: !!req.user && (String(c.user) === String(req.user._id) || p.authorEmail === req.user.email || ['Администратор', 'Модератор'].includes(req.user.role))
    })));
  }));

  app.post('/api/social/comment-like/:id', auth, run(async (req, res) => {
    const c = Types.ObjectId.isValid(req.params.id) && await Comment.findById(req.params.id);
    if (!c) return res.status(404).json({ message: 'Комментарий не найден' });
    const q = { user: req.user._id, comment: c._id };
    let liked = false;
    if (!(await CommentLike.deleteOne(q)).deletedCount) { await CommentLike.updateOne(q, q, { upsert: true }); liked = true; }
    res.json({ liked, likes: await CommentLike.countDocuments({ comment: c._id }) });
  }));

  app.post('/api/social/comments/:id', auth, run(async (req, res) => {
    const p = await getPres(req.params.id);
    const text = String(req.body.text || '').trim().slice(0, 1000);
    if (!p || !text) return res.status(400).json({ message: 'Напишите комментарий' });
    const to = Types.ObjectId.isValid(req.body.replyTo) ? await Comment.findOne({ _id: req.body.replyTo, pres: p._id }) : null;
    const name = req.user.fullName || 'Пользователь';
    await Comment.create({ parent: to ? to.parent || to._id : undefined, replyName: to?.name, pres: p._id, user: req.user._id, name, text });
    const me = String(req.user._id), targets = new Map();
    const owner = p.authorEmail && await User.findOne({ email: p.authorEmail }).select('_id');
    if (owner) targets.set(String(owner._id), 'comment');
    if (to) targets.set(String(to.user), 'reply');
    targets.delete(me);
    for (const [user, kind] of targets) await Note.create({ user, kind, fromName: name, pres: p._id, text: text.slice(0, 80) });
    res.json({});
  }));

  // удалить может только комментатор или автор публикации
  app.delete('/api/social/comment/:id', auth, run(async (req, res) => {
    const c = Types.ObjectId.isValid(req.params.id) && await Comment.findById(req.params.id);
    if (!c) return res.status(404).json({ message: 'Комментарий не найден' });
    const p = await getPres(String(c.pres));
    if (String(c.user) !== String(req.user._id) && p?.authorEmail !== req.user.email && !['Администратор', 'Модератор'].includes(req.user.role))
      return res.status(403).json({ message: 'Нет прав на удаление' });
    const gone = (await Comment.find({ $or: [{ _id: c._id }, { parent: c._id }] }).select('_id')).map(x => x._id);
    await Comment.deleteMany({ _id: { $in: gone } });
    await CommentLike.deleteMany({ comment: { $in: gone } });
    res.json({});
  }));

  app.get('/api/social/author/:presId', run(async (req, res) => {
    const p = await getPres(req.params.presId);
    const a = p?.authorEmail && await User.findOne({ email: p.authorEmail }).select('_id');
    if (!a) return res.status(404).json({ message: 'У этого материала нет профиля автора' });
    res.json({ id: a._id });
  }));

  // менять можно только свой аватар и фон: id берётся из токена
  app.put('/api/social/profile', auth, run(async (req, res) => {
    const set = {};
    for (const k of ['avatar', 'cover']) {
      const v = req.body[k];
      if (v === undefined) continue;
      if (typeof v !== 'string' || v.length > 900000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v))
        return res.status(400).json({ message: 'Картинка не подходит или слишком большая' });
      set[k] = v;
    }
    await Profile.updateOne({ user: req.user._id }, set, { upsert: true });
    res.json({});
  }));

  // аватарка как картинка (чтобы показывать автора в списке публикаций)
  app.get('/api/social/avatar/:id', run(async (req, res) => {
    const pic = Types.ObjectId.isValid(req.params.id) && await Profile.findOne({ user: req.params.id }).select('avatar');
    const m = pic && pic.avatar && /^data:image\/jpeg;base64,(.+)$/.exec(pic.avatar);
    if (!m) return res.status(404).end();
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=300' });
    res.end(Buffer.from(m[1], 'base64'));
  }));

  app.get('/api/social/user/:id', maybe, run(async (req, res) => {
    const u = Types.ObjectId.isValid(req.params.id) && await User.findById(req.params.id);
    if (!u) return res.status(404).json({ message: 'Пользователь не найден' });
    const posts = await Presentation.find({ authorEmail: u.email }).select('title img type').sort({ _id: -1 });
    const people = async (q, field) => {
      const ids = (await Sub.find(q)).map(s => s[field]);
      const pics = new Map((await Profile.find({ user: { $in: ids } }).select('user avatar')).map(x => [String(x.user), x.avatar]));
      return (await User.find({ _id: { $in: ids } }).select('fullName')).map(x => ({ id: x._id, name: x.fullName || 'Пользователь', avatar: pics.get(String(x._id)) }));
    };
    const mine = !!req.user && String(req.user._id) === String(u._id);
    const liked = mine ? await Presentation.find({ _id: { $in: (await Like.find({ user: u._id })).map(l => l.pres) } }).select('title') : null;
    const pic = await Profile.findOne({ user: u._id });
    res.json({
      avatar: pic?.avatar, cover: pic?.cover, email: mine ? u.email : undefined,
      id: u._id, name: u.fullName || 'Пользователь', role: u.role, mine, banned: !!u.banned,
      stats: mine ? u.stats : undefined, favoritesCount: mine ? (u.favorites || []).length : undefined,
      subscribed: !!req.user && !!await Sub.exists({ user: req.user._id, author: u._id }),
      followers: await people({ author: u._id }, 'user'), following: await people({ user: u._id }, 'author'),
      likes: await Like.countDocuments({ pres: { $in: posts.map(p => p._id) } }),
      posts: posts.map(p => ({ id: p._id, title: p.title, img: p.img, type: p.type })), liked: liked && liked.map(p => ({ id: p._id, title: p.title }))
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
    (await Note.find({ user: req.user._id }).sort({ _id: -1 }).limit(30)).forEach(n => list.push({ presId: n.pres, author: n.fromName, date: n.createdAt, unread: !n.read,
      title: (n.kind === 'reply' ? 'Ответ вам: ' : 'Комментарий к вашей публикации: ') + n.text }));
    res.json(list.sort((x, y) => y.date - x.date).slice(0, 30));
  }));

  app.post('/api/social/seen', auth, run(async (req, res) => {
    await Sub.updateMany({ user: req.user._id }, { seenAt: new Date() });
    await Note.updateMany({ user: req.user._id }, { read: true });
    res.json({});
  }));
};
