// Create (or promote) one SUPER_ADMIN account on a fresh database — used after `db:reset` when you do NOT
// want the demo seed, just an empty system with a single administrator to sign in and enter real data.
//
//   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='Temp#Pass1' node scripts/bootstrap-admin.js
//
// ADMIN_EMAIL is read from the environment (never hard-coded); the account is forced to change its password
// at first sign-in (must_change_password = 'Y'). The email is not printed.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { initPool, one, exec, tx, closePool } from '../src/db.js';
import { seedReference } from './reference-data.js';

const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
const name = process.env.ADMIN_NAME || 'Administrator';
if (!email || !password) { console.error('Set ADMIN_EMAIL and ADMIN_PASSWORD.'); process.exit(1); }

await initPool();
await tx((db) => seedReference(db)); // roles + default permissions + company settings + positions + categories
console.log('Reference data ready (roles, permissions, settings).');
const hash = await bcrypt.hash(password, 12);
const existing = await one('SELECT id FROM users WHERE email = :e', { e: email });
if (existing) {
  await exec(`UPDATE users SET role_code = 'SUPER_ADMIN', password_hash = :h, status = 'ACTIVE',
                 must_change_password = 'Y', token_version = token_version + 1 WHERE id = :id`, { h: hash, id: existing.id });
  console.log('Existing account promoted to SUPER_ADMIN and password reset.');
} else {
  await exec(`INSERT INTO users (email, full_name, password_hash, role_code, must_change_password)
              VALUES (:e, :n, :h, 'SUPER_ADMIN', 'Y')`, { e: email, n: name, h: hash });
  console.log('Created a SUPER_ADMIN account.');
}
await closePool();
