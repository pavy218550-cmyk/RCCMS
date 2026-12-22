// One-off: reply-to, edit and soft-delete columns for portal chat messages (idempotent).
// Reads DATABASE_URL from .env; never prints it. max:1 pool so it does not add to the Supabase cap.
import 'dotenv/config';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) { console.error('DATABASE_URL is not set'); process.exit(1); }
const ssl = /supabase|sslmode=require|neon|render/i.test(url) ? { rejectUnauthorized: false } : undefined;
const pool = new pg.Pool({ connectionString: url, ssl, max: 1 });

try {
  await pool.query('ALTER TABLE portal_messages ADD COLUMN IF NOT EXISTS reply_to_id varchar(32) REFERENCES portal_messages(id) ON DELETE SET NULL');
  await pool.query('ALTER TABLE portal_messages ADD COLUMN IF NOT EXISTS edited_at timestamptz');
  await pool.query('ALTER TABLE portal_messages ADD COLUMN IF NOT EXISTS deleted_at timestamptz');
  console.log('portal_messages: reply/edit/delete columns ready.');
} catch (e) {
  console.error('apply-portal-message-actions failed:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
