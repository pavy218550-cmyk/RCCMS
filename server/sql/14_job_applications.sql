-- 14: job applications (ពាក្យស្នើសុំការងារ) from the public web page or the Telegram bot.
-- The applicant says first what they can do (skills, shared/skills.js), then sends a selfie and a photo of their
-- ID card or driving licence. HR reviews in the app or in Telegram; "Hire" opens the new-employee form pre-filled.
-- Photos are encrypted at rest like the document vault (enc_alg).
CREATE SEQUENCE seq_job_app START WITH 1 NOCACHE;

CREATE TABLE job_applications (
  id               VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  app_no           VARCHAR2(20) NOT NULL CONSTRAINT uq_job_app_no UNIQUE,
  source           VARCHAR2(10) DEFAULT 'WEB' NOT NULL CONSTRAINT ck_job_app_src CHECK (source IN ('WEB','TELEGRAM')),
  full_name        NVARCHAR2(200) NOT NULL,
  name_en          VARCHAR2(120),
  gender           VARCHAR2(10) CONSTRAINT ck_job_app_gender CHECK (gender IN ('MALE','FEMALE','OTHER')),
  dob              DATE,
  phone            VARCHAR2(30) NOT NULL,
  address          NVARCHAR2(400),
  skills           VARCHAR2(400),
  experience_years NUMBER(3),
  id_doc_type      VARCHAR2(20) CONSTRAINT ck_job_app_doc CHECK (id_doc_type IN ('NATIONAL_ID','DRIVING_LICENSE')),
  id_number        VARCHAR2(60),
  licence_class    VARCHAR2(20),
  licence_expiry   DATE,
  note             NVARCHAR2(1000),
  telegram_chat_id VARCHAR2(30),
  telegram_user    VARCHAR2(80),
  status           VARCHAR2(12) DEFAULT 'NEW' NOT NULL
                   CONSTRAINT ck_job_app_status CHECK (status IN ('NEW','REVIEWING','ACCEPTED','REJECTED','HIRED')),
  decided_by       VARCHAR2(32),
  decided_at       TIMESTAMP WITH TIME ZONE,
  decision_note    NVARCHAR2(500),
  employee_id      VARCHAR2(32) REFERENCES employees(id),
  ip_address       VARCHAR2(60),
  created_at       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL
);
CREATE INDEX ix_job_app_status ON job_applications(status, created_at);
CREATE INDEX ix_job_app_phone ON job_applications(phone);

CREATE TABLE job_application_files (
  id             VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  application_id VARCHAR2(32) NOT NULL REFERENCES job_applications(id) ON DELETE CASCADE,
  kind           VARCHAR2(12) NOT NULL CONSTRAINT ck_job_file_kind CHECK (kind IN ('PHOTO','ID_CARD','LICENCE')),
  mime_type      VARCHAR2(40) NOT NULL,
  content        BLOB NOT NULL,
  enc_alg        VARCHAR2(20),
  created_at     TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  CONSTRAINT uq_job_file UNIQUE (application_id, kind)
);
