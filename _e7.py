import pathlib, re
R = pathlib.Path('/Users/pmcomputer/pm-parts-dev')
def sub(f, old, new, count=1):
    p = R / f
    s = p.read_text()
    if old not in s:
        raise SystemExit(f'NOT FOUND in {f}: {old[:70]!r}')
    p.write_text(s.replace(old, new, count))

# ---------- util: Kyat money
sub('src/lib/util.js', """function baht(n) {
  if (n === null || n === undefined || n === '') return '';
  return '฿' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
}""", """// The shop keeps its books in Kyat.
function money(n) {
  if (n === null || n === undefined || n === '') return '';
  return Math.round(Number(n)).toLocaleString('en-US') + ' Ks';
}

// Baht equivalent for customers paying by PromptPay (rate = Kyat per ฿1, from Settings)
function thb(n, rate) {
  if (!(Number(rate) > 0) || n === null || n === undefined) return '';
  return '฿' + Math.ceil(Number(n) / Number(rate)).toLocaleString('en-US');
}""")
sub('src/lib/util.js', "const PAYMENT = { promptpay: 'PromptPay', kbzpay: 'KBZPay', wave: 'Wave Pay', cash: 'ဆိုင်မှာ ငွေသား' };",
    """const PAYMENT = { cash: 'ငွေသား', kbzpay: 'KBZPay', wave: 'Wave Pay', bank: 'Bank လွှဲ', promptpay: 'PromptPay (฿)' };
const WEB_PAYMENT = ['kbzpay', 'wave', 'promptpay', 'cash'];

// Other PM units that buy parts from PM Parts (internal sales at cost + margin)
const INTERNAL_BUYERS = { SC: 'KT WH (SC)', SERVICE: 'Service (ပြင်ဆင်)', KT: 'PM KT', PL: 'PM Parlyan', SS: 'PM San Sai', TGI: 'PM TGI', YGN36: 'PM 36', SKT: 'PM Seit Kan Tar' };""")
sub('src/lib/util.js', """// Kyat price to show: Back Office kyat price, else baht x rate.
function kyatPrice(p, rate) {
  if (p.price_mmk !== null && p.price_mmk !== undefined && Number(p.price_mmk) > 0) return Number(p.price_mmk);
  if (p.base_price !== null && p.base_price !== undefined && Number(rate) > 0) return Number(p.base_price) * Number(rate);
  return null;
}

""", "")
sub('src/lib/util.js', "module.exports = { SHOPS, partImage, kyatPrice, VOUCHER_SQL, CATEGORIES, CONDITIONS, BRANDS, STATUSES, DELIVERY, PAYMENT, baht, kyat,",
    "module.exports = { SHOPS, INTERNAL_BUYERS, WEB_PAYMENT, partImage, money, thb, baht: money, VOUCHER_SQL, CATEGORIES, CONDITIONS, BRANDS, STATUSES, DELIVERY, PAYMENT, kyat,")
sub('src/lib/util.js', "return `PMP-${ymd}-${rand}`;", "return `PMP-${ymd}-${rand}`;")

# every view: u.baht -> u.money
for p in list((R / 'views').rglob('*.ejs')):
    s = p.read_text()
    s2 = s.replace('u.baht(', 'u.money(')
    s2 = re.sub(r'\((฿)\)', '(ကျပ်)', s2)
    if s2 != s: p.write_text(s2)
sub('src/lib/telegram.js', "const { baht, DELIVERY, PAYMENT } = require('./util');", "const { money, DELIVERY, PAYMENT } = require('./util');")
sub('src/lib/telegram.js', "`စုစုပေါင်း ${baht(order.total)}`", "`စုစုပေါင်း ${money(order.total)}`")
for js in ['public/js/sale.js', 'public/js/product.js', 'public/js/checkout.js']:
    p = R / js; s = p.read_text()
    s = re.sub(r"function fmt\(n\) \{ return '฿' \+ n\.toLocaleString\('en-US'(, \{ maximumFractionDigits: 2 \})?\); \}",
               "function fmt(n) { return Math.round(n).toLocaleString('en-US') + ' Ks'; }", s)
    assert "' Ks'" in s, js
    p.write_text(s)
for f in ['views/admin/sale_form.ejs']:
    s = (R / f).read_text().replace('>฿0<', '>0 Ks<'); (R / f).write_text(s)

# settings
sub('src/lib/settings.js', "{ key: 'promptpay_name', label: 'PromptPay အမည် / နံပါတ်', def: '' },", """{ key: 'kbzpay_info', label: 'KBZPay အမည် / နံပါတ်', def: '' },
  { key: 'wave_info', label: 'Wave Pay အမည် / နံပါတ်', def: '' },
  { key: 'bank_info', label: 'Bank အကောင့် (အမည် / Bank / နံပါတ်)', def: '' },
  { key: 'promptpay_name', label: 'PromptPay အမည် / နံပါတ် (ထိုင်းဘက် ဖောက်သည်)', def: '' },""")
s = (R / 'src/lib/settings.js').read_text()
s = s.replace("  { key: 'kbzpay_info', label: 'KBZPay အမည် / နံပါတ်', def: '' },\n  { key: 'wave_info', label: 'Wave Pay အမည် / နံပါတ်', def: '' },\n  { key: 'ship_th'", "  { key: 'ship_th'")
s = s.replace("label: 'ထိုင်းဘက် ပို့ခ (฿)'", "label: 'ထိုင်းဘက် ပို့ခ (ကျပ်)'").replace("label: 'မြန်မာဘက် ပို့ခ (฿)'", "label: 'မြန်မာဘက် ပို့ခ (ကျပ်)'")
s = s.replace("label: '฿1 = ကျပ် (ငွေလဲနှုန်း)'", "label: '฿1 = ကျပ် (PromptPay နဲ့ ပေးသူအတွက် ฿ တွက်ရန်)'")
s = s.replace("{ key: 'production_days', label: 'ထုတ်ချိန် (ဥပမာ · ၂–၃ ရက်)', def: '' },",
              "{ key: 'production_days', label: 'ပို့ချိန် (ဥပမာ · ၂–၃ ရက်)', def: '' },\n  { key: 'internal_margin', label: 'Internal ရောင်းဈေး — ဝယ်ဈေးပေါ် အမြတ် % (SC / Service / ဆိုင်များကို ရောင်းရန်)', def: '', number: true },\n  { key: 'summary_key', label: 'Back Office အနှစ်ချုပ် key (Back Office ချိတ်ရန်)', def: '', secret: true },")
assert s.count('kbzpay_info') == 1 and 'internal_margin' in s, 'settings'
(R / 'src/lib/settings.js').write_text(s)

# bosync: off unless BO_SYNC=1 (Parts keeps its own stock and prices now)
sub('src/server.js', ".then(() => { app.listen(PORT, () => console.log(`PM Parts shop on :${PORT}`)); bosync.start(); })",
    ".then(() => { app.listen(PORT, () => console.log(`PM Parts shop on :${PORT}`)); if (process.env.BO_SYNC === '1') bosync.start(); })")
sub('views/partials/admin_top.ejs', """    <a href="/admin/sync" class="<%= path === '/sync' ? 'on' : '' %>">Back Office</a>\n""", "")

# product save: no Back Office lock any more
sub('src/routes/admin.js', """    const linked = id ? await db.one('SELECT bo_item_id, base_price, stock_qty, track_stock, allow_preorder FROM products WHERE id = $1 AND bo_item_id IS NOT NULL', [id]) : null;
    if (linked) {
      // price and stock come from the Back Office; "show on website" becomes the admin's hide switch
      p.base_price = linked.base_price === null ? null : Number(linked.base_price);
      p.stock_qty = linked.stock_qty;
      p.track_stock = true;
      await db.query('UPDATE products SET name_locked = TRUE, admin_hidden = $1 WHERE id = $2', [!p.active, id]);
    }
""", """    // Stock changes only through purchases, sales and the logged stock adjustment.
    if (id) { const cur = await db.one('SELECT stock_qty FROM products WHERE id = $1', [id]); if (cur) p.stock_qty = cur.stock_qty; }
    else p.stock_qty = 0;
""")
# inline stock edit -> logged adjustment, owner only
sub('src/routes/admin.js', """router.post('/products/:id/stock', checkCsrf, async (req, res, next) => {
  try {
    const qty = Math.max(0, parseInt(req.body.stock_qty, 10) || 0);
    await db.query('UPDATE products SET stock_qty = $1, updated_at = now() WHERE id = $2', [qty, Number(req.params.id)]);
    res.redirect('/admin/products');
  } catch (e) { next(e); }
});""", """// Stock count correction (owner): logged with the difference and a reason.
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
});""")

# admin product form: remove Back Office box + readonly
p = R / 'views/admin/product_form.ejs'; s = p.read_text()
s = re.sub(r"<% if \(p\.bo_item_id\) \{ %>\n<div class=\"box\" style=\"margin-bottom: 16px; border-color: var\(--orange\)\">.*?</div>\n<% \} %>\n", '', s, flags=re.S)
s = s.replace(" <%= p.bo_item_id ? 'readonly' : '' %>", '')
s = s.replace('<input class="input" id="stock_qty" name="stock_qty" type="number" min="0" value="<%= p.stock_qty || 0 %>">',
              '<input class="input" id="stock_qty" type="number" value="<%= p.stock_qty || 0 %>" readonly title="Stock ကို ဝယ်ယူမှု / ရောင်းမှု / Stock စစ် နဲ့သာ ပြောင်း">')
assert 'Back Office နဲ့ ချိတ်ထားတယ်' not in s and 'readonly title' in s
p.write_text(s)

# admin products list: stock column — owner can correct, staff sees number
p = R / 'views/admin/products.ejs'; s = p.read_text()
s = s.replace('''<td><% if (p.bo_item_id) { %><%= p.stock_qty %> <span class="quiet">(BO)</span><% } else if (p.track_stock) { %>''', '''<td><% if (p.track_stock && user.role === 'owner') { %>''')
s = s.replace('''<% if (p.bo_item_id) { %> <span class="chip" title="Back Office item #<%= p.bo_item_id %>">BO</span><% } %>''', '')
s = s.replace('''<button class="btn btn-sm btn-ghost">သိမ်း</button></form>''', '''<input type="hidden" name="reason" value="Stock စစ်"><button class="btn btn-sm btn-ghost" title="Stock စစ်ပြီး ပြင် — မှတ်တမ်း ထားမယ်">ပြင်</button></form>''')
s = s.replace('''<% } else { %><span class="quiet">—</span><% } %></td>''', '''<% } else { %><%= p.track_stock ? p.stock_qty : '—' %><% } %></td>''')
p.write_text(s)

# public views: one price in Kyat (+ ≈ ฿ for Thai customers)
p = R / 'views/partials/pcard.ejs'; s = p.read_text()
s = re.sub(r"  <% const ky = u\.kyatPrice\(p, settings\.mmk_rate\); %>\n  <div class=\"price\".*?</div>\n  </div>\n",
           """  <div class="price" style="font-size: 18px; <%= p.base_price === null ? 'color: var(--muted)' : '' %>">
    <%= p.base_price === null ? 'Ask for price' : u.money(p.base_price) %>
    <% if (p.base_price !== null && u.thb(p.base_price, settings.mmk_rate)) { %><div class="quiet" style="font-size: 13px; font-weight: 400">≈ <%= u.thb(p.base_price, settings.mmk_rate) %></div><% } %>
  </div>
""", s, flags=re.S)
s = s.replace("<%= p.base_price === null && !ky ? 'Ask price' : 'View' %>", "<%= p.base_price === null ? 'Ask price' : 'View' %>")
assert 'kyatPrice' not in s, 'pcard'
p.write_text(s)

p = R / 'views/product.ejs'; s = p.read_text()
s = re.sub(r"<% const ky = u\.kyatPrice\(p, settings\.mmk_rate\); %>\n        <div class=\"price\" id=\"price\".*?</div>\n        <% if \(p\.base_price !== null && ky\) \{ %>.*?<% \} %>\n",
           """<div class="price" id="price" data-base="<%= p.base_price === null ? '' : p.base_price %>"><%= p.base_price === null ? 'Ask for price' : u.money(p.base_price) %></div>
        <% if (p.base_price !== null && u.thb(p.base_price, settings.mmk_rate)) { %><div class="quiet">≈ <%= u.thb(p.base_price, settings.mmk_rate) %> (PromptPay)</div><% } %>
""", s, flags=re.S)
s = re.sub(r"        <% const shops = \(p\.stock_by_shop.*?\n        <% \} %>\n", '', s, flags=re.S)
s = s.replace("<h2><%= p.base_price === null && u.kyatPrice(p, settings.mmk_rate) ? 'Order by chat / phone' : 'Ask for price' %></h2>", '<h2>Ask for price</h2>')
assert 'kyatPrice' not in s and 'shop-stock' not in s, 'product'
p.write_text(s)

# public catalog: show parts that are in stock (or untracked / pre-order); home counts the same
sub('src/lib/search.js', "  if (onlyActive) where.push('active');", "  if (onlyActive) where.push('active AND (stock_qty > 0 OR NOT track_stock OR allow_preorder)');")
sub('src/routes/public.js', "'SELECT * FROM products WHERE active AND featured ORDER BY sort, id LIMIT 8'",
    "'SELECT * FROM products WHERE active AND featured AND (stock_qty > 0 OR NOT track_stock OR allow_preorder) ORDER BY sort, id LIMIT 8'")
sub('src/routes/public.js', "'SELECT category, count(*)::int AS n FROM products WHERE active GROUP BY category'",
    "'SELECT category, count(*)::int AS n FROM products WHERE active AND (stock_qty > 0 OR NOT track_stock OR allow_preorder) GROUP BY category'")
print('ok')
