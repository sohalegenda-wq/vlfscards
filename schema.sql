CREATE TABLE IF NOT EXISTS users (
  telegram_id TEXT PRIMARY KEY,
  username TEXT,
  first_name TEXT,
  points INTEGER NOT NULL DEFAULT 0,
  packs_opened INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_open_at INTEGER
);
CREATE TABLE IF NOT EXISTS cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  collection TEXT NOT NULL DEFAULT 'Welcome to VLFS',
  club TEXT NOT NULL DEFAULT 'Не указан',
  position TEXT NOT NULL DEFAULT 'Не указана',
  rating INTEGER NOT NULL DEFAULT 0,
  appearance TEXT NOT NULL DEFAULT 'Не указана',
  chance REAL NOT NULL DEFAULT 10,
  points INTEGER NOT NULL DEFAULT 10,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS user_cards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  card_id INTEGER NOT NULL REFERENCES cards(id),
  quantity INTEGER NOT NULL DEFAULT 1,
  obtained_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(telegram_id, card_id)
);
CREATE TABLE IF NOT EXISTS market_listings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller_id TEXT NOT NULL,
  card_id INTEGER NOT NULL REFERENCES cards(id),
  price INTEGER NOT NULL CHECK(price > 0),
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS open_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  card_id INTEGER NOT NULL,
  points_awarded INTEGER NOT NULL,
  opened_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_user_cards_user ON user_cards(telegram_id);
CREATE INDEX IF NOT EXISTS idx_market_status ON market_listings(status, id DESC);
CREATE INDEX IF NOT EXISTS idx_open_log_user ON open_log(telegram_id, opened_at DESC);