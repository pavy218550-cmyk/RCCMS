-- Telegram linking for accounts that are NOT employees (self-signup customers).
-- Staff keep linking through telegram_links (keyed by employees.id); this parallel pair is keyed by users.id,
-- so the Sign-in protection feature works for every role. Chat resolution COALESCEs both tables.
CREATE TABLE user_telegram_links (
  user_id     VARCHAR2(32) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  chat_id     VARCHAR2(30) NOT NULL,
  tg_username VARCHAR2(80),
  linked_at   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE TABLE user_telegram_codes (
  code_hash  VARCHAR2(64) PRIMARY KEY,
  user_id    VARCHAR2(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  used_at    TIMESTAMP WITH TIME ZONE
);
CREATE INDEX ix_user_tg_links_chat ON user_telegram_links (chat_id);
