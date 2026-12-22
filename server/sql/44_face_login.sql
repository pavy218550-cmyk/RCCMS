-- Face Login (optional, per user, every role).
-- The browser reads the face and turns it into a math pattern (an embedding vector) — never a raw image.
-- That pattern is stored ENCRYPTED at rest (lib/fieldcrypt.js, enc1:…) and compared on the SERVER at sign-in.
-- A password always still works; this is only an extra, opt-in way in. Delete the row and the face is gone.
CREATE TABLE user_face_profiles (
  user_id      VARCHAR2(32) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  template     CLOB NOT NULL,                       -- encrypted JSON { v, dim, samples:[[...],...] }
  samples      NUMBER(2) DEFAULT 1 NOT NULL,
  enabled      CHAR(1) DEFAULT 'Y' NOT NULL CONSTRAINT ck_face_enabled CHECK (enabled IN ('Y','N')),
  created_at   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_at   TIMESTAMP WITH TIME ZONE,
  last_used_at TIMESTAMP WITH TIME ZONE
);
