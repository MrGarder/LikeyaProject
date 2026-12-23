const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const compression = require('compression');
require('dotenv').config();

const { GridFSBucket, ObjectId } = mongoose.mongo;

const MONGO_URI = process.env.MONGO_URI;
const JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
if (!MONGO_URI) console.error('🔴 Не задан MONGO_URI в переменных окружения');
if (!JWT_SECRET) { console.error('🔴 Не задан JWT_SECRET — задайте его в Render → Environment'); process.exit(1); }

// Убираем символы, которыми можно внедрить свой HTML/скрипт на страницу
const clean = v => String(v ?? '').replace(/[<>"'`\\]/g, '’').trim();
// Администратором становится только владелец ADMIN_EMAIL
const isOwnerEmail = email => !!ADMIN_EMAIL && String(email).toLowerCase() === ADMIN_EMAIL;
// при регистрации можно выбрать только «Пользователь» или «Эксперт»
const signupRole = (email, role) => isOwnerEmail(email) ? 'Администратор' : (role === 'Эксперт' ? 'Эксперт' : 'Пользователь');
// при входе роль сохраняется (модератора назначает только администратор)
const keepRole = (email, role) => isOwnerEmail(email) ? 'Администратор' : (['Эксперт', 'Модератор'].includes(role) ? role : 'Пользователь');

const app = express();
app.set('trust proxy', 1);   // Render стоит за прокси: так видны настоящие IP пользователей
app.disable('x-powered-by');
app.use(compression());   // сжатие страниц, скриптов и ответов API
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// ---------- MongoDB + GridFS (файлы хранятся в базе навсегда, как есть) ----------
let bucket, filesCol;
mongoose.connect(MONGO_URI)
  .then(async () => {
    const db = mongoose.connection.db;
    bucket = new GridFSBucket(db, { bucketName: 'materials' });
    filesCol = db.collection('materials.files');
    await filesCol.createIndex({ 'metadata.presId': 1, 'metadata.path': 1 });
    console.log('🟢 Успешное подключение к MongoDB');
    // у старых аккаунтов появляется нормализованная почта (защита от повторной регистрации через точки и +метки)
    const old = await User.find({ emailKey: { $exists: false } }).select('email').lean();
    if (old.length) await User.bulkWrite(old.map(u => ({ updateOne: { filter: { _id: u._id }, update: { $set: { emailKey: sec.emailKey(u.email) } } } })));
  })
  .catch(err => console.error('🔴 Ошибка подключения к MongoDB:', err));

const UserSchema = new mongoose.Schema({
  fullName: String,
  username: { type: String, unique: true, sparse: true },   // @username (латиницей, по желанию)
  nameChangedAt: Date, usernameChangedAt: Date,
  email: { type: String, unique: true, required: true },
  password: { type: String, required: true },
  role: { type: String, default: 'Пользователь' },
  banned: { type: Boolean, default: false },
  banReason: String,
  bannedUntil: Date,
  balance: { type: Number, default: 0 },
  bannedAt: Date,
  emailKey: { type: String, index: true },
  googleId: { type: String, index: true, sparse: true },
  vkId: { type: String, index: true, sparse: true },
  regDeviceId: String, regSd: String, regFp: String, regIp: String,   // с какого устройства создан аккаунт
  favorites: [String],
  stats: {
    total: { type: Number, default: 0 },
    correct: { type: Number, default: 0 },
    wrong: { type: Number, default: 0 }
  }
});
const User = mongoose.model('User', UserSchema);

const PresentationSchema = new mongoose.Schema({
  title: String,
  category: String,
  catName: String,
  type: String,                 // FOLDER, IMAGES, PDF, LINK
  slides: Number,
  img: String,
  description: String,
  siteUrl: String,              // FOLDER: /sites/<id>/<entry>
  slidesArray: [String],        // IMAGES: ссылки /files/<id>
  pdfData: String,              // PDF: ссылка /files/<id>
  processedFolderHtml: String,  // только для старых записей
  externalUrl: String,
  author: String,
  authorEmail: String,
  authorId: String,
  price: { type: Number, default: 0 },          // платный доступ: 0 — бесплатно
  orientation: { type: String, enum: ['horizontal', 'vertical'], default: 'horizontal' },   // горизонтальная или вертикальная (для телефона)
  donations: { type: Boolean, default: false },
  donationGoal: { type: Number, default: 0 },
  downloads: { type: Number, default: 0 },
  date: { type: String, default: () => new Date().toLocaleDateString('ru-RU') }
});
PresentationSchema.index({ authorId: 1 }); PresentationSchema.index({ authorEmail: 1 });   // быстрее профили и проверки автора
const Presentation = mongoose.model('Presentation', PresentationSchema);

// ---------- Авторизация ----------
// Блокировка: бессрочная или до даты; по истечении срока снимается сама
const banInfo = u => ({ banned: true, reason: u.banReason || '', until: u.bannedUntil || null, message: 'Аккаунт заблокирован' + (u.banReason ? ': ' + u.banReason : '') });
async function checkBan(user) {
  if (!user.banned) return false;
  if (user.bannedUntil && user.bannedUntil <= new Date()) {
    user.banned = false; user.banReason = undefined; user.bannedUntil = undefined; await user.save();
    return false;
  }
  return true;
}
const publicUser = u => ({ _id: u._id, id: u._id, fullName: u.fullName, username: u.username || '', email: u.email, role: u.role, stats: u.stats, balance: u.balance || 0, favorites: (u.favorites || []).map(String) });

// Сессии-устройства, блокировка устройств, «ворота» (без входа сайт не открывается), ограничение частоты
const sec = require('./security')({ User, JWT_SECRET, checkBan, banInfo, isOwnerEmail });
const auth = sec.auth;
const STAFF = ['Администратор', 'Модератор'];
app.use(sec.deviceCookie);
app.use(sec.gate);
// Раздаём ТОЛЬКО папку public (раньше раздавался весь проект, включая server.js и users.json)
app.use(express.static(path.join(__dirname, 'public'), { setHeaders: (res, p) => { if (/[\\/]icons[\\/]/.test(p)) res.setHeader('Cache-Control', 'public, max-age=604800'); } }));
sec.mount(app);

// Купленный доступ к платным материалам
const Purchase = mongoose.model('Purchase', (() => {
  const x = new mongoose.Schema({ user: { type: mongoose.Schema.Types.ObjectId, required: true }, pres: { type: mongoose.Schema.Types.ObjectId, required: true }, amount: Number }, { timestamps: true });
  x.index({ user: 1, pres: 1 }, { unique: true });
  return x;
})());
const isAuthorOf = (user, pres) => !!user && ((pres.authorId && pres.authorId === String(user._id)) || (pres.authorEmail && pres.authorEmail === user.email));
const isPrivileged = user => !!user && (STAFF.includes(user.role) || isOwnerEmail(user.email));
async function canView(user, pres) {
  if (!(pres.price > 0)) return true;
  if (!user) return false;
  if (isPrivileged(user) || isAuthorOf(user, pres)) return true;
  return !!(await Purchase.exists({ user: user._id, pres: pres._id }));
}

// коды подтверждения почты при регистрации: аккаунт создаётся только после верного кода
// один раз переводим старые юридические разделы и роль в новые; название раздела у поста не меняется
mongoose.connection.once('open', async () => {
  try {
    await Presentation.updateMany({ category: { $in: ['const', 'civil', 'criminal', 'international', 'labor', 'admin', 'tax', 'family', 'land', 'eco', 'finance', 'social', 'arbitration', 'crimproc', 'civproc', 'theory', 'forensics', 'ethics', 'info', 'muslim', 'municipal', 'ip'] } }, { $set: { category: 'law' } });
    await User.updateMany({ role: 'Юрист' }, { $set: { role: 'Эксперт' } });
  } catch (e) { console.error('Перенос разделов:', e.message); }
});

const RegCode = mongoose.model('RegCode', (() => {
  const x = new mongoose.Schema({ key: { type: String, unique: true }, hash: String, attempts: { type: Number, default: 0 }, sentAt: Date, expiresAt: Date });
  x.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  return x;
})());
const regHash = (email, code) => require('crypto').createHash('sha256').update(`${JWT_SECRET}:reg:${email}:${code}`).digest('hex');
async function sendRegCode(email, key) {
  const prev = await RegCode.findOne({ key });
  if (prev && Date.now() - prev.sentAt < 60e3 && prev.hash.length) return;
  const code = String(require('crypto').randomInt(0, 1e6)).padStart(6, '0');
  const { sendMail, resetMail } = require('./mailer'), m = resetMail(code, 10);
  const fix = t => t.replace(/Код восстановления пароля/g, 'Код подтверждения регистрации').replace(/для восстановления пароля/g, 'для подтверждения регистрации').replace(/запрашивали восстановление/g, 'регистрировались');
  await sendMail({ to: email, subject: fix(m.subject), text: fix(m.text), html: fix(m.html) });
  await RegCode.updateOne({ key }, { hash: regHash(email, code), attempts: 0, sentAt: new Date(), expiresAt: new Date(Date.now() + 10 * 60e3) }, { upsert: true });
}

app.post('/api/auth/register', sec.limit('reg', 30, 3600e3), async (req, res) => {
  try {
    const dev = await sec.deviceBan(req);
    if (dev) return res.status(403).json(sec.devBanInfo(dev));
    const fullName = clean(req.body.fullName);
    const email = clean(req.body.email).toLowerCase();
    const password = String(req.body.password || '');
    const role = signupRole(email, req.body.role);
    if (!email || !password) return res.status(400).json({ message: 'Введите e-mail и пароль' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ message: 'Введите настоящий e-mail' });
    if (password.length < 6) return res.status(400).json({ message: 'Пароль — не короче 6 символов' });
    const key = sec.emailKey(email);
    if (await User.findOne({ $or: [{ email }, { emailKey: key }] })) return res.status(400).json({ message: 'Пользователь уже существует' });
    const code = String(req.body.code || '').trim();
    if (!code) {
      try { await sendRegCode(email, key); }
      catch (e) { console.error('Письмо с кодом не отправлено:', e.message); return res.status(502).json({ message: 'Не удалось отправить письмо. Проверьте адрес и попробуйте позже.' }); }
      return res.json({ needCode: true });
    }
    const rc = await RegCode.findOneAndUpdate({ key, attempts: { $lt: 5 }, expiresAt: { $gt: new Date() } }, { $inc: { attempts: 1 } }, { new: true });
    if (!rc) return res.status(400).json({ message: 'Код устарел. Закройте окно и зарегистрируйтесь ещё раз через минуту.' });
    if (rc.hash !== regHash(email, code)) return res.status(400).json({ message: 'Неверный код' });
    await rc.deleteOne();
    const d = sec.deviceOf(req);
    const user = await User.create({ fullName, email, emailKey: key, password: await bcrypt.hash(password, 10), role, regDeviceId: d.deviceId, regSd: d.sd, regFp: d.fp, regIp: d.ip });
    const token = await sec.issue(req, res, user, 'Почта и пароль');
    res.json({ token, user: publicUser(user) });
  } catch (err) { console.error(err); res.status(500).json({ message: 'Ошибка сервера' }); }
});

// перебор пароля к одной почте ограничен строго, а общий лимит на адрес — с запасом для общего Wi-Fi
const loginByEmail = (() => {
  const byKey = new Map();
  return (req, res, next) => {
    const k = req.ip + ':' + sec.emailKey(req.body.email), one = byKey.get(k) || byKey.set(k, sec.limit('login:' + k, 10, 10 * 60e3)).get(k);
    if (byKey.size > 5000) byKey.clear();
    one(req, res, next);
  };
})();
app.post('/api/auth/login', sec.limit('login-ip', 200, 10 * 60e3), loginByEmail, async (req, res) => {
  try {
    const dev = await sec.deviceBan(req);
    if (dev) return res.status(403).json(sec.devBanInfo(dev));
    const email = String(req.body.email || '').trim();
    const password = String(req.body.password || '');
    const user = await User.findOne({ email }) || await User.findOne({ emailKey: sec.emailKey(email) });
    if (!user) return res.status(400).json({ message: 'Неверный e-mail или пароль' });
    let ok = false;
    if (user.password.startsWith('$2')) ok = await bcrypt.compare(password, user.password);
    else if (user.password === password) {            // старые аккаунты с открытым паролем
      ok = true;
      user.password = await bcrypt.hash(password, 10); // автоматически шифруем
      await user.save();
    }
    if (!ok) return res.status(400).json({ message: 'Неверный e-mail или пароль' });
    if (await checkBan(user)) return res.status(403).json(banInfo(user));
    const role = keepRole(user.email, user.role);
    if (role !== user.role) { user.role = role; await user.save(); }
    const token = await sec.issue(req, res, user, 'Почта и пароль');
    res.json({ token, user: publicUser(user) });
  } catch (err) { console.error(err); res.status(500).json({ message: 'Ошибка сервера' }); }
});

app.get('/api/auth/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));

// ---------- Избранное (хранится на сервере) ----------
app.get('/api/favorites', auth, (req, res) => res.json({ favorites: (req.user.favorites || []).map(String) }));
app.post('/api/favorites/:id', auth, async (req, res) => {
  try {
    const id = String(req.params.id);
    if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ message: 'Неверный материал' });
    const has = (req.user.favorites || []).includes(id);
    if (has) await User.updateOne({ _id: req.user._id }, { $pull: { favorites: id } });
    else {
      if (!await Presentation.exists({ _id: id })) return res.status(404).json({ message: 'Материал не найден' });
      await User.updateOne({ _id: req.user._id }, { $addToSet: { favorites: id } });
    }
    const fresh = await User.findById(req.user._id).select('favorites');
    res.json({ favorites: fresh.favorites.map(String) });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

// ---------- Отдача файлов из GridFS (с Range для аудио/видео/PDF) ----------
async function sendGridFile(req, res, file) {
  const size = file.length;
  res.setHeader('Content-Type', file.contentType || file.metadata?.contentType || 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Загруженные пользователями страницы изолируем: им недоступен токен входа
  if (/html|xml|svg/i.test(res.getHeader('Content-Type'))) {
    res.setHeader('Content-Security-Policy', 'sandbox allow-scripts allow-forms allow-popups allow-modals allow-presentation');
  }
  res.setHeader('Cache-Control', 'private, max-age=86400');
  let start = 0, end = size - 1;
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    if (m) {
      if (m[1]) start = parseInt(m[1], 10);
      if (m[2]) end = Math.min(parseInt(m[2], 10), size - 1);
      if (!m[1] && m[2]) { start = Math.max(size - parseInt(m[2], 10), 0); end = size - 1; }
    }
    if (start > end || start >= size) { res.status(416).setHeader('Content-Range', `bytes */${size}`); return res.end(); }
    res.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.setHeader('Content-Length', size === 0 ? 0 : end - start + 1);
  if (size === 0) return res.end();
  bucket.openDownloadStream(file._id, { start, end: end + 1 })
    .on('error', () => res.destroy())
    .pipe(res);
}

// Платный материал: файлы отдаются только тем, кто оплатил (обложка и первый слайд — бесплатный предпросмотр)
app.get('/files/:fileId', async (req, res) => {
  try {
    const file = await filesCol.findOne({ _id: new ObjectId(req.params.fileId) });
    if (!file || (file.metadata && (file.metadata.chat || file.metadata.prefs))) return res.status(404).send('Файл не найден');   // вложения чатов отдаются только участникам
    const presId = file.metadata && file.metadata.presId, rel = (file.metadata && file.metadata.path) || '';
    if (presId && ObjectId.isValid(presId) && rel !== 'cover.jpg' && !/^slide-0-/.test(rel)) {
      const pres = await Presentation.findById(presId).select('price authorId authorEmail').lean();
      if (pres && !(await canView(req.viewer, pres))) return res.status(402).json({ message: 'Материал платный — откройте доступ' });
    }
    await sendGridFile(req, res, file);
  } catch { res.status(404).send('Файл не найден'); }
});

// Сайт-папка: /view/<подпись>/<id>/ -> index.html, дальше любые относительные пути (css, js, картинки, музыка).
// Подпись выдаётся только тем, у кого есть доступ к материалу, и действует 24 часа.
app.get('/view/:tok/:id/*', async (req, res) => {
  try {
    if (!sec.checkViewToken(req.params.tok, req.params.id)) return res.status(403).send('Ссылка устарела — обновите страницу сайта');
    let p = req.params[0] || '';
    if (!p || p.endsWith('/')) p += 'index.html';
    let file = await filesCol.findOne({ 'metadata.presId': req.params.id, 'metadata.path': p });
    if (!file) { // запасной вариант без учёта регистра
      const esc = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      file = await filesCol.findOne({ 'metadata.presId': req.params.id, 'metadata.path': new RegExp('^' + esc + '$', 'i') });
    }
    if (!file) return res.status(404).send('Файл не найден');
    await sendGridFile(req, res, file);
  } catch { res.status(404).send('Файл не найден'); }
});

// ---------- Материалы ----------
// файлы пишутся на диск, а не в оперативную память
const MB = 1024 * 1024;
const UPLOAD = { file: 50 * MB, request: 200 * MB, files: 500, dayBytes: 600 * MB, dayPosts: 20 };
const multi = multer({
  storage: multer.diskStorage({ destination: os.tmpdir(), filename: (req, f, cb) => cb(null, 'lkm-' + crypto.randomBytes(12).toString('hex')) }),
  limits: { fileSize: UPLOAD.file, files: UPLOAD.files, fields: 1100, fieldSize: 1 * MB }
});
const uploading = new Set();   // у одного человека — одна загрузка за раз
async function upload(req, res, next) {
  try {
    if (!req.is('multipart/form-data')) return next();
    const size = Number(req.headers['content-length']), uid = String(req.user._id);
    const no = (status, message) => { res.set('Connection', 'close'); res.status(status).json({ message }); };
    if (!size) return no(411, 'Не удалось определить размер загрузки');
    if (size > UPLOAD.request) return no(413, 'Слишком большая загрузка: за раз можно до 200 МБ');
    if (uploading.has(uid)) return no(429, 'Дождитесь окончания предыдущей загрузки');
    if (!isPrivileged(req.user) && filesCol) {
      const since = new Date(Date.now() - 864e5);
      const [used] = await filesCol.aggregate([{ $match: { 'metadata.user': uid, 'metadata.presId': { $exists: true }, uploadDate: { $gt: since } } }, { $group: { _id: null, n: { $sum: '$length' } } }]).toArray();
      if ((used?.n || 0) + size > UPLOAD.dayBytes) return no(429, 'Дневной лимит загрузок исчерпан (600 МБ). Попробуйте завтра.');
      if (req.method === 'POST' && await Presentation.countDocuments({ authorId: uid, _id: { $gt: ObjectId.createFromTime(Math.floor(since / 1000)) } }) >= UPLOAD.dayPosts) return no(429, 'Можно публиковать до 20 материалов в сутки');
    }
    uploading.add(uid);
    const temp = [];
    // временные файлы убираются всегда: и после ответа, и при обрыве связи
    res.once('close', () => { uploading.delete(uid); setTimeout(() => (req.files || temp).forEach(x => fs.promises.unlink(x.path).catch(() => {})), 1000); });
    multi.any()(req, res, err => {
      if (!err) return next();
      res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'Один файл не должен быть больше 50 МБ' : err.code === 'LIMIT_FILE_COUNT' ? 'Не больше 500 файлов за раз' : 'Не удалось загрузить файлы' });
    });
  } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); }
}

app.get('/api/presentations', async (req, res) => {
  try {
    const viewer = req.viewer;
    const items = await Presentation.find().sort({ _id: -1 }).lean();
    const emails = [...new Set(items.filter(i => !i.authorId && i.authorEmail).map(i => i.authorEmail))];
    const owners = emails.length ? await User.find({ email: { $in: emails } }).select('email') : [];
    const byEmail = new Map(owners.map(u => [u.email, String(u._id)]));
    const paid = items.filter(i => i.price > 0).map(i => i._id);
    const bought = viewer && paid.length ? new Set((await Purchase.find({ user: viewer._id, pres: { $in: paid } }).select('pres').lean()).map(x => String(x.pres))) : new Set();
    res.json(items.map(i => {
      const o = { ...i, authorId: i.authorId || byEmail.get(i.authorEmail), authorEmail: undefined };  // почту автора наружу не отдаём
      const locked = i.price > 0 && !(isPrivileged(viewer) || isAuthorOf(viewer, i) || bought.has(String(i._id)));
      if (locked) {   // содержимое платного материала не покидает сервер, пока не оплачено
        o.locked = true; o.slidesArray = [];
        delete o.pdfData; delete o.siteUrl; delete o.externalUrl; delete o.processedFolderHtml;
      } else if (o.siteUrl) o.siteUrl = o.siteUrl.replace(/^\/sites\/([^/]+)\//, (m, id) => `/view/${sec.viewToken(id)}/${id}/`);
      return o;
    }));
  } catch (err) { res.status(500).json({ message: err.message }); }
});

function putFile(file, presId, relPath, userId) {
  return new Promise((resolve, reject) => {
    const ct = file.mimetype && file.mimetype !== 'application/octet-stream' ? file.mimetype : guessType(relPath);
    const up = bucket.openUploadStream(path.basename(relPath), {
      contentType: ct,
      metadata: { presId, path: relPath, user: userId }
    });
    up.on('error', reject).on('finish', () => resolve(up.id));
    fs.createReadStream(file.path).on('error', reject).pipe(up);
  });
}
function guessType(p) {
  const ext = path.extname(p).toLowerCase();
  return ({
    '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
    '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm',
    '.pdf': 'application/pdf', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.ico': 'image/x-icon'
  })[ext] || 'application/octet-stream';
}

app.post('/api/presentations', auth, upload, async (req, res) => {
  const b = req.body;
  for (const k of ['title', 'category', 'catName', 'description', 'img', 'externalUrl']) if (b[k] != null) b[k] = clean(b[k]);
  if (b.externalUrl && !/^https?:\/\//i.test(b.externalUrl)) return res.status(400).json({ message: 'Ссылка должна начинаться с http:// или https://' });
  const all = req.files || [];
  const files = all.filter(f => f.fieldname === 'files');
  const cover = all.find(f => f.fieldname === 'cover');
  const pres = new Presentation({
    title: b.title, category: b.category, catName: b.catName, type: b.type,
    slides: parseInt(b.slides) || 0, description: b.description,
    externalUrl: b.externalUrl,
    author: req.user.fullName, authorEmail: req.user.email, authorId: String(req.user._id), downloads: 0,
    price: Math.max(0, Math.min(100000, Math.floor(Number(b.price)) || 0)),
    orientation: b.orientation === 'vertical' ? 'vertical' : 'horizontal',
    donations: b.donations === '1' || b.donations === 'true',
    donationGoal: Math.max(0, Math.min(10000000, Math.floor(Number(b.donationGoal)) || 0))
  });
  const presId = String(pres._id);
  try {
    if (!bucket) throw new Error('База данных ещё подключается, повторите через несколько секунд');
    let paths = b.paths ?? [];
    if (!Array.isArray(paths)) paths = [paths];

    if (b.type === 'IMAGES') {
      if (!files.length) throw new Error('Выберите хотя бы одну картинку');
      const ids = [];
      for (let i = 0; i < files.length; i++) ids.push(await putFile(files[i], presId, `slide-${i}-${files[i].originalname}`, String(req.user._id)));
      pres.slidesArray = ids.map(id => `/files/${id}`);
      pres.slides = ids.length;
      pres.img = pres.slidesArray[0];
    } else if (b.type === 'PDF') {
      if (!files.length) throw new Error('Выберите PDF файл');
      const id = await putFile(files[0], presId, files[0].originalname, String(req.user._id));
      pres.pdfData = `/files/${id}`;
    } else if (b.type === 'FOLDER') {
      if (!files.length) throw new Error('Выберите папку с сайтом');
      // убираем имя корневой папки: "mysite/css/a.css" -> "css/a.css"
      const rels = files.map((f, i) => {
        const raw = (paths[i] || f.originalname).replace(/\\/g, '/');
        const parts = raw.split('/');
        return (parts.length > 1 ? parts.slice(1) : parts).join('/');
      });
      const htmls = rels.filter(r => /\.html?$/i.test(r)).sort((a, z) => a.split('/').length - z.split('/').length);
      const entry = htmls.find(r => /(^|\/)index\.html?$/i.test(r)) || htmls[0];
      if (!entry) throw new Error('В папке не найден index.html');
      for (let i = 0; i < files.length; i++) await putFile(files[i], presId, rels[i], String(req.user._id));
      pres.siteUrl = `/sites/${presId}/${entry.split('/').map(encodeURIComponent).join('/')}`;
    } else if (b.type === 'LINK') {
      if (!b.externalUrl) throw new Error('Введите ссылку');
    } else throw new Error('Неизвестный тип материала');

    if (cover && /^image\//.test(cover.mimetype || '')) {
      const cid = await putFile(cover, presId, 'cover.jpg', String(req.user._id));
      pres.img = `/files/${cid}`;
    }
    await pres.save();
    res.json(pres);
    // подписчикам автора — уведомление о новой публикации
    mongoose.model('Sub').find({ author: req.user._id }).select('user').lean()
      .then(subs => push.send(subs.map(s => s.user), { title: `Новая публикация: ${req.user.fullName || 'автор'}`, body: pres.title, url: `/?post=${presId}`, tag: 'pub-' + presId }))
      .catch(e => console.error(e));
  } catch (err) {
    if (filesCol) {
      const left = await filesCol.find({ 'metadata.presId': presId }).toArray();
      for (const f of left) await bucket.delete(f._id).catch(() => {});
    }
    res.status(500).json({ message: err.message });
  }
});

// Автор может изменить свою публикацию: название, описание, категорию, обложку, цену и сами файлы
app.put('/api/presentations/:id', auth, upload, async (req, res) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({ message: 'Материал не найден' });
    const pres = await Presentation.findById(req.params.id);
    if (!pres) return res.status(404).json({ message: 'Материал не найден' });
    if (!isAuthorOf(req.user, pres)) return res.status(403).json({ message: 'Изменять материал может только его автор' });
    if (!bucket) return res.status(503).json({ message: 'База данных ещё подключается, повторите через несколько секунд' });
    const b = req.body, presId = String(pres._id);
    for (const k of ['title', 'category', 'catName', 'description', 'externalUrl']) if (b[k] != null) b[k] = clean(b[k]);
    if (b.title != null) { if (!b.title) return res.status(400).json({ message: 'Введите название' }); pres.title = b.title; }
    if (b.category) { pres.category = b.category; if (b.catName) pres.catName = b.catName; }
    if (b.description != null) pres.description = b.description;
    if (b.orientation) pres.orientation = b.orientation === 'vertical' ? 'vertical' : 'horizontal';
    if (b.price != null) pres.price = Math.max(0, Math.min(100000, Math.floor(Number(b.price)) || 0));
    if (b.donations != null) pres.donations = b.donations === '1' || b.donations === 'true';
    if (b.donationGoal != null) pres.donationGoal = Math.max(0, Math.min(10000000, Math.floor(Number(b.donationGoal)) || 0));
    if (pres.type === 'LINK' && b.externalUrl) {
      if (!/^https?:\/\//i.test(b.externalUrl)) return res.status(400).json({ message: 'Ссылка должна начинаться с http:// или https://' });
      pres.externalUrl = b.externalUrl;
    }
    const all = req.files || [], files = all.filter(f => f.fieldname === 'files'), cover = all.find(f => f.fieldname === 'cover');
    const fileId = url => { const m = /^\/files\/([a-f\d]{24})$/i.exec(url || ''); return m ? new ObjectId(m[1]) : null; };
    const drop = async id => { if (id) await bucket.delete(id).catch(() => {}); };
    const hasCustomCover = async () => !!(await filesCol.findOne({ 'metadata.presId': presId, 'metadata.path': 'cover.jpg' }));

    // новые файлы вместо старых
    if (files.length) {
      let paths = b.paths ?? []; if (!Array.isArray(paths)) paths = [paths];
      if (pres.type === 'IMAGES') {
        const old = pres.slidesArray.slice(), ids = [];
        for (let i = 0; i < files.length; i++) ids.push(await putFile(files[i], presId, `slide-${i}-${files[i].originalname}`, String(req.user._id)));
        const wasAuto = !(await hasCustomCover());
        pres.slidesArray = ids.map(id => `/files/${id}`); pres.slides = ids.length;
        if (wasAuto) pres.img = pres.slidesArray[0];
        for (const u of old) await drop(fileId(u));
      } else if (pres.type === 'PDF') {
        const old = fileId(pres.pdfData), id = await putFile(files[0], presId, files[0].originalname, String(req.user._id));
        pres.pdfData = `/files/${id}`; await drop(old);
      } else if (pres.type === 'FOLDER') {
        const rels = files.map((f, i) => { const raw = (paths[i] || f.originalname).replace(/\\/g, '/'), parts = raw.split('/'); return (parts.length > 1 ? parts.slice(1) : parts).join('/'); });
        const htmls = rels.filter(r => /\.html?$/i.test(r)).sort((a, z) => a.split('/').length - z.split('/').length);
        const entry = htmls.find(r => /(^|\/)index\.html?$/i.test(r)) || htmls[0];
        if (!entry) return res.status(400).json({ message: 'В папке не найден index.html' });
        const old = await filesCol.find({ 'metadata.presId': presId, 'metadata.path': { $ne: 'cover.jpg' } }).toArray();
        for (let i = 0; i < files.length; i++) await putFile(files[i], presId, rels[i], String(req.user._id));
        for (const f of old) await drop(f._id);
        pres.siteUrl = `/sites/${presId}/${entry.split('/').map(encodeURIComponent).join('/')}`;
      }
    }
    // новая обложка
    if (cover && /^image\//.test(cover.mimetype || '')) {
      const old = await filesCol.find({ 'metadata.presId': presId, 'metadata.path': 'cover.jpg' }).toArray();
      const cid = await putFile(cover, presId, 'cover.jpg', String(req.user._id));
      pres.img = `/files/${cid}`;
      for (const f of old) await drop(f._id);
    }
    await pres.save();
    res.json(pres);
  } catch (err) { console.error(err); res.status(500).json({ message: err.message }); }
});

app.delete('/api/presentations/:id', auth, async (req, res) => {
  try {
    const pres = await Presentation.findById(req.params.id);
    if (!pres) return res.status(404).json({ message: 'Материал не найден' });
    const isOwner = pres.authorEmail === req.user.email;
    if (!(isOwner || ['Администратор', 'Модератор'].includes(req.user.role)))
      return res.status(403).json({ message: 'Нет прав на удаление' });
    const files = await filesCol.find({ 'metadata.presId': String(pres._id) }).toArray();
    for (const f of files) await bucket.delete(f._id).catch(() => {});
    await pres.deleteOne();
    if (mongoose.models.Playlist) await mongoose.models.Playlist.updateMany({ items: String(pres._id) }, { $pull: { items: String(pres._id) } }).catch(() => {});
    res.json({ message: 'Материал успешно удален' });
  } catch (err) { res.status(500).json({ message: err.message }); }
});

const push = require('./push')(app, { auth, sec, adminEmail: ADMIN_EMAIL });
require('./social')(app, { auth, Presentation, User, push, sec });
require('./admin')(app, { auth, User, isOwnerEmail, sec });
require('./oauth')(app, { User, sec, signupRole, clean, checkBan, JWT_SECRET });
require('./payments')(app, { auth, User, Presentation, ADMIN_EMAIL, clean });
require('./reset')(app, { User, sec, JWT_SECRET });
require('./support')(app, { auth, User, isOwnerEmail, sec, push });
require('./account')(app, { auth, User, sec, clean, JWT_SECRET });
require('./reports')(app, { auth, User, isOwnerEmail, sec, clean });
const grid = () => ({ bucket, filesCol });
require('./chat')(app, { auth, User, isOwnerEmail, sec, grid, sendGridFile, push });
require('./playlists')(app, { auth, User, isOwnerEmail, clean, grid });
require('./prefs')(app, { auth, sec, grid, sendGridFile });

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`🚀 Сервер запущен на порту ${PORT}`));
