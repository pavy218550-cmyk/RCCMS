-- Document store: who may open each document, encryption at rest, more employment document types.
--   privacy STAFF      = HR / admin roles with "documents.view", and the employee
--           RESTRICTED = roles with "documents.restricted", and the employee
--           PRIVATE    = only the employee (nobody else, not even Super Admin, can open it)
ALTER TABLE employee_documents ADD (
  privacy     VARCHAR2(12) DEFAULT 'STAFF' NOT NULL,
  enc_alg     VARCHAR2(20),
  notes       NVARCHAR2(500),
  updated_at  TIMESTAMP WITH TIME ZONE
);

ALTER TABLE employee_documents ADD CONSTRAINT ck_doc_privacy CHECK (privacy IN ('STAFF','RESTRICTED','PRIVATE'));

-- Private documents must belong to an employee (otherwise nobody could ever open them).
ALTER TABLE employee_documents ADD CONSTRAINT ck_doc_private_owner CHECK (privacy <> 'PRIVATE' OR employee_id IS NOT NULL);

-- Replace the unnamed doc_type check with a named one that has the new employment document types.
-- (Drops every check on DOC_TYPE, including NOT NULL, then puts NOT NULL back: no need to read the LONG search condition.)
BEGIN
  FOR c IN (SELECT uc.constraint_name FROM user_constraints uc JOIN user_cons_columns cc ON cc.constraint_name = uc.constraint_name
             WHERE uc.table_name = 'EMPLOYEE_DOCUMENTS' AND uc.constraint_type = 'C' AND cc.column_name = 'DOC_TYPE') LOOP
    EXECUTE IMMEDIATE 'ALTER TABLE employee_documents DROP CONSTRAINT ' || c.constraint_name;
  END LOOP;
END;
/

ALTER TABLE employee_documents MODIFY (doc_type NOT NULL);

ALTER TABLE employee_documents ADD CONSTRAINT ck_doc_type CHECK (doc_type IN
  ('NATIONAL_ID','FOREIGN_ID','PASSPORT','DRIVING_LICENSE','FAMILY_BOOK','BIRTH_CERTIFICATE','CV','CERTIFICATE',
   'MEDICAL','CONTRACT','BANK_BOOK','POLICE_RECORD','FUEL_RECEIPT','MAINTENANCE_INVOICE','EXPENSE_RECEIPT','PHOTO','OTHER'));

CREATE INDEX ix_doc_privacy ON employee_documents(employee_id, privacy);
