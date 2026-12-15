const crypto = require('crypto');

const CATEGORIES = {
  screen: 'Screen / LCD',
  keyboard: 'Keyboard',
  battery: 'Battery',
  charger: 'Adapter / Charger',
  ram: 'RAM',
  ssd: 'SSD / HDD',
  body: 'Hinge / Case / Body',
  fan: 'Fan / Cooling',
  board: 'Board / Chip / Port',
  other: 'Other / Accessories',
};

const CONDITIONS = {
  new: 'New',
  original: 'Original (OEM)',
  used: 'Used / ဖြုတ်',
  refurb: 'Refurbished',
};

// Back Office shop codes -> names customers know
const SHOPS = { SC: 'Kengtung WH', KT: 'Kengtung', PL: 'Tachileik Parlyan', SS: 'Tachileik San Sai', TGI: 'Taunggyi', YGN36: 'Yangon PM 36', SKT: 'Yangon Seit Kan Tar' };

const BRANDS = ['Dell', 'HP', 'Lenovo', 'Asus', 'Acer', 'Apple', 'MSI', 'Toshiba', 'Samsung', 'Microsoft', 'Huawei', 'Other'];

const STATUSES = {
  checking: 'ငွေစစ်ဆဲ',
  confirmed: 'အတည်ပြုပြီး',
  printing: 'ပစ္စည်း ပြင်ဆင်နေ',
  ready: 'အဆင်သင့် (လာယူ/ပို့ရန်)',
  shipped: 'ပို့ပြီး',
  completed: 'ပြီးဆုံး',
  cancelled: 'ပယ်ဖျက်',
};

const DELIVERY = { pickup: 'ဆိုင်မှာ လာယူ', th: 'ထိုင်းဘက် ပို့', mm: 'မြန်မာဘက် ပို့' };
const PAYMENT = { promptpay: 'PromptPay', kbzpay: 'KBZPay', wave: 'Wave Pay', cash: 'ဆိုင်မှာ ငွေသား' };

function baht(n) {
  if (n === null || n === undefined || n === '') return '';
  return '฿' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function kyat(n) {
  return Math.round(Number(n)).toLocaleString('en-US') + ' ကျပ်';
}

function orderCode() {
  const d = new Date();
  const ymd = d.toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `PMP-${ymd}-${rand}`;
}

function slugify(s) {
  const base = String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return (base || 'item') + '-' + crypto.randomBytes(2).toString('hex');
}

// Price of one unit for the chosen option indexes. Never trusts client totals.
function unitPrice(product, choiceIdx) {
  if (product.base_price === null) return null;
  let p = Number(product.base_price);
  const labels = [];
  (product.options || []).forEach((group, gi) => {
    const ci = Number.isInteger(choiceIdx[gi]) ? choiceIdx[gi] : 0;
    const choice = group.choices[ci] || group.choices[0];
    if (!choice) return;
    p += Number(choice.add || 0);
    labels.push(`${group.name}: ${choice.label}`);
  });
  return { price: p, label: labels.join(' · ') };
}

// SQL expression for the next voucher number, e.g. V2612-0007 (year-month in Myanmar time + running number).
const VOUCHER_SQL = "'V' || to_char(now() AT TIME ZONE 'Asia/Yangon', 'YYMM') || '-' || lpad(nextval('voucher_seq')::text, 4, '0')";

// Picture for a part: own upload, else Back Office photo, else the category drawing.
function partImage(p) {
  return p.image || p.bo_image || `/static/img/cat/${CATEGORIES[p.category] ? p.category : 'other'}.svg`;
}

// Kyat price to show: Back Office kyat price, else baht x rate.
function kyatPrice(p, rate) {
  if (p.price_mmk !== null && p.price_mmk !== undefined && Number(p.price_mmk) > 0) return Number(p.price_mmk);
  if (p.base_price !== null && p.base_price !== undefined && Number(rate) > 0) return Number(p.base_price) * Number(rate);
  return null;
}

module.exports = { SHOPS, partImage, kyatPrice, VOUCHER_SQL, CATEGORIES, CONDITIONS, BRANDS, STATUSES, DELIVERY, PAYMENT, baht, kyat, orderCode, slugify, unitPrice };
