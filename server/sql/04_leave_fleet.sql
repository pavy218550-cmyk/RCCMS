-- 04: leave requests (សុំច្បាប់), permission catalog, Admin may manage roles, more fleet types.

-- ---------- Permission catalog ----------
-- Remembers which permission keys already existed, so a key added in a later version gets its
-- default roles exactly once (without undoing what an administrator removed on purpose).
CREATE TABLE perm_catalog (
  perm_key VARCHAR2(60) PRIMARY KEY,
  added_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
INSERT INTO perm_catalog (perm_key) VALUES ('dashboard.view');
INSERT INTO perm_catalog (perm_key) VALUES ('employees.view');
INSERT INTO perm_catalog (perm_key) VALUES ('employees.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('employees.salary');
INSERT INTO perm_catalog (perm_key) VALUES ('employees.export');
INSERT INTO perm_catalog (perm_key) VALUES ('documents.view');
INSERT INTO perm_catalog (perm_key) VALUES ('documents.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('documents.approve');
INSERT INTO perm_catalog (perm_key) VALUES ('attendance.view');
INSERT INTO perm_catalog (perm_key) VALUES ('attendance.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('attendance.approve');
INSERT INTO perm_catalog (perm_key) VALUES ('attendance.export');
INSERT INTO perm_catalog (perm_key) VALUES ('overtime.view');
INSERT INTO perm_catalog (perm_key) VALUES ('overtime.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('overtime.approve');
INSERT INTO perm_catalog (perm_key) VALUES ('overtime.export');
INSERT INTO perm_catalog (perm_key) VALUES ('loans.view');
INSERT INTO perm_catalog (perm_key) VALUES ('loans.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('loans.approve');
INSERT INTO perm_catalog (perm_key) VALUES ('loans.export');
INSERT INTO perm_catalog (perm_key) VALUES ('payroll.view');
INSERT INTO perm_catalog (perm_key) VALUES ('payroll.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('payroll.review');
INSERT INTO perm_catalog (perm_key) VALUES ('payroll.approve');
INSERT INTO perm_catalog (perm_key) VALUES ('payroll.pay');
INSERT INTO perm_catalog (perm_key) VALUES ('payroll.cancel');
INSERT INTO perm_catalog (perm_key) VALUES ('payroll.export');
INSERT INTO perm_catalog (perm_key) VALUES ('projects.view');
INSERT INTO perm_catalog (perm_key) VALUES ('projects.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('projects.map');
INSERT INTO perm_catalog (perm_key) VALUES ('projects.export');
INSERT INTO perm_catalog (perm_key) VALUES ('vehicles.view');
INSERT INTO perm_catalog (perm_key) VALUES ('vehicles.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('vehicles.export');
INSERT INTO perm_catalog (perm_key) VALUES ('fuel.view');
INSERT INTO perm_catalog (perm_key) VALUES ('fuel.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('fuel.export');
INSERT INTO perm_catalog (perm_key) VALUES ('maintenance.view');
INSERT INTO perm_catalog (perm_key) VALUES ('maintenance.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('maintenance.export');
INSERT INTO perm_catalog (perm_key) VALUES ('expenses.view');
INSERT INTO perm_catalog (perm_key) VALUES ('expenses.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('expenses.approve');
INSERT INTO perm_catalog (perm_key) VALUES ('expenses.export');
INSERT INTO perm_catalog (perm_key) VALUES ('income.view');
INSERT INTO perm_catalog (perm_key) VALUES ('income.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('income.approve');
INSERT INTO perm_catalog (perm_key) VALUES ('income.export');
INSERT INTO perm_catalog (perm_key) VALUES ('reports.view');
INSERT INTO perm_catalog (perm_key) VALUES ('reports.export');
INSERT INTO perm_catalog (perm_key) VALUES ('scanner.view');
INSERT INTO perm_catalog (perm_key) VALUES ('scanner.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('users.view');
INSERT INTO perm_catalog (perm_key) VALUES ('users.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('users.roles');
INSERT INTO perm_catalog (perm_key) VALUES ('settings.view');
INSERT INTO perm_catalog (perm_key) VALUES ('settings.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('exchange.view');
INSERT INTO perm_catalog (perm_key) VALUES ('exchange.edit');
INSERT INTO perm_catalog (perm_key) VALUES ('audit.view');

INSERT INTO perm_catalog (perm_key) VALUES ('audit.export');

-- Admin can now create users and tick role permissions (server still blocks Super Admin, own role and escalation).
INSERT INTO role_permissions (role_code, perm_key)
  SELECT 'ADMIN', 'users.edit' FROM roles WHERE code = 'ADMIN' AND perms_initialized = 'Y'
     AND NOT EXISTS (SELECT 1 FROM role_permissions WHERE role_code = 'ADMIN' AND perm_key = 'users.edit');
INSERT INTO role_permissions (role_code, perm_key)
  SELECT 'ADMIN', 'users.roles' FROM roles WHERE code = 'ADMIN' AND perms_initialized = 'Y'
     AND NOT EXISTS (SELECT 1 FROM role_permissions WHERE role_code = 'ADMIN' AND perm_key = 'users.roles');

-- ---------- Leave ----------
CREATE TABLE leave_types (
  code           VARCHAR2(20) PRIMARY KEY,
  name_en        VARCHAR2(80) NOT NULL,
  name_km        NVARCHAR2(80) NOT NULL,
  days_per_year  NUMBER(5,1),                     -- NULL = no yearly limit
  paid           CHAR(1) DEFAULT 'Y' NOT NULL CHECK (paid IN ('Y','N')),
  needs_document CHAR(1) DEFAULT 'N' NOT NULL CHECK (needs_document IN ('Y','N')),
  color          VARCHAR2(7) DEFAULT '#2563eb' NOT NULL,
  active         CHAR(1) DEFAULT 'Y' NOT NULL CHECK (active IN ('Y','N')),
  sort_order     NUMBER(3) DEFAULT 0 NOT NULL
);

CREATE TABLE leave_requests (
  id            VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  leave_no      VARCHAR2(20) NOT NULL,
  employee_id   VARCHAR2(32) NOT NULL REFERENCES employees(id),
  leave_type    VARCHAR2(20) NOT NULL REFERENCES leave_types(code),
  start_date    DATE NOT NULL,
  end_date      DATE NOT NULL,
  half_day      VARCHAR2(2) DEFAULT 'N' NOT NULL CHECK (half_day IN ('N','AM','PM')),
  days          NUMBER(5,1) NOT NULL CHECK (days > 0),
  reason        NVARCHAR2(500),
  contact_phone VARCHAR2(30),
  status        VARCHAR2(10) DEFAULT 'PENDING' NOT NULL CHECK (status IN ('PENDING','APPROVED','REJECTED','CANCELLED')),
  decision_note NVARCHAR2(500),
  decided_by    VARCHAR2(32),
  decided_at    TIMESTAMP WITH TIME ZONE,
  created_by    VARCHAR2(32),
  created_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_leave_no UNIQUE (leave_no),
  CONSTRAINT ck_leave_dates CHECK (end_date >= start_date),
  CONSTRAINT ck_leave_half CHECK (half_day = 'N' OR end_date = start_date)
);
CREATE INDEX ix_leave_emp ON leave_requests(employee_id, start_date);
CREATE INDEX ix_leave_status ON leave_requests(status);

-- Approved leave writes LEAVE days into attendance; the link lets a cancellation remove exactly those days.
ALTER TABLE attendance ADD (leave_id VARCHAR2(32) REFERENCES leave_requests(id));

-- Cambodian Labour Law: 1.5 days of paid annual leave per month worked (18 a year), 90 days maternity leave.
INSERT INTO leave_types (code, name_en, name_km, days_per_year, paid, needs_document, color, sort_order) VALUES ('ANNUAL', 'Annual leave', 'ច្បាប់ប្រចាំឆ្នាំ', 18, 'Y', 'N', '#2563eb', 1);
INSERT INTO leave_types (code, name_en, name_km, days_per_year, paid, needs_document, color, sort_order) VALUES ('SICK', 'Sick leave', 'ច្បាប់ឈឺ', 7, 'Y', 'Y', '#dc2626', 2);
INSERT INTO leave_types (code, name_en, name_km, days_per_year, paid, needs_document, color, sort_order) VALUES ('SPECIAL', 'Special leave (wedding, birth, bereavement)', 'ច្បាប់ពិសេស (រៀបការ សម្រាលកូន មរណភាព)', 7, 'Y', 'N', '#9333ea', 3);
INSERT INTO leave_types (code, name_en, name_km, days_per_year, paid, needs_document, color, sort_order) VALUES ('MATERNITY', 'Maternity leave', 'ច្បាប់លំហែមាតុភាព', 90, 'Y', 'Y', '#db2777', 4);
INSERT INTO leave_types (code, name_en, name_km, days_per_year, paid, needs_document, color, sort_order) VALUES ('UNPAID', 'Unpaid leave', 'ច្បាប់ដោយគ្មានប្រាក់ខែ', NULL, 'N', 'N', '#64748b', 5);

-- ---------- Fleet: cars, concrete mixers and crane trucks ----------
DECLARE
  v_cond VARCHAR2(4000);
BEGIN
  FOR c IN (SELECT constraint_name, search_condition FROM user_constraints WHERE table_name = 'VEHICLES' AND constraint_type = 'C') LOOP
    v_cond := c.search_condition;
    IF INSTR(v_cond, 'EXCAVATOR') > 0 THEN
      EXECUTE IMMEDIATE 'ALTER TABLE vehicles DROP CONSTRAINT ' || c.constraint_name;
    END IF;
  END LOOP;
  EXECUTE IMMEDIATE q'[ALTER TABLE vehicles ADD CONSTRAINT ck_vehicle_type CHECK (vehicle_type IN
    ('EXCAVATOR','BULLDOZER','MOTOR_GRADER','ROAD_ROLLER','ASPHALT_PAVER','DUMP_TRUCK','WATER_TRUCK','PICKUP',
     'WHEEL_LOADER','BACKHOE','CAR','CONCRETE_MIXER','CRANE_TRUCK','OTHER'))]';
END;
/
COMMIT;
