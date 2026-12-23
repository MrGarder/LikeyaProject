// Безопасность: устройства (сессии), блокировка по устройствам, обязательный вход, ограничение частоты запросов
const mongoose = require('mongoose');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { Schema } = mongoose;

const MAX_DEVICES = 10;            // сколько устройств может быть в аккаунте одновременно
const SESSION_DAYS = 30;
const STAFF = ['Администратор', 'Модератор'];

const Session = mongoose.model('Session', (() => {
  const s = new Schema({
    user: { type: Schema.Types.ObjectId, required: true, index: true },
    sid: { type: String, required: true, unique: true },
    deviceId: String, sd: String, fp: String, ip: String, ua: String,
    device: String, kind: String, method: String,
    lastSeen: { type: Date, default: Date.now }
  }, { timestamps: true });
  s.index({ lastSeen: 1 }, { expireAfterSeconds: SESSION_DAYS * 86400 });
  return s;
})());

// Устройства заблокированных пользователей: новый аккаунт с такого устройства создать/открыть нельзя
const BannedDevice = mongoose.model('BannedDevice', (() => {
  const s = new Schema({ user: { type: Schema.Types.ObjectId, index: true }, deviceId: { type: String, index: true }, sd: { type: String, index: true }, fp: String, ip: String, reason: String, until: Date }, { timestamps: true });
  s.index({ fp: 1, ip: 1 });
  return s;
})());

module.exports = ({ User, JWT_SECRET, checkBan, banInfo, isOwnerEmail }) => {
  // ---------- мелочи ----------
  const parseCookies = h => {
    const out = {};
    String(h || '').split(';').forEach(p => {
      const i = p.indexOf('='); if (i < 0) return;
      try { out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); } catch { /* битая кука */ }
    });
    return out;
  };
  const setCookie = (req, res, name, value, { maxAge, path = '/', httpOnly = true } = {}) =>
    res.append('Set-Cookie', `${name}=${encodeURIComponent(value)}; Path=${path}; ${httpOnly ? 'HttpOnly; ' : ''}SameSite=Lax; Max-Age=${maxAge}${req.secure ? '; Secure' : ''}`);
  const clearCookie = (req, res, name, path = '/') => setCookie(req, res, name, '', { maxAge: 0, path });

  // Gmail: точки и +метки не меняют ящик, поэтому «a.b+1@gmail.com» и «ab@gmail.com» — один адрес
  const emailKey = e => {
    e = String(e || '').trim().toLowerCase();
    const at = e.lastIndexOf('@');
    if (at < 1) return e;
    let local = e.slice(0, at), dom = e.slice(at + 1);
    const base = local.split('+')[0];
    if (base) local = base;
    if (dom === 'gmail.com' || dom === 'googlemail.com') { local = local.replace(/\./g, ''); dom = 'gmail.com'; }
    return local + '@' + dom;
  };

  const describe = ua => {
    ua = String(ua || '');
    const os = /Windows/i.test(ua) ? 'Windows' : /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iPod/i.test(ua) ? 'iOS'
      : /CrOS/.test(ua) ? 'ChromeOS' : /Mac OS X|Macintosh/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : 'неизвестной ОС';
    const br = /YaBrowser/i.test(ua) ? 'Яндекс Браузер' : /OPR\/|Opera/i.test(ua) ? 'Opera' : /Edg\//i.test(ua) ? 'Edge'
      : /SamsungBrowser/i.test(ua) ? 'Samsung Internet' : /Firefox|FxiOS/i.test(ua) ? 'Firefox' : /Chrome|CriOS/i.test(ua) ? 'Chrome'
      : /Safari/i.test(ua) ? 'Safari' : 'Браузер';
    const kind = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobi/i.test(ua)) ? 'Планшет'
      : /Mobi|iPhone|Android/i.test(ua) ? 'Телефон' : 'Компьютер';
    return { device: `${br} на ${os}`, kind };
  };

  // идентификаторы устройства: ставятся скриптом ban.js (did, dfp) и сервером (sd)
  const deviceOf = req => {
    const c = req.cookies ||= parseCookies(req.headers.cookie);
    const id = req.headers['x-device'] || c.did, fp = req.headers['x-fp'] || c.dfp;
    return {
      deviceId: /^[A-Za-z0-9-]{16,64}$/.test(id || '') ? id : '',
      fp: /^[a-f0-9]{16,64}$/.test(fp || '') ? fp : '',
      sd: /^[a-f0-9]{32}$/.test(req.sd || c.sd || '') ? (req.sd || c.sd) : '',
      ip: String(req.ip || '').slice(0, 64)
    };
  };

  // ---------- блокировка устройств ----------
  const notExpired = () => ({ $or: [{ until: null }, { until: { $gt: new Date() } }] });
  async function deviceBan(req) {
    const d = deviceOf(req), or = [];
    if (d.deviceId) or.push({ deviceId: d.deviceId });
    if (d.sd) or.push({ sd: d.sd });
    if (d.fp && d.ip) or.push({ fp: d.fp, ip: d.ip });
    if (!or.length) return null;
    return BannedDevice.findOne({ $and: [{ $or: or }, notExpired()] }).lean();
  }
  const devBanInfo = b => ({
    banned: true, reason: 'Это устройство заблокировано' + (b.reason ? ': ' + b.reason : ''), until: b.until || null,
    message: 'Это устройство заблокировано' + (b.reason ? ': ' + b.reason : '')
  });

  async function banDevices(user, reason, until) {
    const sessions = await Session.find({ user: user._id }).lean();
    const seen = [];
    sessions.forEach(s => seen.push({ deviceId: s.deviceId, sd: s.sd, fp: s.fp, ip: s.ip }));
    if (user.regDeviceId || user.regSd) seen.push({ deviceId: user.regDeviceId, sd: user.regSd, fp: user.regFp, ip: user.regIp });
    // устройства, с которых заходили администратор или модераторы, не блокируем — иначе заблокируем самих себя
    const staff = await User.find({ $or: [{ role: { $in: STAFF } }, ...(process.env.ADMIN_EMAIL ? [{ email: process.env.ADMIN_EMAIL.trim().toLowerCase() }] : [])] }).select('_id').lean();
    const safe = new Set();
    (await Session.find({ user: { $in: staff.map(x => x._id) } }).select('deviceId sd').lean()).forEach(s => { if (s.deviceId) safe.add(s.deviceId); if (s.sd) safe.add(s.sd); });
    const docs = seen.filter(x => (x.deviceId || x.sd) && !safe.has(x.deviceId) && !safe.has(x.sd))
      .map(x => ({ user: user._id, deviceId: x.deviceId || undefined, sd: x.sd || undefined, fp: x.fp || undefined, ip: x.ip || undefined, reason, until }));
    await BannedDevice.deleteMany({ user: user._id });
    if (docs.length) await BannedDevice.insertMany(docs);
  }
  const unbanDevices = userId => BannedDevice.deleteMany({ user: userId });

  // ---------- сессии ----------
  const sign = (user, sid) => jwt.sign({ id: String(user._id), sid }, JWT_SECRET, { expiresIn: `${SESSION_DAYS}d` });

  // создаёт «устройство» в аккаунте, ставит защищённую куку и возвращает токен
  async function issue(req, res, user, method) {
    const d = deviceOf(req), ua = String(req.headers['user-agent'] || '').slice(0, 300), sid = crypto.randomBytes(16).toString('hex');
    await Session.create({ user: user._id, sid, ...d, ua, ...describe(ua), method });
    const extra = await Session.find({ user: user._id }).sort({ lastSeen: -1 }).skip(MAX_DEVICES).select('_id').lean();
    if (extra.length) await Session.deleteMany({ _id: { $in: extra.map(x => x._id) } });
    const token = sign(user, sid);
    setCookie(req, res, 'lk', token, { maxAge: SESSION_DAYS * 86400 });
    return token;
  }

  // Проверка входа. Токен из заголовка Authorization работает всегда,
  // кука — только для чтения (GET), чтобы чужой сайт не мог выполнить действие от имени пользователя.
  async function resolve(req, cookieOk) {
    if (req._auth && req._auth.cookieOk === cookieOk) return req._auth.r;
    const r = await resolveNow(req, cookieOk);
    req._auth = { cookieOk, r };
    return r;
  }
  async function resolveNow(req, cookieOk) {
    const h = req.headers.authorization || '';
    let token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token && cookieOk) token = (req.cookies ||= parseCookies(req.headers.cookie)).lk;
    if (!token) return { code: 401 };
    let p;
    try { p = jwt.verify(token, JWT_SECRET); } catch { return { code: 401 }; }
    if (!p.sid) return { code: 401 };                       // старые токены без устройства — нужен новый вход
    const ses = await Session.findOne({ sid: p.sid, user: p.id });
    if (!ses) return { code: 401 };                         // вышли с этого устройства
    const user = await User.findById(p.id);
    if (!user) return { code: 401 };
    if (await checkBan(user)) return { code: 403, ban: banInfo(user) };
    const dev = await deviceBan(req);
    if (dev) return { code: 403, ban: devBanInfo(dev) };
    if (Date.now() - ses.lastSeen > 5 * 60 * 1000) Session.updateOne({ _id: ses._id }, { lastSeen: new Date(), ip: String(req.ip || '').slice(0, 64) }).catch(() => {});
    return { user, ses, token, code: 200 };
  }

  const auth = async (req, res, next) => {
    try {
      const r = await resolve(req, req.method === 'GET' || req.method === 'HEAD');
      if (r.code === 200) { req.user = r.user; req.session = r.ses; return next(); }
      if (r.ban) return res.status(403).json(r.ban);
      res.status(401).json({ message: 'Сессия истекла, войдите заново', relogin: true });
    } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); }
  };

  // ---------- «ворота»: без входа сайт не открывается ----------
  const PUBLIC = [
    /^\/login\.html$/, /^\/ban\.js$/, /^\/install\.js$/, /^\/sw\.js$/, /^\/manifest\.webmanifest$/, /^\/icons\//, /^\/favicon\.ico$/, /^\/api\/social\/avatar\/[a-f\d]{24}$/,   // аватарки — картинки в списках
    /^\/(tailwind\.css|ui\.css|ui\.js)$/,                 // оформление нужно и странице входа
    /^\/api\/auth\/(login|register|config|device-status|bootstrap|forgot|reset|google-verify)$/, /^\/auth\/(google|vk)(\/callback)?$/,
    /^\/view\//                                             // доступ по подписанной ссылке (см. server.js)
  ];
  const deviceCookie = (req, res, next) => {
    const c = req.cookies ||= parseCookies(req.headers.cookie);
    if (!/^[a-f0-9]{32}$/.test(c.sd || '')) {
      c.sd = crypto.randomBytes(16).toString('hex');
      setCookie(req, res, 'sd', c.sd, { maxAge: 5 * 365 * 86400 });
    }
    req.sd = c.sd;
    next();
  };
  async function gate(req, res, next) {
    try {
      if (PUBLIC.some(r => r.test(req.path))) return next();
      const isApi = /^\/(api|files)\//.test(req.path);
      const isPage = !isApi && (req.path === '/' || /\.html$/.test(req.path));
      // скрипты и картинки сайта: достаточно действующей подписи токена (без обращения к базе)
      if (!isApi && !isPage && (req.method === 'GET' || req.method === 'HEAD')) {
        const t = (req.cookies ||= parseCookies(req.headers.cookie)).lk;
        try { if (t && jwt.verify(t, JWT_SECRET).sid) return next(); } catch { /* ниже отказ */ }
        return res.status(401).end();
      }
      const r = await resolve(req, req.method === 'GET' || req.method === 'HEAD');
      if (r.code === 200) { req.viewer = r.user; return next(); }
      if (isPage) return res.redirect('/login.html' + (req.path === '/' && /^[a-f\d]{24}$/i.test(String(req.query.post || '')) ? '?next=' + encodeURIComponent('/?post=' + req.query.post) : ''));
      if (r.ban) return res.status(403).json(r.ban);
      res.status(401).json({ message: 'Войдите в аккаунт', relogin: true });
    } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); }
  }

  // ---------- ограничение частоты ----------
  const hits = new Map();
  const limit = (name, max, ms) => (req, res, next) => {
    const k = name + ':' + (req.user ? req.user._id : req.ip), now = Date.now();   // вошедших считаем по аккаунту: у группы в одном Wi-Fi лимит не общий
    const a = (hits.get(k) || []).filter(t => now - t < ms);
    if (a.length >= max) return res.status(429).json({ message: 'Слишком много попыток. Подождите немного и попробуйте снова.' });
    a.push(now); hits.set(k, a); next();
  };
  setInterval(() => { const now = Date.now(); for (const [k, a] of hits) if (!a.length || now - a[a.length - 1] > 24 * 3600e3) hits.delete(k); }, 10 * 60e3).unref();

  // ---------- ссылки на папки-сайты (песочница не передаёт куки, поэтому доступ — в самой ссылке) ----------
  const VIEW_SECRET = JWT_SECRET + ':view';
  const viewToken = presId => jwt.sign({ p: String(presId) }, VIEW_SECRET, { expiresIn: '24h' });
  const checkViewToken = (tok, presId) => { try { return jwt.verify(tok, VIEW_SECRET).p === String(presId); } catch { return false; } };

  // ---------- API: устройства и служебные запросы входа ----------
  function mount(app) {
    app.get('/api/auth/config', (req, res) => res.json({
      google: !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
      vk: !!process.env.VK_CLIENT_ID
    }));

    // страница входа спрашивает: это устройство/аккаунт заблокирован? уже вошли?
    app.get('/api/auth/device-status', async (req, res) => {
      try {
        const r = await resolve(req, true);
        if (r.ban) return res.json(r.ban);
        const dev = await deviceBan(req);
        if (dev) return res.json(devBanInfo(dev));
        res.json({ banned: false, authed: r.code === 200 });
      } catch (e) { console.error(e); res.json({ banned: false, authed: false }); }
    });

    // вернуть токен текущего входа (после входа через Google/VK и при потере localStorage)
    app.get('/api/auth/bootstrap', async (req, res) => {
      try {
        const r = await resolve(req, true);
        if (r.ban) return res.status(403).json(r.ban);
        if (r.code !== 200) return res.status(401).json({ message: 'Войдите в аккаунт' });
        setCookie(req, res, 'lk', r.token, { maxAge: SESSION_DAYS * 86400 });
        const u = r.user;
        res.json({ token: r.token, user: { _id: u._id, id: u._id, fullName: u.fullName, email: u.email, role: u.role, stats: u.stats, balance: u.balance || 0, favorites: (u.favorites || []).map(String) } });
      } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); }
    });

    app.post('/api/auth/logout', auth, async (req, res) => {
      await Session.deleteOne({ _id: req.session._id }).catch(() => {});
      clearCookie(req, res, 'lk');
      res.json({});
    });

    app.get('/api/auth/sessions', auth, async (req, res) => {
      const list = await Session.find({ user: req.user._id }).sort({ lastSeen: -1 }).lean();
      res.json({
        max: MAX_DEVICES,
        sessions: list.map(s => ({ id: s._id, device: s.device || 'Неизвестное устройство', kind: s.kind || 'Компьютер', ip: s.ip || '', method: s.method || '', created: s.createdAt, lastSeen: s.lastSeen, current: String(s._id) === String(req.session._id) }))
      });
    });

    app.delete('/api/auth/sessions/:id', auth, async (req, res) => {
      if (!/^[a-f\d]{24}$/i.test(req.params.id)) return res.status(404).json({ message: 'Устройство не найдено' });
      const del = await Session.findOneAndDelete({ _id: req.params.id, user: req.user._id });
      if (!del) return res.status(404).json({ message: 'Устройство не найдено' });
      const current = String(del._id) === String(req.session._id);
      if (current) clearCookie(req, res, 'lk');
      res.json({ current });
    });

    app.post('/api/auth/sessions/logout-others', auth, async (req, res) => {
      const r = await Session.deleteMany({ user: req.user._id, _id: { $ne: req.session._id } });
      res.json({ removed: r.deletedCount || 0 });
    });
  }

  return { Session, BannedDevice, auth, gate, deviceCookie, issue, resolve, deviceBan, devBanInfo, banDevices, unbanDevices, emailKey, limit, deviceOf, parseCookies, setCookie, clearCookie, viewToken, checkViewToken, mount, STAFF };
};
