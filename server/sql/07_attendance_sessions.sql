-- 07: two-scan attendance day (morning + afternoon).
-- An admin / manager opens the site QR for a project and sets today's times. Workers then scan once between
-- morning start and noon, and once between noon and evening. Each half is recorded on its own and can only be
-- scanned once per person (primary key below), so a second scan in the same half is refused.
CREATE TABLE attendance_sessions (
  id             VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  project_id     VARCHAR2(32) NOT NULL REFERENCES projects(id),
  work_date      DATE NOT NULL,
  am_start       VARCHAR2(5) NOT NULL,
  am_end         VARCHAR2(5) NOT NULL,
  pm_start       VARCHAR2(5) NOT NULL,
  pm_end         VARCHAR2(5) NOT NULL,
  grace_minutes  NUMBER(3) DEFAULT 10 NOT NULL CHECK (grace_minutes BETWEEN 0 AND 120),
  created_by     VARCHAR2(32),
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_by     VARCHAR2(32),
  updated_at     TIMESTAMP WITH TIME ZONE,
  CONSTRAINT uq_att_session UNIQUE (project_id, work_date),
  CONSTRAINT ck_att_session_order CHECK (am_start < am_end AND am_end <= pm_start AND pm_start < pm_end)
);

ALTER TABLE attendance_qr_tokens ADD (session_id VARCHAR2(32) REFERENCES attendance_sessions(id));

ALTER TABLE attendance ADD (
  am_in   TIMESTAMP WITH TIME ZONE,
  pm_in   TIMESTAMP WITH TIME ZONE,
  am_late CHAR(1) CHECK (am_late IN ('Y','N')),
  pm_late CHAR(1) CHECK (pm_late IN ('Y','N'))
);

CREATE TABLE attendance_half_scans (
  employee_id VARCHAR2(32) NOT NULL REFERENCES employees(id),
  work_date   DATE NOT NULL,
  half        VARCHAR2(2) NOT NULL CHECK (half IN ('AM','PM')),
  session_id  VARCHAR2(32) NOT NULL REFERENCES attendance_sessions(id),
  token_id    VARCHAR2(32) NOT NULL REFERENCES attendance_qr_tokens(id),
  scanned_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  is_late     CHAR(1) DEFAULT 'N' NOT NULL CHECK (is_late IN ('Y','N')),
  ip_address  VARCHAR2(60),
  CONSTRAINT pk_half_scans PRIMARY KEY (employee_id, work_date, half)
);
CREATE INDEX ix_half_scans_session ON attendance_half_scans(session_id);
