-- 21a: the devices (browsers) a user signs in from. A sign-in from a new device alerts the account owner
-- (in the app and on Telegram), and a session token only works from the device it was issued to.
-- DEVICE_HASH = SHA-256 of the browser's user-agent (the raw text is not kept, only a short label like "Chrome · Windows").
CREATE TABLE user_devices (
  user_id      VARCHAR2(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_hash  VARCHAR2(64) NOT NULL,
  label        VARCHAR2(80),
  first_ip     VARCHAR2(45),
  last_ip      VARCHAR2(45),
  first_seen   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  last_seen    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  sign_ins     NUMBER(8) DEFAULT 1 NOT NULL,
  CONSTRAINT pk_user_devices PRIMARY KEY (user_id, device_hash)
);

-- 21b: a crew payout can be paid by Bakong KHQR transfer (besides cash handed by card scan or tap);
-- PAY_REF keeps the bank's transaction reference the foreman typed in.
BEGIN
  FOR c IN (SELECT constraint_name FROM user_constraints WHERE table_name = 'CREW_PAYOUT_LINES' AND constraint_name = 'CK_CREW_LINE_METHOD') LOOP
    EXECUTE IMMEDIATE 'ALTER TABLE crew_payout_lines DROP CONSTRAINT ' || c.constraint_name;
  END LOOP;
END;
/
ALTER TABLE crew_payout_lines ADD CONSTRAINT ck_crew_line_method CHECK (hand_method IN ('SCAN','TAP','KHQR'));
ALTER TABLE crew_payout_lines ADD (pay_ref VARCHAR2(64));
