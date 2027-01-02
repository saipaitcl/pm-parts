const db = require('../db');
const { money, DELIVERY, PAYMENT } = require('./util');

// Sends a new-order note to the staff group, if a token and chat id are set in Settings.
async function notifyNewOrder(settings, order, items, baseUrl) {
  const lines = [
    `🆕 PM Parts order ${order.code}`,
    `${order.customer_name} · ${order.contact}`,
    `${DELIVERY[order.delivery]} · ${PAYMENT[order.payment]}`,
    ...items.map((i) => `• ${i.product_name} ×${i.qty}${i.preorder ? ' (pre-order)' : ''}`),
    `Total ${money(order.total)}`,
    ...(order.is_preorder ? [`Pre-order · pay now ${money(order.pay_now)}`] : []),
  ];
  if (baseUrl) lines.push(`${baseUrl}/admin/orders/${order.id}`);
  await send(settings, lines);
}

// After a sale: tell the group which parts have just dropped under their minimum. sold = [{ id, qty }]
async function notifyLowStock(settings, sold, baseUrl) {
  if (!settings.telegram_token || !settings.telegram_chat_id) return;
  try {
    const qty = {};
    sold.forEach((x) => { qty[x.id] = (qty[x.id] || 0) + x.qty; });
    const rows = await db.many('SELECT id, name, stock_qty, min_stock FROM products WHERE id = ANY($1) AND active AND track_stock AND stock_qty < min_stock', [Object.keys(qty).map(Number)]);
    const fresh = rows.filter((p) => p.stock_qty + qty[p.id] >= p.min_stock);
    if (fresh.length) await send(settings, ['📦 Low stock — please restock', ...fresh.map((p) => `• ${p.name} · ${p.stock_qty} left (minimum ${p.min_stock})`), ...(baseUrl ? [`${baseUrl}/admin/reorder`] : [])]);
  } catch (e) { console.error('Low stock alert failed:', e.message); }
}

async function send(settings, lines) {
  const token = settings.telegram_token;
  const chatId = settings.telegram_chat_id;
  if (!token || !chatId) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: lines.join('\n') }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (e) {
    console.error('Telegram notify failed:', e.message);
  }
}

module.exports = { notifyNewOrder, notifyLowStock, send };
