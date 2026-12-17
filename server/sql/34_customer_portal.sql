-- 34: Customer / visitor portal.
-- A new self-service sign-in role (CUSTOMER) with its own menus — nothing from the staff side.
-- A customer browses finished work (showcase) and services with indicative pricing (read-only),
-- and negotiates with the company through an in-system message thread. Staff manage the content
-- and reply from the "Customer portal" menu (module 'portal').
--
-- New customer accounts never have "photo at sign-in" on (users.login_photo defaults to 'N'); a customer
-- turns it on themselves if they want it, exactly like staff.
-- (Khmer string literals below are sent as NVARCHAR binds by scripts/migrate.js, like the DRIVER role seed.)

-- (1) The sign-in role. perms_initialized = 'Y' so the permission seeder leaves it empty:
--     customer pages are gated by the role itself, not by the staff module grid.
INSERT INTO roles (code, name_en, name_km, sort_order, color, description_en, description_km, is_system, data_scope, perms_initialized)
SELECT 'CUSTOMER', 'Customer / Visitor', 'អតិថិជន / អ្នកទស្សនា', 9, '#0ea5e9',
       'A client or visitor: browses finished projects and services (read-only) and negotiates with the company by message.',
       'អតិថិជន ឬអ្នកទស្សនា — មើលស្នាដៃ និងសេវា (មើលតែប៉ុណ្ណោះ) ហើយចរចាជាមួយក្រុមហ៊ុនតាមសារ',
       'Y', 'ALL', 'Y'
  FROM dual WHERE NOT EXISTS (SELECT 1 FROM roles WHERE code = 'CUSTOMER');

-- (2) Finished-work showcase (portfolio): what attracts a visitor to get in touch.
CREATE TABLE portal_showcase (
  id           VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  title_en     VARCHAR2(160),
  title_km     NVARCHAR2(320) NOT NULL,
  summary_en   VARCHAR2(600),
  summary_km   NVARCHAR2(600),
  body_en      CLOB,
  body_km      NCLOB,
  cover_url    VARCHAR2(500),
  location     NVARCHAR2(200),
  value_usd    NUMBER(14,2),
  completed_on DATE,
  published    CHAR(1) DEFAULT 'Y' NOT NULL CONSTRAINT ck_showcase_pub CHECK (published IN ('Y','N')),
  sort_order   NUMBER(5) DEFAULT 0,
  created_at   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  created_by   VARCHAR2(32) REFERENCES users(id)
);
CREATE INDEX ix_showcase_pub ON portal_showcase(published, sort_order);

-- (3) Services with indicative pricing (a range), the hook to start a negotiation.
CREATE TABLE portal_services (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  name_en     VARCHAR2(160),
  name_km     NVARCHAR2(320) NOT NULL,
  desc_en     VARCHAR2(1000),
  desc_km     NVARCHAR2(1000),
  image_url   VARCHAR2(500),
  unit_en     VARCHAR2(60),
  unit_km     NVARCHAR2(120),
  price_from  NUMBER(14,2),
  price_to    NUMBER(14,2),
  published   CHAR(1) DEFAULT 'Y' NOT NULL CONSTRAINT ck_service_pub CHECK (published IN ('Y','N')),
  sort_order  NUMBER(5) DEFAULT 0,
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_service_pub ON portal_services(published, sort_order);

-- (4) Negotiation threads between one customer and the company, and their messages.
CREATE TABLE portal_threads (
  id           VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  customer_id  VARCHAR2(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject      NVARCHAR2(240) NOT NULL,
  service_id   VARCHAR2(32) REFERENCES portal_services(id) ON DELETE SET NULL,
  status       VARCHAR2(10) DEFAULT 'OPEN' NOT NULL CONSTRAINT ck_thread_status CHECK (status IN ('OPEN','CLOSED')),
  unread_staff NUMBER(5) DEFAULT 0 NOT NULL,
  unread_cust  NUMBER(5) DEFAULT 0 NOT NULL,
  created_at   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  last_at      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_pthreads_cust ON portal_threads(customer_id, last_at);
CREATE INDEX ix_pthreads_status ON portal_threads(status, last_at);

CREATE TABLE portal_messages (
  id         VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  thread_id  VARCHAR2(32) NOT NULL REFERENCES portal_threads(id) ON DELETE CASCADE,
  sender_id  VARCHAR2(32) REFERENCES users(id) ON DELETE SET NULL,
  from_side  VARCHAR2(10) NOT NULL CONSTRAINT ck_pmsg_side CHECK (from_side IN ('CUSTOMER','STAFF')),
  body       NVARCHAR2(2000) NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_pmsgs_thread ON portal_messages(thread_id, created_at);

-- (5) A few sample items so the portal is not empty on first open (staff can edit or unpublish them).
INSERT INTO portal_showcase (title_en, title_km, summary_en, summary_km, location, value_usd, completed_on, sort_order)
VALUES ('National Road 3 — 12 km rehabilitation', 'ផ្លូវជាតិលេខ ៣ — វាសសាងសាឡើងវិញ ១២ គីឡូម៉ែត្រ',
        'Full-depth reconstruction with new drainage and asphalt overlay.',
        'សាងសង់ឡើងវិញពេញទំហឹង បន្ថែមប្រព័ន្ធលូថ្មី និងក្រាលកំរាលអាស្ផាល់',
        'ខេត្តកំពង់ចាម', 1850000, DATE '2025-05-20', 1);
INSERT INTO portal_showcase (title_en, title_km, summary_en, summary_km, location, value_usd, completed_on, sort_order)
VALUES ('Factory access road & yard', 'ផ្លូវចូលរោងចក្រ និងទីលាន',
        'Concrete access road, parking yard and heavy-truck turning area.',
        'ផ្លូវបេតុង ទីចតរថយន្ត និងកន្លែងបង្វិលឡានធំ',
        'ភ្នំពេញ (តំបន់សេដ្ឋកិច្ចពិសេស)', 420000, DATE '2025-08-12', 2);
INSERT INTO portal_showcase (title_en, title_km, summary_en, summary_km, location, value_usd, completed_on, sort_order)
VALUES ('Rural laterite road — 8 km', 'ផ្លូវលាំស្រុក ៨ គីឡូម៉ែត្រ',
        'All-weather laterite road connecting three villages.',
        'ផ្លូវលាំណាយគ្រប់រដូវ ភ្ជាប់បីភូមិ',
        'ខេត្តកំពង់ធំ', 240000, DATE '2025-09-01', 3);

INSERT INTO portal_services (name_en, name_km, desc_en, desc_km, unit_en, unit_km, price_from, price_to, sort_order)
VALUES ('Asphalt road construction', 'សាងសង់ផ្លូវកៅស៊ូ (Asphalt)',
        'DBST / AC surfacing, base and sub-base, drainage.',
        'កំរាលផ្ទៃ DBST/AC គ្រឹះ និងប្រព័ន្ធលូ',
        'per km', 'ក្នុង ១ គីឡូម៉ែត្រ', 120000, 180000, 1);
INSERT INTO portal_services (name_en, name_km, desc_en, desc_km, unit_en, unit_km, price_from, price_to, sort_order)
VALUES ('Concrete road / yard', 'ផ្លូវ / ទីលានបេតុង',
        'Reinforced concrete pavement for roads and yards.',
        'បេតុងពង្រឹងសម្រាប់ផ្លូវ និងទីលាន',
        'per m2', 'ក្នុង ១ ម៉ែត្រការ៉េ', 18, 32, 2);
INSERT INTO portal_services (name_en, name_km, desc_en, desc_km, unit_en, unit_km, price_from, price_to, sort_order)
VALUES ('Machine rental (excavator / roller)', 'ជួលគ្រឿងចក្រ (ប៉ែលគាស់ / រ៉ូឡឺ)',
        'Daily or monthly hire with operator and fuel options.',
        'ជួលតាមថ្ងៃ ឬខែ ជ្រើសបានអ្នកបើកបរ និងប្រេង',
        'per day', 'ក្នុង ១ ថ្ងៃ', 180, 650, 3);
