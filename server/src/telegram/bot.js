// RCCMS Telegram bot (long polling, no public URL needed).
//
// Everyone:   📝 apply for a job (asks first what you can do, then name, gender, phone, experience,
//             a selfie and a photo of the ID card / driving licence) · 🔎 check my application · 🏢 about · 📞 contact HR · 🌐 language
// Employees: link their account from "My page" (one-time link), then ask about their info, attendance, leave and
//             pay, and chat with HR through the bot (HR replies to the tagged message). App notifications arrive too.
// HR chat:    every new application (web or Telegram) arrives with its photos and ✅ / ❌ / 👀 buttons;
//             /new lists waiting applications, /stats counts them. The applicant is told the decision.
//
// .env: TELEGRAM_BOT_TOKEN (from @BotFather) and TELEGRAM_HR_CHAT_ID (the HR group or person; send /chatid to the bot to see it).
import { query, one, tx } from '../db.js';
import { getSettings, sha256, todayKH } from '../lib/util.js';
import { balanceFor } from '../routes/leave.js';
import { createApplication, applicationFiles, APP_SELECT, shapeApp, addAppEvent, applicationTimeline, onApplicationDecision } from '../lib/jobs.js';
import { SKILLS, skillByCode } from '../../../shared/skills.js';
import { BAKONG_ID } from '../../../shared/khqr.js';
import { features } from '../lib/features.js';
import { sealField } from '../lib/fieldcrypt.js';

const token = () => process.env.TELEGRAM_BOT_TOKEN || '';
const hrChat = () => process.env.TELEGRAM_HR_CHAT_ID || '';
export const botEnabled = () => !!token();

let me = null;          // getMe result
let running = false;
const sessions = new Map(); // chatId -> { lang, step, data, files }

// ---------- Telegram API ----------
async function call(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  const j = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
  if (!j.ok) throw Object.assign(new Error(`Telegram ${method}: ${j.description}`), { code: j.error_code });
  return j.result;
}
async function callForm(method, form) {
  const res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, { method: 'POST', body: form });
  const j = await res.json().catch(() => ({ ok: false }));
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description}`);
  return j.result;
}
async function download(fileId) {
  const f = await call('getFile', { file_id: fileId });
  const res = await fetch(`https://api.telegram.org/file/bot${token()}/${f.file_path}`);
  if (!res.ok) throw new Error('Could not download the photo');
  return Buffer.from(await res.arrayBuffer());
}

export async function botInfo() {
  if (!botEnabled()) return null;
  if (!me) me = await call('getMe');
  return { username: me.username, name: me.first_name };
}

// ---------- texts ----------
const T = {
  km: {
    welcome: (c) => `សួស្តី! 👷 សូមស្វាគមន៍មកកាន់ ${c}\nជ្រើសរើសពីម៉ឺនុយខាងក្រោម។`,
    apply: '📝 ដាក់ពាក្យធ្វើការ', status: '🔎 ពិនិត្យពាក្យរបស់ខ្ញុំ', about: '🏢 អំពីក្រុមហ៊ុន', contact: '📞 ទំនាក់ទំនង HR', lang: '🌐 English',
    askSkills: '១/៧ · តើអ្នកចេះធ្វើអ្វីខ្លះ? ចុចជ្រើសបានច្រើន រួចចុច «✅ រួចរាល់»', done: '✅ រួចរាល់', needSkill: 'សូមជ្រើសយ៉ាងហោចណាស់មួយ',
    askName: '២/៧ · សូមសរសេរឈ្មោះពេញរបស់អ្នក', askGender: '៣/៧ · ភេទ', male: '👨 ប្រុស', female: '👩 ស្រី',
    askPhone: '៤/៧ · លេខទូរស័ព្ទ — ចុចប៊ូតុងខាងក្រោម ឬសរសេរលេខ', sharePhone: '📱 ផ្ញើលេខទូរស័ព្ទ', badPhone: 'លេខទូរស័ព្ទមិនត្រឹមត្រូវ សូមសរសេរម្តងទៀត',
    askExp: '៥/៧ · បទពិសោធន៍ប៉ុន្មានឆ្នាំ?', exp: ['មិនទាន់មាន', '១-៣ ឆ្នាំ', '៣-៥ ឆ្នាំ', 'លើស ៥ ឆ្នាំ'],
    askPhoto: '៦/៧ · 🤳 សូមថតរូបខ្លួនឯង (មុខច្បាស់) ហើយផ្ញើមក', askDocType: '៧/៧ · តើអ្នកនឹងផ្ញើប័ណ្ណអ្វី?', idCard: '🪪 អត្តសញ្ញាណប័ណ្ណ', licence: '🚗 ប័ណ្ណបើកបរ',
    askDoc: '📸 សូមថតប័ណ្ណ ឱ្យឃើញអក្សរច្បាស់ ហើយផ្ញើមក', needPhoto: 'សូមផ្ញើជារូបថត',
    confirm: 'សូមពិនិត្យព័ត៌មាន៖', send: '📨 ផ្ញើពាក្យ', cancel: '✖️ បោះបង់', cancelled: 'បានបោះបង់។',
    sent: (no) => `✅ បានទទួលពាក្យរបស់អ្នក (${no})។ HR នឹងទាក់ទងអ្នកឆាប់ៗ។ អ្នកអាចពិនិត្យស្ថានភាពតាម «🔎 ពិនិត្យពាក្យរបស់ខ្ញុំ»។`,
    noApp: 'អ្នកមិនទាន់បានដាក់ពាក្យទេ។', failed: 'មានបញ្ហា សូមព្យាយាមម្តងទៀត៖ ',
    st: { NEW: '🕐 ថ្មី — កំពុងរង់ចាំ', REVIEWING: '👀 HR កំពុងពិនិត្យ', ACCEPTED: '✅ ទទួលយក — HR នឹងហៅទៅ', REJECTED: '❌ មិនត្រូវបានជ្រើសរើស', HIRED: '🎉 បានចូលធ្វើការ' },
    decided: (no, s) => `ពាក្យ ${no}៖ ${s}`,
    passDoc: 'លិខិតបញ្ជាក់ការជាប់សម្ភាសន៍', passCode: 'លេខកូដផ្ទៀងផ្ទាត់', passCheck: 'ផ្ទៀងផ្ទាត់បាននៅគេហទំព័រ → ផ្ទៀងផ្ទាត់ឯកសារ',
    closed: '🙏 សព្វថ្ងៃក្រុមហ៊ុនមិនទាន់ទទួលពាក្យស្នើសុំការងារទេ។ សូមព្យាយាមម្តងទៀតពេលក្រោយ។',
    askBakong: '🏦 សូមផ្ញើគណនី Bakong របស់អ្នក ដើម្បីទទួលប្រាក់ខែតាម KHQR — សរសេរ៖ /bakong ឈ្មោះ@ធនាគារ (ឧ. /bakong sok_dara@aclb)',
    bakongOk: (h) => `✅ បានរក្សាទុកគណនី Bakong (${h})។ ប្រាក់ខែនឹងបើកតាម KHQR។`, bakongBad: 'គណនី Bakong មិនត្រឹមត្រូវ — ទម្រង់៖ ឈ្មោះ@ធនាគារ (ឧ. sok_dara@aclb)', bakongWait: 'អ្នកអាចបញ្ចូលគណនី Bakong បានក្រោយពេលជាប់សម្ភាសន៍។',
    track: 'ការតាមដានពាក្យ', now: 'ស្ថានភាពបច្ចុប្បន្ន', steps: ['ដាក់ពាក្យ', 'HR ពិនិត្យ', 'ទទួលយក', 'ចូលធ្វើការ'],
    linked: (no) => `🔗 បានភ្ជាប់ពាក្យ ${no} ជាមួយ Telegram នេះ។ អ្នកនឹងទទួលដំណឹងរាល់ពេលស្ថានភាពប្តូរ។`, badTrack: 'លេខតាមដានមិនត្រឹមត្រូវ ឬផុតកំណត់។',
    update: '🔔 ដំណឹងថ្មីពីពាក្យរបស់អ្នក',
    login: (n, url, email, pw) => `🎉 សូមអបអរ ${n}! អ្នកត្រូវបានទទួលចូលធ្វើការ។\n\nគណនីចូលប្រព័ន្ធរបស់អ្នក៖\n🌐 ${url}\n✉️ ${email}\n🔑 ${pw}\n\n⚠️ ពាក្យសម្ងាត់នេះប្រើបានតែលើកដំបូង — ប្រព័ន្ធនឹងឱ្យអ្នកប្តូរពាក្យសម្ងាត់ថ្មីពេលចូល។ សូមលុបសារនេះក្រោយពេលចូលរួច។`,
    labels: { skills: 'ជំនាញ', name: 'ឈ្មោះ', gender: 'ភេទ', phone: 'ទូរស័ព្ទ', exp: 'បទពិសោធន៍', doc: 'ប័ណ្ណ' },
  },
  en: {
    welcome: (c) => `Hello! 👷 Welcome to ${c}\nChoose from the menu below.`,
    apply: '📝 Apply for a job', status: '🔎 My application', about: '🏢 About the company', contact: '📞 Contact HR', lang: '🌐 ភាសាខ្មែរ',
    askSkills: '1/7 · What can you do? Tap all that apply, then «✅ Done»', done: '✅ Done', needSkill: 'Choose at least one',
    askName: '2/7 · Your full name', askGender: '3/7 · Gender', male: '👨 Male', female: '👩 Female',
    askPhone: '4/7 · Phone number — tap the button below or type it', sharePhone: '📱 Share my phone number', badPhone: 'That phone number looks wrong, please type it again',
    askExp: '5/7 · Years of experience?', exp: ['None yet', '1-3 years', '3-5 years', 'More than 5'],
    askPhoto: '6/7 · 🤳 Take a photo of yourself (face clearly visible) and send it', askDocType: '7/7 · Which card will you send?', idCard: '🪪 National ID card', licence: '🚗 Driving licence',
    askDoc: '📸 Take a photo of the card so the text is readable, and send it', needPhoto: 'Please send a photo',
    confirm: 'Please check:', send: '📨 Send application', cancel: '✖️ Cancel', cancelled: 'Cancelled.',
    sent: (no) => `✅ We received your application (${no}). HR will contact you soon. Check its status with «🔎 My application».`,
    noApp: 'You have not applied yet.', failed: 'Something went wrong, please try again: ',
    st: { NEW: '🕐 New — waiting', REVIEWING: '👀 HR is reviewing', ACCEPTED: '✅ Accepted — HR will call you', REJECTED: '❌ Not selected', HIRED: '🎉 Hired' },
    decided: (no, s) => `Application ${no}: ${s}`,
    passDoc: 'Interview pass certificate', passCode: 'Verification code', passCheck: 'Can be checked on our website → Verify a document',
    closed: '🙏 We are not accepting job applications at the moment. Please try again later.',
    askBakong: '🏦 Please send your Bakong account to receive your salary by KHQR — type: /bakong name@bank (e.g. /bakong sok_dara@aclb)',
    bakongOk: (h) => `✅ Bakong account saved (${h}). Your salary will be paid by KHQR.`, bakongBad: 'That Bakong account looks wrong — format: name@bank (e.g. sok_dara@aclb)', bakongWait: 'You can add your Bakong account after passing the interview.',
    track: 'Application tracking', now: 'Current status', steps: ['Applied', 'HR review', 'Accepted', 'Hired'],
    linked: (no) => `🔗 Application ${no} is now linked to this Telegram. You will be told every time its status changes.`, badTrack: 'That tracking code is wrong or has expired.',
    update: '🔔 News about your application',
    login: (n, url, email, pw) => `🎉 Congratulations ${n}! You have been hired.\n\nYour sign-in:\n🌐 ${url}\n✉️ ${email}\n🔑 ${pw}\n\n⚠️ This password works once — you will be asked to choose a new one when you sign in. Please delete this message afterwards.`,
    labels: { skills: 'Skills', name: 'Name', gender: 'Gender', phone: 'Phone', exp: 'Experience', doc: 'Card' },
  },
};
const EXP_YEARS = [0, 1, 3, 5];

function session(chatId) {
  if (!sessions.has(chatId)) sessions.set(chatId, { lang: 'km', step: null, data: {}, files: {} });
  return sessions.get(chatId);
}
const isHr = (chatId) => hrChat() && String(chatId) === String(hrChat());

function mainMenu(t) {
  return { keyboard: [[{ text: t.apply }], [{ text: t.status }, { text: t.about }], [{ text: t.contact }, { text: t.lang }]], resize_keyboard: true };
}
function skillKeyboard(s) {
  const t = T[s.lang];
  const chosen = new Set(s.data.skills || []);
  const rows = [];
  for (let i = 0; i < SKILLS.length; i += 2) {
    rows.push(SKILLS.slice(i, i + 2).map((k) => ({ text: `${chosen.has(k.code) ? '✅' : k.emoji} ${s.lang === 'km' ? k.km : k.en}`, callback_data: `sk:${k.code}` })));
  }
  rows.push([{ text: t.done, callback_data: 'sk:done' }, { text: t.cancel, callback_data: 'cancel' }]);
  return { inline_keyboard: rows };
}
const send = (chatId, text, extra = {}) => call('sendMessage', { chat_id: chatId, text, ...extra });

function summary(s) {
  const t = T[s.lang];
  const d = s.data;
  const sk = (d.skills || []).map((c) => (s.lang === 'km' ? skillByCode[c].km : skillByCode[c].en)).join(', ');
  return [`${t.labels.skills}: ${sk}`, `${t.labels.name}: ${d.full_name}`, `${t.labels.gender}: ${d.gender === 'FEMALE' ? t.female : t.male}`,
    `${t.labels.phone}: ${d.phone}`, `${t.labels.exp}: ${t.exp[EXP_YEARS.indexOf(d.experience_years)] ?? '-'}`,
    `${t.labels.doc}: ${d.id_doc_type === 'DRIVING_LICENSE' ? t.licence : t.idCard}`].join('\n');
}

// ---------- applicant flow ----------
async function startApply(chatId, s) {
  if (!(await features()).job_applications_open) return send(chatId, T[s.lang].closed, { reply_markup: mainMenu(T[s.lang]) });
  s.step = 'skills'; s.data = {}; s.files = {};
  await send(chatId, T[s.lang].askSkills, { reply_markup: skillKeyboard(s) });
}

async function next(chatId, s) {
  const t = T[s.lang];
  switch (s.step) {
    case 'name': return send(chatId, t.askName, { reply_markup: { remove_keyboard: true } });
    case 'gender': return send(chatId, t.askGender, { reply_markup: { inline_keyboard: [[{ text: t.male, callback_data: 'g:MALE' }, { text: t.female, callback_data: 'g:FEMALE' }]] } });
    case 'phone': return send(chatId, t.askPhone, { reply_markup: { keyboard: [[{ text: t.sharePhone, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true } });
    case 'exp': return send(chatId, t.askExp, { reply_markup: { remove_keyboard: true } })
      .then(() => send(chatId, '⏳', { reply_markup: { inline_keyboard: [t.exp.map((x, i) => ({ text: x, callback_data: `ex:${EXP_YEARS[i]}` }))] } }));
    case 'photo': return send(chatId, t.askPhoto);
    case 'doctype': return send(chatId, t.askDocType, { reply_markup: { inline_keyboard: [[{ text: t.idCard, callback_data: 'dt:NATIONAL_ID' }, { text: t.licence, callback_data: 'dt:DRIVING_LICENSE' }]] } });
    case 'doc': return send(chatId, t.askDoc);
    case 'confirm': return send(chatId, `${t.confirm}\n\n${summary(s)}`, { reply_markup: { inline_keyboard: [[{ text: t.send, callback_data: 'ok' }, { text: t.cancel, callback_data: 'cancel' }]] } });
    default: return null;
  }
}

async function onMessage(msg) {
  const chatId = msg.chat.id;
  const s = session(chatId);
  const t = T[s.lang];
  const text = (msg.text || '').trim();

  // Commands and menu buttons work at any time.
  if (text === '/chatid') return send(chatId, `chat id: ${chatId}`);
  if (/^\/start\s+\S/.test(text)) {
    const arg = text.split(/\s+/)[1];
    if (arg === 'apply') return startApply(chatId, s);
    if (arg.startsWith('t_')) return linkTrack(chatId, s, arg.slice(2));
    return linkAccount(msg, s, arg);
  }
  if (isHr(chatId) && msg.reply_to_message && await hrReply(msg)) return null;
  if (isHr(chatId)) {
    if (text === '/start' || text === '/menu') return send(chatId, '👔 ម៉ឺនុយ HR', { reply_markup: HR_MENU });
    if (text === HR_BTN.pending || text.startsWith('/new')) return hrList(chatId);
    if (text === HR_BTN.stats || text.startsWith('/stats')) return hrStats(chatId);
    if (text === HR_BTN.payroll) return hrPayroll(chatId);
  }
  const emp = isHr(chatId) ? null : await linkedEmployee(chatId);
  if (emp) return employeeMessage(msg, s, emp, text);
  if (text === '/start' || text === '/menu') { s.step = null; const c = (await getSettings()).company_name_km || 'RCCMS'; return send(chatId, t.welcome(c), { reply_markup: mainMenu(t) }); }
  if (text === '/cancel') { s.step = null; return send(chatId, t.cancelled, { reply_markup: mainMenu(t) }); }
  if (isHr(chatId) && text.startsWith('/new')) return hrList(chatId);
  if (/^\/bakong\b/i.test(text)) return setBakong(chatId, s, text.split(/\s+/)[1] || '');
  if (isHr(chatId) && text.startsWith('/stats')) return hrStats(chatId);
  if (text === '/apply' || text === T.km.apply || text === T.en.apply) return startApply(chatId, s);
  if (text === '/status' || text === T.km.status || text === T.en.status) return myStatus(chatId, s);
  if (text === T.km.lang || text === T.en.lang || text === '/lang') { s.lang = s.lang === 'km' ? 'en' : 'km'; return send(chatId, '✔️', { reply_markup: mainMenu(T[s.lang]) }); }
  if (text === T.km.about || text === T.en.about) {
    const c = await getSettings();
    return send(chatId, `${s.lang === 'km' ? c.company_name_km : c.company_name_en}\n📍 ${c.company_address || ''}`);
  }
  if (text === T.km.contact || text === T.en.contact) {
    const c = await getSettings();
    return send(chatId, `📞 ${c.company_phone || '-'}\n✉️ ${c.company_email || '-'}`);
  }

  switch (s.step) {
    case 'name':
      if (text.length < 2 || text.length > 200) return next(chatId, s);
      s.data.full_name = text; s.step = 'gender'; return next(chatId, s);
    case 'phone': {
      const phone = (msg.contact?.phone_number || text).replace(/[^\d+]/g, '');
      if (!/^\+?\d{8,15}$/.test(phone)) return send(chatId, t.badPhone);
      s.data.phone = phone.startsWith('855') ? `+${phone}` : phone; s.step = 'exp'; return next(chatId, s);
    }
    case 'photo':
    case 'doc': {
      const fileId = msg.photo?.length ? msg.photo[msg.photo.length - 1].file_id
        : (msg.document && /^image\//.test(msg.document.mime_type || '') ? msg.document.file_id : null);
      if (!fileId) return send(chatId, t.needPhoto);
      const buf = await download(fileId);
      if (s.step === 'photo') { s.files.PHOTO = buf; s.step = 'doctype'; } else { s.files[s.data.id_doc_type === 'DRIVING_LICENSE' ? 'LICENCE' : 'ID_CARD'] = buf; s.step = 'confirm'; }
      return next(chatId, s);
    }
    default:
      if (!s.step) return send(chatId, t.welcome('RCCMS'), { reply_markup: mainMenu(t) });
      return next(chatId, s);
  }
}

/** A timeline as text: the four steps with ✅ / ▶️ / ▫️ and the dated history. */
function timelineText(tl, lang, head) {
  const t = T[lang];
  const order = ['NEW', 'REVIEWING', 'ACCEPTED', 'HIRED'];
  const at = order.indexOf(tl.status);
  const fmt = (d) => new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Phnom_Penh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const bar = tl.status === 'REJECTED'
    ? `✅ ${t.steps[0]}\n❌ ${t.st.REJECTED}`
    : t.steps.map((x, i) => `${i < at || tl.status === 'HIRED' ? '✅' : i === at ? '▶️' : '▫️'} ${x}`).join('\n');
  const hist = tl.events.map((e) => `• ${fmt(e.created_at)} — ${t.st[e.status] || e.status}`).join('\n');
  const v = tl.verification;
  const pass = v ? ['', `🎓 ${t.passDoc}`, `   № ${v.doc_no}`, `   🔐 ${t.passCode}: ${v.code}`, `   ✔️ ${t.passCheck}`] : [];
  return [head || `📋 ${t.track} · ${tl.app_no}`, '', bar, '', `📌 ${t.now}: ${t.st[tl.status]}`, ...pass, '', hist].join('\n');
}

async function myStatus(chatId, s) {
  const t = T[s.lang];
  const tl = await tx((db) => applicationTimeline(db, `id = (SELECT id FROM job_applications WHERE telegram_chat_id = :c ORDER BY created_at DESC FETCH FIRST 1 ROWS ONLY)`, { c: String(chatId) }));
  return send(chatId, tl ? timelineText(tl, s.lang) : t.noApp, { reply_markup: mainMenu(t) });
}

/** /bakong name@bank: an applicant who passed the interview gives the account their salary is paid to. */
async function setBakong(chatId, s, id) {
  const t = T[s.lang];
  if (!(await features()).ask_bakong_on_pass) return null;
  const bid = id.trim().toLowerCase();
  if (!BAKONG_ID.test(bid)) return send(chatId, t.bakongBad);
  const a = await one(`SELECT id, status, employee_id FROM job_applications WHERE telegram_chat_id = :c AND status IN ('ACCEPTED','HIRED') ORDER BY created_at DESC FETCH FIRST 1 ROWS ONLY`, { c: String(chatId) });
  if (!a) return send(chatId, t.bakongWait);
  await tx(async (db) => {
    await db.exec('UPDATE job_applications SET bakong_id = :b WHERE id = :id', { b: sealField(bid), id: a.id });
    if (a.employee_id) await db.exec('UPDATE employees SET bakong_id = :b WHERE id = :e AND bakong_id IS NULL', { b: sealField(bid), e: a.employee_id });
  });
  return send(chatId, t.bakongOk(bid.replace(/^(.{2}).*(@.*)$/, '$1•••$2')));
}

/** /start t_<code> (from the web "track on Telegram" button): attach a web application to this chat. */
async function linkTrack(chatId, s, code) {
  const t = T[s.lang];
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(code)) return send(chatId, t.badTrack, { reply_markup: mainMenu(t) });
  const tl = await tx(async (db) => {
    const r = await db.exec('UPDATE job_applications SET telegram_chat_id = :c WHERE track_hash = :h', { c: String(chatId), h: sha256(code) });
    return r.rowsAffected ? applicationTimeline(db, 'track_hash = :h', { h: sha256(code) }) : null;
  });
  if (!tl) return send(chatId, t.badTrack, { reply_markup: mainMenu(t) });
  await send(chatId, t.linked(tl.app_no));
  return send(chatId, timelineText(tl, s.lang), { reply_markup: mainMenu(t) });
}

async function onCallback(q) {
  const chatId = q.message.chat.id;
  const data = q.data || '';
  await call('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
  if (data.startsWith('hr:')) return isHr(chatId) ? hrAction(q, data) : null;
  if (data.startsWith('sec:out:')) return signOutEverywhere(chatId, data.slice(8));
  if (data.startsWith('sec:ok:')) return confirmMine(chatId, q, data.slice(7));
  const s = session(chatId);
  if (data.startsWith('pay:')) { const emp = await linkedEmployee(chatId); return emp ? payDetail(chatId, s, emp, data.slice(4)) : null; }
  if (data === 'unlink:yes') return unlinkFromChat(chatId, s);
  if (data === 'unlink:no') { const emp = await linkedEmployee(chatId); return emp ? send(chatId, '✔️', { reply_markup: empMenu(E[s.lang]) }) : null; }
  const t = T[s.lang];
  if (data === 'cancel') { s.step = null; return send(chatId, t.cancelled, { reply_markup: mainMenu(t) }); }
  if (data.startsWith('sk:') && s.step === 'skills') {
    const code = data.slice(3);
    if (code === 'done') {
      if (!s.data.skills?.length) return send(chatId, t.needSkill);
      s.step = 'name'; return next(chatId, s);
    }
    const set = new Set(s.data.skills || []);
    if (set.has(code)) set.delete(code); else if (skillByCode[code]) set.add(code);
    s.data.skills = [...set];
    return call('editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: skillKeyboard(s) }).catch(() => {});
  }
  if (data.startsWith('g:') && s.step === 'gender') { s.data.gender = data.slice(2); s.step = 'phone'; return next(chatId, s); }
  if (data.startsWith('ex:') && s.step === 'exp') { s.data.experience_years = Number(data.slice(3)); s.step = 'photo'; return next(chatId, s); }
  if (data.startsWith('dt:') && s.step === 'doctype') { s.data.id_doc_type = data.slice(3); s.step = 'doc'; return next(chatId, s); }
  if (data === 'ok' && s.step === 'confirm') {
    try {
      const from = q.from || {};
      const app = await createApplication(s.data, s.files, { source: 'TELEGRAM', telegramChatId: chatId, telegramUser: from.username ? `@${from.username}` : [from.first_name, from.last_name].filter(Boolean).join(' ') });
      s.step = null; s.data = {}; s.files = {};
      await send(chatId, t.sent(app.app_no), { reply_markup: mainMenu(t) });
      announce(app.id).catch((e) => console.warn('[telegram] announce failed:', e.message));
    } catch (e) {
      return send(chatId, t.failed + (e.details?.map?.((x) => x.message).join(', ') || e.message));
    }
  }
  return null;
}

// ---------- employees (linked from "My page" → Telegram) ----------
// A linked employee gets their own menu: my info, attendance, leave, pay. Anything else they type (or a photo,
// voice note, file) goes to the HR chat tagged #EMP-xxxx; HR answers by replying to it and the bot passes the
// answer back. Their app notifications (leave approved, payslip ready…) also arrive here (notifyUser).
const E = {
  km: {
    me: '👤 ព័ត៌មានខ្ញុំ', att: '🕐 វត្តមាន', leave: '🌴 ច្បាប់ឈប់', pay: '💰 ប្រាក់ខែ', hr: '💬 សរសេរទៅ HR', unlink: '🔓 ផ្ដាច់', lang: '🌐 English',
    hello: (n) => `សួស្តី ${n} 👋\nអ្នកអាចសួរព័ត៌មានការងារពីម៉ឺនុយខាងក្រោម ឬសរសេរសារមកទីនេះ — សារនឹងផ្ញើទៅ HR ហើយចម្លើយនឹងមកវិញនៅទីនេះ។`,
    linked: (n) => `✅ បានភ្ជាប់ Telegram ជាមួយគណនី ${n} រួចរាល់!`, badCode: '❌ តំណភ្ជាប់នេះផុតកំណត់ ឬប្រើរួចហើយ។ សូមបង្កើតតំណថ្មីនៅ «ទំព័ររបស់ខ្ញុំ» ក្នុងកម្មវិធី។',
    privateOnly: 'សូមភ្ជាប់ក្នុងការឆាតផ្ទាល់ជាមួយ bot (មិនមែនក្នុងក្រុម)។',
    askHr: '✍️ សរសេរសាររបស់អ្នក (ឬផ្ញើរូបថត / សារសំឡេង) — វានឹងផ្ញើទៅ HR។', sentHr: '✅ បានផ្ញើទៅ HR។ ចម្លើយនឹងមកនៅទីនេះ។', noHr: 'HR មិនទាន់បានរៀបចំការឆាតនៅឡើយទេ។ សូមទាក់ទង HR ដោយផ្ទាល់។',
    fromHr: '💬 HR៖', unlinked: '🔓 បានផ្ដាច់។ ចុច /start ដើម្បីមើលម៉ឺនុយធម្មតា។', askUnlink: 'ផ្ដាច់ Telegram ពីគណនី RCCMS របស់អ្នក?', yes: 'បាទ/ចាស ផ្ដាច់', no: 'ទេ',
    code: 'លេខកូដ', position: 'មុខតំណែង', dept: 'ផ្នែក', crew: 'ក្រុម', foreman: 'មេក្រុម', skills: 'ជំនាញ', project: 'គម្រោង', none: 'គ្មាន',
    today: 'ថ្ងៃនេះ', notYet: 'មិនទាន់ស្កេនចូល', month: 'ខែនេះ', present: 'មក', absent: 'អវត្តមាន', late: 'យឺត', hours: 'ម៉ោង',
    st: { PRESENT: '✅ មក', ABSENT: '❌ អវត្តមាន', LEAVE: '🌴 ច្បាប់', HOLIDAY: '🎉 ថ្ងៃឈប់', OTHER: '•' },
    left: 'នៅសល់', used: 'បានប្រើ', pending: 'កំពុងរង់ចាំ', days: 'ថ្ងៃ', recent: 'សំណើចុងក្រោយ', noLimit: 'គ្មានកំណត់',
    lst: { PENDING: '🕐 រង់ចាំ', APPROVED: '✅ អនុម័ត', REJECTED: '❌ បដិសេធ', CANCELLED: '✖️ បោះបង់' },
    lastPay: 'ប្រាក់ខែចុងក្រោយ', gross: 'សរុប', net: 'ទទួលបាន', paid: '✅ បានបើក', unpaid: '🕐 មិនទាន់បើក', noPay: 'មិនទាន់មានប្រាក់ខែដែលបានចេញ។',
    leaveHint: 'ស្នើសុំច្បាប់ក្នុងកម្មវិធី «ទំព័ររបស់ខ្ញុំ»។',
    app: '🎓 ពាក្យ និងសម្ភាសន៍', loans: '💳 បំណុល', payList: '💰 ប្រាក់ខែប្រចាំខែ (ចុចខែណាមួយ ដើម្បីមើលវិក្កយបត្រ)',
    inv: 'វិក្កយបត្រប្រាក់ខែ', basic: 'ប្រាក់ខែគោល', ot: 'ថែមម៉ោង', allow: 'ប្រាក់ឧបត្ថម្ភ', bonus: 'រង្វាន់ / ចំណូលផ្សេង', loanCut: 'កាត់សងបំណុល', otherCut: 'កាត់ផ្សេងៗ',
    debtLeft: 'បំណុលនៅសល់', paidBy: 'បានបើកតាម', ref: 'លេខយោង', open: '🌐 មើល / ព្រីនវិក្កយបត្រ', noLoan: '✅ អ្នកមិនជំពាក់ក្រុមហ៊ុនទេ។',
    loanTitle: '💳 បំណុលរបស់ខ្ញុំ', borrowed: 'ខ្ចី', repaid: 'សងរួច', perMonth: 'កាត់/ខែ', noApp: 'មិនមានពាក្យស្នើសុំភ្ជាប់នឹងគណនីនេះទេ។',
  },
  en: {
    me: '👤 My info', att: '🕐 Attendance', leave: '🌴 Leave', pay: '💰 Pay', hr: '💬 Message HR', unlink: '🔓 Unlink', lang: '🌐 ភាសាខ្មែរ',
    hello: (n) => `Hello ${n} 👋\nAsk about your work from the menu below, or just type a message — it goes to HR and their answer comes back here.`,
    linked: (n) => `✅ Telegram is now linked to ${n}'s account!`, badCode: '❌ This link has expired or was already used. Make a new one on "My page" in the app.',
    privateOnly: 'Please link in a private chat with the bot (not in a group).',
    askHr: '✍️ Type your message (or send a photo / voice note) — it goes to HR.', sentHr: '✅ Sent to HR. Their answer will come here.', noHr: 'HR chat is not set up yet. Please contact HR directly.',
    fromHr: '💬 HR:', unlinked: '🔓 Unlinked. Press /start for the normal menu.', askUnlink: 'Unlink Telegram from your RCCMS account?', yes: 'Yes, unlink', no: 'No',
    code: 'Code', position: 'Position', dept: 'Department', crew: 'Crew', foreman: 'foreman', skills: 'Skills', project: 'Project', none: 'none',
    today: 'Today', notYet: 'not checked in yet', month: 'This month', present: 'present', absent: 'absent', late: 'late', hours: 'hours',
    st: { PRESENT: '✅ present', ABSENT: '❌ absent', LEAVE: '🌴 leave', HOLIDAY: '🎉 holiday', OTHER: '•' },
    left: 'left', used: 'used', pending: 'pending', days: 'days', recent: 'Recent requests', noLimit: 'no limit',
    lst: { PENDING: '🕐 pending', APPROVED: '✅ approved', REJECTED: '❌ rejected', CANCELLED: '✖️ cancelled' },
    lastPay: 'Latest pay', gross: 'Gross', net: 'Net', paid: '✅ paid', unpaid: '🕐 not paid yet', noPay: 'No payslip issued yet.',
    leaveHint: 'Request leave in the app under "My page".',
    app: '🎓 Application & interview', loans: '💳 Debts', payList: '💰 Monthly salary (tap a month to see its invoice)',
    inv: 'Salary invoice', basic: 'Basic salary', ot: 'Overtime', allow: 'Allowances', bonus: 'Bonus / other income', loanCut: 'Loan repayment', otherCut: 'Other deductions',
    debtLeft: 'Debt remaining', paidBy: 'Paid by', ref: 'Reference', open: '🌐 Open / print the invoice', noLoan: '✅ You owe the company nothing.',
    loanTitle: '💳 My debts', borrowed: 'Borrowed', repaid: 'Repaid', perMonth: 'per month', noApp: 'No job application is linked to this account.',
  },
};
// Employee menu, grouped: money · work · me · HR · settings.
const empMenu = (e) => ({ keyboard: [[{ text: e.pay }, { text: e.loans }], [{ text: e.att }, { text: e.leave }], [{ text: e.me }, { text: e.app }], [{ text: e.hr }], [{ text: e.lang }, { text: e.unlink }]], resize_keyboard: true });
const isEmpButton = (text, key) => text === E.km[key] || text === E.en[key];
const money = (v, c) => (c === 'KHR' ? `${Math.round(Number(v)).toLocaleString('en-US')} ៛` : '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

async function linkedEmployee(chatId) {
  return one(`SELECT e.id, e.emp_code, e.name_en, e.name_km FROM telegram_links l JOIN employees e ON e.id = l.employee_id
               WHERE l.chat_id = :c AND e.status IN ('ACTIVE','ON_LEAVE')`, { c: String(chatId) });
}
const empName = (s, e) => (s.lang === 'km' ? e.name_km || e.name_en : e.name_en);

/** /start <code> from the link made on "My page". */
async function linkAccount(msg, s, code) {
  const chatId = msg.chat.id;
  const e = E[s.lang];
  if (msg.chat.type !== 'private') return send(chatId, e.privateOnly);
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(code)) return send(chatId, e.badCode);
  const from = msg.from || {};
  const emp = await tx(async (db) => {
    const c = await db.one(`SELECT employee_id FROM telegram_link_codes WHERE code_hash = :h AND used_at IS NULL AND expires_at > SYSTIMESTAMP FOR UPDATE`, { h: sha256(code) });
    if (!c) return null;
    await db.exec('UPDATE telegram_link_codes SET used_at = SYSTIMESTAMP WHERE code_hash = :h', { h: sha256(code) });
    await db.exec('DELETE FROM telegram_links WHERE employee_id = :e OR chat_id = :c', { e: c.employee_id, c: String(chatId) });
    await db.exec('INSERT INTO telegram_links (employee_id, chat_id, tg_username) VALUES (:e, :c, :u)',
      { e: c.employee_id, c: String(chatId), u: (from.username ? `@${from.username}` : [from.first_name, from.last_name].filter(Boolean).join(' ')).slice(0, 80) || null });
    return db.one('SELECT id, emp_code, name_en, name_km FROM employees WHERE id = :e', { e: c.employee_id });
  });
  if (!emp) {
    // Not a staff code — try a customer (user-keyed) link code, so non-employee accounts can link too.
    const uname = (from.username ? `@${from.username}` : [from.first_name, from.last_name].filter(Boolean).join(' ')).slice(0, 80) || null;
    const linkedUser = await tx(async (db) => {
      const c = await db.one(`SELECT user_id FROM user_telegram_codes WHERE code_hash = :h AND used_at IS NULL AND expires_at > SYSTIMESTAMP FOR UPDATE`, { h: sha256(code) });
      if (!c) return null;
      await db.exec('UPDATE user_telegram_codes SET used_at = SYSTIMESTAMP WHERE code_hash = :h', { h: sha256(code) });
      await db.exec('DELETE FROM user_telegram_links WHERE user_id = :u OR chat_id = :c', { u: c.user_id, c: String(chatId) });
      await db.exec('INSERT INTO user_telegram_links (user_id, chat_id, tg_username) VALUES (:u, :c, :n)', { u: c.user_id, c: String(chatId), n: uname });
      return db.one('SELECT full_name, email FROM users WHERE id = :u', { u: c.user_id });
    });
    if (!linkedUser) return send(chatId, e.badCode);
    s.step = null;
    return send(chatId, e.linked(linkedUser.full_name || linkedUser.email));
  }
  s.step = null;
  await send(chatId, e.linked(empName(s, emp)));
  return send(chatId, e.hello(empName(s, emp)), { reply_markup: empMenu(e) });
}

async function myInfo(chatId, s, emp) {
  const e = E[s.lang], km = s.lang === 'km';
  const [p, crew, project] = await Promise.all([
    one(`SELECT e.emp_code, e.name_en, e.name_km, p.name_en pos_en, p.name_km pos_km, NVL(e.department, p.department) dept,
                (SELECT LISTAGG(s.skill_code, ',') WITHIN GROUP (ORDER BY s.skill_code) FROM employee_skills s WHERE s.employee_id = e.id) skills
           FROM employees e LEFT JOIN positions p ON p.id = e.position_id WHERE e.id = :id`, { id: emp.id }),
    one(`SELECT * FROM (SELECT c.code, c.name, 'F' r FROM crews c WHERE c.foreman_id = :id AND c.status = 'ACTIVE'
          UNION ALL SELECT c.code, c.name, 'M' FROM crew_members m JOIN crews c ON c.id = m.crew_id WHERE m.employee_id = :id AND m.left_on IS NULL AND c.status = 'ACTIVE')
          ORDER BY r FETCH FIRST 1 ROWS ONLY`, { id: emp.id }),
    one(`SELECT p.code, p.name FROM project_assignments a JOIN projects p ON p.id = a.project_id WHERE a.employee_id = :id AND a.end_date IS NULL
          ORDER BY a.start_date DESC FETCH FIRST 1 ROWS ONLY`, { id: emp.id }),
  ]);
  const sk = (p.skills || '').split(',').filter(Boolean).map((c) => `${skillByCode[c]?.emoji || ''} ${km ? skillByCode[c]?.km : skillByCode[c]?.en}`).join('\n   ');
  return send(chatId, [`👤 ${p.name_km || ''}${p.name_km ? ' · ' : ''}${p.name_en}`, `🆔 ${e.code}: ${p.emp_code}`,
    `💼 ${e.position}: ${(km ? p.pos_km || p.pos_en : p.pos_en) || '-'}`, `🏢 ${e.dept}: ${p.dept || '-'}`,
    `👥 ${e.crew}: ${crew ? `${crew.code} · ${crew.name}${crew.r === 'F' ? ` (👑 ${e.foreman})` : ''}` : e.none}`,
    `🏗 ${e.project}: ${project ? `${project.code} · ${project.name}` : e.none}`,
    `🛠 ${e.skills}:\n   ${sk || e.none}`].join('\n'), { reply_markup: empMenu(e) });
}

async function myAttendance(chatId, s, emp) {
  const e = E[s.lang];
  const today = todayKH();
  const [rows, m] = await Promise.all([
    query(`SELECT TO_CHAR(work_date,'YYYY-MM-DD') d, status, check_in, check_out, work_hours, is_late FROM attendance
            WHERE employee_id = :id AND work_date > TRUNC(SYSDATE) - 7 ORDER BY work_date DESC`, { id: emp.id }),
    one(`SELECT COUNT(CASE WHEN status='PRESENT' THEN 1 END) present, COUNT(CASE WHEN status='ABSENT' THEN 1 END) absent,
                COUNT(CASE WHEN is_late='Y' THEN 1 END) late, NVL(SUM(work_hours),0) hours
           FROM attendance WHERE employee_id = :id AND TO_CHAR(work_date,'YYYY-MM') = :m`, { id: emp.id, m: today.slice(0, 7) }),
  ]);
  const t = (v) => (v ? new Date(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Phnom_Penh' }) : '--:--');
  const todayRow = rows.find((r) => r.d === today);
  const lines = rows.map((r) => `${r.d.slice(5)} ${e.st[r.status] || r.status} ${r.check_in ? `${t(r.check_in)}–${t(r.check_out)}` : ''}${r.is_late === 'Y' ? ` ⏰ ${e.late}` : ''}`);
  return send(chatId, [`🕐 ${e.today}: ${todayRow ? `${e.st[todayRow.status]} ${t(todayRow.check_in)}–${t(todayRow.check_out)}` : e.notYet}`, '',
    ...lines, '', `📊 ${e.month}: ${m.present} ${e.present} · ${m.absent} ${e.absent} · ${m.late} ${e.late} · ${Number(m.hours).toFixed(1)} ${e.hours}`].join('\n'), { reply_markup: empMenu(e) });
}

async function myLeave(chatId, s, emp) {
  const e = E[s.lang], km = s.lang === 'km';
  const [bal, recent] = await Promise.all([
    balanceFor({ query, one }, emp.id, Number(todayKH().slice(0, 4))),
    query(`SELECT l.leave_no, TO_CHAR(l.start_date,'YYYY-MM-DD') s, TO_CHAR(l.end_date,'YYYY-MM-DD') e, l.days, l.status, t.name_en, t.name_km
             FROM leave_requests l JOIN leave_types t ON t.code = l.leave_type WHERE l.employee_id = :id ORDER BY l.start_date DESC FETCH FIRST 3 ROWS ONLY`, { id: emp.id }),
  ]);
  const b = bal.map((x) => `• ${km ? x.name_km : x.name_en}: ${x.remaining == null ? e.noLimit : `${e.left} ${x.remaining} ${e.days}`} (${e.used} ${x.used}${x.pending ? `, ${e.pending} ${x.pending}` : ''})`);
  const r = recent.map((x) => `• ${x.s}${x.e !== x.s ? ` → ${x.e}` : ''} · ${km ? x.name_km : x.name_en} · ${x.days} ${e.days} · ${e.lst[x.status]}`);
  return send(chatId, [e.leave, ...b, ...(r.length ? ['', `${e.recent}:`, ...r] : []), '', `ℹ️ ${e.leaveHint}`].join('\n'), { reply_markup: empMenu(e) });
}

/** The last 12 months: one button per month → that month's invoice. */
async function myPay(chatId, s, emp) {
  const e = E[s.lang];
  const rows = await query(`SELECT py.id, pp.period_month, py.net_salary, py.currency, py.payment_status FROM payrolls py JOIN payroll_periods pp ON pp.id = py.period_id
                            WHERE py.employee_id = :id AND pp.status IN ('LOCKED','PAID') ORDER BY pp.period_month DESC FETCH FIRST 12 ROWS ONLY`, { id: emp.id });
  if (!rows.length) return send(chatId, e.noPay, { reply_markup: empMenu(e) });
  return send(chatId, e.payList, { reply_markup: { inline_keyboard: rows.map((r) => [{
    text: `${r.payment_status === 'PAID' ? '✅' : '🕐'} ${r.period_month} · ${money(r.net_salary, r.currency)}`, callback_data: `pay:${r.id}` }]) } });
}

/** One month's salary invoice: what was earned, what was taken off, what is still owed, and whether it was paid. */
async function payDetail(chatId, s, emp, id) {
  const e = E[s.lang];
  const p = await one(`SELECT py.*, pp.period_month, ps.payslip_no FROM payrolls py JOIN payroll_periods pp ON pp.id = py.period_id LEFT JOIN payslips ps ON ps.payroll_id = py.id
                        WHERE py.id = :id AND py.employee_id = :e AND pp.status IN ('LOCKED','PAID')`, { id, e: emp.id });
  if (!p) return null;
  const debt = await one(`SELECT NVL(SUM(principal - repaid_amount),0) left FROM employee_loans WHERE employee_id = :e AND status = 'ACTIVE'`, { e: emp.id });
  const c = p.currency;
  const link = `${String((await getSettings()).public_url || process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, '')}/payslip/${p.id}`;
  const lines = [`🧾 ${e.inv} · ${p.period_month}`, p.payslip_no ? `№ ${p.payslip_no}` : '', '',
    `${e.basic}: ${money(p.basic_salary, c)}`,
    `${e.ot} (${Number(p.overtime_hours)} h): ${money(p.overtime_amount, c)}`,
    `${e.allow}: ${money(p.allowances, c)}`,
    Number(p.bonuses) + Number(p.other_income) > 0 ? `${e.bonus}: ${money(Number(p.bonuses) + Number(p.other_income), c)}` : '',
    `➕ ${e.gross}: ${money(p.gross_salary, c)}`,
    Number(p.loan_deduction) > 0 ? `➖ ${e.loanCut}: ${money(p.loan_deduction, c)}` : '',
    Number(p.other_deductions) > 0 ? `➖ ${e.otherCut}: ${money(p.other_deductions, c)}` : '',
    `💵 ${e.net}: ${money(p.net_salary, c)}`, '',
    p.payment_status === 'PAID'
      ? `${e.paid} · ${e.paidBy} ${p.payment_method === 'KHQR' ? 'Bakong KHQR' : p.payment_method}${p.payment_ref ? ` · ${e.ref} ${p.payment_ref}` : ''}${p.payment_date ? ` · ${p.payment_date}` : ''}`
      : e.unpaid,
    `💳 ${e.debtLeft}: ${money(debt.left, 'USD')}`].filter((x) => x !== '');
  return send(chatId, lines.join('\n'), { reply_markup: { inline_keyboard: [[{ text: e.open, url: link }]] } }).catch(() => send(chatId, `${lines.join('\n')}\n\n${link}`));
}

async function myLoans(chatId, s, emp) {
  const e = E[s.lang];
  const rows = await query(`SELECT loan_no, principal, repaid_amount, principal - repaid_amount AS left, monthly_deduction, currency, status FROM employee_loans
                            WHERE employee_id = :e AND status IN ('ACTIVE','PENDING') ORDER BY loan_date`, { e: emp.id });
  if (!rows.length) return send(chatId, e.noLoan, { reply_markup: empMenu(e) });
  return send(chatId, [e.loanTitle, ...rows.map((l) => `\n• ${l.loan_no}${l.status === 'PENDING' ? ' 🕐' : ''}\n   ${e.borrowed} ${money(l.principal, l.currency)} · ${e.repaid} ${money(l.repaid_amount, l.currency)}\n   ${e.debtLeft}: ${money(l.left, l.currency)} · ${money(l.monthly_deduction, l.currency)} ${e.perMonth}`)].join('\n'), { reply_markup: empMenu(e) });
}

async function myApplication(chatId, s, emp) {
  const tl = await tx((db) => applicationTimeline(db, `id = (SELECT id FROM job_applications WHERE employee_id = :e ORDER BY created_at DESC FETCH FIRST 1 ROWS ONLY)`, { e: emp.id }));
  return send(chatId, tl ? timelineText(tl, s.lang) : E[s.lang].noApp, { reply_markup: empMenu(E[s.lang]) });
}

/** Employee → HR chat, tagged so HR can reply. */
async function toHr(msg, s, emp) {
  const e = E[s.lang];
  if (!hrChat()) return send(msg.chat.id, e.noHr);
  const from = msg.from?.username ? ` @${msg.from.username}` : '';
  const tag = `💬 #${emp.emp_code.replace('-', '_')} ${emp.name_km || ''} ${emp.name_en}${from}`;
  if (msg.text) await send(hrChat(), `${tag}\n\n${msg.text}\n\n↩️ Reply ដើម្បីឆ្លើយ`);
  else await call('copyMessage', { chat_id: hrChat(), from_chat_id: msg.chat.id, message_id: msg.message_id, caption: `${tag}${msg.caption ? `\n\n${msg.caption}` : ''}\n\n↩️ Reply ដើម្បីឆ្លើយ`.slice(0, 1000) });
  s.step = null;
  return send(msg.chat.id, e.sentHr, { reply_markup: empMenu(e) });
}

/** HR replies (in the HR chat) to a tagged message → back to that employee. Returns true when handled. */
async function hrReply(msg) {
  const ref = msg.reply_to_message?.text || msg.reply_to_message?.caption || '';
  const m = ref.match(/#(EMP_\d+)/);
  if (!m) return false;
  const link = await one(`SELECT l.chat_id, e.name_en FROM telegram_links l JOIN employees e ON e.id = l.employee_id WHERE e.emp_code = :c`, { c: m[1].replace('_', '-') });
  if (!link) { await send(msg.chat.id, `⚠️ ${m[1]} លែងភ្ជាប់ Telegram ហើយ`); return true; }
  const lang = sessions.get(Number(link.chat_id))?.lang || 'km';
  if (msg.text) await send(link.chat_id, `${E[lang].fromHr}\n${msg.text}`);
  else await call('copyMessage', { chat_id: link.chat_id, from_chat_id: msg.chat.id, message_id: msg.message_id, caption: `${E[lang].fromHr}${msg.caption ? `\n${msg.caption}` : ''}` });
  await send(msg.chat.id, `✔️ បានផ្ញើទៅ ${link.name_en}`, { reply_to_message_id: msg.message_id });
  return true;
}

async function employeeMessage(msg, s, emp, text) {
  const chatId = msg.chat.id;
  const e = E[s.lang];
  if (text === '/start' || text === '/menu' || text === '/cancel') { s.step = null; return send(chatId, e.hello(empName(s, emp)), { reply_markup: empMenu(e) }); }
  if (isEmpButton(text, 'lang') || text === '/lang') { s.lang = s.lang === 'km' ? 'en' : 'km'; return send(chatId, '✔️', { reply_markup: empMenu(E[s.lang]) }); }
  if (isEmpButton(text, 'me')) return myInfo(chatId, s, emp);
  if (isEmpButton(text, 'att')) return myAttendance(chatId, s, emp);
  if (isEmpButton(text, 'leave')) return myLeave(chatId, s, emp);
  if (isEmpButton(text, 'pay')) return myPay(chatId, s, emp);
  if (isEmpButton(text, 'loans')) return myLoans(chatId, s, emp);
  if (isEmpButton(text, 'app')) return myApplication(chatId, s, emp);
  if (isEmpButton(text, 'hr')) { s.step = 'hrmsg'; return send(chatId, e.askHr, { reply_markup: { remove_keyboard: true } }); }
  if (isEmpButton(text, 'unlink')) return send(chatId, e.askUnlink, { reply_markup: { inline_keyboard: [[{ text: e.yes, callback_data: 'unlink:yes' }, { text: e.no, callback_data: 'unlink:no' }]] } });
  if (text.startsWith('/')) return send(chatId, e.hello(empName(s, emp)), { reply_markup: empMenu(e) });
  // Anything else is a message for HR.
  return toHr(msg, s, emp);
}

async function unlinkFromChat(chatId, s) {
  await tx((db) => db.exec('DELETE FROM telegram_links WHERE chat_id = :c', { c: String(chatId) }));
  return send(chatId, E[s.lang].unlinked, { reply_markup: mainMenu(T[s.lang]) });
}

/** Text to one linked chat (used by the web app). */
export async function sayToEmployee(chatId, text) {
  if (!botEnabled()) return;
  await send(chatId, text);
}

/** An app notification for a user → their Telegram, when their employee record is linked. */
// Goes through the notification bot when the person started it (telegram/notifybot.js), else through this bot.
export async function notifyUser(userId, title, message, severity = 'INFO') {
  // The person's own choices (My settings → Notifications): Telegram off, only warnings, quiet hours.
  const { getPrefs } = await import('../lib/prefs.js');
  const { inQuietHours } = await import('../../../shared/prefs.js');
  const p = await getPrefs(userId);
  const important = severity === 'WARN' || severity === 'DANGER';
  if (!p.tg_notify || (p.tg_level === 'important' && !important) || (!important && inQuietHours(p.quiet))) return;
  const l = await one(`SELECT COALESCE((SELECT chat_id FROM telegram_links WHERE employee_id = u.employee_id),
                              (SELECT chat_id FROM user_telegram_links WHERE user_id = u.id)) chat_id
                       FROM users u WHERE u.id = :u`, { u: userId });
  if (!l || !l.chat_id) return;
  const text = `🔔 ${title}${message ? `\n${message}` : ''}`.slice(0, 3500);
  const { sendViaNotifyBot } = await import('./notifybot.js');
  if (await sendViaNotifyBot(l.chat_id, text)) return;
  if (botEnabled() && running) await send(l.chat_id, text).catch(() => {});
}

// ---------- photo at sign-in (routes/auth.js) ----------
/** The face of whoever just signed in to this user's account, to the owner's linked chat, with a "Not me" button. */
export async function sendLoginPhoto(userId, photo, caption, loc = null) {
  if (!botEnabled() || !running) return false;
  const l = await one(`SELECT COALESCE((SELECT chat_id FROM telegram_links WHERE employee_id = u.employee_id),
                              (SELECT chat_id FROM user_telegram_links WHERE user_id = u.id)) chat_id
                       FROM users u WHERE u.id = :u`, { u: userId });
  if (!l || !l.chat_id) return false;
  const reply_markup = JSON.stringify({ inline_keyboard: [[
    { text: '✅ បាទ! ពិតមែន · Yes, it\'s me', callback_data: `sec:ok:${userId}` },
    { text: '🚫 មិនមែនជាខ្ញុំ · Not me', callback_data: `sec:out:${userId}` },
  ]] });
  if (photo) {
    const f = new FormData();
    f.append('chat_id', String(l.chat_id));
    f.append('caption', caption.slice(0, 1000));
    f.append('reply_markup', reply_markup);
    f.append('photo', new Blob([photo.buffer], { type: photo.mime }), 'signin.jpg');
    await callForm('sendPhoto', f);
  } else {
    await call('sendMessage', { chat_id: l.chat_id, text: caption.slice(0, 3500), reply_markup: JSON.parse(reply_markup) });
  }
  // The place on a map, right under the photo.
  if (loc) await call('sendLocation', { chat_id: l.chat_id, latitude: loc.lat, longitude: loc.lng, ...(loc.acc ? { horizontal_accuracy: Math.min(loc.acc, 1500) } : {}) }).catch(() => {});
  return true;
}

/** "Yes, it's me": only the chat linked to that account; clears the buttons and thanks them. */
async function confirmMine(chatId, q, userId) {
  const u = await one(`SELECT u.id FROM users u WHERE u.id = :u AND (
      EXISTS (SELECT 1 FROM telegram_links WHERE employee_id = u.employee_id AND chat_id = :c)
      OR EXISTS (SELECT 1 FROM user_telegram_links WHERE user_id = u.id AND chat_id = :c))`, { u: userId, c: String(chatId) });
  if (!u) return null;
  await call('editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
  return send(chatId, '✅ អរគុណ! បានបញ្ជាក់ថានេះជាការចូលរបស់អ្នក។\nThanks — confirmed it was you.');
}

/** "Not me": only the chat linked to that account may press it; every session of the account ends at once. */
async function signOutEverywhere(chatId, userId) {
  const u = await one(`SELECT u.id, u.email FROM users u WHERE u.id = :u AND (
      EXISTS (SELECT 1 FROM telegram_links WHERE employee_id = u.employee_id AND chat_id = :c)
      OR EXISTS (SELECT 1 FROM user_telegram_links WHERE user_id = u.id AND chat_id = :c))`, { u: userId, c: String(chatId) });
  if (!u) return send(chatId, '⛔');
  const { exec } = await import('../db.js');
  await exec('UPDATE users SET token_version = token_version + 1, session_id = NULL WHERE id = :id', { id: u.id });
  const { audit } = await import('../lib/util.js');
  await audit({ user: { id: u.id, email: u.email }, ip: 'telegram', headers: { 'user-agent': 'Telegram button' } }, 'LOGOUT_ALL_FROM_TELEGRAM', 'users', u.id).catch(() => {});
  return send(chatId, '✅ បានចាកចេញពីគ្រប់ឧបករណ៍ហើយ។ សូមចូលប្រព័ន្ធ ហើយប្តូរពាក្យសម្ងាត់ភ្លាម។\nSigned out on every device. Sign in and change your password now.');
}

// ---------- HR side ----------
const KM_STATUS = T.km.st;
function hrButtons(a) {
  return { inline_keyboard: [[{ text: '✅ ទទួល', callback_data: `hr:ACCEPTED:${a.id}` }, { text: '👀 ពិនិត្យ', callback_data: `hr:REVIEWING:${a.id}` }, { text: '❌ បដិសេធ', callback_data: `hr:REJECTED:${a.id}` }]] };
}
function hrCaption(a) {
  const sk = a.skills.map((c) => `${skillByCode[c]?.emoji || ''} ${skillByCode[c]?.km || c}`).join(', ');
  return [`🆕 ពាក្យស្នើសុំការងារ ${a.app_no} (${a.source === 'TELEGRAM' ? 'Telegram' : 'Web'})`,
    `👤 ${a.full_name}${a.name_en ? ` / ${a.name_en}` : ''} · ${a.gender === 'FEMALE' ? 'ស្រី' : 'ប្រុស'}`,
    `📱 ${a.phone}${a.telegram_user ? ` · ${a.telegram_user}` : ''}`,
    `🛠 ${sk}`,
    `⏳ បទពិសោធន៍៖ ${a.experience_years ?? '-'} ឆ្នាំ`,
    `🪪 ${a.id_doc_type === 'DRIVING_LICENSE' ? 'ប័ណ្ណបើកបរ' : 'អត្តសញ្ញាណប័ណ្ណ'}${a.id_number ? ` ${a.id_number}` : ''}${a.licence_class ? ` (${a.licence_class})` : ''}`,
    `📌 ${KM_STATUS[a.status]}`].join('\n');
}

/** Send one application (photos + details + buttons) to a chat. */
async function postApplication(chatId, appId) {
  const a = shapeApp(await one(`${APP_SELECT} WHERE a.id = :id`, { id: appId }));
  if (!a) return;
  const files = await tx((db) => applicationFiles(db, appId));
  if (files.length) {
    const form = new FormData();
    form.append('chat_id', String(chatId));
    form.append('media', JSON.stringify(files.map((f, i) => ({ type: 'photo', media: `attach://f${i}` }))));
    files.forEach((f, i) => form.append(`f${i}`, new Blob([f.buffer], { type: f.mime_type }), `${f.kind.toLowerCase()}.jpg`));
    await callForm('sendMediaGroup', form).catch((e) => console.warn('[telegram] photos:', e.message));
  }
  await send(chatId, hrCaption(a), { reply_markup: a.status === 'HIRED' ? undefined : hrButtons(a) });
}

/** New application → HR chat. Called for web and Telegram applications. */
export async function announce(appId) {
  if (!botEnabled() || !hrChat()) return;
  await postApplication(hrChat(), appId);
}

/** Tell a Telegram applicant about a decision (used by the web app too). */
export async function tellApplicant(appId) {
  if (!botEnabled()) return;
  const a = await one(`SELECT app_no, status, telegram_chat_id FROM job_applications WHERE id = :id`, { id: appId });
  if (!a?.telegram_chat_id) return;
  const lang = sessions.get(Number(a.telegram_chat_id))?.lang || 'km';
  const tl = await tx((db) => applicationTimeline(db, 'id = :id', { id: appId }));
  await send(a.telegram_chat_id, timelineText(tl, lang, `${T[lang].update} · ${a.app_no}`)).catch(() => {});
  if (tl.status === 'ACCEPTED' && !tl.bakong_set && (await features()).ask_bakong_on_pass) await send(a.telegram_chat_id, T[lang].askBakong).catch(() => {});
}

/** Hired from an application: send the new sign-in to the applicant's Telegram. Returns true when sent. */
export async function sendLoginToApplicant(appId, { email, password, url }) {
  if (!botEnabled()) return false;
  const a = await one('SELECT full_name, telegram_chat_id FROM job_applications WHERE id = :id', { id: appId });
  if (!a?.telegram_chat_id) return false;
  const lang = sessions.get(Number(a.telegram_chat_id))?.lang || 'km';
  const link = url || (await getSettings()).public_url || process.env.APP_URL || 'http://localhost:5173';
  try {
    await send(a.telegram_chat_id, T[lang].login(a.full_name, `${String(link).replace(/\/$/, '')}`, email, password), { protect_content: true });
    // Hired: this chat now has the employee menu (salary, debts, attendance, leave, message HR).
    const emp = await linkedEmployee(a.telegram_chat_id);
    if (emp) await send(a.telegram_chat_id, E[lang].hello(lang === 'km' ? emp.name_km || emp.name_en : emp.name_en), { reply_markup: empMenu(E[lang]) });
    return true;
  } catch { return false; }
}

async function hrAction(q, data) {
  const [, status, id] = data.split(':');
  if (!['ACCEPTED', 'REVIEWING', 'REJECTED', 'VIEW'].includes(status)) return null;
  if (status === 'VIEW') return postApplication(q.message.chat.id, id);
  const who = q.from?.username ? `@${q.from.username}` : (q.from?.first_name || 'Telegram');
  const a = await one(`SELECT id, app_no, status FROM job_applications WHERE id = :id`, { id });
  if (!a) return null;
  if (a.status === 'HIRED') return send(q.message.chat.id, `${a.app_no}: ${KM_STATUS.HIRED}`);
  if (a.status === status) return null;
  await tx(async (db) => {
    await db.exec(`UPDATE job_applications SET status = :s, decided_at = SYSTIMESTAMP, decision_note = :n WHERE id = :id`,
      { s: status, n: `Telegram ${who}`.slice(0, 500), id });
    await addAppEvent(db, id, status);
    await onApplicationDecision(db, id, status);
  });
  await call('editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id,
    text: `${q.message.text?.split('\n📌')[0] || a.app_no}\n📌 ${KM_STATUS[status]} — ${who}`, reply_markup: hrButtons({ id }) }).catch(() => {});
  await tellApplicant(id);
  return null;
}

async function hrList(chatId) {
  const rows = await query(`SELECT id, app_no, full_name, phone, skills, status FROM job_applications WHERE status IN ('NEW','REVIEWING')
                             ORDER BY created_at DESC FETCH FIRST 10 ROWS ONLY`);
  if (!rows.length) return send(chatId, 'គ្មានពាក្យកំពុងរង់ចាំទេ ✅');
  return send(chatId, `ពាក្យកំពុងរង់ចាំ (${rows.length})`, { reply_markup: { inline_keyboard: rows.map((r) => [{
    text: `${r.status === 'NEW' ? '🆕' : '👀'} ${r.app_no} · ${r.full_name} · ${(r.skills || '').split(',').map((c) => skillByCode[c]?.emoji || '').join('')}`,
    callback_data: `hr:VIEW:${r.id}` }]) } });
}
const HR_BTN = { pending: '🆕 ពាក្យកំពុងរង់ចាំ', stats: '📊 ស្ថិតិពាក្យ', payroll: '💰 ប្រាក់ខែខែនេះ' };
const HR_MENU = { keyboard: [[{ text: HR_BTN.pending }, { text: HR_BTN.stats }], [{ text: HR_BTN.payroll }]], resize_keyboard: true };

/** HR: the latest payroll — how many are paid, how much is left. */
async function hrPayroll(chatId) {
  const p = await one(`SELECT id, period_month, status FROM payroll_periods WHERE status <> 'CANCELLED' ORDER BY period_month DESC FETCH FIRST 1 ROWS ONLY`);
  if (!p) return send(chatId, 'មិនទាន់មានប្រាក់ខែ', { reply_markup: HR_MENU });
  const r = await one(`SELECT COUNT(*) n, COUNT(CASE WHEN payment_status='PAID' THEN 1 END) paid, COUNT(CASE WHEN payment_method='KHQR' THEN 1 END) khqr,
                             NVL(SUM(CASE WHEN payment_status<>'PAID' THEN net_salary END),0) left FROM payrolls WHERE period_id = :p`, { p: p.id });
  return send(chatId, [`💰 ប្រាក់ខែ ${p.period_month} · ${p.status}`, `✅ បានបើក: ${r.paid}/${r.n} (KHQR ${r.khqr})`, `🕐 នៅសល់: ${r.n - r.paid} នាក់ · ${money(r.left, 'USD')}`].join('\n'), { reply_markup: HR_MENU });
}

async function hrStats(chatId) {
  const rows = await query(`SELECT status, COUNT(*) n FROM job_applications GROUP BY status`);
  const by = Object.fromEntries(rows.map((r) => [r.status, r.n]));
  return send(chatId, Object.entries(KM_STATUS).map(([k, v]) => `${v}: ${by[k] || 0}`).join('\n'));
}

// ---------- polling ----------
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

export async function startBot() {
  if (!botEnabled() || running) return;
  running = true;
  try {
    me = await call('getMe');
    await call('deleteWebhook', { drop_pending_updates: false }).catch(() => {});
    await call('setMyCommands', { commands: [
      { command: 'start', description: 'ម៉ឺនុយ / Menu' }, { command: 'apply', description: 'ដាក់ពាក្យធ្វើការ / Apply for a job' },
      { command: 'status', description: 'ពិនិត្យពាក្យ / My application' }, { command: 'lang', description: 'ភាសា / Language' },
      { command: 'cancel', description: 'បោះបង់ / Cancel' }, { command: 'new', description: 'HR: ពាក្យកំពុងរង់ចាំ' }, { command: 'stats', description: 'HR: ស្ថិតិ' },
    ] }).catch(() => {});
    console.log(`Telegram bot @${me.username} is running${hrChat() ? '' : ' (TELEGRAM_HR_CHAT_ID not set: send /chatid to the bot from the HR group)'}`);
  } catch (e) {
    running = false;
    console.warn('[telegram] could not start:', e.message);
    return;
  }
  let offset = 0;
  while (running) {
    try {
      const updates = await call('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] });
      for (const u of updates) {
        offset = u.update_id + 1;
        try {
          if (u.message) await onMessage(u.message);
          else if (u.callback_query) await onCallback(u.callback_query);
        } catch (e) { console.warn('[telegram] update failed:', e.message); }
      }
    } catch (e) {
      // 409 = another copy of the server is polling with the same token.
      console.warn('[telegram] polling:', e.message);
      await wait(e.code === 409 ? 30_000 : 5_000);
    }
  }
}
export function stopBot() { running = false; }
