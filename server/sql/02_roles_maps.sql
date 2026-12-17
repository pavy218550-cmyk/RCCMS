-- v2: editable role permissions, custom roles with data scope, project routes and work sites on the map.

-- ---------- Roles & permissions ----------
ALTER TABLE roles ADD (
  description_en    VARCHAR2(300),
  description_km    VARCHAR2(600),
  data_scope        VARCHAR2(20) DEFAULT 'ALL' NOT NULL CHECK (data_scope IN ('ALL','OWN_PROJECTS')),
  color             VARCHAR2(9) DEFAULT '#2563eb',
  is_system         CHAR(1) DEFAULT 'N' NOT NULL CHECK (is_system IN ('Y','N')),
  perms_initialized CHAR(1) DEFAULT 'N' NOT NULL CHECK (perms_initialized IN ('Y','N')),
  created_at        TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP
);

-- The v1 table only had view/edit/approve and was never used at runtime.
DROP TABLE permissions CASCADE CONSTRAINTS PURGE;

CREATE TABLE role_permissions (
  role_code  VARCHAR2(30) NOT NULL REFERENCES roles(code) ON DELETE CASCADE,
  perm_key   VARCHAR2(60) NOT NULL,
  CONSTRAINT pk_role_permissions PRIMARY KEY (role_code, perm_key)
);

-- ---------- Projects on the map ----------
ALTER TABLE projects ADD (
  route_geojson   CLOB,
  map_zoom        NUMBER(4,1)
);

CREATE TABLE project_sites (
  id             VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  project_id     VARCHAR2(32) NOT NULL REFERENCES projects(id),
  name           VARCHAR2(200) NOT NULL,
  name_km        VARCHAR2(300),
  site_type      VARCHAR2(20) DEFAULT 'ROAD_SECTION' NOT NULL
                 CHECK (site_type IN ('ROAD_SECTION','BRIDGE','CULVERT','DRAINAGE','INTERSECTION','CAMP','QUARRY','BATCH_PLANT','STOCKPILE','OTHER')),
  latitude       NUMBER(9,6) NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude      NUMBER(9,6) NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  chainage       VARCHAR2(40),
  description    VARCHAR2(1000),
  status         VARCHAR2(20) DEFAULT 'PLANNED' NOT NULL CHECK (status IN ('PLANNED','IN_PROGRESS','DONE','ON_HOLD','CANCELLED')),
  progress       NUMBER(5,2) DEFAULT 0 NOT NULL CHECK (progress BETWEEN 0 AND 100),
  planned_start  DATE,
  planned_end    DATE,
  responsible_id VARCHAR2(32) REFERENCES employees(id),
  created_by     VARCHAR2(32),
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  updated_at     TIMESTAMP WITH TIME ZONE
);
CREATE INDEX ix_sites_project ON project_sites(project_id);

-- Upgrading an existing v1 database: mark built-in roles and describe them.
UPDATE roles SET is_system = 'Y', color = '#0f2747', description_en = 'Owner / general director. Always has every permission.', description_km = 'ម្ចាស់ក្រុមហ៊ុន ឬនាយកប្រតិបត្តិ — មានសិទ្ធិគ្រប់យ៉ាងជានិច្ច' WHERE code = 'SUPER_ADMIN';
UPDATE roles SET is_system = 'Y', color = '#2563eb', description_en = 'Office manager: approves payroll and spending, manages operations.', description_km = 'អ្នកគ្រប់គ្រងការិយាល័យ — អនុម័តប្រាក់ខែ និងចំណាយ' WHERE code = 'ADMIN';
UPDATE roles SET is_system = 'Y', color = '#0d9488', description_en = 'Employees, documents, attendance, overtime and payroll preparation.', description_km = 'បុគ្គលិក ឯកសារ វត្តមាន ម៉ោងបន្ថែម និងរៀបចំប្រាក់ខែ' WHERE code = 'HR';
UPDATE roles SET is_system = 'Y', color = '#9333ea', description_en = 'Expenses, income, loans, payroll review and payment.', description_km = 'ចំណាយ ចំណូល ប្រាក់ខ្ចី ពិនិត្យ និងបើកប្រាក់ខែ' WHERE code = 'ACCOUNTANT';
UPDATE roles SET is_system = 'Y', color = '#f59e0b', data_scope = 'OWN_PROJECTS', description_en = 'Runs own projects: site team, equipment, fuel, site attendance and the map.', description_km = 'គ្រប់គ្រងគម្រោងរបស់ខ្លួន — ក្រុមការងារ គ្រឿងចក្រ ប្រេង និងផែនទី' WHERE code = 'PM';
UPDATE roles SET is_system = 'Y', color = '#64748b', description_en = 'Self-service: QR check-in, own payslips and loans.', description_km = 'សេវាខ្លួនឯង — ស្កេនវត្តមាន មើលបង្កាន់ដៃប្រាក់ខែ និងប្រាក់ខ្ចី' WHERE code = 'EMPLOYEE';
COMMIT;
