// Machine-readable zone (ICAO 9303, TD1 – 3 lines × 30) of the Cambodian national ID card.
// The MRZ carries check digits, so values that pass them can be trusted far more than free OCR text.

const VAL = (c) => (c === '<' ? 0 : /\d/.test(c) ? Number(c) : /[A-Z]/.test(c) ? c.charCodeAt(0) - 55 : -1);

/** ICAO 7-3-1 check digit of a field. */
export function checkDigit(s) {
  let sum = 0;
  for (let i = 0; i < s.length; i++) {
    const v = VAL(s[i]);
    if (v < 0) return -1;
    sum += v * [7, 3, 1][i % 3];
  }
  return sum % 10;
}

// OCR often confuses letters and digits; inside numeric fields map the usual suspects back to digits.
const DIGIT_FIX = { O: '0', Q: '0', D: '0', I: '1', L: '1', Z: '2', S: '5', G: '6', B: '8', T: '7' };
const digits = (s) => s.replace(/[OQDILZSGBT]/g, (c) => DIGIT_FIX[c]);

/** Clean one OCR'd MRZ line: upper case, no spaces, guillemets and look-alikes → '<'. */
export function cleanLine(l) {
  return l.toUpperCase().replace(/\s+/g, '').replace(/[«‹]/g, '<<').replace(/[\[\]{}()|]/g, '<').replace(/[^A-Z0-9<]/g, '');
}

const yymmdd = (s, future) => {
  const y = Number(s.slice(0, 2)), m = Number(s.slice(2, 4)), d = Number(s.slice(4, 6));
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  const now = new Date().getFullYear() % 100;
  const full = future ? 2000 + y : (y > now ? 1900 + y : 2000 + y);
  return `${full}-${s.slice(2, 4)}-${s.slice(4, 6)}`;
};

/**
 * Parse the MRZ out of OCR text. Returns { fields, checks } where checks[field] is true when the
 * field's check digit matched (trust it), false when it did not (show it, but ask the person to check).
 */
export function parseMRZ(text) {
  const lines = String(text || '').split(/\n+/).map(cleanLine).filter((l) => l.length >= 14);
  const fields = {}, checks = {};
  const l1 = lines.find((l) => /^[I1][D0O<]?[<]?KHM/.test(l) || /^IDKHM/.test(l));
  if (l1) {
    const body = l1.slice(l1.indexOf('KHM') + 3);
    const num = digits(body.slice(0, 9)), chk = digits(body[9] || '');
    if (/^\d{9}$/.test(num)) { fields.id_number = num; checks.id_number = String(checkDigit(num)) === chk; }
  }
  const l2 = lines.find((l) => /^\d{7}[MF<]\d{7}/.test(digits(l.slice(0, 7)) + l[7] + digits(l.slice(8, 15))));
  if (l2) {
    const dob = digits(l2.slice(0, 6)), dobC = digits(l2[6]), sex = l2[7], exp = digits(l2.slice(8, 14)), expC = digits(l2[14]);
    const d1 = yymmdd(dob, false), d2 = yymmdd(exp, true);
    if (d1) { fields.dob = d1; checks.dob = String(checkDigit(dob)) === dobC; }
    if (sex === 'M' || sex === 'F') { fields.gender = sex === 'M' ? 'MALE' : 'FEMALE'; checks.gender = !!checks.dob; }
    if (d2) { fields.expiry_date = d2; checks.expiry_date = String(checkDigit(exp)) === expC; }
  }
  // Line 3 is SURNAME<<GIVEN<NAMES<<<<… The '<' fillers are often misread as L, K or C.
  let l3 = lines.find((l) => l !== l1 && l !== l2 && /^[A-Z]{2,}<<[A-Z]/.test(l) && !/\d{3}/.test(l));
  let guessed = false;
  if (!l3) {
    const after = l2 ? lines.slice(lines.indexOf(l2) + 1) : lines;
    l3 = after.find((l) => l !== l1 && /^[A-Z]{2,}[A-Z<]{8,}$/.test(l));
    if (l3) {
      guessed = true;
      // Drop the trailing filler: from the first '<' that only has filler look-alikes after it.
      l3 = /<[<LKC]*$/.test(l3) ? l3.replace(/<[<LKC]*$/, '') : l3.replace(/[<LKC]{4,}$/, '');
      if (!l3.includes('<<')) {
        const m = l3.match(/^([A-Z]{2,}?)([<LKC]{2,3})(?=[A-Z])/);
        if (m) l3 = `${m[1]}<<${l3.slice(m[0].length)}`;
      }
    }
  }
  if (l3) {
    const parts = l3.split(/<{2,}/).filter((p) => /^[A-Z<]+$/.test(p) && p.length > 0).slice(0, 2);
    const name = parts.map((p) => p.replace(/</g, ' ').trim()).filter(Boolean).join(' ');
    // The name has no check digit: a clean read is "likely", a repaired one must be checked by a person.
    if (name.length >= 3) { fields.name_en = name; checks.name_en = parts.length === 2 && !guessed; }
  }
  return { fields, checks };
}
