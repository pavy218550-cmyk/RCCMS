// As a booked work date nears, remind the customer and the crew that must go to the site.
// Runs on boot and hourly; each booking is reminded once (reminded = 'Y').
import { query, tx } from '../db.js';
import { notify } from './util.js';

async function dueBookings() {
  return query(
    `SELECT b.id, b.customer_id, b.crew_id, b.currency, b.deposit_amount,
            TO_CHAR(b.work_date,'YYYY-MM-DD') wd, TRUNC(b.work_date) - TRUNC(SYSDATE) days_left,
            c.name crew_name, p.name project_name, p.name_km project_name_km
       FROM portal_bookings b
       LEFT JOIN crews c ON c.id = b.crew_id
       LEFT JOIN projects p ON p.id = b.project_id
      WHERE b.reminded = 'N' AND b.status IN ('PENDING','PAID') AND b.work_date IS NOT NULL
        AND b.work_date >= TRUNC(SYSDATE) AND b.work_date <= TRUNC(SYSDATE) + 2`);
}

// The crew's people who have a login: active members plus the foreman.
async function crewUserIds(crewId) {
  if (!crewId) return [];
  const rows = await query(
    `SELECT DISTINCT u.id FROM users u WHERE u.employee_id IN (
        SELECT employee_id FROM crew_members WHERE crew_id = :c AND left_on IS NULL
        UNION SELECT foreman_id FROM crews WHERE id = :c)`, { c: crewId });
  return rows.map((r) => r.id);
}

export async function runBookingReminders() {
  const rows = await dueBookings();
  for (const b of rows) {
    const proj = b.project_name_km || b.project_name || '';
    const dleft = Number(b.days_left);
    const when = dleft <= 0 ? 'today' : dleft === 1 ? 'tomorrow' : `in ${dleft} days`;
    const crewUsers = await crewUserIds(b.crew_id);
    await tx(async (db) => {
      await notify(db, { userId: b.customer_id, title: '📅 Work day coming up',
        message: `Your booked work${proj ? ` (${proj})` : ''} is due ${when} (${b.wd}).`, link: '/inbox', severity: 'INFO' });
      const crewMsg = `Go to the site ${when} (${b.wd})${proj ? ` — ${proj}` : ''}${b.crew_name ? ` · crew ${b.crew_name}` : ''}.`;
      if (crewUsers.length) {
        for (const uid of crewUsers) await notify(db, { userId: uid, title: '🚧 Upcoming job', message: crewMsg, link: '/crew', severity: 'WARN' });
      } else {
        await notify(db, { role: 'ADMIN', title: '🚧 Upcoming job — no crew assigned', message: crewMsg, link: '/portal', severity: 'WARN' });
      }
      await db.exec(`UPDATE portal_bookings SET reminded = 'Y', updated_at = SYSTIMESTAMP WHERE id = :id`, { id: b.id });
    });
  }
  return rows.length;
}

let timer = null;
export function startBookingReminders() {
  const tick = () => runBookingReminders()
    .then((n) => { if (n) console.log(`[booking-reminders] sent ${n} reminder(s)`); })
    .catch((e) => console.warn('[booking-reminders] failed:', e.message));
  tick();
  timer = setInterval(tick, 60 * 60 * 1000); // hourly
  timer.unref?.();
}
export function stopBookingReminders() { if (timer) { clearInterval(timer); timer = null; } }
