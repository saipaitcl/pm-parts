const db = require('../db');

// Every setting the admin can edit, with its default and a label for the form.
const FIELDS = [
  { key: 'shop_phone', label: 'ဆိုင်ဖုန်း', def: '' },
  { key: 'shop_address', label: 'ဆိုင်လိပ်စာ', def: 'Tachileik' },
  { key: 'shop_hours', label: 'ဖွင့်ချိန်', def: '' },
  { key: 'contact_links', label: 'Facebook / LINE / Telegram link များ (တစ်ကြောင်းတစ်ခု)', def: '', textarea: true },
  { key: 'promptpay_name', label: 'PromptPay အမည် / နံပါတ်', def: '' },
  { key: 'promptpay_qr', label: 'PromptPay QR ပုံ', def: '', image: true },
  { key: 'kbzpay_info', label: 'KBZPay အမည် / နံပါတ်', def: '' },
  { key: 'wave_info', label: 'Wave Pay အမည် / နံပါတ်', def: '' },
  { key: 'ship_th', label: 'ထိုင်းဘက် ပို့ခ (฿)', def: '0', number: true },
  { key: 'ship_mm', label: 'မြန်မာဘက် ပို့ခ (฿)', def: '0', number: true },
  { key: 'mmk_rate', label: '฿1 = ကျပ် (ငွေလဲနှုန်း)', def: '0', number: true },
  { key: 'production_days', label: 'ထုတ်ချိန် (ဥပမာ · ၂–၃ ရက်)', def: '' },
  { key: 'telegram_token', label: 'Telegram bot token (order အကြောင်းကြားရန်)', def: '', secret: true },
  { key: 'telegram_chat_id', label: 'Telegram chat ID (ဝန်ထမ်း group)', def: '' },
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
