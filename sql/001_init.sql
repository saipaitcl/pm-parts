-- PM 3D Tachileik shop schema
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'staff' CHECK (role IN ('owner', 'staff')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('gift', 'biz', 'printer', 'filament')),
  kind TEXT NOT NULL DEFAULT 'print' CHECK (kind IN ('print', 'retail', 'quote')),
  short_note TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  base_price NUMERIC(12, 2),            -- THB; NULL = ask for price
  options JSONB NOT NULL DEFAULT '[]',  -- [{"name":"Size","choices":[{"label":"S","add":0}]}]
  allow_text BOOLEAN NOT NULL DEFAULT FALSE,
  text_max INT NOT NULL DEFAULT 20,
  allow_photo BOOLEAN NOT NULL DEFAULT FALSE,
  track_stock BOOLEAN NOT NULL DEFAULT FALSE,
  stock_qty INT NOT NULL DEFAULT 0,
  allow_preorder BOOLEAN NOT NULL DEFAULT TRUE,
  image TEXT,                           -- /uploads/... path
  color TEXT,                           -- swatch colour for filament cards
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort INT NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_cat_idx ON products (category, active, sort);

CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  customer_name TEXT NOT NULL,
  contact TEXT NOT NULL,
  delivery TEXT NOT NULL CHECK (delivery IN ('pickup', 'th', 'mm')),
  address TEXT NOT NULL DEFAULT '',
  payment TEXT NOT NULL CHECK (payment IN ('promptpay', 'kbzpay', 'wave', 'cash')),
  slip TEXT,
  note TEXT NOT NULL DEFAULT '',
  subtotal NUMERIC(12, 2) NOT NULL,
  shipping NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total NUMERIC(12, 2) NOT NULL,
  mmk_rate NUMERIC(12, 4),
  status TEXT NOT NULL DEFAULT 'checking',
  staff_note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders (status, created_at DESC);

CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INT REFERENCES products(id) ON DELETE SET NULL,
  product_name TEXT NOT NULL,
  options_text TEXT NOT NULL DEFAULT '',
  custom_text TEXT NOT NULL DEFAULT '',
  photo TEXT,
  unit_price NUMERIC(12, 2) NOT NULL,
  qty INT NOT NULL CHECK (qty > 0),
  preorder BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS order_events (
  id SERIAL PRIMARY KEY,
  order_id INT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);
