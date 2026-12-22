// One chat message, shared by the customer Inbox and the staff PortalAdmin thread views.
// Renders the attachment/body, a reply quote, edited/deleted markers, the time, and a small
// action menu (reply / edit / delete) for the actions the caller enables.
import { useState } from 'react';
import { MoreVertical, Reply, Pencil, Trash2, CornerUpLeft } from 'lucide-react';
import ChatAttachment from './ChatAttachment.jsx';
import { cx } from './ui.jsx';

const time = (s) => (s ? String(s).replace('T', ' ').slice(11, 16) : '');

/** A short preview of a replied-to message. */
function snippet(m, T) {
  if (!m) return T('message', 'សារ');
  if (m.deleted) return T('deleted message', 'សារដែលបានលុប');
  if (m.body) return m.body.length > 60 ? `${m.body.slice(0, 60)}…` : m.body;
  const k = m.kind;
  return k === 'IMAGE' ? T('📷 Photo', '📷 រូបភាព') : k === 'VOICE' ? T('🎤 Voice', '🎤 សំឡេង')
    : k === 'FILE' ? T('📎 File', '📎 ឯកសារ') : k === 'LOCATION' ? T('📍 Location', '📍 ទីតាំង') : T('message', 'សារ');
}

export default function MessageBubble({ m, mine, T, accent = 'blue', leftLabel, leftAvatar, rightAvatar, byId, onReply, onEdit, onDelete }) {
  const [menu, setMenu] = useState(false);
  const media = m.kind && m.kind !== 'TEXT' && m.kind !== 'DELETED';
  const replied = m.reply_to && byId ? byId[m.reply_to] : null;
  const mineBg = accent === 'sky' ? 'bg-sky-600' : 'bg-blue-600';
  const hasActions = !m.deleted && (onReply || onEdit || onDelete);

  if (m.deleted) {
    return (
      <div className={cx('flex items-end gap-2', mine ? 'justify-end' : 'justify-start')}>
        {!mine && leftAvatar}
        <div className="max-w-[78%]">
          <div className="rounded-2xl bg-slate-100 px-3.5 py-2 text-sm italic text-slate-400 ring-1 ring-slate-200">
            🚫 {T('This message was deleted', 'សារនេះត្រូវបានលុប')}
          </div>
        </div>
        {mine && rightAvatar}
      </div>
    );
  }

  return (
    <div className={cx('group flex items-end gap-1.5', mine ? 'justify-end' : 'justify-start')}>
      {!mine && leftAvatar}
      {/* action menu on the inner side of the bubble */}
      {hasActions && mine && <MenuButton open={menu} setOpen={setMenu} m={m} T={T} onReply={onReply} onEdit={onEdit} onDelete={onDelete} />}
      <div className="max-w-[78%]">
        {!mine && leftLabel}
        <div className={cx('overflow-hidden rounded-2xl text-sm shadow-sm', media ? 'p-1' : 'px-3.5 py-2',
          mine ? `rounded-br-md ${mineBg} text-white` : 'rounded-bl-md bg-white text-slate-700 ring-1 ring-slate-200')}>
          {replied && (
            <div className={cx('mb-1 flex items-start gap-1.5 rounded-lg border-l-2 px-2 py-1 text-[11px]',
              media && 'mx-1 mt-1', mine ? 'border-white/60 bg-white/15 text-white/85' : 'border-blue-400 bg-blue-50 text-slate-500')}>
              <CornerUpLeft className="mt-0.5 size-3 shrink-0" />
              <span className="line-clamp-2">{snippet(replied, T)}</span>
            </div>
          )}
          {media && <ChatAttachment m={m} mine={mine} T={T} />}
          {m.body && <div className={cx('whitespace-pre-wrap', media && 'px-2.5 pb-1.5 pt-2')}>{m.body}</div>}
        </div>
        <div className={cx('mt-0.5 flex items-center gap-1 text-[10px] text-slate-400', mine ? 'justify-end' : 'justify-start')}>
          <span>{time(m.created_at)}</span>
          {m.edited && <span>· {T('edited', 'បានកែ')}</span>}
        </div>
      </div>
      {hasActions && !mine && <MenuButton open={menu} setOpen={setMenu} m={m} T={T} onReply={onReply} onEdit={onEdit} onDelete={onDelete} />}
      {mine && rightAvatar}
    </div>
  );
}

function MenuButton({ open, setOpen, m, T, onReply, onEdit, onDelete }) {
  const act = (fn) => () => { setOpen(false); fn?.(m); };
  return (
    <div className="relative mb-5 shrink-0">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-label={T('Message actions', 'សកម្មភាពសារ')}
        className="grid size-7 place-items-center rounded-full text-slate-400 opacity-60 transition hover:bg-slate-100 hover:text-slate-600 group-hover:opacity-100">
        <MoreVertical className="size-4" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute bottom-8 right-0 z-30 w-36 overflow-hidden rounded-xl bg-white py-1 shadow-xl ring-1 ring-slate-200">
            {onReply && <MenuItem icon={Reply} label={T('Reply', 'ឆ្លើយតប')} onClick={act(onReply)} />}
            {onEdit && <MenuItem icon={Pencil} label={T('Edit', 'កែ')} onClick={act(onEdit)} />}
            {onDelete && <MenuItem icon={Trash2} label={T('Delete', 'លុប')} danger onClick={act(onDelete)} />}
          </div>
        </>
      )}
    </div>
  );
}

function MenuItem({ icon: Icon, label, onClick, danger }) {
  return (
    <button type="button" onClick={onClick}
      className={cx('flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition hover:bg-slate-50', danger ? 'text-rose-600' : 'text-slate-700')}>
      <Icon className="size-4" />{label}
    </button>
  );
}

/** A compact banner shown above the composer while replying to or editing a message. */
export function ComposerBanner({ mode, target, T, onCancel }) {
  if (!mode) return null;
  const label = mode === 'edit' ? T('Editing message', 'កំពុងកែសារ') : T('Replying to', 'ឆ្លើយតបទៅ');
  return (
    <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50 px-4 py-2 text-xs">
      {mode === 'edit' ? <Pencil className="size-3.5 shrink-0 text-slate-500" /> : <Reply className="size-3.5 shrink-0 text-slate-500" />}
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-slate-600">{label}</div>
        <div className="truncate text-slate-400">{snippet(target, T)}</div>
      </div>
      <button type="button" onClick={onCancel} className="rounded-full px-2 py-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-600">✕</button>
    </div>
  );
}
