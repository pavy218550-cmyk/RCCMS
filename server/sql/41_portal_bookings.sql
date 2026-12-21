-- Portal bookings: after a price is agreed in a negotiation thread, staff record a booking
-- (agreed amount, deposit, the date the crew must go to the site, and which crew/project).
-- The customer pays the deposit by scanning a KHQR; a reminder fires as the work date nears.

CREATE TABLE portal_bookings (
  id              VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  thread_id       VARCHAR2(32) NOT NULL REFERENCES portal_threads(id) ON DELETE CASCADE,
  customer_id     VARCHAR2(32) NOT NULL REFERENCES users(id),
  project_id      VARCHAR2(32) REFERENCES projects(id),
  crew_id         VARCHAR2(32) REFERENCES crews(id),
  title           NVARCHAR2(240),
  agreed_amount   NUMBER(14,2) DEFAULT 0 NOT NULL,
  deposit_amount  NUMBER(14,2) DEFAULT 0 NOT NULL,
  currency        VARCHAR2(3) DEFAULT 'USD' NOT NULL CONSTRAINT ck_booking_ccy CHECK (currency IN ('USD','KHR')),
  work_date       DATE NOT NULL,
  status          VARCHAR2(16) DEFAULT 'PENDING' NOT NULL CONSTRAINT ck_booking_status CHECK (status IN ('PENDING','PAID','DONE','CANCELLED')),
  deposit_paid    CHAR(1) DEFAULT 'N' NOT NULL CONSTRAINT ck_booking_paid CHECK (deposit_paid IN ('Y','N')),
  deposit_paid_at TIMESTAMP WITH TIME ZONE,
  reminded        CHAR(1) DEFAULT 'N' NOT NULL CONSTRAINT ck_booking_reminded CHECK (reminded IN ('Y','N')),
  created_by      VARCHAR2(32),
  created_at      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_at      TIMESTAMP WITH TIME ZONE
);
CREATE INDEX ix_booking_thread ON portal_bookings(thread_id, created_at);
CREATE INDEX ix_booking_due ON portal_bookings(work_date, reminded);

-- The company's own Bakong account that receives customer deposits (staff can change it in Settings).
MERGE INTO company_settings s USING (SELECT 'company_bakong' AS k FROM dual) x ON (s.setting_key = x.k)
  WHEN NOT MATCHED THEN INSERT (setting_key, setting_value) VALUES ('company_bakong', 'rccms@aclb');
