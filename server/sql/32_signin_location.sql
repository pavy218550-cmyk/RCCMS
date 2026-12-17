-- 32: Where things happened.
-- (1) SIGN_IN_EVENTS: one row per successful sign-in, with the place the browser reported (when the person allowed it),
--     whether the "photo at sign-in" reached their Telegram, and the number of the sign-in that day.
--     The photo itself is never stored. The owner sees these rows in My settings → Security.
CREATE TABLE sign_in_events (
  id            VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  user_id       VARCHAR2(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  method        VARCHAR2(20) NOT NULL,
  ip_address    VARCHAR2(60),
  device        VARCHAR2(80),
  latitude      NUMBER(9,6) CONSTRAINT ck_signin_lat CHECK (latitude BETWEEN -90 AND 90),
  longitude     NUMBER(9,6) CONSTRAINT ck_signin_lng CHECK (longitude BETWEEN -180 AND 180),
  accuracy_m    NUMBER(8,1),
  photo         VARCHAR2(12) DEFAULT 'NONE' NOT NULL CONSTRAINT ck_signin_photo CHECK (photo IN ('NONE','SENT','NOT_SENT','REFUSED')),
  created_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_signin_user ON sign_in_events(user_id, created_at);

-- (2) Attendance scans keep the phone's position and its distance from the site.
ALTER TABLE attendance_qr_uses ADD (latitude NUMBER(9,6), longitude NUMBER(9,6), accuracy_m NUMBER(8,1), distance_m NUMBER(10,1));
ALTER TABLE attendance_half_scans ADD (latitude NUMBER(9,6), longitude NUMBER(9,6), accuracy_m NUMBER(8,1), distance_m NUMBER(10,1));

-- (3) Settings → Working time: location must be on to scan; how far from the site a scan may be (0 = anywhere).
MERGE INTO company_settings s USING (SELECT 'attendance_require_location' k, 'true' v FROM dual) x ON (s.setting_key = x.k)
  WHEN NOT MATCHED THEN INSERT (setting_key, setting_value) VALUES (x.k, x.v);
MERGE INTO company_settings s USING (SELECT 'attendance_radius_m' k, '1000' v FROM dual) x ON (s.setting_key = x.k)
  WHEN NOT MATCHED THEN INSERT (setting_key, setting_value) VALUES (x.k, x.v);
MERGE INTO company_settings s USING (SELECT 'qr_rotation_seconds' k, '30' v FROM dual) x ON (s.setting_key = x.k)
  WHEN NOT MATCHED THEN INSERT (setting_key, setting_value) VALUES (x.k, x.v);
