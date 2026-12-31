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

module.exports = router;
