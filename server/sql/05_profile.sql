-- 05: personal profile (photo, phone, display name in Khmer) for every login.

ALTER TABLE users ADD (phone VARCHAR2(30), name_km NVARCHAR2(120));

-- Profile photos are stored in the database like other documents. They are served through a random token
-- that changes on every upload, never by user id, so they cannot be listed or guessed.
CREATE TABLE user_avatars (
  user_id     VARCHAR2(36) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token       VARCHAR2(64) NOT NULL UNIQUE,
  mime_type   VARCHAR2(40) NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
  content     BLOB NOT NULL,
  updated_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
