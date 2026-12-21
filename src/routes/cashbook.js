// Daily cash book (5 pm): money in and out of PM Parts for one day, by payment method,
// and the counted cash in the drawer against what it should be.
const express = require('express');
const db = require('../db');
const { checkCsrf, requireLogin } = require('../lib/security');
const { PAYMENT } = require('../lib/util');
const report = require('../lib/report');

const router = express.Router();
router.use((req, res, next) => { res.locals.admin = true; res.locals.path = '/cashbook' + req.path; next(); });
router.use(requireLogin);

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Yangon' });
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const ODATE = "(o.created_at AT TIME ZONE 'Asia/Yangon')::date";
const n = (v) => Number(v || 0);

async function day(d) {
  const sales = await db.many(
    `SELECT o.payment, count(*)::int AS n, sum(o.total) AS amount FROM orders o
      WHERE o.status = ANY($2) AND NOT o.is_preorder AND ${ODATE} = $1 GROUP BY o.payment`, [d, report.REVENUE_STATUSES]);
  // Pre-orders are paid in parts: count each payment on the day it was received or refunded.
  const prePays = await db.many(
    `SELECT x.*, o.id AS oid, o.voucher_no FROM order_payments x JOIN orders o ON o.id = x.order_id WHERE x.pay_date = $1 ORDER BY x.id`, [d]);
  // A kept deposit is profit, not new money: it was already counted when it was paid.
  const ledger = await db.many(
    `SELECT l.*, u.display_name FROM ledger l LEFT JOIN users u ON u.id = l.user_id WHERE l.entry_date = $1 AND l.method <> 'deposit' ORDER BY l.id`, [d]);
  const pays = await db.many(
    `SELECT x.*, p.no, s.name AS supplier FROM purchase_payments x JOIN purchases p ON p.id = x.purchase_id
       LEFT JOIN suppliers s ON s.id = p.supplier_id WHERE x.pay_date = $1 ORDER BY x.id`, [d]);
  const prev = await db.one('SELECT day, counted FROM cashbook WHERE day < $1 ORDER BY day DESC LIMIT 1', [d]);
  const saved = await db.one('SELECT c.*, u.display_name FROM cashbook c LEFT JOIN users u ON u.id = c.user_id WHERE day = $1', [d]);

  // by method: in / out
  const m = {};
  const add = (k, col, v) => { m[k] = m[k] || { in: 0, out: 0 }; m[k][col] += n(v); };
  sales.forEach((s) => add(s.payment, 'in', s.amount));
  prePays.forEach((x) => add(x.method, x.kind === 'refund' ? 'out' : 'in', x.amount));
  ledger.forEach((l) => add(l.method || 'cash', l.kind === 'income' ? 'in' : 'out', l.amount));
  pays.forEach((p) => add(p.method, 'out', p.amount));
  const cash = m.cash || { in: 0, out: 0 };
  const opening = prev ? n(prev.counted) : 0;
  const expected = opening + cash.in - cash.out;
  return { d, sales, prePays, ledger, pays, prev, saved, byMethod: m, opening, expected };
}

router.get('/', async (req, res, next) => {
  try {
    const d = validDate(req.query.d) ? req.query.d : today();
    const data = await day(d);
    res.render('admin/cashbook', { title: 'Cash Book', ...data, today: today(), LC: report.LEDGER_CATEGORIES, PAYMENT, error: req.query.e || '' });
  } catch (e) { next(e); }
});

// Expenses typed in by the shop (any login). Owner can also use the full ledger.
router.post('/expense', checkCsrf, async (req, res, next) => {
  try {
    const d = validDate(req.body.d) ? req.body.d : today();
    const isOwner = req.session.user.role === 'owner';
    if (!isOwner && d !== today()) return res.redirect(`/admin/cashbook?d=${d}&e=` + encodeURIComponent('Only today can be entered'));
    const category = report.LEDGER_CATEGORIES.expense[req.body.category] ? req.body.category : 'other';
    const amount = Number(req.body.amount);
    const method = PAYMENT[req.body.method] && req.body.method !== 'internal' ? req.body.method : 'cash';
    if (!(amount > 0)) return res.redirect(`/admin/cashbook?d=${d}&e=` + encodeURIComponent('Enter an amount'));
    await db.query("INSERT INTO ledger (entry_date, kind, category, amount, note, method, user_id) VALUES ($1,'expense',$2,$3,$4,$5,$6)",
      [d, category, amount, String(req.body.note || '').trim().slice(0, 300), method, req.session.user.id]);
    res.redirect('/admin/cashbook?d=' + d);
  } catch (e) { next(e); }
});

// 5 pm close: counted cash. Staff can close today once; owner can correct any day.
router.post('/close', checkCsrf, async (req, res, next) => {
  try {
    const d = validDate(req.body.d) ? req.body.d : today();
    const isOwner = req.session.user.role === 'owner';
    const data = await day(d);
    if (!isOwner && (d !== today() || data.saved)) return res.redirect(`/admin/cashbook?d=${d}&e=` + encodeURIComponent('Already closed — ask the owner to change it'));
    const counted = Number(req.body.counted);
    if (!(counted >= 0) || req.body.counted === '') return res.redirect(`/admin/cashbook?d=${d}&e=` + encodeURIComponent('Enter the counted cash'));
    await db.query(
      `INSERT INTO cashbook (day, counted, expected, note, user_id) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (day) DO UPDATE SET counted = EXCLUDED.counted, expected = EXCLUDED.expected, note = EXCLUDED.note, user_id = EXCLUDED.user_id, created_at = now()`,
      [d, counted, data.expected, String(req.body.note || '').trim().slice(0, 300), req.session.user.id]);
    res.redirect('/admin/cashbook?d=' + d);
  } catch (e) { next(e); }
});

module.exports = router;
module.exports.day = day;
