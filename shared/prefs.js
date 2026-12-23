// Personal settings: every user, whatever their role, sets these for themselves; no administrator is needed.
// One list for the server (validation, sign-in alerts, Telegram) and the web app (the "My settings" page).
// Add a setting here and it shows on the page by itself; a user who never touched it gets `def`.

export const PREFS = [
  // ---- security ----
  { key: 'signin_alert', group: 'security', type: 'choice', def: 'new',
    options: [['new', 'Only a new device', 'តែឧបករណ៍ថ្មី'], ['every', 'Every sign-in', 'រាល់ពេលចូល'], ['off', 'Off', 'បិទ']],
    en: 'Tell me when my account is opened', km: 'ប្រាប់ខ្ញុំពេលមានអ្នកចូលគណនី',
    den: 'A message in the app and on your Telegram with the device and IP.', dkm: 'សារក្នុងប្រព័ន្ធ និងតាម Telegram ប្រាប់ឧបករណ៍ និង IP។' },
  { key: 'failed_alert', group: 'security', type: 'bool', def: true,
    en: 'Warn me about wrong passwords', km: 'ព្រមានពេលមានគេវាយពាក្យសម្ងាត់ខុស',
    den: 'After 3 wrong tries on your account.', dkm: 'ពេលមានគេវាយខុស ៣ ដងលើគណនីរបស់អ្នក។' },
  { key: 'idle_lock', group: 'security', type: 'choice', def: 0,
    options: [[0, 'Never', 'មិនដែល'], [5, '5 minutes', '៥ នាទី'], [15, '15 minutes', '១៥ នាទី'], [30, '30 minutes', '៣០ នាទី'], [60, '1 hour', '១ ម៉ោង']],
    en: 'Sign me out when I leave the screen', km: 'ចាកចេញស្វ័យប្រវត្តិពេលទុកចោល',
    den: 'No mouse, key or touch for this long → signed out (good on a shared computer).', dkm: 'គ្មានការចុច ឬវាយ ក្នុងរយៈពេលនេះ → ចាកចេញ (ល្អសម្រាប់កុំព្យូទ័ររួម)។' },
  { key: 'blur_away', group: 'security', type: 'bool', def: false,
    en: 'Hide the screen when I switch away', km: 'បិទបាំងអេក្រង់ពេលចេញទៅកម្មវិធីផ្សេង',
    den: 'Blurs the page while another window or app is in front, so people nearby cannot read it.', dkm: 'ធ្វើអោយទំព័រព្រិលពេលអ្នកបើកកម្មវិធីផ្សេង ដើម្បីកុំអោយអ្នកនៅក្បែរមើលឃើញ។' },

  // ---- notifications ----
  { key: 'tg_notify', group: 'notify', type: 'bool', def: true,
    en: 'Send my notifications to Telegram', km: 'ផ្ញើការជូនដំណឹងទៅ Telegram',
    den: 'They always stay in the bell 🔔 in the app.', dkm: 'វានៅតែមានក្នុងកណ្តឹង 🔔 ក្នុងប្រព័ន្ធជានិច្ច។' },
  { key: 'tg_level', group: 'notify', type: 'choice', def: 'all',
    options: [['all', 'Everything', 'ទាំងអស់'], ['important', 'Only warnings', 'តែការព្រមាន']],
    en: 'Which ones go to Telegram', km: 'មួយណាខ្លះទៅ Telegram', den: '', dkm: '' },
  { key: 'quiet', group: 'notify', type: 'choice', def: 'off',
    options: [['off', 'Off', 'បិទ'], ['22-06', '22:00 – 06:00', '២២:០០ – ០៦:០០'], ['21-07', '21:00 – 07:00', '២១:០០ – ០៧:០០'], ['20-06', '20:00 – 06:00', '២០:០០ – ០៦:០០']],
    en: 'Quiet hours (no Telegram)', km: 'ម៉ោងស្ងាត់ (គ្មានសារ Telegram)',
    den: 'Warnings and security alerts still come.', dkm: 'ការព្រមាន និងសុវត្ថិភាព នៅតែផ្ញើមក។' },
  { key: 'notify_sound', group: 'notify', type: 'bool', def: true,
    en: 'Sound for new notifications', km: 'សំឡេងពេលមានការជូនដំណឹងថ្មី', den: 'In the app.', dkm: 'ក្នុងប្រព័ន្ធ។' },

  // ---- display & menu ----
  { key: 'font', group: 'display', type: 'choice', def: 'md',
    options: [['sm', 'Small', 'តូច'], ['md', 'Normal', 'ធម្មតា'], ['lg', 'Large', 'ធំ'], ['xl', 'Extra large', 'ធំខ្លាំង']],
    en: 'Text size', km: 'ទំហំអក្សរ', den: '', dkm: '' },
  { key: 'font_family', group: 'display', type: 'font', def: 'battambang',
    options: [['battambang', 'Battambang (default)', 'បាត់ដំបង (លំនាំដើម)'], ['kantumruy', 'Kantumruy Pro', 'កន្ទុំរុយ'], ['noto', 'Noto Sans Khmer', 'ណូតូ សាន'],
      ['noto_serif', 'Noto Serif Khmer', 'ណូតូ សេរីហ្វ'], ['hanuman', 'Hanuman', 'ហនុមាន'], ['nokora', 'Nokora', 'នគរ'], ['siemreap', 'Siemreap', 'សៀមរាប'], ['system', 'Phone / computer font', 'អក្សររបស់ឧបករណ៍']],
    en: 'Font', km: 'ពុម្ពអក្សរ', den: 'For Khmer and Latin text everywhere in the app.', dkm: 'សម្រាប់អក្សរខ្មែរ និងឡាតាំងគ្រប់ទំព័រ។' },
  { key: 'density', group: 'display', type: 'choice', def: 'normal',
    options: [['normal', 'Comfortable', 'ធម្មតា'], ['compact', 'Compact', 'តូចចង្អៀត']],
    en: 'Spacing', km: 'គម្លាត', den: 'Compact fits more rows on the screen.', dkm: '«តូចចង្អៀត» បង្ហាញជួរបានច្រើនជាង។' },
  { key: 'motion', group: 'display', type: 'bool', def: true,
    en: 'Animations', km: 'ចលនា (animation)', den: 'Turn off on a slow phone.', dkm: 'បិទវាលើទូរស័ព្ទយឺត។' },
  { key: 'click_sound', group: 'display', type: 'bool', def: true,
    en: 'Sound when I tap a button', km: 'សំឡេងពេលចុចប៊ូតុង', den: 'A soft click when you tap buttons, tabs and menus.', dkm: 'សំឡេងស្រាលៗពេលចុចប៊ូតុង ថេប និងម៉ឺនុយ។' },
  { key: 'page_size', group: 'display', type: 'choice', def: 0,
    options: [[0, 'Page default', 'តាមទំព័រ'], [15, '15', '១៥'], [30, '30', '៣០'], [50, '50', '៥០'], [100, '100', '១០០']],
    en: 'Rows per table page', km: 'ចំនួនជួរក្នុងតារាងមួយទំព័រ', den: '', dkm: '' },
  { key: 'start_page', group: 'menu', type: 'page', def: '',
    en: 'Open this page after I sign in', km: 'ទំព័របើកដំបូងក្រោយចូល', den: '', dkm: '' },
  { key: 'shortcuts', group: 'menu', type: 'pages', def: [], max: 2,
    en: 'My two phone shortcuts', km: 'ផ្លូវកាត់ ២ នៅខាងក្រោមទូរស័ព្ទ',
    den: 'The buttons beside the QR button at the bottom of the phone screen.', dkm: 'ប៊ូតុងនៅសងខាងប៊ូតុង QR ខាងក្រោមអេក្រង់ទូរស័ព្ទ។' },
  { key: 'nav_hidden', group: 'menu', type: 'pages', def: [], max: 40, hide: true,
    en: 'Hide menu items I do not use', km: 'លាក់មុខងារក្នុងម៉ឺនុយដែលខ្ញុំមិនប្រើ',
    den: 'Only hides them from your menu — your rights do not change.', dkm: 'គ្រាន់តែលាក់ពីម៉ឺនុយរបស់អ្នក — សិទ្ធិមិនប្តូរទេ។' },
];

export const PREF_GROUPS = [
  { key: 'security', en: 'My security', km: 'សុវត្ថិភាពរបស់ខ្ញុំ' },
  { key: 'notify', en: 'Notifications', km: 'ការជូនដំណឹង' },
  { key: 'display', en: 'Display', km: 'ការបង្ហាញ' },
  { key: 'menu', en: 'Menu & start page', km: 'ម៉ឺនុយ និងទំព័រដំបូង' },
];

export const PREF_DEFAULTS = Object.fromEntries(PREFS.map((p) => [p.key, p.def]));

const PATH = /^\/[a-z0-9\-/]{0,60}$/;
/** Keep only known keys with allowed values; anything else falls back to the default. */
export function cleanPrefs(input = {}) {
  const out = {};
  for (const p of PREFS) {
    if (!(p.key in input)) continue;
    const v = input[p.key];
    if (p.type === 'bool') { if (typeof v === 'boolean') out[p.key] = v; }
    else if (p.type === 'choice' || p.type === 'font') { if (p.options.some(([o]) => o === v)) out[p.key] = v; }
    else if (p.type === 'page') { if (v === '' || (typeof v === 'string' && PATH.test(v))) out[p.key] = v; }
    else if (p.type === 'pages') { if (Array.isArray(v)) out[p.key] = [...new Set(v.filter((x) => typeof x === 'string' && PATH.test(x)))].slice(0, p.max); }
  }
  return out;
}

/** Is it quiet hours now (Phnom Penh time) for this setting value, e.g. '22-06'? */
export function inQuietHours(quiet, now = new Date()) {
  if (!quiet || quiet === 'off') return false;
  const [a, b] = quiet.split('-').map(Number);
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Phnom_Penh', hour: '2-digit', hour12: false }).format(now)) % 24;
  return a > b ? h >= a || h < b : h >= a && h < b;
}
