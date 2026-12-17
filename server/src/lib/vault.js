// Encryption at rest for stored documents (ID cards, contracts...): AES-256-GCM with a key from the environment.
// Someone who copies the database (or a Data Pump backup) without the key sees only random bytes.
//
// DOCS_ENC_KEY = 32 random bytes, base64 (create it with: npm run vault:key). KEEP A COPY OF IT OUTSIDE THE SERVER:
// without the key the encrypted documents cannot be opened by anyone, including you.
import crypto from 'node:crypto';

export const ALG = 'AES-256-GCM';
const MAGIC = Buffer.from('RCV1'); // marks an encrypted blob: RCV1 | iv(12) | tag(16) | ciphertext

let cached;
function key() {
  if (cached !== undefined) return cached;
  const raw = process.env.DOCS_ENC_KEY;
  if (!raw) { cached = null; return null; }
  const k = Buffer.from(raw, 'base64');
  if (k.length !== 32) throw new Error('DOCS_ENC_KEY must be 32 bytes, base64-encoded (npm run vault:key)');
  cached = k;
  return k;
}

export const vaultEnabled = () => !!key();

/** Encrypt a file for storage. Without a key the file is stored as is (alg = null) and a warning is logged at startup. */
export function seal(buf) {
  const k = key();
  if (!k) return { content: buf, alg: null };
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, iv);
  const enc = Buffer.concat([c.update(buf), c.final()]);
  return { content: Buffer.concat([MAGIC, iv, c.getAuthTag(), enc]), alg: ALG };
}

/** Decrypt a stored file. Throws if the key is missing/wrong or the bytes were tampered with (GCM tag check). */
export function open(content, alg) {
  if (!content) return content;
  if (!alg) return content;
  if (alg !== ALG) throw new Error(`Unknown document encryption ${alg}`);
  const k = key();
  if (!k) throw Object.assign(new Error('This document is encrypted but DOCS_ENC_KEY is not configured on the server'), { status: 503 });
  if (!content.subarray(0, 4).equals(MAGIC)) throw new Error('Encrypted document has an invalid header');
  const iv = content.subarray(4, 16), tag = content.subarray(16, 32);
  const d = crypto.createDecipheriv('aes-256-gcm', k, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(content.subarray(32)), d.final()]);
}
