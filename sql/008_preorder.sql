-- Pre-orders: part ordered from Thailand / China after a deposit; money in and out per order; refund rules.
ALTER TABLE products ADD COLUMN IF NOT EXISTS preorder_source TEXT NOT NULL DEFAULT '';      -- '' | th | cn

ALTER TABLE orders ADD COLUMN IF NOT EXISTS is_preorder BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS deposit NUMERIC(12, 2) NOT NULL DEFAULT 0;       -- deposit on the pre-order items only
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pay_now NUMERIC(12, 2) NOT NULL DEFAULT 0;       -- deposit + in-stock items
ALTER TABLE orders ADD COLUMN IF NOT EXISTS deposit_pct NUMERIC(5, 2);                       -- terms the customer agreed to
ALTER TABLE orders ADD COLUMN IF NOT EXISTS max_days INT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS terms_text TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS due_date DATE;                                   -- last day to arrive, set when the deposit is confirmed
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cancel_reason TEXT;                              -- late | customer | shop
ALTER TABLE orders ADD COLUMN IF NOT EXISTS deposit_kept NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS public_note TEXT NOT NULL DEFAULT '';            -- shown to the customer when tracking

ALTER TABLE order_items ADD COLUMN IF NOT EXISTS allocated BOOLEAN NOT NULL DEFAULT FALSE;   -- pre-order item set aside from stock

CREATE TABLE IF NOT EXISTS order_payments (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('payment', 'refund')),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL,
  pay_date DATE NOT NULL,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_payments_order_idx ON order_payments (order_id);
CREATE INDEX IF NOT EXISTS order_payments_date_idx ON order_payments (pay_date);
