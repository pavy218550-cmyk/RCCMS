-- 22a: one account = one device at a time. Signing in makes a new SESSION_ID; a token carrying an older one is refused
-- ("signed in on another device"). Switch: Settings → Features → "One device per account".
ALTER TABLE users ADD (session_id VARCHAR2(32));

-- 22b: each salary is paid on its own (Bakong KHQR or cash), not only the whole month at once.
-- KHQR_MD5 = MD5 of the exact KHQR text shown for this salary: Bakong's API finds the payment by it (automatic check).
ALTER TABLE payrolls ADD (
  khqr_md5     VARCHAR2(32),
  khqr_issued  TIMESTAMP WITH TIME ZONE,
  payment_ref  VARCHAR2(64),
  paid_by      VARCHAR2(32),
  paid_at      TIMESTAMP WITH TIME ZONE
);

-- 22c: the applicant gives their Bakong account as soon as they pass the interview (encrypted like the employee's);
-- it is copied to the employee when HR hires them.
ALTER TABLE job_applications ADD (bakong_id VARCHAR2(400));
