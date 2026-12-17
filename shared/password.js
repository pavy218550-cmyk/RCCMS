// Password rules, shared by the API (which enforces them) and the web app (which shows them while typing).
// Plain ES module with no dependencies so both sides import the very same file.

export const PW_MIN = 10;
export const PW_MAX = 128;

// Words attackers try first (checked after undoing common letter swaps such as @→a, 0→o, 3→e).
const COMMON = ['password', 'passw', 'qwerty', 'azerty', 'admin', 'welcome', 'letmein', 'iloveyou', 'monkey', 'dragon',
  'master', 'login', 'secret', 'default', 'changeme', 'test', 'guest', 'root', 'user', 'abc123',
  'rccms', 'company', 'cambodia', 'phnompenh', 'khmer', 'angkor'];
const KEYBOARD = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm', '1234567890', 'abcdefghijklmnopqrstuvwxyz'];
const LEET = { '@': 'a', 4: 'a', 3: 'e', 1: 'i', '!': 'i', 0: 'o', $: 's', 5: 's', 7: 't' };

const deLeet = (s) => s.toLowerCase().replace(/[@4310!$57]/g, (c) => LEET[c]);

/** True if `s` contains 4 keys in a row from a keyboard row or the alphabet / digits, either direction. */
function hasRun(s) {
  const low = s.toLowerCase();
  for (const row of KEYBOARD) {
    for (const r of [row, [...row].reverse().join('')]) {
      for (let i = 0; i + 4 <= r.length; i++) if (low.includes(r.slice(i, i + 4))) return true;
    }
  }
  return false;
}

/**
 * Check a new password. Returns a list of rules with `ok` for each, so the form can show a live checklist.
 * ctx: { email, name } — the password must not contain the person's own e-mail name or name.
 */
export function passwordRules(pw = '', ctx = {}) {
  const s = String(pw);
  const low = deLeet(s);
  const personal = [String(ctx.email || '').split('@')[0], ...String(ctx.name || '').split(/[\s._-]+/)]
    .map((w) => deLeet(w)).filter((w) => w.length >= 3);
  return [
    { code: 'LENGTH', ok: s.length >= PW_MIN && s.length <= PW_MAX, en: `At least ${PW_MIN} characters`, km: `យ៉ាងតិច ${PW_MIN} តួ` },
    { code: 'LOWER', ok: /[a-z]/.test(s), en: 'A small letter (a–z)', km: 'អក្សរតូច (a–z)' },
    { code: 'UPPER', ok: /[A-Z]/.test(s), en: 'A capital letter (A–Z)', km: 'អក្សរធំ (A–Z)' },
    { code: 'DIGIT', ok: /\d/.test(s), en: 'A number (0–9)', km: 'លេខ (0–9)' },
    { code: 'SYMBOL', ok: /[^A-Za-z0-9]/.test(s), en: 'A symbol such as ! @ # $ % & *', km: 'សញ្ញា ដូចជា ! @ # $ % & *' },
    // Only characters every keyboard can type: no spaces, no Khmer or other non-English letters, no emoji.
    { code: 'CHARSET', ok: s === '' || /^[\x21-\x7E]+$/.test(s), en: 'English letters, numbers and symbols only (no spaces or Khmer)', km: 'តែអក្សរអង់គ្លេស លេខ និងសញ្ញា (គ្មានដកឃ្លា ឬអក្សរខ្មែរ)' },
    { code: 'PATTERN', ok: s !== '' && !/(.)\1\1/.test(s) && !hasRun(s), en: 'No easy patterns (aaa, 1234, qwer)', km: 'គ្មានលំនាំងាយទាយ (aaa, 1234, qwer)' },
    { code: 'COMMON', ok: s !== '' && !COMMON.some((w) => low.includes(w)), en: 'No common words (password, admin, rccms…)', km: 'គ្មានពាក្យងាយទាយ (password, admin, rccms…)' },
    { code: 'PERSONAL', ok: s !== '' && !personal.some((w) => low.includes(w)), en: 'Not your name or e-mail', km: 'មិនមានឈ្មោះ ឬអ៊ីមែលរបស់អ្នក' },
  ];
}

/** null when the password is acceptable, otherwise the rules it breaks. */
export function passwordProblems(pw, ctx) {
  const bad = passwordRules(pw, ctx).filter((r) => !r.ok);
  return bad.length ? bad : null;
}

/** Strong random password (14 chars) that passes every rule. Uses the Web Crypto API (browser and Node 19+). */
export function generatePassword(length = 14) {
  const sets = ['abcdefghjkmnpqrstuvwxyz', 'ABCDEFGHJKLMNPQRSTUVWXYZ', '23456789', '!@#$%&*?+=-'];
  const all = sets.join('');
  const rnd = (n) => { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return a[0] % n; };
  for (let tries = 0; tries < 50; tries++) {
    const chars = sets.map((set) => set[rnd(set.length)]);
    while (chars.length < length) chars.push(all[rnd(all.length)]);
    for (let i = chars.length - 1; i > 0; i--) { const j = rnd(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
    const pw = chars.join('');
    if (!passwordProblems(pw)) return pw;
  }
  throw new Error('Could not generate a password');
}
