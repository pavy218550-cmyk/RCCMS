// Document verification codes (like the "document verification" box on a bank statement).
// A document gets a number (e.g. IVP-2026-0004) and a random 6-digit code. Anyone holding the paper can check it on
// /verify-doc (type both, or scan the QR). Lookup is by SHA-256(number:code); the code itself is stored encrypted so the
// document can be printed again with the same code. FACTS is a small JSON summary shown by the check — never ID
// numbers, salaries of named people or other personal fields.
import crypto from 'node:crypto';
import { oracledb, asciiJson } from '../db.js';
import { sha256 } from './util.js';
import { sealField } from './fieldcrypt.js';

export const DOC_NO = /^[A-Z]{3}-[0-9A-Z-]{4,30}$/;
const codeHash = (docNo, code) => sha256(`${String(docNo).toUpperCase()}:${code}`);
const newCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

/**
 * Issue (or re-issue) the verification of a document.
 * One per (kind, refId) when refId is given: issuing again returns the same number and code, valid again.
 * @returns {{ doc_no, code, expires_at, status }}
 */
export async function issueVerification(db, { kind, docNo, refId = null, facts, days = 365, userId = null }) {
  if (!DOC_NO.test(docNo)) throw new Error(`Bad document number ${docNo}`);
  if (refId) {
    const old = await db.one(`SELECT id, doc_no, code, expires_at FROM doc_verifications WHERE doc_kind = :k AND ref_id = :r ORDER BY issued_at DESC FETCH FIRST 1 ROWS ONLY`, { k: kind, r: refId });
    if (old) {
      await db.exec(`UPDATE doc_verifications SET status = 'VALID', facts = :f, expires_at = GREATEST(expires_at, SYSTIMESTAMP + NUMTODSINTERVAL(:d, 'DAY')) WHERE id = :id`,
        { f: { val: asciiJson(facts), type: oracledb.CLOB }, d: days, id: old.id });
      return { doc_no: old.doc_no, code: old.code, status: 'VALID' };
    }
  }
  const code = newCode();
  await db.exec(`INSERT INTO doc_verifications (doc_kind, doc_no, code_hash, code, ref_id, facts, issued_by, expires_at)
                 VALUES (:k, :n, :h, :c, :r, :f, :u, SYSTIMESTAMP + NUMTODSINTERVAL(:d, 'DAY'))`,
  { k: kind, n: docNo, h: codeHash(docNo, code), c: sealField(code), r: refId, f: { val: asciiJson(facts), type: oracledb.CLOB }, u: userId, d: days });
  return { doc_no: docNo, code, status: 'VALID' };
}

/** The current verification of a document (with its code), or null. */
export async function verificationFor(db, kind, refId) {
  const v = await db.one(`SELECT doc_no, code, status, issued_at, expires_at FROM doc_verifications WHERE doc_kind = :k AND ref_id = :r
                           ORDER BY issued_at DESC FETCH FIRST 1 ROWS ONLY`, { k: kind, r: refId });
  return v || null;
}

export async function revokeVerification(db, kind, refId) {
  await db.exec(`UPDATE doc_verifications SET status = 'REVOKED' WHERE doc_kind = :k AND ref_id = :r`, { k: kind, r: refId });
}

/** Public check. Returns null when the number/code pair is unknown (never says which of the two was wrong). */
export async function checkVerification(db, docNo, code) {
  const no = String(docNo || '').trim().toUpperCase();
  const c = String(code || '').replace(/\D/g, '');
  if (!DOC_NO.test(no) || c.length !== 6) return null;
  const v = await db.one(`SELECT id, doc_kind, doc_no, facts, status, issued_at, expires_at,
                                 CASE WHEN expires_at < SYSTIMESTAMP THEN 'Y' ELSE 'N' END AS expired, checks
                            FROM doc_verifications WHERE code_hash = :h`, { h: codeHash(no, c) });
  if (!v) return null;
  await db.exec('UPDATE doc_verifications SET checks = checks + 1 WHERE id = :id', { id: v.id });
  let facts = {};
  try { facts = JSON.parse(v.facts); } catch { /* keep empty */ }
  return { kind: v.doc_kind, doc_no: v.doc_no, status: v.expired === 'Y' && v.status === 'VALID' ? 'EXPIRED' : v.status,
    issued_at: v.issued_at, expires_at: v.expires_at, checks: Number(v.checks) + 1, facts };
}
