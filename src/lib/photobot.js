// Telegram bot for staff: send a model and 4 photos, the bot adds the logo and puts them on the website.
// It only touches photos. Names, stock and prices are never changed; a model that is not on the
// website yet becomes a hidden part that the owner completes and shows.
// Runs inside the app by long polling, so no public webhook is needed.
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const db = require('../db');
const settingsLib = require('./settings');
const { partSearch } = require('./search');
const { slugify } = require('./util');
const { PUBLIC_DIR } = require('./security');
const { watermark } = require('./watermark');
const { send: notifyGroup } = require('./telegram');

const API = (process.env.TELEGRAM_API || 'https://api.telegram.org').replace(/\/+$/, '');
const NEED = 4;
const MAX_FILE = 20 * 1024 * 1024;   // Telegram does not give bots larger files
const MAX_CHOICES = 8;
const SETTLE_MS = Number(process.env.PHOTO_BOT_SETTLE_MS || 2000); // an album arrives as separate messages
const IMAGE_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const base = () => (process.env.BASE_URL || '').replace(/\/+$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hash = (code) => crypto.createHash('sha256').update(code).digest('hex');

const HELP = [
  'ပစ္စည်းပုံကို website ပေါ် တင်ပေးတဲ့ bot ပါ။',
  '',
  `၁။ ပုံ ${NEED} ပုံကို တစ်ခါတည်း ရွေးပါ။`,
  '၂။ Caption မှာ model (သို့) Part No. ရေးပြီး ပို့ပါ။',
  '',
  'Logo ထည့်ပြီး website ပေါ် တန်းတင်ပေးပါမယ်။ အစကပြန်စချင်ရင် /cancel ပို့ပါ။',
].join('\n');

let token = '';
async function call(method, body, ms = 15000) {
  const r = await fetch(`${API}/bot${token}/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}), signal: AbortSignal.timeout(ms),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw Object.assign(new Error(`${method}: ${j.description || r.status}`), { code: j.error_code || r.status });
  return j.result;
}
const say = (chat, text, buttons) => call('sendMessage', {
  chat_id: chat, text, link_preview_options: { is_disabled: true }, ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
});
// A reply that fails must not undo or repeat the work it reports.
const reply = (...a) => say(...a).catch((e) => console.error('Photo bot reply failed:', clean(e)));
const clean = (e) => String((e && e.message) || e).split(token || '\0').join('<token>');

// ---------- drafts ----------
const getDraft = (tg) => db.one("SELECT * FROM photo_drafts WHERE telegram_id = $1 AND updated_at > now() - interval '2 hours'", [tg]);
const dropDraft = (tg) => db.query('DELETE FROM photo_drafts WHERE telegram_id = $1', [tg]);
const saveDraft = (tg, d) => db.query(
  `INSERT INTO photo_drafts (telegram_id, model, photos, album, ask, updated_at) VALUES ($1,$2,$3,$4,$5,now())
   ON CONFLICT (telegram_id) DO UPDATE SET model = EXCLUDED.model, photos = EXCLUDED.photos, album = EXCLUDED.album, ask = EXCLUDED.ask, updated_at = now()`,
  [tg, d.model, JSON.stringify(d.photos), d.album, d.ask]);
const emptyDraft = () => ({ model: '', photos: [], album: null, ask: null });

// Everything runs one after another: two albums can never mix.
let chain = Promise.resolve();
const queue = (fn) => (chain = chain.then(fn).catch((e) => console.error('Photo bot:', clean(e))));
const timers = new Map();
function settleSoon(tg, user) {
  clearTimeout(timers.get(tg));
  timers.set(tg, setTimeout(() => { timers.delete(tg); queue(() => settle(tg, user)); }, SETTLE_MS));
}
const doneAlbum = new Map(); // album just published: a 5th photo of it is not the start of a new part

// ---------- incoming ----------
const findUser = (tg) => db.one('SELECT id, display_name, username, role FROM users WHERE telegram_id = $1 AND active', [tg]);

const tries = new Map();
async function link(tg, code) {
  const t = tries.get(tg);
  const recent = t && Date.now() - t.at < 3600e3 ? t : { n: 0, at: Date.now() };
  if (recent.n >= 5) return reply(tg, 'Code အကြိမ်များစွာ မှားနေပါတယ်။ ၁ နာရီနေမှ ပြန်စမ်းပါ။');
  tries.set(tg, { ...recent, n: recent.n + 1 });
  const u = await db.tx(async (c) => {
    const row = (await c.query(
      'SELECT id, display_name, username FROM users WHERE telegram_code_hash = $1 AND telegram_code_until > now() AND active FOR UPDATE', [hash(code.toUpperCase())])).rows[0];
    if (!row) return null;
    await c.query('UPDATE users SET telegram_id = NULL WHERE telegram_id = $1', [tg]);
    await c.query('UPDATE users SET telegram_id = $1, telegram_code_hash = NULL, telegram_code_until = NULL WHERE id = $2', [tg, row.id]);
    return row;
  });
  if (!u) return reply(tg, 'Code မှားနေတယ် (သို့) သက်တမ်းကုန်သွားပါပြီ။ Owner ဆီက code အသစ် တောင်းပါ။');
  tries.delete(tg);
  return reply(tg, `${u.display_name || u.username} အနေနဲ့ ချိတ်ပြီးပါပြီ။\n\n${HELP}`);
}

async function onMessage(m) {
  if (!m.from || m.from.is_bot || m.chat.type !== 'private') return;
  const tg = String(m.from.id);
  const text = String(m.text || m.caption || '').replace(/\s+/g, ' ').trim();
  const cmd = m.text ? text.match(/^\/(link|start)\s+([A-Za-z0-9]{10})$/) : null;
  if (cmd) return link(tg, cmd[2]);

  const user = await findUser(tg);
  if (!user) return reply(tg, 'ဒီ bot ကို PM Parts ဝန်ထမ်းတွေပဲ သုံးလို့ရပါတယ်။ Owner ဆီက code တောင်းပြီး ဒီလိုပို့ပါ — /link CODE');
  if (m.text && text.startsWith('/')) {
    if (!/^\/cancel\b/.test(text)) return reply(tg, HELP);
    clearTimeout(timers.get(tg));
    await dropDraft(tg);
    return reply(tg, 'ဖျက်လိုက်ပါပြီ။ အစကနေ ပြန်ပို့နိုင်ပါတယ်။');
  }

  let photo = null;
  if (m.photo && m.photo.length) photo = m.photo[m.photo.length - 1];
  else if (m.document) {
    if (!IMAGE_MIME.includes(m.document.mime_type)) return reply(tg, 'ဒီဖိုင်ကို မဖွင့်နိုင်ပါ။ ပုံ (Photo) အနေနဲ့ ပို့ပါ။');
    photo = m.document;
  }
  if (photo && photo.file_size > MAX_FILE) return reply(tg, 'ပုံက 20 MB ထက် ကြီးနေပါတယ်။ ပုံ (Photo) အနေနဲ့ ပို့ပါ။');
  if (!photo && !m.text) return reply(tg, HELP);
  const model = text.slice(0, 120);
  const album = m.media_group_id || null;
  if (photo && album && doneAlbum.get(tg) === album) return;

  let d = (await getDraft(tg)) || emptyDraft();
  if (photo && d.photos.length && !(album && album === d.album)) {
    // Photos of another part before the last one was finished: finish it first, never mix them.
    if (d.photos.length >= NEED && d.model && !d.ask) { await settle(tg, user); d = (await getDraft(tg)) || emptyDraft(); }
    if (d.photos.length >= NEED || (d.photos.length && d.model && model)) {
      await reply(tg, `အရင်ပို့ထားတဲ့ ${d.model ? `"${d.model}" ` : ''}ပုံ ${d.photos.length} ပုံကို မတင်ရသေးဘဲ ဖျက်လိုက်ပါတယ်။ လိုရင် ပြန်ပို့ပါ။`);
      d = emptyDraft();
    }
  }
  if (photo) { d.photos.push({ id: photo.file_id, m: m.message_id }); d.album = album; }
  if (model) { d.model = model; d.ask = null; }
  await saveDraft(tg, d);
  settleSoon(tg, user);
}

// ---------- deciding which part ----------
async function settle(tg, user) {
  clearTimeout(timers.get(tg));
  const d = await getDraft(tg);
  if (!d || d.ask) return;
  const n = d.photos.length;
  if (!d.model) return reply(tg, `ပုံ ${n} ပုံ ရပါပြီ။ ${n < NEED ? `နောက်ထပ် ${NEED - n} ပုံနဲ့ ` : ''}Model (သို့) Part No. ပို့ပေးပါ။`);
  if (d.model.length < 2) { await saveDraft(tg, { ...d, model: '' }); return reply(tg, 'Model က တိုလွန်းပါတယ်။ Model အပြည့်အစုံ ပို့ပေးပါ။'); }
  if (n < NEED) return reply(tg, `Model — ${d.model}\nပုံ ${n}/${NEED} ရပါပြီ။ နောက်ထပ် ${NEED - n} ပုံ ပို့ပေးပါ။`);

  const exact = await db.many("SELECT id FROM products WHERE lower(part_no) = lower($1) OR lower(name) = lower($1)", [d.model]);
  if (exact.length === 1) return publish(tg, user, d, exact[0].id);

  const { where, params } = partSearch(d.model, '', false);
  const rows = await db.many(`SELECT id, name, part_no, brand, active FROM products ${where} ORDER BY active DESC, sort, name, id LIMIT ${MAX_CHOICES + 1}`, params);
  if (!rows.length) return publish(tg, user, d, null);
  // One part, and its own name says so. A match only in its list of laptop models could be another kind of part: ask.
  const own = `${rows[0].name} ${rows[0].part_no} ${rows[0].brand}`.toLowerCase();
  if (rows.length === 1 && rows[0].active && d.model.toLowerCase().split(' ').every((w) => own.includes(w))) return publish(tg, user, d, rows[0].id);

  const ask = crypto.randomBytes(4).toString('hex');
  await saveDraft(tg, { ...d, ask });
  const buttons = rows.slice(0, MAX_CHOICES).map((p) => [{
    text: [p.name, p.part_no && !p.name.includes(p.part_no) ? p.part_no : '', p.active ? '' : '(hidden)'].filter(Boolean).join(' · ').slice(0, 100),
    callback_data: `p:${ask}:${p.id}`,
  }]);
  buttons.push([{ text: '➕ ဒီထဲမှာ မပါ — အသစ်ဖွင့်မယ်', callback_data: `n:${ask}` }]);
  return reply(tg, `"${d.model}" နဲ့ တူတာတွေ ရှိပါတယ်။ ဘယ်ပစ္စည်းလဲ ရွေးပါ။${rows.length > MAX_CHOICES ? '\nစာရင်းထဲ မပါသေးရင် Model ကို ပိုတိကျအောင် ပြန်ရေးပို့ပါ။' : ''}`, buttons);
}

async function onButton(q) {
  const tg = String(q.from.id);
  const done = (text) => call('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text, show_alert: true } : {}) }).catch(() => {});
  const user = await findUser(tg);
  if (!user) return done('သုံးခွင့် မရှိပါ။');
  const [kind, a, b] = String(q.data || '').split(':');
  const clearButtons = () => q.message && call('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
  if (kind === 'u') {
    const msg = await undo(user, Number(a) || 0);
    await done();
    await clearButtons();
    return reply(tg, msg);
  }
  const d = await getDraft(tg);
  if (!d || !d.ask || d.ask !== a || !['p', 'n'].includes(kind)) { await clearButtons(); return done('ဒီခလုတ်က ဟောင်းသွားပါပြီ။'); }
  await done();
  await clearButtons();
  return publish(tg, user, d, kind === 'p' ? Number(b) || 0 : null);
}

// ---------- publishing ----------
async function download(fileId) {
  const f = await call('getFile', { file_id: fileId });
  const r = await fetch(`${API}/file/bot${token}/${f.file_path}`, { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error('file download ' + r.status);
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MAX_FILE) throw new Error('file too large');
  return buf;
}

// productId null = a model the website does not have: make a hidden part for the owner to complete.
async function publish(tg, user, d, productId) {
  const photos = [...d.photos].sort((x, y) => x.m - y.m).slice(0, NEED);
  const files = [];
  let out;
  try {
    const ready = [];
    for (const p of photos) ready.push(await watermark(await download(p.id)));
    for (const buf of ready) {
      const name = crypto.randomBytes(12).toString('hex') + '.jpg';
      files.push(name);
      await fs.writeFile(path.join(PUBLIC_DIR, name), buf);
    }
    const [image, ...gallery] = files.map((f) => '/uploads/' + f);
    out = await db.tx(async (c) => {
      const p = productId === null
        ? (await c.query(
          `INSERT INTO products (slug, name, category, kind, track_stock, stock_qty, allow_preorder, active, source)
           VALUES ($1,$2,'other','retail',TRUE,0,FALSE,FALSE,'telegram') RETURNING *`, [slugify(d.model), d.model])).rows[0]
        : (await c.query('SELECT * FROM products WHERE id = $1 FOR UPDATE', [productId])).rows[0];
      if (!p) return null;
      await c.query('UPDATE products SET image = $1, gallery = $2, updated_at = now() WHERE id = $3', [image, JSON.stringify(gallery), p.id]);
      const ch = (await c.query(
        'INSERT INTO photo_changes (product_id, user_id, old_image, old_gallery, new_image, new_gallery) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
        [p.id, user.id, p.image, JSON.stringify(p.gallery || []), image, JSON.stringify(gallery)])).rows[0];
      await c.query('DELETE FROM photo_drafts WHERE telegram_id = $1', [tg]);
      return { p, change: ch.id };
    });
    if (!out) throw new Error('part no longer exists');
  } catch (e) {
    await Promise.all(files.map((f) => fs.unlink(path.join(PUBLIC_DIR, f)).catch(() => {})));
    console.error('Photo bot publish failed:', clean(e));
    await saveDraft(tg, { ...d, ask: null });
    return reply(tg, e.tooSmall
      ? 'ပုံက သေးလွန်းလို့ မတင်နိုင်ပါ။ /cancel ပို့ပြီး ပုံကြီးကြီးနဲ့ ပြန်ပို့ပါ။'
      : 'မတင်နိုင်သေးပါ။ Website မှာ ဘာမှ မပြောင်းသေးပါဘူး။ Model ကို ပြန်ရေးပို့ရင် ထပ်စမ်းပေးပါမယ်။ မရရင် /cancel ပို့ပြီး ပုံတွေ ပြန်ပို့ပါ။');
  }

  if (d.album) doneAlbum.set(tg, d.album);
  const { p, change } = out;
  const extra = d.photos.length > NEED ? `\nပထမ ${NEED} ပုံကိုပဲ ယူထားပါတယ်။` : '';
  const undoBtn = [[{ text: '↩️ ပုံဟောင်း ပြန်ထားမယ်', callback_data: `u:${change}` }]];
  if (productId === null) {
    await reply(tg, `🆕 "${p.name}" က website မှာ မရှိသေးလို့ ဖျောက်ထားတဲ့ ပစ္စည်းအသစ် ဖွင့်ပြီး ပုံ ${NEED} ပုံ ထည့်ထားပါတယ်။ Owner က ဈေးထည့်ပြီး ဖွင့်မှ customer မြင်ရပါမယ်။${extra}`);
    const s = await settingsLib.getAll();
    await notifyGroup(s, [`📷 New hidden part from ${user.display_name || user.username}: ${p.name}`, 'Add the category and price, then show it.', `${base()}/admin/products/${p.id}`]);
  } else if (!p.active) {
    await reply(tg, `✅ "${p.name}" မှာ ပုံ ${NEED} ပုံ ထည့်ပြီးပါပြီ။ ဒီပစ္စည်းကို ဖျောက်ထားလို့ customer မမြင်ရသေးပါ။${extra}`, undoBtn);
  } else {
    await reply(tg, `✅ တင်ပြီးပါပြီ — ${p.name}\n${base()}/p/${p.slug}${extra}`, undoBtn);
  }
}

async function undo(user, changeId) {
  return db.tx(async (c) => {
    const ch = (await c.query('SELECT * FROM photo_changes WHERE id = $1 FOR UPDATE', [changeId])).rows[0];
    if (!ch || (ch.user_id !== user.id && user.role !== 'owner')) return 'ဒါကို ပြန်ပြောင်းလို့ မရပါ။';
    if (ch.undone_at) return 'ပုံဟောင်း ပြန်ထားပြီးသားပါ။';
    const r = await c.query(
      'UPDATE products SET image = $1, gallery = $2, updated_at = now() WHERE id = $3 AND image = $4 AND gallery = $5 RETURNING name',
      [ch.old_image, JSON.stringify(ch.old_gallery), ch.product_id, ch.new_image, JSON.stringify(ch.new_gallery)]);
    if (!r.rowCount) return 'ဒီပစ္စည်းရဲ့ ပုံကို နောက်ပိုင်း ထပ်ပြောင်းထားလို့ ပြန်မထားနိုင်ပါ။';
    await c.query('UPDATE photo_changes SET undone_at = now() WHERE id = $1', [ch.id]);
    return `↩️ "${r.rows[0].name}" မှာ အရင်အတိုင်း ပြန်ထားပြီးပါပြီ။`;
  });
}

// ---------- polling ----------
async function handle(u) {
  const fresh = await db.query('INSERT INTO photo_bot_updates (update_id) VALUES ($1) ON CONFLICT DO NOTHING', [u.update_id]);
  if (!fresh.rowCount) return;
  if (u.message) await onMessage(u.message);
  else if (u.callback_query) await onButton(u.callback_query);
}

async function start() {
  let offset = 0;
  for (;;) {
    try {
      const saved = (await settingsLib.getAll()).photo_bot_token || '';
      if (saved !== token) { await chain; token = saved; offset = 0; }
      if (!token) { await sleep(30000); continue; }
      const updates = await call('getUpdates', { offset, timeout: 25, allowed_updates: ['message', 'callback_query'] }, 40000);
      for (const u of updates) {
        await queue(() => handle(u));
        offset = u.update_id + 1;
      }
      if (updates.length) await db.query("DELETE FROM photo_bot_updates WHERE created_at < now() - interval '3 days'");
    } catch (e) {
      console.error('Photo bot:', clean(e));
      await sleep(e.code === 401 || e.code === 404 || e.code === 409 ? 60000 : 5000); // wrong token, or another program uses this bot
    }
  }
}

// One-time code an owner gives to a staff member. Only its hash is stored.
async function newLinkCode(userId) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code = Array.from({ length: 10 }, () => abc[crypto.randomInt(abc.length)]).join('');
  const r = await db.query("UPDATE users SET telegram_code_hash = $1, telegram_code_until = now() + interval '24 hours' WHERE id = $2 AND active", [hash(code), userId]);
  return r.rowCount ? code : null;
}

module.exports = { start, newLinkCode };
