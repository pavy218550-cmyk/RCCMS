import { motion } from 'framer-motion';
import { QRCodeSVG } from 'qrcode.react';
import { cx } from './ui.jsx';

/** Excavator mark used as the RCCMS logo. `animated` makes the arm dig. */
export function ExcavatorMark({ className, animated = false }) {
  return (
    <svg viewBox="0 0 120 80" className={className} aria-hidden="true">
      {/* tracks */}
      <rect x="8" y="58" width="62" height="14" rx="7" fill="#1f2937" />
      <g fill="#6b7280">
        {[15, 27, 39, 51, 63].map((cx_) => (
          <circle key={cx_} cx={cx_} cy="65" r="4">
            {animated && <animateTransform attributeName="transform" type="rotate" from={`0 ${cx_} 65`} to={`360 ${cx_} 65`} dur="1.4s" repeatCount="indefinite" />}
          </circle>
        ))}
      </g>
      {/* body */}
      <path d="M14 40h40l8 10v8H14z" fill="#f59e0b" />
      <path d="M20 22h22l6 18H20z" fill="#f59e0b" />
      <path d="M24 26h14l4 12H24z" fill="#bfdbfe" opacity=".9" />
      <rect x="10" y="44" width="8" height="10" rx="2" fill="#d97706" />
      {/* arm */}
      <g style={animated ? { transformOrigin: '56px 44px', animation: 'dig 3.2s ease-in-out infinite' } : undefined}>
        <path d="M52 44 L82 16 L88 20 L60 48 Z" fill="#f59e0b" />
        <path d="M82 16 L106 34 L102 40 L80 24 Z" fill="#fbbf24" />
        <path d="M100 34 l10 4 -2 14 -14 -4 z" fill="#374151" />
        <path d="M96 48 l3 6 m4 -4 l3 6 m3 -6 l3 5" stroke="#374151" strokeWidth="2.5" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** The company logo (excavator + RCCMS word mark) from /public/brand. */
export function Logo({ dark = true, compact = false, company, logo, className }) {
  return (
    <div className={cx('flex flex-col items-start gap-0.5', className)}>
      <img src={logo || (compact ? '/brand/mark.png' : '/brand/logo-full.png')} alt="RCCMS" draggable="false"
        className={cx('w-auto select-none drop-shadow-[0_2px_6px_rgba(0,0,0,.25)]', compact ? 'h-9' : 'h-11')} />
      {!compact && (
        <div className={cx('max-w-[190px] truncate pl-1 text-[10px] font-semibold tracking-wide', dark ? 'text-slate-300' : 'text-slate-500')}>
          {company || 'Road Construction Co., Ltd.'}
        </div>
      )}
    </div>
  );
}

/** Excavator picture only (no word mark). */
export function BrandMark({ className }) {
  return <img src="/brand/mark.png" alt="" aria-hidden="true" draggable="false" className={cx('select-none object-contain', className)} />;
}

/** Flag of Cambodia: blue–red–blue with the white Angkor Wat. */
export function FlagKH({ className = 'h-3.5 w-[21px]' }) {
  const tower = (x0, x1, top, base) => {
    const m = (x0 + x1) / 2, w = x1 - x0;
    return `M${x0} ${base}V${top + w * 0.9}Q${x0 + w * 0.05} ${top + w * 0.35} ${m} ${top}Q${x1 - w * 0.05} ${top + w * 0.35} ${x1} ${top + w * 0.9}V${base}Z`;
  };
  return (
    <svg viewBox="0 0 90 60" className={cx('shrink-0 overflow-hidden rounded-[2px] shadow-[0_0_0_0.5px_rgba(0,0,0,.25)]', className)} aria-hidden="true">
      <rect width="90" height="60" fill="#032ea1" />
      <rect y="15" width="90" height="30" fill="#e00025" />
      <g fill="#fff" stroke="#000" strokeWidth="0.7" strokeLinejoin="round">
        <path d={tower(29.5, 33, 26, 33)} /><path d={tower(57, 60.5, 26, 33)} />
        <path d={tower(34.5, 39.5, 22, 33)} /><path d={tower(50.5, 55.5, 22, 33)} />
        <path d={tower(41.5, 48.5, 17.5, 33)} />
        <rect x="31" y="31" width="28" height="3.2" />
        <rect x="28" y="34.2" width="34" height="3.2" />
        <rect x="25" y="37.4" width="40" height="3.6" />
        <path d="M43 41V37.4h4V41" fill="none" />
      </g>
    </svg>
  );
}

/** Flag of the United Kingdom, used for English. */
export function FlagEN({ className = 'h-3.5 w-[21px]' }) {
  return (
    <svg viewBox="0 0 60 36" className={cx('shrink-0 overflow-hidden rounded-[2px] shadow-[0_0_0_0.5px_rgba(0,0,0,.25)]', className)} aria-hidden="true" preserveAspectRatio="none">
      <clipPath id="uk-c"><rect width="60" height="36" /></clipPath>
      <g clipPath="url(#uk-c)">
        <rect width="60" height="36" fill="#012169" />
        <path d="M0 0L60 36M60 0L0 36" stroke="#fff" strokeWidth="7" />
        <path d="M0 0L60 36M60 0L0 36" stroke="#c8102e" strokeWidth="2.6" />
        <path d="M30 0V36M0 18H60" stroke="#fff" strokeWidth="11" />
        <path d="M30 0V36M0 18H60" stroke="#c8102e" strokeWidth="6.5" />
      </g>
    </svg>
  );
}

/** QR code with the company badge in the centre (error correction H keeps it scannable). */
export function BrandQR({ value, size = 200, className, fg = '#172b4d' }) {
  const badge = Math.round(size * 0.24);
  return (
    <QRCodeSVG value={value} size={size} level="H" fgColor={fg} bgColor="#ffffff" marginSize={0} className={className}
      imageSettings={{ src: '/brand/qr-badge.png', height: badge, width: badge, excavate: true }} />
  );
}

const TYPE_PHOTO = {
  EXCAVATOR: '/equipment/excavator.jpg', BULLDOZER: '/equipment/bulldozer.jpg', MOTOR_GRADER: '/equipment/grader.jpg',
  ROAD_ROLLER: '/equipment/roller.jpg', ASPHALT_PAVER: '/equipment/paver.jpg', DUMP_TRUCK: '/equipment/dumptruck.jpg',
  WATER_TRUCK: '/equipment/watertruck.jpg', PICKUP: '/equipment/pickup.jpg', WHEEL_LOADER: '/equipment/loader.jpg',
  BACKHOE: '/equipment/backhoe.jpg', CAR: '/equipment/car.jpg', CONCRETE_MIXER: '/equipment/mixer.jpg', CRANE_TRUCK: '/equipment/crane.jpg',
  OTHER: '/equipment/excavator.jpg',
};
/** Photo for a machine. The bundled pictures have a 560px copy in /equipment/sm/ for lists and cards (about 5× smaller). */
export const equipmentPhoto = (v, size = 'sm') => {
  const src = v?.photo_url || TYPE_PHOTO[v?.vehicle_type] || TYPE_PHOTO.OTHER;
  return size === 'sm' && /^\/equipment\/[a-z0-9]+\.jpg$/.test(src) ? src.replace('/equipment/', '/equipment/sm/') : src;
};

/** Real photo of the machine with a subtle zoom on hover. */
export function EquipmentPhoto({ vehicle, className, rounded = 'rounded-xl', size = 'sm', eager = false }) {
  return (
    <div className={cx('relative overflow-hidden bg-slate-200', rounded, className)}>
      <img src={equipmentPhoto(vehicle, size)} alt={vehicle?.name || ''} loading={eager ? 'eager' : 'lazy'} decoding="async"
        className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
    </div>
  );
}

/** Animated road with a driving roller — used in banners. */
export function RoadAnimation({ className }) {
  return (
    <div className={cx('pointer-events-none relative h-10 overflow-hidden', className)}>
      <div className="absolute inset-x-0 bottom-3 h-5 bg-slate-700/70" />
      <div className="road-stripe absolute inset-x-0 bottom-[19px] h-1 opacity-80" />
      <motion.div className="absolute bottom-6" initial={{ x: '-15%' }} animate={{ x: '110%' }} transition={{ duration: 12, repeat: Infinity, ease: 'linear' }}>
        <svg viewBox="0 0 70 34" className="h-7 w-16">
          <rect x="18" y="4" width="26" height="16" rx="3" fill="#f59e0b" />
          <rect x="24" y="7" width="12" height="8" rx="1" fill="#bfdbfe" />
          <rect x="4" y="18" width="62" height="6" rx="2" fill="#d97706" />
          <circle cx="12" cy="27" r="7" fill="#374151"><animateTransform attributeName="transform" type="rotate" from="0 12 27" to="360 12 27" dur="1s" repeatCount="indefinite" /></circle>
          <rect x="44" y="21" width="22" height="12" rx="6" fill="#6b7280" />
        </svg>
      </motion.div>
    </div>
  );
}
