-- =====================================================================
-- 03: Store text as Unicode (Khmer) on any database character set
-- ---------------------------------------------------------------------
-- A database created with a single-byte character set (e.g. WE8MSWIN1252,
-- the Windows default) cannot keep Khmer in VARCHAR2/CLOB: it is saved as "¿".
-- The national character set (AL16UTF16) always supports Khmer, so free-text
-- columns (names, descriptions, notes, addresses …) become NVARCHAR2 and OCR text NCLOB.
-- Codes, statuses and ids stay VARCHAR2 (always ASCII).
-- The API binds non-ASCII strings as NVARCHAR (src/db.js).
-- Khmer text that was already saved as "¿" cannot be recovered: reseed demo data
-- or re-enter it. On an AL32UTF8 database this migration is harmless.
-- =====================================================================
DECLARE
  TYPE t_tabs IS TABLE OF VARCHAR2(128);
  tabs t_tabs;
  TYPE t_set IS TABLE OF PLS_INTEGER INDEX BY VARCHAR2(300);
  is_key t_set;
  has_tmp PLS_INTEGER;
  cur SYS_REFCURSOR;
  v_name VARCHAR2(128);
  v_ddl CLOB;
  PROCEDURE run(p_sql VARCHAR2) IS BEGIN EXECUTE IMMEDIATE p_sql; END;
BEGIN
  DBMS_METADATA.SET_TRANSFORM_PARAM(DBMS_METADATA.SESSION_TRANSFORM, 'SEGMENT_ATTRIBUTES', FALSE);
  DBMS_METADATA.SET_TRANSFORM_PARAM(DBMS_METADATA.SESSION_TRANSFORM, 'SQLTERMINATOR', FALSE);

  -- 1. Function-based indexes block a type change. Their DDL is kept in a real table so that a failed
  --    run can simply be repeated without losing them.
  SELECT COUNT(*) INTO has_tmp FROM user_tables WHERE table_name = 'ZZ_MIGRATE_INDEXES';
  IF has_tmp = 0 THEN
    run('CREATE TABLE zz_migrate_indexes (index_name VARCHAR2(128), ddl CLOB)');
    run(q'[INSERT INTO zz_migrate_indexes SELECT index_name, DBMS_METADATA.GET_DDL('INDEX', index_name)
             FROM user_indexes WHERE index_type LIKE 'FUNCTION-BASED%' AND table_name NOT IN ('SCHEMA_MIGRATIONS', 'ZZ_MIGRATE_INDEXES')]');
    COMMIT;
  END IF;
  FOR i IN (SELECT index_name FROM user_indexes WHERE index_type LIKE 'FUNCTION-BASED%' AND table_name NOT IN ('SCHEMA_MIGRATIONS', 'ZZ_MIGRATE_INDEXES')) LOOP
    run('DROP INDEX "' || i.index_name || '"');
  END LOOP;

  -- 2. VARCHAR2 → NVARCHAR2 for free-text columns (names, descriptions, notes, addresses …) that are not keys.
  --    Changing a type rewrites the rows, which would fire the "append-only / locked" protection triggers, so the
  --    triggers of that one table are disabled only while its columns are converted (no data values change).
  -- Key columns (primary, foreign, unique) are looked up once: USER_CONSTRAINTS is slow on 12c.
  FOR k IN (SELECT cc.table_name, cc.column_name FROM user_cons_columns cc JOIN user_constraints uc ON uc.constraint_name = cc.constraint_name
             WHERE uc.constraint_type IN ('P', 'R', 'U')) LOOP
    is_key(k.table_name || '.' || k.column_name) := 1;
  END LOOP;
  SELECT DISTINCT tc.table_name BULK COLLECT INTO tabs
    FROM user_tab_columns tc JOIN user_tables t ON t.table_name = tc.table_name
   WHERE tc.data_type = 'VARCHAR2' AND tc.table_name NOT IN ('SCHEMA_MIGRATIONS', 'ZZ_MIGRATE_INDEXES');
  FOR ti IN 1 .. tabs.COUNT LOOP
    run('ALTER TABLE "' || tabs(ti) || '" DISABLE ALL TRIGGERS');
    BEGIN
      FOR c IN (SELECT column_name, char_length FROM user_tab_columns
                 WHERE table_name = tabs(ti) AND data_type = 'VARCHAR2' ORDER BY column_id)
      LOOP
        CONTINUE WHEN is_key.EXISTS(tabs(ti) || '.' || c.column_name);
        -- Only free text that people may type in Khmer. Status/code/enum/id columns stay VARCHAR2 so SQL that
        -- compares them with literals (CASE status WHEN 'ACTIVE' …) keeps working.
        CONTINUE WHEN NOT REGEXP_LIKE(c.column_name, '^(NAME|NAME_EN|NAME_KM|FULL_NAME|POSITION_NAME|FILE_NAME|TITLE|MESSAGE|'
          || 'DESCRIPTION|DESCRIPTION_EN|DESCRIPTION_KM|NOTE|NOTES|ANOMALY_NOTE|ADDRESS|EMERGENCY_CONTACT|LOCATION|PROVINCE|CLIENT|'
          || 'DEPARTMENT|SITE_ROLE|CHAINAGE|REASON|CANCEL_REASON|REJECT_REASON|FLAG_REASON|SUPPLIER|VENDOR|PROVIDER|SPARE_PARTS|'
          || 'BRAND|MODEL|SETTING_VALUE)$');
        run('ALTER TABLE "' || tabs(ti) || '" MODIFY ("' || c.column_name || '" NVARCHAR2(' || LEAST(c.char_length, 2000) || '))');
      END LOOP;
    EXCEPTION WHEN OTHERS THEN
      run('ALTER TABLE "' || tabs(ti) || '" ENABLE ALL TRIGGERS');
      RAISE;
    END;
    run('ALTER TABLE "' || tabs(ti) || '" ENABLE ALL TRIGGERS');
  END LOOP;

  -- 3. OCR text: CLOB → NCLOB (a LOB type cannot be modified in place).
  FOR x IN (SELECT 1 FROM user_tab_columns WHERE table_name = 'OCR_RESULTS' AND column_name = 'RAW_TEXT' AND data_type = 'CLOB') LOOP
    run('ALTER TABLE ocr_results DISABLE ALL TRIGGERS');
    run('ALTER TABLE ocr_results ADD (raw_text_n NCLOB)');
    run('UPDATE ocr_results SET raw_text_n = TO_NCLOB(raw_text)');
    run('ALTER TABLE ocr_results DROP COLUMN raw_text');
    run('ALTER TABLE ocr_results RENAME COLUMN raw_text_n TO raw_text');
    run('ALTER TABLE ocr_results ENABLE ALL TRIGGERS');
  END LOOP;

  -- 4. Recreate the indexes, then remove the helper table.
  OPEN cur FOR 'SELECT index_name, ddl FROM zz_migrate_indexes';   -- dynamic: the table is created above
  LOOP
    FETCH cur INTO v_name, v_ddl;
    EXIT WHEN cur%NOTFOUND;
    SELECT COUNT(*) INTO has_tmp FROM user_indexes WHERE index_name = v_name;
    IF has_tmp = 0 THEN EXECUTE IMMEDIATE v_ddl; END IF;
  END LOOP;
  CLOSE cur;
  run('DROP TABLE zz_migrate_indexes PURGE');

  -- Safety net: one active payroll per month (also restores it if an earlier failed run dropped it).
  SELECT COUNT(*) INTO has_tmp FROM user_indexes WHERE index_name = 'UQ_PAYPERIOD_ACTIVE';
  IF has_tmp = 0 THEN
    run(q'[CREATE UNIQUE INDEX uq_payperiod_active ON payroll_periods(CASE WHEN status <> 'CANCELLED' THEN period_month END)]');
  END IF;

  DBMS_UTILITY.COMPILE_SCHEMA(schema => USER, compile_all => FALSE);
END;
/

-- Khmer role descriptions from 02 were stored as "¿" on single-byte databases: write them again.
UPDATE roles SET description_km = 'ម្ចាស់ក្រុមហ៊ុន ឬនាយកប្រតិបត្តិ — មានសិទ្ធិគ្រប់យ៉ាងជានិច្ច' WHERE code = 'SUPER_ADMIN';
UPDATE roles SET description_km = 'អ្នកគ្រប់គ្រងការិយាល័យ — អនុម័តប្រាក់ខែ និងចំណាយ' WHERE code = 'ADMIN';
UPDATE roles SET description_km = 'បុគ្គលិក ឯកសារ វត្តមាន ម៉ោងបន្ថែម និងរៀបចំប្រាក់ខែ' WHERE code = 'HR';
UPDATE roles SET description_km = 'ចំណាយ ចំណូល ប្រាក់ខ្ចី ពិនិត្យ និងបើកប្រាក់ខែ' WHERE code = 'ACCOUNTANT';
UPDATE roles SET description_km = 'គ្រប់គ្រងគម្រោងរបស់ខ្លួន — ក្រុមការងារ គ្រឿងចក្រ ប្រេង និងផែនទី' WHERE code = 'PM';
UPDATE roles SET description_km = 'សេវាខ្លួនឯង — ស្កេនវត្តមាន មើលបង្កាន់ដៃប្រាក់ខែ និងប្រាក់ខ្ចី' WHERE code = 'EMPLOYEE';
COMMIT;
