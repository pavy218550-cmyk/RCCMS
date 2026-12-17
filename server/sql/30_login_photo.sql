-- 30: "Photo at sign-in" — each user may turn it on for their own account (needs their Telegram linked).
-- After the right password, the sign-in page takes a photo of the person and the server sends it to the owner's Telegram.
-- login_photo_required = 'Y': nobody can sign in to this account without allowing the camera.
-- The photo is not kept on the server; only the fact that it was sent is written to the audit log.
ALTER TABLE users ADD (login_photo CHAR(1) DEFAULT 'N' NOT NULL CONSTRAINT ck_users_login_photo CHECK (login_photo IN ('Y','N')));
ALTER TABLE users ADD (login_photo_required CHAR(1) DEFAULT 'N' NOT NULL CONSTRAINT ck_users_login_photo_req CHECK (login_photo_required IN ('Y','N')));
