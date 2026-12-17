// Encrypt documents that were stored before encryption was turned on (enc_alg IS NULL). Safe to run again.
process.env.TZ = 'Asia/Phnom_Penh';
import 'dotenv/config';
import { initPool, closePool, query, tx, oracledb } from '../src/db.js';
import { seal, vaultEnabled } from '../src/lib/vault.js';

if (!vaultEnabled()) { console.error('DOCS_ENC_KEY is not set — run: npm run vault:key'); process.exit(1); }
await initPool();
try {
  const rows = await query(`SELECT id FROM employee_documents WHERE enc_alg IS NULL AND content IS NOT NULL`);
  let n = 0;
  for (const { id } of rows) {
    await tx(async (db) => {
      const d = await db.one(`SELECT content FROM employee_documents WHERE id = :id AND enc_alg IS NULL FOR UPDATE`, { id });
      if (!d?.content) return;
      const s = seal(d.content);
      await db.exec(`UPDATE employee_documents SET content = :c, enc_alg = :a WHERE id = :id`, { c: { val: s.content, type: oracledb.BLOB }, a: s.alg, id });
      n++;
    });
  }
  console.log(`Encrypted ${n} document(s).`);
} finally { await closePool(); }
