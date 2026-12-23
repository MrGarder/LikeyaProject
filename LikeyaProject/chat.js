// Чаты: два закреплённых общих чата (русский и английский) и личные переписки.
// Сообщения: текст, фото, видео, голосовые, файлы и публикации сайта. Подгружаются опросом (без сокетов).
const fs = require('fs');
const os = require('os');
const path = require('path');
const multer = require('multer');
const mongoose = require('mongoose');
const { Schema } = mongoose;

const ROOMS = {
  ru: { title: 'Русский чат', desc: 'Общение на русском языке' },
  en: { title: 'English chat', desc: 'Talk to everyone in English' }
};
const MAX_TEXT = 1000;
const STAFF = ['Администратор', 'Модератор'];
const MIME = {
  image: new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']),
  video: new Set(['video/mp4', 'video/webm', 'video/quicktime']),
  audio: new Set(['audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/x-m4a', 'audio/m4a', 'audio/ogg', 'audio/webm', 'audio/wav', 'audio/x-wav'])
};
const DOC_EXT = new Set(['pdf', 'zip', 'rar', '7z', 'txt', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'rtf', 'csv', 'odt', 'ods', 'odp']);
const LIMIT = { image: 12, video: 25, audio: 10, file: 15 };       // МБ на один файл
const DAY_QUOTA = 150 * 1024 * 1024;                                // загрузок на человека за сутки

module.exports = (app, { auth, User, isOwnerEmail, sec, grid, sendGridFile, push }) => {
  const Msg = mongoose.model('ChatMessage', (() => {
    const s = new Schema({
      room: { type: String, required: true }, user: { type: Schema.Types.ObjectId, required: true }, name: String,
      text: { type: String, default: '' },
      files: [{ _id: false, id: String, kind: String, name: String, size: Number, mime: String, w: Number, h: Number, dur: Number }],
      editedAt: Date,
      pres: String                                                  // id опубликованного на сайте материала
    }, { timestamps: true });
    s.index({ room: 1, _id: -1 });
    return s;
  })());
  const DM = mongoose.model('ChatDM', (() => {
    const s = new Schema({ a: Schema.Types.ObjectId, b: Schema.Types.ObjectId, lastText: String, lastAt: { type: Date, default: Date.now }, lastFrom: Schema.Types.ObjectId, wipedAt: Date, unreadA: { type: Number, default: 0 }, unreadB: { type: Number, default: 0 } });
    s.index({ a: 1, b: 1 }, { unique: true });
    s.index({ a: 1, lastAt: -1 }); s.index({ b: 1, lastAt: -1 });
    return s;
  })());
  const Read = mongoose.model('ChatRead', (() => {
    const s = new Schema({ user: Schema.Types.ObjectId, room: String, at: Date });
    s.index({ user: 1, room: 1 }, { unique: true });
    return s;
  })());
  const Presentation = () => mongoose.model('Presentation');

  const isId = v => /^[a-f\d]{24}$/i.test(String(v));
  const isStaff = u => STAFF.includes(u.role) || isOwnerEmail(u.email);
  const run = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error(e); res.status(e.status || 500).json({ message: e.status ? e.message : 'Ошибка сервера' }); } };
  const text = v => String(v ?? '').replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX_TEXT);
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const num = v => { const n = Math.round(Number(v)); return n > 0 && n < 100000 ? n : undefined; };
  const people = async ids => new Map((await User.find({ _id: { $in: [...new Set(ids.map(String))] } }).select('fullName username banned').lean()).map(u => [String(u._id), u]));
  const mb = n => n * 1024 * 1024;

  const previewOf = m => {
    if (m.text) return m.text.slice(0, 120);
    const f = (m.files || [])[0];
    if (f) { const base = { image: '📷 Фото', video: '🎬 Видео', audio: '🎤 Голосовое сообщение', file: '📎 ' + (f.name || 'Файл') }[f.kind] || '📎 Файл'; return m.files.length > 1 ? `${base} и ещё ${m.files.length - 1}` : base; }
    return m.pres ? '📚 Публикация' : '';
  };

  // публикации, на которые ссылаются сообщения
  async function presFor(list) {
    const ids = [...new Set(list.map(m => m.pres).filter(isId))];
    if (!ids.length) return new Map();
    const docs = await Presentation().find({ _id: { $in: ids } }).select('title img type slides author price orientation').lean();
    return new Map(docs.map(d => [String(d._id), { id: String(d._id), title: d.title, img: d.img, type: d.type, slides: d.slides, author: d.author, paid: d.price > 0, orientation: d.orientation || 'horizontal' }]));
  }

  // доступ к чату: общий (ru / en) или личный (id переписки, где вы участник)
  async function access(room, me) {
    if (ROOMS[room]) return { key: room, dm: null };
    if (!isId(room)) return null;
    const g = await Group.findOne({ _id: room, members: String(me) });
    if (g) return { key: 'g:' + g._id, dm: null, group: g };
    const dm = await DM.findById(room);
    if (!dm || ![String(dm.a), String(dm.b)].includes(String(me))) return null;
    return { key: 'dm:' + dm._id, dm };
  }
  const shape = (m, p, me, canMod, pm) => ({
    id: m._id, userId: m.user, name: p?.fullName || m.name || 'Пользователь', username: p?.username || '', text: m.text || '', at: m.createdAt, edited: !!m.editedAt,
    files: (m.files || []).map(f => ({ id: f.id, kind: f.kind, name: f.name, size: f.size, mime: f.mime, w: f.w, h: f.h, dur: f.dur, url: `/api/chat/file/${f.id}` })),
    pres: m.pres ? (pm && pm.get(m.pres)) || { id: m.pres, gone: true } : null,
    mine: String(m.user) === String(me), canDelete: String(m.user) === String(me) || canMod
  });

  // ---------- загрузка файлов ----------
  const up = multer({
    storage: multer.diskStorage({ destination: os.tmpdir(), filename: (req, f, cb) => cb(null, 'lk-' + Date.now() + '-' + Math.random().toString(36).slice(2)) }),
    limits: { fileSize: mb(25), files: 10 }
  });
  const cleanup = files => Promise.all((files || []).map(f => fs.promises.unlink(f.path).catch(() => {})));
  const takeFiles = (req, res, next) => up.array('files', 10)(req, res, err => {
    if (!err) return next();
    cleanup(req.files);
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Файл слишком большой (до 25 МБ)' : (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') ? 'За раз можно отправить не больше 10 файлов' : 'Не удалось загрузить файлы';
    res.status(400).json({ message: msg });
  });
  const kindOf = f => {
    const mime = String(f.mimetype || '').split(';')[0].trim().toLowerCase(), ext = path.extname(f.originalname || '').slice(1).toLowerCase();
    for (const k of ['image', 'video', 'audio']) if (MIME[k].has(mime)) return { kind: k, mime };
    if (DOC_EXT.has(ext) && !/html|xml|svg|javascript/.test(mime)) return { kind: 'file', mime: 'application/octet-stream' };
    return null;
  };
  const safeName = n => String(n || 'file').replace(/[\\/\r\n"<>]/g, '_').slice(0, 120);
  function store(f, room, me, kind, mime) {
    const { bucket } = grid();
    if (!bucket) throw Object.assign(new Error('База данных ещё подключается, повторите через несколько секунд'), { status: 503 });
    return new Promise((resolve, reject) => {
      const w = bucket.openUploadStream(safeName(f.originalname), { contentType: mime, metadata: { chat: room, user: String(me), kind } });
      fs.createReadStream(f.path).on('error', reject).pipe(w).on('error', reject).on('finish', () => resolve(w.id));
    });
  }
  // вложения из переписки с нерассмотренной жалобой не стираем — это доказательство
  const dropFiles = async ids => {
    const { bucket } = grid();
    if (!bucket || !ids.length) return;
    const open = (await mongoose.model('Report').find({ status: 'open', type: 'message' }).select('_id').lean()).map(r => r._id);
    const held = new Set((await mongoose.model('ReportChat').find({ report: { $in: open }, files: { $in: ids.map(String) } }).select('files').lean()).flatMap(x => x.files));
    for (const id of ids) if (!held.has(String(id))) await bucket.delete(new mongoose.Types.ObjectId(id)).catch(() => {});
  };

  // ---------- блокировки и настройки чата (звук, закрепление) ----------
  const Block = mongoose.model('ChatBlock', (() => {
    const s = new Schema({ user: String, target: String });
    s.index({ user: 1, target: 1 }, { unique: true }); s.index({ target: 1 });
    return s;
  })());
  const Pref = mongoose.model('ChatPref', (() => {
    const s = new Schema({ user: String, room: String, muted: Boolean, mutedUntil: Date, notify: Boolean, pinned: Boolean });
    s.index({ user: 1, room: 1 }, { unique: true }); s.index({ room: 1, notify: 1 });
    return s;
  })());
  const isMuted = p => !!p && (p.muted === true || (p.mutedUntil && p.mutedUntil > new Date()));
  const blocked = async (user, target) => !!(await Block.exists({ user: String(user), target: String(target) }));
  const prefsOf = async me => new Map((await Pref.find({ user: String(me) }).lean()).map(p => [p.room, p]));
  const flags = (p, key) => ({ muted: ROOMS[key] ? !p?.notify : isMuted(p), pinned: !!p?.pinned });

  // кому прислать уведомление о новом сообщении
  async function notify(acc, msg, me) {
    const sender = String(me._id), body = previewOf(msg), name = me.fullName || 'Пользователь';
    let to = [], title = name, room = acc.key.replace(/^(dm|g):/, '');
    if (acc.dm) to = [String(acc.dm.a) === sender ? String(acc.dm.b) : String(acc.dm.a)];
    else if (acc.group) { to = acc.group.members.filter(id => id !== sender); title = `${name} · ${acc.group.title}`; }
    else {   // общие чаты: только тем, кто сам включил уведомления
      to = (await Pref.find({ room: acc.key, notify: true }).select('user').lean()).map(p => p.user).filter(id => id !== sender);
      title = `${name} · ${ROOMS[acc.key].title}`;
    }
    if (!to.length) return;
    const off = new Set((await Block.find({ target: sender, user: { $in: to } }).lean()).map(b => b.user));
    if (!ROOMS[acc.key]) (await Pref.find({ room: acc.key, user: { $in: to } }).lean()).filter(isMuted).forEach(p => off.add(p.user));
    push.send(to.filter(id => !off.has(id)), { title, body, url: `/chats.html?chat=${room}`, tag: 'chat-' + room });
  }

  // стереть сообщения и вложения чата
  async function wipe(key) {
    const list = await Msg.find({ room: key }).select('files.id').lean();
    await dropFiles(list.flatMap(m => (m.files || []).map(f => f.id)));
    await Msg.deleteMany({ room: key });
  }

  // ---------- группы ----------
  const Group = mongoose.models.ChatGroup || mongoose.model('ChatGroup', new mongoose.Schema({ title: String, owner: String, members: { type: [String], index: true }, admins: [String], about: String, photo: String,
    lastText: String, lastAt: { type: Date, default: Date.now }, lastFrom: String, wipedAt: Date }));
  const groupInfo = g => ({ id: String(g._id), name: g.title, group: true, count: g.members.length, photo: g.photo ? `/api/chat/group/${g._id}/photo?v=${g.photo}` : '' });
  const titleOf = v => String(v || '').trim().slice(0, 60);
  const myGroup = async req => isId(req.params.id) ? Group.findOne({ _id: req.params.id, members: String(req.user._id) }) : null;
  const noGroup = res => res.status(404).json({ message: 'Группа не найдена' });
  app.post('/api/chat/group', auth, sec.limit('chat-group', 10, 3600e3), run(async (req, res) => {
    const title = titleOf(req.body.title), me = String(req.user._id);
    if (!title) return res.status(400).json({ message: 'Введите название группы' });
    const g = await Group.create({ title, owner: me, members: [me] });
    res.json({ id: g._id });
  }));
  app.get('/api/chat/group/:id', auth, run(async (req, res) => {
    const g = await myGroup(req); if (!g) return noGroup(res);
    const pm = await people(g.members);
    res.json({ ...groupInfo(g), about: g.about || '', admins: g.admins, owner: g.owner, me: String(req.user._id), members: g.members.map(id => ({ id, name: pm.get(id)?.fullName || 'Пользователь' })) });
  }));
  const manages = (g, id) => g.owner === id || g.admins.includes(id);
  app.get('/api/chat/group/:id/photo', auth, run(async (req, res) => {
    const g = await myGroup(req), { filesCol } = grid();
    const file = g && g.photo && filesCol && await filesCol.findOne({ _id: new mongoose.Types.ObjectId(g.photo) });
    if (!file) return res.status(404).end();
    await sendGridFile(req, res, file);
  }));
  app.post('/api/chat/group/:id/photo', auth, sec.limit('chat-group-edit', 60, 3600e3), takeFiles, run(async (req, res) => {
    try {
      const g = await myGroup(req), me = String(req.user._id), f = (req.files || [])[0];
      if (!g) return noGroup(res);
      const k = f && kindOf(f);
      if (!manages(g, me) || k?.kind !== 'image' || f.size > mb(6)) return res.status(400).json({ message: 'Нужна картинка до 6 МБ, менять может только админ' });
      const old = g.photo;
      g.photo = String(await store(f, 'gphoto:' + g._id, me, 'image', k.mime)); await g.save();
      if (old) await dropFiles([old]);
      res.json({ ok: true });
    } finally { await cleanup(req.files); }
  }));
  // rename, about, remove (владелец и админы), admin (только владелец), add (любой участник), leave
  app.post('/api/chat/group/:id/:action', auth, sec.limit('chat-group-edit', 60, 3600e3), run(async (req, res) => {
    const g = await myGroup(req); if (!g) return noGroup(res);
    const me = String(req.user._id), { action } = req.params, user = String(req.body.user || ''), boss = g.owner === me;
    const deny = m => res.status(400).json({ message: m });
    const can = manages(g, me);
    if (action === 'about' && can) g.about = String(req.body.about || '').trim().slice(0, 255);
    else if (action === 'admin' && boss && g.members.includes(user) && user !== me) { if (g.admins.includes(user)) g.admins.pull(user); else g.admins.push(user); }
    else if (action === 'rename' && can) { if (!titleOf(req.body.title)) return deny('Введите название'); g.title = titleOf(req.body.title); }
    else if (action === 'add') {
      if (!isId(user) || !(await User.exists({ _id: user, banned: { $ne: true } }))) return deny('Пользователь не найден');
      if (g.members.length >= 100) return deny('В группе уже 100 участников');
      if (await blocked(user, me)) return deny('Этого пользователя нельзя добавить');
      if (!g.members.includes(user)) g.members.push(user);
    } else if (action === 'remove' && can && user !== me && user !== g.owner && (boss || !g.admins.includes(user))) { g.members.pull(user); g.admins.pull(user); }
    else if (action === 'leave') { g.members.pull(me); g.admins.pull(me); if (boss) g.owner = g.admins[0] || g.members[0] || ''; }
    else return res.status(403).json({ message: 'Нет прав' });
    if (g.members.length) await g.save(); else await g.deleteOne();
    res.json({ ok: true });
  }));

  // ---------- список чатов ----------
  app.get('/api/chat/list', auth, run(async (req, res) => {
    const me = req.user._id;
    const rooms = [], prefs = await prefsOf(me);
    for (const [key, r] of Object.entries(ROOMS)) {
      const last = await Msg.findOne({ room: key }).sort({ _id: -1 }).lean();
      const rd = await Read.findOneAndUpdate({ user: me, room: key }, { $setOnInsert: { at: new Date() } }, { upsert: true, new: true });
      const unread = await Msg.countDocuments({ room: key, createdAt: { $gt: rd.at }, user: { $ne: me } });
      rooms.push({ id: key, title: r.title, desc: r.desc, ...flags(prefs.get(key), key), unread, last: last ? { name: (await people([last.user])).get(String(last.user))?.fullName || last.name, text: previewOf(last), at: last.createdAt } : null });
    }
    const dms = await DM.find({ $or: [{ a: me }, { b: me }], lastText: { $exists: true } }).sort({ lastAt: -1 }).limit(100).lean();
    const pm = await people(dms.map(d => String(d.a) === String(me) ? d.b : d.a));
    const list = dms.map(d => {
      const isA = String(d.a) === String(me), pid = String(isA ? d.b : d.a), p = pm.get(pid);
      return { id: d._id, ...flags(prefs.get('dm:' + d._id), 'dm:' + d._id), peer: { id: pid, name: p?.fullName || 'Пользователь', username: p?.username || '', banned: !!p?.banned }, last: { text: d.lastText, at: d.lastAt, mine: String(d.lastFrom) === String(me) }, unread: isA ? d.unreadA : d.unreadB };
    });
    for (const g of await Group.find({ members: String(me) }).limit(100).lean()) {
      const key = 'g:' + g._id;
      const rd = await Read.findOneAndUpdate({ user: me, room: key }, { $setOnInsert: { at: new Date() } }, { upsert: true, new: true });
      list.push({ id: g._id, ...flags(prefs.get(key), key), peer: groupInfo(g), last: { text: g.lastText || 'Группа создана', at: g.lastAt, mine: String(g.lastFrom) === String(me) },
        unread: await Msg.countDocuments({ room: key, createdAt: { $gt: rd.at }, user: { $ne: me } }) });
    }
    // «очищено у меня»: старый текст в списке не показываем
    const cleared = new Map((await Clear.find({ user: String(me) }).lean()).map(c => [c.room, c.from]));
    for (const d of list) {
      const from = cleared.get((d.peer.group ? 'g:' : 'dm:') + d.id);
      if (from && from.getTimestamp() >= new Date(d.last.at) - 1000) d.last = { text: 'Чат очищен', at: d.last.at, mine: false };
    }
    list.sort((x, y) => y.pinned - x.pinned || new Date(y.last.at) - new Date(x.last.at));
    res.json({ rooms, dms: list, unreadTotal: list.reduce((n, d) => n + (d.muted ? 0 : d.unread), 0) });
  }));

  app.get('/api/chat/unread', auth, run(async (req, res) => {
    const me = String(req.user._id);
    const dms = await DM.find({ $or: [{ a: me }, { b: me }] }).select('a unreadA unreadB').lean();
    const prefs = await prefsOf(me);
    res.json({ count: dms.reduce((n, d) => n + (isMuted(prefs.get('dm:' + d._id)) ? 0 : String(d.a) === me ? d.unreadA : d.unreadB), 0) });
  }));

  // ---------- сообщения ----------
  const Clear = mongoose.models.ChatClear || mongoose.model('ChatClear', new mongoose.Schema({ user: String, room: String, from: mongoose.Schema.Types.ObjectId }));
  app.post('/api/chat/clear/:room', auth, run(async (req, res) => {
    const acc = await access(req.params.room, req.user._id);
    if (!acc) return res.status(404).json({ message: 'Чат не найден' });
    await Clear.updateOne({ user: String(req.user._id), room: String(acc.key) }, { from: new mongoose.Types.ObjectId() }, { upsert: true });
    res.json({ ok: true });
  }));

  // звук и закрепление. mute: 0 — включить уведомления, -1 — выключить навсегда, число — на столько часов
  app.post('/api/chat/pref/:room', auth, sec.limit('chat-pref', 120, 3600e3), run(async (req, res) => {
    const me = String(req.user._id), acc = await access(req.params.room, me);
    if (!acc) return res.status(404).json({ message: 'Чат не найден' });
    const set = {};
    if (req.body.mute !== undefined) {
      const h = Number(req.body.mute);
      if (ROOMS[acc.key]) set.notify = h === 0;
      else { set.muted = h === -1; set.mutedUntil = h > 0 ? new Date(Date.now() + Math.min(h, 720) * 3600e3) : null; }
    }
    if (req.body.pinned !== undefined) set.pinned = req.body.pinned === true;
    await Pref.updateOne({ user: me, room: acc.key }, set, { upsert: true });
    res.json({ ok: true });
  }));

  app.post('/api/chat/block/:userId', auth, sec.limit('chat-block', 60, 3600e3), run(async (req, res) => {
    const to = String(req.params.userId), me = String(req.user._id);
    if (!isId(to) || to === me) return res.status(400).json({ message: 'Нельзя заблокировать' });
    if (req.body.block === true) await Block.updateOne({ user: me, target: to }, {}, { upsert: true });
    else await Block.deleteOne({ user: me, target: to });
    res.json({ ok: true });
  }));

  // очистить у всех: в личном чате — любой из двоих, в группе — создатель и админы
  app.post('/api/chat/wipe/:room', auth, sec.limit('chat-wipe', 30, 3600e3), run(async (req, res) => {
    const me = String(req.user._id), acc = await access(req.params.room, me);
    if (!acc) return res.status(404).json({ message: 'Чат не найден' });
    if (!acc.dm && !(acc.group && manages(acc.group, me))) return res.status(403).json({ message: 'Нет прав' });
    // заблокированный не может стереть переписку у того, кто его заблокировал
    if (acc.dm && await blocked(String(acc.dm.a) === me ? acc.dm.b : acc.dm.a, me)) return res.status(403).json({ message: 'Пользователь вас заблокировал' });
    await wipe(acc.key);
    const set = { lastText: 'Чат очищен', wipedAt: new Date() };
    if (acc.dm) await DM.updateOne({ _id: acc.dm._id }, { ...set, unreadA: 0, unreadB: 0 });
    else await Group.updateOne({ _id: acc.group._id }, set);
    res.json({ ok: true });
  }));

  // удалить чат целиком: личный — у обоих, группу — только создатель
  app.delete('/api/chat/room/:room', auth, sec.limit('chat-wipe', 30, 3600e3), run(async (req, res) => {
    const me = String(req.user._id), acc = await access(req.params.room, me);
    if (!acc) return res.status(404).json({ message: 'Чат не найден' });
    if (!acc.dm && !(acc.group && acc.group.owner === me)) return res.status(403).json({ message: 'Нет прав' });
    if (acc.dm && await blocked(String(acc.dm.a) === me ? acc.dm.b : acc.dm.a, me)) return res.status(403).json({ message: 'Пользователь вас заблокировал' });
    await wipe(acc.key);
    if (acc.dm) await DM.deleteOne({ _id: acc.dm._id });
    else { if (acc.group.photo) await dropFiles([acc.group.photo]); await Group.deleteOne({ _id: acc.group._id }); }
    await Promise.all([Pref.deleteMany({ room: acc.key }), Read.deleteMany({ room: acc.key }), Clear.deleteMany({ room: acc.key })]);
    res.json({ ok: true });
  }));

  app.get('/api/chat/messages/:room', auth, run(async (req, res) => {
    const me = req.user._id, acc = await access(req.params.room, me);
    if (!acc) return res.status(404).json({ message: 'Чат не найден' });
    const { after, before } = req.query;
    let list, more = false;
    const cl = await Clear.findOne({ user: String(me), room: String(acc.key) }).lean();
    const base = { room: acc.key }; if (cl) base._id = { $gt: cl.from };
    if (isId(after)) list = await Msg.find({ $and: [base, { _id: { $gt: after } }] }).sort({ _id: 1 }).limit(100).lean();
    else {
      const q = isId(before) ? { $and: [base, { _id: { $lt: before } }] } : base;
      list = await Msg.find(q).sort({ _id: -1 }).limit(41).lean();
      more = list.length > 40; list = list.slice(0, 40).reverse();
    }
    if (!isId(before)) {
      if (acc.dm) await DM.updateOne({ _id: acc.dm._id }, { [String(acc.dm.a) === String(me) ? 'unreadA' : 'unreadB']: 0 });
      else await Read.updateOne({ user: me, room: acc.key }, { at: new Date() }, { upsert: true });
    }
    const pm = await people(list.map(m => m.user)), prm = await presFor(list);
    const canMod = isStaff(req.user) && !acc.dm && !acc.group;
    const out = { messages: list.map(m => shape(m, pm.get(String(m.user)), me, canMod, prm)), more };
    if (acc.dm) { const pid = String(acc.dm.a) === String(me) ? acc.dm.b : acc.dm.a, p = (await people([pid])).get(String(pid)); out.peer = { id: pid, name: p?.fullName || 'Пользователь', username: p?.username || '', banned: !!p?.banned }; out.blockedByMe = await blocked(me, pid); out.blockedMe = await blocked(pid, me); }
    if (acc.group) { out.peer = groupInfo(acc.group); out.manage = manages(acc.group, String(me)); out.owner = acc.group.owner === String(me); }
    const pref = await Pref.findOne({ user: String(me), room: acc.key }).lean();
    Object.assign(out, flags(pref, acc.key));
    out.wiped = +((acc.dm || acc.group)?.wipedAt || 0);
    if (isId(after)) out.edits = (await Msg.find({ room: acc.key, editedAt: { $gt: new Date(Date.now() - 60e3) } }).select('text').lean()).map(m => ({ id: m._id, text: m.text }));
    res.json(out);
  }));

  app.post('/api/chat/messages/:room', auth, sec.limit('chat-send', 40, 60e3), takeFiles, async (req, res) => {
    const files = req.files || [], stored = [];
    try {
      const me = req.user, acc = await access(req.params.room, me._id);
      if (!acc) throw Object.assign(new Error('Чат не найден'), { status: 404 });
      const body = text(req.body.text);
      const presId = isId(req.body.pres) ? String(req.body.pres) : '';
      if (presId && !(await Presentation().exists({ _id: presId }))) throw Object.assign(new Error('Материал не найден или уже удалён'), { status: 400 });
      if (!body && !files.length && !presId) throw Object.assign(new Error('Напишите сообщение'), { status: 400 });
      if (acc.dm) {
        const isA = String(acc.dm.a) === String(me._id), pid = isA ? acc.dm.b : acc.dm.a;
        const peer = await User.findById(pid).select('banned').lean();
        if (!peer || peer.banned) throw Object.assign(new Error('Этому пользователю сейчас нельзя написать'), { status: 400 });
        if (await blocked(me._id, pid)) throw Object.assign(new Error('Вы заблокировали этого пользователя'), { status: 403 });
        if (await blocked(pid, me._id)) throw Object.assign(new Error('Пользователь вас заблокировал'), { status: 403 });
      }
      if (files.length) {
        const { filesCol } = grid();
        const used = filesCol ? await filesCol.aggregate([{ $match: { 'metadata.user': String(me._id), 'metadata.chat': { $exists: true }, uploadDate: { $gt: new Date(Date.now() - 864e5) } } }, { $group: { _id: null, n: { $sum: '$length' } } }]).toArray() : [];
        if ((used[0]?.n || 0) + files.reduce((s, f) => s + f.size, 0) > DAY_QUOTA) throw Object.assign(new Error('Лимит загрузок на сегодня исчерпан. Попробуйте завтра или отправьте файлы поменьше.'), { status: 429 });
      }
      let metas = []; try { metas = JSON.parse(req.body.meta || '[]'); } catch { /* без размеров */ }
      for (let i = 0; i < files.length; i++) {
        const f = files[i], k = kindOf(f);
        if (!k) throw Object.assign(new Error(`Файл «${safeName(f.originalname)}» отправить нельзя: этот тип не поддерживается`), { status: 400 });
        if (f.size > mb(LIMIT[k.kind])) throw Object.assign(new Error(`Файл «${safeName(f.originalname)}» слишком большой (для этого типа до ${LIMIT[k.kind]} МБ)`), { status: 400 });
        const id = await store(f, acc.key, me._id, k.kind, k.mime);
        const m = metas[i] || {};
        stored.push({ id: String(id), kind: k.kind, name: safeName(f.originalname), size: f.size, mime: k.mime, w: num(m.w), h: num(m.h), dur: num(m.dur) });
      }
      const msg = await Msg.create({ room: acc.key, user: me._id, name: me.fullName || 'Пользователь', text: body, files: stored, pres: presId || undefined });
      if (acc.dm) {
        const isA = String(acc.dm.a) === String(me._id);
        await DM.updateOne({ _id: acc.dm._id }, { lastText: previewOf(msg), lastAt: new Date(), lastFrom: me._id, $inc: { [isA ? 'unreadB' : 'unreadA']: 1 } });
      }
      if (acc.group) await Group.updateOne({ _id: acc.group._id }, { lastText: previewOf(msg), lastAt: new Date(), lastFrom: String(me._id) });
      notify(acc, msg, me).catch(e => console.error('Уведомление:', e.message));
      res.json(shape(msg, me, me._id, false, await presFor([msg])));
    } catch (e) {
      if (stored.length) await dropFiles(stored.map(s => s.id));
      if (!e.status) console.error(e);
      res.status(e.status || 500).json({ message: e.status ? e.message : 'Ошибка сервера' });
    } finally { cleanup(files); }
  });

  app.post('/api/chat/message/:id/edit', auth, sec.limit('chat-edit', 60, 60e3), run(async (req, res) => {
    const body = text(req.body.text);
    const m = isId(req.params.id) && await Msg.findOne({ _id: req.params.id, user: req.user._id });
    if (!m || !body || !(await access(m.room.replace(/^(dm|g):/, ''), req.user._id))) return res.status(400).json({ message: 'Это сообщение нельзя изменить' });
    m.text = body; m.editedAt = new Date(); await m.save();
    res.json({ ok: true, text: body });
  }));

  app.delete('/api/chat/message/:id', auth, run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ message: 'Сообщение не найдено' });
    const m = await Msg.findById(req.params.id);
    if (!m) return res.status(404).json({ message: 'Сообщение не найдено' });
    const own = String(m.user) === String(req.user._id), mod = isStaff(req.user) && !/^(dm|g):/.test(m.room);
    if (!own && !mod) return res.status(403).json({ message: 'Нет прав на удаление' });
    await dropFiles((m.files || []).map(f => f.id));
    await m.deleteOne();
    res.json({ ok: true });
  }));

  // вложение: только участникам этого чата (для <img>, <video>, <audio> работает по cookie входа)
  app.get('/api/chat/file/:id', auth, run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).end();
    const { filesCol } = grid();
    const file = filesCol && await filesCol.findOne({ _id: new mongoose.Types.ObjectId(req.params.id) });
    const key = file && file.metadata && file.metadata.chat;
    if (!key) return res.status(404).end();
    const acc = await access(key.replace(/^(dm|g):/, ''), req.user._id);
    // модератор видит вложения только из переписки, на которую пожаловались
    if (!acc && !(isStaff(req.user) && await mongoose.model('ReportChat').exists({ files: req.params.id }))) return res.status(404).end();
    res.setHeader('Content-Disposition', file.metadata.kind === 'file' ? `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}` : 'inline');
    await sendGridFile(req, res, file);
  }));

  // ---------- личные переписки и поиск ----------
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

  app.get('/api/chat/find', auth, sec.limit('chat-find', 90, 60e3), run(async (req, res) => {
    const q = String(req.query.q || '').trim().replace(/^@/, '').slice(0, 30);
    if (q.length < 2) return res.json([]);
    const rx = esc(q);
    const found = await User.find({ _id: { $ne: req.user._id }, banned: { $ne: true }, $or: [{ fullName: new RegExp(rx, 'i') }, { username: new RegExp('^' + rx.toLowerCase()) }] }).select('fullName username').limit(10).lean();
    res.json(found.map(u => ({ id: u._id, name: u.fullName || 'Пользователь', username: u.username || '' })));
  }));

  // выбор публикации для отправки в чат
  app.get('/api/chat/pubs', auth, sec.limit('chat-pubs', 120, 60e3), run(async (req, res) => {
    const q = String(req.query.q || '').trim().slice(0, 40);
    const find = q.length >= 2 ? { title: new RegExp(esc(q), 'i') } : {};
    const list = await Presentation().find(find).sort({ _id: -1 }).limit(24).select('title img type slides author price orientation').lean();
    res.json(list.map(d => ({ id: String(d._id), title: d.title, img: d.img, type: d.type, slides: d.slides, author: d.author, paid: d.price > 0, orientation: d.orientation || 'horizontal' })));
  }));
};
