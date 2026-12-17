-- 06: employee ID-card photo.
-- Most workers have no login, so the photo for the printed card belongs to the employee record.
-- Stored like profile photos: served only through a random token that changes on every upload.
CREATE TABLE employee_photos (
  employee_id VARCHAR2(32) PRIMARY KEY REFERENCES employees(id) ON DELETE CASCADE,
  token       VARCHAR2(64) NOT NULL UNIQUE,
  mime_type   VARCHAR2(40) NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp')),
  content     BLOB NOT NULL,
  updated_by  VARCHAR2(36),
  updated_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
