-- Work crews: one foreman (មេការ) leads each crew and holds it; members belong to one crew at a time.
-- The foreman records the crew's attendance (scan a member's ID card or tap the name) and hands out cash
-- payouts that someone else approved first. Payout records are never deleted: they end as PAID, REJECTED or CANCELLED.
CREATE SEQUENCE seq_crew_code START WITH 1 NOCACHE;
CREATE SEQUENCE seq_crew_pay START WITH 1 NOCACHE;

CREATE TABLE crews (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  code        VARCHAR2(20) NOT NULL CONSTRAINT uq_crew_code UNIQUE,
  name        NVARCHAR2(120) NOT NULL,
  project_id  VARCHAR2(32) REFERENCES projects(id),
  foreman_id  VARCHAR2(32) NOT NULL REFERENCES employees(id),
  status      VARCHAR2(10) DEFAULT 'ACTIVE' NOT NULL CONSTRAINT ck_crew_status CHECK (status IN ('ACTIVE','ARCHIVED')),
  notes       NVARCHAR2(500),
  created_by  VARCHAR2(32),
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_at  TIMESTAMP WITH TIME ZONE
);
-- A foreman holds at most one active crew.
CREATE UNIQUE INDEX uq_crew_foreman_active ON crews (CASE WHEN status = 'ACTIVE' THEN foreman_id END);
CREATE INDEX ix_crew_project ON crews(project_id);

CREATE TABLE crew_members (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  crew_id     VARCHAR2(32) NOT NULL REFERENCES crews(id),
  employee_id VARCHAR2(32) NOT NULL REFERENCES employees(id),
  joined_on   DATE DEFAULT TRUNC(SYSDATE) NOT NULL,
  left_on     DATE,
  added_by    VARCHAR2(32),
  removed_by  VARCHAR2(32),
  CONSTRAINT ck_crew_member_dates CHECK (left_on IS NULL OR left_on >= joined_on)
);
-- A worker is in at most one crew at a time (history rows keep left_on).
CREATE UNIQUE INDEX uq_crew_member_active ON crew_members (CASE WHEN left_on IS NULL THEN employee_id END);
CREATE INDEX ix_crew_members_crew ON crew_members(crew_id);

CREATE TABLE crew_payouts (
  id            VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  pay_no        VARCHAR2(20) NOT NULL CONSTRAINT uq_crew_pay_no UNIQUE,
  crew_id       VARCHAR2(32) NOT NULL REFERENCES crews(id),
  foreman_id    VARCHAR2(32) NOT NULL REFERENCES employees(id),
  purpose       NVARCHAR2(300) NOT NULL,
  period_from   DATE,
  period_to     DATE,
  currency      VARCHAR2(3) NOT NULL CONSTRAINT ck_crew_pay_cur CHECK (currency IN ('USD','KHR')),
  total_amount  NUMBER(14,2) NOT NULL CONSTRAINT ck_crew_pay_total CHECK (total_amount > 0),
  status        VARCHAR2(12) DEFAULT 'SUBMITTED' NOT NULL
                CONSTRAINT ck_crew_pay_status CHECK (status IN ('SUBMITTED','APPROVED','REJECTED','CANCELLED','PAID')),
  created_by    VARCHAR2(32) NOT NULL,
  created_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  decided_by    VARCHAR2(32),
  decided_at    TIMESTAMP WITH TIME ZONE,
  decision_note NVARCHAR2(300),
  paid_at       TIMESTAMP WITH TIME ZONE,
  CONSTRAINT ck_crew_pay_period CHECK (period_to IS NULL OR period_from IS NULL OR period_to >= period_from)
);
CREATE INDEX ix_crew_pay_crew ON crew_payouts(crew_id, status);

CREATE TABLE crew_payout_lines (
  id            VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  payout_id     VARCHAR2(32) NOT NULL REFERENCES crew_payouts(id),
  employee_id   VARCHAR2(32) NOT NULL REFERENCES employees(id),
  days_present  NUMBER(4,1),
  amount        NUMBER(14,2) NOT NULL CONSTRAINT ck_crew_line_amt CHECK (amount > 0),
  handed_at     TIMESTAMP WITH TIME ZONE,
  handed_by     VARCHAR2(32),
  hand_method   VARCHAR2(10) CONSTRAINT ck_crew_line_method CHECK (hand_method IN ('SCAN','TAP')),
  CONSTRAINT uq_crew_line UNIQUE (payout_id, employee_id)
);
CREATE INDEX ix_crew_line_emp ON crew_payout_lines(employee_id);

-- Attendance taken by a foreman for a crew member is marked CREW.
BEGIN
  FOR c IN (SELECT uc.constraint_name FROM user_constraints uc JOIN user_cons_columns cc ON cc.constraint_name = uc.constraint_name
             WHERE uc.table_name = 'ATTENDANCE' AND uc.constraint_type = 'C' AND cc.column_name = 'METHOD') LOOP
    EXECUTE IMMEDIATE 'ALTER TABLE attendance DROP CONSTRAINT ' || c.constraint_name;
  END LOOP;
END;
/

ALTER TABLE attendance MODIFY (method DEFAULT 'MANUAL' NOT NULL);
ALTER TABLE attendance ADD CONSTRAINT ck_att_method CHECK (method IN ('QR','MANUAL','CREW'));
