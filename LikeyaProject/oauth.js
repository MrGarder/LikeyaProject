// Вход через Google и VK ID (редирект-схема: работает и в браузере, и в установленном приложении)
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

module.exports = (app, { User, sec, signupRole, clean, checkBan, JWT_SECRET }) => {
  const b64 = buf => Buffer.from(buf).toString('base64url');
  const baseUrl = req => (process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
  const back = (res, code) => res.redirect('/login.html' + (code ? '?err=' + code : '?oauth=1'));

  const PROVIDERS = {
    google: { field: 'googleId', label: 'Google', on: () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) },
    vk: { field: 'vkId', label: 'VK', on: () => !!process.env.VK_CLIENT_ID }
  };

  // состояние входа лежит в короткоживущей защищённой куке (защита от подмены ответа)
  const putState = (req, res, name, data) => sec.setCookie(req, res, 'oa_' + name, jwt.sign(data, JWT_SECRET, { expiresIn: '10m' }), { maxAge: 600, path: '/auth' });
  const takeState = (req, res, name) => {
    const c = sec.parseCookies(req.headers.cookie)['oa_' + name];
    sec.clearCookie(req, res, 'oa_' + name, '/auth');
    try { return c ? jwt.verify(c, JWT_SECRET) : null; } catch { return null; }
  };

  // находит или создаёт аккаунт и открывает сессию
  async function signIn(req, res, p, provider) {
    const field = PROVIDERS[provider].field;
    if (await sec.deviceBan(req)) return back(res, 'device');
    let user = await User.findOne({ [field]: p.id });
    // Google подтверждает почту — можно привязать к уже существующему аккаунту с той же почтой
    if (!user && provider === 'google' && p.email && p.verified) {
      user = await User.findOne({ emailKey: sec.emailKey(p.email) });
      if (user) { user[field] = p.id; await user.save(); }
    }
    if (!user) {
      const email = provider === 'google' && p.email && p.verified ? p.email.toLowerCase() : `${provider}_${p.id}@oauth.local`;
      const d = sec.deviceOf(req);
      user = await User.create({
        fullName: clean(p.name) || 'Пользователь', email, emailKey: sec.emailKey(email),
        password: await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10),   // пароля нет: вход только через сервис
        role: signupRole(email, ''), [field]: p.id,
        regDeviceId: d.deviceId, regSd: d.sd, regFp: d.fp, regIp: d.ip
      });
    }
    await checkBan(user);   // снимает истёкшую блокировку; активную покажет страница входа
    await sec.issue(req, res, user, PROVIDERS[provider].label);
    back(res);
  }

  const form = o => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(o) });
  const guard = (provider, fn) => async (req, res) => {
    if (!PROVIDERS[provider].on()) return back(res, 'off');
    try { await fn(req, res); } catch (e) { console.error('OAuth', provider, e); back(res, 'fail'); }
  };

  // ---------- Google ----------
  app.get('/auth/google', sec.limit('oauth', 30, 10 * 60e3), guard('google', async (req, res) => {
    const state = b64(crypto.randomBytes(16));
    putState(req, res, 'google', { s: state });
    res.redirect('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID, redirect_uri: baseUrl(req) + '/auth/google/callback', response_type: 'code',
      scope: 'openid email profile', state, prompt: 'select_account'
    }));
  }));

  app.get('/auth/google/callback', guard('google', async (req, res) => {
    const st = takeState(req, res, 'google');
    if (req.query.error) return back(res, 'denied');
    if (!st || !req.query.code || st.s !== req.query.state) return back(res, 'state');
    const r = await fetch('https://oauth2.googleapis.com/token', form({
      code: String(req.query.code), client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: baseUrl(req) + '/auth/google/callback', grant_type: 'authorization_code'
    }));
    const t = await r.json();
    if (!r.ok || !t.id_token) throw new Error('Google token: ' + JSON.stringify(t));
    // id_token получен напрямую от Google по защищённому соединению; проверяем, что он выдан нашему приложению
    const c = JSON.parse(Buffer.from(t.id_token.split('.')[1], 'base64url').toString());
    if (c.aud !== process.env.GOOGLE_CLIENT_ID || !/^(https:\/\/)?accounts\.google\.com$/.test(c.iss) || c.exp * 1000 < Date.now()) throw new Error('Google id_token не подходит');
    await signIn(req, res, { id: c.sub, email: c.email, verified: c.email_verified === true || c.email_verified === 'true', name: c.name || c.given_name }, 'google');
  }));

  // ---------- VK ID (OAuth 2.1 + PKCE) ----------
  app.get('/auth/vk', sec.limit('oauth', 30, 10 * 60e3), guard('vk', async (req, res) => {
    const state = b64(crypto.randomBytes(16)), verifier = b64(crypto.randomBytes(32));
    putState(req, res, 'vk', { s: state, v: verifier });
    res.redirect('https://id.vk.com/authorize?' + new URLSearchParams({
      response_type: 'code', client_id: process.env.VK_CLIENT_ID, redirect_uri: baseUrl(req) + '/auth/vk/callback', state,
      code_challenge: b64(crypto.createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256'
    }));
  }));

  app.get('/auth/vk/callback', guard('vk', async (req, res) => {
    const st = takeState(req, res, 'vk');
    if (req.query.error) return back(res, 'denied');
    if (!st || !req.query.code || !req.query.device_id || st.s !== req.query.state) return back(res, 'state');
    const r = await fetch('https://id.vk.com/oauth2/auth', form({
      grant_type: 'authorization_code', code: String(req.query.code), code_verifier: st.v, client_id: process.env.VK_CLIENT_ID,
      device_id: String(req.query.device_id), redirect_uri: baseUrl(req) + '/auth/vk/callback', state: st.s
    }));
    const t = await r.json();
    if (!r.ok || !t.access_token || !t.user_id) throw new Error('VK token: ' + JSON.stringify(t));
    const ui = await (await fetch('https://id.vk.com/oauth2/user_info', form({ client_id: process.env.VK_CLIENT_ID, access_token: t.access_token }))).json().catch(() => ({}));
    const u = ui.user || {};
    await signIn(req, res, { id: String(t.user_id), name: [u.first_name, u.last_name].filter(Boolean).join(' ') }, 'vk');
  }));
};
