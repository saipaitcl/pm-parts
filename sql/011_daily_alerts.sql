-- Morning order summary on Telegram (src/lib/alerts.js): who already got the one of that day
CREATE TABLE IF NOT EXISTS daily_alerts (
  day DATE NOT NULL,
  target TEXT NOT NULL,                 -- group | owner:<user id>
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (day, target)
);
