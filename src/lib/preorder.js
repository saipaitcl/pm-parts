// Pre-order rules in one place: deposit, deadline, terms text, refunds and setting stock aside.

const SOURCES = { th: 'Thailand', cn: 'China' };
const CANCEL_REASONS = {
  late: 'Did not arrive in time — full refund',
  shop: 'Shop could not supply — full refund',
  customer: 'Customer cancelled — deposit not refunded',
};
// Order of the steps a pre-order goes through. It counts as a sale only from "ready" on.
const STEPS = ['checking', 'deposit', 'ordered', 'arrived', 'ready', 'shipped', 'completed'];
const WAITING = ['deposit', 'ordered']; // paid, part not here yet

const n = (v) => Number(v || 0);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Yangon' });

function rules(settings) {
  const pct = n(settings.preorder_pct), days = Math.round(n(settings.preorder_days));
  return { pct: pct > 0 && pct <= 100 ? pct : 40, days: days > 0 ? days : 14 };
}

// Sold as pre-order right now: none left, and the shop takes orders for it.
function isPreorder(p) { return p.track_stock && p.stock_qty <= 0 && p.allow_preorder; }

function terms({ pct, days }) {
  return [
    { my: `Pre-order ပစ္စည်းများကို ထိုင်း (သို့) တရုတ်မှ မှာယူပေးပါသည်။ ပစ္စည်းတန်ဖိုး၏ ${pct}% ကို စရံငွေအဖြစ် ကြိုတင်ပေးချေရပါမည်။`,
      en: `Pre-order items are ordered from Thailand or China. A deposit of ${pct}% of the item price is paid in advance.` },
    { my: 'ကျန်ငွေနှင့် ပို့ခကို ပစ္စည်းရောက်ပြီးနောက် ပစ္စည်းမယူမီ (သို့) မပို့မီ ပေးချေရပါမည်။',
      en: 'The balance and any shipping fee are paid after the item arrives, before pickup or delivery.' },
    { my: `စရံငွေ လက်ခံအတည်ပြုသည့်နေ့မှစ၍ ၁ ပတ်မှ ၂ ပတ်ခန့် ကြာမြင့်နိုင်ပါသည် (အများဆုံး ${days} ရက်)။`,
      en: `Arrival takes about 1 to 2 weeks from the day we confirm your deposit (${days} days at most).` },
    { my: `${days} ရက်ထက် ကျော်လွန်ပါက order ကို ပယ်ဖျက်ပြီး ပေးချေထားသောငွေ အပြည့်အဝ ပြန်အမ်းပေးပါမည်။`,
      en: `If the item has not arrived after ${days} days, the order is cancelled and you get a full refund.` },
    { my: 'Customer ဘက်မှ order ပယ်ဖျက်ပါက စရံငွေ ပြန်မအမ်းပါ။',
      en: 'If the customer cancels the order, the deposit is not refunded.' },
    { my: 'Pre-order မှာယူခြင်းသည် အထက်ပါ စည်းမျဉ်းများကို လိုက်နာရန် သဘောတူပြီး ဖြစ်ပါသည်။',
      en: 'By placing a pre-order, you agree to follow these terms.' },
    { my: 'အငြင်းပွားမှု ရှိပါက PM ၏ ဆုံးဖြတ်ချက်သာ အတည်ဖြစ်ပါသည်။',
      en: "If there is a dispute, PM's decision is final." },
  ];
}
const termsText = (r) => terms(r).map((t, i) => `${i + 1}. ${t.my}\n   ${t.en}`).join('\n');

// Money position of one pre-order. `pays` = its order_payments rows.
function money(o, pays) {
  const sum = (k) => pays.filter((p) => p.kind === k).reduce((a, p) => a + n(p.amount), 0);
  const paid = sum('payment'), refunded = sum('refund');
  const cancelled = o.status === 'cancelled';
  return {
    paid, refunded,
    balance: cancelled ? 0 : Math.max(0, n(o.total) - paid),
    dueNow: cancelled ? 0 : Math.max(0, n(o.pay_now) - paid),
    refundDue: cancelled ? Math.max(0, paid - refunded - n(o.deposit_kept)) : 0,
  };
}

function isLate(o) { return Boolean(o.is_preorder && WAITING.includes(o.status) && o.due_date && today() > o.due_date); }

// Set stock aside for one pre-order item. False when there is not enough stock.
async function allocate(c, item) {
  const p = (await c.query('SELECT id, track_stock, cost_price FROM products WHERE id = $1 FOR UPDATE', [item.product_id])).rows[0];
  if (p && p.track_stock) {
    const r = await c.query('UPDATE products SET stock_qty = stock_qty - $1 WHERE id = $2 AND stock_qty >= $1', [item.qty, p.id]);
    if (!r.rowCount) return false;
  }
  await c.query('UPDATE order_items SET allocated = TRUE, unit_cost = COALESCE($1, unit_cost) WHERE id = $2', [p ? p.cost_price : null, item.id]);
  return true;
}

// New stock of a part came in: give it to customers who already paid a deposit, oldest first. Returns how many were used.
async function allocateWaiting(c, productId, ref, userId) {
  const items = (await c.query(
    `SELECT i.*, o.status FROM order_items i JOIN orders o ON o.id = i.order_id
      WHERE i.product_id = $1 AND i.preorder AND NOT i.allocated AND o.is_preorder AND o.status = ANY($2)
      ORDER BY o.due_date, o.id FOR UPDATE OF o`, [productId, WAITING])).rows;
  let used = 0;
  for (const i of items) {
    if (!(await allocate(c, i))) break;
    used += i.qty;
    await c.query('INSERT INTO order_events (order_id, status, note, user_id) VALUES ($1,$2,$3,$4)',
      [i.order_id, i.status, `${i.product_name} ×${i.qty} set aside from ${ref}`, userId]);
  }
  return used;
}

module.exports = { SOURCES, CANCEL_REASONS, STEPS, WAITING, rules, isPreorder, terms, termsText, money, isLate, allocate, allocateWaiting, today };
