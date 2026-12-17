-- 12: machines belong to a crew, and fuel is planned and handed out per crew instead of per vehicle.
-- * VEHICLES.CREW_ID: the crew that works with this machine (at most one crew).
-- * FUEL_RATE_LPH: liters per working hour; NULL = the usual rate for its type (see server/src/lib/fuelplan.js).
-- * HOURS_PER_DAY: normal working hours a day, used for the crew's daily fuel need.
-- * FUEL_RECORDS: a record is for one vehicle OR for a whole crew (one fill-up for the crew's machines).
ALTER TABLE vehicles ADD (
  crew_id        VARCHAR2(32) REFERENCES crews(id),
  fuel_rate_lph  NUMBER(6,2),
  hours_per_day  NUMBER(4,1) DEFAULT 8 NOT NULL
);
ALTER TABLE vehicles ADD CONSTRAINT ck_veh_fuel_rate CHECK (fuel_rate_lph IS NULL OR fuel_rate_lph > 0);
ALTER TABLE vehicles ADD CONSTRAINT ck_veh_hours_day CHECK (hours_per_day > 0 AND hours_per_day <= 24);
CREATE INDEX ix_vehicle_crew ON vehicles(crew_id);

ALTER TABLE fuel_records ADD (crew_id VARCHAR2(32) REFERENCES crews(id));
ALTER TABLE fuel_records MODIFY (vehicle_id NULL);
ALTER TABLE fuel_records ADD CONSTRAINT ck_fuel_target CHECK (vehicle_id IS NOT NULL OR crew_id IS NOT NULL);
CREATE INDEX ix_fuel_crew ON fuel_records(crew_id, fuel_date);
