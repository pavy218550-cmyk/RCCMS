-- 15: room for encrypted personal data (src/lib/fieldcrypt.js).
-- These columns now hold "enc1:<base64>" (AES-256-GCM), which is longer than the plain value.
-- Each column keeps its type (VARCHAR2 or NVARCHAR2) and only grows. Then run: npm run data:encrypt
BEGIN
  FOR c IN (SELECT table_name, column_name, data_type, char_length FROM user_tab_columns
             WHERE (table_name, column_name) IN (('EMPLOYEES','NATIONAL_ID'), ('EMPLOYEES','BANK_ACCOUNT'), ('EMPLOYEES','LICENCE_NO'),
                                                 ('EMPLOYEES','ADDRESS'), ('EMPLOYEES','EMERGENCY_CONTACT'),
                                                 ('JOB_APPLICATIONS','ID_NUMBER'), ('JOB_APPLICATIONS','ADDRESS'),
                                                 ('EMPLOYEE_DOCUMENTS','DOC_NUMBER'))) LOOP
    DECLARE
      len NUMBER := CASE WHEN c.column_name IN ('ADDRESS','EMERGENCY_CONTACT') THEN 2000 ELSE 300 END;
    BEGIN
      IF c.char_length < len THEN
        EXECUTE IMMEDIATE 'ALTER TABLE ' || c.table_name || ' MODIFY (' || c.column_name || ' ' || c.data_type || '(' || len ||
                          CASE WHEN c.data_type = 'VARCHAR2' THEN ' CHAR' END || '))';
      END IF;
    END;
  END LOOP;
END;
/
