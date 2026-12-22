-- 46: allow an optional CV file (PDF or image) on a job application.
-- Widen the file-kind constraint to include 'CV' (the PG migrator drops the old one first).
ALTER TABLE job_application_files ADD CONSTRAINT ck_job_file_kind CHECK (kind IN ('PHOTO','ID_CARD','LICENCE','CV'));
