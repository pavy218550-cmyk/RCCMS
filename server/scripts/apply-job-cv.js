// One-off: allow an optional CV file on job applications, on the live database (idempotent).
// Widens job_application_files.kind to include 'CV'. Reads DATABASE_URL from .env; never prints it.
// max:1 pool so it does not add to the Supabase connection cap while the server is running.
import 'dotenv/config';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is not set'); process.exit(1); }
const ssl = /supabase|sslmode=require|neon|render/i.test(url) ? { rejectUnauthorized: false } : undefined;
const pool = new pg.Pool({ connectionString: url, ssl, max: 1 });

try {
  await pool.query('ALTER TABLE job_application_files DROP CONSTRAINT IF EXISTS ck_job_file_kind');
  await pool.query("ALTER TABLE job_application_files ADD CONSTRAINT ck_job_file_kind CHECK (kind IN ('PHOTO','ID_CARD','LICENCE','CV'))");
  console.log("job_application_files.kind now allows 'CV'.");
} catch (e) {
  console.error('apply-job-cv failed:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
