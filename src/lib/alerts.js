// Morning summary of website orders that still need work: slips to check, late pre-orders, refunds due.
// The staff group gets all of it (order-alert bot). Linked owners also get the refunds (photo bot).
// Reads orders only, never changes them. Nothing waiting = no message.
const db = require('../db');
const settingsLib = require('./settings');
const { money } = require('./util');
const { WAITING } = require('./preorder');
const { post } = require('./telegram');

const FROM_HOUR = 9;    // Myanmar time
const UNTIL_HOUR = 18;  // after a restart or a failed send: still try until this hour
const MAX_LINES = 10;   // per section; Telegram cuts messages at 4096 characters
const RETRY_MS = 15 * 60 * 1000;
const TZ = 'Asia/Yangon';
const base = () => (process.env.BASE_URL || '').replace(/\/+$/, '');

const SLIPS = `SELECT code, customer_name, total, pay_now, is_preorder,
    ($1::date - (created_at AT TIME ZONE '${TZ}')::date) AS days
  FROM orders WHERE status = 'checking' AND slip IS NOT NULL AND slip <> '' ORDER BY created_at, id`;
const LATE = `SELECT code, customer_name, ($1::date - due_date) AS days
  FROM orders WHERE is_preorder AND status = ANY($2) AND due_date < $1::date ORDER BY due_date, id`;
// Same rule as preorder.money().refundDue. Only pre-orders have payment records.
const REFUNDS = `SELECT * FROM (
    SELECT o.id, o.code, o.customer_name,
      COALESCE((SELECT sum(CASE WHEN x.kind = 'refund' THEN -x.amount ELSE x.amount END) FROM order_payments x WHERE x.order_id = o.id), 0) - o.deposit_kept AS due
    FROM orders o WHERE o.is_preorder AND o.status = 'cancelled') r
  WHERE due > 0 ORDER BY id`;

const who = (o) => `${o.code} · ${String(o.customer_name).replace(/\s+/g, ' ').trim().slice(0, 40)}`;

function section(title, rows, line, link) {
  if (!rows.length) return [];
  return ['', `${title} — ${rows.length} ခု`, ...rows.slice(0, MAX_LINES).map((o) => '• ' + line(o)),
    ...(rows.length > MAX_LINES ? [`… နောက်ထပ် ${rows.length - MAX_LINES} ခု`] : []),
    ...(base() ? [`${base()}/admin/orders?${link}`] : [])];
}

async function build(day) {
  const [slips, late, refunds] = [await db.many(SLIPS, [day]), await db.many(LATE, [day, WAITING]), await db.many(REFUNDS)];
  const refundPart = section('💸 ငွေပြန်အမ်းဖို့ ကျန်', refunds, (o) => `${who(o)} · ${money(o.due)}`, 'view=refund');
  const all = [
    ...section('🧾 Slip စစ်ဖို့ ကျန်', slips, (o) => `${who(o)} · ${money(o.is_preorder ? o.pay_now : o.total)}${o.days > 0 ? ` · ${o.days} ရက် ရှိပြီ` : ''}`, 'status=checking'),
    ...section('⏰ Pre-order ရက်ကျော်', late, (o) => `${who(o)} · ${o.days} ရက် ကျော်နေပြီ`, 'view=late'),
    ...refundPart,
  ];
  return {
    group: all.length ? ['☀️ PM Parts — ဒီနေ့ လုပ်ဖို့ ကျန်တာတွေ', ...all].join('\n') : '',
    owner: refundPart.length ? ['PM Parts — owner အတွက်', ...refundPart].join('\n') : '',
  };
}

function clock(now) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(now));
  return { day: now.toLocaleDateString('en-CA', { timeZone: TZ }), hour };
}

const retryAt = new Map(); // target -> time of the next try after a failed send
async function run(now = new Date()) {
  const { day, hour } = clock(now);
  if (hour < FROM_HOUR || hour >= UNTIL_HOUR) return;
  const s = await settingsLib.getAll();
  const targets = [];
  if (s.telegram_token && s.telegram_chat_id) targets.push({ key: 'group', token: s.telegram_token, chat: s.telegram_chat_id });
  if (s.photo_bot_token) {
    const owners = await db.many("SELECT id, telegram_id FROM users WHERE role = 'owner' AND active AND telegram_id IS NOT NULL ORDER BY id");
    owners.forEach((u) => targets.push({ key: 'owner:' + u.id, token: s.photo_bot_token, chat: u.telegram_id }));
  }
  const done = new Set((await db.many('SELECT target FROM daily_alerts WHERE day = $1', [day])).map((r) => r.target));
  const open = targets.filter((t) => !done.has(t.key) && !(retryAt.get(t.key) > now.getTime()));
  if (!open.length) return;
  const text = await build(day);
  for (const t of open) {
    const msg = t.key === 'group' ? text.group : text.owner;
    if (msg && !(await post(t.token, t.chat, msg))) { retryAt.set(t.key, now.getTime() + RETRY_MS); continue; }
    retryAt.delete(t.key);
    await db.query('INSERT INTO daily_alerts (day, target) VALUES ($1, $2) ON CONFLICT DO NOTHING', [day, t.key]);
  }
}

let busy = false;
function start() {
  const tick = async () => {
    if (busy) return;
    busy = true;
    try { await run(); } catch (e) { console.error('Morning summary failed:', e.message); } finally { busy = false; }
  };
  tick();
  setInterval(tick, 60 * 1000).unref();
}

module.exports = { start, run };
