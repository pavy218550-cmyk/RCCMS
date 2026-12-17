// Printable employee ID card (CR80 portrait, 54 × 85.6 mm), front and back, with a 3D flip preview.
// The card always uses its own fixed print colours (classes `idc-*` in styles.css), whatever the app theme is.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BrandMark, BrandQR } from './brand.jsx';

export const CARD_W = 340;
export const CARD_H = 539;
// 54 mm at 96 dpi = 204.09 px → zoom that maps the 340 px design onto the physical card.
const PRINT_ZOOM = 204.09 / CARD_W;

/** Where the card's QR points. Set "Public web address" in Settings so phones outside the office can open it. */
export function cardBase(company) {
  return String(company?.public_url || window.location.origin).replace(/\/+$/, '');
}
export const cardVerifyUrl = (e, company) => `${cardBase(company)}/verify-card/${e.qr_token}`;

const initials = (n) => (n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const joined = (d) => (d ? String(d).slice(0, 7).replace('-', '.') : '—');
const host = (u) => { try { return new URL(u).host; } catch { return ''; } };

function Photo({ e }) {
  const [broken, setBroken] = useState(false);
  const src = e.card_photo || e.photo_url;
  return (
    <div className="idc-photo">
      {src && !broken ? <img src={src} alt="" onError={() => setBroken(true)} /> : <span>{initials(e.name_en)}</span>}
    </div>
  );
}

function Brand({ company, center }) {
  return (
    <div className={`idc-brand${center ? ' center' : ''}`}>
      <BrandMark className="idc-mark" />
      <div>
        <div className="idc-co">RCCMS</div>
        <div className="idc-co-sub">{company?.company_name_km || 'ក្រុមហ៊ុនសាងសង់ផ្លូវ'}</div>
      </div>
    </div>
  );
}

export function CardFront({ e, company }) {
  const nameKm = e.name_km || e.name_en;
  const site = company?.public_url ? host(company.public_url) : company?.company_phone || '';
  return (
    <div className="idc idc-front">
      <div className="idc-head">
        <img src="/brand/brush.svg" alt="" className="idc-brush" />
        <div className="idc-slot" />
        <Brand company={company} />
        <div className="idc-tag">EMPLOYEE · បុគ្គលិក</div>
        <svg className="idc-wave" viewBox="0 0 340 48" preserveAspectRatio="none" aria-hidden><path d="M0 48V22C70 2 140 0 200 10s100 16 140 6v32z" fill="#fff" /></svg>
      </div>
      <Photo e={e} />
      <div className="idc-name-km" style={{ fontSize: nameKm.length > 16 ? 18 : 23 }}>{nameKm}</div>
      <div className="idc-name-en">{e.name_en}</div>
      <div className="idc-role">
        <b>{e.position_name || 'Staff'}</b>
        {e.position_name_km && <span>{e.position_name_km}</span>}
      </div>
      <div className="idc-meta">
        <div className="idc-fields">
          <label>ID NO. · លេខសម្គាល់</label>
          <b className="mono">{e.emp_code}</b>
          <label>JOINED · ចូលធ្វើការ</label>
          <b className="mono">{joined(e.join_date)}</b>
        </div>
        <div className="idc-qr-s">
          <BrandQR value={cardVerifyUrl(e, company)} size={74} fg="#0f2347" />
          <small>SCAN TO VERIFY</small>
        </div>
      </div>
      <div className="idc-foot">{site}</div>
    </div>
  );
}

export function CardBack({ e, company }) {
  return (
    <div className="idc idc-back">
      <img src="/brand/brush.svg" alt="" className="idc-brush back" />
      <div className="idc-slot" />
      <Brand company={company} center />
      <div className="idc-panel">
        <label>CARD HOLDER · ម្ចាស់កាត</label>
        <div className="idc-holder">{e.name_en}</div>
        <div className="idc-qr">
          <BrandQR value={cardVerifyUrl(e, company)} size={132} fg="#0f2347" />
        </div>
        <div className="idc-scan">SCAN TO VERIFY <i>|</i> <span>ស្កេនដើម្បីផ្ទៀងផ្ទាត់</span></div>
        <ul>
          <li><b>This card is personal and cannot be transferred.</b><span>កាតនេះសម្រាប់តែម្ចាស់កាត មិនអាចឱ្យអ្នកដទៃប្រើបានទេ។</span></li>
          <li><b>Wear it visibly on every site and in the office.</b><span>សូមពាក់កាតឱ្យឃើញច្បាស់ នៅការដ្ឋាន និងការិយាល័យ។</span></li>
        </ul>
        <div className="idc-sign"><span>AUTHORIZED SIGNATURE <i>|</i> ហត្ថលេខាអ្នកមានសិទ្ធិ</span></div>
      </div>
      <div className="idc-foot back">
        <b>If found, please return it to {(company?.company_name_en || 'the company').replace(/\.$/, '')}.</b>
        <span>បើរើសបាន សូមប្រគល់មកក្រុមហ៊ុនវិញ{company?.company_phone ? ` · ${company.company_phone}` : ''}</span>
      </div>
    </div>
  );
}

/**
 * Interactive preview: click (or press the flip button) to turn the card; it tilts a little under the mouse.
 * `flipped` / `onFlip` make it controllable from outside.
 */
export function FlipCard({ e, company, scale = 1, flipped, onFlip }) {
  const [own, setOwn] = useState(false);
  const back = flipped ?? own;
  const flip = () => (onFlip ? onFlip(!back) : setOwn(!back));
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const move = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect();
    setTilt({ x: ((ev.clientY - r.top) / r.height - 0.5) * -10, y: ((ev.clientX - r.left) / r.width - 0.5) * 12 });
  };
  return (
    <div className="idc-stage" style={{ width: CARD_W * scale, height: CARD_H * scale }}>
      <button type="button" className="idc-flip-btn" onClick={flip} onMouseMove={move} onMouseLeave={() => setTilt({ x: 0, y: 0 })}
        aria-label={back ? 'Show front' : 'Show back'} style={{ zoom: scale }}>
        <div className="idc-flip" style={{ transform: `rotateX(${tilt.x}deg) rotateY(${(back ? 180 : 0) + tilt.y}deg)` }}>
          <div className="idc-face"><CardFront e={e} company={company} /><div className="idc-gloss" style={{ backgroundPosition: `${50 + tilt.y * 4}% 0` }} /></div>
          <div className="idc-face idc-face-back"><CardBack e={e} company={company} /><div className="idc-gloss" style={{ backgroundPosition: `${50 - tilt.y * 4}% 0` }} /></div>
        </div>
      </button>
    </div>
  );
}

/**
 * Print one or many cards.
 *  - mode "card": one face per page at exactly 54 × 85.6 mm (PVC card printers; print double-sided).
 *  - mode "a4":   front and back side by side at real size on A4, three people per page, with cut lines.
 * Returns { print(list, mode), node } — render `node` somewhere in the page.
 */
export function useCardPrinter(company) {
  const [job, setJob] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    if (!job) return undefined;
    const style = document.createElement('style');
    style.textContent = job.mode === 'card' ? '@page { size: 54mm 85.6mm; margin: 0 }' : '@page { size: A4 portrait; margin: 10mm }';
    document.head.appendChild(style);
    document.body.classList.add('print-idcard');
    const done = () => { document.body.classList.remove('print-idcard'); style.remove(); setJob(null); };
    window.addEventListener('afterprint', done, { once: true });
    // Wait for the photos and fonts so nothing prints blank.
    const imgs = [...(ref.current?.querySelectorAll('img') || [])];
    Promise.all([document.fonts?.ready, ...imgs.map((i) => (i.complete ? null : new Promise((r) => { i.onload = r; i.onerror = r; })))])
      .then(() => setTimeout(() => window.print(), 150));
    return () => window.removeEventListener('afterprint', done);
  }, [job]);
  const node = job && createPortal(
    <div ref={ref} className={`idcard-print mode-${job.mode}`} style={{ '--z': PRINT_ZOOM }}>
      {job.mode === 'card'
        ? job.list.flatMap((e) => [
          <div key={`${e.id}f`} className="idp-page"><div className="idp-zoom"><CardFront e={e} company={company} /></div></div>,
          <div key={`${e.id}b`} className="idp-page"><div className="idp-zoom"><CardBack e={e} company={company} /></div></div>])
        : job.list.map((e) => (
          <div key={e.id} className="idp-row">
            <div className="idp-cut"><div className="idp-zoom"><CardFront e={e} company={company} /></div></div>
            <div className="idp-cut"><div className="idp-zoom"><CardBack e={e} company={company} /></div></div>
          </div>
        ))}
    </div>, document.body);
  return { print: (list, mode = 'a4') => setJob({ list: Array.isArray(list) ? list : [list], mode }), node, printing: !!job };
}
