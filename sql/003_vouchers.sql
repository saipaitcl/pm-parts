-- Sales vouchers: a number on every order, counter sales entered by staff, discounts
CREATE SEQUENCE IF NOT EXISTS voucher_seq;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS voucher_no TEXT UNIQUE;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'web';   -- web | shop
ALTER TABLE orders ADD COLUMN IF NOT EXISTS discount NUMERIC(12, 2) NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS created_by INT REFERENCES users(id) ON DELETE SET NULL;

-- Number any orders made before vouchers existed, oldest first.
DO $$
DECLARE r RECORD;
BEGIN
  FOR r IN SELECT id, created_at FROM orders WHERE voucher_no IS NULL ORDER BY id LOOP
    UPDATE orders
       SET voucher_no = 'V' || to_char(r.created_at AT TIME ZONE 'Asia/Yangon', 'YYMM') || '-' || lpad(nextval('voucher_seq')::text, 4, '0')
     WHERE id = r.id;
  END LOOP;
END $$;
