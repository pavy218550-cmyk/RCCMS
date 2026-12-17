-- 36: Self-service password reset with a one-time code.
-- A person asks to reset by e-mail address; the server makes a 6-digit code, stores only its SHA-256 hash,
-- and sends the code by e-mail and/or Telegram (whichever the account can reach). The code expires in 15
-- minutes, allows a few wrong tries, and is single-use. The plain code is never stored.
CREATE TABLE password_reset_codes (
  id         VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  user_id    VARCHAR2(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  VARCHAR2(64) NOT NULL,
  channel    VARCHAR2(10),
  attempts   NUMBER(3) DEFAULT 0 NOT NULL,
  used       CHAR(1) DEFAULT 'N' NOT NULL CONSTRAINT ck_prc_used CHECK (used IN ('Y','N')),
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_prc_user ON password_reset_codes(user_id, created_at);
