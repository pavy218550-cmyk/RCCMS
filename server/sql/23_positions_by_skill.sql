-- 23: every field job (position) is tied to the skill it needs, so hiring picks the position from the skills
-- chosen in the application, and vehicles go only to people with the matching skill. Office jobs keep skill_code NULL.
ALTER TABLE positions ADD (skill_code VARCHAR2(20));

UPDATE positions SET skill_code = 'EXCAVATOR' WHERE name_en = 'Excavator Operator';
UPDATE positions SET skill_code = 'BULLDOZER' WHERE name_en = 'Bulldozer Operator';
UPDATE positions SET skill_code = 'GRADER' WHERE name_en = 'Grader Operator';
UPDATE positions SET skill_code = 'ROLLER' WHERE name_en = 'Roller Operator';
UPDATE positions SET skill_code = 'PAVER' WHERE name_en = 'Paver Operator';
UPDATE positions SET skill_code = 'DRIVE_TRUCK' WHERE name_en = 'Truck Driver';
UPDATE positions SET skill_code = 'MECHANIC' WHERE name_en = 'Mechanic';
UPDATE positions SET skill_code = 'SURVEYOR' WHERE name_en = 'Surveyor';
UPDATE positions SET skill_code = 'FOREMAN' WHERE name_en = 'Foreman';
UPDATE positions SET skill_code = 'LABORER' WHERE name_en = 'Laborer';

-- Skills that had no position yet (Khmer written with UNISTR: this file must not depend on the client character set).
MERGE INTO positions p USING (SELECT 'Car Driver' n FROM dual) x ON (p.name_en = x.n)
  WHEN MATCHED THEN UPDATE SET p.skill_code = 'DRIVE_CAR'
  WHEN NOT MATCHED THEN INSERT (name_en, name_km, department, skill_code) VALUES ('Car Driver', UNISTR('\17A2\17D2\1793\1780\1794\17BE\1780\17A1\17B6\1793\178F\17BC\1785'), 'Transport', 'DRIVE_CAR');
MERGE INTO positions p USING (SELECT 'Backhoe Operator' n FROM dual) x ON (p.name_en = x.n)
  WHEN MATCHED THEN UPDATE SET p.skill_code = 'BACKHOE'
  WHEN NOT MATCHED THEN INSERT (name_en, name_km, department, skill_code) VALUES ('Backhoe Operator', UNISTR('\17A2\17D2\1793\1780\1794\17BE\1780\1794\17C2\1780\17A0\17BC'), 'Equipment', 'BACKHOE');
MERGE INTO positions p USING (SELECT 'Loader Operator' n FROM dual) x ON (p.name_en = x.n)
  WHEN MATCHED THEN UPDATE SET p.skill_code = 'LOADER'
  WHEN NOT MATCHED THEN INSERT (name_en, name_km, department, skill_code) VALUES ('Loader Operator', UNISTR('\17A2\17D2\1793\1780\1794\17BE\1780\17A1\17B6\1793\179F\17D2\1780\17BB\1794'), 'Equipment', 'LOADER');
MERGE INTO positions p USING (SELECT 'Crane Operator' n FROM dual) x ON (p.name_en = x.n)
  WHEN MATCHED THEN UPDATE SET p.skill_code = 'CRANE'
  WHEN NOT MATCHED THEN INSERT (name_en, name_km, department, skill_code) VALUES ('Crane Operator', UNISTR('\17A2\17D2\1793\1780\1794\17BE\1780\179F\17D2\1791\17BC\1785'), 'Equipment', 'CRANE');
MERGE INTO positions p USING (SELECT 'Welder' n FROM dual) x ON (p.name_en = x.n)
  WHEN MATCHED THEN UPDATE SET p.skill_code = 'WELDER'
  WHEN NOT MATCHED THEN INSERT (name_en, name_km, department, skill_code) VALUES ('Welder', UNISTR('\1787\17B6\1784\1795\17D2\179F\17B6\179A'), 'Workshop', 'WELDER');
MERGE INTO positions p USING (SELECT 'Electrician' n FROM dual) x ON (p.name_en = x.n)
  WHEN MATCHED THEN UPDATE SET p.skill_code = 'ELECTRICIAN'
  WHEN NOT MATCHED THEN INSERT (name_en, name_km, department, skill_code) VALUES ('Electrician', UNISTR('\1787\17B6\1784\1797\17D2\179B\17BE\1784'), 'Workshop', 'ELECTRICIAN');
MERGE INTO positions p USING (SELECT 'Mason' n FROM dual) x ON (p.name_en = x.n)
  WHEN MATCHED THEN UPDATE SET p.skill_code = 'MASON'
  WHEN NOT MATCHED THEN INSERT (name_en, name_km, department, skill_code) VALUES ('Mason', UNISTR('\1787\17B6\1784\1794\17C1\178F\17BB\1784 / \179F\17C6\178E\1784\17CB'), 'Operations', 'MASON');

CREATE UNIQUE INDEX uq_position_skill ON positions(skill_code);
