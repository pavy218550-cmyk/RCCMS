-- 18: employment registration letter (លិខិតបញ្ជាក់ការចុះឈ្មោះចូលបម្រើការងារ) with digital signatures.
-- The employee and the company (HR) each sign once by hand on screen and type their name. Each signature keeps a
-- SHA-256 of the letter's facts at signing time, so the letter shows if the facts changed after it was signed.
ALTER TABLE employees ADD (reg_letter_no VARCHAR2(30));
CREATE UNIQUE INDEX uq_emp_reg_letter ON employees(reg_letter_no);

CREATE TABLE employee_signatures (
  id              VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  employee_id     VARCHAR2(32) NOT NULL REFERENCES employees(id),
  party           VARCHAR2(10) NOT NULL CONSTRAINT ck_sig_party CHECK (party IN ('EMPLOYEE','EMPLOYER')),
  signer_name     NVARCHAR2(160) NOT NULL,
  signer_title    NVARCHAR2(120),
  signer_user_id  VARCHAR2(32),
  image           BLOB NOT NULL,
  image_sha256    VARCHAR2(64) NOT NULL,
  content_sha256  VARCHAR2(64) NOT NULL,
  signed_at       TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  ip_address      VARCHAR2(60),
  user_agent      VARCHAR2(300),
  CONSTRAINT uq_sig_party UNIQUE (employee_id, party)
);
