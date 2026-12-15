-- Costs and the income/expense ledger used by the profit & loss report
ALTER TABLE products ADD COLUMN IF NOT EXISTS cost_price NUMERIC(12, 2);      -- THB cost per unit (owner only)
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS unit_cost NUMERIC(12, 2);    -- cost snapshot at order time

CREATE TABLE IF NOT EXISTS ledger (
  id SERIAL PRIMARY KEY,
  entry_date DATE NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('income', 'expense')),
  category TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
  cost NUMERIC(12, 2) CHECK (cost IS NULL OR cost >= 0),  -- goods cost of an offline sale
  note TEXT NOT NULL DEFAULT '',
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ledger_date_idx ON ledger (entry_date);
