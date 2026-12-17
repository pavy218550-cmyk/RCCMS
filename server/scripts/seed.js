// Demo/development data for RCCMS. Generates ~6 months of realistic operations for a small
// Cambodian road construction company. Payroll is produced through the real API workflow
// (generate → HR submit → accountant review → admin approve → lock → pay).
// Usage: node scripts/seed.js        (expects an empty schema: run `npm run db:reset` first)
process.env.TZ = 'Asia/Phnom_Penh';
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { initPool, closePool, tx, query, one, oracledb } from '../src/db.js';
import { app } from '../src/server.js';
import { signToken } from '../src/auth.js';
import { ensureDefaultPermissions, loadPermissions } from '../src/lib/permissions.js';
import { D, n2, r2, hourlyRate, overtimeAmount, hoursBetween, fuelTotal } from '../src/lib/money.js';

const OUT = { dir: oracledb.BIND_OUT, type: oracledb.STRING, maxSize: 32 };
const DEMO_PASSWORD = process.env.SEED_PASSWORD || 'Rccms@2026';
const START = '2026-07-01';
const TODAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Phnom_Penh' }).format(new Date());

// ---------- deterministic random ----------
let seed = 20260701;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];
const between = (a, b) => a + rnd() * (b - a);
const int = (a, b) => Math.floor(between(a, b + 1));
const tok = () => crypto.randomBytes(24).toString('base64url');
const pad = (n, w = 2) => String(n).padStart(w, '0');
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00`); x.setDate(x.getDate() + n); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; };
const dow = (d) => new Date(`${d}T00:00:00`).getDay();
const hm = (mins) => `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`;

// Cambodian public holidays in the demo window (approximate lunar dates for 2026)
const HOLIDAYS = new Set(['2026-09-24', '2026-10-10', '2026-10-11', '2026-10-12', '2026-10-15', '2026-10-29', '2026-11-09', '2026-11-23', '2026-11-24', '2026-11-25']);

async function main() {
  await initPool();
  const existing = await one('SELECT COUNT(*) n FROM employees');
  if (Number(existing.n) > 0) { console.error('Schema already has data. Run: npm run db:reset'); process.exit(1); }
  const hash = await bcrypt.hash(DEMO_PASSWORD, 12);

  // ================= reference data =================
  await tx(async (db) => {
    const roles = [
      ['SUPER_ADMIN', 'Super Admin', 'អ្នកគ្រប់គ្រងជាន់ខ្ពស់', 1, '#0f2747', 'Owner / general director. Always has every permission.', 'ម្ចាស់ក្រុមហ៊ុន ឬនាយកប្រតិបត្តិ — មានសិទ្ធិគ្រប់យ៉ាងជានិច្ច'],
      ['ADMIN', 'Admin', 'អ្នកគ្រប់គ្រង', 2, '#2563eb', 'Office manager: approves payroll and spending, manages operations.', 'អ្នកគ្រប់គ្រងការិយាល័យ — អនុម័តប្រាក់ខែ និងចំណាយ'],
      ['HR', 'HR Manager', 'ប្រធានធនធានមនុស្ស', 3, '#0d9488', 'Employees, documents, attendance, overtime and payroll preparation.', 'បុគ្គលិក ឯកសារ វត្តមាន ម៉ោងបន្ថែម និងរៀបចំប្រាក់ខែ'],
      ['ACCOUNTANT', 'Accountant', 'គណនេយ្យករ', 4, '#9333ea', 'Expenses, income, loans, payroll review and payment.', 'ចំណាយ ចំណូល ប្រាក់ខ្ចី ពិនិត្យ និងបើកប្រាក់ខែ'],
      ['PM', 'Project Manager', 'ប្រធានគម្រោង', 5, '#f59e0b', 'Runs own projects: site team, equipment, fuel, site attendance and the map.', 'គ្រប់គ្រងគម្រោងរបស់ខ្លួន — ក្រុមការងារ គ្រឿងចក្រ ប្រេង និងផែនទី'],
      ['EMPLOYEE', 'Employee', 'បុគ្គលិក', 6, '#64748b', 'Self-service: QR check-in, own payslips and loans.', 'សេវាខ្លួនឯង — ស្កេនវត្តមាន មើលបង្កាន់ដៃប្រាក់ខែ និងប្រាក់ខ្ចី'],
    ];
    for (const [c, en, km, so, color, de, dk] of roles) {
      await db.exec(`INSERT INTO roles (code, name_en, name_km, sort_order, color, description_en, description_km, is_system, data_scope)
                     VALUES (:1,:2,:3,:4,:5,:6,:7,'Y',:8)`, [c, en, km, so, color, de, dk, c === 'PM' ? 'OWN_PROJECTS' : 'ALL']);
    }
    await ensureDefaultPermissions(db);
    const settings = {
      company_name_en: 'RCCMS Road Construction Co., Ltd.',
      company_name_km: 'ក្រុមហ៊ុន សាងសង់ផ្លូវ អ.រ.ស.ម ឯ.ក',
      company_address: 'No. 25, Street 271, Sangkat Toul Tumpung II, Khan Chamkarmon, Phnom Penh, Cambodia',
      company_phone: '+855 23 900 271', company_email: 'office@rccms.local',
      company_registration: 'MOC Reg. No. 00012345 · VAT TIN K001-901234567',
      company_logo: '/logo.svg', default_currency: 'USD', default_language: 'km',
      payroll_day: '5', working_days_per_month: '26', standard_hours_per_day: '8', work_days: 'MON,TUE,WED,THU,FRI,SAT',
      work_start: '07:00', work_end: '17:00', lunch_break_minutes: '60', late_grace_minutes: '10', min_shift_minutes: '1',
      overtime_multiplier: '1.5', overtime_multiplier_holiday: '2', qr_rotation_seconds: '60',
      allow_self_approval: 'false', pdf_footer: 'This payslip is computer generated. Scan the QR code to verify authenticity.',
      payslip_signatory: 'Sok Dara, General Director',
    };
    for (const [k, v] of Object.entries(settings)) await db.exec('INSERT INTO company_settings (setting_key, setting_value) VALUES (:1,:2)', [k, v]);
    const cats = [['SALARY', 'Salary', 'ប្រាក់ខែ', '#172B4D'], ['FUEL', 'Fuel', 'ប្រេងឥន្ធនៈ', '#F59E0B'], ['VEHICLE_REPAIR', 'Vehicle Repair', 'ជួសជុលយានយន្ត', '#DC2626'],
      ['SPARE_PARTS', 'Spare Parts', 'គ្រឿងបន្លាស់', '#EA580C'], ['MATERIALS', 'Materials', 'សម្ភារៈសំណង់', '#2563EB'], ['TRANSPORT', 'Transportation', 'ដឹកជញ្ជូន', '#0891B2'],
      ['OFFICE', 'Office Expenses', 'ចំណាយការិយាល័យ', '#7C3AED'], ['RENTAL', 'Equipment Rental', 'ជួលគ្រឿងចក្រ', '#DB2777'], ['PROJECT', 'Project Expenses', 'ចំណាយគម្រោង', '#16A34A'],
      ['OTHER', 'Other Expenses', 'ចំណាយផ្សេងៗ', '#64748B']];
    for (const c of cats) await db.exec('INSERT INTO expense_categories (code, name_en, name_km, color) VALUES (:1,:2,:3,:4)', c);
    const positions = [
      ['General Director', 'អគ្គនាយក', 'Management'], ['Admin Officer', 'មន្ត្រីរដ្ឋបាល', 'Administration'], ['HR Manager', 'ប្រធានធនធានមនុស្ស', 'Human Resources'],
      ['Accountant', 'គណនេយ្យករ', 'Finance'], ['Project Manager', 'ប្រធានគម្រោង', 'Projects'], ['Site Engineer', 'វិស្វករការដ្ឋាន', 'Projects'],
      ['Surveyor', 'អ្នកវាស់វែង', 'Projects'], ['Foreman', 'មេការ', 'Operations'], ['Excavator Operator', 'អ្នកបើកអេស្កាវ៉ាទ័រ', 'Equipment'],
      ['Bulldozer Operator', 'អ្នកបើកប៊ុលដូហ្ស័រ', 'Equipment'], ['Grader Operator', 'អ្នកបើកម៉ាស៊ីនពង្រាប', 'Equipment'], ['Roller Operator', 'អ្នកបើករ៉ូឡូបង្ហាប់', 'Equipment'],
      ['Paver Operator', 'អ្នកបើកម៉ាស៊ីនក្រាលកៅស៊ូ', 'Equipment'], ['Truck Driver', 'អ្នកបើកឡានដឹក', 'Transport'], ['Mechanic', 'ជាងម៉ាស៊ីន', 'Workshop'],
      ['Storekeeper', 'អ្នកគ្រប់គ្រងឃ្លាំង', 'Operations'], ['Laborer', 'កម្មករ', 'Operations'],
    ];
    for (const p of positions) await db.exec('INSERT INTO positions (name_en, name_km, department) VALUES (:1,:2,:3)', p);
  });

  const pos = Object.fromEntries((await query('SELECT id, name_en FROM positions')).map((p) => [p.name_en, p.id]));
  const cat = Object.fromEntries((await query('SELECT id, code FROM expense_categories')).map((c) => [c.code, c.id]));

  // ================= employees =================
  // [key, km, en, gender, dob, position, salary, currency, allowance, join, phone, status]
  const E = [
    ['dara', 'សុខ ដារ៉ា', 'Sok Dara', 'MALE', '1978-03-14', 'General Director', 1500, 'USD', 200, '2015-02-01', '012 845 271'],
    ['sreymom', 'លី ស្រីមុំ', 'Ly Sreymom', 'FEMALE', '1990-07-22', 'Admin Officer', 520, 'USD', 30, '2018-05-14', '017 362 118'],
    ['sophea', 'ចាន់ សុភា', 'Chan Sophea', 'FEMALE', '1988-11-05', 'HR Manager', 680, 'USD', 40, '2017-09-01', '011 704 556'],
    ['chantha', 'ម៉ី ចន្ថា', 'Mey Chantha', 'FEMALE', '1991-01-30', 'Accountant', 620, 'USD', 40, '2019-03-11', '015 228 903'],
    ['vannak', 'គឹម វណ្ណៈ', 'Kim Vannak', 'MALE', '1984-06-18', 'Project Manager', 1150, 'USD', 120, '2016-01-04', '012 559 640'],
    ['sovann', 'ហេង សុវណ្ណ', 'Heng Sovann', 'MALE', '1986-09-09', 'Project Manager', 1080, 'USD', 120, '2017-04-03', '010 663 214'],
    ['rathana', 'ពៅ រតនា', 'Pov Rathana', 'MALE', '1993-02-12', 'Site Engineer', 820, 'USD', 60, '2020-06-01', '096 512 7781'],
    ['piseth', 'សេង ពិសិដ្ឋ', 'Seng Piseth', 'MALE', '1995-12-03', 'Surveyor', 700, 'USD', 50, '2021-02-15', '098 334 120'],
    ['borey', 'ឈុន បុរី', 'Chhun Borey', 'MALE', '1982-04-27', 'Foreman', 580, 'USD', 40, '2016-08-08', '012 908 334'],
    ['samnang', 'យ៉ន សំណាង', 'Yorn Samnang', 'MALE', '1989-08-16', 'Excavator Operator', 490, 'USD', 30, '2018-01-15', '017 440 287'],
    ['rithy', 'ផល្លា រិទ្ធី', 'Phalla Rithy', 'MALE', '1992-05-02', 'Excavator Operator', 470, 'USD', 30, '2019-07-01', '086 721 905'],
    ['vichet', 'ទូច វិចិត្រ', 'Touch Vichet', 'MALE', '1987-10-21', 'Grader Operator', 480, 'USD', 30, '2017-11-20', '015 677 012'],
    ['chamroeun', 'ស៊ុន ចំរើន', 'Sun Chamroeun', 'MALE', '1990-03-08', 'Roller Operator', 430, 'USD', 25, '2019-01-07', '070 245 663'],
    ['sarath', 'ម៉ៅ សារ៉ាត', 'Mao Sarath', 'MALE', '1985-12-29', 'Bulldozer Operator', 480, 'USD', 30, '2016-10-03', '012 371 840'],
    ['pov', 'ឃឹម ពៅ', 'Khim Pov', 'MALE', '1991-06-11', 'Truck Driver', 390, 'USD', 25, '2020-02-03', '093 118 452'],
    ['thearith', 'ណុប ធារិទ្ធ', 'Nop Thearith', 'MALE', '1994-09-25', 'Truck Driver', 380, 'USD', 25, '2021-05-10', '061 902 773'],
    ['sothea', 'អ៊ុក សុធា', 'Ouk Sothea', 'MALE', '1993-01-17', 'Truck Driver', 380, 'USD', 25, '2022-03-01', '088 655 129'],
    ['vibol', 'ប្រាក់ វិបុល', 'Prak Vibol', 'MALE', '1988-07-07', 'Paver Operator', 460, 'USD', 30, '2018-09-17', '016 504 389'],
    ['makara', 'សៅ មករា', 'Sao Makara', 'MALE', '1986-01-10', 'Mechanic', 520, 'USD', 30, '2017-06-12', '012 233 905'],
    ['sreyneang', 'រស់ ស្រីនាង', 'Ros Sreyneang', 'FEMALE', '1996-04-04', 'Storekeeper', 360, 'USD', 20, '2022-08-01', '097 812 446'],
    ['sokha', 'ឈឹម សុខា', 'Chhim Sokha', 'MALE', '1990-11-30', 'Truck Driver', 370, 'USD', 25, '2021-10-04', '069 337 810'],
    ['pisey', 'វង្ស ពិសី', 'Vong Pisey', 'MALE', '1998-02-19', 'Laborer', 1400000, 'KHR', 80000, '2023-01-09', '087 220 461'],
    ['chenda', 'ឡុង ចិន្តា', 'Long Chenda', 'FEMALE', '1997-08-23', 'Laborer', 1350000, 'KHR', 80000, '2023-04-03', '081 664 035'],
    ['sophal', 'ស្រេង សុផល', 'Sreng Sophal', 'MALE', '1999-05-15', 'Laborer', 1350000, 'KHR', 80000, '2023-11-06', '070 918 552'],
    ['veasna', 'គង់ វាសនា', 'Kong Veasna', 'MALE', '2000-10-01', 'Laborer', 1300000, 'KHR', 80000, '2024-06-03', '066 401 287'],
    ['thida', 'ប៊ុន ធីតា', 'Bun Thida', 'FEMALE', '1997-03-28', 'Site Engineer', 750, 'USD', 50, '2026-10-15', '092 775 316'],
    ['pisal', 'ហ៊ុល ពិសាល', 'Hul Pisal', 'MALE', '1995-06-06', 'Laborer', 1300000, 'KHR', 80000, '2024-02-05', '085 553 904'],
  ];
  const provinces = ['Phnom Penh', 'Kandal', 'Kampong Speu', 'Takeo', 'Prey Veng', 'Siem Reap', 'Kampong Cham', 'Kampot'];
  const emp = {};
  await tx(async (db) => {
    for (const [key, km, en, g, dob, p, sal, cur, al, join, phone] of E) {
      const n = (await db.one('SELECT seq_emp_code.NEXTVAL n FROM dual')).n;
      const code = `EMP-${pad(n, 4)}`;
      const prov = pick(provinces);
      const r = await db.exec(`INSERT INTO employees (emp_code, name_km, name_en, gender, dob, phone, address, emergency_contact, national_id, position_id,
                               join_date, status, basic_salary, allowance, salary_currency, bank_account, photo_url, qr_token, bakong_id)
                               VALUES (:1,:2,:3,:4,TO_DATE(:5,'YYYY-MM-DD'),:6,:7,:8,:9,:10,TO_DATE(:11,'YYYY-MM-DD'),'ACTIVE',:12,:13,:14,:15,:16,:17,:19) RETURNING id INTO :18`,
      [code, km, en, g, dob, phone, `Village ${int(1, 9)}, ${prov} Province`, `Family – 0${int(10, 99)} ${int(100, 999)} ${int(100, 999)}`,
        String(int(10000000, 19999999)) + String(int(0, 9)), pos[p], join, sal, al, cur, cur === 'USD' ? `ABA ${int(100, 999)} ${int(100, 999)} ${int(100, 999)}` : null,
        null, tok(), `demo_${code.toLowerCase().replace('-', '')}@devb`, OUT]); // demo Bakong IDs on the test bank, not real accounts
      emp[key] = { id: r.outBinds[0][0], code, en, km, sal, cur, al, join, p };
      // salary history: previous raise + current
      if (join < '2025-01-01') {
        const prev = cur === 'USD' ? sal - (p === 'General Director' ? 150 : 30) : sal - 100000;
        await db.exec(`INSERT INTO salary_settings (employee_id, basic_salary, allowance, currency, effective_from, reason) VALUES (:1,:2,:3,:4,TO_DATE(:5,'YYYY-MM-DD'),'Initial salary')`, [emp[key].id, prev, al, cur, join]);
        await db.exec(`INSERT INTO salary_settings (employee_id, basic_salary, allowance, currency, effective_from, reason) VALUES (:1,:2,:3,:4,DATE '2026-01-01','Annual salary review 2026')`, [emp[key].id, sal, al, cur]);
      } else {
        await db.exec(`INSERT INTO salary_settings (employee_id, basic_salary, allowance, currency, effective_from, reason) VALUES (:1,:2,:3,:4,TO_DATE(:5,'YYYY-MM-DD'),'Initial salary')`, [emp[key].id, sal, al, cur, join]);
      }
    }
  });

  // ================= users =================
  const U = [['dara', 'admin@rccms.local', 'SUPER_ADMIN'], ['sreymom', 'sreymom@rccms.local', 'ADMIN'], ['sophea', 'sophea@rccms.local', 'HR'],
    ['chantha', 'chantha@rccms.local', 'ACCOUNTANT'], ['vannak', 'vannak@rccms.local', 'PM'], ['sovann', 'sovann@rccms.local', 'PM'],
    ['rathana', 'rathana@rccms.local', 'EMPLOYEE'], ['samnang', 'samnang@rccms.local', 'EMPLOYEE'], ['pov', 'pov@rccms.local', 'DRIVER'],
    ['borey', 'borey@rccms.local', 'EMPLOYEE']];
  const users = {};
  await tx(async (db) => {
    for (const [k, email, role] of U) {
      const r = await db.exec(`INSERT INTO users (email, full_name, password_hash, role_code, employee_id) VALUES (:1,:2,:3,:4,:5) RETURNING id INTO :6`,
        [email, emp[k].en, hash, role, emp[k].id, OUT]);
      users[k] = { id: r.outBinds[0][0], token_version: 0 };
    }
    await db.exec(`UPDATE employees SET email = (SELECT email FROM users u WHERE u.employee_id = employees.id) WHERE id IN (SELECT employee_id FROM users)`);
  });

  // ================= exchange rates (weekly) =================
  const rates = [];
  await tx(async (db) => {
    let d = START;
    let rate = 4035;
    while (d <= TODAY) {
      rate = Math.round(Math.min(4075, Math.max(4005, rate + between(-12, 12))));
      rates.push([d, rate]);
      await db.exec(`INSERT INTO exchange_rates (rate_date, usd_to_khr, source, set_by) VALUES (TO_DATE(:1,'YYYY-MM-DD'), :2, 'NBC official rate', :3)`, [d, rate, users.chantha.id]);
      d = addDays(d, 7);
    }
  });
  const rateOn = (d) => { let r = rates[0][1]; for (const [rd, v] of rates) if (rd <= d) r = v; return r; };

  // ================= projects =================
  const P = [
    ['nr1', 'PRJ-2025-001', 'National Road 1 Upgrade (Kien Svay section)', 'ការកែលម្អផ្លូវជាតិលេខ១ (ផ្នែកកៀនស្វាយ)', 'Kien Svay, Kandal', 'Kandal', 11.5336, 105.0062, 14.5,
      'Provincial Department of Public Works – Kandal', '2025-11-03', '2027-03-31', null, 245000, 'vannak', 'ACTIVE', 76, 80, '/equipment/roadwork.jpg',
      'Widening and DBST resurfacing of 14.5 km, including drainage culverts and shoulder works.'],
    ['ksp', 'PRJ-2026-001', 'Kampong Speu Rural Road (Kong Pisei)', 'ផ្លូវជនបទកំពង់ស្ពឺ (គងពិសី)', 'Kong Pisei, Kampong Speu', 'Kampong Speu', 11.3245, 104.6612, 18,
      'Kampong Speu Provincial Administration', '2026-06-01', '2027-05-31', null, 128500, 'sovann', 'ACTIVE', 48, 55, '/equipment/grader.jpg',
      'Laterite base course and double bituminous surface treatment for an 18 km rural connector road.'],
    ['srp', 'PRJ-2026-002', 'Siem Reap Access Road (Puok)', 'ផ្លូវចូលសៀមរាប (ពួក)', 'Puok, Siem Reap', 'Siem Reap', 13.4790, 103.7520, 9.2,
      'Siem Reap Provincial Department of Public Works', '2026-03-16', '2027-01-31', null, 312000, 'vannak', 'ACTIVE', 85, 90, '/equipment/paver.jpg',
      'Asphalt concrete road with concrete side drains connecting Puok market to National Road 6.'],
    ['tko', 'PRJ-2026-003', 'Takeo Village Roads Rehabilitation', 'ការស្តារផ្លូវភូមិតាកែវ', 'Bati, Takeo', 'Takeo', 11.2140, 104.8350, 7.5,
      'Takeo Commune Councils (Bati)', '2027-01-18', '2027-07-30', null, 86000, 'sovann', 'PLANNING', 0, 0, '/equipment/roller.jpg',
      'Rehabilitation of 7.5 km of village laterite roads and two box culverts.'],
    ['kpt', 'PRJ-2025-002', 'Kampot Drainage & Road Repair', 'ការជួសជុលប្រព័ន្ធលូ និងផ្លូវកំពត', 'Kampot town', 'Kampot', 10.6104, 104.1815, 3.1,
      'Kampot Municipal Administration', '2025-06-02', '2025-12-19', '2025-12-17', 64000, 'vannak', 'COMPLETED', 100, 100, '/equipment/backhoe.jpg',
      'Pipe drainage replacement and patching on 3.1 km of urban streets.'],
  ];
  const prj = {};
  await tx(async (db) => {
    for (const [k, code, name, km, loc, prov, lat, lng, len, client, s, e, a, budget, mgr, st, prog, plan, photo, desc] of P) {
      const r = await db.exec(`INSERT INTO projects (code, name, name_km, location, province, latitude, longitude, road_length_km, client, start_date, expected_end_date,
                               actual_end_date, budget, currency, manager_id, description, status, progress, planned_progress, photo_url, created_by)
                               VALUES (:1,:2,:3,:4,:5,:6,:7,:8,:9,TO_DATE(:10,'YYYY-MM-DD'),TO_DATE(:11,'YYYY-MM-DD'),TO_DATE(:12,'YYYY-MM-DD'),:13,'USD',:14,:15,:16,:17,:18,:19,:20) RETURNING id INTO :21`,
      [code, name, km, loc, prov, lat, lng, len, client, s, e, a, budget, emp[mgr].id, desc, st, prog, plan, photo, users.dara.id, OUT]);
      prj[k] = { id: r.outBinds[0][0], code, name, start: s, prog, mgr };
    }
    // Road routes ([lng, lat]) and work sites shown on the project map. Demo geometry follows the roads approximately.
    const ROUTES = {
      nr1: [[104.9395, 11.5385], [104.9530, 11.5262], [104.9682, 11.5112], [104.9841, 11.4966], [105.0011, 11.4831], [105.0172, 11.4702], [105.0331, 11.4591], [105.0482, 11.4489]],
      ksp: [[104.6003, 11.3352], [104.6151, 11.3313], [104.6302, 11.3281], [104.6461, 11.3262], [104.6612, 11.3245], [104.6763, 11.3203], [104.6904, 11.3161], [104.7052, 11.3110], [104.7201, 11.3052], [104.7352, 11.3001], [104.7521, 11.2962]],
      srp: [[103.7521, 13.4441], [103.7531, 13.4562], [103.7526, 13.4681], [103.7541, 13.4801], [103.7562, 13.4931], [103.7577, 13.5051], [103.7601, 13.5152], [103.7622, 13.5261]],
      tko: [[104.8203, 11.2201], [104.8281, 11.2172], [104.8352, 11.2141], [104.8431, 11.2102], [104.8502, 11.2063]],
      kpt: [[104.1772, 10.6141], [104.1803, 10.6118], [104.1835, 10.6097], [104.1862, 10.6071]],
    };
    const mid = (r) => r[Math.floor(r.length / 2)];
    for (const [k, route] of Object.entries(ROUTES)) {
      await db.exec(`UPDATE projects SET route_geojson = :1, latitude = :2, longitude = :3, map_zoom = :4 WHERE id = :5`,
        [JSON.stringify({ type: 'LineString', coordinates: route }), mid(route)[1], mid(route)[0], k === 'kpt' ? 15 : 13, prj[k].id]);
    }
    const at = (k, i, dLat = 0, dLng = 0) => [ROUTES[k][i][1] + dLat, ROUTES[k][i][0] + dLng];
    const SITES = [
      ['nr1', 'Site camp & workshop', 'ជំរុំការដ្ឋាន និងរោងជួសជុល', 'CAMP', at('nr1', 0, 0.002, 0.003), 'Km 0+300', 'DONE', 100, '2025-11-03', '2025-11-20', 'borey'],
      ['nr1', 'Box culvert 2×2 m', 'លូប្រអប់ ២×២ ម៉ែត្រ', 'CULVERT', at('nr1', 2), 'Km 3+400', 'DONE', 100, '2026-02-02', '2026-03-15', 'rathana'],
      ['nr1', 'Prek Eng canal bridge widening', 'ពង្រីកស្ពានព្រែកឯង', 'BRIDGE', at('nr1', 4), 'Km 7+800', 'IN_PROGRESS', 60, '2026-08-01', '2027-01-31', 'rathana'],
      ['nr1', 'Side drains (both sides)', 'លូបង្ហូរទឹកសងខាងផ្លូវ', 'DRAINAGE', at('nr1', 5), 'Km 10+200 – 11+600', 'IN_PROGRESS', 45, '2026-10-01', '2027-01-15', 'borey'],
      ['nr1', 'DBST resurfacing final section', 'ក្រាលកៅស៊ូ DBST ផ្នែកចុងក្រោយ', 'ROAD_SECTION', at('nr1', 7), 'Km 12+000 – 14+500', 'PLANNED', 0, '2027-01-10', '2027-03-20', 'rathana'],
      ['ksp', 'Site camp', 'ជំរុំការដ្ឋាន', 'CAMP', at('ksp', 0, 0.002, -0.001), 'Km 0+000', 'DONE', 100, '2026-06-01', '2026-06-12', 'piseth'],
      ['ksp', 'Laterite borrow pit', 'អណ្តូងយកដីក្រហម', 'QUARRY', at('ksp', 3, 0.006, 0.002), '—', 'IN_PROGRESS', 70, '2026-06-15', '2027-02-28', 'sarath'],
      ['ksp', 'Pipe culvert Ø1.0 m', 'លូមូល Ø១.០ ម៉ែត្រ', 'CULVERT', at('ksp', 4), 'Km 6+150', 'DONE', 100, '2026-08-10', '2026-09-05', 'piseth'],
      ['ksp', 'Laterite base course', 'ស្រទាប់គ្រឹះដីក្រហម', 'ROAD_SECTION', at('ksp', 6), 'Km 8+000 – 12+000', 'IN_PROGRESS', 55, '2026-09-01', '2027-01-31', 'piseth'],
      ['ksp', 'Pipe culvert Ø1.2 m', 'លូមូល Ø១.២ ម៉ែត្រ', 'CULVERT', at('ksp', 9), 'Km 15+400', 'PLANNED', 0, '2027-02-01', '2027-03-15', 'piseth'],
      ['srp', 'Junction with National Road 6', 'ផ្លូវប្រសព្វជាមួយផ្លូវជាតិលេខ៦', 'INTERSECTION', at('srp', 0), 'Km 0+000', 'IN_PROGRESS', 80, '2026-09-01', '2026-12-31', 'thida'],
      ['srp', 'Asphalt batch plant', 'រោងចក្រលាយកៅស៊ូ', 'BATCH_PLANT', at('srp', 1, 0.001, -0.006), '—', 'IN_PROGRESS', 100, '2026-05-01', '2027-01-31', 'vibol'],
      ['srp', 'Puok borrow pit', 'អណ្តូងយកដីពួក', 'QUARRY', at('srp', 3, 0.002, 0.007), '—', 'DONE', 100, '2026-03-20', '2026-10-31', 'rithy'],
      ['srp', 'Concrete side drains', 'លូបេតុងសងខាងផ្លូវ', 'DRAINAGE', at('srp', 5), 'Km 6+500 – 8+000', 'IN_PROGRESS', 70, '2026-09-15', '2027-01-15', 'thida'],
      ['srp', 'Asphalt wearing course', 'ស្រទាប់កៅស៊ូលើ', 'ROAD_SECTION', at('srp', 7), 'Km 8+000 – 9+200', 'PLANNED', 0, '2026-12-20', '2027-01-25', 'vibol'],
      ['tko', 'Box culvert #1', 'លូប្រអប់ ទី១', 'CULVERT', at('tko', 1), 'Km 1+600', 'PLANNED', 0, '2027-01-25', '2027-03-10', null],
      ['tko', 'Box culvert #2', 'លូប្រអប់ ទី២', 'CULVERT', at('tko', 3), 'Km 4+900', 'PLANNED', 0, '2027-03-15', '2027-04-30', null],
      ['kpt', 'Pipe drainage replacement', 'ប្តូរបំពង់លូបង្ហូរទឹក', 'DRAINAGE', at('kpt', 1), 'Street 1–3', 'DONE', 100, '2025-06-02', '2025-10-30', 'rithy'],
      ['kpt', 'Road patching', 'ជួសជុលរណ្តៅផ្លូវ', 'ROAD_SECTION', at('kpt', 3), 'Street 4–7', 'DONE', 100, '2025-10-15', '2025-12-17', null],
    ];
    for (const [k, name, nameKm, type, [lat, lng], ch, st, pg, ps, pe, resp] of SITES) {
      await db.exec(`INSERT INTO project_sites (project_id, name, name_km, site_type, latitude, longitude, chainage, status, progress, planned_start, planned_end, responsible_id, created_by)
                     VALUES (:1,:2,:3,:4,:5,:6,:7,:8,:9,TO_DATE(:10,'YYYY-MM-DD'),TO_DATE(:11,'YYYY-MM-DD'),:12,:13)`,
      [prj[k].id, name, nameKm, type, Number(lat.toFixed(6)), Number(lng.toFixed(6)), ch, st, pg, ps, pe, resp ? emp[resp].id : null, users[prj[k].mgr].id]);
    }
    // progress history (monthly)
    const hist = { nr1: [52, 57, 61, 66, 71, 76], ksp: [5, 14, 22, 31, 40, 48], srp: [38, 49, 58, 67, 77, 85] };
    const months = ['2026-07-28', '2026-08-28', '2026-09-28', '2026-10-28', '2026-11-27', '2026-12-10'];
    const notes = ['Earthworks and subgrade preparation', 'Laterite base course placed and compacted', 'Culverts installed', 'Prime coat applied', 'First seal / asphalt layer', 'Shoulder and marking works'];
    for (const [k, vals] of Object.entries(hist)) {
      for (let i = 0; i < vals.length; i++) {
        if (months[i] > TODAY) continue;
        await db.exec(`INSERT INTO project_progress (project_id, report_date, progress, note, created_by) VALUES (:1, TO_DATE(:2,'YYYY-MM-DD'), :3, :4, :5)`,
          [prj[k].id, months[i], vals[i], notes[i], users[prj[k].mgr].id]);
      }
    }
    await db.exec(`INSERT INTO project_progress (project_id, report_date, progress, note, created_by) VALUES (:1, DATE '2025-12-17', 100, 'Handover completed', :2)`, [prj.kpt.id, users.vannak.id]);
  });

  // site teams
  const team = {
    nr1: [['rathana', 'Site Engineer'], ['borey', 'Foreman'], ['samnang', 'Excavator Operator'], ['vichet', 'Grader Operator'], ['pov', 'Truck Driver'], ['sokha', 'Water Truck Driver'], ['pisey', 'Laborer'], ['chenda', 'Laborer']],
    ksp: [['piseth', 'Surveyor'], ['sarath', 'Bulldozer Operator'], ['sothea', 'Truck Driver'], ['sophal', 'Laborer'], ['veasna', 'Laborer'], ['pisal', 'Laborer']],
    srp: [['rithy', 'Excavator Operator'], ['chamroeun', 'Roller Operator'], ['thearith', 'Truck Driver'], ['vibol', 'Paver Operator'], ['thida', 'Site Engineer']],
  };
  const siteOf = {};
  await tx(async (db) => {
    for (const [p, list] of Object.entries(team)) {
      for (const [k, role] of list) {
        const start = emp[k].join > prj[p].start ? emp[k].join : prj[p].start;
        await db.exec(`INSERT INTO project_assignments (project_id, employee_id, site_role, start_date, end_date, assigned_by) VALUES (:1,:2,:3,TO_DATE(:4,'YYYY-MM-DD'),:5,:6)`,
          [prj[p].id, emp[k].id, role, start, null, users[prj[p].mgr].id]);
        siteOf[k] = p;
      }
    }
    // PMs are on their projects too
    for (const [p, k] of [['nr1', 'vannak'], ['srp', 'vannak'], ['ksp', 'sovann']]) {
      await db.exec(`INSERT INTO project_assignments (project_id, employee_id, site_role, start_date, assigned_by) VALUES (:1,:2,'Project Manager',TO_DATE(:3,'YYYY-MM-DD'),:4)`,
        [prj[p].id, emp[k].id, prj[p].start, users.dara.id]);
    }
    siteOf.vannak = 'nr1'; siteOf.sovann = 'ksp'; siteOf.makara = 'nr1'; siteOf.sreyneang = 'nr1';
    // Kampot completed project history
    await db.exec(`INSERT INTO project_assignments (project_id, employee_id, site_role, start_date, end_date, assigned_by) VALUES (:1,:2,'Excavator Operator',DATE '2025-06-02',DATE '2025-12-17',:3)`,
      [prj.kpt.id, emp.rithy.id, users.vannak.id]);
  });

  // ================= vehicles =================
  // [key, name, type, brand, model, plate, year, purchase, price, driver, project, location, hours0, odo0, interval, Lph(or L/km), meter, status, photo]
  const V = [
    ['ex1', 'CAT 320D2 Excavator', 'EXCAVATOR', 'Caterpillar', '320D2', null, 2019, '2019-04-10', 128000, 'samnang', 'nr1', 'Kien Svay km 8+200', 5480, 0, 250, 15.5, 'H', 'IN_USE', '/equipment/excavator.jpg'],
    ['ex2', 'CAT 352F Excavator', 'EXCAVATOR', 'Caterpillar', '352F', null, 2017, '2017-08-22', 245000, 'rithy', 'srp', 'Puok borrow pit', 7240, 0, 250, 26, 'H', 'IN_USE', '/equipment/excavator2.jpg'],
    ['dz1', 'Komatsu D60A Bulldozer', 'BULLDOZER', 'Komatsu', 'D60A-8', null, 2014, '2016-02-05', 68000, 'sarath', 'ksp', 'Kong Pisei km 4+500', 8920, 0, 250, 17, 'H', 'IN_USE', '/equipment/bulldozer.jpg'],
    ['gr1', 'CAT 140 Motor Grader', 'MOTOR_GRADER', 'Caterpillar', '140', null, 2018, '2018-10-01', 156000, 'vichet', 'nr1', 'Kien Svay km 5+000', 4310, 0, 250, 13, 'H', 'IN_USE', '/equipment/grader.jpg'],
    ['rl1', 'CAT CB54B Tandem Roller', 'ROAD_ROLLER', 'Caterpillar', 'CB54B', null, 2020, '2020-11-16', 98000, 'chamroeun', 'srp', 'Puok km 2+300', 3420, 0, 250, 8.5, 'H', 'IN_USE', '/equipment/roller.jpg'],
    ['pv1', 'Vögele Super 1303-3i Paver', 'ASPHALT_PAVER', 'Vögele', 'Super 1303-3i', null, 2021, '2021-12-03', 210000, 'vibol', 'srp', 'Puok asphalt section', 1690, 0, 250, 12, 'H', 'IN_USE', '/equipment/paver.jpg'],
    ['wl1', 'CAT 950 GC Wheel Loader', 'WHEEL_LOADER', 'Caterpillar', '950 GC', null, 2022, '2022-05-19', 172000, null, 'ksp', 'Kong Pisei stockpile', 2210, 0, 250, 12.5, 'H', 'AVAILABLE', '/equipment/loader.jpg'],
    ['dt1', 'Hino 700 Dump Truck', 'DUMP_TRUCK', 'Hino', '700 FS 2848', 'PP 3E-4521', 2018, '2018-03-12', 86000, 'pov', 'nr1', 'Kien Svay', 0, 118400, 250, 0.38, 'K', 'IN_USE', '/equipment/dumptruck.jpg'],
    ['dt2', 'Hino 700 Dump Truck', 'DUMP_TRUCK', 'Hino', '700 FS 2848', 'SR 3A-1187', 2019, '2019-06-03', 88000, 'thearith', 'srp', 'Puok', 0, 96350, 250, 0.38, 'K', 'IN_USE', '/equipment/dumptruck.jpg'],
    ['dt3', 'Hino 500 Dump Truck', 'DUMP_TRUCK', 'Hino', '500 FM 2632', 'KS 2C-0913', 2016, '2016-09-27', 64000, 'sothea', 'ksp', 'Kong Pisei', 0, 164900, 250, 0.33, 'K', 'IN_USE', '/equipment/dumptruck.jpg'],
    ['wt1', 'Water Truck 12,000 L', 'WATER_TRUCK', 'Pegaso', 'Troner 1236', 'PP 3B-7702', 2012, '2017-01-09', 32000, 'sokha', 'nr1', 'Kien Svay', 0, 201300, 250, 0.32, 'K', 'IN_USE', '/equipment/watertruck.jpg'],
    ['pk1', 'Toyota Hilux Champ', 'PICKUP', 'Toyota', 'Hilux Champ 2.4', 'PP 2BU-6119', 2023, '2023-07-14', 26500, 'vannak', 'nr1', 'Head office / sites', 0, 48700, 250, 0.105, 'K', 'IN_USE', '/equipment/pickup.jpg'],
    ['bh1', 'Case 580 Super L Backhoe', 'BACKHOE', 'Case', '580 Super L', null, 2008, '2015-05-04', 38000, null, null, 'Phnom Penh yard', 11870, 0, 250, 7, 'H', 'OUT_OF_SERVICE', '/equipment/backhoe.jpg'],
    ['ex3', 'Komatsu PC200-8 Excavator', 'EXCAVATOR', 'Komatsu', 'PC200-8', null, 2016, '2018-03-20', 92000, null, 'tko', 'Bati km 1+800', 9120, 0, 250, 14, 'H', 'IN_USE', '/equipment/excavator.jpg'],
    ['gr2', 'CAT 120K Motor Grader', 'MOTOR_GRADER', 'Caterpillar', '120K', null, 2015, '2017-05-11', 118000, null, 'ksp', 'Kong Pisei km 9+000', 8650, 0, 250, 12, 'H', 'IN_USE', '/equipment/grader.jpg'],
    ['rl2', 'Sakai SV512D Soil Compactor', 'ROAD_ROLLER', 'Sakai', 'SV512D', null, 2019, '2019-09-02', 74000, null, 'tko', 'Bati village roads', 3950, 0, 250, 8, 'H', 'IN_USE', '/equipment/roller.jpg'],
    ['dt4', 'Sinotruk Howo 371 Dump Truck', 'DUMP_TRUCK', 'Sinotruk', 'Howo ZZ3257', 'TK 3A-2290', 2021, '2021-04-08', 58000, null, 'tko', 'Bati', 0, 72400, 250, 0.4, 'K', 'IN_USE', '/equipment/dumptruck.jpg'],
    ['dt5', 'Hino 700 Dump Truck', 'DUMP_TRUCK', 'Hino', '700 FS 2848', 'PP 3F-0815', 2022, '2022-08-30', 94000, null, 'srp', 'Puok', 0, 51800, 250, 0.38, 'K', 'AVAILABLE', '/equipment/dumptruck.jpg'],
    ['mx1', 'Hino Concrete Mixer 7 m³', 'CONCRETE_MIXER', 'Hino', 'FM 2PK Mixer', 'KS 3C-5530', 2020, '2020-10-19', 79000, null, 'ksp', 'Kong Pisei culvert works', 0, 61200, 250, 0.42, 'K', 'IN_USE', '/equipment/mixer.jpg'],
    ['cr1', 'Tadano TR-250M Truck Crane 25 t', 'CRANE_TRUCK', 'Tadano', 'TR-250M', 'SR 3D-1140', 2013, '2019-01-15', 115000, null, 'srp', 'Puok bridge site', 6120, 0, 250, 9, 'H', 'IN_USE', '/equipment/crane.jpg'],
    ['wt2', 'Isuzu Water Truck 8,000 L', 'WATER_TRUCK', 'Isuzu', 'FVR 34', 'SR 3B-4410', 2017, '2018-05-22', 41000, null, 'srp', 'Puok', 0, 143200, 250, 0.3, 'K', 'IN_USE', '/equipment/watertruck.jpg'],
    ['pk2', 'Ford Ranger XLT', 'PICKUP', 'Ford', 'Ranger XLT 2.2', 'SR 2CF-3307', 2022, '2022-02-14', 31500, 'sovann', 'srp', 'Siem Reap sites', 0, 63900, 250, 0.11, 'K', 'IN_USE', '/equipment/pickup.jpg'],
    ['pk3', 'Toyota Hilux Revo', 'PICKUP', 'Toyota', 'Hilux Revo 2.4', 'KS 2A-8842', 2021, '2021-06-01', 28900, 'rathana', 'ksp', 'Kong Pisei', 0, 88200, 250, 0.105, 'K', 'IN_USE', '/equipment/pickup.jpg'],
    ['car1', 'Toyota Fortuner 2.4V', 'CAR', 'Toyota', 'Fortuner 2.4V', 'PP 2BX-1688', 2024, '2024-03-05', 48500, 'dara', null, 'Head office (Phnom Penh)', 0, 31800, 250, 0.09, 'K', 'IN_USE', '/equipment/car.jpg'],
    ['car2', 'Toyota Land Cruiser Prado', 'CAR', 'Toyota', 'Prado TX-L', 'PP 2AZ-5521', 2019, '2019-11-12', 62000, null, null, 'Head office (Phnom Penh)', 0, 97400, 250, 0.12, 'K', 'AVAILABLE', '/equipment/car.jpg'],
  ];
  const veh = {};
  await tx(async (db) => {
    let i = 1;
    for (const [k, name, type, brand, model, plate, year, pdate, price, drv, p, loc, h0, o0, intv, rate, meter, st, photo] of V) {
      const code = `EQ-${pad(i++, 3)}`;
      const r = await db.exec(`INSERT INTO vehicles (code, name, vehicle_type, brand, model, plate_no, manufacture_year, purchase_date, purchase_price, currency, driver_id, project_id,
                               location, engine_hours, odometer_km, service_interval_hours, last_service_hours, status, photo_url)
                               VALUES (:1,:2,:3,:4,:5,:6,:7,TO_DATE(:8,'YYYY-MM-DD'),:9,'USD',:10,:11,:12,:13,:14,:15,:16,:17,:18) RETURNING id INTO :19`,
      [code, name, type, brand, model, plate, year, pdate, price, drv ? emp[drv].id : null, p ? prj[p].id : null, loc, h0, o0, intv, h0 - int(20, 120), st, photo, OUT]);
      veh[k] = { id: r.outBinds[0][0], code, name, type, drv, p, hours: h0, odo: o0, rate, meter, st, lastService: h0 - int(20, 120), intv };
      if (drv || p) {
        await db.exec(`INSERT INTO vehicle_assignments (vehicle_id, driver_id, project_id, start_date, assigned_by) VALUES (:1,:2,:3,TO_DATE(:4,'YYYY-MM-DD'),:5)`,
          [veh[k].id, drv ? emp[drv].id : null, p ? prj[p].id : null, p ? (prj[p].start > '2026-01-01' ? prj[p].start : '2026-01-05') : '2026-01-05', users.sreymom.id]);
      }
    }
    // assignment history: ex2 was on Kampot before Siem Reap
    await db.exec(`INSERT INTO vehicle_assignments (vehicle_id, driver_id, project_id, start_date, end_date, assigned_by, status) VALUES (:1,:2,:3,DATE '2025-06-02',DATE '2025-12-17',:4,'ENDED')`,
      [veh.ex2.id, emp.rithy.id, prj.kpt.id, users.sreymom.id]);
    // Drivers / operators with their driving licence (class C = truck & heavy machinery, B = car).
    // Sokha's licence has expired (the Drivers page flags it); Thearith's runs out within a month.
    const LIC = { samnang: 'C', rithy: 'C', vichet: 'C', chamroeun: 'C', sarath: 'C', vibol: 'C', pov: 'C', thearith: 'C', sothea: 'C', sokha: 'C',
      vannak: 'B', sovann: 'B', rathana: 'B', dara: 'B',
      // Spare drivers with no vehicle of their own: they cover when a regular driver is sick or on leave.
      borey: 'C', pisey: 'C' };
    const exp = { sokha: addDays(TODAY, -12), thearith: addDays(TODAY, 21) };
    let li = 0;
    for (const [k, cls] of Object.entries(LIC)) {
      await db.exec(`UPDATE employees SET is_driver = 'Y', licence_no = :n, licence_class = :c, licence_expiry = TO_DATE(:x,'YYYY-MM-DD') WHERE id = :id`,
        { n: `DL-${String(110245 + (li++) * 7319).padStart(9, '0')}`, c: cls, x: exp[k] || `${2028 + (li % 4)}-0${1 + (li % 9)}-15`, id: emp[k].id });
    }
  });

  // ================= day-by-day operations =================
  const workDays = [];
  for (let d = START; d < TODAY; d = addDays(d, 1)) if (dow(d) !== 0) workDays.push(d);
  if (dow(TODAY) !== 0) workDays.push(TODAY);
  const s = { work_days: 26, hours: 8 };

  const attRows = [];
  const leaveRows = [];
  const LEAVE_OF = { 'Annual leave': 'ANNUAL', 'Sick leave (certificate)': 'SICK', 'Wedding of relative': 'SPECIAL', 'Medical appointment': 'SICK' };
  const newId = () => crypto.randomBytes(16).toString('hex').toUpperCase();
  const otRows = [];
  const fuelRows = [];
  const maintRows = [];
  const expRows = [];
  const incRows = [];
  let expSeq = 0, fuelSeq = 0, maintSeq = 0, incSeq = 0;
  const nextExp = (d) => `EXP-${d.slice(0, 4)}-${pad(++expSeq, 5)}`;

  const active = (k, d) => emp[k].join <= d && !(k === 'pisal' && d > '2026-09-30');
  const officeStaff = new Set(['dara', 'sreymom', 'sophea', 'chantha']);
  const approverFor = (creatorKey) => (creatorKey === 'chantha' ? 'sreymom' : 'chantha');

  for (const d of workDays) {
    const isToday = d === TODAY;
    for (const k of Object.keys(emp)) {
      if (!active(k, d)) continue;
      if (HOLIDAY_CHECK(d)) { if (!isToday) attRows.push([emp[k].id, d, null, 'HOLIDAY', null, null, null, 'N', 'N', 'MANUAL', 'Public holiday', users.sophea.id]); continue; }
      const roll = rnd();
      const site = siteOf[k] && !officeStaff.has(k) ? prj[siteOf[k]].id : null;
      const recBy = officeStaff.has(k) ? users.sophea.id : users[prj[siteOf[k] || 'nr1'].mgr].id;
      if (isToday && rnd() < 0.15) continue; // not yet scanned today
      if (roll < 0.025) { attRows.push([emp[k].id, d, site, 'ABSENT', null, null, null, 'N', 'N', 'MANUAL', pick(['No call / no show', 'Sick – no certificate', 'Family matter']), recBy]); continue; }
      if (roll < 0.05) {
        // Every LEAVE day comes from an approved leave request, as it would in real use.
        const note = pick(['Annual leave', 'Sick leave (certificate)', 'Wedding of relative', 'Medical appointment']);
        const lid = newId();
        leaveRows.push({ id: lid, e: emp[k].id, t: LEAVE_OF[note], s: d, en: d, h: 'N', days: 1, r: note, st: 'APPROVED',
          by: users[k] ? users[k].id : recBy, dec: k === 'sophea' ? users.sreymom.id : users.sophea.id, dn: null });
        attRows.push([emp[k].id, d, site, 'LEAVE', null, null, null, 'N', 'N', 'MANUAL', note, recBy, lid]);
        continue;
      }
      const late = rnd() < 0.07;
      const inMin = late ? int(7 * 60 + 11, 7 * 60 + 45) : int(6 * 60 + 35, 7 * 60 + 8);
      const early = rnd() < 0.03;
      const outMin = isToday ? null : early ? int(15 * 60 + 30, 16 * 60 + 45) : int(17 * 60, 17 * 60 + 35);
      const hours = outMin ? Number(r2(D(outMin - inMin - 60).div(60)).toFixed(2)) : null;
      const method = officeStaff.has(k) ? (rnd() < 0.5 ? 'QR' : 'MANUAL') : (rnd() < 0.8 ? 'QR' : 'MANUAL');
      attRows.push([emp[k].id, d, site, 'PRESENT', `${d} ${hm(inMin)}`, outMin ? `${d} ${hm(outMin)}` : null, hours, late ? 'Y' : 'N', early && outMin ? 'Y' : 'N', method, null, method === 'QR' ? users.dara.id : recBy]);

      // overtime on site (asphalt/compaction days)
      if (!officeStaff.has(k) && outMin && !early && rnd() < 0.06) {
        const st = '17:30';
        const en = pick(['19:00', '19:30', '20:00', '21:00']);
        const hrs = hoursBetween(st, en);
        const rate = hourlyRate(emp[k].sal, s.work_days, s.hours);
        const amt = overtimeAmount(hrs, rate, 1.5);
        const pending = d >= '2026-12-01' && rnd() < 0.6;
        const mgrKey = prj[siteOf[k] || 'nr1'].mgr;
        otRows.push([emp[k].id, site, d, st, en, n2(hrs), Number(rate.toFixed(4)), 1.5, n2(amt), emp[k].cur,
          pick(['Asphalt laying before rain', 'Concrete curing for culvert', 'Night compaction', 'Urgent haulage of laterite', 'Equipment recovery']),
          pending ? 'PENDING' : 'APPROVED', pending ? null : users.sophea.id, pending ? null : `${d} 20:30`, users[mgrKey].id]);
      }
    }

    // ---- equipment usage, fuel, maintenance ----
    if (HOLIDAY_CHECK(d)) continue;
    for (const v of Object.values(veh)) {
      if (v.st === 'OUT_OF_SERVICE') continue;
      const paverIdle = v.type === 'ASPHALT_PAVER' && !(d >= '2026-09-01' && d <= '2026-12-11');
      if (paverIdle || (v.type === 'WHEEL_LOADER' && rnd() < 0.55)) continue;
      if (v.code === 'EQ-005' && d >= '2026-12-08') continue; // roller in workshop
      if (v.meter === 'H') v.hours = Number((v.hours + between(6, 9)).toFixed(1)); else v.odo = Math.round(v.odo + between(70, 160));
      v.since = (v.since || 0) + 1;
      if (v.since >= (v.meter === 'H' ? 3 : 4) || (v.type === 'PICKUP' && v.since >= 5)) {
        const meter = v.meter === 'H' ? v.hours : v.odo;
        const used = v.lastMeter ? meter - v.lastMeter : (v.meter === 'H' ? 24 : 450);
        let liters = Number((used * v.rate * between(0.92, 1.08)).toFixed(1));
        if (v.code === 'EQ-003' && d >= '2026-11-16' && d <= '2026-11-20' && !v.anomalyDone) { liters = Number((liters * 1.75).toFixed(1)); v.anomalyDone = true; v.anomaly = true; }
        const khr = rnd() < 0.25;
        const unit = khr ? 100 * int(42, 45) : Number(between(1.02, 1.11).toFixed(3));
        const total = n2(fuelTotal(liters, unit));
        const no = `FUEL-${d.slice(0, 4)}-${pad(++fuelSeq, 5)}`;
        const recorder = v.p ? prj[v.p].mgr : 'vannak';
        const supplier = pick(['Tela Kien Svay', 'PTT Station NR1 km 12', 'Caltex Kong Pisei', 'Sokimex Puok', 'Total Energies Chbar Ampov', 'Local depot (bulk tank)']);
        const rate = rateOn(d);
        const isAnomaly = v.anomaly === true;
        fuelRows.push({ no, d, vid: v.id, pid: v.p ? prj[v.p].id : null, fuel: v.type === 'PICKUP' ? 'DIESEL' : 'DIESEL', liters, unit, total, cur: khr ? 'KHR' : 'USD', rate, meter, supplier,
          anomaly: isAnomaly ? 'Y' : 'N', note: isAnomaly ? `Consumption ${(liters / used).toFixed(2)} L/unit vs usual ${v.rate.toFixed(2)} — review manually` : null, by: users[recorder].id });
        v.anomaly = false;
        const status = d >= '2026-12-09' ? 'PENDING' : 'APPROVED';
        expRows.push({ no: nextExp(d), d, cat: cat.FUEL, desc: `DIESEL ${liters} L – ${v.code} ${v.name}`, amount: total, cur: khr ? 'KHR' : 'USD', rate, method: khr ? 'CASH' : pick(['CASH', 'ABA']),
          vendor: supplier, pid: v.p ? prj[v.p].id : null, vid: v.id, source: 'FUEL', sourceNo: no, status, by: users[recorder].id, ap: status === 'APPROVED' ? users.chantha.id : null });
        v.lastMeter = meter;
        v.since = 0;
      }
      // preventive service each interval
      const sinceSvc = v.meter === 'H' ? v.hours - v.lastService : 0;
      if (v.meter === 'H' && sinceSvc >= v.intv && v.code !== 'EQ-002') {
        const parts = n2(between(160, 340));
        const labor = n2(between(35, 70));
        const no = `MNT-${d.slice(0, 4)}-${pad(++maintSeq, 4)}`;
        maintRows.push({ no, vid: v.id, d, type: rnd() < 0.7 ? 'OIL_CHANGE' : 'PREVENTIVE', desc: `${v.intv}-hour service: engine oil 15W-40, oil/fuel/air filters, greasing`,
          provider: 'In-house workshop (Sao Makara)', parts_list: 'Engine oil 15W-40 (20 L), oil filter, fuel filter ×2, air filter', parts, labor, cur: 'USD', rate: rateOn(d),
          next: addDays(d, 30), hours: v.hours, down: 0.5, status: 'COMPLETED', by: users.vannak.id });
        expRows.push({ no: nextExp(d), d, cat: cat.SPARE_PARTS, desc: `OIL_CHANGE – ${v.code} ${v.name}: ${v.intv}-hour service`, amount: n2(D(parts).plus(labor)), cur: 'USD', rate: rateOn(d), method: 'CASH',
          vendor: 'In-house workshop (Sao Makara)', pid: v.p ? prj[v.p].id : null, vid: v.id, source: 'MAINTENANCE', sourceNo: no, status: d >= '2026-12-09' ? 'PENDING' : 'APPROVED', by: users.vannak.id, ap: d >= '2026-12-09' ? null : users.chantha.id });
        v.lastService = v.hours;
      }
    }
  }
  function HOLIDAY_CHECK(d) { return HOLIDAYS.has(d); }

  // Notable repairs
  const repairs = [
    ['dt3', '2026-08-19', 'TIRE', 'Replaced 2 rear tires 11.00R20 after sidewall damage on laterite haul road', 'Kim Tire Center, Kampong Speu', '2 × tire 11.00R20 Bridgestone', 640, 40, 1, 'COMPLETED'],
    ['ex1', '2026-09-08', 'REPAIR', 'Hydraulic hose burst on boom cylinder – replaced hose and topped up hydraulic oil', 'In-house workshop (Sao Makara)', 'Hydraulic hose 1", fittings, hydraulic oil 40 L', 285, 60, 1, 'COMPLETED'],
    ['wt1', '2026-10-21', 'REPAIR', 'Water pump PTO clutch overhaul', 'Heng Ly Garage, Chbar Ampov', 'PTO clutch kit, bearings', 420, 150, 3, 'COMPLETED'],
    ['gr1', '2026-11-05', 'INSPECTION', 'Annual safety inspection, blade cutting edges replaced', 'Caterpillar dealer service team', 'Cutting edges ×3, bolts', 980, 220, 2, 'COMPLETED'],
    ['bh1', '2026-11-18', 'REPAIR', 'Transmission failure diagnosed – awaiting decision on overhaul vs. retire', 'In-house workshop (Sao Makara)', 'Diagnostics only', 0, 80, 20, 'COMPLETED'],
    ['rl1', '2026-12-08', 'REPAIR', 'Vibration drum bearing replacement (front drum)', 'Caterpillar dealer service team', 'Drum bearings ×2, seals, vibration oil', 1350, 300, 5, 'IN_PROGRESS'],
  ];
  for (const [k, d, type, desc, prov, parts_list, parts, labor, down, status] of repairs) {
    if (d > TODAY) continue;
    const v = veh[k];
    const no = `MNT-${d.slice(0, 4)}-${pad(++maintSeq, 4)}`;
    maintRows.push({ no, vid: v.id, d, type, desc, provider: prov, parts_list, parts, labor, cur: 'USD', rate: rateOn(d), next: null, hours: v.meter === 'H' ? v.hours : null, down, status, by: users.vannak.id });
    const st = d >= '2026-12-08' ? 'PENDING' : 'APPROVED';
    expRows.push({ no: nextExp(d), d, cat: parts > labor ? cat.SPARE_PARTS : cat.VEHICLE_REPAIR, desc: `${type} – ${v.code} ${v.name}: ${desc.slice(0, 120)}`, amount: n2(D(parts).plus(labor)), cur: 'USD', rate: rateOn(d),
      method: 'BANK', vendor: prov, pid: v.p ? prj[v.p].id : null, vid: v.id, source: 'MAINTENANCE', sourceNo: no, status: st, by: users.vannak.id, ap: st === 'APPROVED' ? users.chantha.id : null });
  }

  // Manual expenses (materials, rentals, office, transport...)
  const monthsList = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
  const manual = [
    ['MATERIALS', 'nr1', 'Laterite base material', (m) => `Laterite ${int(380, 620)} m³ delivered to km ${int(2, 14)}`, 'Sok Heng Quarry', [4200, 7800], 'vannak'],
    ['MATERIALS', 'nr1', 'Bitumen', () => `Bitumen 60/70 – ${int(8, 16)} drums`, 'Chip Mong Insee Trading', [2600, 5200], 'vannak'],
    ['MATERIALS', 'ksp', 'Laterite', () => `Laterite ${int(300, 520)} m³ for base course`, 'Kong Pisei Laterite Pit', [3100, 5900], 'sovann'],
    ['MATERIALS', 'srp', 'Asphalt', () => `Asphalt concrete AC14 – ${int(120, 260)} tons`, 'Siem Reap Asphalt Plant', [9800, 18500], 'vannak'],
    ['MATERIALS', 'srp', 'Crushed stone', () => `Crushed stone 0-40 mm ${int(150, 300)} m³`, 'Phnom Kulen Stone Supply', [2900, 5400], 'vannak'],
    ['MATERIALS', 'ksp', 'Culvert pipes', () => `RC pipe culvert Ø800 × ${int(6, 14)} units`, 'Kampong Speu Concrete Products', [1500, 3600], 'sovann'],
    ['RENTAL', 'srp', 'Rental', () => `Rental of 10-ton vibratory roller (${int(6, 12)} days)`, 'Angkor Machinery Rental', [1100, 2200], 'vannak'],
    ['TRANSPORT', 'srp', 'Lowbed', () => 'Lowbed transport of excavator Phnom Penh – Siem Reap', 'Mekong Heavy Transport', [650, 950], 'vannak'],
    ['PROJECT', 'nr1', 'Site camp', () => 'Site camp rent and electricity – Kien Svay', 'Local landlord', [380, 520], 'vannak'],
    ['PROJECT', 'ksp', 'PPE', () => `Safety PPE: helmets, vests, boots (${int(10, 25)} sets)`, 'Safety First Co.', [260, 640], 'sovann'],
    ['PROJECT', 'srp', 'Lab tests', () => 'Material testing – CBR and asphalt core samples', 'Construction Lab Cambodia', [420, 880], 'vannak'],
    ['OFFICE', null, 'Office rent', () => 'Head office rent', 'Toul Tumpung property owner', [850, 850], 'chantha'],
    ['OFFICE', null, 'Utilities', () => 'Electricity (EDC) and water – head office', 'EDC / PPWSA', [120, 210], 'chantha'],
    ['OFFICE', null, 'Internet', () => 'Internet and mobile data packages', 'Telecom provider', [65, 95], 'chantha'],
    ['OFFICE', null, 'Stationery', () => 'Stationery, printer toner and paper', 'Office supply shop', [40, 160], 'chantha'],
    ['OTHER', null, 'Permits', () => 'Vehicle road tax and inspection fees', 'Ministry service counter', [90, 420], 'sreymom'],
  ];
  for (const m of monthsList) {
    for (const [code, p, , descFn, vendor, [lo, hi], by] of manual) {
      const times = code === 'MATERIALS' ? int(1, 3) : 1;
      for (let t = 0; t < times; t++) {
        const day = int(2, 27);
        const d = `${m}-${pad(day, 2)}`;
        if (d > TODAY) continue;
        if (code === 'OTHER' && rnd() < 0.5) continue;
        if (p === 'ksp' && d < '2026-06-01') continue;
        const khr = code === 'OFFICE' && rnd() < 0.5;
        const rate = rateOn(d);
        const usd = n2(between(lo, hi));
        const amount = khr ? Math.round(usd * rate / 100) * 100 : usd;
        let status = 'APPROVED';
        if (d >= '2026-12-07') status = 'PENDING';
        if (m === '2026-10' && code === 'RENTAL') status = 'REJECTED';
        expRows.push({ no: nextExp(d), d, cat: cat[code], desc: descFn(m), amount, cur: khr ? 'KHR' : 'USD', rate, method: code === 'OFFICE' ? pick(['BANK', 'ABA', 'CASH']) : pick(['BANK', 'ACLEDA', 'CHEQUE', 'CASH']),
          vendor, pid: p ? prj[p].id : null, vid: null, source: 'MANUAL', status, by: users[by].id, ap: status === 'PENDING' ? null : users[approverFor(by)].id,
          reject: status === 'REJECTED' ? 'Duplicate of rental already invoiced by the supplier' : null });
      }
    }
  }

  // Income: interim payment certificates
  const ipcs = [
    ['nr1', '2026-07-15', 'IPC #6 – earthworks & subgrade', 38500], ['srp', '2026-07-24', 'IPC #3 – drainage & base course', 46200],
    ['nr1', '2026-08-18', 'IPC #7 – laterite base', 41200], ['ksp', '2026-08-27', 'Advance payment (20%)', 25700],
    ['srp', '2026-09-16', 'IPC #4 – base course', 52800], ['nr1', '2026-09-29', 'IPC #8 – culverts', 29800],
    ['ksp', '2026-10-20', 'IPC #1 – clearing & earthworks', 18400], ['srp', '2026-10-28', 'IPC #5 – asphalt binder course', 61500],
    ['nr1', '2026-11-17', 'IPC #9 – DBST first seal', 44100], ['ksp', '2026-11-26', 'IPC #2 – laterite base', 21900],
    ['srp', '2026-12-04', 'IPC #6 – asphalt wearing course', 58300], ['nr1', '2026-12-10', 'IPC #10 – shoulders', 26400],
  ];
  for (const [p, d, desc, amt] of ipcs) {
    if (d > TODAY) continue;
    const status = d >= '2026-12-08' ? 'PENDING' : 'APPROVED';
    incRows.push({ no: `INC-${d.slice(0, 4)}-${pad(++incSeq, 4)}`, d, pid: prj[p].id, client: P.find((x) => x[0] === p)[9], desc, amount: amt, cur: 'USD', rate: rateOn(d),
      method: 'BANK', status, by: users.chantha.id, ap: status === 'APPROVED' ? users.dara.id : null });
  }

  // ---------- leave requests: upcoming, pending, rejected and cancelled examples (dates relative to today) ----------
  const nextWork = (d) => { let x = d; while (dow(x) === 0) x = addDays(x, 1); return x; };
  const workBetween = (a, b) => { const out = []; for (let x = a; x <= b; x = addDays(x, 1)) if (dow(x) !== 0) out.push(x); return out; };
  const demoLeave = [
    // [employee, type, start offset, end offset, half, reason, status, decision note]
    ['rathana', 'ANNUAL', 8, 11, 'N', 'ចូលរួមពិធីមង្គលការបងប្អូននៅខេត្តតាកែវ', 'PENDING', null],
    ['samnang', 'ANNUAL', 3, 3, 'AM', 'ទៅធនាគារ និងរដ្ឋបាលឃុំ ធ្វើឯកសារដី', 'PENDING', null],
    ['chenda', 'SPECIAL', 15, 17, 'N', 'បុណ្យខួបឪពុក នៅស្រុកកំណើត', 'PENDING', null],
    ['vichet', 'SICK', 1, 2, 'N', 'គ្រុនក្តៅ — មានវិញ្ញាបនបត្រពេទ្យ', 'PENDING', null],
    ['thida', 'ANNUAL', 9, 13, 'N', 'Family trip during the year-end holidays', 'APPROVED', 'Approved — hand over site diary to Pov Rathana'],
    ['makara', 'ANNUAL', 4, 5, 'N', 'Moving house', 'APPROVED', null],
    // a roller operator off sick from today: his roller shows "needs a substitute driver" on the Drivers page
    ['chamroeun', 'SICK', -1, 2, 'N', 'ឈឺខ្នង — វេជ្ជបណ្ឌិតឱ្យសម្រាក ៣ ថ្ងៃ', 'APPROVED', null],
    ['pisey', 'UNPAID', -11, -8, 'N', 'ជួយគ្រួសារច្រូតស្រូវ', 'REJECTED', 'កំណាត់ផ្លូវកំពុងប្រញាប់បញ្ចប់មុនរដូវវស្សា — សូមស្នើម្តងទៀតខែក្រោយ'],
    ['piseth', 'ANNUAL', -20, -19, 'N', 'Personal matter', 'CANCELLED', null],
  ];
  for (const [k, t, a, b, h, r, st, dn] of demoLeave) {
    const s0 = nextWork(addDays(TODAY, a)); const e0 = h === 'N' ? nextWork(addDays(TODAY, b)) : s0;
    const days = h === 'N' ? workBetween(s0, e0 < s0 ? s0 : e0).length : 0.5;
    const lid = newId();
    leaveRows.push({ id: lid, e: emp[k].id, t, s: s0, en: e0 < s0 ? s0 : e0, h, days, r, st, by: users[k] ? users[k].id : users.sophea.id,
      dec: st === 'PENDING' ? null : (k === 'sophea' ? users.sreymom.id : users.sophea.id), dn });
    // Approved leave in the future already blocks those days in attendance.
    if (st === 'APPROVED' && h === 'N') {
      for (const d of workBetween(s0, e0 < s0 ? s0 : e0)) {
        // approved leave replaces any generated attendance on those days
        for (let i = attRows.length - 1; i >= 0; i--) if (attRows[i][0] === emp[k].id && attRows[i][1] === d) attRows.splice(i, 1);
        attRows.push([emp[k].id, d, null, 'LEAVE', null, null, null, 'N', 'N', 'MANUAL', `${t === 'SICK' ? 'Sick' : 'Annual'} leave`, users.sophea.id, lid]);
      }
    }
  }
  async function insertLeave(db) {
    leaveRows.sort((x, y) => (x.s < y.s ? -1 : x.s > y.s ? 1 : 0));
    let n = 0;
    for (const l of leaveRows) {
      await db.exec(`INSERT INTO leave_requests (id, leave_no, employee_id, leave_type, start_date, end_date, half_day, days, reason, status, decision_note, decided_by, decided_at, created_by, created_at)
        VALUES (:lid, :lno, :eid, :ltype, TO_DATE(:sd,'YYYY-MM-DD'), TO_DATE(:ed,'YYYY-MM-DD'), :hd, :ndays, :rsn, :stt, :dnote, :decid,
                CASE WHEN :decid2 IS NULL THEN NULL ELSE LEAST(FROM_TZ(TO_TIMESTAMP(:sd2,'YYYY-MM-DD'),'+07:00') - INTERVAL '2' DAY, SYSTIMESTAMP - INTERVAL '1' HOUR) END, :crby,
                LEAST(FROM_TZ(TO_TIMESTAMP(:sd3,'YYYY-MM-DD'),'+07:00') - INTERVAL '4' DAY, SYSTIMESTAMP - INTERVAL '2' HOUR))`,
      { lid: l.id, lno: `LV-${l.s.slice(0, 4)}-${pad(++n, 4)}`, eid: l.e, ltype: l.t, sd: l.s, ed: l.en, hd: l.h, ndays: l.days, rsn: l.r, stt: l.st, dnote: l.dn,
        decid: l.dec, decid2: l.dec, sd2: l.s, sd3: l.s, crby: l.by });
    }
    console.log(`  leave requests: ${leaveRows.length}`);
  }

  // ---------- bulk insert ----------
  await tx(async (db) => {
    await insertLeave(db);
    const ts = `FROM_TZ(TO_TIMESTAMP(:ci, 'YYYY-MM-DD HH24:MI'), '+07:00')`;
    await db.raw.executeMany(`INSERT INTO attendance (employee_id, work_date, project_id, status, check_in, check_out, work_hours, is_late, is_early_leave, method, notes, recorded_by, leave_id)
      VALUES (:e, TO_DATE(:d,'YYYY-MM-DD'), :p, :s, ${ts}, FROM_TZ(TO_TIMESTAMP(:co, 'YYYY-MM-DD HH24:MI'), '+07:00'), :h, :l, :x, :m, :n, :u, :lid)`,
    attRows.map(([e, d, p, s2, ci, co, h, l, x, m, n, u, lid = null]) => ({ e, d, p, s: s2, ci, co, h, l, x, m, n, u, lid })),
    { bindDefs: { e: { type: oracledb.STRING, maxSize: 32 }, d: { type: oracledb.STRING, maxSize: 10 }, p: { type: oracledb.STRING, maxSize: 32 }, s: { type: oracledb.STRING, maxSize: 10 }, ci: { type: oracledb.STRING, maxSize: 16 },
      co: { type: oracledb.STRING, maxSize: 16 }, h: { type: oracledb.NUMBER }, l: { type: oracledb.STRING, maxSize: 1 }, x: { type: oracledb.STRING, maxSize: 1 }, m: { type: oracledb.STRING, maxSize: 10 }, n: { type: oracledb.DB_TYPE_NVARCHAR, maxSize: 500 }, u: { type: oracledb.STRING, maxSize: 32 }, lid: { type: oracledb.STRING, maxSize: 32 } } });
    console.log(`  attendance: ${attRows.length}`);
    for (const o of otRows) {
      await db.exec(`INSERT INTO overtime_records (employee_id, project_id, work_date, start_time, end_time, hours, hourly_rate, multiplier, amount, currency, reason, status, approved_by, approved_at, created_by, created_at)
                     VALUES (:1,:2,TO_DATE(:3,'YYYY-MM-DD'),:4,:5,:6,:7,:8,:9,:10,:11,:12,:13,FROM_TZ(TO_TIMESTAMP(:14,'YYYY-MM-DD HH24:MI'),'+07:00'),:15, FROM_TZ(TO_TIMESTAMP(:16,'YYYY-MM-DD HH24:MI'),'+07:00'))`, [...o, `${o[2]} 21:00`]);
    }
    console.log(`  overtime: ${otRows.length}`);
    const fuelId = {};
    for (const f of fuelRows) {
      const r = await db.exec(`INSERT INTO fuel_records (fuel_no, fuel_date, vehicle_id, project_id, fuel_type, liters, unit_price, total_amount, currency, exchange_rate, meter_reading, supplier, anomaly_flag, anomaly_note, recorded_by, created_at)
        VALUES (:1,TO_DATE(:2,'YYYY-MM-DD'),:3,:4,:5,:6,:7,:8,:9,:10,:11,:12,:13,:14,:15, FROM_TZ(TO_TIMESTAMP(:16,'YYYY-MM-DD HH24:MI'),'+07:00')) RETURNING id INTO :17`,
      [f.no, f.d, f.vid, f.pid, f.fuel, f.liters, f.unit, f.total, f.cur, f.rate, f.meter, f.supplier, f.anomaly, f.note, f.by, `${f.d} 16:00`, OUT]);
      fuelId[f.no] = r.outBinds[0][0];
    }
    console.log(`  fuel: ${fuelRows.length}`);
    const maintId = {};
    for (const m of maintRows) {
      const r = await db.exec(`INSERT INTO maintenance_records (maint_no, vehicle_id, maint_date, maint_type, description, provider, spare_parts, parts_cost, labor_cost, total_cost, currency, exchange_rate, next_service_date, engine_hours, downtime_days, status, created_by)
        VALUES (:1,:2,TO_DATE(:3,'YYYY-MM-DD'),:4,:5,:6,:7,:8,:9,:10,:11,:12,TO_DATE(:13,'YYYY-MM-DD'),:14,:15,:16,:17) RETURNING id INTO :18`,
      [m.no, m.vid, m.d, m.type, m.desc, m.provider, m.parts_list, m.parts, m.labor, n2(D(m.parts).plus(m.labor)), m.cur, m.rate, m.next, m.hours, m.down, m.status, m.by, OUT]);
      maintId[m.no] = r.outBinds[0][0];
    }
    console.log(`  maintenance: ${maintRows.length}`);
    expRows.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
    let seq = 0;
    for (const e of expRows) {
      const no = `EXP-${e.d.slice(0, 4)}-${pad(++seq, 5)}`;
      const sid = e.source === 'FUEL' ? fuelId[e.sourceNo] : e.source === 'MAINTENANCE' ? maintId[e.sourceNo] : null;
      await db.exec(`INSERT INTO expenses (txn_no, txn_date, category_id, description, amount, currency, exchange_rate, payment_method, vendor, project_id, vehicle_id, source, source_id, status, created_by, approved_by, approved_at, reject_reason, created_at)
        VALUES (:1,TO_DATE(:2,'YYYY-MM-DD'),:3,:4,:5,:6,:7,:8,:9,:10,:11,:12,:13,:14,:15,:16, FROM_TZ(TO_TIMESTAMP(:17,'YYYY-MM-DD HH24:MI'),'+07:00'), :18,
                FROM_TZ(TO_TIMESTAMP(:19,'YYYY-MM-DD HH24:MI'),'+07:00'))`,
      [no, e.d, e.cat, e.desc.slice(0, 500), e.amount, e.cur, e.rate, e.method, e.vendor, e.pid, e.vid, e.source, sid, e.status, e.by, e.ap, e.ap ? `${e.d} 18:00` : null, e.reject || null, `${e.d} 15:00`]);
    }
    console.log(`  expenses: ${expRows.length}`);
    for (const i of incRows) {
      await db.exec(`INSERT INTO income_records (income_no, income_date, project_id, client, description, amount, currency, exchange_rate, payment_method, status, created_by, approved_by, approved_at)
        VALUES (:1,TO_DATE(:2,'YYYY-MM-DD'),:3,:4,:5,:6,:7,:8,:9,:10,:11,:12, FROM_TZ(TO_TIMESTAMP(:13,'YYYY-MM-DD HH24:MI'),'+07:00'))`,
      [i.no, i.d, i.pid, i.client, i.desc, i.amount, i.cur, i.rate, i.method, i.status, i.by, i.ap, i.ap ? `${i.d} 17:00` : null]);
    }
    console.log(`  income: ${incRows.length}`);
    // final equipment meters
    for (const v of Object.values(veh)) {
      await db.exec(`UPDATE vehicles SET engine_hours = :1, odometer_km = :2, last_service_hours = :3, status = CASE WHEN code = 'EQ-005' THEN 'MAINTENANCE' ELSE status END WHERE id = :4`,
        [v.hours, v.odo, v.meter === 'H' ? v.lastService : v.hours, v.id]);
    }
    // make two machines due for service so alerts are visible
    await db.exec(`UPDATE vehicles SET last_service_hours = engine_hours - 238 WHERE code = 'EQ-002'`);
    await db.exec(`UPDATE vehicles SET last_service_hours = engine_hours - 231 WHERE code = 'EQ-004'`);
  });

  // ---------- documents (metadata; scans are uploaded through the app) ----------
  await tx(async (db) => {
    const docs = [
      ['samnang', 'DRIVING_LICENSE', 'Heavy equipment license', 'KH-HE-0193377', '2022-01-10', '2027-01-09'],
      ['vichet', 'DRIVING_LICENSE', 'Heavy equipment license', 'KH-HE-0177420', '2021-12-20', '2026-12-28'],
      ['pov', 'DRIVING_LICENSE', 'Driving license category C', 'PP-C-2045118', '2021-02-01', '2026-12-31'],
      ['thearith', 'DRIVING_LICENSE', 'Driving license category C', 'SR-C-0811362', '2022-04-12', '2027-04-11'],
      ['sothea', 'DRIVING_LICENSE', 'Driving license category C', 'KS-C-0330917', '2020-03-02', '2027-02-14'],
      // Contracts hold salary terms: restricted to roles with documents.restricted (Super Admin, HR).
      ['thida', 'CONTRACT', 'Employment contract (FDC 24 months)', 'HR-CT-2026-031', '2026-10-15', '2028-10-14', 'RESTRICTED'],
      ['rathana', 'NATIONAL_ID', 'Khmer national ID card', '100734412', '2017-05-20', '2027-05-19'],
      // Uploaded by the employee and kept private: only Rathana can open it (HR sees a locked row).
      ['rathana', 'MEDICAL', 'Medical certificate', 'MC-2026-118', '2026-11-02', null, 'PRIVATE', 'rathana'],
    ];
    for (const [k, t, title, no, iss, exp, privacy = 'STAFF', by = 'sophea'] of docs) {
      await db.exec(`INSERT INTO employee_documents (employee_id, doc_type, title, doc_number, issue_date, expiry_date, uploaded_by, privacy) VALUES (:1,:2,:3,:4,TO_DATE(:5,'YYYY-MM-DD'),TO_DATE(:6,'YYYY-MM-DD'),:7,:8)`,
        [emp[k].id, t, title, no, iss, exp, users[by].id, privacy]);
    }
  });

  // ================= payroll through the real API =================
  await loadPermissions();
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const auth = (k) => ({ Authorization: `Bearer ${signToken(users[k])}`, 'Content-Type': 'application/json' });
  const call = async (k, method, url, body) => {
    const r = await fetch(base + url, { method, headers: auth(k), body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${method} ${url} → ${r.status} ${j.error || ''} ${JSON.stringify(j.details || '')}`);
    return j;
  };

  const loans = [
    ['2026-07-20', 'pov', 100, 30, 'Motorbike repair'],
    ['2026-09-03', 'samnang', 300, 50, 'Child school fees'],
    ['2026-10-02', 'pisey', 800000, 200000, 'Family medical expenses'],
    ['2026-11-10', 'chamroeun', 200, 40, 'House roof repair'],
    ['2026-12-01', 'sarath', 500, 100, 'Wedding expenses'],
  ];
  const payMonths = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
  for (const m of payMonths) {
    for (const [d, k, amt, mon, reason] of loans.filter((l) => l[0].slice(0, 7) === m)) {
      const l = await call('chantha', 'POST', '/loans', { employee_id: emp[k].id, loan_date: d, principal: amt, currency: emp[k].cur, monthly_deduction: mon, reason });
      await call('sreymom', 'POST', `/loans/${l.id}/approve`, {});
    }
    const period = await call('sophea', 'POST', '/payroll/periods', { period_month: m });
    // a few bonuses / deductions
    const detail = await call('sophea', 'GET', `/payroll/periods/${period.id}`);
    for (const line of detail.lines) {
      if (m === '2026-09' && line.emp_code === emp.samnang.code) await call('sophea', 'PUT', `/payroll/lines/${line.id}`, { bonuses: 50, note: 'Excellent safety record' });
      if (m === '2026-10' && line.emp_code === emp.rithy.code) await call('sophea', 'PUT', `/payroll/lines/${line.id}`, { other_deductions: 15 });
      if (m === '2026-11' && line.emp_code === emp.vannak.code) await call('sophea', 'PUT', `/payroll/lines/${line.id}`, { bonuses: 150, note: 'Siem Reap milestone' });
    }
    await call('sophea', 'POST', `/payroll/periods/${period.id}/submit`);
    await call('chantha', 'POST', `/payroll/periods/${period.id}/account-review`);
    await call('sreymom', 'POST', `/payroll/periods/${period.id}/approve`);
    await call('sreymom', 'POST', `/payroll/periods/${period.id}/lock`);
    const [y, mo] = m.split('-').map(Number);
    const payDate = `${mo === 12 ? y + 1 : y}-${pad(mo === 12 ? 1 : mo + 1)}-05`;
    await call('chantha', 'POST', `/payroll/periods/${period.id}/pay`, { payment_date: payDate, payment_method: 'ABA' });
    if (m === '2026-09') {
      await tx(async (db) => { await db.exec(`UPDATE employees SET status = 'RESIGNED', notes = 'Resigned 30-Sep-2026 (moved to provincial job)' WHERE id = :1`, [emp.pisal.id]);
        await db.exec(`UPDATE project_assignments SET end_date = DATE '2026-09-30' WHERE employee_id = :1`, [emp.pisal.id]); });
    }
    await call('sophea', 'POST', `/attendance/periods/${m}/close`);
    console.log(`  payroll ${m}: PAID`);
  }
  // December: approved loan + a pending request; overtime pending; payroll not yet generated
  for (const [d, k, amt, mon, reason] of loans.filter((l) => l[0].slice(0, 7) === '2026-12')) {
    const l = await call('chantha', 'POST', '/loans', { employee_id: emp[k].id, loan_date: d, principal: amt, currency: emp[k].cur, monthly_deduction: mon, reason });
    await call('sreymom', 'POST', `/loans/${l.id}/approve`, {});
  }
  await fetch(`${base}/me/loan-request`, { method: 'POST', headers: auth('pov'), body: JSON.stringify({ principal: 150, monthly_deduction: 50, reason: 'Rice farm inputs for family' }) });

  // ================= crews (through the API) =================
  // Borey (foreman, login borey@rccms.local) leads the NR1 earthworks crew; Sarath leads the KSP drainage crew.
  const c1 = await call('sophea', 'POST', '/crews', { name: 'ក្រុមដីការ NR1', project_id: prj.nr1.id, foreman_id: emp.borey.id,
    member_ids: [emp.pisey.id, emp.chenda.id, emp.vichet.id], notes: 'Earthworks and side drains, Km 10–12' });
  const c2 = await call('sophea', 'POST', '/crews', { name: 'ក្រុមលូ KSP', project_id: prj.ksp.id, foreman_id: emp.sarath.id,
    member_ids: [emp.sophal.id, emp.veasna.id] });
  // November food allowance, split by days present, approved by the accountant and handed out by the foreman.
  const nov = await call('borey', 'POST', `/crews/${c1.id}/payouts/split`, { total: 600000, currency: 'KHR', mode: 'DAYS', period_from: '2026-11-01', period_to: '2026-11-30' });
  const p1 = await call('borey', 'POST', `/crews/${c1.id}/payouts`, { purpose: 'ប្រាក់បាយ ខែវិច្ឆិកា', currency: 'KHR', period_from: '2026-11-01', period_to: '2026-11-30',
    lines: nov.lines.map((l) => ({ employee_id: l.employee_id, amount: l.amount, days_present: l.days_present })) });
  await call('chantha', 'POST', `/crews/payouts/${p1.id}/approve`, {});
  for (const l of nov.lines) await call('borey', 'POST', `/crews/payouts/${p1.id}/hand`, { employee_id: l.employee_id });
  // This week's water & meals: waiting for approval.
  const wk = await call('borey', 'POST', `/crews/${c1.id}/payouts/split`, { total: 150000, currency: 'KHR', mode: 'EQUAL' });
  await call('borey', 'POST', `/crews/${c1.id}/payouts`, { purpose: 'ថ្លៃទឹក និងអាហារពេលថ្ងៃ សប្តាហ៍នេះ', currency: 'KHR', lines: wk.lines.map((l) => ({ employee_id: l.employee_id, amount: l.amount })) });
  console.log('  crews: 2, crew payouts: 2');

  // ================= work orders, site diary, notices, safety =================
  const wos = [
    [c1.id, 'vannak', 'ជីកលូបង្ហូរទឹកខាងឆ្វេង Km 10+200 – 10+800', 'Km 10+200 – 10+800 (LHS)', 'HIGH', -6, 4, 'IN_PROGRESS', 60, 'បានជីក 360 m ហើយ — ដីរឹងនៅ Km 10+550'],
    [c1.id, 'vannak', 'ដាក់បំពង់លូបេតុង Ø800 ឆ្លងផ្លូវ', 'Km 11+050', 'URGENT', -1, 2, 'OPEN', 0, null],
    [c1.id, 'vannak', 'សម្អាតគែមផ្លូវ និងរៀបចំសញ្ញាសុវត្ថិភាព', 'Km 9+800 – 10+200', 'NORMAL', -14, -7, 'DONE', 100, 'រួចរាល់ — បានដាក់កោណ 40 និងស្លាកសញ្ញា 6'],
    [c2.id, 'sovann', 'ចាក់បេតុងលូ U-drain ផ្នែកទី២', 'Km 3+100 – 3+400', 'NORMAL', -3, 10, 'OPEN', 0, null],
  ];
  for (const [crew, by, title, location, priority, st, due, status, progress, note] of wos) {
    const w = await call(by, 'POST', '/work-orders', { crew_id: crew, title, location, priority, start_date: addDays(TODAY, st), due_date: addDays(TODAY, due),
      details: 'តាមប្លង់ DWG-NR1-DR-04; ពិនិត្យកម្រិតជម្រាលជាមួយអ្នកវាស់វែងមុនចាក់។' });
    if (status !== 'OPEN') await call(by, 'POST', `/work-orders/${w.id}/progress`, { status, progress, note });
  }
  const diary = [
    [-1, 'SUNNY', 'ជីកលូ 120 m ខាងឆ្វេង; ដឹកដីចេញ 14 ឡាន', 'Km 10+430 – 10+550', null],
    [-2, 'RAIN', 'ភ្លៀងពីម៉ោង 14:00 — ជីកបាន 60 m រួចឈប់; គ្របប្លាស្ទិកលើគំនរដី', 'Km 10+370 – 10+430', 'ទឹកដក់ក្នុងប្រឡាយ ត្រូវការម៉ាស៊ីនបូមទឹក'],
    [-3, 'CLOUDY', 'ជីកលូ 110 m; វាស់កម្រិតជម្រាលជាមួយអ្នកវាស់វែង', 'Km 10+260 – 10+370', null],
    [-4, 'SUNNY', 'ចាប់ផ្តើមជីកលូ; រៀបចំផ្លូវវាងសម្រាប់ឡានដឹក', 'Km 10+200 – 10+260', 'អេស្កាវ៉ាទ័រ EQ-002 មកយឺត 1 ម៉ោង'],
  ];
  await tx(async (db) => {
    for (const [off, w, done, loc, issues] of diary) {
      const d = addDays(TODAY, off);
      if (dow(d) === 0) continue;
      const head = await db.one(`SELECT COUNT(*) n FROM attendance a JOIN crew_members m ON m.employee_id = a.employee_id AND m.crew_id = :c WHERE a.work_date = TO_DATE(:d,'YYYY-MM-DD') AND a.status = 'PRESENT'`, { c: c1.id, d });
      await db.exec(`INSERT INTO crew_diaries (crew_id, work_date, weather, work_done, location, issues, headcount, created_by) VALUES (:c, TO_DATE(:d,'YYYY-MM-DD'), :w, :wd, :l, :i, :h, :u)`,
        { c: c1.id, d, w, wd: done, l: loc, i: issues, h: Number(head.n), u: users.borey.id });
    }
  });
  await call('sophea', 'POST', '/announcements', { title: 'ថ្ងៃឈប់សម្រាកចូលឆ្នាំសកល', body: 'ក្រុមហ៊ុនឈប់សម្រាកនៅថ្ងៃទី 1 មករា។ ការដ្ឋានទាំងអស់ត្រូវរៀបចំសុវត្ថិភាព និងចាក់សោឃ្លាំងមុនថ្ងៃទី 31 ធ្នូ។',
    severity: 'IMPORTANT', pinned: 'Y', publish_on: addDays(TODAY, -2), expires_on: '2027-01-02' });
  await call('sophea', 'POST', '/announcements', { title: 'ពាក់មួកសុវត្ថិភាព និងអាវពន្លឺជានិច្ច', body: 'ចាប់ពីសប្តាហ៍នេះ អ្នកដែលមិនពាក់មួកសុវត្ថិភាព និងអាវពន្លឺ មិនត្រូវចូលការដ្ឋានទេ។ មេការត្រូវពិនិត្យរៀងរាល់ព្រឹក។',
    severity: 'URGENT', pinned: 'N', publish_on: addDays(TODAY, -5) });
  await call('sreymom', 'POST', '/announcements', { title: 'បិទផ្លូវបណ្តោះអាសន្ន NR1 Km 11', body: 'ថ្ងៃព្រហស្បតិ៍ ម៉ោង 7:00–11:00 បិទផ្លូវម្ខាងសម្រាប់ដាក់បំពង់លូ។ អ្នកបើកឡានដឹកសូមប្រើផ្លូវវាង។',
    severity: 'INFO', pinned: 'N', project_id: prj.nr1.id, publish_on: addDays(TODAY, -1) });
  const inc = [
    ['vannak', { incident_date: addDays(TODAY, -47), incident_time: '09:40', crew_id: c1.id, inc_type: 'INJURY', severity: 'MODERATE', location: 'Km 9+900',
      description: 'កម្មករម្នាក់ត្រូវដុំថ្មធ្លាក់ត្រូវជើង ពេលផ្ទុកឡាន', people_involved: 'Long Chenda', action_taken: 'បញ្ជូនទៅមន្ទីរពេទ្យ ឈប់សម្រាក 3 ថ្ងៃ; ហាមឈរជិតឡានពេលផ្ទុក', lost_days: 3 }, 'CLOSED'],
    ['vannak', { incident_date: addDays(TODAY, -12), incident_time: '15:10', crew_id: c1.id, inc_type: 'NEAR_MISS', severity: 'MINOR', location: 'Km 10+300',
      description: 'ឡានដឹកថយក្រោយស្ទើរប៉ះកម្មករ — គ្មាននរណារងរបួស', people_involved: 'Khim Pov', action_taken: 'ដាក់អ្នកណែនាំការថយក្រោយ និងសំឡេងរោទិ៍ថយក្រោយ' }, 'CLOSED'],
    ['sovann', { incident_date: addDays(TODAY, -3), incident_time: '11:20', project_id: prj.ksp.id, inc_type: 'EQUIPMENT_DAMAGE', severity: 'MODERATE', location: 'KSP Km 3+200',
      description: 'ប៊ុលដូហ្ស័រប៉ះបំពង់ទឹកក្រោមដី — ទឹកលេចធ្លាយ', people_involved: 'Mao Sarath' }, 'INVESTIGATING'],
  ];
  for (const [by, body, status] of inc) {
    const x = await call(by, 'POST', '/safety', body);
    if (status !== 'OPEN') await call('sophea', 'PUT', `/safety/${x.id}`, { status });
  }
  console.log('  work orders: 4, diary: 4, notices: 3, incidents: 3');
  server.close();

  const counts = await one(`SELECT (SELECT COUNT(*) FROM employees) e, (SELECT COUNT(*) FROM attendance) a, (SELECT COUNT(*) FROM payrolls) p,
                                   (SELECT COUNT(*) FROM loan_repayments) lr, (SELECT COUNT(*) FROM expenses) x, (SELECT COUNT(*) FROM audit_logs) au FROM dual`);
  console.log('\nSeed complete:', counts);
  console.log(`\nDemo logins (password: ${DEMO_PASSWORD}) — change these before any real use:`);
  for (const [k, email, role] of U) console.log(`  ${role.padEnd(12)} ${email}`);
  await closePool();
}

main().catch(async (e) => { console.error(e); await closePool(); process.exit(1); });
