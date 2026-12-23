process.env.TZ = 'Asia/Phnom_Penh';
import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { initPool, closePool } from './db.js';
import { requireAuth } from './auth.js';
import { initPermissions } from './lib/permissions.js';
import { HttpError } from './lib/util.js';
import { vaultEnabled } from './lib/vault.js';
import { fieldCryptEnabled } from './lib/fieldcrypt.js';

import authRoutes from './routes/auth.js';
import employees from './routes/employees.js';
import documents from './routes/documents.js';
import ocr from './routes/ocr.js';
import attendance from './routes/attendance.js';
import overtime from './routes/overtime.js';
import loans from './routes/loans.js';
import leave from './routes/leave.js';
import payroll from './routes/payroll.js';
import { vehicles, fuel, fuelByPlace, maintenance } from './routes/assets.js';
import fleet from './routes/fleet.js';
import crews from './routes/crews.js';
import crewFuel from './routes/crewfuel.js';
import layoutRoutes from './routes/layouts.js';
import prefsRoutes from './routes/prefs.js';
import { customers, customerSummary, types as typeRoutes } from './routes/customers.js';
import { workOrders, workOrdersPre, safety, safetyPre, announcements, announcementsPre } from './routes/siteops.js';
import projects from './routes/projects.js';
import { expenses, income } from './routes/finance.js';
import dashboard from './routes/dashboard.js';
import reports from './routes/reports.js';
import { users, settings, lookups, auditLogs, notifications } from './routes/admin.js';
import publicRoutes from './routes/public.js';
import me from './routes/me.js';
import recycle from './routes/recycle.js';
import crewSpend from './routes/crewspend.js';
import featureRoutes from './routes/features.js';
import applications, { publicApply } from './routes/applications.js';
import portal from './routes/portal.js';
import ai from './routes/ai.js';
import relations from './routes/relations.js';
import { startBot, stopBot } from './telegram/bot.js';
import { startNotifyBot, stopNotifyBot } from './telegram/notifybot.js';
import { startBookingReminders, stopBookingReminders } from './lib/bookingReminders.js';

const app = express();
app.set('trust proxy', 'loopback');
app.disable('x-powered-by');

app.use(helmet({
  // OpenStreetMap tile servers require a Referer; send only the origin, never the path.
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://accounts.google.com/gsi/client', "'wasm-unsafe-eval'", 'blob:', 'https://cdn.jsdelivr.net'],
      workerSrc: ["'self'", 'blob:', 'https://cdn.jsdelivr.net'],
      connectSrc: ["'self'", 'https://accounts.google.com', 'https://cdn.jsdelivr.net', 'https://tessdata.projectnaptha.com', 'https://nominatim.openstreetmap.org', 'blob:', 'data:'],
      frameSrc: ['https://accounts.google.com', 'https://www.google.com', 'https://maps.google.com'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://*.googleusercontent.com', 'https://*.tile.openstreetmap.org', 'https://server.arcgisonline.com'],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://accounts.google.com/gsi/style', 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      mediaSrc: ["'self'", 'blob:'],
      // Only force https sub-requests when the site is actually served over HTTPS (set HTTPS_ONLY=1 behind TLS).
      upgradeInsecureRequests: process.env.HTTPS_ONLY === '1' ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
  crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
}));
// The web app (Vercel) and this API (Render) are different sites: profile photos, chat images and other media
// served here must be loadable by <img>/<audio> on the app, so they may be embedded cross-origin.
// (Helmet's default "same-origin" made the browser block them — uploads worked but photos never showed.)
app.use(['/api/public', '/api/documents', '/api/portal'], (req, res, next) => { res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'); next(); });
// CORS: allow the configured front-end(s) in APP_URL (comma-separated), plus any
// Vercel deployment (production + preview) and localhost dev — so the hosted SPA
// works without pinning one exact URL.
const corsAllow = (process.env.APP_URL || 'http://localhost:5173')
  .split(',').map((s) => s.trim()).filter(Boolean);
app.use(cors({
  origin(origin, cb) {
    if (!origin) return cb(null, true); // same-origin / curl / server-to-server
    if (corsAllow.includes(origin)) return cb(null, true);
    if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)) return cb(null, true);
    if (/^http:\/\/localhost:\d+$/.test(origin)) return cb(null, true);
    return cb(null, false); // not allowed -> no ACAO header -> browser blocks
  },
  credentials: false,
}));
app.use(express.json({ limit: '1mb' }));

// The API returns media as server-relative paths ("/api/public/avatar/…", "/api/documents/…").
// When the SPA is on another origin (Vercel) a relative <img src> would hit the SPA, not the API,
// and 404. Rewrite those paths to absolute URLs on THIS server's public origin, in every JSON
// response, so avatars, photos, voice notes and chat files load wherever the front-end is hosted.
const MEDIA_RE = /^\/api\/(public|documents)\//;
function absolutizeMedia(v, base) {
  if (Array.isArray(v)) {
    for (let i = 0; i < v.length; i++) {
      const x = v[i];
      if (typeof x === 'string') { if (MEDIA_RE.test(x)) v[i] = base + x; }
      else if (x && typeof x === 'object') absolutizeMedia(x, base);
    }
  } else if (v && typeof v === 'object') {
    for (const k in v) {
      const x = v[k];
      if (typeof x === 'string') { if (MEDIA_RE.test(x)) v[k] = base + x; }
      else if (x && typeof x === 'object') absolutizeMedia(x, base);
    }
  }
  return v;
}
app.use((req, res, next) => {
  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  const host = req.headers['x-forwarded-host'] || req.get('host');
  const base = `${proto}://${host}`;
  const sendJson = res.json.bind(res);
  res.json = (body) => sendJson(body && typeof body === 'object' ? absolutizeMedia(body, base) : body);
  next();
});

app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/apply', publicApply); // public job application form (no login)
app.use('/api/documents', documents); // has its own auth (signed links + bearer)

app.use('/api', requireAuth);
app.use('/api/me', me);
app.use('/api/recycle', recycle);
app.use('/api/dashboard', dashboard);
app.use('/api/employees', employees);
app.use('/api/ocr', ocr);
app.use('/api/attendance', attendance);
app.use('/api/overtime', overtime);
app.use('/api/loans', loans);
app.use('/api/leave', leave);
app.use('/api/payroll', payroll);
app.use('/api/vehicles', vehicles);
app.use('/api/fleet', fleet);
app.use('/api/crews', crews);
app.use('/api/crew-fuel', crewFuel);
app.use('/api/crew-spend', crewSpend);
app.use('/api/features', featureRoutes);
app.use('/api/layouts', layoutRoutes);
app.use('/api/my-settings', prefsRoutes);
app.use('/api/customers-summary', customerSummary);
app.use('/api/customers', customers);
app.use('/api/types', typeRoutes);
app.use('/api/applications', applications);
app.use('/api/work-orders', workOrdersPre, workOrders);
app.use('/api/safety', safetyPre, safety);
app.use('/api/announcements', announcementsPre, announcements);
app.use('/api/fuel-by-place', fuelByPlace);
app.use('/api/fuel', fuel);
app.use('/api/maintenance', maintenance);
app.use('/api/projects', projects);
app.use('/api/expenses', expenses);
app.use('/api/income', income);
app.use('/api/reports', reports);
app.use('/api/users', users);
app.use('/api/settings', settings);
app.use('/api/lookups', lookups);
app.use('/api/audit-logs', auditLogs);
app.use('/api/notifications', notifications);
app.use('/api/portal', portal);
app.use('/api/ai', ai);
app.use('/api/relations', relations);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Serve the built React app in production
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const ORA_MESSAGES = {
  1: [409, 'Duplicate value — this record already exists'],
  2290: [400, 'Value violates a business rule'],
  2291: [400, 'Referenced record does not exist'],
  2292: [409, 'Record is in use and cannot be removed'],
  1400: [400, 'A required field is missing'],
  12899: [400, 'A value is too long'],
};

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, details: err.details, code: err.code });
  if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'File is too large (max 8 MB)' });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (err?.errorNum >= 20000 && err.errorNum <= 20999) {
    return res.status(400).json({ error: err.message.replace(/^ORA-\d+:\s*/, '').split('\n')[0] });
  }
  if (err?.errorNum && ORA_MESSAGES[err.errorNum]) {
    const [status, msg] = ORA_MESSAGES[err.errorNum];
    console.warn(`[${req.method} ${req.path}]`, err.message.split('\n')[0]);
    return res.status(status).json({ error: msg });
  }
  console.error(`[${req.method} ${req.path}]`, err);
  res.status(500).json({ error: 'Unexpected server error' });
});

export { app };

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await initPool();
  await initPermissions();
  const port = Number(process.env.PORT || 4000);
  const server = app.listen(port, () => console.log(`RCCMS API on http://localhost:${port}`));
  startBot(); // Telegram: only when TELEGRAM_BOT_TOKEN is set
  startNotifyBot(); // second bot for notifications: only when TELEGRAM_NOTIFY_BOT_TOKEN is set
  startBookingReminders(); // remind the customer + crew as a booked work date nears
  if (!fieldCryptEnabled()) console.warn('WARNING: DATA_ENC_KEY is not set — ID numbers, bank accounts and addresses are stored WITHOUT encryption. Run: npm run data:key');
  if (!vaultEnabled()) console.warn('WARNING: DOCS_ENC_KEY is not set — uploaded documents are stored WITHOUT encryption. Run: npm run vault:key');
  const stop = async () => { stopBot(); stopNotifyBot(); stopBookingReminders(); server.close(); await closePool(); process.exit(0); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
