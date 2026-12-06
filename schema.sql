-- Lamsa Studio database schema (Cloudflare D1)
-- Paste this whole file into the D1 Console and run it once.

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  phone TEXT,
  pass_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  credits INTEGER NOT NULL DEFAULT 0,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS generations (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  style TEXT,
  input_key TEXT,
  output_key TEXT,
  prompt TEXT,
  status TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_generations_user ON generations(user_id, created_at);

CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  pack TEXT NOT NULL,
  amount_dzd INTEGER NOT NULL,
  credits INTEGER NOT NULL,
  method TEXT NOT NULL,
  receipt_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status, created_at);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);

-- Migration: image size choice (run once on existing databases; fails if the column already exists)
ALTER TABLE generations ADD COLUMN size TEXT;

-- Migration 2026-11-18: versions, retries, edits, cutouts, brand kit, saved settings
ALTER TABLE generations ADD COLUMN batch_id TEXT;
ALTER TABLE generations ADD COLUMN parent_id TEXT;
ALTER TABLE generations ADD COLUMN kind TEXT;
ALTER TABLE generations ADD COLUMN free_retry INTEGER NOT NULL DEFAULT 0;
ALTER TABLE generations ADD COLUMN source_key TEXT;
ALTER TABLE generations ADD COLUMN logo_key TEXT;
CREATE INDEX IF NOT EXISTS idx_generations_retry ON generations(user_id, free_retry, created_at);
CREATE TABLE IF NOT EXISTS brand_kits (
  user_id INTEGER PRIMARY KEY REFERENCES users(id),
  shop_name TEXT, colors TEXT, logo_key TEXT, updated_at INTEGER
);
CREATE TABLE IF NOT EXISTS presets (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL, data TEXT NOT NULL, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_presets_user ON presets(user_id);

-- Migration 2026-11-18: Chargily online payments
ALTER TABLE payments ADD COLUMN checkout_id TEXT;
CREATE INDEX IF NOT EXISTS idx_payments_checkout ON payments(checkout_id);

-- Migration 2026-12-02: free credits are limited per IP address (fixes fake-signup abuse)
CREATE TABLE IF NOT EXISTS signup_ips (
  ip TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_signup_ips ON signup_ips(ip, created_at);
CREATE INDEX IF NOT EXISTS idx_generations_status ON generations(status, created_at);

-- Migration 2026-12-02: onboarding choice ('business' or 'personal'). Empty until the customer chooses.
ALTER TABLE users ADD COLUMN account_type TEXT;

-- Migration 2026-12-02: error log (image service, payments) and admin action log, shown on the admin page
CREATE TABLE IF NOT EXISTS app_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  kind TEXT NOT NULL,
  status INTEGER,
  detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_app_errors_time ON app_errors(created_at);
CREATE TABLE IF NOT EXISTS admin_actions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  admin_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  target_user INTEGER,
  detail TEXT
);

-- Migration 2026-12-03: "try before signing up" on the landing page. One row per free try; the picture is
-- moved into the customer's pictures when they sign up or log in from the same browser.
CREATE TABLE IF NOT EXISTS tries (
  id TEXT PRIMARY KEY,
  ip TEXT NOT NULL,
  status TEXT NOT NULL,          -- 'pending' while the picture is made, then 'done'
  scene TEXT,
  input_key TEXT,
  output_key TEXT,
  prompt TEXT,
  claimed_by INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tries_ip_time ON tries(ip, created_at);
CREATE INDEX IF NOT EXISTS idx_tries_time ON tries(created_at);

-- Migration 2026-12-03: anonymous visit counter. No cookies and no IP address: "vid" is a code made from the
-- IP, browser and day with a secret, so the same person gets a new code every day and cannot be followed.
-- One row per visitor, page and event per day. Rows older than 120 days are deleted by the daily cleanup.
CREATE TABLE IF NOT EXISTS visits (
  day TEXT NOT NULL,             -- YYYY-MM-DD, Algeria time
  vid TEXT NOT NULL,
  page TEXT NOT NULL,
  event TEXT NOT NULL,           -- view, tap, try, signup
  src TEXT,                      -- facebook, instagram, tiktok, google, whatsapp, direct or a site name
  country TEXT,
  device TEXT,                   -- phone or computer
  created_at INTEGER NOT NULL,
  UNIQUE (day, vid, page, event)
);
CREATE INDEX IF NOT EXISTS idx_visits_day ON visits(day);

-- Videos (made from a product picture; the Worker also creates these tables on first use).
CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, generation_id TEXT NOT NULL,
  model TEXT NOT NULL, level TEXT NOT NULL, resolution TEXT NOT NULL, aspect TEXT NOT NULL,
  seconds INTEGER NOT NULL, sound INTEGER NOT NULL DEFAULT 1, motion TEXT NOT NULL, prompt TEXT NOT NULL,
  credits INTEGER NOT NULL DEFAULT 0, quote INTEGER NOT NULL DEFAULT 0, cost_usd REAL NOT NULL DEFAULT 0,
  status TEXT NOT NULL, task_id TEXT, video_key TEXT, error TEXT, raw TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, finished_at INTEGER,
  idea TEXT
);
CREATE INDEX IF NOT EXISTS videos_user ON videos (user_id, created_at);
CREATE INDEX IF NOT EXISTS videos_status ON videos (status, updated_at);

-- Small settings changed from the admin page (for example who can see videos).
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at INTEGER NOT NULL);

-- Animate: "Write my video" tries, only to limit how often an account can ask Claude to write text.
CREATE TABLE IF NOT EXISTS animate_plans (user_id INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS animate_plans_user ON animate_plans (user_id, created_at);

-- The heart on a picture or a video in "My pictures" / "My videos" (the Worker also creates this table on first use).
CREATE TABLE IF NOT EXISTS favorites (
  user_id INTEGER NOT NULL, item_id TEXT NOT NULL, created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, item_id)
);

-- Migration 2026-12-06: admins can block a customer (the Worker adds this column on first use too).
ALTER TABLE users ADD COLUMN blocked_at INTEGER;
