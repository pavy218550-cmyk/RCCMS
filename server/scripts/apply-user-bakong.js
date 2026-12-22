// One-off: give every user a personal Bakong account ID column, on the live database (idempotent).
// Reads DATABASE_URL from .env; never prints it. max:1 pool so it does not add to the Supabase cap.
import 'dotenv/config';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is not set'); process.exit(1); }
const ssl = /supabase|sslmode=require|neon|render/i.test(url) ? { rejectUnauthorized: false } : undefined;
const pool = new pg.Pool({ connectionString: url, ssl, max: 1 });

try {
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS bakong_id VARCHAR(300)');
  console.log('users.bakong_id is ready.');
} catch (e) {
  console.error('apply-user-bakong failed:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
