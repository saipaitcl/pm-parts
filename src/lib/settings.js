const db = require('../db');

// Every setting the admin can edit, with its default and a label for the form.
const FIELDS = [
  { key: 'shop_phone', label: 'Shop phone', def: '' },
  { key: 'shop_address', label: 'Shop address', def: 'Tachileik' },
  { key: 'shop_hours', label: 'Opening hours', def: '' },
  { key: 'contact_links', label: 'Facebook / LINE / Telegram links (one per line)', def: '', textarea: true },
  { key: 'kbzpay_info', label: 'KBZPay name / number', def: '' },
  { key: 'wave_info', label: 'Wave Pay name / number', def: '' },
  { key: 'bank_info', label: 'Bank account (name / bank / number)', def: '' },
  { key: 'promptpay_name', label: 'PromptPay name / number (Thai customers)', def: '' },
  { key: 'promptpay_qr', label: 'PromptPay QR image', def: '', image: true },
  { key: 'ship_th', label: 'Shipping to Thailand (Ks)', def: '0', number: true },
  { key: 'ship_mm', label: 'Shipping in Myanmar (Ks)', def: '0', number: true },
  { key: 'mmk_rate', label: '฿1 = Ks (to show ฿ prices for PromptPay)', def: '0', number: true },
  { key: 'production_days', label: 'Delivery time (e.g. 2–3 days)', def: '' },
  { key: 'internal_margin', label: 'Internal price — margin % on cost (sales to SC / Service / shops)', def: '', number: true },
  { key: 'summary_key', label: 'Back Office summary key (for the Back Office link)', def: '', secret: true },
  { key: 'telegram_token', label: 'Telegram bot token (order alerts)', def: '', secret: true },
  { key: 'telegram_chat_id', label: 'Telegram chat ID (staff group)', def: '' },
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
