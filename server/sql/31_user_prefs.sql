-- 31: Personal settings that each user changes for themselves (no administrator needed): sign-in alerts,
-- auto sign-out, Telegram notification choices, text size, start page, phone shortcuts, hidden menu items…
-- The list of settings and their defaults lives in /shared/prefs.js; only the user's changes are stored here.
CREATE TABLE user_prefs (
  user_id     VARCHAR2(32) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  prefs       CLOB NOT NULL CONSTRAINT ck_user_prefs_json CHECK (prefs IS JSON),
  updated_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
