const express = require('express');
const rateLimit = require('express-rate-limit');
const QRCode = require('qrcode');
const db = require('../db');
const { checkCsrf, uploadSingle, fileUrl } = require('../lib/security');
const { partSearch } = require('../lib/search');
const { WEB_PAYMENT, NOT_SOLD, SHOP_CATEGORIES, BRANDS, unitPrice, orderCode, DELIVERY, PAYMENT, VOUCHER_SQL } = require('../lib/util');
const { REVENUE_STATUSES } = require('../lib/report');
const preorder = require('../lib/preorder');
const { notifyNewOrder, notifyLowStock } = require('../lib/telegram');

const router = express.Router();
const MAX_CART_LINES = 30;

function canBuy(p) {
  return p.kind !== 'quote' && p.base_price !== null && (!p.track_stock || p.stock_qty > 0 || p.allow_preorder);
}

router.get('/', async (req, res, next) => {
  try {
    const featured = await db.many('SELECT * FROM products WHERE active AND featured AND (stock_qty > 0 OR NOT track_stock OR allow_preorder) ORDER BY sort, id LIMIT 8');
    const counts = Object.fromEntries((await db.many('SELECT category, count(*)::int AS n FROM products WHERE active AND (stock_qty > 0 OR NOT track_stock OR allow_preorder) GROUP BY category')).map((r) => [r.category, r.n]));
    // The Hinges and Speakers cards open a search, not a whole category
    for (const [key, q, cat] of [['hinge', 'hinge', 'body'], ['speaker', 'speaker', '']]) {
      const { where, params } = partSearch(q, cat, true);
      counts[key] = (await db.one(`SELECT count(*)::int AS n FROM products ${where}`, params)).n;
    }
    res.render('home', { title: 'PM Parts — Laptop Parts | PM Computer', featured, counts });
  } catch (e) { next(e); }
});

router.get('/catalog', async (req, res, next) => {
  try {
    if (NOT_SOLD.includes(req.query.cat)) return res.redirect(301, '/catalog');
    const cat = SHOP_CATEGORIES[req.query.cat] ? req.query.cat : '';
    const brand = BRANDS.includes(req.query.brand) ? req.query.brand : '';
    const q = String(req.query.q || '').trim().slice(0, 60);
    const { where, params } = partSearch(q, cat, true, brand);
    const products = await db.many(`SELECT * FROM products ${where} ORDER BY (stock_qty > 0 OR NOT track_stock) DESC, sort, id LIMIT 200`, params);
    res.render('catalog', { title: 'Laptop Parts — PM Parts', products, cat, q, brand });
  } catch (e) { next(e); }
});

// Google may read every page. Pages that must stay out of its results send "noindex" (see server.js);
// they are not blocked here, because Google has to open a page to see that it is noindex.
const SITE = (process.env.BASE_URL || 'https://pmparts.pmbusiness.cloud').replace(/\/+$/, '');
router.get('/robots.txt', (req, res) => {
  res.type('text/plain').send(`User-agent: *\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`);
});

router.get('/sitemap.xml', async (req, res, next) => {
  try {
    const { where, params } = partSearch('', '', true);
    const parts = await db.many(`SELECT slug, category, updated_at FROM products ${where} ORDER BY sort, id`, params);
    const cats = Object.keys(SHOP_CATEGORIES).filter((c) => parts.some((p) => p.category === c));
    const urls = ['/', '/catalog', ...cats.map((c) => `/catalog?cat=${c}`), '/preorder'].map((u) => ({ u }))
      .concat(parts.filter((p) => !NOT_SOLD.includes(p.category)).map((p) => ({ u: `/p/${encodeURIComponent(p.slug)}`, d: p.updated_at })));
    res.type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
      + urls.map(({ u, d }) => `<url><loc>${SITE}${u}</loc>${d ? `<lastmod>${d.toISOString().slice(0, 10)}</lastmod>` : ''}</url>`).join('\n') + '\n</urlset>\n');
  } catch (e) { next(e); }
});

// Pre-order terms and the parts that can be pre-ordered now
router.get('/preorder', async (req, res, next) => {
  try {
    const products = await db.many('SELECT * FROM products WHERE active AND track_stock AND stock_qty <= 0 AND allow_preorder ORDER BY sort, id LIMIT 200');
    res.render('preorder', { title: 'Pre-order — PM Parts', products });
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
    if (p.allow_photo && !photo) return back('Please choose a photo');
    const cart = req.session.cart || [];
    if (cart.length >= MAX_CART_LINES) return back('Cart is full');
    cart.push({ productId: p.id, qty, choices, text, photo });
    req.session.cart = cart;
    res.redirect('/cart');
  } catch (e) { next(e); }
});

// Rebuild cart lines from the database so prices always come from the server.
async function cartLines(cart) {
  if (!cart || !cart.length) return { lines: [], subtotal: 0, preSubtotal: 0, blocked: false };
  const ids = [...new Set(cart.map((c) => c.productId))];
  const rows = await db.many('SELECT * FROM products WHERE id = ANY($1) AND active', [ids]);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const lines = [];
  let subtotal = 0, preSubtotal = 0;
  const left = {}; // stock still free, when one part is on several lines
  cart.forEach((c, index) => {
    const p = byId[c.productId];
    if (!p || !canBuy(p)) return;
    const up = unitPrice(p, c.choices);
    if (left[p.id] === undefined) left[p.id] = p.stock_qty;
    const short = p.track_stock && left[p.id] < c.qty;
    const preorder = short && p.allow_preorder;
    if (!short) left[p.id] -= c.qty;
    lines.push({ index, p, qty: c.qty, text: c.text, photo: c.photo, unit: up.price, label: up.label, preorder, noStock: short && !preorder, line: up.price * c.qty });
    subtotal += up.price * c.qty;
    if (preorder) preSubtotal += up.price * c.qty;
  });
  return { lines, subtotal, preSubtotal, blocked: lines.some((l) => l.noStock) };
}

// What is paid at checkout. With pre-order items: deposit on those + full price of in-stock items;
// the rest (with shipping) is paid when the parts arrive.
function payParts(cart, rules) {
  const isPre = cart.preSubtotal > 0 || cart.lines.some((l) => l.preorder);
  const deposit = Math.ceil((cart.preSubtotal * rules.pct) / 100);
  return { isPre, deposit, payNow: deposit + cart.subtotal - cart.preSubtotal };
}

router.get('/cart', async (req, res, next) => {
  try {
    const cart = await cartLines(req.session.cart);
    res.render('cart', { title: 'Cart — PM Parts', ...cart, due: payParts(cart, res.locals.preRules) });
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
    const cart = await cartLines(req.session.cart);
    if (!cart.lines.length || cart.blocked) return res.redirect('/cart');
    res.render('checkout', { title: 'Checkout — PM Parts', ...cart, due: payParts(cart, res.locals.preRules), error: '', form: {} });
  } catch (e) { next(e); }
});

router.post('/checkout', uploadSingle('slip'), checkCsrf, async (req, res, next) => {
  try {
    const cart = await cartLines(req.session.cart);
    const { lines, subtotal } = cart;
    if (!lines.length || cart.blocked) return res.redirect('/cart');
    const s = res.locals.settings;
    const rules = res.locals.preRules;
    const pay = payParts(cart, rules);
    const form = {
      name: String(req.body.name || '').trim().slice(0, 80),
      contact: String(req.body.contact || '').trim().slice(0, 80),
      delivery: DELIVERY[req.body.delivery] ? req.body.delivery : 'pickup',
      address: String(req.body.address || '').trim().slice(0, 500),
      payment: WEB_PAYMENT.includes(req.body.payment) ? req.body.payment : 'mmqr',
      note: String(req.body.note || '').trim().slice(0, 500),
    };
    const slip = fileUrl(req.file);
    const fail = (error) => res.status(400).render('checkout', { title: 'Checkout — PM Parts', ...cart, due: pay, error, form });
    let error = '';
    if (!form.name || !form.contact) error = 'Please enter your name and phone / LINE / Telegram';
    else if (form.delivery !== 'pickup' && !form.address) error = 'Please enter the delivery address';
    else if (form.payment === 'cash' && form.delivery !== 'pickup') error = 'Cash is only for shop pickup';
    else if (form.payment !== 'cash' && !slip) error = 'Please upload the payment slip';
    else if (pay.isPre && req.body.agree !== 'on') error = 'Please read and accept the pre-order terms';
    // The page may have been open while stock or prices changed: never take an order for an amount the customer did not see.
    else if (Number(req.body.shown_now) !== pay.payNow || Number(req.body.shown_sub) !== subtotal) error = 'Price or stock has changed. Please check the amounts and place the order again';
    if (error) return fail(error);

    const shipping = form.delivery === 'th' ? Number(s.ship_th || 0) : form.delivery === 'mm' ? Number(s.ship_mm || 0) : 0;
    const total = subtotal + shipping;
    let order;
    try { order = await db.tx(async (c) => {
      const o = (await c.query(
        `INSERT INTO orders (code, customer_name, contact, delivery, address, payment, slip, note, subtotal, shipping, total, mmk_rate, status,
           is_preorder, deposit, pay_now, deposit_pct, max_days, terms_text, terms_accepted_at, voucher_no)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20, ${VOUCHER_SQL}) RETURNING *`,
        [orderCode(), form.name, form.contact, form.delivery, form.address, form.payment, slip, form.note,
          subtotal, shipping, total, Number(s.mmk_rate) || null, form.payment === 'cash' && !pay.isPre ? 'confirmed' : 'checking',
          pay.isPre, pay.deposit, pay.isPre ? pay.payNow : 0, pay.isPre ? rules.pct : null, pay.isPre ? rules.days : null,
          pay.isPre ? preorder.termsText(rules) : '', pay.isPre ? new Date() : null]
      )).rows[0];
      for (const l of lines) {
        if (l.p.track_stock && !l.preorder) {
          const r = await c.query('UPDATE products SET stock_qty = stock_qty - $1 WHERE id = $2 AND stock_qty >= $1 RETURNING id', [l.qty, l.p.id]);
          // Someone bought the last one just now: stop, the customer has not agreed to a pre-order for it.
          if (r.rowCount === 0) throw Object.assign(new Error('stock'), { userMsg: `${l.p.name} — stock has just changed. Please check your cart and try again` });
        }
        await c.query(
          `INSERT INTO order_items (order_id, product_id, product_name, options_text, custom_text, photo, unit_price, qty, preorder, unit_cost)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [o.id, l.p.id, l.p.name, l.label, l.text || '', l.photo, l.unit, l.qty, l.preorder, l.p.cost_price]
        );
      }
      await c.query('INSERT INTO order_events (order_id, status, note) VALUES ($1, $2, $3)', [o.id, o.status, 'Customer placed order']);
      return o;
    }); } catch (e) {
      if (e.userMsg) return fail(e.userMsg);
      throw e;
    }
    req.session.cart = [];
    req.session.lastOrder = order.code;
    const items = lines.map((l) => ({ product_name: l.p.name, qty: l.qty, preorder: l.preorder }));
    notifyNewOrder(s, order, items, process.env.BASE_URL);
    notifyLowStock(s, lines.filter((l) => l.p.track_stock && !l.preorder).map((l) => ({ id: l.p.id, qty: l.qty })), process.env.BASE_URL);
    res.redirect('/order/' + order.code);
  } catch (e) { next(e); }
});

// Order codes are the only key to these pages, so slow down guessing. Pages that are found do not count.
router.use('/order', rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, skipSuccessfulRequests: true }));

router.get('/order/:code', async (req, res, next) => {
  try {
    const o = await db.one('SELECT * FROM orders WHERE code = $1', [String(req.params.code).toUpperCase()]);
    if (!o) return res.status(404).render('track', { title: 'Order Tracking', notFound: true, code: req.params.code });
    const items = await db.many('SELECT product_name, options_text, qty, unit_price, preorder FROM order_items WHERE order_id = $1 ORDER BY id', [o.id]);
    const events = await db.many('SELECT status, min(created_at) AS at FROM order_events WHERE order_id = $1 GROUP BY status', [o.id]);
    const pays = o.is_preorder ? await db.many('SELECT * FROM order_payments WHERE order_id = $1 ORDER BY id', [o.id]) : [];
    res.set('Cache-Control', 'no-store');
    res.render('order', { title: o.code + ' — PM Parts', o, items, pays, at: Object.fromEntries(events.map((e) => [e.status, e.at])), fresh: req.session.lastOrder === o.code });
  } catch (e) { next(e); }
});

// QR that opens the tracking page of this order
router.get('/order/:code/qr.png', async (req, res, next) => {
  try {
    const o = await db.one('SELECT code FROM orders WHERE code = $1', [String(req.params.code).toUpperCase()]);
    if (!o) return next();
    const base = (process.env.BASE_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    const png = await QRCode.toBuffer(`${base}/order/${o.code}`, { width: 480, margin: 2, errorCorrectionLevel: 'M' });
    if (req.query.download) res.set('Content-Disposition', `attachment; filename="${o.code}.png"`);
    res.type('png').send(png);
  } catch (e) { next(e); }
});

// Customer copy of the sales voucher — only once payment is confirmed. Contact details are left off.
router.get('/order/:code/receipt', async (req, res, next) => {
  try {
    const o = await db.one('SELECT * FROM orders WHERE code = $1', [String(req.params.code).toUpperCase()]);
    if (!o || !(REVENUE_STATUSES.includes(o.status) || (o.is_preorder && preorder.STEPS.indexOf(o.status) > 0))) return next();
    const items = await db.many('SELECT product_name, options_text, custom_text, qty, unit_price FROM order_items WHERE order_id = $1 ORDER BY id', [o.id]);
    res.render('voucher', { title: 'Receipt ' + o.voucher_no, o, items, size: req.query.size === '80mm' ? '80mm' : 'a5', customerCopy: true, staffName: '', pays: await db.many('SELECT * FROM order_payments WHERE order_id = $1 ORDER BY id', [o.id]) });
  } catch (e) { next(e); }
});

router.get('/track', (req, res) => {
  const typed = String(req.query.code || '').trim();
  const code = (typed.match(/PMP-\d{6}-[0-9A-F]+/i) || [typed])[0].slice(0, 40); // also accepts a pasted tracking link
  if (code) return res.redirect('/order/' + encodeURIComponent(code.toUpperCase()));
  res.render('track', { title: 'Order Tracking', notFound: false, code: '' });
});

module.exports = router;
