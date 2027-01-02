const db = require('../db');

// Every setting the admin can edit, with its default and a label for the form.
const FIELDS = [
  { key: 'shop_phone', label: 'Shop phone', def: '' },
  { key: 'shop_address', label: 'Shop address', def: 'Tachileik' },
  { key: 'shop_hours', label: 'Opening hours', def: '' },
  { key: 'contact_links', label: 'Facebook / LINE / Telegram links (one per line)', def: '', textarea: true },
  { key: 'mmqr_name', label: 'MMQR account name (customers check this before paying)', def: 'PM Computer' },
  { key: 'mmqr_qr', label: 'MMQR image (the only QR customers pay to)', def: '', image: true },
  { key: 'ship_th', label: 'Shipping to Thailand (Ks)', def: '0', number: true },
  { key: 'ship_mm', label: 'Shipping in Myanmar (Ks)', def: '0', number: true },
  { key: 'mmk_rate', label: '฿1 = Ks (to show approximate ฿ prices)', def: '0', number: true },
  { key: 'production_days', label: 'Delivery time (e.g. 2–3 days)', def: '' },
  { key: 'preorder_pct', label: 'Pre-order deposit (%)', def: '40', number: true },
  { key: 'preorder_days', label: 'Pre-order — latest arrival (days after deposit)', def: '14', number: true },
  { key: 'internal_margin', label: 'Internal price — margin % on cost (sales to SC / Service / shops)', def: '', number: true },
  { key: 'summary_key', label: 'Back Office summary key (for the Back Office link)', def: '', secret: true },
  { key: 'telegram_token', label: 'Telegram bot token (order alerts)', def: '', secret: true },
  { key: 'telegram_chat_id', label: 'Telegram chat ID (staff group)', def: '' },
  { key: 'photo_bot_token', label: 'Photo bot token (staff send part photos; use a separate bot)', def: '', secret: true },
];

async function getAll() {
  const rows = await db.many('SELECT key, value FROM settings');
  const out = {};
  for (const f of FIELDS) out[f.key] = f.def;
  for (const r of rows) out[r.key] = r.value;
  return out;
}

async function setMany(values) {
  for (const [key, value] of Object.entries(values)) {
    await db.query(
      'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
      [key, String(value ?? '')]
    );
  }
}

module.exports = { FIELDS, getAll, setMany };
