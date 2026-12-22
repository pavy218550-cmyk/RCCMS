-- Uploaded branding files (currently the company logo) so a super admin can change the look
-- without touching code. Served by an unguessable token, like profile photos.
CREATE TABLE brand_assets (
  asset_key   VARCHAR2(40) PRIMARY KEY,
  token       VARCHAR2(64) NOT NULL,
  mime_type   VARCHAR2(120) NOT NULL,
  content     BLOB NOT NULL,
  updated_by  VARCHAR2(32),
  updated_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
