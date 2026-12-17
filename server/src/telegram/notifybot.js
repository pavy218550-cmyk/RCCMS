// Second Telegram bot, only for notifications (the main bot keeps the menus, job applications and chat with HR).
// .env: TELEGRAM_NOTIFY_BOT_TOKEN (a second bot from @BotFather) and, optionally, TELEGRAM_NOTIFY_CHAT_ID
// (a managers' group that receives every notification sent to a role; send /chatid in the group to see its id).
// A person presses Start in this bot once; a private chat id is the same in every bot, so the link they already made
// with the main bot (My page → Telegram) tells us who they are. Anyone who has not started it still gets
// notifications from the main bot, as before.
import { query, one, exec } from '../db.js';

const token = () => process.env.TELEGRAM_NOTIFY_BOT_TOKEN || '';
const group = () => process.env.TELEGRAM_NOTIFY_CHAT_ID || '';
// The same token as the main bot would make two programs fight over its updates.
export const notifyBotEnabled = () => !!token() && token() !== process.env.TELEGRAM_BOT_TOKEN;

let me = null;
let running = false;

async function call(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  const j = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
  if (!j.ok) throw Object.assign(new Error(`Telegram ${method}: ${j.description}`), { code: j.error_code });
  return j.result;
}
const say = (chatId, text) => call('sendMessage', { chat_id: chatId, text: text.slice(0, 4000), disable_web_page_preview: true });

export async function notifyBotInfo() {
  if (!notifyBotEnabled()) return null;
  if (!me) me = await call('getMe');
  return { username: me.username, name: me.first_name };
}

async function useBot() {
  if (!notifyBotEnabled() || !running) return false;
  const { feature } = await import('../lib/features.js');
  return (await feature('telegram_notify_bot')) !== false;
}

/** Send through the notification bot when this chat has started it. false = use the main bot instead. */
export async function sendViaNotifyBot(chatId, text) {
  if (!(await useBot())) return false;
  const row = await one(`SELECT active FROM telegram_notify_chats WHERE chat_id = :c`, { c: String(chatId) });
  if (row?.active !== 'Y') return false;
  try { await say(chatId, text); return true; }
  catch (e) {
    // 403 = they blocked or deleted the bot: stop using it for them.
    if (e.code === 403) await exec(`UPDATE telegram_notify_chats SET active = 'N' WHERE chat_id = :c`, { c: String(chatId) }).catch(() => {});
    return false;
  }
}

const ROLE_KM = { SUPER_ADMIN: 'Super Admin', ADMIN: 'រដ្ឋបាល', HR: 'HR', ACCOUNTANT: 'គណនេយ្យ', PM: 'ប្រធានគម្រោង', EMPLOYEE: 'បុគ្គលិក', DRIVER: 'អ្នកបើកបរ' };

/** A notification meant for a whole role: to each member who linked Telegram, and to the managers' group if set. */
export async function broadcastRole(role, title, message, { members = true } = {}) {
  const text = `🔔 ${title}${message ? `\n${message}` : ''}`;
  if (members) {
    const { notifyUser } = await import('./bot.js');
    const users = await query(`SELECT u.id FROM users u JOIN telegram_links l ON l.employee_id = u.employee_id
                                WHERE u.role_code = :r AND u.status = 'ACTIVE'`, { r: role });
    for (const u of users) await notifyUser(u.id, title, message).catch(() => {});
  }
  if (group() && (await useBot())) await say(group(), `${text}\n👥 ${ROLE_KM[role] || role}`).catch((e) => console.warn('[notify-bot] group:', e.message));
}

async function onMessage(m) {
  const chatId = String(m.chat.id);
  const text = (m.text || '').trim();
  const cmd = text.split(/[\s@]/)[0].toLowerCase();
  if (cmd === '/chatid') return say(chatId, `Chat ID: ${chatId}`);
  if (m.chat.type !== 'private') return null; // in a group it only answers /chatid
  if (cmd === '/stop') {
    await exec(`UPDATE telegram_notify_chats SET active = 'N' WHERE chat_id = :c`, { c: chatId });
    return say(chatId, '🔕 បានបិទការជូនដំណឹងនៅទីនេះ។ ការជូនដំណឹងនឹងមកតាម bot មេវិញ។ ចុច /start ដើម្បីបើកវិញ។\nNotifications here are off (/start to turn them back on).');
  }
  if (cmd === '/start' || !cmd.startsWith('/')) {
    await exec(`MERGE INTO telegram_notify_chats t USING (SELECT :c c FROM dual) x ON (t.chat_id = x.c)
                WHEN MATCHED THEN UPDATE SET active = 'Y' WHEN NOT MATCHED THEN INSERT (chat_id) VALUES (x.c)`, { c: chatId });
    const who = await one(`SELECT e.name_km, e.name_en FROM telegram_links l JOIN employees e ON e.id = l.employee_id WHERE l.chat_id = :c`, { c: chatId });
    if (who) return say(chatId, `✅ ${who.name_km || who.name_en}៖ ការជូនដំណឹងពីប្រព័ន្ធ RCCMS នឹងមកនៅទីនេះ (ប្រាក់ខែ ច្បាប់ ការអនុម័ត…)។\nYou will get your RCCMS notifications here. /stop to turn off.`);
    let main = '';
    try { const b = await (await import('./bot.js')).botInfo(); if (b) main = `\nhttps://t.me/${b.username}`; } catch { /* main bot off */ }
    return say(chatId, `👋 Bot នេះផ្ញើតែការជូនដំណឹងប៉ុណ្ណោះ។ សូមភ្ជាប់គណនីរបស់អ្នកជាមុនសិន៖ ចូល «ទំព័ររបស់ខ្ញុំ» → Telegram ក្នុងប្រព័ន្ធ ហើយភ្ជាប់ជាមួយ bot មេ${main}\nបន្ទាប់មកចុច /start ម្តងទៀតនៅទីនេះ។\nThis bot only sends notifications: link your account first (My page → Telegram), then press /start again.`);
  }
  return say(chatId, '/start — បើកការជូនដំណឹង · turn on\n/stop — បិទ · turn off');
}

const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
export async function startNotifyBot() {
  if (running) return;
  if (!token()) return;
  if (!notifyBotEnabled()) { console.warn('[notify-bot] TELEGRAM_NOTIFY_BOT_TOKEN must be a different bot from TELEGRAM_BOT_TOKEN'); return; }
  running = true;
  try {
    me = await call('getMe');
    await call('deleteWebhook', { drop_pending_updates: false }).catch(() => {});
    await call('setMyCommands', { commands: [{ command: 'start', description: 'បើកការជូនដំណឹង / Turn on' }, { command: 'stop', description: 'បិទ / Turn off' }] }).catch(() => {});
    console.log(`Telegram notification bot @${me.username} is running${group() ? ' (+ managers group)' : ''}`);
  } catch (e) { running = false; console.warn('[notify-bot] could not start:', e.message); return; }
  let offset = 0;
  while (running) {
    try {
      const updates = await call('getUpdates', { offset, timeout: 50, allowed_updates: ['message'] });
      for (const u of updates) {
        offset = u.update_id + 1;
        if (u.message) await onMessage(u.message).catch((e) => console.warn('[notify-bot] update failed:', e.message));
      }
    } catch (e) {
      console.warn('[notify-bot] polling:', e.message);
      await wait(e.code === 409 ? 30_000 : 5_000);
    }
  }
}
export function stopNotifyBot() { running = false; }
