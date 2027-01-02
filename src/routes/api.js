// Read-only summary for the Back Office (management view). Needs the key from Settings
// ("Back Office summary key") or SUMMARY_KEY in .env:  Authorization: Bearer <key>
const express = require('express');
const crypto = require('crypto');
const db = require('../db');
const settingsLib = require('../lib/settings');
const report = require('../lib/report');

const router = express.Router();
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Yangon' });

async function keyOk(req) {
  const s = await settingsLib.getAll();
  const key = process.env.SUMMARY_KEY || s.summary_key || '';
  const sent = String(req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (key.length < 24 || sent.length !== key.length) return false;
  return crypto.timingSafeEqual(Buffer.from(sent), Buffer.from(key));
}

router.get('/summary', async (req, res, next) => {
  try {
    if (!(await keyOk(req))) return res.status(401).json({ error: 'unauthorized' });
    const to = validDate(req.query.to) ? req.query.to : today();
    const from = validDate(req.query.from) ? req.query.from : to.slice(0, 8) + '01';
    const sum = await report.summary(from, to);
    const stock = await db.one(
      `SELECT COALESCE(sum(stock_qty * COALESCE(cost_price, 0)), 0) AS value, COALESCE(sum(stock_qty), 0)::int AS units,
              count(*) FILTER (WHERE stock_qty > 0)::int AS items,
              count(*) FILTER (WHERE stock_qty > 0 AND cost_price IS NULL)::int AS no_cost
         FROM products WHERE active AND track_stock`);
    const low = await db.many("SELECT name, stock_qty FROM products WHERE active AND track_stock AND stock_qty BETWEEN 0 AND 1 AND cost_price IS NOT NULL ORDER BY stock_qty, name LIMIT 20");
    const pending = await db.many("SELECT status, count(*)::int AS n FROM orders WHERE status IN ('checking','confirmed','deposit','ordered','arrived','printing','ready') GROUP BY status");
    const owed = await db.one(
      `SELECT COALESCE(sum(p.total - COALESCE(x.paid, 0)), 0) AS owed FROM purchases p
         LEFT JOIN (SELECT purchase_id, sum(amount) AS paid FROM purchase_payments GROUP BY 1) x ON x.purchase_id = p.id`);
    const cb = await db.one('SELECT day, counted, expected FROM cashbook ORDER BY day DESC LIMIT 1');
    res.set('Cache-Control', 'no-store').json({
      shop: 'PM Parts', currency: 'MMK', from, to,
      sales: { total: sum.sales, retail: sum.sales - sum.internalSales, internal: sum.internalSales, orders: sum.orders, shipping: sum.shipping },
      revenue: sum.revenue, cogs: sum.cogs, gross: sum.gross, expenses: sum.expenseTotal, net: sum.net, missing_cost_lines: sum.missingCost,
      stock: { value: Number(stock.value), units: stock.units, items: stock.items, items_without_cost: stock.no_cost, low },
      pending_orders: Object.fromEntries(pending.map((p) => [p.status, p.n])),
      purchases_owed: Number(owed.owed),
      last_cashbook: cb ? { day: String(cb.day).slice(0, 10), counted: Number(cb.counted), expected: Number(cb.expected) } : null,
    });
  } catch (e) { next(e); }
});

// Products + own stock for the Back Office stock page (shops look up what PM Parts has). Never sends cost_price.
router.get('/stock', async (req, res, next) => {
  try {
    if (!(await keyOk(req))) return res.status(401).json({ error: 'unauthorized' });
    const { CATEGORIES, CONDITIONS } = require('../lib/util');
    const items = await db.many(
      `SELECT id, slug, name, category, kind, brand, part_no, condition, compatible, short_note, base_price AS price, track_stock, stock_qty, allow_preorder
         FROM products WHERE active ORDER BY sort, name, id LIMIT 3000`);
    res.set('Cache-Control', 'no-store').json({ categories: CATEGORIES, conditions: CONDITIONS,
      items: items.map((p) => ({ ...p, price: p.price === null ? null : Number(p.price) })) });
  } catch (e) { next(e); }
});

// Money, cost and purchases line by line, for the Back Office cash book and accounts of the shop PM Part. Read only.
// No customer name or contact is sent. Internal (inter-shop) sales and purchases move no money and are left out.
router.get('/money', async (req, res, next) => {
  try {
    if (!(await keyOk(req))) return res.status(401).json({ error: 'unauthorized' });
    if (!validDate(req.query.from)) return res.status(400).json({ error: 'from' });
    const from = req.query.from;
    const P = [from, report.REVENUE_STATUSES];
    const q = (sql, params) => db.many(sql, params);
    const num = (rows, ...keys) => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, Number(r[k] || 0)])) }));
    // sold_at: when the order first counted as a sale (a web order: when its payment was confirmed)
    const orders = await q(
      `SELECT o.id, COALESCE(o.voucher_no, o.code) AS no, o.is_preorder, o.payment AS method, o.total, u.display_name AS by_name,
              COALESCE((SELECT min(e.created_at) FROM order_events e WHERE e.order_id = o.id AND e.status = ANY($2)), o.created_at) AS sold_at,
              (SELECT COALESCE(sum(i.unit_cost * i.qty), 0) FROM order_items i WHERE i.order_id = o.id) AS cost,
              (SELECT count(*)::int FROM order_items i WHERE i.order_id = o.id AND i.unit_cost IS NULL) AS no_cost,
              (SELECT string_agg(i.product_name || CASE WHEN i.qty > 1 THEN ' ×' || i.qty ELSE '' END, ', ' ORDER BY i.id) FROM order_items i WHERE i.order_id = o.id) AS items
         FROM orders o LEFT JOIN users u ON u.id = o.created_by
        WHERE o.status = ANY($2) AND o.source <> 'internal' AND o.payment <> 'internal' AND (o.created_at AT TIME ZONE 'Asia/Yangon')::date >= $1 ORDER BY o.id`, P);
    const payments = await q(
      `SELECT x.id, x.kind, x.amount, x.method, x.pay_date AS day, x.created_at, COALESCE(o.voucher_no, o.code) AS no, u.display_name AS by_name
         FROM order_payments x JOIN orders o ON o.id = x.order_id LEFT JOIN users u ON u.id = x.user_id WHERE x.pay_date >= $1 ORDER BY x.id`, [from]);
    const ledger = await q(
      `SELECT l.id, l.entry_date AS day, l.created_at, l.kind, l.category, l.amount, l.cost, l.method, l.note, u.display_name AS by_name
         FROM ledger l LEFT JOIN users u ON u.id = l.user_id WHERE l.entry_date >= $1 ORDER BY l.id`, [from]);
    // A kept deposit's note holds the customer's name: send the voucher number only.
    for (const l of ledger) if (l.category === 'deposit_kept') l.note = String(l.note || '').split(' · ')[0];
    const purchases = await q(
      `SELECT p.id, p.no, p.purchase_date AS day, p.created_at, p.total, s.name AS supplier, u.display_name AS by_name
         FROM purchases p LEFT JOIN suppliers s ON s.id = p.supplier_id LEFT JOIN users u ON u.id = p.user_id
        WHERE p.purchase_date >= $1 AND NOT COALESCE(s.internal, FALSE) ORDER BY p.id`, [from]);
    const pays = await q(
      `SELECT x.id, x.pay_date AS day, x.created_at, x.amount, x.method, p.no, s.name AS supplier, p.purchase_date >= $1 AS known, u.display_name AS by_name
         FROM purchase_payments x JOIN purchases p ON p.id = x.purchase_id LEFT JOIN suppliers s ON s.id = p.supplier_id LEFT JOIN users u ON u.id = x.user_id
        WHERE x.pay_date >= $1 AND x.method <> 'internal' AND NOT COALESCE(s.internal, FALSE) ORDER BY x.id`, [from]);
    const stock = await db.one('SELECT COALESCE(sum(stock_qty * cost_price), 0) AS value FROM products WHERE track_stock AND stock_qty > 0');
    res.set('Cache-Control', 'no-store').json({ ok: true, currency: 'MMK', from, orders: num(orders, 'total', 'cost'), payments: num(payments, 'amount'),
      ledger: num(ledger, 'amount', 'cost'), purchases: num(purchases, 'total'), purchase_payments: num(pays, 'amount'), stock_value: Number(stock.value) });
  } catch (e) { next(e); }
});

module.exports = router;
