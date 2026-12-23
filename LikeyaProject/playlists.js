// Плейлисты: автор собирает несколько своих публикаций на одну тему в подборку.
const mongoose = require('mongoose');
const multer = require('multer');
const { Schema } = mongoose;

const STAFF = ['Администратор', 'Модератор'];
const MAX_PER_USER = 30, MAX_ITEMS = 100;

module.exports = (app, { auth, User, isOwnerEmail, clean, grid }) => {
  const Playlist = mongoose.model('Playlist', new Schema({
    title: { type: String, required: true },
    description: String,
    cover: String,                                         // своя обложка: /files/<id> (если нет — коллаж из обложек публикаций)
    owner: { type: String, required: true, index: true },   // id автора
    items: [String]                                         // id публикаций по порядку
  }, { timestamps: true }));
  const Presentation = () => mongoose.model('Presentation');

  const isId = v => /^[a-f\d]{24}$/i.test(String(v));
  const run = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); } };
  const isStaff = u => STAFF.includes(u.role) || isOwnerEmail(u.email);
  const mineOf = (u, p) => !!u && String(u._id) === p.owner;

  // публикации, которые реально существуют, в нужном порядке
  async function resolveItems(ids, light = true) {
    const clean_ = ids.filter(isId);
    if (!clean_.length) return [];
    const docs = await Presentation().find({ _id: { $in: clean_ } }).select('title img type slides catName author authorId price date orientation').lean();
    const byId = new Map(docs.map(d => [String(d._id), d]));
    return clean_.map(i => byId.get(i)).filter(Boolean).map(d => ({ id: d._id, title: d.title, img: d.img, type: d.type, slides: d.slides, catName: d.catName, author: d.author, date: d.date, paid: d.price > 0, orientation: d.orientation === 'vertical' ? 'vertical' : 'horizontal' }));
  }
  async function ownerNames(list) {
    const users = await User.find({ _id: { $in: [...new Set(list.map(p => p.owner).filter(isId))] } }).select('fullName').lean();
    return new Map(users.map(u => [String(u._id), u.fullName || 'Автор']));
  }
  const brief = (p, names, items) => ({ id: p._id, title: p.title, description: p.description || '', cover: p.cover || '', ownerId: p.owner, ownerName: names.get(p.owner) || 'Автор', count: items.length, vCount: items.filter(i => i.orientation === 'vertical').length, hCount: items.filter(i => i.orientation !== 'vertical').length, covers: items.slice(0, 4).map(i => i.img).filter(Boolean), updatedAt: p.updatedAt });

  // проверка списка публикаций: только свои
  async function ownItems(user, raw) {
    const ids = [...new Set((Array.isArray(raw) ? raw : []).map(String).filter(isId))].slice(0, MAX_ITEMS);
    if (!ids.length) return [];
    const docs = await Presentation().find({ _id: { $in: ids } }).select('authorId authorEmail').lean();
    const ok = new Set(docs.filter(d => (d.authorId && d.authorId === String(user._id)) || (d.authorEmail && d.authorEmail === user.email)).map(d => String(d._id)));
    return ids.filter(i => ok.has(i));
  }
  const fields = body => {
    const title = clean(body.title).replace(/\s+/g, ' ').slice(0, 60);
    return { title, description: clean(body.description).slice(0, 300) };
  };

  // для главной страницы: подборки, в которых есть хотя бы одна публикация
  app.get('/api/playlists', auth, run(async (req, res) => {
    const list = await Playlist.find().sort({ updatedAt: -1 }).limit(60).lean();
    const names = await ownerNames(list), out = [];
    // одним запросом: все публикации всех подборок
    const every = await resolveItems([...new Set(list.flatMap(p => p.items))]);
    const byId = new Map(every.map(i => [String(i.id), i]));
    for (const p of list) { const items = p.items.map(i => byId.get(i)).filter(Boolean); if (items.length) out.push(brief(p, names, items)); }
    res.json(out);
  }));

  // плейлисты одного автора (пустые видит только он сам)
  app.get('/api/playlists/user/:userId', auth, run(async (req, res) => {
    if (!isId(req.params.userId)) return res.json([]);
    const mine = String(req.user._id) === req.params.userId;
    const list = await Playlist.find({ owner: req.params.userId }).sort({ updatedAt: -1 }).limit(60).lean();
    const names = await ownerNames(list), out = [];
    for (const p of list) { const items = await resolveItems(p.items); if (!items.length && !mine) continue; out.push({ ...brief(p, names, items), mine, itemIds: p.items }); }
    res.json(out);
  }));

  app.get('/api/playlists/:id', auth, run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Плейлист не найден' });
    const p = await Playlist.findById(req.params.id).lean();
    if (!p) return res.status(404).json({ message: 'Плейлист не найден' });
    const items = await resolveItems(p.items), names = await ownerNames([p]);
    res.json({ ...brief(p, names, items), items, mine: mineOf(req.user, p), canDelete: mineOf(req.user, p) || isStaff(req.user) });
  }));

  app.post('/api/playlists', auth, run(async (req, res) => {
    const f = fields(req.body);
    if (f.title.length < 2) return res.status(400).json({ message: 'Название плейлиста — от 2 символов' });
    if (await Playlist.countDocuments({ owner: String(req.user._id) }) >= MAX_PER_USER) return res.status(400).json({ message: `Можно создать не больше ${MAX_PER_USER} плейлистов` });
    const items = await ownItems(req.user, req.body.items);
    if (!items.length) return res.status(400).json({ message: 'Добавьте в плейлист хотя бы одну свою публикацию' });
    const p = await Playlist.create({ ...f, owner: String(req.user._id), items });
    res.json({ id: p._id });
  }));

  app.put('/api/playlists/:id', auth, run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Плейлист не найден' });
    const p = await Playlist.findById(req.params.id);
    if (!p) return res.status(404).json({ message: 'Плейлист не найден' });
    if (!mineOf(req.user, p)) return res.status(403).json({ message: 'Изменять плейлист может только его автор' });
    const f = fields(req.body);
    if (f.title.length < 2) return res.status(400).json({ message: 'Название плейлиста — от 2 символов' });
    const items = await ownItems(req.user, req.body.items);
    if (!items.length) return res.status(400).json({ message: 'В плейлисте должна остаться хотя бы одна публикация' });
    p.title = f.title; p.description = f.description; p.items = items;
    await p.save();
    res.json({ id: p._id });
  }));

  // ---------- своя обложка плейлиста ----------
  const coverUp = multer({ storage: multer.memoryStorage(), limits: { fileSize: 6 * 1024 * 1024, files: 1 } });
  const fileId = url => { const m = /^\/files\/([a-f\d]{24})$/i.exec(url || ''); return m ? new mongoose.Types.ObjectId(m[1]) : null; };
  const dropCover = async p => { const { bucket } = grid(); const id = fileId(p.cover); if (bucket && id) await bucket.delete(id).catch(() => {}); p.cover = undefined; };

  app.post('/api/playlists/:id/cover', auth, (req, res, next) => coverUp.single('cover')(req, res, e => e ? res.status(400).json({ message: 'Файл слишком большой (до 6 МБ)' }) : next()), run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Плейлист не найден' });
    const p = await Playlist.findById(req.params.id);
    if (!p) return res.status(404).json({ message: 'Плейлист не найден' });
    if (!mineOf(req.user, p)) return res.status(403).json({ message: 'Изменять плейлист может только его автор' });
    const f = req.file;
    if (!f || !/^image\/(jpeg|png|webp)$/.test(f.mimetype || '')) return res.status(400).json({ message: 'Выберите изображение JPG, PNG или WebP' });
    const { bucket } = grid();
    if (!bucket) return res.status(503).json({ message: 'База данных ещё подключается, повторите через минуту' });
    const id = await new Promise((resolve, reject) => { const w = bucket.openUploadStream('playlist-cover.jpg', { contentType: f.mimetype, metadata: { plId: String(p._id), path: 'playlist-cover.jpg' } }); w.on('error', reject).on('finish', () => resolve(w.id)); w.end(f.buffer); });
    await dropCover(p);
    p.cover = `/files/${id}`; await p.save();
    res.json({ cover: p.cover });
  }));

  app.delete('/api/playlists/:id/cover', auth, run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Плейлист не найден' });
    const p = await Playlist.findById(req.params.id);
    if (!p) return res.status(404).json({ message: 'Плейлист не найден' });
    if (!mineOf(req.user, p)) return res.status(403).json({ message: 'Изменять плейлист может только его автор' });
    await dropCover(p); await p.save();
    res.json({ ok: true });
  }));

  app.delete('/api/playlists/:id', auth, run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Плейлист не найден' });
    const p = await Playlist.findById(req.params.id);
    if (!p) return res.status(404).json({ message: 'Плейлист не найден' });
    if (!mineOf(req.user, p) && !isStaff(req.user)) return res.status(403).json({ message: 'Нет прав на удаление' });
    await dropCover(p);
    await p.deleteOne();
    res.json({ ok: true });
  }));
};
