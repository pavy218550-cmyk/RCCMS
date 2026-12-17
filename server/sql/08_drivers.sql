-- 08: drivers / operators and who holds each vehicle.
-- * An employee is marked as a driver (with licence number, class and expiry). Only drivers can be given a vehicle.
-- * VEHICLE_ASSIGNMENTS gets a status: one ACTIVE holder per vehicle and one ACTIVE vehicle per driver, enforced by
--   unique indexes, so two people can never hold the same vehicle and nobody holds two at once.
-- * A SUBSTITUTE driver can take over for a period (sick, leave, rest); the regular driver's row is PAUSED meanwhile
--   and becomes ACTIVE again when the substitute's period ends.
-- * New system role DRIVER (driver / machine operator): self-service like EMPLOYEE, plus taking / returning a vehicle.

ALTER TABLE employees ADD (
  is_driver      CHAR(1) DEFAULT 'N' NOT NULL CHECK (is_driver IN ('Y','N')),
  licence_no     VARCHAR2(40),
  licence_class  VARCHAR2(20),
  licence_expiry DATE
);

ALTER TABLE vehicle_assignments ADD (
  holder_role  VARCHAR2(10) DEFAULT 'PRIMARY' NOT NULL CHECK (holder_role IN ('PRIMARY','SUBSTITUTE')),
  status       VARCHAR2(10) DEFAULT 'ACTIVE' NOT NULL CHECK (status IN ('ACTIVE','PAUSED','ENDED')),
  planned_end  DATE,
  replaces_id  VARCHAR2(32) REFERENCES vehicle_assignments(id),
  reason       NVARCHAR2(300),
  ended_by     VARCHAR2(32),
  ended_at     TIMESTAMP WITH TIME ZONE
);

-- Existing history: open rows are the current holders, closed rows are history.
UPDATE vehicle_assignments SET status = CASE WHEN end_date IS NULL THEN 'ACTIVE' ELSE 'ENDED' END;
-- If old data ever left two open rows for one vehicle, keep the newest.
UPDATE vehicle_assignments a SET status = 'ENDED', end_date = NVL(end_date, TRUNC(SYSDATE))
 WHERE status = 'ACTIVE' AND EXISTS (SELECT 1 FROM vehicle_assignments b WHERE b.vehicle_id = a.vehicle_id AND b.status = 'ACTIVE'
                                       AND (b.created_at > a.created_at OR (b.created_at = a.created_at AND b.id > a.id)));

CREATE UNIQUE INDEX ux_va_vehicle_active ON vehicle_assignments (CASE WHEN status = 'ACTIVE' THEN vehicle_id END);
CREATE UNIQUE INDEX ux_va_driver_active ON vehicle_assignments (CASE WHEN status = 'ACTIVE' THEN driver_id END);
CREATE INDEX ix_va_driver ON vehicle_assignments(driver_id);

-- Mark operators / drivers, and everyone who already holds a vehicle, as drivers.
UPDATE employees e SET is_driver = 'Y'
 WHERE EXISTS (SELECT 1 FROM positions p WHERE p.id = e.position_id AND (LOWER(p.name_en) LIKE '%driver%' OR LOWER(p.name_en) LIKE '%operator%'))
    OR EXISTS (SELECT 1 FROM vehicles v WHERE v.driver_id = e.id);

INSERT INTO roles (code, name_en, name_km, sort_order, color, description_en, description_km, is_system, data_scope, perms_initialized)
SELECT 'DRIVER', 'Driver / Operator', 'អ្នកបើកបរ / ប្រតិបត្តិករ', 7, '#d97706',
       'Drives a vehicle or operates a machine: takes and returns a vehicle, QR check-in, own payslips.',
       'បើកឡាន ឬគ្រឿងចក្រ — ទទួល និងប្រគល់ឡាន ស្កេនវត្តមាន មើលប្រាក់ខែខ្លួនឯង', 'Y', 'ALL', 'N'
  FROM dual WHERE NOT EXISTS (SELECT 1 FROM roles WHERE code = 'DRIVER');
