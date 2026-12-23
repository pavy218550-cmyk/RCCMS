-- PostgreSQL versions of the PL/SQL that scripts/pg_migrate.js skips in sql/*.sql.
-- These are the dynamic "drop the old CHECK, add a wider one" blocks and the five
-- integrity triggers (append-only audit, locked / undeletable payroll, undeletable
-- loan repayments, immutable recycle bin). Runs last, after every sql/*.sql file.

-- ── Constraint relaxations ────────────────────────────────────────────────────
-- sql/04_leave_fleet.sql: widen vehicle_type (adds CAR, CONCRETE_MIXER, CRANE_TRUCK).
ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS vehicles_vehicle_type_check;
ALTER TABLE vehicles DROP CONSTRAINT IF EXISTS ck_vehicle_type;
ALTER TABLE vehicles ADD CONSTRAINT ck_vehicle_type CHECK (vehicle_type IN
  ('EXCAVATOR','BULLDOZER','MOTOR_GRADER','ROAD_ROLLER','ASPHALT_PAVER','DUMP_TRUCK','WATER_TRUCK','PICKUP',
   'WHEEL_LOADER','BACKHOE','CAR','CONCRETE_MIXER','CRANE_TRUCK','OTHER'));

-- sql/09_document_vault.sql: the base doc_type CHECK is superseded by ck_doc_type (added there),
-- so drop the narrow inline one left over from sql/01_schema.sql.
ALTER TABLE employee_documents DROP CONSTRAINT IF EXISTS employee_documents_doc_type_check;

-- sql/10_crews.sql: attendance.method gains 'CREW' (ck_att_method is added there); drop the inline one.
ALTER TABLE attendance DROP CONSTRAINT IF EXISTS attendance_method_check;

-- sql/15_field_encryption.sql: widen the columns that hold AES-GCM ciphertext (src/lib/fieldcrypt.js SENSITIVE).
-- "enc1:<base64>" is much longer than the plain value; address / emergency contact can be long free text.
ALTER TABLE employees          ALTER COLUMN national_id       TYPE varchar(300);
ALTER TABLE employees          ALTER COLUMN bank_account      TYPE varchar(300);
ALTER TABLE employees          ALTER COLUMN licence_no        TYPE varchar(300);
ALTER TABLE employees          ALTER COLUMN address           TYPE varchar(2000);
ALTER TABLE employees          ALTER COLUMN emergency_contact TYPE varchar(2000);
ALTER TABLE job_applications   ALTER COLUMN id_number         TYPE varchar(300);
ALTER TABLE job_applications   ALTER COLUMN address           TYPE varchar(2000);
ALTER TABLE employee_documents ALTER COLUMN doc_number        TYPE varchar(300);

-- ── Triggers ──────────────────────────────────────────────────────────────────
-- Audit logs are append-only, even for the schema owner.
CREATE OR REPLACE FUNCTION trg_audit_logs_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Audit logs are append-only';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON audit_logs;
CREATE TRIGGER trg_audit_logs_immutable
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION trg_audit_logs_immutable();

-- Payroll rows can only be removed while the period is DRAFT.
CREATE OR REPLACE FUNCTION trg_payroll_no_delete() RETURNS trigger AS $$
DECLARE v_status varchar;
BEGIN
  SELECT status INTO v_status FROM payroll_periods WHERE id = OLD.period_id;
  IF v_status IS DISTINCT FROM 'DRAFT' THEN
    RAISE EXCEPTION 'Payroll rows can only be removed while the period is DRAFT';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_payroll_no_delete ON payrolls;
CREATE TRIGGER trg_payroll_no_delete
  BEFORE DELETE ON payrolls
  FOR EACH ROW EXECUTE FUNCTION trg_payroll_no_delete();

-- Once a period is LOCKED/PAID/CANCELLED its payroll figures are frozen (make an adjustment instead).
CREATE OR REPLACE FUNCTION trg_payroll_locked() RETURNS trigger AS $$
DECLARE v_status varchar;
BEGIN
  SELECT status INTO v_status FROM payroll_periods WHERE id = OLD.period_id;
  IF v_status IN ('LOCKED','PAID','CANCELLED') THEN
    RAISE EXCEPTION 'Payroll is locked; create an adjustment instead';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_payroll_locked ON payrolls;
CREATE TRIGGER trg_payroll_locked
  BEFORE UPDATE OF basic_salary, overtime_amount, allowances, bonuses, other_income,
                   loan_deduction, other_deductions, gross_salary, net_salary ON payrolls
  FOR EACH ROW EXECUTE FUNCTION trg_payroll_locked();

-- Loan repayments cannot be deleted.
CREATE OR REPLACE FUNCTION trg_no_delete_finance() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Loan repayments cannot be deleted';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_no_delete_finance ON loan_repayments;
CREATE TRIGGER trg_no_delete_finance
  BEFORE DELETE ON loan_repayments
  FOR EACH ROW EXECUTE FUNCTION trg_no_delete_finance();

-- The recycle bin keeps every deleted item: rows cannot be deleted and the saved copy
-- cannot change (only the request / decision columns may move).
CREATE OR REPLACE FUNCTION trg_recycle_bin_keep() RETURNS trigger AS $$
BEGIN
  IF (TG_OP = 'DELETE')
     OR NEW.table_name IS DISTINCT FROM OLD.table_name
     OR NEW.record_id  IS DISTINCT FROM OLD.record_id
     OR NEW.deleted_by IS DISTINCT FROM OLD.deleted_by
     OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
     OR NEW.snapshot   IS DISTINCT FROM OLD.snapshot THEN
    RAISE EXCEPTION 'The recycle bin keeps every deleted item: it cannot be removed or changed';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS trg_recycle_bin_keep ON recycle_bin;
CREATE TRIGGER trg_recycle_bin_keep
  BEFORE DELETE OR UPDATE ON recycle_bin
  FOR EACH ROW EXECUTE FUNCTION trg_recycle_bin_keep();

-- ---------------------------------------------------------------------------------------------
-- Relationships that keep data (2026-12): no orphan links, and core records are never hard-deleted.
-- Every statement is idempotent so this file can run again.
-- ---------------------------------------------------------------------------------------------
DO $$
BEGIN
  -- A job application stays linked to the account that sent it; removing that account keeps the application.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_job_app_user') THEN
    ALTER TABLE job_applications ADD CONSTRAINT fk_job_app_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
  -- Who signed a registration letter.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_emp_sig_signer') THEN
    ALTER TABLE employee_signatures ADD CONSTRAINT fk_emp_sig_signer FOREIGN KEY (signer_user_id) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
END $$;

-- Customer conversations and bookings (with deposits) must not vanish if a customer account row is removed:
-- turn the ON DELETE CASCADE from portal_threads → users into RESTRICT.
DO $$
DECLARE c text;
BEGIN
  SELECT con.conname INTO c
    FROM pg_constraint con
    JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = ANY (con.conkey)
   WHERE con.conrelid = 'portal_threads'::regclass AND con.contype = 'f' AND a.attname = 'customer_id' AND con.confdeltype = 'c';
  IF c IS NOT NULL THEN
    EXECUTE format('ALTER TABLE portal_threads DROP CONSTRAINT %I', c);
    ALTER TABLE portal_threads ADD CONSTRAINT fk_portal_thread_customer FOREIGN KEY (customer_id) REFERENCES users(id) ON DELETE RESTRICT;
  END IF;
END $$;

-- Core records are kept forever: they are switched to inactive / retired / closed, never deleted.
-- (The app has no delete for them; this guards against a stray script or SQL console too.)
CREATE OR REPLACE FUNCTION trg_keep_core_record() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% records are kept for history and cannot be deleted — change the status instead', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['employees','projects','vehicles','customers','users'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_keep_core_record ON %I', t);
    EXECUTE format('CREATE TRIGGER trg_keep_core_record BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION trg_keep_core_record()', t);
  END LOOP;
END $$;
