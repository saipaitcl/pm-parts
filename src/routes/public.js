const express = require('express');
const db = require('../db');
const { checkCsrf, uploadSingle, fileUrl } = require('../lib/security');
const { partSearch } = require('../lib/search');
const { WEB_PAYMENT, CATEGORIES, BRANDS, unitPrice, orderCode, DELIVERY, PAYMENT, VOUCHER_SQL } = require('../lib/util');
const { REVENUE_STATUSES } = require('../lib/report');
const { notifyNewOrder } = require('../lib/telegram');

const router = express.Router();
const MAX_CART_LINES = 30;

function canBuy(p) {
  return p.kind !== 'quote' && p.base_price !== null;
}

router.get('/', async (req, res, next) => {
  try {
    const featured = await db.many('SELECT * FROM products WHERE active AND featured AND (stock_qty > 0 OR NOT track_stock OR allow_preorder) ORDER BY sort, id LIMIT 8');
    const counts = Object.fromEntries((await db.many('SELECT category, count(*)::int AS n FROM products WHERE active AND (stock_qty > 0 OR NOT track_stock OR allow_preorder) GROUP BY category')).map((r) => [r.category, r.n]));
    res.render('home', { title: 'PM Parts — Laptop Parts | PM Computer', featured, counts });
  } catch (e) { next(e); }
});

router.get('/catalog', async (req, res, next) => {
  try {
    const cat = CATEGORIES[req.query.cat] ? req.query.cat : '';
    const brand = BRANDS.includes(req.query.brand) ? req.query.brand : '';
    const q = String(req.query.q || '').trim().slice(0, 60);
    const { where, params } = partSearch(q, cat, true, brand);
    const products = await db.many(`SELECT * FROM products ${where} ORDER BY (stock_qty > 0 OR NOT track_stock) DESC, sort, id LIMIT 200`, params);
    res.render('catalog', { title: 'Laptop Parts — PM Parts', products, cat, q, brand });
  } catch (e) { next(e); }
});

router.get('/p/:slug', async (req, res, next) => {
  try {
    const p = await db.one('SELECT * FROM products WHERE slug = $1 AND active', [req.params.slug]);
    if (!p) return next();
    res.render('product', { title: p.name + ' — PM Parts', p, canBuy: canBuy(p), error: req.query.e || '' });
  } catch (e) { next(e); }
});

router.post('/cart/add', uploadSingle('photo'), checkCsrf, async (req, res, next) => {
  try {
    const p = await db.one('SELECT * FROM products WHERE id = $1 AND active', [Number(req.body.product_id)]);
    if (!p || !canBuy(p)) return res.redirect('/catalog');
    const back = (msg) => res.redirect(`/p/${p.slug}?e=${encodeURIComponent(msg)}`);
    const qty = Math.min(50, Math.max(1, parseInt(req.body.qty, 10) || 1));
    const choices = (p.options || []).map((g, gi) => {
      const ci = parseInt(req.body['opt_' + gi], 10);
      return Number.isInteger(ci) && ci >= 0 && ci < g.choices.length ? ci : 0;
    });
    const text = p.allow_text ? String(req.body.text || '').trim().slice(0, p.text_max) : '';
    const photo = p.allow_photo ? fileUrl(req.file) : null;
    if (p.allow_photo && !photo) return back('ဓာတ်ပုံ တစ်ပုံ ရွေးပေးပါ');
    const cart = req.session.cart || [];
    if (cart.length >= MAX_CART_LINES) return back('ခြင်းတောင်း ပြည့်နေပါပြီ');
    cart.push({ productId: p.id, qty, choices, text, photo });
    req.session.cart = cart;
    res.redirect('/cart');
  } catch (e) { next(e); }
});

// Rebuild cart lines from the database so prices always come from the server.
async function cartLines(cart) {
  if (!cart || !cart.length) return { lines: [], subtotal: 0 };
  const ids = [...new Set(cart.map((c) => c.productId))];
  const rows = await db.many('SELECT * FROM products WHERE id = ANY($1) AND active', [ids]);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const lines = [];
  let subtotal = 0;
  cart.forEach((c, index) => {
    const p = byId[c.productId];
    if (!p || !canBuy(p)) return;
    const up = unitPrice(p, c.choices);
    const preorder = p.track_stock && p.stock_qty < c.qty;
    lines.push({ index, p, qty: c.qty, text: c.text, photo: c.photo, unit: up.price, label: up.label, preorder, line: up.price * c.qty });
    subtotal += up.price * c.qty;
  });
  return { lines, subtotal };
}

router.get('/cart', async (req, res, next) => {
  try {
    const { lines, subtotal } = await cartLines(req.session.cart);
    res.render('cart', { title: 'Cart — PM Parts', lines, subtotal });
  } catch (e) { next(e); }
});

router.post('/cart/update', checkCsrf, (req, res) => {
  const cart = req.session.cart || [];
  const i = parseInt(req.body.index, 10);
  if (cart[i]) {
    if (req.body.action === 'remove') cart.splice(i, 1);
    else cart[i].qty = Math.min(50, Math.max(1, parseInt(req.body.qty, 10) || 1));
  }
  req.session.cart = cart;
  res.redirect('/cart');
});

router.get('/checkout', async (req, res, next) => {
  try {
    const { lines, subtotal } = await cartLines(req.session.cart);
    if (!lines.length) return res.redirect('/cart');
    res.render('checkout', { title: 'Checkout — PM Parts', lines, subtotal, error: '', form: {} });
  } catch (e) { next(e); }
});

router.post('/checkout', uploadSingle('slip'), checkCsrf, async (req, res, next) => {
  try {
    const { lines, subtotal } = await cartLines(req.session.cart);
    if (!lines.length) return res.redirect('/cart');
    const s = res.locals.settings;
    const form = {
      name: String(req.body.name || '').trim().slice(0, 80),
      contact: String(req.body.contact || '').trim().slice(0, 80),
      delivery: DELIVERY[req.body.delivery] ? req.body.delivery : 'pickup',
      address: String(req.body.address || '').trim().slice(0, 500),
      payment: WEB_PAYMENT.includes(req.body.payment) ? req.body.payment : 'kbzpay',
      note: String(req.body.note || '').trim().slice(0, 500),
    };
    const slip = fileUrl(req.file);
    let error = '';
    if (!form.name || !form.contact) error = 'အမည်နဲ့ ဆက်သွယ်ရန် ဖုန်း/LINE/Telegram ဖြည့်ပေးပါ';
    else if (form.delivery !== 'pickup' && !form.address) error = 'ပို့ရမယ့် လိပ်စာ ဖြည့်ပေးပါ';
    else if (form.payment === 'cash' && form.delivery !== 'pickup') error = 'ငွေသားက ဆိုင်မှာ လာယူသူအတွက်သာ ရပါတယ်';
    else if (form.payment !== 'cash' && !slip) error = 'ငွေလွှဲ slip တင်ပေးပါ';
    if (error) return res.status(400).render('checkout', { title: 'Checkout — PM Parts', lines, subtotal, error, form });

    const shipping = form.delivery === 'th' ? Number(s.ship_th || 0) : form.delivery === 'mm' ? Number(s.ship_mm || 0) : 0;
    const total = subtotal + shipping;
    const order = await db.tx(async (c) => {
      const o = (await c.query(
        `INSERT INTO orders (code, customer_name, contact, delivery, address, payment, slip, note, subtotal, shipping, total, mmk_rate, status, voucher_no)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13, ${VOUCHER_SQL}) RETURNING *`,
        [orderCode(), form.name, form.contact, form.delivery, form.address, form.payment, slip, form.note,
          subtotal, shipping, total, Number(s.mmk_rate) || null, form.payment === 'cash' ? 'confirmed' : 'checking']
      )).rows[0];
      for (const l of lines) {
        let preorder = false;
        if (l.p.track_stock) {
          const r = await c.query('UPDATE products SET stock_qty = stock_qty - $1 WHERE id = $2 AND stock_qty >= $1 RETURNING id', [l.qty, l.p.id]);
          preorder = r.rowCount === 0;
        }
        await c.query(
          `INSERT INTO order_items (order_id, product_id, product_name, options_text, custom_text, photo, unit_price, qty, preorder, unit_cost)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [o.id, l.p.id, l.p.name, l.label, l.text || '', l.photo, l.unit, l.qty, preorder, l.p.cost_price]
        );
        l.preorder = preorder;
      }
      await c.query('INSERT INTO order_events (order_id, status, note) VALUES ($1, $2, $3)', [o.id, o.status, 'ဖောက်သည် order တင်']);
      return o;
    });
    req.session.cart = [];
    req.session.lastOrder = order.code;
    const items = lines.map((l) => ({ product_name: l.p.name, qty: l.qty, preorder: l.preorder }));
    notifyNewOrder(s, order, items, process.env.BASE_URL);
    res.redirect('/order/' + order.code);
  } catch (e) { next(e); }
});

router.get('/order/:code', async (req, res, next) => {
  try {
    const o = await db.one('SELECT * FROM orders WHERE code = $1', [String(req.params.code).toUpperCase()]);
    if (!o) return res.status(404).render('track', { title: 'Order Tracking', notFound: true, code: req.params.code });
    const items = await db.many('SELECT product_name, options_text, qty, unit_price, preorder FROM order_items WHERE order_id = $1 ORDER BY id', [o.id]);
    res.render('order', { title: o.code + ' — PM Parts', o, items, fresh: req.session.lastOrder === o.code });
  } catch (e) { next(e); }
});

// Customer copy of the sales voucher — only once payment is confirmed. Contact details are left off.
router.get('/order/:code/receipt', async (req, res, next) => {
  try {
    const o = await db.one('SELECT * FROM orders WHERE code = $1', [String(req.params.code).toUpperCase()]);
    if (!o || !REVENUE_STATUSES.includes(o.status)) return next();
    const items = await db.many('SELECT product_name, options_text, custom_text, qty, unit_price FROM order_items WHERE order_id = $1 ORDER BY id', [o.id]);
    res.render('voucher', { title: 'Receipt ' + o.voucher_no, o, items, size: req.query.size === '80mm' ? '80mm' : 'a5', customerCopy: true, staffName: '' });
  } catch (e) { next(e); }
});

router.get('/track', (req, res) => {
  const code = String(req.query.code || '').trim();
  if (code) return res.redirect('/order/' + encodeURIComponent(code.toUpperCase()));
  res.render('track', { title: 'Order Tracking', notFound: false, code: '' });
});

module.exports = router;
