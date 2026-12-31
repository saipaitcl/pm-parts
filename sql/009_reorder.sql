-- Minimum stock per part (0 = do not restock) and restock orders placed with a supplier.
ALTER TABLE products ADD COLUMN IF NOT EXISTS min_stock INT NOT NULL DEFAULT 2;

CREATE SEQUENCE IF NOT EXISTS reorder_seq;
CREATE TABLE IF NOT EXISTS reorders (
  id SERIAL PRIMARY KEY,
  no TEXT NOT NULL,                                    -- one number per order; several lines share it
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  supplier_id INT REFERENCES suppliers(id) ON DELETE SET NULL,
  qty INT NOT NULL CHECK (qty > 0),
  received INT NOT NULL DEFAULT 0,
  closed BOOLEAN NOT NULL DEFAULT FALSE,               -- all received, or the rest cancelled
  order_date DATE NOT NULL,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reorders_open_idx ON reorders (product_id) WHERE NOT closed;
CREATE INDEX IF NOT EXISTS reorders_no_idx ON reorders (no);
