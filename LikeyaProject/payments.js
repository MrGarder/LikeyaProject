// Кошелёк, донаты, вывод средств и рекламные места
const mongoose = require('mongoose');
const { Schema, Types } = mongoose;
const ref = { type: Schema.Types.ObjectId, required: true };

const METHODS = require('./pay-methods');
const CURRENCY = 'LK';   // Ликоин: 1 LK = 1 KGS
const USD_RATE = Number(process.env.USD_RATE) > 0 ? Number(process.env.USD_RATE) : 87.45;   // KGS за 1 доллар (НБКР, декабрь 2026)
const MIN_TOPUP = 50, MIN_WITHDRAW = 250, MAX_WITHDRAW_DAY = 10000, MIN_DONATE = 10, MAX_DONATE = 100000, MAX_TOPUP = 1000000;
const FEE_PERCENT = Math.min(50, Math.max(0, Number(process.env.PLATFORM_FEE_PERCENT) || 0)); // комиссия сайта с доната

const Tx = mongoose.model('Tx', new Schema({
  user: ref, type: String, amount: Number, balanceAfter: Number, note: String, pres: Schema.Types.ObjectId
}, { timestamps: true }));
const TopUp = mongoose.model('TopUp', new Schema({
  user: ref, amount: Number, reference: String, method: String, receipt: String, status: { type: String, default: 'pending' }, decidedBy: Schema.Types.ObjectId, decidedAt: Date, note: String
}, { timestamps: true }));
const Withdrawal = mongoose.model('Withdrawal', new Schema({
  user: ref, amount: Number, details: String, method: String, account: String, holder: String, comment: String, qr: String, status: { type: String, default: 'pending' }, decidedBy: Schema.Types.ObjectId, decidedAt: Date, note: String
}, { timestamps: true }));
const Donation = mongoose.model('Donation', new Schema({
  from: ref, to: ref, pres: Schema.Types.ObjectId, fromName: String, amount: Number, fee: Number, message: String
}, { timestamps: true }));
const Purchase = () => mongoose.model('Purchase');
const Ad = mongoose.model('Ad', new Schema({
  title: String, text: String, link: String, image: String, slot: { type: String, default: 'all' },
  active: { type: Boolean, default: true }, endsAt: Date, views: { type: Number, default: 0 }, clicks: { type: Number, default: 0 }
}, { timestamps: true }));

module.exports = (app, { auth, User, Presentation, ADMIN_EMAIL, clean }) => {
  const STAFF = ['Администратор', 'Модератор'];
  const adminOnly = (req, res, next) => req.user.role === 'Администратор' ? next() : res.status(403).json({ message: 'Только администратор' });
  const run = fn => async (req, res) => { try { await fn(req, res); } catch (e) { if (e.status) return res.status(e.status).json({ message: e.message, ...e.extra }); console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); } };
  const money = v => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? n : NaN; };
  const note = v => clean(String(v || '')).slice(0, 140);

  // все денежные операции идут в транзакции: либо проходят целиком, либо не меняется ничего
  const atomic = fn => mongoose.connection.transaction(fn);
  const fail = (status, message, extra) => Object.assign(new Error(message), { status, extra });
  const debit = (session, id, amount) => User.findOneAndUpdate({ _id: id, balance: { $gte: amount } }, { $inc: { balance: -amount } }, { new: true, session }).select('balance');
  const credit = async (session, id, amount) => {
    const u = await User.findOneAndUpdate({ _id: id }, { $inc: { balance: amount } }, { new: true, session }).select('balance');
    if (!u) throw fail(404, 'Получатель не найден');
    return u;
  };
  const addTx = (session, user, type, amount, balanceAfter, text, pres) => Tx.create([{ user, type, amount, balanceAfter, note: text, pres }], { session });
  // перевод получателю, комиссия — владельцу сайта (если он есть и это не сам получатель)
  async function transfer(session, target, amount, type, text, pres) {
    let fee = Math.floor(amount * FEE_PERCENT / 100);
    const owner = fee > 0 ? await ownerUser() : null, take = owner && String(owner._id) !== String(target._id);
    const net = take ? amount - fee : amount;
    const got = await credit(session, target._id, net);
    await addTx(session, target._id, type, net, got.balance, text, pres);
    if (take) { const o = await credit(session, owner._id, fee); await addTx(session, owner._id, 'fee', fee, o.balance, 'Комиссия сайта'); }
    return take ? fee : 0;
  }
  // картинка: только JPEG в виде data URL, не больше ~450 КБ
  const picture = v => typeof v === 'string' && v.length < 600000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v) ? v : undefined;
  const methodById = id => METHODS.find(m => m.id === id);
  // «сутки» считаются по времени Бишкека (UTC+6)
  const dayStart = () => { const shift = 6 * 3600e3; return new Date(Math.floor((Date.now() + shift) / 86400e3) * 86400e3 - shift); };
  const withdrawnToday = async (user, session) => {
    const q = Withdrawal.aggregate([{ $match: { user, status: { $ne: 'rejected' }, createdAt: { $gte: dayStart() } } }, { $group: { _id: null, n: { $sum: '$amount' } } }]);
    if (session) q.session(session);
    const [r] = await q;
    return r?.n || 0;
  };
  const config = () => ({ currency: CURRENCY, usdRate: USD_RATE, methods: METHODS, maxWithdrawDay: MAX_WITHDRAW_DAY, payInfo: process.env.PAY_INFO || '', minTopup: MIN_TOPUP, minWithdraw: MIN_WITHDRAW, minDonate: MIN_DONATE, feePercent: FEE_PERCENT });

  app.get('/api/pay/config', (req, res) => res.json(config()));

  // ---------- мой кошелёк ----------
  app.get('/api/pay/me', auth, run(async (req, res) => {
    const [txs, topups, withdrawals] = await Promise.all([
      Tx.find({ user: req.user._id }).sort({ _id: -1 }).limit(40).lean(),
      TopUp.find({ user: req.user._id }).sort({ _id: -1 }).limit(10).select('-receipt').lean(),
      Withdrawal.find({ user: req.user._id }).sort({ _id: -1 }).limit(10).select('-qr').lean()
    ]);
    res.json({ balance: req.user.balance || 0, txs, topups, withdrawals, withdrawnToday: await withdrawnToday(req.user._id), config: config() });
  }));

  // заявка на пополнение: администратор подтверждает после проверки перевода
  app.post('/api/pay/topup', auth, run(async (req, res) => {
    const amount = money(req.body.amount);
    if (!(amount >= MIN_TOPUP && amount <= MAX_TOPUP)) return res.status(400).json({ message: `Сумма пополнения от ${MIN_TOPUP} ${CURRENCY}` });
    if (await TopUp.countDocuments({ user: req.user._id, status: 'pending' }) >= 5) return res.status(400).json({ message: 'Слишком много заявок в ожидании' });
    const method = methodById(req.body.method), receipt = picture(req.body.receipt);
    if (!method) return res.status(400).json({ message: 'Выберите банк или способ оплаты' });
    if (!receipt) return res.status(400).json({ message: 'Прикрепите фото чека' });
    await TopUp.create({ user: req.user._id, amount, method: method.name, receipt, reference: note(req.body.ref) });
    res.json({});
  }));

  // вывод: сумма сразу резервируется, администратор выплачивает вручную
  app.post('/api/pay/withdraw', auth, run(async (req, res) => {
    const amount = money(req.body.amount), method = methodById(req.body.method);
    const account = note(req.body.account), holder = note(req.body.holder), comment = note(req.body.comment), qr = picture(req.body.qr);
    if (!(amount >= MIN_WITHDRAW && amount <= MAX_WITHDRAW_DAY)) return res.status(400).json({ message: `Вывод от ${MIN_WITHDRAW} до ${MAX_WITHDRAW_DAY} ${CURRENCY}` });
    if (!method) return res.status(400).json({ message: 'Выберите банк' });
    if (!account && !qr) return res.status(400).json({ message: 'Укажите номер карты / телефона или прикрепите QR-код' });
    let balance;
    await atomic(async session => {
      // сначала списание: параллельные заявки одного человека выстраиваются в очередь, и лимит не обойти
      const after = await debit(session, req.user._id, amount);
      if (!after) throw fail(400, 'Недостаточно средств');
      const used = await withdrawnToday(req.user._id, session);
      if (used + amount > MAX_WITHDRAW_DAY) throw fail(400, `Дневной лимит ${MAX_WITHDRAW_DAY} ${CURRENCY}. Сегодня можно ещё: ${Math.max(0, MAX_WITHDRAW_DAY - used)}`);
      await Withdrawal.create([{ user: req.user._id, amount, method: method.name, account, holder, comment, qr }], { session });
      await addTx(session, req.user._id, 'withdraw', -amount, after.balance, `Заявка на вывод: ${method.name}`);
      balance = after.balance;
    });
    res.json({ balance });
  }));

  // ---------- донаты ----------
  const ownerUser = () => ADMIN_EMAIL ? User.findOne({ email: new RegExp('^' + ADMIN_EMAIL.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') }).select('_id banned') : null;

  app.post('/api/pay/donate', auth, run(async (req, res) => {
    const amount = money(req.body.amount);
    if (!(amount >= MIN_DONATE && amount <= MAX_DONATE)) return res.status(400).json({ message: `Сумма доната от ${MIN_DONATE} до ${MAX_DONATE} ${CURRENCY}` });
    let target, pres = null;
    if (req.body.presId) {
      pres = Types.ObjectId.isValid(req.body.presId) && await Presentation.findById(req.body.presId);
      if (!pres) return res.status(404).json({ message: 'Материал не найден' });
      if (!pres.donations) return res.status(400).json({ message: 'Автор не принимает донаты за этот материал' });
      target = pres.authorId && Types.ObjectId.isValid(pres.authorId) ? await User.findById(pres.authorId) : await User.findOne({ email: pres.authorEmail });
    } else if (req.body.userId) target = Types.ObjectId.isValid(req.body.userId) && await User.findById(req.body.userId);
    else if (req.body.site) target = await ownerUser();
    if (!target) return res.status(404).json({ message: 'Получатель не найден' });
    if (target.banned) return res.status(400).json({ message: 'Получатель сейчас недоступен' });
    if (String(target._id) === String(req.user._id)) return res.status(400).json({ message: 'Нельзя поддержать самого себя' });

    const name = req.user.fullName || 'Пользователь';
    let balance;
    await atomic(async session => {
      const after = await debit(session, req.user._id, amount);
      if (!after) throw fail(400, 'Недостаточно средств на балансе', { needTopup: true });
      const fee = await transfer(session, target, amount, 'donate_in', `Донат от ${name}`, pres?._id);
      await Donation.create([{ from: req.user._id, to: target._id, pres: pres?._id, fromName: name, amount, fee, message: note(req.body.message) }], { session });
      await addTx(session, req.user._id, 'donate_out', -amount, after.balance, `Поддержка: ${target.fullName || 'автор'}`, pres?._id);
      balance = after.balance;
    });
    res.json({ balance });
  }));

  // ---------- платный доступ к материалу ----------
  app.post('/api/pay/unlock/:id', auth, run(async (req, res) => {
    const pres = Types.ObjectId.isValid(req.params.id) && await Presentation.findById(req.params.id);
    if (!pres) return res.status(404).json({ message: 'Материал не найден' });
    const price = pres.price || 0;
    const mine = (pres.authorId && pres.authorId === String(req.user._id)) || pres.authorEmail === req.user.email;
    if (!(price > 0) || mine || STAFF.includes(req.user.role)) return res.json({ ok: true });
    const target = pres.authorId && Types.ObjectId.isValid(pres.authorId) ? await User.findById(pres.authorId) : await User.findOne({ email: pres.authorEmail });
    if (!target || target.banned) return res.status(400).json({ message: 'Автор сейчас недоступен' });
    // запись о покупке уникальна: двойной клик не спишет деньги дважды
    let balance;
    try {
      await atomic(async session => {
        await Purchase().create([{ user: req.user._id, pres: pres._id, amount: price }], { session });
        const after = await debit(session, req.user._id, price);
        if (!after) throw fail(400, 'Недостаточно средств на балансе', { needTopup: true });
        await transfer(session, target, price, 'unlock_in', `Доступ купил(а) ${req.user.fullName || 'пользователь'}`, pres._id);
        await addTx(session, req.user._id, 'unlock_out', -price, after.balance, `Доступ: ${pres.title || 'материал'}`, pres._id);
        balance = after.balance;
      });
    } catch (e) { if (e.code === 11000) return res.json({ ok: true }); throw e; }
    res.json({ ok: true, balance });
  }));

  app.get('/api/pay/post/:id', run(async (req, res) => {
    const pres = Types.ObjectId.isValid(req.params.id) && await Presentation.findById(req.params.id).select('donations donationGoal price');
    if (!pres) return res.json({ enabled: false });
    const [agg] = await Donation.aggregate([{ $match: { pres: pres._id } }, { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }]);
    const recent = await Donation.find({ pres: pres._id }).sort({ _id: -1 }).limit(5).select('fromName amount message').lean();
    res.json({ enabled: !!pres.donations, goal: pres.donationGoal || 0, price: pres.price || 0, total: agg?.total || 0, count: agg?.count || 0,
      recent: recent.map(d => ({ name: d.fromName, amount: d.amount, message: d.message })) });
  }));

  // автор (или модератор) включает/выключает донаты и ставит цель
  app.patch('/api/pay/post/:id', auth, run(async (req, res) => {
    const p = Types.ObjectId.isValid(req.params.id) && await Presentation.findById(req.params.id);
    if (!p) return res.status(404).json({ message: 'Материал не найден' });
    const isOwner = (p.authorId && p.authorId === String(req.user._id)) || p.authorEmail === req.user.email;
    if (!isOwner && !STAFF.includes(req.user.role)) return res.status(403).json({ message: 'Нет прав' });
    p.donations = !!req.body.enabled;
    const goal = money(req.body.goal);
    p.donationGoal = goal > 0 && goal <= 10000000 ? goal : 0;
    if (req.body.price !== undefined) { const price = money(req.body.price); p.price = price > 0 && price <= 100000 ? price : 0; }
    await p.save();
    res.json({});
  }));

  // ---------- администратор: заявки ----------
  app.get('/api/pay/admin/summary', auth, adminOnly, run(async (req, res) => {
    const who = async list => {
      const users = new Map((await User.find({ _id: { $in: list.map(x => x.user) } }).select('fullName email')).map(u => [String(u._id), u]));
      return list.map(x => ({ id: x._id, amount: x.amount, method: x.method, ref: x.reference, details: x.method && x.account !== undefined ? [x.method, x.account, x.holder, x.comment].filter(Boolean).join(' · ') : x.details, date: x.createdAt,
        name: users.get(String(x.user))?.fullName || '—', email: users.get(String(x.user))?.email || '' }));
    };
    const [topups, withdrawals] = await Promise.all([
      TopUp.find({ status: 'pending' }).sort({ _id: 1 }).select('-receipt').lean(), Withdrawal.find({ status: 'pending' }).sort({ _id: 1 }).select('-qr').lean()]);
    const [bal] = await User.aggregate([{ $group: { _id: null, n: { $sum: '$balance' } } }]);
    const [don] = await Donation.aggregate([{ $group: { _id: null, n: { $sum: '$amount' }, c: { $sum: 1 }, fee: { $sum: '$fee' } } }]);
    res.json({ topups: await who(topups), withdrawals: await who(withdrawals),
      totals: { balances: bal?.n || 0, donated: don?.n || 0, donations: don?.c || 0, fees: don?.fee || 0 } });
  }));

  // фото чека или QR-код из заявки
  app.get('/api/pay/admin/image/:kind/:id', auth, adminOnly, run(async (req, res) => {
    const [Model, key] = req.params.kind === 'topup' ? [TopUp, 'receipt'] : [Withdrawal, 'qr'];
    const doc = Types.ObjectId.isValid(req.params.id) && await Model.findById(req.params.id).select(key);
    if (!doc || !doc[key]) throw fail(404, 'Фото не прикреплено');
    res.json({ img: doc[key] });
  }));

  app.post('/api/pay/admin/topup/:id', auth, adminOnly, run(async (req, res) => {
    const ok = !!req.body.approve;
    if (!Types.ObjectId.isValid(req.params.id)) throw fail(404, 'Заявка не найдена или уже обработана');
    await atomic(async session => {
      const t = await TopUp.findOneAndUpdate({ _id: req.params.id, status: 'pending' },
        { status: ok ? 'approved' : 'rejected', decidedBy: req.user._id, decidedAt: new Date(), note: note(req.body.note) }, { session });
      if (!t) throw fail(404, 'Заявка не найдена или уже обработана');
      if (ok) { const a = await credit(session, t.user, t.amount); await addTx(session, t.user, 'topup', t.amount, a.balance, 'Пополнение'); }
    });
    res.json({});
  }));

  app.post('/api/pay/admin/withdraw/:id', auth, adminOnly, run(async (req, res) => {
    const paid = !!req.body.paid;
    if (!Types.ObjectId.isValid(req.params.id)) throw fail(404, 'Заявка не найдена или уже обработана');
    await atomic(async session => {
      const w = await Withdrawal.findOneAndUpdate({ _id: req.params.id, status: 'pending' },
        { status: paid ? 'paid' : 'rejected', decidedBy: req.user._id, decidedAt: new Date(), note: note(req.body.note) }, { session });
      if (!w) throw fail(404, 'Заявка не найдена или уже обработана');
      if (!paid) { const a = await credit(session, w.user, w.amount); await addTx(session, w.user, 'refund', w.amount, a.balance, 'Вывод отклонён, деньги возвращены'); }
    });
    res.json({});
  }));

  // ---------- реклама ----------
  const publicAd = a => ({ id: a._id, title: a.title, text: a.text, img: a.image ? `/api/ads/${a._id}/img` : null, go: `/api/ads/${a._id}/go` });
  const live = { active: true, $or: [{ endsAt: null }, { endsAt: { $exists: false } }, { endsAt: { $gt: new Date() } }] };

  app.get('/api/ads', run(async (req, res) => {
    const slot = req.query.slot === 'post' ? 'post' : 'home';
    const list = await Ad.find({ ...live, slot: { $in: [slot, 'all'] } }).select('-image').lean();
    list.sort(() => Math.random() - 0.5);
    const shown = list.slice(0, 3);
    const withImg = await Ad.find({ _id: { $in: shown.map(a => a._id) }, image: { $ne: null } }).select('_id').lean();
    const has = new Set(withImg.map(a => String(a._id)));
    if (shown.length) Ad.updateMany({ _id: { $in: shown.map(a => a._id) } }, { $inc: { views: 1 } }).catch(() => {});
    res.json({ ads: shown.map(a => publicAd({ ...a, image: has.has(String(a._id)) })), contact: process.env.AD_CONTACT || '' });
  }));

  app.get('/api/ads/:id/img', run(async (req, res) => {
    const a = Types.ObjectId.isValid(req.params.id) && await Ad.findById(req.params.id).select('image');
    const m = a && a.image && /^data:image\/jpeg;base64,(.+)$/.exec(a.image);
    if (!m) return res.status(404).end();
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=600' });
    res.end(Buffer.from(m[1], 'base64'));
  }));

  app.get('/api/ads/:id/go', run(async (req, res) => {
    const a = Types.ObjectId.isValid(req.params.id) && await Ad.findByIdAndUpdate(req.params.id, { $inc: { clicks: 1 } });
    if (!a || !/^https?:\/\//i.test(a.link || '')) return res.redirect('/');
    res.redirect(a.link);
  }));

  app.get('/api/ads/admin/all', auth, adminOnly, run(async (req, res) => {
    const list = await Ad.find().sort({ _id: -1 }).select('-image').lean();
    res.json(list.map(a => ({ id: a._id, title: a.title, text: a.text, link: a.link, slot: a.slot, active: a.active, endsAt: a.endsAt, views: a.views, clicks: a.clicks })));
  }));

  app.post('/api/ads/admin', auth, adminOnly, run(async (req, res) => {
    const b = req.body, title = clean(b.title).slice(0, 80), text = clean(b.text).slice(0, 200), link = String(b.link || '').trim().slice(0, 500);
    if (!title) return res.status(400).json({ message: 'Введите заголовок' });
    if (!/^https?:\/\/\S+$/i.test(link)) return res.status(400).json({ message: 'Ссылка должна начинаться с http:// или https://' });
    const image = typeof b.image === 'string' && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(b.image) && b.image.length < 600000 ? b.image : undefined;
    const days = money(b.days);
    await Ad.create({ title, text, link, image, slot: ['home', 'post', 'all'].includes(b.slot) ? b.slot : 'all',
      endsAt: days > 0 && days <= 3650 ? new Date(Date.now() + days * 86400000) : undefined });
    res.json({});
  }));

  app.post('/api/ads/admin/:id/toggle', auth, adminOnly, run(async (req, res) => {
    const a = Types.ObjectId.isValid(req.params.id) && await Ad.findById(req.params.id).select('active');
    if (!a) return res.status(404).json({ message: 'Реклама не найдена' });
    a.active = !a.active; await a.save(); res.json({});
  }));

  app.delete('/api/ads/admin/:id', auth, adminOnly, run(async (req, res) => {
    if (Types.ObjectId.isValid(req.params.id)) await Ad.deleteOne({ _id: req.params.id });
    res.json({});
  }));
};
