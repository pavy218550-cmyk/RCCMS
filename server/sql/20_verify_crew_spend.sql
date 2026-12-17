-- 20a: verification codes (like a bank statement's "document verification" box). A document — the interview-pass
-- letter (issued automatically when HR marks an application ACCEPTED) or a printed crew expense statement — gets a
-- number and a 6-digit code; anyone can check it on /verify-doc. Only the SHA-256 of number+code is searched;
-- the code itself is kept encrypted so the document can be printed again. FACTS is what the check shows.
CREATE TABLE doc_verifications (
  id          VARCHAR2(32) DEFAULT RAWTOHEX(SYS_GUID()) PRIMARY KEY,
  doc_kind    VARCHAR2(20) NOT NULL CONSTRAINT ck_docver_kind CHECK (doc_kind IN ('INTERVIEW_PASS','CREW_STATEMENT')),
  doc_no      VARCHAR2(40) NOT NULL CONSTRAINT uq_docver_no UNIQUE,
  code_hash   VARCHAR2(64) NOT NULL CONSTRAINT uq_docver_hash UNIQUE,
  code        VARCHAR2(200) NOT NULL,
  ref_id      VARCHAR2(32),
  facts       CLOB NOT NULL CONSTRAINT ck_docver_facts CHECK (facts IS JSON),
  status      VARCHAR2(10) DEFAULT 'VALID' NOT NULL CONSTRAINT ck_docver_status CHECK (status IN ('VALID','REVOKED')),
  issued_by   VARCHAR2(32),
  issued_at   TIMESTAMP WITH TIME ZONE DEFAULT SYSTIMESTAMP NOT NULL,
  expires_at  TIMESTAMP WITH TIME ZONE NOT NULL,
  checks      NUMBER(8) DEFAULT 0 NOT NULL
);
CREATE INDEX ix_docver_ref ON doc_verifications(doc_kind, ref_id);
CREATE SEQUENCE seq_crew_statement START WITH 1 NOCACHE;

-- 20b: an expense can be charged to a crew (monthly crew expense statement).
ALTER TABLE expenses ADD (crew_id VARCHAR2(32) REFERENCES crews(id));
CREATE INDEX ix_expense_crew ON expenses(crew_id, txn_date);

-- 20c: the recycle bin keeps every deleted item for good: its rows cannot be deleted and the saved copy cannot change
-- (only the request / decision columns move).
CREATE OR REPLACE TRIGGER trg_recycle_bin_keep
BEFORE DELETE OR UPDATE ON recycle_bin
FOR EACH ROW
BEGIN
  IF DELETING OR :NEW.table_name <> :OLD.table_name OR NVL(:NEW.record_id, '-') <> NVL(:OLD.record_id, '-')
     OR NVL(:NEW.deleted_by, '-') <> NVL(:OLD.deleted_by, '-') OR :NEW.deleted_at <> :OLD.deleted_at
     OR DBMS_LOB.COMPARE(:NEW.snapshot, :OLD.snapshot) <> 0 THEN
    RAISE_APPLICATION_ERROR(-20902, 'The recycle bin keeps every deleted item: it cannot be removed or changed');
  END IF;
END;
/
