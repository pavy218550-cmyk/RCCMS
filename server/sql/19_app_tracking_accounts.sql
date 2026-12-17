-- 19: job application tracking (timeline on the web and in Telegram) and a login for each hired applicant.
-- track_hash: SHA-256 of the private tracking code given to the applicant (the code itself is never stored).
ALTER TABLE job_applications ADD (track_hash VARCHAR2(64), user_id VARCHAR2(32));
CREATE UNIQUE INDEX uq_job_app_track ON job_applications(track_hash);

CREATE TABLE job_application_events (
  id             VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  application_id VARCHAR2(32) NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
  status         VARCHAR2(12) NOT NULL,
  note           NVARCHAR2(500),
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_job_app_events ON job_application_events(application_id, created_at);

-- Timeline for applications made before this: "sent" and, if decided, the current status.
INSERT INTO job_application_events (application_id, status, created_at) SELECT id, 'NEW', created_at FROM job_applications;
INSERT INTO job_application_events (application_id, status, created_at)
  SELECT id, status, NVL(decided_at, created_at) FROM job_applications WHERE status <> 'NEW';

-- A new login made for a hired applicant must choose their own password at first sign-in.
ALTER TABLE users ADD (must_change_password CHAR(1) DEFAULT 'N' NOT NULL CONSTRAINT ck_users_mustchg CHECK (must_change_password IN ('Y','N')));
