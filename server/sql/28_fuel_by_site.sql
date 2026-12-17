-- 28: fuel is recorded per work site and job (how much one place / one job used), not per machine or crew.
-- Old records keep their machine / crew; new ones need only the project (+ site and job).
ALTER TABLE fuel_records ADD (site_id VARCHAR2(32) REFERENCES project_sites(id));
ALTER TABLE fuel_records ADD (work_order_id VARCHAR2(32) REFERENCES work_orders(id));
ALTER TABLE fuel_records ADD (work_note NVARCHAR2(200));
ALTER TABLE fuel_records DROP CONSTRAINT ck_fuel_target;
ALTER TABLE fuel_records ADD CONSTRAINT ck_fuel_target CHECK (vehicle_id IS NOT NULL OR crew_id IS NOT NULL OR project_id IS NOT NULL);
CREATE INDEX ix_fuel_place ON fuel_records(project_id, site_id, fuel_date);
