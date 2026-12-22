// One-off: a clear pay-out date on crew payouts (idempotent).
// Reads DATABASE_URL from .env; never prints it. max:1 pool so it does not add to the Supabase cap.
import 'dotenv/config';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is not set'); process.exit(1); }
const ssl = /supabase|sslmode=require|neon|render/i.test(url) ? { rejectUnauthorized: false } : undefined;
const pool = new pg.Pool({ connectionString: url, ssl, max: 1 });

try {
  await pool.query('ALTER TABLE crew_payouts ADD COLUMN IF NOT EXISTS pay_date date');
  console.log('crew_payouts.pay_date is ready.');
} catch (e) {
  console.error('apply-crew-payout-date failed:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
