// One-off: create the user_face_profiles table on the live database (idempotent).
// Reads DATABASE_URL from .env; never prints it. Safe to run more than once.
import 'dotenv/config';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is not set'); process.exit(1); }
const ssl = /supabase|sslmode=require|neon|render/i.test(url) ? { rejectUnauthorized: false } : undefined;
const pool = new pg.Pool({ connectionString: url, ssl });

const ddl = `CREATE TABLE IF NOT EXISTS user_face_profiles (
  user_id      varchar(32) PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  template     text NOT NULL,
  samples      numeric(2) DEFAULT 1 NOT NULL,
  enabled      char(1) DEFAULT 'Y' NOT NULL CHECK (enabled IN ('Y','N')),
  created_at   timestamptz DEFAULT now() NOT NULL,
  updated_at   timestamptz,
  last_used_at timestamptz
)`;

try {
  await pool.query(ddl);
  const n = await pool.query('SELECT count(*)::int AS c FROM user_face_profiles');
  console.log('user_face_profiles ready; rows =', n.rows[0].c);
} catch (e) {
  console.error('apply-face failed:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
