const { money, DELIVERY, PAYMENT } = require('./util');

// Sends a new-order note to the staff group, if a token and chat id are set in Settings.
async function notifyNewOrder(settings, order, items, baseUrl) {
  const token = settings.telegram_token;
  const chatId = settings.telegram_chat_id;
  if (!token || !chatId) return;
  const lines = [
    `🆕 PM Parts order ${order.code}`,
    `${order.customer_name} · ${order.contact}`,
    `${DELIVERY[order.delivery]} · ${PAYMENT[order.payment]}`,
    ...items.map((i) => `• ${i.product_name} ×${i.qty}${i.preorder ? ' (pre-order)' : ''}`),
    `Total ${money(order.total)}`,
    ...(order.is_preorder ? [`Pre-order · pay now ${money(order.pay_now)}`] : []),
  ];
  if (baseUrl) lines.push(`${baseUrl}/admin/orders/${order.id}`);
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

module.exports = { notifyNewOrder };
