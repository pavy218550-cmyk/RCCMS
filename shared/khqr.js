// Bakong KHQR (National Bank of Cambodia), the EMVCo merchant-presented QR used by every Cambodian bank app.
// Builds an "individual" KHQR that pays one person's Bakong account. Shared by the API and the web app.
// Plain ES module with no dependencies.
//
// Layout (tag · length · value), as in the KHQR content specification:
//   00 payload format "01" · 01 "11" static / "12" with amount · 29 individual account (00 Bakong ID, 01 account no., 02 bank)
//   52 MCC · 53 currency (116 KHR, 840 USD) · 54 amount · 58 "KH" · 59 name · 60 city
//   62 extra data (01 bill no., 08 purpose) · 99 timestamps (00 created, 01 expires; ms) · 63 CRC-16/CCITT-FALSE

/** A Bakong account ID: name@bank, e.g. sok_dara@aclb. */
export const BAKONG_ID = /^[a-z0-9._-]{2,40}@[a-z0-9]{2,12}$/i;

const CURRENCY = { KHR: '116', USD: '840' };

// Keeps what bank apps can show: ASCII, no control characters, at most `max` characters.
const ascii = (v, max) => String(v ?? '').normalize('NFKD').replace(/[^\x20-\x7e]/g, '').trim().slice(0, max);

const tlv = (tag, value) => {
  const v = String(value);
  if (!v) return '';
  if (v.length > 99) throw new Error(`KHQR field ${tag} is too long`);
  return tag + String(v.length).padStart(2, '0') + v;
};

/** CRC-16/CCITT-FALSE (poly 0x1021, start 0xFFFF), 4 upper-case hex digits. */
export function crc16(s) {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/**
 * KHQR text for paying one person.
 * @param {object} o
 * @param {string} o.bakongId    receiver's Bakong account ID (name@bank)
 * @param {string} o.name        receiver's name (Latin letters; bank apps show it before paying)
 * @param {number} [o.amount]    amount to pay; leave out for a static QR where the payer types the amount
 * @param {'USD'|'KHR'} [o.currency]
 * @param {string} [o.city]
 * @param {string} [o.bill]      bill / payslip number (up to 25 characters)
 * @param {string} [o.purpose]   purpose shown in the payer's app (up to 25 characters)
 * @param {number} [o.validMinutes] how long a QR with an amount stays valid (default 7 days)
 * @param {number} [o.now]       creation time in ms (for tests)
 */
export function buildKhqr({ bakongId, name, amount, currency = 'USD', city = 'Phnom Penh', bill, purpose, validMinutes = 7 * 24 * 60, now = Date.now() }) {
  if (!BAKONG_ID.test(bakongId || '')) throw new Error('Invalid Bakong account ID (expected name@bank)');
  const cur = CURRENCY[currency];
  if (!cur) throw new Error('KHQR currency must be USD or KHR');
  const hasAmount = amount != null && Number(amount) > 0;
  let amt = '';
  if (hasAmount) {
    // KHR has no decimals; USD has at most 2. Trailing zeros are dropped as the NBC SDK does.
    amt = currency === 'KHR' ? String(Math.round(Number(amount))) : String(Number(Number(amount).toFixed(2)));
    if (amt.length > 13) throw new Error('KHQR amount is too large');
  }
  const extra = tlv('01', ascii(bill, 25)) + tlv('08', ascii(purpose, 25));
  const times = hasAmount ? tlv('00', String(now)) + tlv('01', String(now + validMinutes * 60000)) : '';
  const body = tlv('00', '01') + tlv('01', hasAmount ? '12' : '11')
    + tlv('29', tlv('00', bakongId.toLowerCase()))
    + tlv('52', '5999') + tlv('53', cur) + (amt ? tlv('54', amt) : '') + tlv('58', 'KH')
    + tlv('59', ascii(name, 25) || 'Receiver') + tlv('60', ascii(city, 15) || 'Phnom Penh')
    + (extra ? tlv('62', extra) : '') + (times ? tlv('99', times) : '')
    + '6304';
  return body + crc16(body);
}

/** Split KHQR text back into { tag: value } (nested for 29, 62, 99) and check its CRC. For tests and checks. */
export function parseKhqr(s) {
  if (crc16(s.slice(0, -4)) !== s.slice(-4)) throw new Error('KHQR CRC does not match');
  const read = (t) => {
    const o = {};
    for (let i = 0; i < t.length;) {
      const tag = t.slice(i, i + 2), len = Number(t.slice(i + 2, i + 4));
      o[tag] = t.slice(i + 4, i + 4 + len);
      i += 4 + len;
    }
    return o;
  };
  const top = read(s);
  for (const k of ['29', '62', '99']) if (top[k]) top[k] = read(top[k]);
  return top;
}
