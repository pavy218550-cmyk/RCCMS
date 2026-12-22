// Field-level encryption at rest for personal data in table rows (ID numbers, bank accounts, addresses...).
// AES-256-GCM with DATA_ENC_KEY (32 random bytes, base64; create it with: npm run data:key).
//
// A stored value looks like  enc1:<base64url(iv | tag | ciphertext)>  so someone who copies the database or a
// backup sees only random text. Values are encrypted where they are written (crud.js and the few direct INSERTs)
// and decrypted automatically for every query result in db.js, so the rest of the code sees plain text.
// Encrypted columns cannot be searched with LIKE: they are left out of the search lists.
//
// KEEP A COPY OF DATA_ENC_KEY OUTSIDE THE SERVER: without it the encrypted fields cannot be read by anyone.
import crypto from 'node:crypto';

const PREFIX = 'enc1:';

/** Columns stored encrypted, per table. */
export const SENSITIVE = {
  employees: ['national_id', 'bank_account', 'bakong_id', 'address', 'emergency_contact', 'licence_no'],
  job_applications: ['id_number', 'address', 'bakong_id'],
  employee_documents: ['doc_number'],
  user_face_profiles: ['template'],
};
export const SENSITIVE_KEYS = new Set(Object.values(SENSITIVE).flat());

let cached;
function key() {
  if (cached !== undefined) return cached;
  const raw = process.env.DATA_ENC_KEY;
  if (!raw) { cached = null; return null; }
  const k = Buffer.from(raw, 'base64');
  if (k.length !== 32) throw new Error('DATA_ENC_KEY must be 32 bytes, base64-encoded (npm run data:key)');
  cached = k;
  return k;
}

export const fieldCryptEnabled = () => !!key();
export const isSealed = (v) => typeof v === 'string' && v.startsWith(PREFIX);

/** Encrypt one value. Empty values and already-encrypted values are returned unchanged; without a key, so is everything. */
export function sealField(v) {
  if (v == null || v === '' || isSealed(v)) return v;
  const k = key();
  if (!k) return v;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const enc = Buffer.concat([c.update(String(v), 'utf8'), c.final()]);
  return PREFIX + Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64url');
}

let warned = false;
/** Decrypt one value. Plain values pass through. A value that cannot be decrypted (missing/wrong key, tampering) becomes null. */
export function openField(v) {
  if (!isSealed(v)) return v;
  const k = key();
  try {
    if (!k) throw new Error('DATA_ENC_KEY is not configured');
    const b = Buffer.from(v.slice(PREFIX.length), 'base64url');
    const d = crypto.createDecipheriv('aes-256-gcm', k, b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch (e) {
    if (!warned) { console.error(`Encrypted field could not be decrypted: ${e.message}`); warned = true; }
    return null;
  }
}

/** Copy of a row/bind object with this table's sensitive columns encrypted. */
export function sealRow(table, data) {
  const cols = SENSITIVE[table];
  if (!cols || !data) return data;
  const out = { ...data };
  for (const c of cols) if (c in out) out[c] = sealField(out[c]);
  return out;
}
