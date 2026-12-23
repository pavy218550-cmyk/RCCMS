// "Connections" card: everything in the system that is linked to this record (attendance, expenses, fuel,
// documents, crews…), counted from the database's relationships. Shows that the data is connected and kept —
// main records are never deleted, so these links never break.
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Network, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useI18n } from '../lib/i18n.jsx';
import { Card } from './ui.jsx';

// Friendly names for linked tables; anything else is shown from its table name.
const NAMES = {
  attendance: ['Attendance days', 'ថ្ងៃវត្តមាន'], attendance_sessions: ['Attendance sessions', 'វគ្គវត្តមាន'], attendance_qr_tokens: ['Site QR codes', 'QR ការដ្ឋាន'],
  overtime_records: ['Overtime', 'ថែមម៉ោង'], leave_requests: ['Leave requests', 'សំណើច្បាប់'], payroll_items: ['Payroll lines', 'ជួរប្រាក់ខែ'], payrolls: ['Payslips', 'បញ្ជីប្រាក់ខែ'],
  loans: ['Loans', 'ប្រាក់កម្ចី'], loan_repayments: ['Loan repayments', 'ការសងប្រាក់កម្ចី'], employee_documents: ['Documents', 'ឯកសារ'], employee_skills: ['Skills', 'ជំនាញ'],
  employee_photos: ['ID photo', 'រូបថតកាត'], employee_signatures: ['Signatures', 'ហត្ថលេខា'], crew_members: ['Crew memberships', 'សមាជិកក្រុម'], crews: ['Crews', 'ក្រុមការងារ'],
  crew_payout_lines: ['Crew payouts', 'ការបើកប្រាក់ក្រុម'], users: ['User account', 'គណនីអ្នកប្រើ'], telegram_links: ['Telegram link', 'ភ្ជាប់ Telegram'],
  expenses: ['Expenses', 'ចំណាយ'], income_records: ['Income', 'ចំណូល'], fuel_records: ['Fuel records', 'ប្រេងឥន្ធនៈ'], maintenance_records: ['Maintenance', 'ការថែទាំ'],
  work_orders: ['Work orders', 'បញ្ជាការងារ'], project_assignments: ['Staff assigned', 'បុគ្គលិកចាត់តាំង'], project_progress: ['Progress updates', 'វឌ្ឍនភាព'],
  project_sites: ['Sites on map', 'ទីតាំងការដ្ឋាន'], safety_incidents: ['Safety incidents', 'ឧប្បត្តិហេតុ'], vehicle_assignments: ['Machine assignments', 'ការចាត់គ្រឿងចក្រ'],
  vehicles: ['Machines', 'គ្រឿងចក្រ'], announcements: ['Announcements', 'សេចក្តីជូនដំណឹង'], portal_bookings: ['Customer bookings', 'ការកក់របស់អតិថិជន'],
  drivers: ['Drivers', 'អ្នកបើកបរ'], vehicle_documents: ['Machine documents', 'ឯកសារគ្រឿងចក្រ'],
};
const pretty = (t) => t.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export default function RelatedPanel({ table, id }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!id) return undefined;
    let live = true;
    api.get(`/relations/${table}/${id}`).then((d) => live && setData(d)).catch(() => live && setData({ links: [] }));
    return () => { live = false; };
  }, [table, id]);

  if (!data) return <div className="skeleton h-28 rounded-2xl" />;
  const total = data.links.reduce((n, l) => n + l.count, 0);
  return (
    <Card title={km ? 'ទិន្នន័យដែលភ្ជាប់គ្នា' : 'Connected records'} icon={Network}
      subtitle={km ? `${total} កំណត់ត្រាភ្ជាប់ជាមួយ` : `${total} linked records`}>
      {data.links.length === 0 ? (
        <p className="py-4 text-center text-sm text-slate-500">{km ? 'មិនទាន់មានទិន្នន័យភ្ជាប់' : 'Nothing linked yet'}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {data.links.map((l, i) => (
            <motion.span key={l.table} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.03 }}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm">
              {NAMES[l.table]?.[km ? 1 : 0] || pretty(l.table)}
              <span className="rounded-full bg-navy-800 px-1.5 text-[11px] font-extrabold text-brand">{l.count}</span>
            </motion.span>
          ))}
        </div>
      )}
      <p className="mt-3 flex items-center gap-1.5 text-[11px] text-emerald-700">
        <ShieldCheck className="size-3.5" />{km ? 'កំណត់ត្រាមេមិនអាចលុបបានទេ ដូច្នេះទិន្នន័យភ្ជាប់ទាំងនេះមិនបាត់' : 'Main records are never deleted, so these links are never lost'}
      </p>
    </Card>
  );
}
