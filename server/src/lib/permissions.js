// Role permissions. Admins edit them in the app (table ROLE_PERMISSIONS); the API checks them on every request.
// SUPER_ADMIN always has every permission so nobody can lock the company out of its own system.
import { query } from '../db.js';
import { features } from './features.js';

export const SYSTEM_ROLES = ['SUPER_ADMIN', 'ADMIN', 'HR', 'ACCOUNTANT', 'PM', 'EMPLOYEE', 'DRIVER', 'CUSTOMER'];
/** @deprecated kept for older imports; roles are now stored in the ROLES table. */
export const ROLES = SYSTEM_ROLES;

// Modules and their actions live in shared/modules.js (one list for the server, the role grid and the module switches).
import { MODULES } from '../../../shared/modules.js';
export { MODULES };
export const ALL_KEYS = Object.entries(MODULES).flatMap(([m, acts]) => acts.map((a) => `${m}.${a}`));

const SA = 'SUPER_ADMIN', AD = 'ADMIN', HR = 'HR', AC = 'ACCOUNTANT', PM = 'PM', EM = 'EMPLOYEE', DR = 'DRIVER';
// Factory defaults ("reset to default"). Each role gets only its own job — separation of duties:
//  HR prepares people & payroll · Accountant checks and pays money · PM runs sites and machines ·
//  Admin runs the office (logins, notices, people records — read only, no money, no sites) ·
//  Super Admin (the director) gives the final approval of money · Employees and drivers only use "My page".
//  Only the Super Admin can change what a role may do (users.roles).
const D = {
  'dashboard.view': [SA, AD, HR, AC, PM],
  // People
  'employees.view': [SA, AD, HR], 'employees.edit': [SA, HR], 'employees.salary': [SA, HR, AC], 'employees.export': [SA, AD, HR],
  'recruitment.view': [SA, AD, HR], 'recruitment.edit': [SA, HR],
  'documents.view': [SA, AD, HR], 'documents.edit': [SA, HR], 'documents.approve': [SA, HR],
  // Open documents marked RESTRICTED (PRIVATE ones are only ever opened by their owner, whatever the role).
  'documents.restricted': [SA, HR],
  'attendance.view': [SA, AD, HR, PM], 'attendance.edit': [SA, HR, PM], 'attendance.approve': [SA, HR], 'attendance.export': [SA, HR, PM],
  'leave.view': [SA, AD, HR], 'leave.edit': [SA, HR], 'leave.approve': [SA, HR], 'leave.export': [SA, HR],
  'overtime.view': [SA, HR, AC, PM], 'overtime.edit': [SA, HR, PM], 'overtime.approve': [SA, HR], 'overtime.export': [SA, HR, AC],
  'announcements.view': [SA, AD, HR], 'announcements.edit': [SA, AD, HR],
  // Crews: foremen run their own crew without any of these (checked by employee link); these are for managers.
  'crews.view': [SA, AD, HR, AC, PM], 'crews.edit': [SA, HR, PM], 'crews.approve': [SA, AC],
  // Money: HR prepares → Accountant reviews → Super Admin (director) approves → Accountant pays.
  'payroll.view': [SA, HR, AC], 'payroll.edit': [SA, HR], 'payroll.review': [SA, AC], 'payroll.approve': [SA],
  'payroll.pay': [SA, AC], 'payroll.cancel': [SA], 'payroll.export': [SA, HR, AC],
  'loans.view': [SA, HR, AC], 'loans.edit': [SA, AC], 'loans.approve': [SA, AC], 'loans.export': [SA, AC],
  'expenses.view': [SA, AC, PM], 'expenses.edit': [SA, AC, PM], 'expenses.approve': [SA, AC], 'expenses.export': [SA, AC],
  'income.view': [SA, AC], 'income.edit': [SA, AC], 'income.approve': [SA], 'income.export': [SA, AC],
  'exchange.view': [SA, AD, HR, AC, PM, EM, DR], 'exchange.edit': [SA, AC],
  // Sites and machines
  'projects.view': [SA, PM], 'projects.edit': [SA, PM], 'projects.map': [SA, PM], 'projects.export': [SA, PM],
  // Customers (project owners): the office keeps the list; accounting and site managers look things up.
  'customers.view': [SA, AD, AC, PM], 'customers.edit': [SA, AD], 'customers.export': [SA, AD, AC],
  'workorders.view': [SA, PM], 'workorders.edit': [SA, PM],
  'vehicles.view': [SA, PM], 'vehicles.edit': [SA, PM], 'vehicles.export': [SA, PM],
  'fuel.view': [SA, AC, PM], 'fuel.edit': [SA, PM], 'fuel.export': [SA, AC, PM],
  'maintenance.view': [SA, AC, PM], 'maintenance.edit': [SA, PM], 'maintenance.export': [SA, AC, PM],
  // Anyone can report an incident; these roles see all of them and investigate / close.
  'safety.view': [SA, AD, HR, PM], 'safety.edit': [SA, HR, PM], 'safety.export': [SA, HR],
  // Office tools
  'reports.view': [SA, HR, AC, PM], 'reports.export': [SA, HR, AC, PM],
  'scanner.view': [SA, HR, AC], 'scanner.edit': [SA, HR, AC],
  'users.view': [SA, AD], 'users.edit': [SA, AD], 'users.roles': [SA],
  'settings.view': [SA, AD], 'settings.edit': [SA],
  'audit.view': [SA], 'audit.export': [SA],
  // Customer portal: the office publishes the showcase & price list and answers customer negotiations.
  'portal.view': [SA, AD], 'portal.edit': [SA, AD],
};
export const DEFAULT_SCOPE = { PM: 'OWN_PROJECTS' };
export const defaultKeys = (role) => Object.entries(D).filter(([, roles]) => roles.includes(role)).map(([k]) => k);

// ---------- runtime cache ----------
let matrix = null;            // Map(role -> Set(key))
let scopes = new Map();       // Map(role -> 'ALL' | 'OWN_PROJECTS')
let offModules = new Set();   // modules the Super Admin switched off (Features → Modules)

export async function loadPermissions() {
  const [rows, roles] = await Promise.all([
    query('SELECT role_code, perm_key FROM role_permissions'),
    query('SELECT code, data_scope FROM roles'),
  ]);
  const m = new Map();
  for (const r of rows) { if (!m.has(r.role_code)) m.set(r.role_code, new Set()); m.get(r.role_code).add(r.perm_key); }
  matrix = m;
  try { offModules = new Set(Object.entries(await features()).filter(([k, v]) => k.startsWith('module_') && v === false).map(([k]) => k.slice(7))); }
  catch (e) { console.warn('module switches not read:', e.message); }
  scopes = new Map(roles.map((r) => [r.code, r.data_scope || 'ALL']));
}

/** Insert factory defaults for system roles that were never initialised (fresh install / upgrade). */
export async function ensureDefaultPermissions(db) {
  // Permissions added in a newer version: give them to the roles that have them by default, once (PERM_CATALOG remembers).
  const known = new Set((await db.query('SELECT perm_key FROM perm_catalog')).map((r) => r.perm_key));
  const fresh = ALL_KEYS.filter((k) => !known.has(k));
  if (fresh.length) {
    const inited = (await db.query("SELECT code FROM roles WHERE perms_initialized = 'Y'")).map((r) => r.code);
    for (const k of fresh) {
      for (const code of inited) {
        if (!(D[k] || []).includes(code)) continue;
        await db.exec(`INSERT INTO role_permissions (role_code, perm_key) SELECT :r, :k FROM dual
                        WHERE NOT EXISTS (SELECT 1 FROM role_permissions WHERE role_code = :r AND perm_key = :k)`, { r: code, k });
      }
      await db.exec('INSERT INTO perm_catalog (perm_key) VALUES (:k)', { k });
    }
  }
  const roles = await db.query(`SELECT code FROM roles WHERE perms_initialized = 'N'`);
  for (const { code } of roles) {
    for (const k of defaultKeys(code)) await db.exec('INSERT INTO role_permissions (role_code, perm_key) VALUES (:r, :k)', { r: code, k });
    await db.exec(`UPDATE roles SET perms_initialized = 'Y', data_scope = NVL(data_scope, :s) WHERE code = :r`, { r: code, s: DEFAULT_SCOPE[code] || 'ALL' });
  }
}

export function can(role, module, action = 'view') {
  if (!MODULES[module]?.includes(action)) return false;
  if (role === SA) return true;
  if (offModules.has(module)) return false; // switched off for everyone but the Super Admin
  if (!matrix) return (D[`${module}.${action}`] || []).includes(role); // before first load (unit tests)
  return !!matrix.get(role)?.has(`${module}.${action}`);
}

export const isModuleOn = (module) => !offModules.has(module);
export const scopeOf = (role) => (role === SA ? 'ALL' : scopes.get(role) || DEFAULT_SCOPE[role] || 'ALL');

export function permissionsFor(role) {
  const out = {};
  for (const [m, acts] of Object.entries(MODULES)) out[m] = Object.fromEntries(acts.map((a) => [a, can(role, m, a)]));
  return out;
}

/** Call once at startup (after the pool is ready): fill defaults for new roles, load the cache, refresh every minute. */
let timer = null;
export async function initPermissions() {
  const { tx } = await import('../db.js');
  await tx((db) => ensureDefaultPermissions(db));
  await loadPermissions();
  if (!timer) { timer = setInterval(() => loadPermissions().catch((e) => console.warn('permission reload failed:', e.message)), 60_000); timer.unref(); }
}
