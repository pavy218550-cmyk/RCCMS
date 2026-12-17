// What a worker can do (ជំនាញ). Shared by the API, the web app and the Telegram bot.
//  - machines: vehicle types this skill can drive / operate. Used to suggest a substitute when a driver is on leave.
//  - scene: the machine (or trade) shown on the person's work card (see src/components/WorkCard.jsx).
// Plain ES module with no dependencies.

export const SKILLS = [
  { code: 'DRIVE_CAR', en: 'Car / pickup driver', km: 'បើកឡានតូច / ពីកអាប់', machines: ['CAR', 'PICKUP'], scene: 'PICKUP', emoji: '🚙' },
  { code: 'DRIVE_TRUCK', en: 'Truck driver', km: 'បើកឡានធំ / ឡានដឹក', machines: ['DUMP_TRUCK', 'WATER_TRUCK', 'CONCRETE_MIXER'], scene: 'DUMP_TRUCK', emoji: '🚚' },
  { code: 'EXCAVATOR', en: 'Excavator operator', km: 'បើកអេស្កាវ៉ាទ័រ', machines: ['EXCAVATOR'], scene: 'EXCAVATOR', emoji: '🏗️' },
  { code: 'BACKHOE', en: 'Backhoe operator', km: 'បើកបែកហូ', machines: ['BACKHOE'], scene: 'BACKHOE', emoji: '🚜' },
  { code: 'BULLDOZER', en: 'Bulldozer operator', km: 'បើកប៊ុលដូហ្ស័រ', machines: ['BULLDOZER'], scene: 'BULLDOZER', emoji: '🚜' },
  { code: 'GRADER', en: 'Motor grader operator', km: 'បើកម៉ាស៊ីនពង្រាបដី', machines: ['MOTOR_GRADER'], scene: 'MOTOR_GRADER', emoji: '🛣️' },
  { code: 'ROLLER', en: 'Road roller operator', km: 'បើករ៉ូឡូបង្ហាប់', machines: ['ROAD_ROLLER'], scene: 'ROAD_ROLLER', emoji: '🛞' },
  { code: 'PAVER', en: 'Asphalt paver operator', km: 'បើកម៉ាស៊ីនក្រាលកៅស៊ូ', machines: ['ASPHALT_PAVER'], scene: 'ASPHALT_PAVER', emoji: '🛣️' },
  { code: 'LOADER', en: 'Wheel loader operator', km: 'បើកឡានស្កុប', machines: ['WHEEL_LOADER'], scene: 'WHEEL_LOADER', emoji: '🚜' },
  { code: 'CRANE', en: 'Crane operator', km: 'បើកស្ទូច', machines: ['CRANE_TRUCK'], scene: 'CRANE_TRUCK', emoji: '🏗️' },
  { code: 'MECHANIC', en: 'Mechanic', km: 'ជាងម៉ាស៊ីន', machines: [], scene: 'TOOL_WRENCH', emoji: '🔧' },
  { code: 'WELDER', en: 'Welder', km: 'ជាងផ្សារ', machines: [], scene: 'TOOL_WELDER', emoji: '🧑‍🏭' },
  { code: 'ELECTRICIAN', en: 'Electrician', km: 'ជាងភ្លើង', machines: [], scene: 'TOOL_ELECTRIC', emoji: '⚡' },
  { code: 'MASON', en: 'Mason / concrete', km: 'ជាងបេតុង / ជាងសំណង់', machines: [], scene: 'TOOL_MASON', emoji: '🧱' },
  { code: 'SURVEYOR', en: 'Surveyor', km: 'អ្នកវាស់វែង', machines: [], scene: 'TOOL_SURVEY', emoji: '📐' },
  { code: 'LABORER', en: 'General laborer', km: 'កម្មករទូទៅ', machines: [], scene: 'TOOL_SHOVEL', emoji: '⛏️' },
  { code: 'FOREMAN', en: 'Foreman / supervisor', km: 'មេការ / អ្នកត្រួតពិនិត្យ', machines: [], scene: 'TOOL_SURVEY', emoji: '👷' },
];

export const SKILL_CODES = SKILLS.map((s) => s.code);
/** Skills that drive or operate a machine. */
export const MACHINE_SKILLS = SKILLS.filter((s) => s.machines.length).map((s) => s.code);
/** Sign-in role for a new hire: drivers / operators get DRIVER (vehicles, fuel), everyone else EMPLOYEE. */
export const roleForSkills = (skills = []) => (skills.some((s) => MACHINE_SKILLS.includes(s)) ? 'DRIVER' : 'EMPLOYEE');
export const skillByCode = Object.fromEntries(SKILLS.map((s) => [s.code, s]));

/** Skills that can drive / operate this vehicle type. */
export const skillsForMachine = (vehicleType) => SKILLS.filter((s) => s.machines.includes(vehicleType)).map((s) => s.code);

/** Skin tones offered for the 3D figure (light → dark). */
export const SKIN_TONES = ['#f6d7bd', '#eac29e', '#d9a47a', '#c68a5c', '#a86d43', '#7d4e2d', '#5a3720'];
