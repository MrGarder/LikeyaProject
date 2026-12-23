// Панель управления: пользователи, баны, модераторы
module.exports = (app, { auth, User, isOwnerEmail, sec }) => {
  const STAFF = ['Администратор', 'Модератор'];
  const staff = (req, res, next) => STAFF.includes(req.user.role) ? next() : res.status(403).json({ message: 'Нет доступа' });
  const adminOnly = (req, res, next) => req.user.role === 'Администратор' ? next() : res.status(403).json({ message: 'Только администратор' });
  const run = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error(e); res.status(500).json({ message: 'Ошибка сервера' }); } };
  const isAdmin = u => u.role === 'Администратор' || isOwnerEmail(u.email);

  const target = async (req, res) => {
    const u = /^[a-f\d]{24}$/i.test(req.params.id) && await User.findById(req.params.id);
    if (!u) { res.status(404).json({ message: 'Пользователь не найден' }); return null; }
    if (String(u._id) === String(req.user._id)) { res.status(400).json({ message: 'Нельзя применить это к себе' }); return null; }
    if (isAdmin(u)) { res.status(403).json({ message: 'Администратора нельзя трогать' }); return null; }
    return u;
  };

  app.get('/api/admin/users', auth, staff, run(async (req, res) => {
    const Presentation = require('mongoose').model('Presentation');
    const users = await User.find().select('-password -favorites').sort({ _id: -1 }).lean();
    const posts = new Map((await Presentation.aggregate([{ $group: { _id: '$authorEmail', n: { $sum: 1 } } }])).map(x => [x._id, x.n]));
    const list = users.map(u => ({
      id: u._id, name: u.fullName || 'Без имени', email: u.email, role: isOwnerEmail(u.email) ? 'Администратор' : u.role,
      banned: !!u.banned && (!u.bannedUntil || u.bannedUntil > new Date()), until: u.bannedUntil, banReason: u.banReason, created: u._id.getTimestamp(), posts: posts.get(u.email) || 0
    }));
    res.json({
      me: { role: req.user.role },
      totals: { users: list.length, banned: list.filter(u => u.banned).length, staff: list.filter(u => STAFF.includes(u.role)).length, posts: await Presentation.countDocuments() },
      users: list
    });
  }));

  app.post('/api/admin/users/:id/ban', auth, staff, run(async (req, res) => {
    const u = await target(req, res); if (!u) return;
    if (u.role === 'Модератор' && req.user.role !== 'Администратор') return res.status(403).json({ message: 'Модератора может заблокировать только администратор' });
    u.banned = true; u.bannedAt = new Date();
    const days = Number(req.body.days);
    u.bannedUntil = days > 0 && days <= 3650 ? new Date(Date.now() + days * 86400000) : undefined;
    u.banReason = String(req.body.reason || '').replace(/[<>"'`\\]/g, '’').trim().slice(0, 200);
    await u.save();
    // блокируются и устройства, с которых заходил этот пользователь: новый аккаунт там не создать
    await sec.banDevices(u, u.banReason, u.bannedUntil);
    res.json({});
  }));

  app.post('/api/admin/users/:id/unban', auth, staff, run(async (req, res) => {
    const u = await target(req, res); if (!u) return;
    if (u.role === 'Модератор' && req.user.role !== 'Администратор') return res.status(403).json({ message: 'Недостаточно прав' });
    u.banned = false; u.banReason = undefined; u.bannedAt = undefined; u.bannedUntil = undefined;
    await u.save();
    await sec.unbanDevices(u._id);
    res.json({});
  }));

  // выдать / снять модератора — только администратор
  app.post('/api/admin/users/:id/role', auth, adminOnly, run(async (req, res) => {
    const u = await target(req, res); if (!u) return;
    const role = req.body.role;
    if (!['Пользователь', 'Эксперт', 'Модератор'].includes(role)) return res.status(400).json({ message: 'Неверная роль' });
    u.role = role; await u.save();
    res.json({});
  }));
};
