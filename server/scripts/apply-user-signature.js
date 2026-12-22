// One-off: a saved signature per user, on the live database (idempotent).
// Reads DATABASE_URL from .env; never prints it. max:1 pool so it does not add to the Supabase cap.
import 'dotenv/config';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is not set'); process.exit(1); }
const ssl = /supabase|sslmode=require|neon|render/i.test(url) ? { rejectUnauthorized: false } : undefined;
const pool = new pg.Pool({ connectionString: url, ssl, max: 1 });

try {
  await pool.query(`CREATE TABLE IF NOT EXISTS user_signatures (
    user_id     varchar(32) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    image       text NOT NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
  )`);
  console.log('user_signatures is ready.');
} catch (e) {
  console.error('apply-user-signature failed:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
