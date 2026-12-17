-- 33: "Photo at sign-in" — each user chooses what the sign-in page sends to their own Telegram:
--   'both'     = the face photo and the place on a map
--   'photo'    = the face photo only
--   'location' = the place on a map only (the camera is never opened)
-- The capture is meant to be quiet: the person signing in sees only a neutral "verifying" screen, not a camera.
-- (A browser still shows its own permission prompt and a camera-active indicator; that cannot be hidden.)
ALTER TABLE users ADD (login_photo_mode VARCHAR2(10) DEFAULT 'both' NOT NULL
  CONSTRAINT ck_users_login_photo_mode CHECK (login_photo_mode IN ('both','photo','location')));
