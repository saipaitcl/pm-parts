const express = require('express');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const db = require('../db');
const settingsLib = require('../lib/settings');
const { checkCsrf, uploadSingle, fileUrl, requireLogin, requireOwner, PRIVATE_DIR } = require('../lib/security');
const { partSearch } = require('../lib/search');
const bosync = require('../lib/bosync');
const { STATUSES, CATEGORIES, CONDITIONS, INTERNAL_BUYERS, slugify, orderCode, unitPrice, PAYMENT, VOUCHER_SQL } = require('../lib/util');
const report = require('../lib/report');

const router = express.Router();
router.use((req, res, next) => { res.locals.admin = true; res.locals.path = req.path; next(); });

// ---------- login ----------
const loginLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false });

router.get('/login', (req, res) => res.render('admin/login', { title: 'Admin login', error: '' }));

router.post('/login', loginLimit, checkCsrf, async (req, res, next) => {
  try {
    const u = await db.one('SELECT * FROM users WHERE username = $1 AND active', [String(req.body.username || '').trim()]);
    const ok = u && (await bcrypt.compare(String(req.body.password || ''), u.password_hash));
    if (!ok) return res.status(401).render('admin/login', { title: 'Admin login', error: 'Username သို့မဟုတ် password မှားနေပါတယ်' });
    req.session.regenerate((err) => {
      if (err) return next(err);
      req.session.user = { id: u.id, username: u.username, name: u.display_name || u.username, role: u.role };
      res.redirect('/admin');
    });
  } catch (e) { next(e); }
});

router.post('/logout', checkCsrf, (req, res) => req.session.destroy(() => res.redirect('/admin/login')));

router.use(requireLogin);

// ---------- dashboard ----------
router.get('/', async (req, res, next) => {
  try {
    const counts = await db.many('SELECT status, count(*)::int AS n FROM orders GROUP BY status');
    const today = await db.one("SELECT count(*)::int AS n, COALESCE(sum(total),0) AS sum FROM orders WHERE created_at >= date_trunc('day', now()) AND status <> 'cancelled'");
    const month = await db.one("SELECT count(*)::int AS n, COALESCE(sum(total),0) AS sum FROM orders WHERE created_at >= date_trunc('month', now()) AND status <> 'cancelled'");
    const recent = await db.many('SELECT * FROM orders ORDER BY created_at DESC LIMIT 8');
    const lowStock = await db.many('SELECT id, name, stock_qty FROM products WHERE active AND track_stock AND stock_qty <= 2 ORDER BY stock_qty, name');
    let pnl = null;
    if (req.session.user.role === 'owner') { const r = monthRange(0); pnl = await report.summary(r.from, r.to); }
    res.render('admin/dashboard', { title: 'Dashboard', counts: Object.fromEntries(counts.map((c) => [c.status, c.n])), today, month, recent, lowStock, pnl });
  } catch (e) { next(e); }
});

// ---------- orders ----------
router.get('/orders', async (req, res, next) => {
  try {
    const status = STATUSES[req.query.status] ? req.query.status : '';
    const q = String(req.query.q || '').trim().slice(0, 60);
    const params = [];
    let where = 'WHERE TRUE';
    if (status) { params.push(status); where += ` AND status = $${params.length}`; }
    if (q) { params.push('%' + q + '%'); where += ` AND (code ILIKE $${params.length} OR voucher_no ILIKE $${params.length} OR customer_name ILIKE $${params.length} OR contact ILIKE $${params.length})`; }
    const orders = await db.many(`SELECT * FROM orders ${where} ORDER BY created_at DESC LIMIT 200`, params);
    res.render('admin/orders', { title: 'Orders', orders, status, q });
  } catch (e) { next(e); }
});

router.get('/orders/:id', async (req, res, next) => {
  try {
    const o = await db.one('SELECT * FROM orders WHERE id = $1', [Number(req.params.id)]);
    if (!o) return next();
    const items = await db.many('SELECT * FROM order_items WHERE order_id = $1 ORDER BY id', [o.id]);
    const events = await db.many('SELECT e.*, u.display_name FROM order_events e LEFT JOIN users u ON u.id = e.user_id WHERE order_id = $1 ORDER BY e.created_at DESC', [o.id]);
    res.render('admin/order', { title: o.code, o, items, events });
  } catch (e) { next(e); }
});

router.post('/orders/:id/status', checkCsrf, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const status = STATUSES[req.body.status] ? req.body.status : null;
    const note = String(req.body.note || '').trim().slice(0, 500);
    if (status) {
      await db.tx(async (c) => {
        const prev = (await c.query('SELECT status FROM orders WHERE id = $1 FOR UPDATE', [id])).rows[0];
        if (!prev) return;
        await c.query('UPDATE orders SET status = $1, staff_note = $2, updated_at = now() WHERE id = $3', [status, note, id]);
        // Cancelling puts stock taken by this order back on the shelf.
        if (status === 'cancelled' && prev.status !== 'cancelled') {
          await c.query(
            `UPDATE products p SET stock_qty = p.stock_qty + i.qty FROM order_items i
             WHERE i.order_id = $1 AND i.product_id = p.id AND p.track_stock AND NOT i.preorder`, [id]);
        }
        await c.query('INSERT INTO order_events (order_id, status, note, user_id) VALUES ($1,$2,$3,$4)', [id, status, note, req.session.user.id]);
      });
    }
    res.redirect('/admin/orders/' + id);
  } catch (e) { next(e); }
});

// Private uploads (payment slips, customer photos) — staff only.
router.get('/files/:name', (req, res, next) => {
  const name = path.basename(req.params.name);
  const full = path.join(PRIVATE_DIR, name);
  if (!/^[a-f0-9]{24}\.(jpg|png|webp)$/.test(name) || !fs.existsSync(full)) return next();
  res.set('Cache-Control', 'private, max-age=3600');
  res.sendFile(full);
});

// ---------- products ----------
function optionsToText(options) {
  return (options || []).map((g) => `${g.name}: ` + g.choices.map((c) => `${c.label}=${Number(c.add || 0)}`).join(' | ')).join('\n');
}

// "Size: S=0 | M=100" per line → [{name, choices:[{label, add}]}]
function textToOptions(text) {
  return String(text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const idx = line.indexOf(':');
      if (idx < 1) return null;
      const name = line.slice(0, idx).trim();
      const choices = line.slice(idx + 1).split('|').map((part) => {
        const [label, add] = part.split('=');
        return { label: (label || '').trim(), add: Number(add) || 0 };
      }).filter((c) => c.label);
      return choices.length ? { name, choices } : null;
    })
    .filter(Boolean);
}

function saveParts(id, p) {
  return db.query('UPDATE products SET part_no=$1, brand=$2, compatible=$3, condition=$4, warranty=$5 WHERE id=$6',
    [p.part_no, p.brand, p.compatible, p.condition, p.warranty, id]);
}

router.get('/products', async (req, res, next) => {
  try {
    const cat = CATEGORIES[req.query.cat] ? req.query.cat : '';
    const q = String(req.query.q || '').trim().slice(0, 60);
    const { where, params } = partSearch(q, cat, false);
    const products = await db.many(`SELECT * FROM products ${where} ORDER BY category, sort, id LIMIT 500`, params);
    res.render('admin/products', { title: 'ပစ္စည်းများ', products, q, cat });
  } catch (e) { next(e); }
});

// Stock count correction (owner): logged with the difference and a reason.
router.post('/products/:id/stock', requireOwner, checkCsrf, async (req, res, next) => {
  try {
    const qty = Math.max(0, parseInt(req.body.stock_qty, 10) || 0);
    const id = Number(req.params.id);
    await db.tx(async (c) => {
      const cur = (await c.query('SELECT stock_qty FROM products WHERE id = $1 FOR UPDATE', [id])).rows[0];
      if (!cur || cur.stock_qty === qty) return;
      await c.query('UPDATE products SET stock_qty = $1, updated_at = now() WHERE id = $2', [qty, id]);
      await c.query("INSERT INTO stock_moves (product_id, delta, reason, note, user_id) VALUES ($1,$2,'adjust',$3,$4)",
        [id, qty - cur.stock_qty, String(req.body.reason || 'Stock စစ်').slice(0, 200), req.session.user.id]);
    });
    res.redirect('back');
  } catch (e) { next(e); }
});

router.get('/products/new', requireOwner, (req, res) => {
  res.render('admin/product_form', { title: 'ပစ္စည်းအသစ်', p: { category: 'screen', kind: 'retail', condition: 'new', options: [], text_max: 20, track_stock: true, allow_preorder: false, active: true, sort: 100 }, optionsText: '', error: '' });
});

router.get('/products/:id', requireOwner, async (req, res, next) => {
  try {
    const p = await db.one('SELECT * FROM products WHERE id = $1', [Number(req.params.id)]);
    if (!p) return next();
    res.render('admin/product_form', { title: p.name, p, optionsText: optionsToText(p.options), error: '' });
  } catch (e) { next(e); }
});

router.post('/products/save', requireOwner, uploadSingle('image'), checkCsrf, async (req, res, next) => {
  try {
    const b = req.body;
    const id = Number(b.id) || null;
    const p = {
      name: String(b.name || '').trim().slice(0, 120),
      category: CATEGORIES[b.category] ? b.category : 'other',
      kind: ['retail', 'quote'].includes(b.kind) ? b.kind : 'retail',
      part_no: String(b.part_no || '').trim().slice(0, 120),
      brand: String(b.brand || '').trim().slice(0, 40),
      compatible: String(b.compatible || '').trim().slice(0, 3000),
      condition: CONDITIONS[b.condition] ? b.condition : 'new',
      warranty: String(b.warranty || '').trim().slice(0, 60),
      short_note: String(b.short_note || '').trim().slice(0, 120),
      description: String(b.description || '').trim().slice(0, 3000),
      base_price: b.base_price === '' || b.base_price === undefined ? null : Math.max(0, Number(b.base_price) || 0),
      cost_price: b.cost_price === '' || b.cost_price === undefined ? null : Math.max(0, Number(b.cost_price) || 0),
      options: textToOptions(b.options),
      allow_text: b.allow_text === 'on',
      text_max: Math.min(200, Math.max(1, parseInt(b.text_max, 10) || 20)),
      allow_photo: b.allow_photo === 'on',
      track_stock: b.track_stock === 'on',
      stock_qty: Math.max(0, parseInt(b.stock_qty, 10) || 0),
      allow_preorder: b.allow_preorder === 'on',
      color: /^#[0-9a-fA-F]{6}$/.test(b.color || '') ? b.color : null,
      featured: b.featured === 'on',
      active: b.active === 'on',
      sort: parseInt(b.sort, 10) || 100,
    };
    if (!p.name) {
      return res.status(400).render('admin/product_form', { title: 'ပစ္စည်း', p: { ...p, id }, optionsText: b.options || '', error: 'နာမည် ဖြည့်ပါ' });
    }
    const image = fileUrl(req.file);
    // Stock changes only through purchases, sales and the logged stock adjustment.
    if (id) { const cur = await db.one('SELECT stock_qty FROM products WHERE id = $1', [id]); if (cur) p.stock_qty = cur.stock_qty; }
    else p.stock_qty = 0;
    const vals = [p.name, p.category, p.kind, p.short_note, p.description, p.base_price, JSON.stringify(p.options), p.allow_text,
      p.text_max, p.allow_photo, p.track_stock, p.stock_qty, p.allow_preorder, p.color, p.featured, p.active, p.sort, p.cost_price];
    if (id) {
      vals.push(id);
      await db.query(
        `UPDATE products SET name=$1, category=$2, kind=$3, short_note=$4, description=$5, base_price=$6, options=$7, allow_text=$8,
           text_max=$9, allow_photo=$10, track_stock=$11, stock_qty=$12, allow_preorder=$13, color=$14, featured=$15, active=$16, sort=$17,
           cost_price=$18, updated_at=now() WHERE id=$19`, vals);
      if (image) await db.query('UPDATE products SET image = $1 WHERE id = $2', [image, id]);
      await saveParts(id, p);
    } else {
      vals.push(slugify(p.name), image);
      await db.query(
        `INSERT INTO products (name, category, kind, short_note, description, base_price, options, allow_text, text_max, allow_photo,
           track_stock, stock_qty, allow_preorder, color, featured, active, sort, cost_price, slug, image)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) RETURNING id`, vals)
        .then((r) => saveParts(r.rows[0].id, p));
    }
    res.redirect('/admin/products');
  } catch (e) { next(e); }
});

// ---------- settings ----------
// ---------- Back Office sync ----------
router.get('/sync', requireOwner, async (req, res, next) => {
  try {
    const counts = await db.many(
      `SELECT category, count(*)::int AS n, count(*) FILTER (WHERE active)::int AS shown,
              count(*) FILTER (WHERE active AND base_price IS NOT NULL)::int AS priced,
              count(*) FILTER (WHERE active AND stock_qty > 0)::int AS instock
         FROM products WHERE bo_item_id IS NOT NULL GROUP BY category ORDER BY category`);
    res.render('admin/sync', { title: 'Back Office Sync', st: bosync.getStatus(), counts, done: req.query.done === '1' });
  } catch (e) { next(e); }
});

router.post('/sync', requireOwner, checkCsrf, async (req, res, next) => {
  try { await bosync.run(); res.redirect('/admin/sync?done=1'); } catch (e) { next(e); }
});

router.get('/settings', requireOwner, (req, res) => {
  res.render('admin/settings', { title: 'Settings', fields: settingsLib.FIELDS, saved: req.query.saved === '1' });
});

router.post('/settings', requireOwner, uploadSingle('promptpay_qr'), checkCsrf, async (req, res, next) => {
  try {
    const values = {};
    for (const f of settingsLib.FIELDS) {
      if (f.image) continue;
      if (f.secret && !req.body[f.key]) continue; // blank = keep the saved token
      values[f.key] = String(req.body[f.key] ?? '').trim().slice(0, 2000);
    }
    if (req.file) values.promptpay_qr = fileUrl(req.file);
    await settingsLib.setMany(values);
    res.redirect('/admin/settings?saved=1');
  } catch (e) { next(e); }
});

// ---------- users ----------
router.get('/users', requireOwner, async (req, res, next) => {
  try {
    const users = await db.many('SELECT id, username, display_name, role, active, created_at FROM users ORDER BY id');
    res.render('admin/users', { title: 'ဝန်ထမ်း account', users, error: req.query.e || '' });
  } catch (e) { next(e); }
});

router.post('/users', requireOwner, checkCsrf, async (req, res, next) => {
  try {
    const username = String(req.body.username || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    if (!/^[a-z0-9._-]{3,30}$/.test(username) || password.length < 8) {
      return res.redirect('/admin/users?e=' + encodeURIComponent('Username (a-z 0-9, ၃ လုံးအထက်) နဲ့ password (၈ လုံးအထက်) လိုပါတယ်'));
    }
    const role = req.body.role === 'owner' ? 'owner' : 'staff';
    await db.query('INSERT INTO users (username, password_hash, display_name, role) VALUES ($1,$2,$3,$4) ON CONFLICT (username) DO NOTHING',
      [username, await bcrypt.hash(password, 12), String(req.body.display_name || '').trim().slice(0, 60), role]);
    res.redirect('/admin/users');
  } catch (e) { next(e); }
});

router.post('/users/:id/toggle', requireOwner, checkCsrf, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (id !== req.session.user.id) await db.query('UPDATE users SET active = NOT active WHERE id = $1', [id]);
    res.redirect('/admin/users');
  } catch (e) { next(e); }
});

router.get('/password', (req, res) => res.render('admin/password', { title: 'Password ပြောင်းရန်', msg: '', ok: false }));

router.post('/password', checkCsrf, async (req, res, next) => {
  try {
    const u = await db.one('SELECT * FROM users WHERE id = $1', [req.session.user.id]);
    const ok = u && (await bcrypt.compare(String(req.body.current || ''), u.password_hash));
    const next1 = String(req.body.password || '');
    if (!ok) return res.render('admin/password', { title: 'Password ပြောင်းရန်', msg: 'လက်ရှိ password မှားနေပါတယ်', ok: false });
    if (next1.length < 8) return res.render('admin/password', { title: 'Password ပြောင်းရန်', msg: 'Password အသစ် ၈ လုံးအထက် ဖြစ်ရပါမယ်', ok: false });
    await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(next1, 12), u.id]);
    res.render('admin/password', { title: 'Password ပြောင်းရန်', msg: 'ပြောင်းပြီးပါပြီ', ok: true });
  } catch (e) { next(e); }
});

// ---------- profit & loss ----------
function ymd(d) { return typeof d === 'string' ? d.slice(0, 10) : d.toISOString().slice(0, 10); }
// Calendar date in Myanmar, as a Date at UTC midnight (so ymd() never shifts it).
function todayYangon() {
  const s = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Yangon' }); // YYYY-MM-DD
  return new Date(s + 'T00:00:00Z');
}
// offset 0 = this month, -1 = last month
function monthRange(offset) {
  const t = todayYangon();
  const first = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + offset, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + offset + 1, 0));
  return { from: ymd(first), to: ymd(last) };
}
function pickRange(q) {
  const t = todayYangon();
  const valid = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  if (q.range === 'last_month') return { ...monthRange(-1), range: 'last_month' };
  if (q.range === 'this_year') return { from: `${t.getUTCFullYear()}-01-01`, to: `${t.getUTCFullYear()}-12-31`, range: 'this_year' };
  if (q.range === 'custom' && valid(q.from) && valid(q.to) && q.from <= q.to) return { from: q.from, to: q.to, range: 'custom' };
  return { ...monthRange(0), range: 'this_month' };
}

router.get('/reports', requireOwner, async (req, res, next) => {
  try {
    const r = pickRange(req.query);
    const [sum, cats, top, months] = await Promise.all([
      report.summary(r.from, r.to), report.byCategory(r.from, r.to), report.topProducts(r.from, r.to), report.monthly(),
    ]);
    res.render('admin/reports', { title: 'Profit & Loss', r, sum, cats, top, months, LC: report.LEDGER_CATEGORIES });
  } catch (e) { next(e); }
});

function csvCell(v) {
  if (typeof v === 'number') return String(v);
  const s = v === null || v === undefined ? '' : String(v);
  const safe = /^[=+\-@]/.test(s) ? "'" + s : s; // stop spreadsheet formulas in text
  return /[",\n]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

router.get('/reports.csv', requireOwner, async (req, res, next) => {
  try {
    const r = pickRange(req.query);
    const { items, ship, disc, led } = await report.lines(r.from, r.to);
    const rows = [['date', 'type', 'reference', 'description', 'qty', 'income_thb', 'cost_thb']];
    for (const i of items) rows.push([ymd(i.d), 'online sale', i.code, i.product_name, i.qty, Number(i.unit_price) * i.qty, i.unit_cost === null ? '' : Number(i.unit_cost) * i.qty]);
    for (const s of ship) rows.push([ymd(s.d), 'shipping income', s.code, 'ပို့ခ', '', Number(s.shipping), '']);
    for (const s of disc) rows.push([ymd(s.d), 'discount', s.code, 'လျှော့ဈေး', '', -Number(s.discount), '']);
    for (const l of led) {
      const cat = (report.LEDGER_CATEGORIES[l.kind] || {})[l.category] || l.category;
      rows.push([ymd(l.entry_date), l.kind, 'L' + l.id, cat + (l.note ? ' · ' + l.note : ''), '',
        l.kind === 'income' ? Number(l.amount) : '', l.kind === 'expense' ? Number(l.amount) : (l.cost === null ? '' : Number(l.cost))]);
    }
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="pmparts-pnl-${r.from}-${r.to}.csv"`);
    res.send('﻿' + rows.map((row) => row.map(csvCell).join(',')).join('\n'));
  } catch (e) { next(e); }
});

// ---------- ledger (income / expenses outside the website) ----------
router.get('/ledger', requireOwner, async (req, res, next) => {
  try {
    const r = pickRange(req.query);
    const entries = await db.many(
      `SELECT l.*, u.display_name FROM ledger l LEFT JOIN users u ON u.id = l.user_id
       WHERE entry_date BETWEEN $1 AND $2 ORDER BY entry_date DESC, id DESC`, [r.from, r.to]);
    res.render('admin/ledger', { title: 'ငွေစာရင်း', r, entries, LC: report.LEDGER_CATEGORIES, today: ymd(todayYangon()), error: req.query.e || '' });
  } catch (e) { next(e); }
});

router.post('/ledger', requireOwner, checkCsrf, async (req, res, next) => {
  try {
    const [k, c] = String(req.body.category || '').split(':');
    const kind = k === 'income' ? 'income' : 'expense';
    const category = report.LEDGER_CATEGORIES[kind][c] ? c : (kind === 'income' ? 'other_income' : 'other');
    const amount = Number(req.body.amount);
    const cost = req.body.cost === '' || req.body.cost === undefined ? null : Number(req.body.cost);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(req.body.entry_date || '') ? req.body.entry_date : ymd(todayYangon());
    if (!(amount > 0) || (cost !== null && !(cost >= 0))) {
      return res.redirect('/admin/ledger?e=' + encodeURIComponent('ပမာဏ မှန်မှန် ဖြည့်ပါ'));
    }
    await db.query(
      'INSERT INTO ledger (entry_date, kind, category, amount, cost, note, user_id, method) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
      [date, kind, category, amount, kind === 'income' ? cost : null, String(req.body.note || '').trim().slice(0, 300), req.session.user.id,
        PAYMENT[req.body.method] && req.body.method !== 'internal' ? req.body.method : 'cash']);
    res.redirect('/admin/ledger');
  } catch (e) { next(e); }
});

router.post('/ledger/:id/delete', requireOwner, checkCsrf, async (req, res, next) => {
  try {
    await db.query('DELETE FROM ledger WHERE id = $1', [Number(req.params.id)]);
    res.redirect('/admin/ledger');
  } catch (e) { next(e); }
});

// Owner sets the real cost of each item in an order (print jobs vary).
router.post('/orders/:id/costs', requireOwner, checkCsrf, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const items = await db.many('SELECT id FROM order_items WHERE order_id = $1', [id]);
    for (const it of items) {
      const v = req.body['cost_' + it.id];
      if (v === undefined) continue;
      const cost = v === '' ? null : Math.max(0, Number(v) || 0);
      await db.query('UPDATE order_items SET unit_cost = $1 WHERE id = $2', [cost, it.id]);
    }
    res.redirect('/admin/orders/' + id);
  } catch (e) { next(e); }
});

// ---------- sales vouchers ----------
// Counter / B2B sale typed in by staff. Saved as an order (source 'shop') so it gets a voucher number,
// takes stock and shows in Profit & Loss like a website order.
router.get('/sales/new', async (req, res, next) => {
  try {
    const products = await db.many('SELECT id, name, category, base_price, options, cost_price, track_stock, stock_qty FROM products ORDER BY category, sort, id');
    // Pre-filled custom lines: ?l_desc=..&l_qty=..&l_price=..
    const q = (k) => [].concat(req.query[k] === undefined ? [] : req.query[k]).map(String);
    const descs = q('l_desc'), lqty = q('l_qty'), lprice = q('l_price');
    const prefill = descs.slice(0, 20).map((d, i) => ({
      desc: d.slice(0, 120),
      qty: Math.min(1000, Math.max(1, Math.round(Number(lqty[i]) || 1))),
      price: Number(lprice[i]) >= 0 && lprice[i] !== '' ? Number(lprice[i]) : '',
    })).filter((l) => l.desc);
    res.render('admin/sale_form', { title: 'ဘောင်ချာ အသစ်', products, prefill, error: req.query.e || '' });
  } catch (e) { next(e); }
});

router.post('/sales', checkCsrf, async (req, res, next) => {
  try {
    const b = req.body;
    const isOwner = req.session.user.role === 'owner';
    const s = res.locals.settings;
    // Internal sale to SC / Service / another PM shop: price = average buying price + margin %, set in Settings.
    const buyer = INTERNAL_BUYERS[b.buyer_shop] ? b.buyer_shop : null;
    const margin = Number(s.internal_margin);
    if (buyer && (s.internal_margin === '' || !(margin >= 0))) {
      return res.redirect('/admin/sales/new?e=' + encodeURIComponent('Settings မှာ "Internal ရောင်းဈေး အမြတ် %" အရင် ထည့်ပါ'));
    }
    const list = (k) => [].concat(b[k] === undefined ? [] : b[k]);
    const pids = list('product_id'), descs = list('desc'), qtys = list('qty'), prices = list('price');
    const ids = pids.map(Number).filter((x) => x > 0);
    const rows = ids.length ? await db.many('SELECT * FROM products WHERE id = ANY($1)', [ids]) : [];
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    const lines = [];
    for (let i = 0; i < Math.max(pids.length, descs.length); i++) {
      const qty = Math.min(1000, Math.max(0, parseInt(qtys[i], 10) || 0));
      if (!qty) continue;
      const p = byId[Number(pids[i])];
      const desc = String(descs[i] || '').trim().slice(0, 120);
      const typed = prices[i] === '' || prices[i] === undefined ? null : Math.max(0, Number(prices[i]) || 0);
      if (p && buyer) {
        if (p.cost_price === null) return res.redirect('/admin/sales/new?e=' + encodeURIComponent(`${p.name} — ဝယ်ဈေး မရှိသေးပါ (ဝယ်ယူမှု အရင် မှတ်ပါ)`));
        lines.push({ p, name: p.name, label: desc, price: Math.ceil(Math.round(Number(p.cost_price) * (100 + margin)) / 100), qty, cost: p.cost_price });
      } else if (buyer && desc) {
        return res.redirect('/admin/sales/new?e=' + encodeURIComponent('Internal ရောင်းရင် စာရင်းထဲက Part ကိုသာ ရွေးပါ'));
      } else if (p) {
        const listPrice = p.base_price === null ? null : unitPrice(p, []).price;
        // Staff sell at the list price; the owner (or a product with no set price) may type a price.
        const price = listPrice !== null && !isOwner ? listPrice : (typed !== null ? typed : listPrice);
        if (price === null) return res.redirect('/admin/sales/new?e=' + encodeURIComponent(`${p.name} — ဈေး ဖြည့်ပါ`));
        lines.push({ p, name: p.name, label: desc, price, qty, cost: p.cost_price });
      } else if (desc) {
        if (typed === null) return res.redirect('/admin/sales/new?e=' + encodeURIComponent(`${desc} — ဈေး ဖြည့်ပါ`));
        lines.push({ p: null, name: desc, label: '', price: typed, qty, cost: null });
      }
    }
    if (!lines.length) return res.redirect('/admin/sales/new?e=' + encodeURIComponent('ပစ္စည်း အနည်းဆုံး တစ်ခု ထည့်ပါ'));
    // Stock check before saving (same product may be on several lines).
    const want = {};
    for (const l of lines) if (l.p && l.p.track_stock) want[l.p.id] = (want[l.p.id] || 0) + l.qty;
    for (const [id, qty] of Object.entries(want)) {
      const p = byId[id];
      if (qty > p.stock_qty) {
        return res.redirect('/admin/sales/new?e=' + encodeURIComponent(`${p.name} — stock မလောက်ပါ (ကျန် ${p.stock_qty} · ရောင်းမယ့် ${qty})`));
      }
    }
    const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
    // Only the owner may give a discount; staff sell at the set price.
    const discount = isOwner && !buyer ? Math.min(subtotal, Math.max(0, Number(b.discount) || 0)) : 0;
    const payment = buyer ? 'internal' : (PAYMENT[b.payment] && b.payment !== 'internal' ? b.payment : 'cash');
    const order = await db.tx(async (c) => {
      const o = (await c.query(
        `INSERT INTO orders (code, customer_name, contact, delivery, address, payment, note, subtotal, shipping, discount, total, mmk_rate,
           status, source, created_by, buyer_shop, voucher_no)
         VALUES ($1,$2,$3,'pickup','',$4,$5,$6,0,$7,$8,$9,'completed',$10,$11,$12, ${VOUCHER_SQL}) RETURNING *`,
        [orderCode(), buyer ? INTERNAL_BUYERS[buyer] : (String(b.customer_name || '').trim().slice(0, 80) || 'Walk-in'), String(b.contact || '').trim().slice(0, 80),
          payment, String(b.note || '').trim().slice(0, 500), subtotal, discount, subtotal - discount, Number(s.mmk_rate) || null,
          buyer ? 'internal' : 'shop', req.session.user.id, buyer]
      )).rows[0];
      for (const l of lines) {
        if (l.p && l.p.track_stock) {
          const r = await c.query('UPDATE products SET stock_qty = stock_qty - $1 WHERE id = $2 AND stock_qty >= $1 RETURNING id', [l.qty, l.p.id]);
          // Someone sold it in the meantime: stop the whole sale (the transaction is rolled back).
          if (r.rowCount === 0) throw Object.assign(new Error('out of stock'), { userMsg: `${l.p.name} — stock မလောက်တော့ပါ။ Stock ပြန်စစ်ပြီး ထပ်ထည့်ပါ` });
        }
        await c.query(
          `INSERT INTO order_items (order_id, product_id, product_name, options_text, unit_price, qty, preorder, unit_cost)
           VALUES ($1,$2,$3,$4,$5,$6,FALSE,$7)`, [o.id, l.p ? l.p.id : null, l.name, l.label, l.price, l.qty, l.cost]);
      }
      await c.query('INSERT INTO order_events (order_id, status, note, user_id) VALUES ($1,$2,$3,$4)', [o.id, 'completed', buyer ? `Internal ရောင်း · ${INTERNAL_BUYERS[buyer]}` : 'ဆိုင်မှာ ရောင်း · ဘောင်ချာ ထုတ်', req.session.user.id]);
      return o;
    });
    res.redirect(`/admin/orders/${order.id}?printed=1`);
  } catch (e) {
    if (e.userMsg) return res.redirect('/admin/sales/new?e=' + encodeURIComponent(e.userMsg));
    next(e);
  }
});

router.get('/orders/:id/voucher', async (req, res, next) => {
  try {
    const o = await db.one('SELECT o.*, u.display_name AS staff FROM orders o LEFT JOIN users u ON u.id = o.created_by WHERE o.id = $1', [Number(req.params.id)]);
    if (!o) return next();
    const items = await db.many('SELECT product_name, options_text, custom_text, qty, unit_price FROM order_items WHERE order_id = $1 ORDER BY id', [o.id]);
    res.render('voucher', { title: 'Voucher ' + o.voucher_no, o, items, size: req.query.size === '80mm' ? '80mm' : 'a5', customerCopy: false, staffName: o.staff || req.session.user.name });
  } catch (e) { next(e); }
});

module.exports = router;
