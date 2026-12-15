-- Link to the Back Office (pmbusiness.cloud). Prices, stock and photos come from there; web-only text stays here.
ALTER TABLE products ADD COLUMN IF NOT EXISTS bo_item_id INT UNIQUE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS bo_name TEXT NOT NULL DEFAULT '';
ALTER TABLE products ADD COLUMN IF NOT EXISTS bo_image TEXT;                       -- /bo-img/... (Back Office photo)
ALTER TABLE products ADD COLUMN IF NOT EXISTS bo_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE products ADD COLUMN IF NOT EXISTS bo_synced_at TIMESTAMPTZ;
ALTER TABLE products ADD COLUMN IF NOT EXISTS price_mmk NUMERIC(14, 2);             -- Kyat price from Back Office
ALTER TABLE products ADD COLUMN IF NOT EXISTS stock_by_shop JSONB NOT NULL DEFAULT '[]';
ALTER TABLE products ADD COLUMN IF NOT EXISTS name_locked BOOLEAN NOT NULL DEFAULT FALSE; -- admin edited name/category: sync keeps them
ALTER TABLE products ADD COLUMN IF NOT EXISTS admin_hidden BOOLEAN NOT NULL DEFAULT FALSE;
