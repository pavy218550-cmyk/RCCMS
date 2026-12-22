-- 48: a saved signature per user (a transparent PNG), reused across documents.
CREATE TABLE user_signatures (
  user_id     VARCHAR2(36) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  image       CLOB NOT NULL,
  updated_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
