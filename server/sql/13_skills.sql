-- 13: what each worker can do (skills, see shared/skills.js) and the look of their 3D figure.
-- Skills are used to suggest a substitute when someone is on leave or quits (e.g. who else can drive an excavator).
CREATE TABLE employee_skills (
  employee_id VARCHAR2(32) NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  skill_code  VARCHAR2(30) NOT NULL,
  added_at    TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_employee_skills PRIMARY KEY (employee_id, skill_code)
);
CREATE INDEX ix_emp_skill_code ON employee_skills(skill_code);

-- 3D figure: skin colour (hex) chosen on the profile; NULL = default.
ALTER TABLE employees ADD (skin_tone VARCHAR2(7));

-- Start from what is already known: every driver can drive a car; whoever holds a machine can operate that type.
INSERT INTO employee_skills (employee_id, skill_code)
SELECT id, 'DRIVE_CAR' FROM employees WHERE is_driver = 'Y';

INSERT INTO employee_skills (employee_id, skill_code)
SELECT DISTINCT a.driver_id,
       CASE v.vehicle_type
         WHEN 'EXCAVATOR' THEN 'EXCAVATOR' WHEN 'BACKHOE' THEN 'BACKHOE' WHEN 'BULLDOZER' THEN 'BULLDOZER'
         WHEN 'MOTOR_GRADER' THEN 'GRADER' WHEN 'ROAD_ROLLER' THEN 'ROLLER' WHEN 'ASPHALT_PAVER' THEN 'PAVER'
         WHEN 'WHEEL_LOADER' THEN 'LOADER' WHEN 'CRANE_TRUCK' THEN 'CRANE'
         WHEN 'DUMP_TRUCK' THEN 'DRIVE_TRUCK' WHEN 'WATER_TRUCK' THEN 'DRIVE_TRUCK' WHEN 'CONCRETE_MIXER' THEN 'DRIVE_TRUCK'
       END
  FROM vehicle_assignments a JOIN vehicles v ON v.id = a.vehicle_id
 WHERE a.driver_id IS NOT NULL AND v.vehicle_type NOT IN ('CAR', 'PICKUP', 'OTHER')
   AND NOT EXISTS (SELECT 1 FROM employee_skills s WHERE s.employee_id = a.driver_id AND s.skill_code =
       CASE v.vehicle_type
         WHEN 'EXCAVATOR' THEN 'EXCAVATOR' WHEN 'BACKHOE' THEN 'BACKHOE' WHEN 'BULLDOZER' THEN 'BULLDOZER'
         WHEN 'MOTOR_GRADER' THEN 'GRADER' WHEN 'ROAD_ROLLER' THEN 'ROLLER' WHEN 'ASPHALT_PAVER' THEN 'PAVER'
         WHEN 'WHEEL_LOADER' THEN 'LOADER' WHEN 'CRANE_TRUCK' THEN 'CRANE'
         WHEN 'DUMP_TRUCK' THEN 'DRIVE_TRUCK' WHEN 'WATER_TRUCK' THEN 'DRIVE_TRUCK' WHEN 'CONCRETE_MIXER' THEN 'DRIVE_TRUCK'
       END);
