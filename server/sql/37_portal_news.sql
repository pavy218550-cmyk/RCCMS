-- Customer-portal content that staff/admin post and visitors then see:
--   * news  — company updates shown in the "News" section and page
--   * partners — equipment/brand partners shown in a logos strip
--   * testimonials — client quotes shown on the home page
-- (Khmer literals in the INSERTs are sent as NVARCHAR binds by scripts/migrate.js.)

CREATE TABLE portal_news (
  id           VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  title_en     VARCHAR2(200),
  title_km     NVARCHAR2(400) NOT NULL,
  excerpt_en   VARCHAR2(600),
  excerpt_km   NVARCHAR2(600),
  body_en      NCLOB,
  body_km      NCLOB,
  image_url    VARCHAR2(500),
  published    CHAR(1) DEFAULT 'Y' NOT NULL CONSTRAINT ck_news_pub CHECK (published IN ('Y','N')),
  sort_order   NUMBER(5) DEFAULT 0,
  published_on DATE DEFAULT SYSDATE,
  created_at   TIMESTAMP DEFAULT SYSTIMESTAMP,
  created_by   VARCHAR2(32) REFERENCES users(id)
);
CREATE INDEX ix_news_pub ON portal_news(published, published_on);

CREATE TABLE portal_partners (
  id         VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  name       VARCHAR2(120) NOT NULL,
  logo_url   VARCHAR2(500),
  website    VARCHAR2(300),
  published  CHAR(1) DEFAULT 'Y' NOT NULL CONSTRAINT ck_partner_pub CHECK (published IN ('Y','N')),
  sort_order NUMBER(5) DEFAULT 0,
  created_at TIMESTAMP DEFAULT SYSTIMESTAMP
);
CREATE INDEX ix_partner_pub ON portal_partners(published, sort_order);

CREATE TABLE portal_testimonials (
  id         VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  author     NVARCHAR2(200) NOT NULL,
  role_en    VARCHAR2(160),
  role_km    NVARCHAR2(320),
  quote_en   VARCHAR2(1000),
  quote_km   NVARCHAR2(1000),
  photo_url  VARCHAR2(500),
  rating     NUMBER(1) DEFAULT 5,
  published  CHAR(1) DEFAULT 'Y' NOT NULL CONSTRAINT ck_testi_pub CHECK (published IN ('Y','N')),
  sort_order NUMBER(5) DEFAULT 0,
  created_at TIMESTAMP DEFAULT SYSTIMESTAMP
);
CREATE INDEX ix_testi_pub ON portal_testimonials(published, sort_order);

-- ---- sample news ----
INSERT INTO portal_news (title_en, title_km, excerpt_en, excerpt_km, published_on, sort_order)
VALUES ('National Road No.9 upgrade begins',
        'ចាប់ផ្ដើមកែលម្អផ្លូវជាតិលេខ ៩',
        'Work has started on widening and resurfacing a key stretch of National Road No.9.',
        'ការងារបានចាប់ផ្ដើមពង្រីក និងកៅស៊ូផ្លូវជាតិលេខ ៩ ចំណុចសំខាន់មួយ។', DATE '2026-12-12', 1);
INSERT INTO portal_news (title_en, title_km, excerpt_en, excerpt_km, published_on, sort_order)
VALUES ('Provincial road reaches 80% progress',
        'ផ្លូវខេត្តសាងសង់បានរីកចម្រើន ៨០%',
        'Our provincial road project is now 80% complete and on schedule.',
        'គម្រោងផ្លូវខេត្តរបស់យើងឥឡូវសម្រេចបាន ៨០% ហើយទាន់ពេលវេលា។', DATE '2026-12-05', 2);
INSERT INTO portal_news (title_en, title_km, excerpt_en, excerpt_km, published_on, sort_order)
VALUES ('Company adds new heavy machinery',
        'ក្រុមហ៊ុនបន្ថែមគ្រឿងចក្រធុនធ្ងន់ថ្មី',
        'We expanded our fleet with new excavators and rollers to serve more projects.',
        'យើងបានបន្ថែមយានយន្តកកាយ និងរ៉ូឡូថ្មី ដើម្បីបម្រើគម្រោងកាន់តែច្រើន។', DATE '2026-11-28', 3);

-- ---- sample partners (equipment brands) ----
INSERT INTO portal_partners (name, sort_order) VALUES ('CAT', 1);
INSERT INTO portal_partners (name, sort_order) VALUES ('KOMATSU', 2);
INSERT INTO portal_partners (name, sort_order) VALUES ('HITACHI', 3);
INSERT INTO portal_partners (name, sort_order) VALUES ('VOLVO', 4);
INSERT INTO portal_partners (name, sort_order) VALUES ('SANY', 5);
INSERT INTO portal_partners (name, sort_order) VALUES ('KOBELCO', 6);

-- ---- sample testimonials ----
INSERT INTO portal_testimonials (author, role_en, role_km, quote_en, quote_km, rating, sort_order)
VALUES ('សុខ វិសាល', 'Business owner', 'ម្ចាស់អាជីវកម្ម',
        'They finished our factory access road ahead of schedule. Clean work and a fair price.',
        'ពួកគេបានបញ្ចប់ផ្លូវចូលរោងចក្ររបស់យើងមុនកាលកំណត់។ ការងារស្អាត និងតម្លៃសមរម្យ។', 5, 1);
INSERT INTO portal_testimonials (author, role_en, role_km, quote_en, quote_km, rating, sort_order)
VALUES ('Chan Dara', 'Commune officer', 'មន្ត្រីឃុំ',
        'Our village road is finally smooth. The team kept us updated the whole time.',
        'ផ្លូវភូមិយើងឥឡូវរលោងហើយ។ ក្រុមការងារធ្វើបច្ចុប្បន្នភាពឱ្យយើងពេញមួយពេល។', 5, 2);
INSERT INTO portal_testimonials (author, role_en, role_km, quote_en, quote_km, rating, sort_order)
VALUES ('Lim Sophea', 'Property developer', 'អ្នកអភិវឌ្ឍន៍អចលនទ្រព្យ',
        'Great drainage and concrete yard work. Will hire them again for the next phase.',
        'ការងារលូ និងទីលានបេតុងល្អ។ នឹងជួលពួកគេម្ដងទៀតសម្រាប់ដំណាក់កាលបន្ទាប់។', 5, 3);
