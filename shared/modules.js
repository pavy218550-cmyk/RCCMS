// The modules (menus) of the system and the actions each one has. This one list drives:
//  • the permission checks on the server (lib/permissions.js),
//  • the role tick grid (Users → Roles & permissions),
//  • the module on/off switches (Super Admin → Features → Modules).
// Adding a module here is all it takes for it to get a switch and a row in the role grid — no other code.
export const MODULES = {
  dashboard:     ['view'],
  employees:     ['view', 'edit', 'salary', 'export'],
  recruitment:   ['view', 'edit'],
  documents:     ['view', 'edit', 'approve', 'restricted'],
  attendance:    ['view', 'edit', 'approve', 'export'],
  crews:         ['view', 'edit', 'approve'],
  workorders:    ['view', 'edit'],
  safety:        ['view', 'edit', 'export'],
  announcements: ['view', 'edit'],
  overtime:      ['view', 'edit', 'approve', 'export'],
  leave:         ['view', 'edit', 'approve', 'export'],
  loans:         ['view', 'edit', 'approve', 'export'],
  payroll:       ['view', 'edit', 'review', 'approve', 'pay', 'cancel', 'export'],
  projects:      ['view', 'edit', 'map', 'export'],
  customers:     ['view', 'edit', 'export'],
  vehicles:      ['view', 'edit', 'export'],
  fuel:          ['view', 'edit', 'export'],
  maintenance:   ['view', 'edit', 'export'],
  expenses:      ['view', 'edit', 'approve', 'export'],
  income:        ['view', 'edit', 'approve', 'export'],
  reports:       ['view', 'export'],
  scanner:       ['view', 'edit'],
  users:         ['view', 'edit', 'roles'],
  settings:      ['view', 'edit'],
  exchange:      ['view', 'edit'],
  audit:         ['view', 'export'],
  // Customer portal: staff publish the finished-work showcase and the service/price list, and reply to
  // the negotiation threads customers start. Customers themselves need no module grant — their pages are
  // gated by the CUSTOMER role, not by this grid.
  portal:        ['view', 'edit'],
};

// Names for the switches. A module missing here still gets a switch, labelled with its key.
export const MODULE_INFO = {
  dashboard:     { en: 'Company dashboard', km: 'ផ្ទាំងគ្រប់គ្រងក្រុមហ៊ុន' },
  employees:     { en: 'Employees', km: 'បុគ្គលិក' },
  recruitment:   { en: 'Job applications', km: 'ពាក្យស្នើសុំការងារ' },
  documents:     { en: 'Document vault', km: 'ឃ្លាំងឯកសារ' },
  attendance:    { en: 'Attendance', km: 'វត្តមាន' },
  crews:         { en: 'Work crews', km: 'ក្រុមការងារ' },
  workorders:    { en: 'Work orders', km: 'ការងារចាត់ឱ្យក្រុម' },
  safety:        { en: 'Site safety', km: 'សុវត្ថិភាពការដ្ឋាន' },
  announcements: { en: 'Notice board', km: 'សេចក្តីជូនដំណឹង' },
  overtime:      { en: 'Overtime', km: 'ម៉ោងបន្ថែម' },
  leave:         { en: 'Leave requests', km: 'សុំច្បាប់' },
  loans:         { en: 'Loans', km: 'ប្រាក់ខ្ចី' },
  payroll:       { en: 'Payroll', km: 'ប្រាក់ខែ' },
  projects:      { en: 'Projects & map', km: 'គម្រោង និងផែនទី' },
  customers:     { en: 'Customers', km: 'អតិថិជន' },
  vehicles:      { en: 'Machines & drivers', km: 'គ្រឿងចក្រ និងអ្នកបើកបរ' },
  fuel:          { en: 'Fuel', km: 'ប្រេងឥន្ធនៈ' },
  maintenance:   { en: 'Maintenance', km: 'ថែទាំ' },
  expenses:      { en: 'Expenses', km: 'ចំណាយ' },
  income:        { en: 'Income', km: 'ចំណូល' },
  reports:       { en: 'Reports', km: 'របាយការណ៍' },
  scanner:       { en: 'Document scanner (OCR)', km: 'ស្កេនឯកសារ (OCR)' },
  users:         { en: 'Users & roles', km: 'អ្នកប្រើ និងតួនាទី' },
  settings:      { en: 'Settings', km: 'ការកំណត់' },
  exchange:      { en: 'Exchange rate', km: 'អត្រាប្តូរប្រាក់' },
  audit:         { en: 'Audit logs', km: 'កំណត់ត្រាសវនកម្ម' },
  portal:        { en: 'Customer portal', km: 'វិបផតថលអតិថិជន' },
};

// These can never be switched off: without them nobody could turn things back on or see who changed what.
export const CORE_MODULES = ['users', 'settings', 'audit'];

// Kinds of record that "Types & categories" lists can classify (Settings → Types & categories).
// A new kind added here (and given its drop-downs in its form) can then be grouped any way, from the app.
export const TYPE_TARGETS = {
  customers: { module: 'customers', en: 'Customers', km: 'អតិថិជន' },
};
