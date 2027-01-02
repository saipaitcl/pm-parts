-- Telegram bot that staff use to put part photos on the website (src/lib/photobot.js)
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_id BIGINT UNIQUE;          -- linked Telegram account
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_code_hash TEXT;            -- one-time link code, hashed
ALTER TABLE users ADD COLUMN IF NOT EXISTS telegram_code_until TIMESTAMPTZ;

-- What one staff member has sent so far: a model and photos, until there is enough to publish
CREATE TABLE IF NOT EXISTS photo_drafts (
  telegram_id BIGINT PRIMARY KEY,
  model TEXT NOT NULL DEFAULT '',
  photos JSONB NOT NULL DEFAULT '[]',   -- [{"id": Telegram file id, "m": message id}]
  album TEXT,                           -- media group of the last photo
  ask TEXT,                             -- set while the bot waits for a button press
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Every change made by the bot, with the photos it replaced (used by Undo)
CREATE TABLE IF NOT EXISTS photo_changes (
  id SERIAL PRIMARY KEY,
  product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  user_id INT REFERENCES users(id) ON DELETE SET NULL,
  old_image TEXT,
  old_gallery JSONB NOT NULL DEFAULT '[]',
  new_image TEXT NOT NULL,
  new_gallery JSONB NOT NULL DEFAULT '[]',
  undone_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Telegram may deliver an update twice after a restart
CREATE TABLE IF NOT EXISTS photo_bot_updates (
  update_id BIGINT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
