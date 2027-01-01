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
  cpu: 'CPU',
  mainboard: 'Motherboard',
  gpu: 'Graphics Card',
  psu: 'Power Supply (PSU)',
  casing: 'PC Case / Case Fan',
  ups: 'UPS / UPS Battery',
  other: 'Other / Accessories',
};

// Not sold on the website. Admin keeps these names for old records and reports.
const NOT_SOLD = ['ram', 'ssd'];
const SHOP_CATEGORIES = Object.fromEntries(Object.entries(CATEGORIES).filter(([k]) => !NOT_SOLD.includes(k)));

const CONDITIONS = {
  new: 'New',
  original: 'Original (OEM)',
  used: 'Used',
  refurb: 'Refurbished',
};

// Back Office shop codes -> names customers know
const SHOPS = { SC: 'Kengtung WH', KT: 'Kengtung', PL: 'Tachileik Parlyan', SS: 'Tachileik San Sai', TGI: 'Taunggyi', YGN36: 'Yangon PM 36', SKT: 'Yangon Seit Kan Tar' };

const BRANDS = ['Dell', 'HP', 'Lenovo', 'Asus', 'Acer', 'Apple', 'MSI', 'Toshiba', 'Samsung', 'Microsoft', 'Huawei', 'Other'];

const STATUSES = {
  checking: 'Payment pending',
  confirmed: 'Confirmed',
  deposit: 'Deposit received',
  ordered: 'Ordered from supplier',
  arrived: 'Arrived at shop',
  printing: 'Preparing',
  ready: 'Ready (pickup / delivery)',
  shipped: 'Shipped',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const DELIVERY = { pickup: 'Pick up at shop', th: 'Ship to Thailand', mm: 'Ship in Myanmar' };
const PAYMENT = { cash: 'Cash', mmqr: 'MMQR', kbzpay: 'KBZPay', wave: 'Wave Pay', bank: 'Bank transfer', promptpay: 'PromptPay (฿)', internal: 'Internal (inter-shop account)' };
// Customers transfer only to the shop's one MMQR account. The other methods stay for expenses and supplier payments.
const WEB_PAYMENT = ['mmqr', 'cash'];

// Other PM units that buy parts from PM Parts (internal sales at cost + margin)
const INTERNAL_BUYERS = { SC: 'KT WH (SC)', SERVICE: 'Service (repair)', KT: 'PM KT', PL: 'PM Parlyan', SS: 'PM San Sai', TGI: 'PM TGI', YGN36: 'PM 36', SKT: 'PM Seit Kan Tar' };

// The shop keeps its books in Kyat.
function money(n) {
  if (n === null || n === undefined || n === '') return '';
  return Math.round(Number(n)).toLocaleString('en-US') + ' Ks';
}

// Baht equivalent for Thai customers (rate = Kyat per ฿1, from Settings)
function thb(n, rate) {
  if (!(Number(rate) > 0) || n === null || n === undefined) return '';
  return '฿' + Math.ceil(Number(n) / Number(rate)).toLocaleString('en-US');
}

function kyat(n) {
  return Math.round(Number(n)).toLocaleString('en-US') + ' Ks';
}

function orderCode() {
  const d = new Date();
  const ymd = d.toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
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

// Category pictures that are photos instead of the drawings
const CAT_ART = Object.fromEntries(['screen', 'keyboard', 'battery', 'charger', 'ram', 'ssd', 'body', 'fan', 'cpu', 'mainboard'].map((c) => [c, `/static/img/cat/${c}.webp?v=4`]));

// Picture for a part: own upload, else Back Office photo, else the category drawing.
function partImage(p) {
  const cat = CATEGORIES[p.category] ? p.category : 'other';
  return p.image || p.bo_image || CAT_ART[cat] || `/static/img/cat/${cat}.svg`;
}

// Steps an ordinary (in-stock) order can have; pre-orders have their own list in lib/preorder.js
const STOCK_STATUSES = ['checking', 'confirmed', 'printing', 'ready', 'shipped', 'completed', 'cancelled'];

module.exports = { STOCK_STATUSES, SHOPS, INTERNAL_BUYERS, WEB_PAYMENT, partImage, money, thb, baht: money, VOUCHER_SQL, CATEGORIES, NOT_SOLD, SHOP_CATEGORIES, CONDITIONS, BRANDS, STATUSES, DELIVERY, PAYMENT, kyat, orderCode, slugify, unitPrice };
