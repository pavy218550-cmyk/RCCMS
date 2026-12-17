// Telegram card for applicants: a QR that opens our bot already linked to their application, and what the bot does
// for them now (as an applicant) and later (once hired). Scan with the phone camera, or tap the button.
import { QRCodeSVG } from 'qrcode.react';
import { BellRing, Send } from 'lucide-react';
import { cx } from './ui.jsx';

const NOW = [['🔎', 'ពិនិត្យស្ថានភាពពាក្យ', 'Application status'], ['🎓', 'លេខកូដជាប់សម្ភាសន៍', 'Interview-pass code'], ['🏦', 'ផ្ញើគណនី Bakong', 'Send your Bakong account']];
const HIRED = [['💰', 'ប្រាក់ខែប្រចាំខែ + វិក្កយបត្រ', 'Monthly salary + invoice'], ['💳', 'បំណុលនៅសល់', 'Debt remaining'], ['🕐', 'វត្តមាន និងច្បាប់', 'Attendance & leave'], ['💬', 'សរសេរទៅ HR', 'Message HR']];

export default function TelegramQr({ bot, start, km, linked = false, className }) {
  if (!bot) return null;
  const url = `https://t.me/${bot}${start ? `?start=${start}` : ''}`;
  const List = ({ title, items }) => (
    <div>
      <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-white/70">{title}</div>
      <ul className="space-y-0.5 text-sm">{items.map(([e, k, en]) => <li key={en}>{e} {km ? k : en}</li>)}</ul>
    </div>
  );
  return (
    <div className={cx('overflow-hidden rounded-3xl bg-gradient-to-br from-[#229ED9] to-[#1b7fb0] p-5 text-white shadow-lg', className)}>
      <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
        <div className="shrink-0 text-center">
          <div className="rounded-2xl bg-white p-2.5 shadow-md"><QRCodeSVG value={url} size={148} level="M" fgColor="#1b7fb0" marginSize={0} /></div>
          <div className="mt-1.5 text-xs font-semibold text-white/85">{km ? 'ស្កេនដោយកាមេរ៉ាទូរស័ព្ទ' : 'Scan with your phone camera'}</div>
        </div>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <div className="flex items-center gap-2 text-lg font-extrabold"><BellRing className="size-5" />{linked ? (km ? 'បានភ្ជាប់ Telegram ✓' : 'Telegram connected ✓') : (km ? 'តាមដានតាម Telegram' : 'Follow on Telegram')}</div>
            <div className="font-mono text-sm text-white/85">@{bot}</div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <List title={km ? 'ឥឡូវនេះ' : 'Now'} items={NOW} />
            <List title={km ? 'ពេលចូលធ្វើការ' : 'Once hired'} items={HIRED} />
          </div>
          <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-[#1b7fb0] shadow"><Send className="size-4" />{km ? 'បើកក្នុង Telegram' : 'Open in Telegram'}</a>
        </div>
      </div>
    </div>
  );
}
