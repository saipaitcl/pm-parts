-- PM Parts as its own shop: books in Kyat, own stock, purchases, internal sales, daily cash book.

-- One-time switch to Kyat. Items imported from the Back Office catalogue keep their name/photo/text;
-- their Back Office shop price becomes the starting selling price (owner can change it);
-- stock starts at 0 because the shops' stock is not Parts stock.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM settings WHERE key = 'currency') THEN
    UPDATE products SET base_price = price_mmk, cost_price = NULL, stock_qty = 0, stock_by_shop = '[]', track_stock = TRUE
     WHERE bo_item_id IS NOT NULL;
    UPDATE products SET base_price = NULL, cost_price = NULL WHERE bo_item_id IS NULL;   -- old ฿ prices
    INSERT INTO settings (key, value) VALUES ('currency', 'MMK');
  END IF;
END $$;

-- Payment methods used by the shop
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_payment_check;
ALTER TABLE orders ADD CONSTRAINT orders_payment_check CHECK (payment IN ('promptpay', 'kbzpay', 'wave', 'cash', 'bank', 'internal', 'mmqr'));
ALTER TABLE orders ADD COLUMN IF NOT EXISTS buyer_shop TEXT;   -- internal sale: SC, KT, PL, SS, TGI, YGN36, SKT, SERVICE
ALTER TABLE ledger ADD COLUMN IF NOT EXISTS method TEXT NOT NULL DEFAULT 'cash';

CREATE TABLE IF NOT EXISTS suppliers (
  id SERIAL PRIMARY KEY,
  name TEXT UNIQUE NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  internal BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO suppliers (name, internal) VALUES ('PM KT WH (SC)', TRUE) ON CONFLICT (name) DO NOTHING;

CREATE SEQUENCE IF NOT EXISTS purchase_seq;
CREATE TABLE IF NOT EXISTS purchases (
  id SERIAL PRIMARY KEY,
  no TEXT UNIQUE NOT NULL,
  supplier_id INT REFERENCES suppliers(id),
  purchase_date DATE NOT NULL,
  total NUMERIC(14, 2) NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS purchase_lines (
  id SERIAL PRIMARY KEY,
  purchase_id INT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  product_id INT REFERENCES products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  qty INT NOT NULL CHECK (qty > 0),
  unit_cost NUMERIC(14, 2) NOT NULL CHECK (unit_cost >= 0)
);
CREATE TABLE IF NOT EXISTS purchase_payments (
  id SERIAL PRIMARY KEY,
  purchase_id INT NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  pay_date DATE NOT NULL,
  amount NUMERIC(14, 2) NOT NULL CHECK (amount > 0),
  method TEXT NOT NULL DEFAULT 'cash',
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every stock change that is not a sale: purchase, count correction, damage
CREATE TABLE IF NOT EXISTS stock_moves (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  delta INT NOT NULL,
  reason TEXT NOT NULL,               -- purchase | adjust | damage
  ref TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Daily cash count (5 pm)
CREATE TABLE IF NOT EXISTS cashbook (
  day DATE PRIMARY KEY,
  counted NUMERIC(14, 2) NOT NULL,
  expected NUMERIC(14, 2) NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
