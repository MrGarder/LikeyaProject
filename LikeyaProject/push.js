// Уведомления на телефон и компьютер (Web Push). Приходят, даже когда сайт закрыт.
const webpush = require('web-push');
const mongoose = require('mongoose');
const { Schema } = mongoose;

// принимаем только адреса настоящих push-служб браузеров, чтобы сервер не ходил по чужим ссылкам
const HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;

module.exports = (app, { auth, sec, adminEmail }) => {
  const PushSub = mongoose.model('PushSub', new Schema({
    user: { type: Schema.Types.ObjectId, required: true, index: true },
    sid: String,                                   // вход (устройство): вышли из аккаунта — уведомления прекращаются
    endpoint: { type: String, required: true, unique: true },
    keys: { p256dh: String, auth: String }
  }));
  const Keys = mongoose.model('PushKeys', new Schema({ _id: String, publicKey: String, privateKey: String }));

  // ключи создаются сами один раз и хранятся в базе, настраивать ничего не нужно
  let keysP;
  const keys = () => keysP ||= (async () => {
    const k = await Keys.findOneAndUpdate({ _id: 'vapid' }, { $setOnInsert: webpush.generateVAPIDKeys() }, { upsert: true, new: true }).lean();
    webpush.setVapidDetails('mailto:' + (adminEmail || 'admin@example.com'), k.publicKey, k.privateKey);
    return k;
  })().catch(e => { keysP = null; throw e; });

  const run = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); } };

  app.get('/api/push/key', auth, run(async (req, res) => res.json({ key: (await keys()).publicKey })));
  app.post('/api/push/subscribe', auth, sec.limit('push', 60, 3600e3), run(async (req, res) => {
    const { endpoint, keys: k } = req.body || {};
    let url; try { url = new URL(endpoint); } catch { /* ниже отказ */ }
    if (!url || url.protocol !== 'https:' || !HOSTS.test(url.hostname) || !k?.p256dh || !k?.auth) return res.status(400).json({ message: 'Эта подписка не поддерживается' });
    await PushSub.updateOne({ endpoint: String(endpoint) }, { user: req.user._id, sid: req.session.sid, keys: { p256dh: String(k.p256dh), auth: String(k.auth) } }, { upsert: true });
    res.json({ ok: true });
  }));
  app.post('/api/push/unsubscribe', auth, run(async (req, res) => {
    await PushSub.deleteOne({ endpoint: String(req.body.endpoint || ''), user: req.user._id });
    res.json({ ok: true });
  }));

  // не ждём отправку: ответ пользователю не задерживается, а ошибка уведомления ничего не ломает
  function send(users, { title, body, url, tag }) {
    (async () => {
      const ids = [...new Set((users || []).filter(Boolean).map(String))];
      if (!ids.length) return;
      const subs = await PushSub.find({ user: { $in: ids } }).lean();
      if (!subs.length) return;
      const live = new Set((await mongoose.model('Session').find({ sid: { $in: subs.map(s => s.sid) } }).select('sid').lean()).map(s => s.sid));
      await keys();
      const payload = JSON.stringify({ title: String(title).slice(0, 80), body: String(body || '').slice(0, 160), url, tag });
      for (let i = 0; i < subs.length; i += 50) {
        await Promise.all(subs.slice(i, i + 50).map(async s => {
          if (!live.has(s.sid)) return PushSub.deleteOne({ _id: s._id });
          try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, { TTL: 86400, urgency: 'high', timeout: 10000 }); }
          catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await PushSub.deleteOne({ _id: s._id }); else console.error('Уведомление не отправлено:', e.statusCode || e.message); }
        }));
      }
    })().catch(e => console.error('Уведомления:', e.message));
  }
  return { send };
};
