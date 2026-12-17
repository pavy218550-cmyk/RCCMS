// "Install the app" button: puts RCCMS on the phone home screen or the computer desktop with its own icon.
import { useState } from 'react';
import { Download, Share, SquarePlus, Monitor, Smartphone } from 'lucide-react';
import { useI18n } from '../lib/i18n.jsx';
import { useInstall } from '../lib/pwa.js';
import { Button, Modal, cx } from './ui.jsx';

export default function InstallButton({ className, full = false }) {
  const { lang } = useI18n();
  const km = lang === 'km';
  const app = useInstall();
  const [help, setHelp] = useState(false);
  if (app.installed) return null;
  const onClick = async () => { if (app.canInstall) await app.install(); else setHelp(true); };
  return (
    <>
      {full ? (
        <Button icon={Download} onClick={onClick} className={className}>{km ? 'ដំឡើងកម្មវិធី' : 'Install the app'}</Button>
      ) : (
        <button type="button" onClick={onClick} title={km ? 'ដំឡើងកម្មវិធីលើទូរស័ព្ទ ឬកុំព្យូទ័រ' : 'Install on phone or computer'}
          className={cx('focus-ring inline-flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-brand px-3 text-sm font-bold text-navy-900 shadow-md shadow-amber-500/20 transition hover:-translate-y-0.5', className)}>
          <img src="/brand/icon-192.png" alt="" className="size-6 rounded-md" />
          <span className="hidden md:inline">{km ? 'ដំឡើង' : 'Install'}</span>
          <Download className="size-4 md:hidden" />
        </button>
      )}
      <Modal open={help} onClose={() => setHelp(false)} title={km ? 'ដំឡើង RCCMS ជាកម្មវិធី' : 'Install RCCMS as an app'}>
        <div className="flex items-center gap-3 rounded-2xl bg-navy-50 p-3">
          <img src="/brand/icon-192.png" alt="" className="size-14 rounded-2xl shadow" />
          <p className="text-sm text-slate-600">{km ? 'RCCMS នឹងមានរូបតំណាងផ្ទាល់ខ្លួន នៅលើអេក្រង់ទូរស័ព្ទ ឬកុំព្យូទ័រ ហើយបើកដូចកម្មវិធីធម្មតា។' : 'RCCMS gets its own icon on your phone or computer and opens like a normal app.'}</p>
        </div>
        <div className="mt-4 space-y-3 text-sm">
          {app.ios ? (
            <Step icon={Smartphone} title="iPhone / iPad (Safari)">
              {km ? <>ចុច <Share className="inline size-4" /> <b>Share</b> → <SquarePlus className="inline size-4" /> <b>Add to Home Screen</b> → <b>Add</b></>
                : <>Tap <Share className="inline size-4" /> <b>Share</b> → <SquarePlus className="inline size-4" /> <b>Add to Home Screen</b> → <b>Add</b></>}
            </Step>
          ) : (
            <>
              <Step icon={Smartphone} title="Android (Chrome)">
                {km ? <>ចុច <b>⋮</b> នៅជ្រុងខាងលើ → <b>Install app</b> ឬ <b>Add to Home screen</b></> : <>Tap <b>⋮</b> at the top → <b>Install app</b> or <b>Add to Home screen</b></>}
              </Step>
              <Step icon={Monitor} title={km ? 'កុំព្យូទ័រ (Chrome / Edge)' : 'Computer (Chrome / Edge)'}>
                {km ? <>ចុចរូប <Download className="inline size-4" /> នៅខាងស្តាំរបារអាសយដ្ឋាន ឬ <b>⋮</b> → <b>Install RCCMS</b></> : <>Click the <Download className="inline size-4" /> icon at the right of the address bar, or <b>⋮</b> → <b>Install RCCMS</b></>}
              </Step>
            </>
          )}
          <p className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-800">
            {km ? 'ការដំឡើងដំណើរការតែលើ https:// ឬ localhost ប៉ុណ្ណោះ។ បើបើកតាមអាសយដ្ឋាន IP (ឧ. http://192.168…) ទូរស័ព្ទនឹងមិនអនុញ្ញាតឱ្យដំឡើងទេ។'
              : 'Installing only works on https:// or localhost. Opened by IP address (e.g. http://192.168…), phones will not offer it.'}
          </p>
        </div>
      </Modal>
    </>
  );
}

function Step({ icon: Icon, title, children }) {
  return (
    <div className="flex gap-3 rounded-xl p-2.5 ring-1 ring-slate-100">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-navy-800 text-brand"><Icon className="size-5" /></span>
      <div><div className="font-bold text-navy-800">{title}</div><div className="text-slate-600">{children}</div></div>
    </div>
  );
}
