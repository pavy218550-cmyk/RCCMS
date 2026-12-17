// Employment registration letter: the facts it states, their fingerprint, and the two digital signatures.
// Used by the HR routes (employees.js) and the employee's own routes (me.js).
import crypto from 'node:crypto';
import { z } from 'zod';
import { one, query, oracledb } from '../db.js';
import { audit, bad, notFound, nextNumber, parse } from './util.js';
import { trash } from './trash.js';

const FACTS = `
  SELECT e.id, e.emp_code, e.name_km, e.name_en, e.gender, e.dob, e.national_id, e.phone, e.address, e.join_date, e.status,
         e.basic_salary, e.allowance, e.salary_currency, e.reg_letter_no, p.name_en AS position_en, p.name_km AS position_km,
         NVL(e.department, p.department) AS department
    FROM employees e LEFT JOIN positions p ON p.id = e.position_id WHERE e.id = :id`;

// What the signatures vouch for. Changing any of these after signing marks the signature as outdated.
const KEYS = ['emp_code', 'name_km', 'name_en', 'gender', 'dob', 'national_id', 'position_en', 'department', 'join_date', 'basic_salary', 'allowance', 'salary_currency'];
const fingerprint = (f) => crypto.createHash('sha256').update(JSON.stringify(KEYS.map((k) => (f[k] == null ? '' : String(f[k]))))).digest('hex');

/** The letter for one employee. Salary lines only when withSalary. */
export async function letterFor(employeeId, { withSalary }) {
  const f = await one(FACTS, { id: employeeId });
  if (!f) throw notFound();
  const fp = fingerprint(f);
  const sigs = await query(`SELECT s.party, s.signer_name, s.signer_title, s.signed_at, s.image, s.content_sha256, u.full_name AS by_user
                              FROM employee_signatures s LEFT JOIN users u ON u.id = s.signer_user_id WHERE s.employee_id = :id`, { id: employeeId });
  const signatures = Object.fromEntries(sigs.map((s) => [s.party, {
    signer_name: s.signer_name, signer_title: s.signer_title, signed_at: s.signed_at, by_user: s.by_user,
    image: `data:image/png;base64,${s.image.toString('base64')}`, current: s.content_sha256 === fp,
  }]));
  if (!withSalary) { delete f.basic_salary; delete f.allowance; }
  return { facts: f, fingerprint: fp.slice(0, 16).toUpperCase(), signatures, complete: !!(signatures.EMPLOYEE && signatures.EMPLOYER) };
}

const signSchema = z.object({
  party: z.enum(['EMPLOYEE', 'EMPLOYER']),
  signer_name: z.string().trim().min(2, 'Type the signer\'s full name').max(160),
  signer_title: z.string().trim().max(120).optional().nullable(),
  image: z.string().max(400_000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, 'The signature must be a PNG drawing'),
});
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** Save (or replace) one party's signature. The old one goes to the recycle bin. */
export async function signLetter(db, req, employeeId, body, { onlyParty } = {}) {
  const d = parse(signSchema, body);
  if (onlyParty && d.party !== onlyParty) throw bad('You can only sign as the employee');
  const img = Buffer.from(d.image.split(',')[1], 'base64');
  if (!img.subarray(0, 8).equals(PNG) || img.length < 800) throw bad('Draw the signature first');
  const f = await db.one(`${FACTS} FOR UPDATE OF e.id`, { id: employeeId });
  if (!f) throw notFound();
  const old = await db.one('SELECT id FROM employee_signatures WHERE employee_id = :e AND party = :p', { e: employeeId, p: d.party });
  if (old) await trash(db, req, { table: 'employee_signatures', where: 'id = :id', binds: { id: old.id } }, { label: `Signature (${d.party}): ${f.emp_code} ${f.name_en}` });
  const contentHash = fingerprint(f);
  await db.exec(`INSERT INTO employee_signatures (employee_id, party, signer_name, signer_title, signer_user_id, image, image_sha256, content_sha256, ip_address, user_agent)
                 VALUES (:e, :p, :n, :t, :u, :img, :ih, :ch, :ip, :ua)`,
  { e: employeeId, p: d.party, n: d.signer_name, t: d.signer_title || null, u: req.user.id, img: { val: img, type: oracledb.BLOB },
    ih: crypto.createHash('sha256').update(img).digest('hex'), ch: contentHash, ip: req.ip?.slice(0, 60) || null, ua: (req.headers['user-agent'] || '').slice(0, 300) });
  if (!f.reg_letter_no) {
    const no = await nextNumber(db, 'employees', 'reg_letter_no', `REG-${String(f.join_date || '').slice(0, 4) || new Date().getFullYear()}-`, 4);
    await db.exec('UPDATE employees SET reg_letter_no = :n WHERE id = :id', { n: no, id: employeeId });
  }
  await audit(req, 'LETTER_SIGN', 'employees', employeeId, null, { party: d.party, signer_name: d.signer_name, content_sha256: contentHash }, db);
}
