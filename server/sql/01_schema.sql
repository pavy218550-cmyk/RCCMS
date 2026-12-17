-- =====================================================================
-- RCCMS - Road Construction Company Management System
-- Oracle Database 12c+ schema  (run as the RCCMS schema owner)
-- Money: NUMBER(14,2) / NUMBER(16,2) - never binary floating point.
-- IDs:   VARCHAR2(32) filled with RAWTOHEX(SYS_GUID())  (128-bit GUID)
-- =====================================================================
SET DEFINE OFF
WHENEVER SQLERROR EXIT FAILURE ROLLBACK

-- ---------- Security / users ----------
CREATE TABLE roles (
  code        VARCHAR2(30) PRIMARY KEY,
  name_en     VARCHAR2(60) NOT NULL,
  name_km     VARCHAR2(120) NOT NULL,
  sort_order  NUMBER(3) DEFAULT 0
);

CREATE TABLE permissions (
  role_code   VARCHAR2(30) NOT NULL REFERENCES roles(code) ON DELETE CASCADE,
  module      VARCHAR2(40) NOT NULL,
  can_view    CHAR(1) DEFAULT 'N' CHECK (can_view IN ('Y','N')),
  can_edit    CHAR(1) DEFAULT 'N' CHECK (can_edit IN ('Y','N')),
  can_approve CHAR(1) DEFAULT 'N' CHECK (can_approve IN ('Y','N')),
  CONSTRAINT pk_permissions PRIMARY KEY (role_code, module)
);

CREATE TABLE positions (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  name_en     VARCHAR2(100) NOT NULL,
  name_km     VARCHAR2(200),
  department  VARCHAR2(60) NOT NULL,
  CONSTRAINT uq_positions UNIQUE (name_en)
);

CREATE SEQUENCE seq_emp_code START WITH 1 NOCACHE;

CREATE TABLE employees (
  id                VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  emp_code          VARCHAR2(20) NOT NULL,
  name_km           VARCHAR2(200) NOT NULL,
  name_en           VARCHAR2(120) NOT NULL,
  gender            VARCHAR2(10) CHECK (gender IN ('MALE','FEMALE','OTHER')),
  dob               DATE,
  phone             VARCHAR2(30),
  email             VARCHAR2(160),
  address           VARCHAR2(400),
  emergency_contact VARCHAR2(200),
  national_id       VARCHAR2(40),
  position_id       VARCHAR2(32) REFERENCES positions(id),
  department        VARCHAR2(60),
  join_date         DATE NOT NULL,
  status            VARCHAR2(20) DEFAULT 'ACTIVE' NOT NULL
                    CHECK (status IN ('ACTIVE','INACTIVE','ON_LEAVE','RESIGNED','TERMINATED')),
  basic_salary      NUMBER(14,2) DEFAULT 0 NOT NULL CHECK (basic_salary >= 0),
  allowance         NUMBER(14,2) DEFAULT 0 NOT NULL CHECK (allowance >= 0),
  salary_currency   VARCHAR2(3) DEFAULT 'USD' NOT NULL CHECK (salary_currency IN ('USD','KHR')),
  bank_account      VARCHAR2(60),
  photo_url         VARCHAR2(400),
  notes             VARCHAR2(1000),
  qr_token          VARCHAR2(64) NOT NULL,
  created_at        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_at        TIMESTAMP WITH TIME ZONE,
  CONSTRAINT uq_emp_code UNIQUE (emp_code),
  CONSTRAINT uq_emp_qr UNIQUE (qr_token)
);
CREATE INDEX ix_emp_status ON employees(status);

CREATE TABLE users (
  id             VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  email          VARCHAR2(160) NOT NULL,
  full_name      VARCHAR2(160) NOT NULL,
  password_hash  VARCHAR2(100),
  google_sub     VARCHAR2(64),
  role_code      VARCHAR2(30) NOT NULL REFERENCES roles(code),
  employee_id    VARCHAR2(32) REFERENCES employees(id) ON DELETE SET NULL,
  status         VARCHAR2(10) DEFAULT 'ACTIVE' NOT NULL CHECK (status IN ('ACTIVE','DISABLED')),
  failed_logins  NUMBER(3) DEFAULT 0 NOT NULL,
  locked_until   TIMESTAMP WITH TIME ZONE,
  token_version  NUMBER(6) DEFAULT 0 NOT NULL,
  language       VARCHAR2(2) DEFAULT 'km' CHECK (language IN ('km','en')),
  last_login_at  TIMESTAMP WITH TIME ZONE,
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_users_email UNIQUE (email),
  CONSTRAINT uq_users_google UNIQUE (google_sub)
);

CREATE TABLE salary_settings (
  id             VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  employee_id    VARCHAR2(32) NOT NULL REFERENCES employees(id),
  basic_salary   NUMBER(14,2) NOT NULL CHECK (basic_salary >= 0),
  allowance      NUMBER(14,2) DEFAULT 0 NOT NULL,
  currency       VARCHAR2(3) NOT NULL CHECK (currency IN ('USD','KHR')),
  effective_from DATE NOT NULL,
  reason         VARCHAR2(300),
  created_by     VARCHAR2(32) REFERENCES users(id),
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_salset_emp ON salary_settings(employee_id, effective_from);

-- ---------- Settings / currency ----------
CREATE TABLE company_settings (
  setting_key   VARCHAR2(60) PRIMARY KEY,
  setting_value VARCHAR2(2000),
  updated_by    VARCHAR2(32),
  updated_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP
);

CREATE TABLE exchange_rates (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  rate_date   DATE NOT NULL,
  usd_to_khr  NUMBER(10,2) NOT NULL CHECK (usd_to_khr > 0),
  source      VARCHAR2(60),
  set_by      VARCHAR2(32) REFERENCES users(id),
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_fx_date ON exchange_rates(rate_date);

-- ---------- Projects ----------
CREATE TABLE projects (
  id                VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  code              VARCHAR2(20) NOT NULL,
  name              VARCHAR2(200) NOT NULL,
  name_km           VARCHAR2(300),
  location          VARCHAR2(300),
  province          VARCHAR2(80),
  latitude          NUMBER(9,6),
  longitude         NUMBER(9,6),
  road_length_km    NUMBER(8,2),
  client            VARCHAR2(200),
  start_date        DATE,
  expected_end_date DATE,
  actual_end_date   DATE,
  budget            NUMBER(16,2) DEFAULT 0 NOT NULL CHECK (budget >= 0),
  currency          VARCHAR2(3) DEFAULT 'USD' NOT NULL CHECK (currency IN ('USD','KHR')),
  manager_id        VARCHAR2(32) REFERENCES employees(id),
  description       VARCHAR2(2000),
  status            VARCHAR2(20) DEFAULT 'PLANNING' NOT NULL
                    CHECK (status IN ('PLANNING','ACTIVE','ON_HOLD','COMPLETED','CANCELLED')),
  progress          NUMBER(5,2) DEFAULT 0 NOT NULL CHECK (progress BETWEEN 0 AND 100),
  planned_progress  NUMBER(5,2) DEFAULT 0 NOT NULL CHECK (planned_progress BETWEEN 0 AND 100),
  photo_url         VARCHAR2(400),
  created_by        VARCHAR2(32),
  created_at        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_project_code UNIQUE (code)
);

CREATE TABLE project_assignments (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  project_id  VARCHAR2(32) NOT NULL REFERENCES projects(id),
  employee_id VARCHAR2(32) NOT NULL REFERENCES employees(id),
  site_role   VARCHAR2(80),
  start_date  DATE NOT NULL,
  end_date    DATE,
  assigned_by VARCHAR2(32),
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_pa_proj ON project_assignments(project_id);
CREATE INDEX ix_pa_emp ON project_assignments(employee_id);

CREATE TABLE project_progress (
  id           VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  project_id   VARCHAR2(32) NOT NULL REFERENCES projects(id),
  report_date  DATE NOT NULL,
  progress     NUMBER(5,2) NOT NULL CHECK (progress BETWEEN 0 AND 100),
  note         VARCHAR2(1000),
  created_by   VARCHAR2(32),
  created_at   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_pp_proj ON project_progress(project_id, report_date);

-- ---------- Documents & OCR (files kept in private BLOBs) ----------
CREATE TABLE employee_documents (
  id           VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  employee_id  VARCHAR2(32) REFERENCES employees(id),
  doc_type     VARCHAR2(30) NOT NULL CHECK (doc_type IN
               ('NATIONAL_ID','FOREIGN_ID','DRIVING_LICENSE','CONTRACT','FUEL_RECEIPT',
                'MAINTENANCE_INVOICE','EXPENSE_RECEIPT','PHOTO','OTHER')),
  title        VARCHAR2(200),
  doc_number   VARCHAR2(60),
  issue_date   DATE,
  expiry_date  DATE,
  file_name    VARCHAR2(200),
  mime_type    VARCHAR2(80),
  file_size    NUMBER(12),
  content      BLOB,
  sha256       VARCHAR2(64),
  uploaded_by  VARCHAR2(32),
  created_at   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_doc_sha UNIQUE (sha256)
);
CREATE INDEX ix_doc_emp ON employee_documents(employee_id);
CREATE INDEX ix_doc_expiry ON employee_documents(expiry_date);

CREATE TABLE ocr_results (
  id           VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  document_id  VARCHAR2(32) NOT NULL REFERENCES employee_documents(id),
  doc_type     VARCHAR2(30) NOT NULL,
  provider     VARCHAR2(40) NOT NULL,
  raw_text     CLOB,
  fields_json  CLOB CHECK (fields_json IS JSON),
  confidence   NUMBER(5,2),
  status       VARCHAR2(12) DEFAULT 'PENDING' NOT NULL CHECK (status IN ('PENDING','VERIFIED','REJECTED')),
  verified_by  VARCHAR2(32),
  verified_at  TIMESTAMP WITH TIME ZONE,
  created_by   VARCHAR2(32),
  created_at   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);

-- ---------- Attendance ----------
CREATE TABLE attendance (
  id             VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  employee_id    VARCHAR2(32) NOT NULL REFERENCES employees(id),
  work_date      DATE NOT NULL,
  project_id     VARCHAR2(32) REFERENCES projects(id),
  status         VARCHAR2(10) NOT NULL CHECK (status IN ('PRESENT','ABSENT','LEAVE','HOLIDAY','OTHER')),
  check_in       TIMESTAMP WITH TIME ZONE,
  check_out      TIMESTAMP WITH TIME ZONE,
  work_hours     NUMBER(5,2),
  is_late        CHAR(1) DEFAULT 'N' CHECK (is_late IN ('Y','N')),
  is_early_leave CHAR(1) DEFAULT 'N' CHECK (is_early_leave IN ('Y','N')),
  method         VARCHAR2(10) DEFAULT 'MANUAL' NOT NULL CHECK (method IN ('QR','MANUAL')),
  notes          VARCHAR2(500),
  recorded_by    VARCHAR2(32),
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_at     TIMESTAMP WITH TIME ZONE,
  CONSTRAINT uq_att_emp_day UNIQUE (employee_id, work_date),
  CONSTRAINT ck_att_out CHECK (check_out IS NULL OR (check_in IS NOT NULL AND check_out >= check_in))
);
CREATE INDEX ix_att_date ON attendance(work_date);
CREATE INDEX ix_att_proj ON attendance(project_id);

CREATE TABLE attendance_periods (
  period_month VARCHAR2(7) PRIMARY KEY,
  closed_by    VARCHAR2(32),
  closed_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP
);

CREATE TABLE attendance_qr_tokens (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  project_id  VARCHAR2(32) NOT NULL REFERENCES projects(id),
  token_hash  VARCHAR2(64) NOT NULL,
  expires_at  TIMESTAMP WITH TIME ZONE NOT NULL,
  revoked     CHAR(1) DEFAULT 'N' CHECK (revoked IN ('Y','N')),
  created_by  VARCHAR2(32),
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_qrtok UNIQUE (token_hash)
);

CREATE TABLE attendance_qr_uses (
  token_id    VARCHAR2(32) NOT NULL REFERENCES attendance_qr_tokens(id),
  employee_id VARCHAR2(32) NOT NULL REFERENCES employees(id),
  action      VARCHAR2(10) NOT NULL CHECK (action IN ('IN','OUT')),
  used_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  ip_address  VARCHAR2(60),
  CONSTRAINT pk_qr_uses PRIMARY KEY (token_id, employee_id, action)
);

-- ---------- Payroll ----------
CREATE TABLE payroll_periods (
  id                VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  period_month      VARCHAR2(7) NOT NULL,
  status            VARCHAR2(10) DEFAULT 'DRAFT' NOT NULL
                    CHECK (status IN ('DRAFT','REVIEW','APPROVED','LOCKED','PAID','CANCELLED')),
  exchange_rate     NUMBER(10,2) NOT NULL,
  hr_reviewed_by    VARCHAR2(32),
  hr_reviewed_at    TIMESTAMP WITH TIME ZONE,
  acct_reviewed_by  VARCHAR2(32),
  acct_reviewed_at  TIMESTAMP WITH TIME ZONE,
  approved_by       VARCHAR2(32),
  approved_at       TIMESTAMP WITH TIME ZONE,
  locked_by         VARCHAR2(32),
  locked_at         TIMESTAMP WITH TIME ZONE,
  paid_at           TIMESTAMP WITH TIME ZONE,
  cancelled_by      VARCHAR2(32),
  cancel_reason     VARCHAR2(500),
  created_by        VARCHAR2(32),
  created_at        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
-- only one non-cancelled period per month
CREATE UNIQUE INDEX uq_payperiod_active ON payroll_periods(CASE WHEN status <> 'CANCELLED' THEN period_month END);

CREATE TABLE payrolls (
  id               VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  period_id        VARCHAR2(32) NOT NULL REFERENCES payroll_periods(id),
  employee_id      VARCHAR2(32) NOT NULL REFERENCES employees(id),
  position_name    VARCHAR2(120),
  currency         VARCHAR2(3) NOT NULL CHECK (currency IN ('USD','KHR')),
  days_present     NUMBER(4,1) DEFAULT 0,
  days_absent      NUMBER(4,1) DEFAULT 0,
  basic_salary     NUMBER(14,2) DEFAULT 0 NOT NULL,
  overtime_hours   NUMBER(7,2) DEFAULT 0 NOT NULL,
  overtime_amount  NUMBER(14,2) DEFAULT 0 NOT NULL,
  allowances       NUMBER(14,2) DEFAULT 0 NOT NULL,
  bonuses          NUMBER(14,2) DEFAULT 0 NOT NULL,
  other_income     NUMBER(14,2) DEFAULT 0 NOT NULL,
  loan_deduction   NUMBER(14,2) DEFAULT 0 NOT NULL,
  other_deductions NUMBER(14,2) DEFAULT 0 NOT NULL,
  gross_salary     NUMBER(14,2) DEFAULT 0 NOT NULL,
  net_salary       NUMBER(14,2) DEFAULT 0 NOT NULL,
  flagged          CHAR(1) DEFAULT 'N' CHECK (flagged IN ('Y','N')),
  flag_reason      VARCHAR2(300),
  payment_status   VARCHAR2(10) DEFAULT 'UNPAID' NOT NULL CHECK (payment_status IN ('UNPAID','PAID')),
  payment_date     DATE,
  payment_method   VARCHAR2(20),
  payment_currency VARCHAR2(3),
  created_at       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_payroll_emp UNIQUE (period_id, employee_id),
  CONSTRAINT ck_pay_gross CHECK (gross_salary = basic_salary + overtime_amount + allowances + bonuses + other_income),
  CONSTRAINT ck_pay_net CHECK (net_salary = gross_salary - loan_deduction - other_deductions),
  CONSTRAINT ck_pay_nonneg CHECK (net_salary >= 0)
);
CREATE INDEX ix_payroll_emp ON payrolls(employee_id);

CREATE TABLE payroll_items (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  payroll_id  VARCHAR2(32) NOT NULL REFERENCES payrolls(id) ON DELETE CASCADE,
  item_type   VARCHAR2(10) NOT NULL CHECK (item_type IN ('INCOME','DEDUCTION')),
  item_code   VARCHAR2(30) NOT NULL,
  description VARCHAR2(300),
  amount      NUMBER(14,2) NOT NULL CHECK (amount >= 0),
  ref_table   VARCHAR2(40),
  ref_id      VARCHAR2(32)
);
CREATE INDEX ix_pi_payroll ON payroll_items(payroll_id);

CREATE TABLE payslips (
  id            VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  payroll_id    VARCHAR2(32) NOT NULL REFERENCES payrolls(id),
  payslip_no    VARCHAR2(30) NOT NULL,
  verify_token  VARCHAR2(64) NOT NULL,
  issued_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_payslip_payroll UNIQUE (payroll_id),
  CONSTRAINT uq_payslip_no UNIQUE (payslip_no),
  CONSTRAINT uq_payslip_token UNIQUE (verify_token)
);

CREATE TABLE qr_verifications (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  qr_kind     VARCHAR2(20) NOT NULL CHECK (qr_kind IN ('PAYSLIP','EMPLOYEE','ATTENDANCE')),
  token_hint  VARCHAR2(12),
  result      VARCHAR2(20) NOT NULL,
  ip_address  VARCHAR2(60),
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);

-- ---------- Overtime ----------
CREATE TABLE overtime_records (
  id            VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  employee_id   VARCHAR2(32) NOT NULL REFERENCES employees(id),
  project_id    VARCHAR2(32) REFERENCES projects(id),
  work_date     DATE NOT NULL,
  start_time    VARCHAR2(5) NOT NULL,
  end_time      VARCHAR2(5) NOT NULL,
  hours         NUMBER(5,2) NOT NULL CHECK (hours > 0 AND hours <= 16),
  hourly_rate   NUMBER(12,4) NOT NULL CHECK (hourly_rate >= 0),
  multiplier    NUMBER(4,2) DEFAULT 1.5 NOT NULL CHECK (multiplier >= 1),
  amount        NUMBER(14,2) NOT NULL CHECK (amount >= 0),
  currency      VARCHAR2(3) DEFAULT 'USD' NOT NULL,
  reason        VARCHAR2(500),
  status        VARCHAR2(10) DEFAULT 'PENDING' NOT NULL CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  approved_by   VARCHAR2(32),
  approved_at   TIMESTAMP WITH TIME ZONE,
  payroll_id    VARCHAR2(32) REFERENCES payrolls(id),
  created_by    VARCHAR2(32),
  created_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_ot_emp_date ON overtime_records(employee_id, work_date);

-- ---------- Loans ----------
CREATE TABLE employee_loans (
  id                VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  loan_no           VARCHAR2(20) NOT NULL,
  employee_id       VARCHAR2(32) NOT NULL REFERENCES employees(id),
  loan_date         DATE NOT NULL,
  principal         NUMBER(14,2) NOT NULL CHECK (principal > 0),
  currency          VARCHAR2(3) DEFAULT 'USD' NOT NULL CHECK (currency IN ('USD','KHR')),
  monthly_deduction NUMBER(14,2) NOT NULL CHECK (monthly_deduction > 0),
  repaid_amount     NUMBER(14,2) DEFAULT 0 NOT NULL,
  reason            VARCHAR2(500),
  status            VARCHAR2(12) DEFAULT 'PENDING' NOT NULL
                    CHECK (status IN ('PENDING','ACTIVE','PAID','REJECTED','CANCELLED')),
  approved_by       VARCHAR2(32),
  approved_at       TIMESTAMP WITH TIME ZONE,
  created_by        VARCHAR2(32),
  created_at        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_loan_no UNIQUE (loan_no),
  CONSTRAINT ck_loan_repaid CHECK (repaid_amount >= 0 AND repaid_amount <= principal)
);
CREATE INDEX ix_loan_emp ON employee_loans(employee_id, status);

CREATE TABLE loan_repayments (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  loan_id     VARCHAR2(32) NOT NULL REFERENCES employee_loans(id),
  payroll_id  VARCHAR2(32) REFERENCES payrolls(id),
  amount      NUMBER(14,2) NOT NULL CHECK (amount > 0),
  repay_date  DATE NOT NULL,
  method      VARCHAR2(10) NOT NULL CHECK (method IN ('PAYROLL','CASH','ADJUST')),
  note        VARCHAR2(300),
  created_by  VARCHAR2(32),
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_loan_payroll UNIQUE (loan_id, payroll_id)
);

-- ---------- Vehicles & equipment ----------
CREATE TABLE vehicles (
  id               VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  code             VARCHAR2(20) NOT NULL,
  name             VARCHAR2(120) NOT NULL,
  vehicle_type     VARCHAR2(30) NOT NULL CHECK (vehicle_type IN
                   ('EXCAVATOR','BULLDOZER','MOTOR_GRADER','ROAD_ROLLER','ASPHALT_PAVER','DUMP_TRUCK',
                    'WATER_TRUCK','PICKUP','WHEEL_LOADER','BACKHOE','OTHER')),
  brand            VARCHAR2(60),
  model            VARCHAR2(60),
  plate_no         VARCHAR2(30),
  manufacture_year NUMBER(4),
  purchase_date    DATE,
  purchase_price   NUMBER(16,2),
  currency         VARCHAR2(3) DEFAULT 'USD',
  driver_id        VARCHAR2(32) REFERENCES employees(id),
  project_id       VARCHAR2(32) REFERENCES projects(id),
  location         VARCHAR2(200),
  engine_hours     NUMBER(10,1) DEFAULT 0,
  odometer_km      NUMBER(10,1) DEFAULT 0,
  service_interval_hours NUMBER(6) DEFAULT 250,
  last_service_hours NUMBER(10,1) DEFAULT 0,
  fuel_type        VARCHAR2(10) DEFAULT 'DIESEL' CHECK (fuel_type IN ('DIESEL','GASOLINE')),
  status           VARCHAR2(20) DEFAULT 'AVAILABLE' NOT NULL
                   CHECK (status IN ('AVAILABLE','IN_USE','MAINTENANCE','OUT_OF_SERVICE','RETIRED')),
  photo_url        VARCHAR2(400),
  notes            VARCHAR2(1000),
  created_at       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_vehicle_code UNIQUE (code)
);

CREATE TABLE vehicle_assignments (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  vehicle_id  VARCHAR2(32) NOT NULL REFERENCES vehicles(id),
  driver_id   VARCHAR2(32) REFERENCES employees(id),
  project_id  VARCHAR2(32) REFERENCES projects(id),
  start_date  DATE NOT NULL,
  end_date    DATE,
  assigned_by VARCHAR2(32),
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_va_vehicle ON vehicle_assignments(vehicle_id);

-- ---------- Finance ----------
CREATE TABLE expense_categories (
  id       VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  code     VARCHAR2(30) NOT NULL,
  name_en  VARCHAR2(80) NOT NULL,
  name_km  VARCHAR2(160),
  color    VARCHAR2(10),
  CONSTRAINT uq_expcat_code UNIQUE (code)
);

CREATE TABLE expenses (
  id              VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  txn_no          VARCHAR2(20) NOT NULL,
  txn_date        DATE NOT NULL,
  category_id     VARCHAR2(32) NOT NULL REFERENCES expense_categories(id),
  description     VARCHAR2(500) NOT NULL,
  amount          NUMBER(16,2) NOT NULL CHECK (amount > 0),
  currency        VARCHAR2(3) NOT NULL CHECK (currency IN ('USD','KHR')),
  exchange_rate   NUMBER(10,2) NOT NULL CHECK (exchange_rate > 0),
  payment_method  VARCHAR2(20) DEFAULT 'CASH' CHECK (payment_method IN ('CASH','BANK','ABA','ACLEDA','WING','CHEQUE','OTHER')),
  vendor          VARCHAR2(200),
  project_id      VARCHAR2(32) REFERENCES projects(id),
  vehicle_id      VARCHAR2(32) REFERENCES vehicles(id),
  receipt_doc_id  VARCHAR2(32) REFERENCES employee_documents(id),
  source          VARCHAR2(12) DEFAULT 'MANUAL' NOT NULL CHECK (source IN ('MANUAL','FUEL','MAINTENANCE','PAYROLL')),
  source_id       VARCHAR2(32),
  status          VARCHAR2(10) DEFAULT 'PENDING' NOT NULL CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  created_by      VARCHAR2(32),
  approved_by     VARCHAR2(32),
  approved_at     TIMESTAMP WITH TIME ZONE,
  reject_reason   VARCHAR2(300),
  created_at      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_expense_no UNIQUE (txn_no)
);
CREATE INDEX ix_exp_date ON expenses(txn_date);
CREATE INDEX ix_exp_proj ON expenses(project_id);
CREATE INDEX ix_exp_src ON expenses(source, source_id);

CREATE TABLE expense_attachments (
  expense_id  VARCHAR2(32) NOT NULL REFERENCES expenses(id),
  document_id VARCHAR2(32) NOT NULL REFERENCES employee_documents(id),
  CONSTRAINT pk_exp_att PRIMARY KEY (expense_id, document_id)
);

CREATE TABLE fuel_records (
  id             VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  fuel_no        VARCHAR2(20) NOT NULL,
  fuel_date      DATE NOT NULL,
  vehicle_id     VARCHAR2(32) NOT NULL REFERENCES vehicles(id),
  project_id     VARCHAR2(32) REFERENCES projects(id),
  fuel_type      VARCHAR2(10) DEFAULT 'DIESEL' NOT NULL CHECK (fuel_type IN ('DIESEL','GASOLINE')),
  liters         NUMBER(10,2) NOT NULL CHECK (liters > 0),
  unit_price     NUMBER(12,4) NOT NULL CHECK (unit_price > 0),
  total_amount   NUMBER(14,2) NOT NULL,
  currency       VARCHAR2(3) DEFAULT 'USD' NOT NULL CHECK (currency IN ('USD','KHR')),
  exchange_rate  NUMBER(10,2) NOT NULL,
  meter_reading  NUMBER(10,1),
  supplier       VARCHAR2(120),
  receipt_doc_id VARCHAR2(32) REFERENCES employee_documents(id),
  anomaly_flag   CHAR(1) DEFAULT 'N' CHECK (anomaly_flag IN ('Y','N')),
  anomaly_note   VARCHAR2(300),
  recorded_by    VARCHAR2(32),
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_fuel_no UNIQUE (fuel_no),
  CONSTRAINT ck_fuel_total CHECK (total_amount = ROUND(liters * unit_price, 2))
);
CREATE INDEX ix_fuel_vehicle ON fuel_records(vehicle_id, fuel_date);

CREATE TABLE maintenance_records (
  id                VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  maint_no          VARCHAR2(20) NOT NULL,
  vehicle_id        VARCHAR2(32) NOT NULL REFERENCES vehicles(id),
  maint_date        DATE NOT NULL,
  maint_type        VARCHAR2(20) NOT NULL CHECK (maint_type IN ('PREVENTIVE','REPAIR','INSPECTION','TIRE','OIL_CHANGE','OTHER')),
  description       VARCHAR2(1000),
  provider          VARCHAR2(160),
  spare_parts       VARCHAR2(500),
  parts_cost        NUMBER(14,2) DEFAULT 0 NOT NULL CHECK (parts_cost >= 0),
  labor_cost        NUMBER(14,2) DEFAULT 0 NOT NULL CHECK (labor_cost >= 0),
  total_cost        NUMBER(14,2) NOT NULL,
  currency          VARCHAR2(3) DEFAULT 'USD' NOT NULL CHECK (currency IN ('USD','KHR')),
  exchange_rate     NUMBER(10,2) NOT NULL,
  next_service_date DATE,
  engine_hours      NUMBER(10,1),
  downtime_days     NUMBER(5,1) DEFAULT 0,
  status            VARCHAR2(12) DEFAULT 'COMPLETED' NOT NULL CHECK (status IN ('SCHEDULED','IN_PROGRESS','COMPLETED')),
  receipt_doc_id    VARCHAR2(32) REFERENCES employee_documents(id),
  created_by        VARCHAR2(32),
  created_at        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_maint_no UNIQUE (maint_no),
  CONSTRAINT ck_maint_total CHECK (total_cost = parts_cost + labor_cost)
);
CREATE INDEX ix_maint_vehicle ON maintenance_records(vehicle_id, maint_date);

CREATE TABLE income_records (
  id             VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  income_no      VARCHAR2(20) NOT NULL,
  income_date    DATE NOT NULL,
  project_id     VARCHAR2(32) REFERENCES projects(id),
  client         VARCHAR2(200),
  description    VARCHAR2(500) NOT NULL,
  amount         NUMBER(16,2) NOT NULL CHECK (amount > 0),
  currency       VARCHAR2(3) NOT NULL CHECK (currency IN ('USD','KHR')),
  exchange_rate  NUMBER(10,2) NOT NULL,
  payment_method VARCHAR2(20) DEFAULT 'BANK',
  document_id    VARCHAR2(32) REFERENCES employee_documents(id),
  status         VARCHAR2(10) DEFAULT 'PENDING' NOT NULL CHECK (status IN ('PENDING','APPROVED','REJECTED')),
  created_by     VARCHAR2(32),
  approved_by    VARCHAR2(32),
  approved_at    TIMESTAMP WITH TIME ZONE,
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_income_no UNIQUE (income_no)
);
CREATE INDEX ix_income_date ON income_records(income_date);

-- ---------- Audit & notifications ----------
CREATE TABLE audit_logs (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  user_id     VARCHAR2(32),
  user_email  VARCHAR2(160),
  action      VARCHAR2(40) NOT NULL,
  table_name  VARCHAR2(40),
  record_id   VARCHAR2(64),
  old_values  CLOB,
  new_values  CLOB,
  ip_address  VARCHAR2(60),
  user_agent  VARCHAR2(300),
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_audit_time ON audit_logs(created_at);
CREATE INDEX ix_audit_table ON audit_logs(table_name, record_id);

-- Audit logs are append-only, even for the schema owner.
CREATE OR REPLACE TRIGGER trg_audit_logs_immutable
BEFORE UPDATE OR DELETE ON audit_logs
BEGIN
  RAISE_APPLICATION_ERROR(-20901, 'Audit logs are append-only');
END;
/

CREATE TABLE notifications (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  user_id     VARCHAR2(32) REFERENCES users(id) ON DELETE CASCADE,
  role_code   VARCHAR2(30),
  title       VARCHAR2(200) NOT NULL,
  message     VARCHAR2(1000),
  link        VARCHAR2(200),
  severity    VARCHAR2(10) DEFAULT 'INFO' CHECK (severity IN ('INFO','WARN','DANGER','SUCCESS')),
  is_read     CHAR(1) DEFAULT 'N' CHECK (is_read IN ('Y','N')),
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_notif_user ON notifications(user_id, is_read);

-- Financial history must never be deleted.
CREATE OR REPLACE TRIGGER trg_payroll_no_delete
BEFORE DELETE ON payrolls FOR EACH ROW
DECLARE v_status VARCHAR2(10);
BEGIN
  SELECT status INTO v_status FROM payroll_periods WHERE id = :OLD.period_id;
  IF v_status NOT IN ('DRAFT') THEN
    RAISE_APPLICATION_ERROR(-20902, 'Payroll rows can only be removed while the period is DRAFT');
  END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_payroll_locked
BEFORE UPDATE OF basic_salary, overtime_amount, allowances, bonuses, other_income,
                 loan_deduction, other_deductions, gross_salary, net_salary ON payrolls
FOR EACH ROW
DECLARE v_status VARCHAR2(10);
BEGIN
  SELECT status INTO v_status FROM payroll_periods WHERE id = :OLD.period_id;
  IF v_status IN ('LOCKED','PAID','CANCELLED') THEN
    RAISE_APPLICATION_ERROR(-20903, 'Payroll is locked; create an adjustment instead');
  END IF;
END;
/

CREATE OR REPLACE TRIGGER trg_no_delete_finance
BEFORE DELETE ON loan_repayments
BEGIN
  RAISE_APPLICATION_ERROR(-20904, 'Loan repayments cannot be deleted');
END;
/

CREATE OR REPLACE VIEW v_expenses_usd AS
SELECT e.*, CASE WHEN e.currency = 'KHR' THEN ROUND(e.amount / e.exchange_rate, 2) ELSE e.amount END AS amount_usd
FROM expenses e;

CREATE OR REPLACE VIEW v_income_usd AS
SELECT i.*, CASE WHEN i.currency = 'KHR' THEN ROUND(i.amount / i.exchange_rate, 2) ELSE i.amount END AS amount_usd
FROM income_records i;

EXIT
