// System reference data every install needs (roles + their default permissions, company settings, expense
// categories, job positions). Idempotent, so it is safe to run on a fresh DB or an existing one. Shared by
// scripts/seed.js (demo) and scripts/bootstrap-admin.js (empty install). No demo transactions here.
import { ensureDefaultPermissions } from '../src/lib/permissions.js';

export async function seedReference(db) {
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
                   VALUES (:1,:2,:3,:4,:5,:6,:7,'Y',:8) ON CONFLICT (code) DO NOTHING`, [c, en, km, so, color, de, dk, c === 'PM' ? 'OWN_PROJECTS' : 'ALL']);
  }
  await ensureDefaultPermissions(db); // DRIVER / CUSTOMER roles come from the migrations; this fills every role's defaults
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
  for (const [k, v] of Object.entries(settings)) await db.exec('INSERT INTO company_settings (setting_key, setting_value) VALUES (:1,:2) ON CONFLICT DO NOTHING', [k, v]);
  const cats = [['SALARY', 'Salary', 'ប្រាក់ខែ', '#172B4D'], ['FUEL', 'Fuel', 'ប្រេងឥន្ធនៈ', '#F59E0B'], ['VEHICLE_REPAIR', 'Vehicle Repair', 'ជួសជុលយានយន្ត', '#DC2626'],
    ['SPARE_PARTS', 'Spare Parts', 'គ្រឿងបន្លាស់', '#EA580C'], ['MATERIALS', 'Materials', 'សម្ភារៈសំណង់', '#2563EB'], ['TRANSPORT', 'Transportation', 'ដឹកជញ្ជូន', '#0891B2'],
    ['OFFICE', 'Office Expenses', 'ចំណាយការិយាល័យ', '#7C3AED'], ['RENTAL', 'Equipment Rental', 'ជួលគ្រឿងចក្រ', '#DB2777'], ['PROJECT', 'Project Expenses', 'ចំណាយគម្រោង', '#16A34A'],
    ['OTHER', 'Other Expenses', 'ចំណាយផ្សេងៗ', '#64748B']];
  for (const c of cats) await db.exec('INSERT INTO expense_categories (code, name_en, name_km, color) VALUES (:1,:2,:3,:4) ON CONFLICT DO NOTHING', c);
  const positions = [
    ['General Director', 'អគ្គនាយក', 'Management'], ['Admin Officer', 'មន្ត្រីរដ្ឋបាល', 'Administration'], ['HR Manager', 'ប្រធានធនធានមនុស្ស', 'Human Resources'],
    ['Accountant', 'គណនេយ្យករ', 'Finance'], ['Project Manager', 'ប្រធានគម្រោង', 'Projects'], ['Site Engineer', 'វិស្វករការដ្ឋាន', 'Projects'],
    ['Surveyor', 'អ្នកវាស់វែង', 'Projects'], ['Foreman', 'មេការ', 'Operations'], ['Excavator Operator', 'អ្នកបើកអេស្កាវ៉ាទ័រ', 'Equipment'],
    ['Bulldozer Operator', 'អ្នកបើកប៊ុលដូហ្ស័រ', 'Equipment'], ['Grader Operator', 'អ្នកបើកម៉ាស៊ីនពង្រាប', 'Equipment'], ['Roller Operator', 'អ្នកបើករ៉ូឡូបង្ហាប់', 'Equipment'],
    ['Paver Operator', 'អ្នកបើកម៉ាស៊ីនក្រាលកៅស៊ូ', 'Equipment'], ['Truck Driver', 'អ្នកបើកឡានដឹក', 'Transport'], ['Mechanic', 'ជាងម៉ាស៊ីន', 'Workshop'],
    ['Storekeeper', 'អ្នកគ្រប់គ្រងឃ្លាំង', 'Operations'], ['Laborer', 'កម្មករ', 'Operations'],
  ];
  for (const p of positions) await db.exec('INSERT INTO positions (name_en, name_km, department) VALUES (:1,:2,:3) ON CONFLICT DO NOTHING', p);
}
