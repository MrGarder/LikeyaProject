// Личные настройки внешнего вида: фон сайта, музыка и фоны отдельных чатов. Хранятся в аккаунте, поэтому одинаковы на всех устройствах.
const fs = require('fs');
const os = require('os');
const multer = require('multer');
const mongoose = require('mongoose');
const { Schema } = mongoose;

const PRESETS = ['library', 'night', 'wine', 'forest', 'graphite', 'dawn', 'sand', 'ocean', 'plum', 'emerald', 'coffee', 'midnight', 'rose', 'steel'];
const MAX_TRACKS = 40, QUOTA = 200 * 1024 * 1024;
const LIMIT = { bg: 6, chatbg: 6, music: 15 };           // МБ на один файл
const IMG = new Set(['image/jpeg', 'image/png', 'image/webp']);
const AUD = new Set(['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/aac', 'audio/x-m4a', 'audio/m4a', 'audio/ogg', 'audio/webm', 'audio/wav', 'audio/x-wav']);

module.exports = (app, { auth, sec, grid, sendGridFile }) => {
  const Prefs = mongoose.model('UserPrefs', new Schema({ user: { type: String, unique: true }, data: { type: Schema.Types.Mixed, default: {} } }));
  const isId = v => /^[a-f\d]{24}$/i.test(String(v));
  const run = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error(e); res.status(e.status || 500).json({ message: e.status ? e.message : 'Ошибка сервера' }); } };
  const oid = v => new mongoose.Types.ObjectId(String(v));

  const fresh = () => ({ bg: { type: 'default' }, music: { current: 'default', tracks: [] }, chatBg: {} });
  const load = async uid => { const p = await Prefs.findOne({ user: uid }); const d = Object.assign(fresh(), p ? p.data : {}); d.music = Object.assign({ current: 'default', tracks: [] }, d.music); return d; };
  const save = (uid, data) => Prefs.findOneAndUpdate({ user: uid }, { data }, { upsert: true, new: true });
  const dropFile = async id => { const { bucket } = grid(); if (bucket && isId(id)) await bucket.delete(oid(id)).catch(() => {}); };
  const out = d => ({
    bg: d.bg, chatBg: d.chatBg,
    music: { current: d.music.current, tracks: d.music.tracks.map(t => ({ id: t.id, name: t.name, url: `/api/prefs/file/${t.id}` })) }
  });
  const usedFiles = d => new Set([d.bg && d.bg.file, ...Object.values(d.chatBg || {}).map(c => c && c.file)].filter(Boolean));

  // проверка одного описания фона: {type: default|preset|custom, preset?, file?}
  async function okBg(uid, v, kinds) {
    if (!v || typeof v !== 'object') return null;
    if (v.type === 'default') return { type: 'default' };
    if (v.type === 'preset' && PRESETS.includes(v.preset)) return { type: 'preset', preset: v.preset };
    if (v.type === 'custom' && isId(v.file)) {
      const { filesCol } = grid();
      const f = filesCol && await filesCol.findOne({ _id: oid(v.file), 'metadata.prefs': true, 'metadata.user': uid });
      if (f && kinds.includes(f.metadata.kind)) return { type: 'custom', file: String(f._id) };
    }
    return null;
  }

  app.get('/api/prefs', auth, run(async (req, res) => res.json(out(await load(String(req.user._id))))));

  app.put('/api/prefs', auth, sec.limit('prefs', 60, 10 * 60e3), run(async (req, res) => {
    const uid = String(req.user._id), d = await load(uid), before = usedFiles(d), b = req.body || {};
    if (b.bg) { const v = await okBg(uid, b.bg, ['bg']); if (!v) return res.status(400).json({ message: 'Неверный фон' }); d.bg = v; }
    if (b.chatBg && typeof b.chatBg === 'object') {
      for (const [key, val] of Object.entries(b.chatBg).slice(0, 20)) {
        if (!/^(\*|ru|en|[a-f\d]{24})$/i.test(key)) continue;
        if (val === null) { delete d.chatBg[key]; continue; }
        const v = await okBg(uid, val, ['chatbg']); if (!v) return res.status(400).json({ message: 'Неверный фон чата' });
        d.chatBg[key] = v;
      }
      if (Object.keys(d.chatBg).length > 120) return res.status(400).json({ message: 'Слишком много настроенных чатов' });
    }
    if (b.musicCurrent != null) {
      if (b.musicCurrent !== 'default' && !d.music.tracks.some(t => t.id === b.musicCurrent)) return res.status(400).json({ message: 'Такого трека нет' });
      d.music.current = b.musicCurrent;
    }
    await save(uid, d);
    const after = usedFiles(d);
    for (const id of before) if (!after.has(id)) await dropFile(id);     // старые картинки фона не копим
    res.json(out(d));
  }));

  // загрузка своего фона или трека
  const tmp = multer({ storage: multer.diskStorage({ destination: os.tmpdir() }), limits: { fileSize: 15 * 1024 * 1024, files: 1 } });
  app.post('/api/prefs/file', auth, sec.limit('prefs-up', 30, 3600e3), (req, res, next) => tmp.single('file')(req, res, e => e ? res.status(400).json({ message: 'Файл слишком большой' }) : next()), async (req, res) => {
    const f = req.file, rm = () => f && fs.unlink(f.path, () => {});
    try {
      const kind = String(req.body.kind || ''), uid = String(req.user._id);
      if (!LIMIT[kind] || !f) { rm(); return res.status(400).json({ message: 'Выберите файл' }); }
      const mime = String(f.mimetype || '').split(';')[0].trim().toLowerCase();
      if (kind === 'music' ? !AUD.has(mime) : !IMG.has(mime)) { rm(); return res.status(400).json({ message: kind === 'music' ? 'Нужен аудиофайл (MP3, M4A, OGG, WAV)' : 'Нужно изображение JPG, PNG или WebP' }); }
      if (f.size > LIMIT[kind] * 1024 * 1024) { rm(); return res.status(400).json({ message: `Файл слишком большой (до ${LIMIT[kind]} МБ)` }); }
      const { bucket, filesCol } = grid();
      if (!bucket) { rm(); return res.status(503).json({ message: 'База данных ещё подключается, повторите через минуту' }); }
      const d = await load(uid);
      if (kind === 'music' && d.music.tracks.length >= MAX_TRACKS) { rm(); return res.status(400).json({ message: `Можно добавить не больше ${MAX_TRACKS} треков` }); }
      const used = await filesCol.aggregate([{ $match: { 'metadata.prefs': true, 'metadata.user': uid } }, { $group: { _id: null, n: { $sum: '$length' } } }]).toArray();
      if ((used[0] ? used[0].n : 0) + f.size > QUOTA) { rm(); return res.status(400).json({ message: 'Место для ваших файлов закончилось. Удалите ненужные треки или фоны.' }); }
      const name = String(req.body.name || f.originalname || 'Трек').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[<>"'`\\]/g, '').trim().slice(0, 60) || 'Трек';
      const id = await new Promise((resolve, reject) => {
        const w = bucket.openUploadStream(f.originalname || kind, { contentType: mime, metadata: { prefs: true, user: uid, kind } });
        fs.createReadStream(f.path).on('error', reject).pipe(w).on('error', reject).on('finish', () => resolve(String(w.id)));
      });
      rm();
      if (kind === 'music') { d.music.tracks.push({ id, name }); await save(uid, d); }
      res.json({ id, name, url: `/api/prefs/file/${id}` });
    } catch (e) { rm(); console.error(e); res.status(500).json({ message: 'Не удалось сохранить файл' }); }
  });

  // отдаём файл только владельцу (работает для <img> и <audio> по cookie входа)
  app.get('/api/prefs/file/:id', auth, run(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).end();
    const { filesCol } = grid();
    const file = filesCol && await filesCol.findOne({ _id: oid(req.params.id), 'metadata.prefs': true, 'metadata.user': String(req.user._id) });
    if (!file) return res.status(404).end();
    await sendGridFile(req, res, file);
  }));

  // удалить свой трек
  app.delete('/api/prefs/music/:id', auth, run(async (req, res) => {
    const uid = String(req.user._id), d = await load(uid);
    const i = d.music.tracks.findIndex(t => t.id === req.params.id);
    if (i < 0) return res.status(404).json({ message: 'Трек не найден' });
    d.music.tracks.splice(i, 1);
    if (d.music.current === req.params.id) d.music.current = 'default';
    await save(uid, d); await dropFile(req.params.id);
    res.json(out(d));
  }));
};
