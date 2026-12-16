// Back Office (pmbusiness.cloud) -> PM Parts.
// The VPS exports Back Office items to a JSON file every 5 minutes (deploy/bo_export.py, read-only).
// Here we pick the laptop parts, then copy price, stock per shop and photo. Website text
// (name, part no., compatible models, description) is filled once and then left to Admin.
const fs = require('fs');
const db = require('../db');
const enrich = require('./enrich');
const settingsLib = require('./settings');
const { slugify } = require('./util');

const FILE = process.env.BO_EXPORT || '/bo-sync/items.json';
const BRANDS = ['Dell', 'HP', 'Lenovo', 'Asus', 'Acer', 'Apple', 'MSI', 'Toshiba', 'Samsung', 'Microsoft', 'Huawei'];
const COND = { new: 'new', second: 'used', used: 'used', service: 'original', original: 'original', refurb: 'refurb' };
const SORT = { screen: 10, keyboard: 20, battery: 30, charger: 40, ram: 50, ssd: 60, body: 70, fan: 80, board: 90, other: 100 };

let status = { ok: false, at: null, msg: 'not run yet', exportedAt: null, shown: 0, skipped: 0 };

// Which Back Office items are laptop parts, and in which PM Parts category.
function classify(it) {
  const n = String(it.name || '').toLowerCase();
  const c = it.bo_category_id;
  if (c === 9) return /laptop|so-?dimm|ddr3l/.test(n) && !/desktop/.test(n) ? 'ram' : null;           // RAM
  if (c === 10) {                                                                                       // SSD / HDD
    if (/desktop/.test(n)) return null;
    return /ssd|m\.?2|nvme|ngff|laptop|case/.test(n) ? 'ssd' : null;
  }
  if (c === 22) {                                                                                       // Laptop Battery / Charger
    if (/\bups\b|cr2032|little bee|dp to dp/.test(n)) return null;
    return /battery/.test(n) ? 'battery' : 'charger';
  }
  if (c === 21) {                                                                                       // Cable / Adapter
    if (/fermal to dc|female to dc|laptop power cable/.test(n)) return 'charger';
    if (/hard disk case/.test(n)) return 'ssd';
    return null;
  }
  if (c === 7) {                                                                                        // Accessories
    if (/lcd ?pin|\blcd\b/.test(n)) return 'screen';
    if (/thermal|compound|mx-6/.test(n)) return 'fan';
    if (/m\.?2 case|hdd closure|external case/.test(n)) return 'ssd';
    return null;
  }
  return null;
}

function brandOf(it, e) {
  if (e.brand) return e.brand;
  const s = `${it.brand} ${it.name}`;
  return BRANDS.find((b) => new RegExp(`\\b${b}\\b`, 'i').test(s)) || '';
}

// Back Office photo path -> served path under /bo-img (only these exact files are served; see server.js)
function imgPath(p) {
  if (!p) return null;
  let m = /^\/uploads\/([A-Za-z0-9._-]+\.(?:jpe?g|png|webp))$/i.exec(p);
  if (m) return '/bo-img/uploads/' + m[1];
  m = /^\/static\/img\/items\/([A-Za-z0-9._-]+\.(?:jpe?g|png|webp))$/i.exec(p);
  if (m) return '/bo-img/items/' + m[1];
  return null;
}

async function run() {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  } catch (e) {
    status = { ...status, ok: false, at: new Date(), msg: e.code === 'ENOENT' ? 'No Back Office export file yet' : 'Cannot read export file: ' + e.message };
    return status;
  }
  const s = await settingsLib.getAll();
  const rate = Number(s.mmk_rate) || 0;
  const seen = [];
  let skipped = 0;
  for (const it of data.items || []) {
    const cat = classify(it);
    if (!cat) { skipped++; continue; }
    seen.push(it.id);
    const e = enrich[it.id] || {};
    const thb = it.price_thb > 0 ? it.price_thb : it.price_mmk > 0 && rate > 0 ? Math.round(it.price_mmk / rate) : null;
    const mmk = it.price_mmk > 0 ? it.price_mmk : null;
    const stock = (it.stock || []).map((x) => ({ shop: x.shop, city: x.city, qty: Number(x.qty) || 0 }));
    const qty = stock.reduce((a, x) => a + x.qty, 0);
    const name = e.name || String(it.name).replace(/\s+/g, ' ').trim();
    const brand = brandOf(it, e);
    const cond = COND[String(it.condition || '').toLowerCase()] || 'new';
    const img = imgPath(it.image);
    const cur = await db.one('SELECT id FROM products WHERE bo_item_id = $1', [it.id]);
    if (!cur) {
      await db.query(
        `INSERT INTO products (slug, name, category, kind, brand, condition, part_no, compatible, short_note, description,
           base_price, price_mmk, track_stock, stock_qty, stock_by_shop, allow_preorder, featured, active, sort,
           bo_item_id, bo_name, bo_image, bo_active, bo_synced_at)
         VALUES ($1,$2,$3,'retail',$4,$5,$6,$7,$8,$9,$10,$11,TRUE,$12,$13,FALSE,$14,TRUE,$15,$16,$17,$18,TRUE,now())`,
        [slugify(name), name, cat, brand, cond, e.part_no || '', e.compatible || '', e.short_note || '', e.description || '',
          thb, mmk, qty, JSON.stringify(stock), !!e.featured, SORT[cat] || 100, it.id, it.name, img]
      );
    } else {
      await db.query(
        `UPDATE products SET base_price=$2, price_mmk=$3, stock_qty=$4, stock_by_shop=$5, bo_image=$6, bo_name=$7,
           bo_active=TRUE, bo_synced_at=now(), active = NOT admin_hidden,
           name = CASE WHEN name_locked THEN name ELSE $8 END,
           category = CASE WHEN name_locked THEN category ELSE $9 END,
           brand = CASE WHEN brand = '' THEN $10 ELSE brand END,
           condition = CASE WHEN name_locked THEN condition ELSE $11 END,
           part_no = CASE WHEN part_no = '' THEN $12 ELSE part_no END,
           compatible = CASE WHEN compatible = '' THEN $13 ELSE compatible END,
           short_note = CASE WHEN short_note = '' THEN $14 ELSE short_note END,
           description = CASE WHEN description = '' THEN $15 ELSE description END,
           updated_at = now()
         WHERE bo_item_id = $1`,
        [it.id, thb, mmk, qty, JSON.stringify(stock), img, it.name, name, cat, brand, cond,
          e.part_no || '', e.compatible || '', e.short_note || '', e.description || '']
      );
    }
  }
  // Gone from the Back Office (deleted, inactive or moved out of a parts category): hide.
  await db.query('UPDATE products SET bo_active = FALSE, active = FALSE WHERE bo_item_id IS NOT NULL AND NOT (bo_item_id = ANY($1))', [seen]);
  status = { ok: true, at: new Date(), msg: 'ok', exportedAt: data.exported_at, shown: seen.length, skipped };
  return status;
}

let timer = null;
function start() {
  const tick = () => run().catch((e) => { status = { ...status, ok: false, at: new Date(), msg: e.message }; console.error('BO sync:', e.message); });
  tick();
  timer = setInterval(tick, 5 * 60 * 1000);
  timer.unref();
}

// Only files that a synced product actually uses are served from the Back Office folders.
async function allowedImage(p) {
  const r = await db.one('SELECT 1 FROM products WHERE bo_image = $1 AND active LIMIT 1', [p]);
  return !!r;
}

module.exports = { run, start, getStatus: () => status, classify, allowedImage };
