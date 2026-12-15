-- Laptop parts: part number, brand, which laptop models it fits, condition, warranty
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_category_check;
ALTER TABLE products DROP CONSTRAINT IF EXISTS products_kind_check;
ALTER TABLE products ALTER COLUMN kind SET DEFAULT 'retail';
ALTER TABLE products ADD COLUMN IF NOT EXISTS part_no TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN IF NOT EXISTS brand TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN IF NOT EXISTS compatible TEXT NOT NULL DEFAULT '';   -- laptop models, one per line
ALTER TABLE products ADD COLUMN IF NOT EXISTS condition TEXT NOT NULL DEFAULT 'new';
ALTER TABLE products ADD COLUMN IF NOT EXISTS warranty TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS products_brand_idx ON products (brand, active);
