// Parts that have fallen below their minimum stock, and what is already on order for them.
const ON_ORDER = '(SELECT COALESCE(sum(r.qty - r.received), 0)::int FROM reorders r WHERE r.product_id = p.id AND NOT r.closed)';

// Low = shelf + on order is under the minimum. `need` brings it back up to the minimum.
// `c` is the db helper's pool or a transaction client.
async function low(c) {
  return (await c.query(
    `SELECT * FROM (
       SELECT p.id, p.name, p.part_no, p.category, p.stock_qty, p.min_stock, p.cost_price, ${ON_ORDER} AS on_order,
              p.min_stock - p.stock_qty - ${ON_ORDER} AS need,
              (SELECT s.name FROM purchase_lines l JOIN purchases x ON x.id = l.purchase_id JOIN suppliers s ON s.id = x.supplier_id
                WHERE l.product_id = p.id ORDER BY x.purchase_date DESC, x.id DESC LIMIT 1) AS last_supplier
         FROM products p WHERE p.active AND p.track_stock AND p.min_stock > 0) t
      WHERE need > 0 ORDER BY (stock_qty > 0) DESC, category, name`)).rows;
}

// Goods came in: count them against open orders, oldest first.
async function receive(c, productId, qty) {
  const rows = (await c.query('SELECT id, qty - received AS open FROM reorders WHERE product_id = $1 AND NOT closed ORDER BY id FOR UPDATE', [productId])).rows;
  for (const r of rows) {
    if (qty <= 0) break;
    const n = Math.min(qty, r.open);
    await c.query('UPDATE reorders SET received = received + $1, closed = (received + $1 >= qty) WHERE id = $2', [n, r.id]);
    qty -= n;
  }
}

module.exports = { low, receive };
