-- 29: (1) each user's own page layout, per device; (2) the notification bot's subscribers;
--     (3) types & categories anyone can extend without code; (4) customers (project owners / clients).

-- (1) Box order, size and visibility of a page, for one user on one kind of device.
CREATE TABLE user_layouts (
  user_id     VARCHAR2(32) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  layout_key  VARCHAR2(40) NOT NULL,
  device      VARCHAR2(10) NOT NULL CONSTRAINT ck_layout_device CHECK (device IN ('desktop','phone')),
  config      CLOB NOT NULL CONSTRAINT ck_layout_json CHECK (config IS JSON),
  updated_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT pk_user_layouts PRIMARY KEY (user_id, layout_key, device)
);

-- (2) Chats that pressed Start in the notification bot (a private chat id is the same in every bot).
CREATE TABLE telegram_notify_chats (
  chat_id     VARCHAR2(30) PRIMARY KEY,
  active      CHAR(1) DEFAULT 'Y' NOT NULL CONSTRAINT ck_tnc_active CHECK (active IN ('Y','N')),
  started_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);

-- (3) Types & categories. A list classifies one kind of record (applies_to); every list that applies to
--     customers becomes a drop-down on the customer form and a count on the customer page, by itself.
CREATE TABLE type_lists (
  list_key    VARCHAR2(30) PRIMARY KEY CONSTRAINT ck_type_list_key CHECK (REGEXP_LIKE(list_key, '^[a-z][a-z0-9_]{1,29}$')),
  applies_to  VARCHAR2(30) NOT NULL,
  name_en     VARCHAR2(100) NOT NULL,
  name_km     NVARCHAR2(100),
  is_system   CHAR(1) DEFAULT 'N' NOT NULL CONSTRAINT ck_type_list_sys CHECK (is_system IN ('Y','N')),
  required    CHAR(1) DEFAULT 'N' NOT NULL CONSTRAINT ck_type_list_req CHECK (required IN ('Y','N')),
  sort_order  NUMBER(4) DEFAULT 0 NOT NULL,
  created_at  TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE TABLE type_items (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  list_key    VARCHAR2(30) NOT NULL REFERENCES type_lists(list_key) ON DELETE CASCADE,
  code        VARCHAR2(30) NOT NULL,
  name_en     VARCHAR2(100) NOT NULL,
  name_km     NVARCHAR2(100),
  color       VARCHAR2(9) DEFAULT '#64748b' NOT NULL,
  sort_order  NUMBER(4) DEFAULT 0 NOT NULL,
  active      CHAR(1) DEFAULT 'Y' NOT NULL CONSTRAINT ck_type_item_active CHECK (active IN ('Y','N')),
  CONSTRAINT uq_type_item UNIQUE (list_key, code)
);
-- Which item of a list a record has (one per list).
CREATE TABLE record_types (
  entity      VARCHAR2(30) NOT NULL,
  record_id   VARCHAR2(32) NOT NULL,
  list_key    VARCHAR2(30) NOT NULL REFERENCES type_lists(list_key) ON DELETE CASCADE,
  item_id     VARCHAR2(32) NOT NULL REFERENCES type_items(id),
  CONSTRAINT pk_record_types PRIMARY KEY (entity, record_id, list_key)
);
CREATE INDEX ix_record_types_item ON record_types(item_id);

-- (4) Customers.
CREATE TABLE customers (
  id              VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  customer_no     VARCHAR2(20) NOT NULL CONSTRAINT uq_customer_no UNIQUE,
  name            NVARCHAR2(200) NOT NULL,
  name_km         NVARCHAR2(200),
  contact_person  NVARCHAR2(120),
  phone           VARCHAR2(40),
  email           VARCHAR2(120),
  address         NVARCHAR2(300),
  province        VARCHAR2(80),
  tax_id          VARCHAR2(40),
  note            NVARCHAR2(1000),
  status          VARCHAR2(10) DEFAULT 'ACTIVE' NOT NULL CONSTRAINT ck_customer_status CHECK (status IN ('ACTIVE','INACTIVE')),
  created_by      VARCHAR2(32),
  created_at      TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
ALTER TABLE projects ADD (customer_id VARCHAR2(32) REFERENCES customers(id));
CREATE INDEX ix_projects_customer ON projects(customer_id);

-- Starter lists (can be renamed, extended or new ones added in the app).
INSERT INTO type_lists (list_key, applies_to, name_en, name_km, is_system, required, sort_order)
VALUES ('customer_type', 'customers', 'Customer type', UNISTR('\1794\17D2\179A\1797\17C1\1791\17A2\178F\17B7\1790\17B7\1787\1793'), 'Y', 'Y', 1);
INSERT INTO type_items (list_key, code, name_en, name_km, color, sort_order) VALUES ('customer_type', 'GOVERNMENT', 'Ministry / government', UNISTR('\1780\17D2\179A\179F\17BD\1784 / \179A\178A\17D2\178B\17B6\1797\17B7\1794\17B6\179B'), '#1d4ed8', 1);
INSERT INTO type_items (list_key, code, name_en, name_km, color, sort_order) VALUES ('customer_type', 'PROVINCE', 'Provincial / local authority', UNISTR('\179A\178A\17D2\178B\1794\17B6\179B\1781\17C1\178F\17D2\178F / \1798\17BC\179B\178A\17D2\178B\17B6\1793'), '#0891b2', 2);
INSERT INTO type_items (list_key, code, name_en, name_km, color, sort_order) VALUES ('customer_type', 'COMPANY', 'Private company', UNISTR('\1780\17D2\179A\17BB\1798\17A0\17CA\17BB\1793\17AF\1780\1787\1793'), '#16a34a', 3);
INSERT INTO type_items (list_key, code, name_en, name_km, color, sort_order) VALUES ('customer_type', 'DEV_PARTNER', 'Development partner / NGO', UNISTR('\178A\17C3\1782\17BC\17A2\1797\17B7\179C\178C\17D2\178D\1793\17CD / \17A2\1784\17D2\1782\1780\17B6\179A'), '#9333ea', 4);
INSERT INTO type_items (list_key, code, name_en, name_km, color, sort_order) VALUES ('customer_type', 'INDIVIDUAL', 'Individual', UNISTR('\1794\17BB\1782\17D2\1782\179B'), '#f59e0b', 5);
INSERT INTO type_items (list_key, code, name_en, name_km, color, sort_order) VALUES ('customer_type', 'OTHER', 'Other', UNISTR('\1795\17D2\179F\17C1\1784\17D7'), '#64748b', 9);
