// Purchases (owner only): parts bought from suppliers or taken over from KT WH (SC).
// Each line adds stock and updates the part's average buying price (cost_price), which is what
// sales use as cost (Profit & Loss) and internal sales use as the base for cost + margin.
const express = require('express');
const db = require('../db');
const preorder = require('../lib/preorder');
const reorder = require('../lib/reorder');
const { checkCsrf, requireLogin, requireOwner } = require('../lib/security');
const { PAYMENT } = require('../lib/util');

const router = express.Router();
router.use((req, res, next) => { res.locals.admin = true; res.locals.path = '/purchases' + req.path; next(); });
router.use(requireLogin, requireOwner);

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Yangon' });
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const PAY_METHODS = { cash: PAYMENT.cash, mmqr: PAYMENT.mmqr, kbzpay: PAYMENT.kbzpay, wave: PAYMENT.wave, bank: PAYMENT.bank, internal: 'Internal (SC account)' };

router.get('/', async (req, res, next) => {
  try {
    const rows = await db.many(
      `SELECT p.*, s.name AS supplier, s.internal,
              COALESCE((SELECT sum(amount) FROM purchase_payments x WHERE x.purchase_id = p.id), 0) AS paid,
              (SELECT count(*)::int FROM purchase_lines l WHERE l.purchase_id = p.id) AS lines
         FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id
        ORDER BY p.purchase_date DESC, p.id DESC LIMIT 200`);
    const owed = rows.reduce((a, r) => a + Math.max(0, Number(r.total) - Number(r.paid)), 0);
    res.render('admin/purchases', { title: 'Purchases', rows, owed });
  } catch (e) { next(e); }
});

router.get('/new', async (req, res, next) => {
  try {
    const products = await db.many('SELECT id, name, category, cost_price, stock_qty FROM products ORDER BY category, name');
    const suppliers = await db.many('SELECT * FROM suppliers ORDER BY internal DESC, name');
    // ?reorder=R2612-0001 fills in what is still open on that restock order
    const prefill = req.query.reorder ? await db.many('SELECT product_id AS id, qty - received AS qty, supplier_id FROM reorders WHERE no = $1 AND NOT closed ORDER BY id', [String(req.query.reorder)]) : [];
    res.render('admin/purchase_form', { title: 'New purchase', prefill, products, suppliers, PAY_METHODS, today: today(), error: req.query.e || '' });
  } catch (e) { next(e); }
});

router.post('/', checkCsrf, async (req, res, next) => {
  const back = (m) => res.redirect('/admin/purchases/new?e=' + encodeURIComponent(m));
  try {
    const b = req.body;
    const list = (k) => [].concat(b[k] === undefined ? [] : b[k]);
    const pids = list('product_id'), qtys = list('qty'), costs = list('unit_cost');
    const lines = [];
    for (let i = 0; i < pids.length; i++) {
      const pid = Number(pids[i]), qty = parseInt(qtys[i], 10) || 0, cost = Number(costs[i]);
      if (!pid || qty <= 0) continue;
      if (!(cost >= 0) || costs[i] === '') return back('Enter the cost');
      lines.push({ pid, qty: Math.min(qty, 100000), cost });
    }
    if (!lines.length) return back('Add at least one part');
    const date = validDate(b.purchase_date) ? b.purchase_date : today();
    const newName = String(b.new_supplier || '').trim().slice(0, 100);
    const total = lines.reduce((a, l) => a + l.qty * l.cost, 0);
    const pay = Math.min(total, Math.max(0, Number(b.paid) || 0));
    const method = PAY_METHODS[b.method] ? b.method : 'cash';

    const id = await db.tx(async (c) => {
      let supplierId = Number(b.supplier_id) || null;
      if (newName) {
        supplierId = (await c.query(
          'INSERT INTO suppliers (name, phone) VALUES ($1,$2) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id',
          [newName, String(b.new_supplier_phone || '').trim().slice(0, 40)])).rows[0].id;
      }
      if (!supplierId) throw Object.assign(new Error('supplier'), { userMsg: 'Choose a supplier or type a new one' });
      const no = (await c.query(
        "SELECT 'P' || to_char(now() AT TIME ZONE 'Asia/Yangon', 'YYMM') || '-' || lpad(nextval('purchase_seq')::text, 4, '0') AS no")).rows[0].no;
      const p = (await c.query(
        'INSERT INTO purchases (no, supplier_id, purchase_date, total, note, user_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
        [no, supplierId, date, total, String(b.note || '').trim().slice(0, 300), req.session.user.id])).rows[0];
      for (const l of lines) {
        const prod = (await c.query('SELECT id, name, stock_qty, cost_price FROM products WHERE id = $1 FOR UPDATE', [l.pid])).rows[0];
        if (!prod) throw Object.assign(new Error('part'), { userMsg: 'Part not found' });
        // Moving average buying price
        const have = Math.max(0, prod.stock_qty);
        const avg = prod.cost_price === null || have === 0 ? l.cost : (have * Number(prod.cost_price) + l.qty * l.cost) / (have + l.qty);
        await c.query('UPDATE products SET stock_qty = stock_qty + $1, cost_price = $2, track_stock = TRUE, updated_at = now() WHERE id = $3',
          [l.qty, Math.round(avg * 100) / 100, prod.id]);
        await c.query('INSERT INTO purchase_lines (purchase_id, product_id, product_name, qty, unit_cost) VALUES ($1,$2,$3,$4,$5)',
          [p.id, prod.id, prod.name, l.qty, l.cost]);
        await c.query("INSERT INTO stock_moves (product_id, delta, reason, ref, user_id) VALUES ($1,$2,'purchase',$3,$4)",
          [prod.id, l.qty, no, req.session.user.id]);
        const forCustomers = await preorder.allocateWaiting(c, prod.id, no, req.session.user.id);
        await reorder.receive(c, prod.id, l.qty - forCustomers);
      }
      if (pay > 0) {
        await c.query('INSERT INTO purchase_payments (purchase_id, pay_date, amount, method, user_id) VALUES ($1,$2,$3,$4,$5)',
          [p.id, date, pay, method, req.session.user.id]);
      }
      return p.id;
    });
    res.redirect('/admin/purchases/' + id);
  } catch (e) {
    if (e.userMsg) return back(e.userMsg);
    next(e);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const p = await db.one(
      `SELECT p.*, s.name AS supplier, s.phone AS supplier_phone, s.internal, u.display_name AS by_name
         FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id LEFT JOIN users u ON u.id = p.user_id WHERE p.id = $1`, [Number(req.params.id)]);
    if (!p) return next();
    const lines = await db.many('SELECT * FROM purchase_lines WHERE purchase_id = $1 ORDER BY id', [p.id]);
    const pays = await db.many('SELECT * FROM purchase_payments WHERE purchase_id = $1 ORDER BY pay_date, id', [p.id]);
    const paid = pays.reduce((a, x) => a + Number(x.amount), 0);
    res.render('admin/purchase', { title: p.no, p, lines, pays, paid, PAY_METHODS, today: today(), error: req.query.e || '' });
  } catch (e) { next(e); }
});

router.post('/:id/pay', checkCsrf, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const p = await db.one(
      'SELECT total, COALESCE((SELECT sum(amount) FROM purchase_payments WHERE purchase_id = $1), 0) AS paid FROM purchases WHERE id = $1', [id]);
    if (!p) return next();
    const left = Number(p.total) - Number(p.paid);
    const amount = Math.min(left, Number(req.body.amount) || 0);
    if (!(amount > 0)) return res.redirect(`/admin/purchases/${id}?e=` + encodeURIComponent('Enter a valid amount'));
    await db.query('INSERT INTO purchase_payments (purchase_id, pay_date, amount, method, user_id) VALUES ($1,$2,$3,$4,$5)',
      [id, validDate(req.body.pay_date) ? req.body.pay_date : today(), amount, PAY_METHODS[req.body.method] ? req.body.method : 'cash', req.session.user.id]);
    res.redirect(`/admin/purchases/${id}`);
  } catch (e) { next(e); }
});

module.exports = router;
module.exports.PAY_METHODS = PAY_METHODS;
