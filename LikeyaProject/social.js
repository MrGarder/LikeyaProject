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

const Profile = mongoose.model('Profile', new Schema({
  user: { ...ref, unique: true }, avatar: String, cover: String,
  showLikes: { type: Boolean, default: false },       // показывать понравившееся другим
  showPurchases: { type: Boolean, default: false }    // показывать купленное другим
}));

// сколько времени пользователь провёл за материалами: одна запись на (пользователь, материал, день)
const ReadLog = mongoose.model('ReadLog', (() => {
  const x = new Schema({ user: ref, pres: ref, day: { type: String, required: true }, seconds: { type: Number, default: 0 } });
  x.index({ user: 1, pres: 1, day: 1 }, { unique: true });
  return x;
})());

// ---------- награды и звания ----------
// pub: false — награда зависит от приватных данных (покупки, донаты), чужим пользователям не показывается
const AWARDS = [
  { id: 'reader',    icon: 'fa-book-open',      name: 'Читатель',          desc: 'Часов за чтением материалов',       steps: [1, 5, 20, 50, 100],  key: 'hours',        pub: true },
  { id: 'explorer',  icon: 'fa-compass',        name: 'Первооткрыватель',  desc: 'Открыто разных материалов',          steps: [5, 25, 100, 250],    key: 'opened',       pub: true },
  { id: 'codes',     icon: 'fa-scale-balanced', name: 'Знаток Кодексов',   desc: 'Пройдено тестов',                    steps: [1, 10, 50, 200],     key: 'tests',        pub: true },
  { id: 'master',    icon: 'fa-medal',          name: 'Мастер Права',      desc: 'Верных ответов в тестах',            steps: [10, 50, 200, 500],   key: 'correct',      pub: true },
  { id: 'regular',   icon: 'fa-calendar-check', name: 'Постоянство',       desc: 'Дней, когда вы читали',              steps: [3, 7, 30, 100],      key: 'activeDays',   pub: true },
  { id: 'streak',    icon: 'fa-fire',           name: 'Огненная серия',    desc: 'Дней подряд (лучшая серия)',         steps: [3, 7, 14, 30],       key: 'bestStreak',   pub: true },
  { id: 'author',    icon: 'fa-pen-nib',        name: 'Автор',             desc: 'Опубликовано материалов',            steps: [1, 5, 15, 50],       key: 'posts',        pub: true },
  { id: 'loved',     icon: 'fa-heart',          name: 'Любимец публики',   desc: 'Лайков на ваших материалах',         steps: [5, 25, 100, 500],    key: 'likesGot',     pub: true },
  { id: 'leader',    icon: 'fa-users',          name: 'Лидер мнений',      desc: 'Подписчиков',                        steps: [3, 10, 50, 200],     key: 'followers',    pub: true },
  { id: 'talker',    icon: 'fa-comments',       name: 'Собеседник',        desc: 'Написано комментариев',              steps: [1, 10, 50, 200],     key: 'comments',     pub: true },
  { id: 'patron',    icon: 'fa-hand-holding-heart', name: 'Меценат',       desc: 'Сом отправлено в поддержку авторов', steps: [100, 1000, 10000],   key: 'donated',      pub: false },
  { id: 'collector', icon: 'fa-gem',            name: 'Коллекционер',      desc: 'Куплено материалов',                 steps: [1, 5, 20],           key: 'purchases',    pub: false }
];
const JUDGE = { id: 'judge', icon: 'fa-gavel', name: 'Верховный Судья', desc: 'Уровней наград в сумме', steps: [10, 25, 45], pub: true };
const RANKS = [[0, 'Абитуриент'], [3, 'Студент'], [7, 'Стажёр'], [12, 'Помощник юриста'], [18, 'Юрист'], [26, 'Старший юрист'], [36, 'Советник'], [48, 'Судья'], [60, 'Верховный Судья']];

const levelOf = (steps, v) => steps.filter(s => v >= s).length;
function buildAwards(m, mine) {
  const list = AWARDS.filter(a => mine || a.pub).map(a => {
    const v = m[a.key] || 0, level = levelOf(a.steps, v), next = a.steps[level];
    return { id: a.id, icon: a.icon, name: a.name, desc: a.desc, level, max: a.steps.length, value: Math.floor(v), next: next ?? null, prev: level ? a.steps[level - 1] : 0 };
  });
  // звание и «Верховный Судья» считаются только по публичным наградам: владелец и гости видят одно и то же
  const pubIds = new Set(AWARDS.filter(a => a.pub).map(a => a.id));
  const sum = list.filter(a => pubIds.has(a.id)).reduce((n, a) => n + a.level, 0);
  const jl = levelOf(JUDGE.steps, sum), jn = JUDGE.steps[jl];
  list.push({ id: JUDGE.id, icon: JUDGE.icon, name: JUDGE.name, desc: JUDGE.desc, level: jl, max: JUDGE.steps.length, value: sum, next: jn ?? null, prev: jl ? JUDGE.steps[jl - 1] : 0 });
  const points = sum;
  let rank = RANKS[0], nextRank = null;
  RANKS.forEach((r, i) => { if (points >= r[0]) { rank = r; nextRank = RANKS[i + 1] || null; } });
  return { awards: list, points, rank: rank[1], nextRank: nextRank && { name: nextRank[1], at: nextRank[0] } };
}

const dayKey = d => new Date(d).toISOString().slice(0, 10);

// Ссылки в комментариях запрещены (в том числе записанные без http: «site.com», «t.me/…», «сайт.рф»)
const TLD = 'com|net|org|info|biz|ru|kg|kz|uz|ua|by|su|рф|io|me|co|tv|ly|cc|ws|gg|ai|app|dev|xyz|site|online|link|club|shop|store|top|vip|tech|live|fun|pro|tk|ge|am|az|de|fr|uk|us|eu';
const LINK_RE = new RegExp('(https?:\\/\\/|ftp:\\/\\/|www\\.|(?:^|[^\\p{L}\\p{N}_-])(?:t|wa|vk|ig)\\.(?:me|com|cc)\\/|[\\p{L}\\p{N}-]+\\.(?:' + TLD + ')(?![\\p{L}\\p{N}]))', 'iu');
const hasLink = t => LINK_RE.test(String(t).replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, '').replace(/\s*\[?\(?(?:точка|dot)\)?\]?\s*/gi, '.'));

module.exports = (app, { auth, Presentation, User, push, sec }) => {
  const commentPushed = new Map();   // не чаще одного уведомления в минуту от человека под одной публикацией
  const likePushed = new Map();   // чтобы повторные «лайк / убрать лайк» не засыпали автора уведомлениями
  const run = fn => async (req, res) => {
    try { await fn(req, res); } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); }
  };
  // гости тоже видят счётчики
  const maybe = (req, res, next) => req.headers.authorization ? auth(req, res, next) : next();
  const getPres = async id => Types.ObjectId.isValid(id) ? Presentation.findById(id).select('authorEmail title') : null;

  // ---------- время за чтением ----------
  // сервер не верит клиенту на слово: за один запрос нельзя добавить больше времени, чем прошло с прошлого
  const lastRead = new Map();
  app.post('/api/social/reading', auth, run(async (req, res) => {
    const p = await getPres(String(req.body.presId));
    if (!p) return res.status(404).json({ message: 'Материал не найден' });
    const uid = String(req.user._id), now = Date.now(), prev = lastRead.get(uid);
    const cap = prev ? Math.min(120, Math.ceil((now - prev) / 1000) + 2) : 30;
    lastRead.set(uid, now);
    const sec = Math.max(0, Math.min(cap, Math.floor(Number(req.body.seconds)) || 0));
    await ReadLog.updateOne({ user: req.user._id, pres: p._id, day: dayKey(now) }, { $inc: { seconds: sec } }, { upsert: true });
    res.json({});
  }));

  // приватность: кто видит «Купленные» и «Лайки»
  app.put('/api/social/settings', auth, run(async (req, res) => {
    const set = {};
    for (const k of ['showLikes', 'showPurchases']) if (req.body[k] !== undefined) set[k] = req.body[k] === true;
    await Profile.updateOne({ user: req.user._id }, set, { upsert: true });
    res.json({});
  }));

  // все числа для статистики и наград одного пользователя
  async function metrics(u) {
    const uid = u._id;
    const [logs, myPosts, followers, comments, purchases, donated] = await Promise.all([
      ReadLog.find({ user: uid }).select('pres day seconds').lean(),
      Presentation.find({ authorEmail: u.email }).select('_id').lean(),
      Sub.countDocuments({ author: uid }),
      Comment.countDocuments({ user: uid }),
      mongoose.model('Purchase').countDocuments({ user: uid }),
      mongoose.model('Donation').aggregate([{ $match: { from: uid } }, { $group: { _id: null, n: { $sum: '$amount' } } }])
    ]);
    const likesGot = myPosts.length ? await Like.countDocuments({ pres: { $in: myPosts.map(p => p._id) } }) : 0;

    const days = new Map(), byPres = new Map();
    let readSeconds = 0;
    for (const l of logs) {
      readSeconds += l.seconds;
      days.set(l.day, (days.get(l.day) || 0) + l.seconds);
      byPres.set(String(l.pres), (byPres.get(String(l.pres)) || 0) + l.seconds);
    }
    // серии дней подряд
    const sorted = [...days.keys()].sort();
    let best = 0, chain = 0, prevT = null;
    for (const d of sorted) {
      const t = Date.parse(d + 'T00:00:00Z');
      chain = prevT !== null && t - prevT === 86400000 ? chain + 1 : 1;
      best = Math.max(best, chain); prevT = t;
    }
    let streak = 0;
    for (let t = Date.parse(dayKey(Date.now()) + 'T00:00:00Z'), first = true; ; t -= 86400000, first = false) {
      if (days.has(dayKey(t))) streak++;
      else if (!first) break;
      else continue;   // сегодня ещё не читал — серия считается со вчера
    }
    const week = [];
    for (let i = 6; i >= 0; i--) { const d = dayKey(Date.now() - i * 86400000); week.push({ day: d, seconds: days.get(d) || 0 }); }

    let topCategory = null, topMaterial = null;
    if (byPres.size) {
      const items = await Presentation.find({ _id: { $in: [...byPres.keys()] } }).select('title catName').lean();
      const cats = new Map();
      for (const it of items) if (it.catName) cats.set(it.catName, (cats.get(it.catName) || 0) + byPres.get(String(it._id)));
      const c = [...cats.entries()].sort((a, b) => b[1] - a[1])[0];
      if (c) topCategory = c[0];
      const t = items.sort((a, b) => byPres.get(String(b._id)) - byPres.get(String(a._id)))[0];
      if (t) topMaterial = { id: t._id, title: t.title, seconds: byPres.get(String(t._id)) };
    }
    const st = u.stats || {};
    return {
      hours: readSeconds / 3600, readSeconds, opened: byPres.size, activeDays: days.size, streak, bestStreak: best,
      avgPerDay: days.size ? Math.round(readSeconds / days.size) : 0, weekSeconds: week.reduce((n, d) => n + d.seconds, 0), todaySeconds: days.get(dayKey(Date.now())) || 0,
      week, topCategory, topMaterial,
      tests: st.total || 0, correct: st.correct || 0, wrong: st.wrong || 0,
      posts: myPosts.length, likesGot, followers, comments, purchases, donated: donated[0]?.n || 0
    };
  }

  app.get('/api/social/stats', maybe, run(async (req, res) => {
    const out = {};
    const at = id => out[id] ||= { likes: 0, comments: 0, liked: false };
    const count = M => M.aggregate([{ $group: { _id: '$pres', n: { $sum: 1 } } }]);
    (await count(Like)).forEach(x => at(x._id).likes = x.n);
    (await count(Comment)).forEach(x => at(x._id).comments = x.n);
    if (req.user) (await Like.find({ user: req.user._id })).forEach(l => at(l.pres).liked = true);
    res.json(out);
  }));

  app.post('/api/social/like/:id', auth, sec.limit('like', 60, 60e3), run(async (req, res) => {
    if (!await getPres(req.params.id)) return res.status(404).json({ message: 'Материал не найден' });
    const q = { user: req.user._id, pres: req.params.id };
    if (!(await Like.deleteOne(q)).deletedCount) {
      await Like.updateOne(q, q, { upsert: true });
      const p = await getPres(req.params.id), owner = p?.authorEmail && await User.findOne({ email: p.authorEmail }).select('_id');
      const key = req.user._id + ':' + p?._id;
      if (owner && String(owner._id) !== String(req.user._id) && Date.now() - (likePushed.get(key) || 0) > 3600e3) {
        likePushed.set(key, Date.now());
        push.send([owner._id], { title: 'Новый лайк ❤', body: `${req.user.fullName || 'Пользователь'} оценил(а) «${p.title}»`, url: `/?post=${p._id}`, tag: 'like-' + p._id });
      }
    }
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

  app.post('/api/social/comment-like/:id', auth, sec.limit('comment-like', 60, 60e3), run(async (req, res) => {
    const c = Types.ObjectId.isValid(req.params.id) && await Comment.findById(req.params.id);
    if (!c) return res.status(404).json({ message: 'Комментарий не найден' });
    const q = { user: req.user._id, comment: c._id };
    let liked = false;
    if (!(await CommentLike.deleteOne(q)).deletedCount) { await CommentLike.updateOne(q, q, { upsert: true }); liked = true; }
    res.json({ liked, likes: await CommentLike.countDocuments({ comment: c._id }) });
  }));

  app.post('/api/social/comments/:id', auth, sec.limit('comment', 8, 60e3), sec.limit('comment-day', 200, 24 * 3600e3), run(async (req, res) => {
    const p = await getPres(req.params.id);
    const text = String(req.body.text || '').trim().slice(0, 1000);
    if (!p || !text) return res.status(400).json({ message: 'Напишите комментарий' });
    if (hasLink(text)) return res.status(400).json({ message: 'Ссылки в комментариях отправлять нельзя. Уберите ссылку и отправьте комментарий ещё раз.' });
    const to = Types.ObjectId.isValid(req.body.replyTo) ? await Comment.findOne({ _id: req.body.replyTo, pres: p._id }) : null;
    const name = req.user.fullName || 'Пользователь';
    await Comment.create({ parent: to ? to.parent || to._id : undefined, replyName: to?.name, pres: p._id, user: req.user._id, name, text });
    const me = String(req.user._id), targets = new Map();
    const owner = p.authorEmail && await User.findOne({ email: p.authorEmail }).select('_id');
    if (owner) targets.set(String(owner._id), 'comment');
    if (to) targets.set(String(to.user), 'reply');
    targets.delete(me);
    for (const [user, kind] of targets) await Note.create({ user, kind, fromName: name, pres: p._id, text: text.slice(0, 80) });
    const key = me + ':' + p._id, quiet = Date.now() - (commentPushed.get(key) || 0) < 60e3;
    if (!quiet) commentPushed.set(key, Date.now());
    if (!quiet) for (const [user, kind] of targets) push.send([user], { title: kind === 'reply' ? `${name} ответил(а) вам` : `${name} прокомментировал(а) вашу публикацию`, body: text, url: `/?post=${p._id}`, tag: 'comment-' + p._id });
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
    const posts = await Presentation.find({ authorEmail: u.email }).select('title img type donations donationGoal').sort({ _id: -1 });
    const people = async (q, field) => {
      const ids = (await Sub.find(q)).map(s => s[field]);
      const pics = new Map((await Profile.find({ user: { $in: ids } }).select('user avatar')).map(x => [String(x.user), x.avatar]));
      return (await User.find({ _id: { $in: ids } }).select('fullName')).map(x => ({ id: x._id, name: x.fullName || 'Пользователь', avatar: pics.get(String(x._id)) }));
    };
    const mine = !!req.user && String(req.user._id) === String(u._id);
    const pic = await Profile.findOne({ user: u._id });
    const showLikes = mine || !!pic?.showLikes, showPurchases = mine || !!pic?.showPurchases;

    // понравившееся: только владельцу или если он открыл это в настройках
    const liked = showLikes ? await Presentation.find({ _id: { $in: (await Like.find({ user: u._id })).map(l => l.pres) } }).select('title img type') : null;
    // купленное: то же самое
    let purchased = null;
    if (showPurchases) {
      const buys = await mongoose.model('Purchase').find({ user: u._id }).sort({ _id: -1 }).lean();
      const byId = new Map((await Presentation.find({ _id: { $in: buys.map(b => b.pres) } }).select('title img type')).map(p => [String(p._id), p]));
      purchased = buys.filter(b => byId.has(String(b.pres))).map(b => { const p = byId.get(String(b.pres)); return { id: p._id, title: p.title, img: p.img, type: p.type }; });
    }
    // донатные: материалы автора, на которые он собирает поддержку, — видны всем
    const donPosts = posts.filter(p => p.donations);
    const sums = donPosts.length ? await mongoose.model('Donation').aggregate([{ $match: { pres: { $in: donPosts.map(p => p._id) } } }, { $group: { _id: '$pres', total: { $sum: '$amount' }, count: { $sum: 1 } } }]) : [];
    const sumOf = new Map(sums.map(x => [String(x._id), x]));
    const m = await metrics(u);
    const aw = buildAwards(m, mine);

    res.json({
      avatar: pic?.avatar, cover: pic?.cover,
      id: u._id, name: u.fullName || 'Пользователь', username: u.username || '', role: u.role, mine, banned: !!u.banned,
      stats: mine ? { total: m.tests, correct: m.correct, wrong: m.wrong, readSeconds: m.readSeconds, weekSeconds: m.weekSeconds, todaySeconds: m.todaySeconds, opened: m.opened,
        activeDays: m.activeDays, streak: m.streak, bestStreak: m.bestStreak, avgPerDay: m.avgPerDay, week: m.week, topCategory: m.topCategory, topMaterial: m.topMaterial, comments: m.comments } : undefined,
      favoritesCount: mine ? (u.favorites || []).length : undefined,
      privacy: mine ? { showLikes: !!pic?.showLikes, showPurchases: !!pic?.showPurchases } : undefined,
      awards: aw.awards, rank: aw.rank, nextRank: aw.nextRank, points: aw.points,
      subscribed: !!req.user && !!await Sub.exists({ user: req.user._id, author: u._id }),
      followers: await people({ author: u._id }, 'user'), following: await people({ user: u._id }, 'author'),
      likes: m.likesGot,
      posts: posts.map(p => ({ id: p._id, title: p.title, img: p.img, type: p.type })),
      donatePosts: donPosts.map(p => { const s = sumOf.get(String(p._id)); return { id: p._id, title: p.title, img: p.img, type: p.type, goal: p.donationGoal || 0, total: s?.total || 0, count: s?.count || 0 }; }),
      purchased, liked: liked && liked.map(p => ({ id: p._id, title: p.title, img: p.img, type: p.type }))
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
