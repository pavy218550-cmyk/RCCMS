// The device's position from the browser (GPS on a phone). Needs HTTPS (or localhost) and the person's permission.
/** Resolves { lat, lng, acc } or rejects with an Error whose .code is DENIED | UNAVAILABLE | TIMEOUT | UNSUPPORTED. */
export function getPosition({ timeout = 12000, maxAge = 30000, high = true } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { const e = new Error('Location is not supported on this device'); e.code = 'UNSUPPORTED'; reject(e); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy) }),
      (err) => { const e = new Error(err.message || 'Location failed'); e.code = err.code === 1 ? 'DENIED' : err.code === 3 ? 'TIMEOUT' : 'UNAVAILABLE'; reject(e); },
      { enableHighAccuracy: high, timeout, maximumAge: maxAge },
    );
  });
}

/** Keep a fresh position while a page is open (attendance scanner). Returns a stop function. */
export function watchPosition(onPos, onErr) {
  if (!navigator.geolocation) { const e = new Error('unsupported'); e.code = 'UNSUPPORTED'; onErr?.(e); return () => {}; }
  const id = navigator.geolocation.watchPosition(
    (p) => onPos({ lat: p.coords.latitude, lng: p.coords.longitude, acc: Math.round(p.coords.accuracy), at: Date.now() }),
    (err) => { const e = new Error(err.message); e.code = err.code === 1 ? 'DENIED' : err.code === 3 ? 'TIMEOUT' : 'UNAVAILABLE'; onErr?.(e); },
    { enableHighAccuracy: true, maximumAge: 15000, timeout: 20000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

export const mapLink = (lat, lng) => `https://maps.google.com/?q=${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
