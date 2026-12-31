// Restock (owner only): parts under their minimum are listed by themselves; the owner checks the list and
// makes one order for a supplier. Entering the purchase later closes it.
const express = require('express');
const db = require('../db');
const reorder = require('../lib/reorder');
const { checkCsrf, requireLogin, requireOwner } = require('../lib/security');

const router = express.Router();
router.use((req, res, next) => { res.locals.admin = true; res.locals.path = '/reorder' + req.path; next(); });
router.use(requireLogin, requireOwner);

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Yangon' });
const back = (res, m) => res.redirect('/admin/reorder?e=' + encodeURIComponent(m));

function orderText(no, lines) {
  return [`PM Parts order ${no} · ${lines[0].order_date}`,
    ...lines.map((l, i) => `${i + 1}. ${l.name}${l.part_no ? ` (P/N ${l.part_no})` : ''} × ${l.qty}`)].join('\n');
}

router.get('/', async (req, res, next) => {
  try {
    const [low, open, suppliers] = await Promise.all([
      reorder.low(db),
      db.many(`SELECT r.*, p.name, p.part_no, s.name AS supplier FROM reorders r JOIN products p ON p.id = r.product_id
                 LEFT JOIN suppliers s ON s.id = r.supplier_id
                WHERE r.no IN (SELECT no FROM reorders WHERE NOT closed) ORDER BY r.id`),
      db.many('SELECT * FROM suppliers ORDER BY internal DESC, name'),
    ]);
    const orders = {};
    open.forEach((r) => { (orders[r.no] = orders[r.no] || []).push(r); });
    res.render('admin/reorder', { title: 'Restock', low, suppliers, error: req.query.e || '', made: String(req.query.made || ''),
      orders: Object.entries(orders).reverse().map(([no, lines]) => ({ no, lines, text: orderText(no, lines) })) });
  } catch (e) { next(e); }
});

router.post('/', checkCsrf, async (req, res, next) => {
  try {
    const pick = [].concat(req.body.pick || []).map(Number);
    const newName = String(req.body.new_supplier || '').trim().slice(0, 100);
    if (!pick.length) return back(res, 'Tick at least one part');
    const no = await db.tx(async (c) => {
      // One order at a time, and only for parts that are still low: a double click cannot order twice.
      await c.query('LOCK TABLE reorders IN SHARE ROW EXCLUSIVE MODE');
      const low = (await reorder.low(c)).filter((p) => pick.includes(p.id));
      if (!low.length) return null;
      let supplier = Number(req.body.supplier_id) || null;
      if (newName) supplier = (await c.query('INSERT INTO suppliers (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name RETURNING id', [newName])).rows[0].id;
      if (!supplier) return '';
      const n = (await c.query("SELECT 'R' || to_char(now() AT TIME ZONE 'Asia/Yangon', 'YYMM') || '-' || lpad(nextval('reorder_seq')::text, 4, '0') AS no")).rows[0].no;
      for (const p of low) {
        const qty = Math.min(1000, Math.max(1, parseInt(req.body['qty_' + p.id], 10) || p.need));
        await c.query('INSERT INTO reorders (no, product_id, supplier_id, qty, order_date, user_id) VALUES ($1,$2,$3,$4,$5,$6)',
          [n, p.id, supplier, qty, today(), req.session.user.id]);
      }
      return n;
    });
    if (no === null) return back(res, 'These parts are already ordered or back in stock');
    if (no === '') return back(res, 'Choose a supplier or type a new one');
    res.redirect('/admin/reorder?made=' + no);
  } catch (e) { next(e); }
});

// Change the minimum of the parts on the page (0 = do not restock)
router.post('/min', checkCsrf, async (req, res, next) => {
  try {
    for (const [k, v] of Object.entries(req.body)) {
      const m = k.match(/^min_(\d+)$/);
      if (m && /^\d{1,4}$/.test(v)) await db.query('UPDATE products SET min_stock = $1 WHERE id = $2 AND min_stock <> $1', [Number(v), Number(m[1])]);
    }
    res.redirect('/admin/reorder');
  } catch (e) { next(e); }
});

// Not coming: cancel what is still open, so the parts are listed as low again
router.post('/:no/cancel', checkCsrf, async (req, res, next) => {
  try {
    await db.query('UPDATE reorders SET closed = TRUE WHERE no = $1 AND NOT closed', [String(req.params.no)]);
    res.redirect('/admin/reorder');
  } catch (e) { next(e); }
});

module.exports = router;
