import { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';

// [English, Khmer]
const DICT = {
  appName: ['Road Construction Management System', 'ប្រព័ន្ធគ្រប់គ្រងគម្រោងសាងសង់ផ្លូវ'],
  tagline: ['Build Smarter • Manage Better • Grow Stronger', 'សាងសង់ឆ្លាតវៃ • គ្រប់គ្រងល្អ • រីកចម្រើនរឹងមាំ'],
  dashboard: ['Dashboard', 'ផ្ទាំងគ្រប់គ្រង'], employees: ['Employees', 'បុគ្គលិក'], attendance: ['Attendance', 'វត្តមាន'],
  payroll: ['Payroll', 'បើកប្រាក់ខែ'], overtime: ['Overtime', 'ម៉ោងបន្ថែម'], loans: ['Employee Loans', 'ប្រាក់ខ្ចីបុគ្គលិក'],
  vehicles: ['Vehicles & Equipment', 'យានយន្ត និងគ្រឿងចក្រ'], drivers: ['Drivers & vehicles', 'អ្នកបើកបរ និងឡាន'], docVault: ['Document store', 'ឃ្លាំងឯកសារ'], applications: ['Job applications', 'ពាក្យស្នើសុំការងារ'], crews: ['Work crews', 'ក្រុមការងារ'], myCrew: ['My crew', 'ក្រុមរបស់ខ្ញុំ'], workOrders: ['Work orders', 'ការងារចាត់ឱ្យក្រុម'], safety: ['Site safety', 'សុវត្ថិភាពការដ្ឋាន'], announcements: ['Notice board', 'សេចក្តីជូនដំណឹង'], fuel: ['Fuel Management', 'គ្រប់គ្រងប្រេងឥន្ធនៈ'],
  maintenance: ['Maintenance', 'ថែទាំ'], projects: ['Projects', 'គម្រោង'], expenses: ['Expenses', 'ចំណាយ'], income: ['Income', 'ចំណូល'],
  reports: ['Reports', 'របាយការណ៍'], scanner: ['Document Scanner', 'ស្កេនឯកសារ'], qr: ['QR Scanner', 'ស្កេន QR'],
  users: ['Users & Permissions', 'អ្នកប្រើ និងសិទ្ធិ'], settings: ['Settings', 'ការកំណត់'], audit: ['Audit Logs', 'កំណត់ត្រាសវនកម្ម'], recycleBin: ['Recycle bin', 'ធុងសំរាម'], features: ['Features & switches', 'មុខងារ និងការបិទបើក'], crewSpend: ['Crew expenses', 'ចំណាយតាមក្រុម'], customers: ['Customers', 'អតិថិជន'],
  myPortal: ['My Portal', 'ផ្ទាំងរបស់ខ្ញុំ'], customerPortal: ['Customer portal', 'វិបផតថលអតិថិជន'], leaveMgmt: ['Leave Requests', 'សុំច្បាប់ឈប់សម្រាក'], requestLeave: ['Request leave', 'ស្នើសុំច្បាប់'],
  saved: ['Saved changes', 'បានរក្សាទុកការកែប្រែ'], created: ['Created successfully', 'បានបង្កើតដោយជោគជ័យ'],
  darkMode: ['Dark mode', 'ផ្ទៃងងឹត'], lightMode: ['Light mode', 'ផ្ទៃភ្លឺ'], documents: ['Documents', 'ឯកសារ'],
  main: ['MAIN', 'មេ'], hr: ['PEOPLE', 'ធនធានមនុស្ស'], ops: ['OPERATIONS', 'ប្រតិបត្តិការ'], finance: ['FINANCE', 'ហិរញ្ញវត្ថុ'], system: ['SYSTEM', 'ប្រព័ន្ធ'],
  search: ['Search…', 'ស្វែងរក…'], welcome: ['Welcome back', 'សូមស្វាគមន៍'], todayHappening: ["Here's what's happening today.", 'នេះជាអ្វីដែលកំពុងកើតឡើងថ្ងៃនេះ។'],
  activeEmployees: ['Active Employees', 'បុគ្គលិកសកម្ម'], ongoingProjects: ['Ongoing Projects', 'គម្រោងកំពុងដំណើរការ'],
  monthlyExpenses: ['Monthly Expenses', 'ចំណាយប្រចាំខែ'], equipmentAvailable: ['Equipment Available', 'គ្រឿងចក្រទំនេរ'],
  projectProgress: ['Project Progress', 'វឌ្ឍនភាពគម្រោង'], attendanceSummary: ['Attendance Summary', 'ស្ថានភាពវត្តមាន'],
  recentTransactions: ['Recent Transactions', 'ប្រតិបត្តិការថ្មីៗ'], equipmentStatus: ['Equipment Status', 'ស្ថានភាពគ្រឿងចក្រ'],
  plan: ['Plan', 'ផែនការ'], actual: ['Actual', 'ជាក់ស្តែង'], present: ['Present', 'វត្តមាន'], absent: ['Absent', 'អវត្តមាន'],
  late: ['Late', 'យឺត'], leave: ['Leave', 'ច្បាប់'], viewAll: ['View all', 'មើលទាំងអស់'], available: ['Available', 'ទំនេរ'],
  inService: ['In Service', 'កំពុងប្រើ'], inMaintenance: ['Maintenance', 'កំពុងថែទាំ'], viewProjects: ['View Projects', 'មើលគម្រោង'],
  togetherBetter: ['Together for Better Infrastructure', 'រួមគ្នាដើម្បីហេដ្ឋារចនាសម្ព័ន្ធប្រសើរ'],
  quickActions: ['Quick Actions', 'សកម្មភាពរហ័ស'], addEmployee: ['Add Employee', 'បន្ថែមបុគ្គលិក'], scanDocument: ['Scan Document', 'ស្កេនឯកសារ'],
  recordAttendance: ['Record Attendance', 'កត់វត្តមាន'], addExpense: ['Add Expense', 'បន្ថែមចំណាយ'], addFuel: ['Add Fuel Record', 'កត់ប្រេង'],
  createProject: ['Create Project', 'បង្កើតគម្រោង'], generatePayroll: ['Generate Payroll', 'គណនាប្រាក់ខែ'],
  save: ['Save', 'រក្សាទុក'], cancel: ['Cancel', 'បោះបង់'], edit: ['Edit', 'កែប្រែ'], add: ['Add', 'បន្ថែម'], new: ['New', 'ថ្មី'],
  approve: ['Approve', 'អនុម័ត'], reject: ['Reject', 'បដិសេធ'], close: ['Close', 'បិទ'], confirm: ['Confirm', 'បញ្ជាក់'],
  export: ['Export', 'នាំចេញ'], print: ['Print', 'បោះពុម្ព'], download: ['Download', 'ទាញយក'], loading: ['Loading…', 'កំពុងផ្ទុក…'],
  noData: ['No records yet', 'មិនទាន់មានទិន្នន័យ'], actions: ['Actions', 'សកម្មភាព'], status: ['Status', 'ស្ថានភាព'], all: ['All', 'ទាំងអស់'],
  date: ['Date', 'កាលបរិច្ឆេទ'], amount: ['Amount', 'ចំនួនទឹកប្រាក់'], description: ['Description', 'ការពិពណ៌នា'], total: ['Total', 'សរុប'],
  signIn: ['Sign in', 'ចូលប្រព័ន្ធ'], signOut: ['Sign out', 'ចាកចេញ'], email: ['Email', 'អ៊ីមែល'], password: ['Password', 'ពាក្យសម្ងាត់'],
  rememberMe: ['Keep me signed in on this device', 'រក្សាការចូលនៅលើឧបករណ៍នេះ'], orContinue: ['or continue with', 'ឬបន្តជាមួយ'],
  googleNotConfigured: ['Google Sign-In is not configured yet (set GOOGLE_CLIENT_ID on the server).', 'Google Sign-In មិនទាន់បានកំណត់ (ត្រូវកំណត់ GOOGLE_CLIENT_ID)'],
  employee: ['Employee', 'បុគ្គលិក'], project: ['Project', 'គម្រោង'], equipment: ['Equipment', 'គ្រឿងចក្រ'], position: ['Position', 'តួនាទី'],
  department: ['Department', 'ផ្នែក'], phone: ['Phone', 'ទូរស័ព្ទ'], salary: ['Salary', 'ប្រាក់ខែ'], joinDate: ['Join date', 'ថ្ងៃចូលធ្វើការ'],
  checkIn: ['Check In', 'ចូលធ្វើការ'], checkOut: ['Check Out', 'ចេញពីការងារ'], hours: ['Hours', 'ម៉ោង'],
  gross: ['Gross Salary', 'ប្រាក់ខែដុល'], net: ['Net Salary', 'ប្រាក់ខែសុទ្ធ'], basic: ['Basic Salary', 'ប្រាក់ខែគោល'],
  allowance: ['Allowance', 'ប្រាក់ឧបត្ថម្ភ'], bonus: ['Bonus', 'ប្រាក់រង្វាន់'], loanDeduction: ['Loan Deduction', 'កាត់ប្រាក់ខ្ចី'],
  otherDeduction: ['Other Deductions', 'ការកាត់ផ្សេងៗ'], payslip: ['Payslip', 'បង្កាន់ដៃប្រាក់ខែ'], remaining: ['Remaining', 'នៅសល់'],
  currentProject: ['Current Project', 'គម្រោងបច្ចុប្បន្ន'], onProgress: ['In Progress', 'កំពុងដំណើរការ'],
  scanToCheckIn: ['Scan to Check In', 'ស្កេនដើម្បីចូលធ្វើការ'], todayAttendance: ["Today's Attendance", 'វត្តមានថ្ងៃនេះ'],
  netSalaryLast: ['Net Salary', 'ប្រាក់ខែសុទ្ធ'], myAttendance: ['My Attendance', 'វត្តមានរបស់ខ្ញុំ'], myPayslips: ['My Payslips', 'បង្កាន់ដៃប្រាក់ខែរបស់ខ្ញុំ'],
  myLoans: ['My Loans', 'ប្រាក់ខ្ចីរបស់ខ្ញុំ'], requestAdvance: ['Request salary advance', 'ស្នើសុំបុរេប្រទានប្រាក់ខែ'],
  secure: ['Secure & Reliable', 'សុវត្ថិភាព និងទុកចិត្តបាន'], cloudReady: ['Any Device', 'គ្រប់ឧបករណ៍'], realtime: ['Real-Time Updates', 'ទិន្នន័យភ្លាមៗ'],
  smartCambodia: ['Smart Management for a Stronger Cambodia', 'ការគ្រប់គ្រងឆ្លាតវៃ ដើម្បីកម្ពុជារឹងមាំ'],
  notifications: ['Notifications', 'ការជូនដំណឹង'], markAllRead: ['Mark all read', 'សម្គាល់ថាបានអានទាំងអស់'],
  changePassword: ['Change password', 'ប្តូរពាក្យសម្ងាត់'], language: ['Language', 'ភាសា'], currency: ['Currency', 'រូបិយប័ណ្ណ'],
  exchangeRate: ['Exchange rate', 'អត្រាប្តូរប្រាក់'], maintenanceAlerts: ['Maintenance Alerts', 'ការជូនដំណឹងថែទាំ'],
  expiringDocs: ['Expiring Documents', 'ឯកសារជិតផុតកំណត់'], payrollTrend: ['Payroll (last 6 months)', 'ប្រាក់ខែ (៦ខែចុងក្រោយ)'],
  expenseTrend: ['Monthly expenses by type', 'ចំណាយប្រចាំខែតាមប្រភេទ'], recentActivity: ['Recent Activity', 'សកម្មភាពថ្មីៗ'],
  outstandingLoans: ['Outstanding Loans', 'ប្រាក់ខ្ចីមិនទាន់សង'], incomeYtd: ['Income (YTD)', 'ចំណូល (ឆ្នាំនេះ)'], expensesYtd: ['Expenses (YTD)', 'ចំណាយ (ឆ្នាំនេះ)'],
  fuelThisMonth: ['Fuel this month', 'ប្រេងខែនេះ'], maintThisMonth: ['Maintenance this month', 'ថែទាំខែនេះ'], salaryLastPayroll: ['Salary (last payroll)', 'ប្រាក់ខែ (ចុងក្រោយ)'],
  totalVehicles: ['Vehicles & equipment', 'យានយន្ត និងគ្រឿងចក្រ'], pendingApprovals: ['Pending approvals', 'រង់ចាំអនុម័ត'],
  siteMap: ['Site Map', 'ផែនទីការដ្ឋាន'], sites: ['Work sites', 'ទីតាំងការងារ'], route: ['Road alignment', 'ខ្សែផ្លូវ'],
  street: ['Street', 'ផ្លូវ'], satellite: ['Satellite', 'ផ្កាយរណប'], myLocation: ['My location', 'ទីតាំងខ្ញុំ'],
};

const I18nCtx = createContext(null);

export function I18nProvider({ children }) {
  const [lang, setLang] = useState(() => localStorage.getItem('rccms.lang') || 'km');
  useEffect(() => { localStorage.setItem('rccms.lang', lang); document.documentElement.lang = lang; }, [lang]);
  const t = useCallback((key, fallback) => {
    const e = DICT[key];
    if (!e) return fallback ?? key;
    return lang === 'km' ? e[1] : e[0];
  }, [lang]);
  /** Pick the Khmer or English field of a record: tr(row, 'name') → row.name_km / row.name_en */
  const tr = useCallback((row, base = 'name') => {
    if (!row) return '';
    if (lang === 'km') return row[`${base}_km`] || row[`${base}_en`] || row[base] || '';
    return row[`${base}_en`] || row[base] || row[`${base}_km`] || '';
  }, [lang]);
  const value = useMemo(() => ({ lang, setLang, t, tr }), [lang, t, tr]);
  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>;
}
export const useI18n = () => useContext(I18nCtx);

// Human labels for enum values (both languages)
const ENUMS = {
  ACTIVE: ['Active', 'សកម្ម'], INACTIVE: ['Inactive', 'អសកម្ម'], ON_LEAVE: ['On Leave', 'ឈប់សម្រាក'], RESIGNED: ['Resigned', 'លាឈប់'], TERMINATED: ['Terminated', 'បញ្ចប់ការងារ'],
  PRESENT: ['Present', 'មក'], ABSENT: ['Absent', 'អវត្តមាន'], LEAVE: ['Leave', 'ច្បាប់'], HOLIDAY: ['Holiday', 'ថ្ងៃឈប់សម្រាក'], OTHER: ['Other', 'ផ្សេងៗ'],
  PENDING: ['Pending', 'រង់ចាំ'], APPROVED: ['Approved', 'បានអនុម័ត'], REJECTED: ['Rejected', 'បានបដិសេធ'], PAID: ['Paid', 'បានបង់'], UNPAID: ['Unpaid', 'មិនទាន់បង់'],
  CANCELLED: ['Cancelled', 'បានលុបចោល'], DRAFT: ['Draft', 'សេចក្តីព្រាង'], REVIEW: ['Review', 'កំពុងពិនិត្យ'], LOCKED: ['Locked', 'បានចាក់សោ'],
  AVAILABLE: ['Available', 'ទំនេរ'], IN_USE: ['In Use', 'កំពុងប្រើ'], MAINTENANCE: ['Maintenance', 'ថែទាំ'], OUT_OF_SERVICE: ['Out of Service', 'ខូច'], RETIRED: ['Retired', 'ឈប់ប្រើ'],
  PLANNING: ['Planning', 'រៀបចំផែនការ'], ON_HOLD: ['On Hold', 'ផ្អាក'], COMPLETED: ['Completed', 'បានបញ្ចប់'], SCHEDULED: ['Scheduled', 'បានកំណត់ពេល'], IN_PROGRESS: ['In Progress', 'កំពុងធ្វើ'],
  EXCAVATOR: ['Excavator', 'អេស្កាវ៉ាទ័រ'], BULLDOZER: ['Bulldozer', 'ប៊ុលដូហ្ស័រ'], MOTOR_GRADER: ['Motor Grader', 'ម៉ាស៊ីនពង្រាបដី'], ROAD_ROLLER: ['Road Roller', 'រ៉ូឡូបង្ហាប់'],
  ASPHALT_PAVER: ['Asphalt Paver', 'ម៉ាស៊ីនក្រាលកៅស៊ូ'], DUMP_TRUCK: ['Dump Truck', 'ឡានដឹកដី'], WATER_TRUCK: ['Water Truck', 'ឡានទឹក'], PICKUP: ['Pickup Truck', 'ឡានភីកអាប់'],
  WHEEL_LOADER: ['Wheel Loader', 'ឡានស្កុប'], BACKHOE: ['Backhoe Loader', 'បេកហូ'],
  CAR: ['Car / SUV', 'រថយន្តទេសចរណ៍'], CONCRETE_MIXER: ['Concrete Mixer Truck', 'ឡានលាយបេតុង'], CRANE_TRUCK: ['Crane Truck', 'ឡានស្ទូច'],
  ANNUAL: ['Annual leave', 'ច្បាប់ប្រចាំឆ្នាំ'], SICK: ['Sick leave', 'ច្បាប់ឈឺ'], SPECIAL: ['Special leave', 'ច្បាប់ពិសេស'], MATERNITY: ['Maternity leave', 'ច្បាប់លំហែមាតុភាព'],
  AM: ['Morning', 'ពេលព្រឹក'], PM_HALF: ['Afternoon', 'ពេលរសៀល'],
  MALE: ['Male', 'ប្រុស'], FEMALE: ['Female', 'ស្រី'], QR: ['QR', 'QR'], MANUAL: ['Manual', 'ដោយដៃ'],
  PREVENTIVE: ['Preventive', 'ថែទាំបង្ការ'], REPAIR: ['Repair', 'ជួសជុល'], INSPECTION: ['Inspection', 'ត្រួតពិនិត្យ'], TIRE: ['Tire', 'កង់'], OIL_CHANGE: ['Oil change', 'ប្តូរប្រេងម៉ាស៊ីន'],
  SUPER_ADMIN: ['Super Admin', 'អ្នកគ្រប់គ្រងជាន់ខ្ពស់'], ADMIN: ['Admin', 'អ្នកគ្រប់គ្រង'], HR: ['HR Manager', 'ប្រធានធនធានមនុស្ស'], ACCOUNTANT: ['Accountant', 'គណនេយ្យករ'],
  PM: ['Project Manager', 'ប្រធានគម្រោង'], DRIVER: ['Driver / Operator', 'អ្នកបើកបរ / ប្រតិបត្តិករ'], PRIMARY: ['Regular driver', 'អ្នកបើកប្រចាំ'], SUBSTITUTE: ['Substitute', 'អ្នកជំនួស'], PAUSED: ['Paused', 'ផ្អាកបណ្តោះអាសន្ន'], SUBMITTED: ['Waiting for approval', 'រង់ចាំអនុម័ត'], ARCHIVED: ['Archived', 'បានបិទ'], CREW: ['Crew foreman', 'មេការក្រុម'], ENDED: ['Ended', 'បានបញ្ចប់'], EMPLOYEE: ['Employee', 'បុគ្គលិក'], DISABLED: ['Disabled', 'បិទ'],
  NATIONAL_ID: ['National ID', 'អត្តសញ្ញាណប័ណ្ណ'], PASSPORT: ['Passport', 'លិខិតឆ្លងដែន'], FAMILY_BOOK: ['Family book', 'សៀវភៅគ្រួសារ'],
  BIRTH_CERTIFICATE: ['Birth certificate', 'សំបុត្រកំណើត'], CV: ['CV / résumé', 'ប្រវត្តិរូបសង្ខេប (CV)'], CERTIFICATE: ['Certificate / diploma', 'វិញ្ញាបនបត្រ / សញ្ញាបត្រ'],
  MEDICAL: ['Medical certificate', 'លិខិតបញ្ជាក់សុខភាព'], BANK_BOOK: ['Bank account book', 'សៀវភៅគណនីធនាគារ'], POLICE_RECORD: ['Police clearance', 'លិខិតបញ្ជាក់ពីប៉ូលិស'],
  STAFF: ['HR & admin', 'HR និងអ្នកគ្រប់គ្រង'], RESTRICTED: ['Restricted', 'កម្រិតខ្ពស់'], PRIVATE: ['Private', 'ឯកជន'], FOREIGN_ID: ['Foreign ID', 'អត្តសញ្ញាណបរទេស'], DRIVING_LICENSE: ['Driving License', 'ប័ណ្ណបើកបរ'],
  CONTRACT: ['Contract', 'កិច្ចសន្យា'], FUEL_RECEIPT: ['Fuel Receipt', 'វិក្កយបត្រប្រេង'], MAINTENANCE_INVOICE: ['Maintenance Invoice', 'វិក្កយបត្រជួសជុល'],
  EXPENSE_RECEIPT: ['Expense Receipt', 'បង្កាន់ដៃចំណាយ'], PHOTO: ['Photo', 'រូបថត'], VERIFIED: ['Verified', 'បានផ្ទៀងផ្ទាត់'],
  FUEL: ['Fuel', 'ប្រេង'], PAYROLL: ['Payroll', 'ប្រាក់ខែ'], EXPENSE: ['Expense', 'ចំណាយ'], INCOME: ['Income', 'ចំណូល'], DIESEL: ['Diesel', 'ម៉ាស៊ូត'], GASOLINE: ['Gasoline', 'សាំង'],
  CASH: ['Cash', 'សាច់ប្រាក់'], BANK: ['Bank transfer', 'ផ្ទេរតាមធនាគារ'],
  ROAD_SECTION: ['Road section', 'កំណាត់ផ្លូវ'], BRIDGE: ['Bridge', 'ស្ពាន'], CULVERT: ['Culvert', 'លូ'], DRAINAGE: ['Drainage', 'ប្រព័ន្ធលូបង្ហូរទឹក'],
  INTERSECTION: ['Intersection', 'ផ្លូវប្រសព្វ'], CAMP: ['Site camp', 'ជំរុំការដ្ឋាន'], QUARRY: ['Quarry / borrow pit', 'អណ្តូងថ្ម / ដី'],
  BATCH_PLANT: ['Batch plant', 'រោងចក្រលាយបេតុង/កៅស៊ូ'], STOCKPILE: ['Stockpile', 'ទីតាំងគរសម្ភារៈ'],
  PLANNED: ['Planned', 'គ្រោងទុក'], DONE: ['Done', 'រួចរាល់'], OWN_PROJECTS: ['Own projects only', 'តែគម្រោងរបស់ខ្លួន'],
  OPEN: ['Open', 'មិនទាន់ធ្វើ'], SUNNY: ['Sunny', 'ថ្ងៃភ្លឺ'], CLOUDY: ['Cloudy', 'មេឃស្រទំ'], RAIN: ['Rain', 'ភ្លៀង'], HEAVY_RAIN: ['Heavy rain', 'ភ្លៀងខ្លាំង'],
  LOW: ['Low', 'ទាប'], NORMAL: ['Normal', 'ធម្មតា'], HIGH: ['High', 'ខ្ពស់'], URGENT: ['Urgent', 'បន្ទាន់'],
  INJURY: ['Injury', 'របួស'], NEAR_MISS: ['Near miss', 'ស្ទើរកើតគ្រោះ'], EQUIPMENT_DAMAGE: ['Equipment damage', 'ខូចខាតគ្រឿងចក្រ'], VEHICLE_ACCIDENT: ['Vehicle accident', 'គ្រោះថ្នាក់យានយន្ត'], ENVIRONMENT: ['Environment', 'បរិស្ថាន'],
  MINOR: ['Minor', 'តិចតួច'], MODERATE: ['Moderate', 'មធ្យម'], SERIOUS: ['Serious', 'ធ្ងន់'], CRITICAL: ['Critical', 'ធ្ងន់ធ្ងរខ្លាំង'],
  INVESTIGATING: ['Investigating', 'កំពុងស៊ើបអង្កេត'], CLOSED: ['Closed', 'បានបិទ'], INFO: ['Info', 'ព័ត៌មាន'], IMPORTANT: ['Important', 'សំខាន់'],
};
export function useEnum() {
  const { lang } = useI18n();
  return useCallback((v) => (ENUMS[v] ? ENUMS[v][lang === 'km' ? 1 : 0] : (v || '').replaceAll('_', ' ')), [lang]);
}
