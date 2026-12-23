// Контроль места в базе и резервные копии
const mongoose = require('mongoose');
const zlib = require('zlib');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');

const LIMIT = (Number(process.env.STORAGE_LIMIT_MB) || 450) * 1048576;
const SKIP = /^(system\.|sessions$|resetcodes$|pwdchangecodes$)/;

async function usage() {
  const s = await mongoose.connection.db.stats();
  return { used: (s.dataSize || 0) + (s.indexSize || 0), limit: LIMIT };
}

// новые файлы не принимаются, когда база почти заполнена
async function guard(req, res, next) {
  if (!req.is('multipart/form-data')) return next();
  try {
    const u = await usage();
    if (u.used + Number(req.headers['content-length'] || 0) > u.limit) {
      res.set('Connection', 'close');
      return res.status(507).json({ message: 'Место на сервере заканчивается. Напишите администратору.' });
    }
  } catch (e) { console.error('Не удалось узнать размер базы:', e.message); }
  next();
}

// по строке на документ: все коллекции вместе с файлами (GridFS)
async function* dump() {
  const { EJSON } = mongoose.mongo.BSON, db = mongoose.connection.db;
  for (const { name } of await db.listCollections({ type: 'collection' }).toArray()) {
    if (SKIP.test(name)) continue;
    for await (const d of db.collection(name).find()) yield EJSON.stringify({ c: name, d }, { relaxed: false }) + '\n';
  }
}
const backupTo = out => pipeline(Readable.from(dump()), zlib.createGzip(), out);

// подробности для админки: файлы по типам, самые большие, записи, состояние сервера
const TYPES = [['Видео', /\.(mp4|webm|mov)$/i], ['Фото', /\.(jpe?g|png|gif|webp|heic)$/i], ['Голосовые и аудио', /\.(mp3|ogg|m4a|wav|weba)$/i], ['PDF', /\.pdf$/i]];
async function details() {
  const db = mongoose.connection.db, types = {}, top = [];
  for await (const f of db.collection('materials.files').find({}, { projection: { filename: 1, length: 1 } }).sort({ length: -1 })) {
    const name = String(f.filename || 'без имени'), size = f.length || 0;
    const t = name.startsWith('circle-') ? 'Кружки' : (TYPES.find(x => x[1].test(name)) || ['Другое'])[0];
    types[t] = types[t] || { n: 0, size: 0 }; types[t].n++; types[t].size += size;
    if (top.length < 5) top.push({ name, size });
  }
  const counts = {};
  for (const { name } of await db.listCollections({ type: 'collection' }).toArray())
    if (!SKIP.test(name) && !/^materials\./.test(name)) counts[name] = await db.collection(name).estimatedDocumentCount();
  const weekId = mongoose.mongo.ObjectId.createFromTime(Math.floor(Date.now() / 1000) - 7 * 86400);
  return { types, top, counts, newUsers: await db.collection('users').countDocuments({ _id: { $gte: weekId } }),
    uptime: Math.round(process.uptime()), memory: process.memoryUsage().rss };
}

function mount(app, { auth }) {
  const only = roles => (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ message: 'Нет доступа' });
  app.get('/api/admin/storage', auth, only(['Администратор', 'Модератор']), async (req, res) => {
    try { res.json(await usage()); } catch { res.status(500).json({ message: 'Ошибка сервера' }); }
  });
  app.get('/api/admin/system', auth, only(['Администратор']), async (req, res) => {
    try { res.json(await details()); } catch (e) { console.error('Статистика:', e.message); res.status(500).json({ message: 'Ошибка сервера' }); }
  });
  app.get('/api/admin/backup', auth, only(['Администратор']), async (req, res) => {
    res.set({ 'Content-Type': 'application/gzip', 'Cache-Control': 'no-store' });
    try { await backupTo(res); } catch (e) { console.error('Копия не создана:', e.message); res.destroy(); }
  });
}
module.exports = { guard, mount, backupTo };
