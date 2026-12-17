// Encrypt personal-data columns that still hold plain text (rows saved before encryption, or seeded). Safe to run again.
process.env.TZ = 'Asia/Phnom_Penh';
import 'dotenv/config';
import { initPool, closePool, query, tx } from '../src/db.js';
import { SENSITIVE, sealField, fieldCryptEnabled } from '../src/lib/fieldcrypt.js';

if (!fieldCryptEnabled()) {
  console.error('DATA_ENC_KEY is not set — personal data stays unencrypted. Run: npm run data:key');
  process.exit(process.argv.includes('--if-key') ? 0 : 1); // db:seed carries on without a key
}
await initPool();
try {
  for (const [table, cols] of Object.entries(SENSITIVE)) {
    const where = cols.map((c) => `(${c} IS NOT NULL AND ${c} NOT LIKE 'enc1:%')`).join(' OR ');
    const rows = await query(`SELECT id, ${cols.join(', ')} FROM ${table} WHERE ${where}`); // values arrive decrypted/plain
    await tx(async (db) => {
      for (const r of rows) {
        const binds = { id: r.id };
        for (const c of cols) binds[c] = sealField(r[c]);
        await db.exec(`UPDATE ${table} SET ${cols.map((c) => `${c} = :${c}`).join(', ')} WHERE id = :id`, binds);
      }
    });
    console.log(`${table}: encrypted ${rows.length} row(s) (${cols.join(', ')})`);
  }
} finally { await closePool(); }
