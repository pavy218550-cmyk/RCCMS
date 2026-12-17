# RCCMS — Road Construction Company Management System

ប្រព័ន្ធគ្រប់គ្រងក្រុមហ៊ុនសាងសង់ផ្លូវ — a bilingual (ខ្មែរ / English) management system for a Cambodian road construction company with fewer than 30 employees.

**Stack:** React 19 (JavaScript/JSX) + Vite + Tailwind CSS v4 + framer-motion + Recharts + Leaflet (OpenStreetMap / Esri satellite) · Node.js/Express API · **Oracle Database** (node-oracledb, thin mode) · Google Sign-In · Tesseract.js / Google Cloud Vision OCR.

| Module | What it does |
|---|---|
| Dashboard | KPIs, plan-vs-actual progress, attendance donut, transactions, equipment status with real machine photos, payroll/expense trends, alerts |
| Employees & documents | Profiles, salary history, private document storage (BLOB), expiry alerts, personal QR card |
| Attendance | Rotating site QR (server clock, anti-replay), manual entry, monthly summary, month close |
| Overtime | Server-calculated amounts, approval with segregation of duties |
| Loans / salary advances | Approval, payroll deduction that can never exceed the balance, cash repayments, schedule |
| Payroll | DRAFT → REVIEW → APPROVED → LOCKED → PAID, proration, flags, printable payslips with a verification QR |
| Equipment, fuel, maintenance | Photo cards, service-due tracking, fuel anomaly flags, linked expenses |
| Projects & site map | Budget vs spent, progress history, team/equipment assignment; a real map where you draw the road alignment and pin the work to be done (bridges, culverts, drains, camps, quarries…) with status and progress; company-wide **Site Map** page |
| Expenses & income | Approval workflow (creator cannot approve), USD/KHR with stored exchange rate |
| Reports | 33 server-side reports, Excel/CSV export (audited), print/PDF |
| Scanner | Camera/upload, rotate/crop/enhance, Khmer+English OCR, confidence highlighting, human verification |
| Users, roles, settings, audit | Admin-editable permissions per role (view / edit / approve / export / salaries / payroll steps / map…), custom roles, data scope "own projects only", company/payroll settings, append-only audit log |
| Language | One-click **EN \| ខ្មែរ** switch, Khmer text in *Khmer OS Battambang* (falls back to the bundled Battambang web font) |

---

## 1. Requirements

- Node.js 20+ (tested on 22)
- Oracle Database 12c or later (tested on 12.1.0.2 EE with a pluggable database). Thin mode needs **no Oracle Client**.
- For camera features on phones (QR attendance, document scanner): the site must be served over **HTTPS** (browsers only allow the camera on HTTPS or `localhost`).

## 2. Oracle setup (one time)

Connect as a DBA to the pluggable database and create the application schema:

```sql
-- sqlplus / as sysdba
ALTER SESSION SET CONTAINER = PDBORCL;          -- your PDB name
CREATE USER rccms IDENTIFIED BY "<strong password>"
  DEFAULT TABLESPACE users QUOTA UNLIMITED ON users;
GRANT CREATE SESSION, CREATE TABLE, CREATE VIEW, CREATE SEQUENCE, CREATE TRIGGER, CREATE PROCEDURE TO rccms;
```

Make sure the PDB is open (`ALTER PLUGGABLE DATABASE pdborcl OPEN; ALTER PLUGGABLE DATABASE pdborcl SAVE STATE;`).

> **Connect string tip:** use `127.0.0.1:1521/pdborcl`, not `localhost`. On machines with more than one listener, `localhost` may resolve to `::1` and reach a listener where the PDB is only mounted (ORA-01033).

## 3. Configure

```bash
npm run setup                     # installs frontend + server packages
cp server/.env.example server/.env
```

Edit `server/.env`:

| Variable | Required | Notes |
|---|---|---|
| `DB_USER`, `DB_PASSWORD`, `DB_CONNECT` | yes | Oracle schema from step 2 |
| `JWT_SECRET` | yes | 64+ random bytes, e.g. `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"` |
| `JWT_EXPIRES` | no | default `8h` |
| `GOOGLE_CLIENT_ID` | no | enables "Sign in with Google" (section 6) |
| `GOOGLE_VISION_API_KEY` | no | enables server-side OCR (section 7) |
| `PORT` | no | default 4000 |
| `APP_URL` | no | allowed CORS origin in development |
| `HTTPS_ONLY` | no | set `1` when served over HTTPS |

**Never commit `server/.env`.** No secret is ever sent to, or bundled into, the frontend.

## 4. Create tables and demo data

```bash
cd server
npm run db:migrate     # applies sql/NN_*.sql files not yet recorded in SCHEMA_MIGRATIONS (safe to re-run)
npm run db:seed        # realistic demo data, Jul–Dec 2026 (dev/demo only)
# npm run db:reset     # DROP everything and recreate — destroys all data
```

**Upgrading an existing database:** just run `npm run db:migrate`. A database created before migration tracking is detected (the EMPLOYEES table exists) and `01_schema.sql` is marked as applied; then `02_roles_maps.sql` adds role descriptions/colours/data scope, the `ROLE_PERMISSIONS` table, project routes and `PROJECT_SITES`. Default permissions are inserted on the next server start.

**Khmer text and the database character set.** Check it with `SELECT value FROM nls_database_parameters WHERE parameter='NLS_CHARACTERSET'`. A database in a single-byte set such as `WE8MSWIN1252` cannot hold Khmer in `VARCHAR2`; it silently stores `¿`. `03_unicode.sql` therefore converts the free-text columns (names, descriptions, notes, addresses, reasons…) to `NVARCHAR2` and OCR text to `NCLOB`, and the server binds every non-ASCII value as `NVARCHAR`. Codes and status columns stay `VARCHAR2` (ASCII only). Text that was saved as `¿` before this migration cannot be recovered: re-enter it, or reseed a demo database. For a **new** database, prefer the `AL32UTF8` character set.

The seed is deterministic: 27 employees with Khmer names, 5 projects (NR1 Kien Svay, Kampong Speu, Siem Reap, Takeo, Kampot), 13 machines with photos, ~3,700 attendance rows, fuel/maintenance/expense history, five payroll months run through the real approval API, loans in different states, and for every project an approximate road alignment plus 19 work sites. **The demo road lines are hand-approximated for illustration, not surveyed alignments.**

**Demo logins** — password `Rccms@2026` for all. Change or disable them before real use.

| Role | E-mail |
|---|---|
| Super Admin | admin@rccms.local |
| Admin | sreymom@rccms.local |
| HR | sophea@rccms.local |
| Accountant | chantha@rccms.local |
| Project Manager | vannak@rccms.local, sovann@rccms.local |
| Employee | rathana@rccms.local, samnang@rccms.local |
| Driver / Operator | pov@rccms.local (holds EQ-008, plate PP 3E-4521) |

## 5. Run

**Development** (two terminals, hot reload):

```bash
npm run server      # API on http://127.0.0.1:4000
npm run dev         # UI on http://localhost:5173 (proxies /api)
```

**Production** (one process serves API + built UI):

```bash
npm run build
cd server && NODE_ENV=production npm start      # http://<host>:4000
```

Put it behind a TLS reverse proxy (IIS ARR, nginx, Caddy) for HTTPS, then set `HTTPS_ONLY=1`. Run it as a service (e.g. NSSM or `pm2`) so it restarts after reboot.

## 6. Google Sign-In (optional)

1. Go to <https://console.cloud.google.com> → APIs & Services → Credentials → **Create credentials → OAuth client ID → Web application**.
2. Authorized JavaScript origins: your site origin(s), e.g. `https://rccms.example.com` and `http://localhost:5173` for development.
3. Put the client ID in `GOOGLE_CLIENT_ID` and restart the server. The login page shows the Google button automatically.

Security model: the server verifies the Google ID token (`google-auth-library`), and **only e-mails already registered under Users can sign in**. The first sign-in links the Google account; an admin can unlink it under Users.

## 7. OCR (document scanner)

- **Default — in-browser Tesseract (khm + eng):** no key needed. The language data (~10–20 MB) downloads once from jsDelivr/tessdata and is cached by the browser. Works best on flat, well-lit, cropped photos.
- **Optional — Google Cloud Vision (server side):** enable the *Cloud Vision API* in a Google Cloud project, create an API key restricted to that API (and to your server IP), and set `GOOGLE_VISION_API_KEY`. The scanner then offers "Google Cloud Vision". The key never leaves the server. Vision is noticeably more accurate on Khmer text.
- **Adding another provider:** implement `{ available(), extract(buffer) → { text, confidence } }` in `server/src/routes/ocr.js` → `providers`.

**National ID cards:** the scanner runs three passes (whole card Khmer+English, Khmer name/address area, and the machine-readable zone at the bottom). If the MRZ check digits are valid, ID number, date of birth, sex, expiry and Latin name are marked "MRZ ✓". Use the free crop box (drag the corners or the whole box; "ID card shape" button) to cut the card out of the photo before scanning. Khmer names need a sharp, well-lit photo; low-resolution screenshots give weak Khmer results.

OCR results are always saved as **PENDING** and must be verified by a person. OCR never approves a transaction or changes an employee record by itself; "start an expense/fuel record" opens a pre-filled form that a person reviews and saves (and that still needs approval), and "update employee" shows a field-by-field comparison that must be confirmed.

## 8. Tests

```bash
cd server
npm test                                   # unit tests (money, payroll, loans, overtime)
RCCMS_INTEGRATION=1 npm test               # + API integration tests against the database
npm run db:reset && npm run db:seed        # integration tests add data; reseed afterwards
```

Current result: unit `pass 28 / skipped 30`; with `RCCMS_INTEGRATION=1`: `pass 58 / fail 0` (includes the site-ops test: crew board, subset payout, sheet, diary, work orders, notices, safety; the crew rules and exact money split, the document store privacy/encryption test, the password policy, the driver/vehicle rules, the scan-required employee rule, leave requests, role escalation, profile/photo tests and the ID-card / driving-licence parser tests in `test/cardscan.test.js`).

```bash
# Migrations: 00–03 base + Khmer text, 04_leave_fleet.sql = leave requests, perm_catalog, new vehicle types (CAR, CONCRETE_MIXER, CRANE_TRUCK), 05_profile.sql = profile photo, phone, Khmer display name, 06_employee_card.sql = ID-card photo per employee, 07_attendance_sessions.sql = morning / afternoon attendance sessions.
npm run db:migrate                          # applies only what is new, keeps data
```

A Khmer step-by-step guide (Oracle user, connection, running, tests, demo users) is in [SETUP_KM.md](SETUP_KM.md).

Covered rules include: Khmer text round-trips through the database, the dashboard loads for every role, payroll gross 370 / net 310 example, loan 100 repaid 30+30+40 = 0 with no further deduction, no double deduction on re-lock, creator cannot approve own expense, locked payroll immutable, audit log append-only.

## 9. Backup and restore (Oracle Data Pump)

```sql
-- once, as DBA in the PDB
CREATE DIRECTORY rccms_bk AS 'D:\backup\rccms';
GRANT READ, WRITE ON DIRECTORY rccms_bk TO rccms;
```

```bash
# nightly backup (schedule with Windows Task Scheduler)
expdp rccms@127.0.0.1:1521/pdborcl schemas=RCCMS directory=rccms_bk dumpfile=rccms_%U_%date%.dmp logfile=rccms_exp.log
# restore into an empty schema
impdp rccms@127.0.0.1:1521/pdborcl schemas=RCCMS directory=rccms_bk dumpfile=rccms_01_<date>.dmp table_exists_action=replace
```

Documents are stored inside the database (BLOB), so the Data Pump export contains everything. Copy dumps off the server (another disk or cloud storage) and test a restore regularly.

## 10. Roles, permissions and maps

**Users & Permissions → Roles & permissions** (needs the *Manage roles* permission: Super Admin and Admin by default). The default view is a **tick-box matrix**: roles are columns, permissions are rows grouped by module; tick or untick cells and press *Save* (only changed roles are saved). "Edit one role" shows the same keys for a single role with descriptions.

- Each module has its own actions: `view`, `edit`, `approve`, `export`, plus special ones — `employees.salary` (see/set salaries and bank accounts), `payroll.review / approve / pay / cancel`, `projects.map` (draw roads, add sites), `users.roles`. Sensitive actions are marked with a warning icon.
- Granting any action also grants *view*. Changes are effective immediately (server cache reload) and written to the audit log with what was added/removed.
- **Data scope:** *All company data* or *Own projects only* — the latter limits projects, attendance, fuel, expenses, dashboard and reports to projects the user manages or is assigned to (default for Project Manager).
- Create **custom roles** (e.g. `SITE_ENGINEER`), optionally copying another role's permissions; delete them once no user has them.
- Safety rails: Super Admin always has every permission and cannot be restricted; nobody can edit their own role's permissions; only a Super Admin can grant Super Admin or change a Super Admin account. **An Admin can only grant or remove permissions they hold themselves** (enforced by the API with 403, not just by greyed-out boxes), cannot change their own role's data scope, and copying a role only copies keys they hold.
- New permission keys added by a later migration get their defaults once (table `perm_catalog`), so a later "untick" by an admin is never undone at restart.
- Export (Excel/CSV/print) is a separate permission, enforced on the server and audited.

**Maps** use free tiles with no API key: OpenStreetMap (street) and Esri World Imagery (satellite). Place search uses OpenStreetMap Nominatim (Cambodia only, ~1 request/s — fine for a small team). Site coordinates must be inside Cambodia. "Directions" links open Google Maps. The server sends `Referrer-Policy: strict-origin-when-cross-origin` because the OSM tile servers require a referrer. GPS ("my location") works only over HTTPS or on localhost.

**Fonts** are self-hosted (no Google Fonts request): Inter for Latin text, *Khmer OS Battambang* if installed on the device, otherwise the bundled Battambang font; Moul for Khmer headings where used.

## 10b. Leave requests (សុំច្បាប់)

- Types (table `leave_types`): Annual 18 days/year (pro-rata 1.5/month in the joining year), Sick 7 (document expected), Special 7, Maternity 90, Unpaid. Days count Monday–Saturday; a half day (morning/afternoon) is 0.5 and must be a single date.
- Employees request from **My portal** (reason required, start no more than 14 days in the past) and may withdraw a pending request. HR/Admin can file for anyone from **Leave requests**.
- Approval needs `leave.approve` (HR, Admin, Super Admin by default). Nobody decides their own request unless `allow_self_approval` is set; rejecting needs a reason. Approving a full-day request writes `LEAVE` attendance rows linked to the request (refused if the employee was already marked present); cancelling removes them. Closed attendance months cannot be changed.
- Checks: no overlap with another pending/approved request, no crossing a year, balance not exceeded, employee active.
- Payroll **flags** unpaid leave days for manual review; it never deducts them automatically.
- Pages: requests table with approve/reject, a month calendar, and annual-leave balances per employee.

## 10c. Dark mode, logo, QR

- The moon/sun button in the header switches dark mode; the choice is stored in the browser, and the first visit follows the device setting (`public/theme-init.js` runs before React to avoid a white flash). Dark styles are in `src/styles.css` (generated block at the end).
- The company logo is in `public/brand/` (full logo, mark, favicon, app icons, `qr-badge.png`). Every QR code (employee card, payslip verification, site check-in) uses error-correction level H with the logo in the middle, so it still scans.

## 10d. My profile, phone navigation, Khmer rendering

- **My profile** (`/profile`, tap your avatar): every user edits their own Latin name, Khmer name and phone, changes their password, signs out on all devices, and sets a profile photo (choose or take a photo, crop it square, saved as 512×512 JPEG). Photos are stored in Oracle (`user_avatars`, migration `05_profile.sql`) and served through a random token that changes with every upload. Only JPG/PNG/WebP is accepted (checked by file content). Employee records (ID card, salary…) are still changed only by HR.
- **Phone bottom bar**: home, a role-based shortcut, a large QR button in the middle, profile/menu. Toasts appear at the top on phones so they never cover buttons.
- **Khmer text**: subscripts (ជើង) and upper vowels are cut off when text sits in a tight line-height with `overflow:hidden`. In Khmer mode the CSS raises line-heights, removes letter-spacing, lets `truncate` clip sideways only, and enlarges very small sizes (see the "Khmer text" block in `src/styles.css`). Keep this in mind when adding `leading-none` or tiny text.

## 10e. Scan an ID card or driving licence when adding an employee

- **Employees → Add employee → "Scan ID card or driving licence"**. Only two card types: Cambodian national ID and driving licence. Take a photo (opens the back camera on phones) or pick an image, the crop box snaps to card shape (rotate 90° if needed), then the scan runs in the browser (tesseract.js, no API key, nothing leaves the device until you save).
- Engine: `src/lib/cardscan.js` (shared with the Scanner page). It reads the card several times — whole card in Khmer+English, the text area, the same area in black & white, an English-only pass, and on ID cards one more pass of the MRZ limited to `A–Z 0–9 <`. Fields are merged per field: MRZ values whose ICAO check digit matches are marked **MRZ ✓** (99%); the best Khmer reading wins for Khmer name and address; everything else shows a confidence chip.
- Nothing is saved automatically. The review screen lets you untick or correct each field; "use selected" only fills the form. When you press Save, the employee is created, the card photo is attached as a document (`NATIONAL_ID` / `DRIVING_LICENSE`, with number, issue and expiry dates) and an OCR result is stored as **PENDING** for review.
- Accuracy depends on the photo: flat card, good light, no glare, filling the frame. The MRZ (3 lines at the bottom of the ID card) is the most reliable part; the Khmer name on a small or blurry photo may need correcting by hand.

## 10f. Black & yellow dark mode, font, slideshow

- Dark mode uses black surfaces (`#0a0a0a` / `#151515`), bright yellow `#ffc400` and white text, with a yellow brush-stroke accent on banners and stat cards (`public/brand/brush.svg`, `brush-soft.svg`). Generated by the dark block at the end of `src/styles.css`.
- Headings and numbers use **Kantumruy Pro** (`@fontsource-variable/kantumruy-pro`, SIL Open Font License, bundled — no Google Fonts request); body text stays Khmer OS Battambang / Inter.
- `src/components/Slideshow.jsx`: a video-like photo slideshow (slow zoom & pan, crossfade, animated captions, progress bars, swipe, pause on hover, respects "reduce motion"). Used on the dashboard banner, login and equipment page. To show a real video clip, add a slide `{ src: '/media/clip.mp4', video: true }`.

## 10g. Employee ID cards (front & back, print)

- **Employee profile → "Employee ID card"**: a CR80 card (54 × 85.6 mm, portrait). Click the card to turn it over (3D flip). Front: company, photo, Khmer and Latin name, position (EN/KH), employee code, join month, small QR. Back: holder name, large QR "Scan to verify", two rules in English and Khmer, signature line, "if found, return to…" with the company phone.
- **Print A4**: front and back side by side at real size with dashed cut lines (three people per page when printing many). **Card printer**: one face per page at exactly 54 × 85.6 mm for PVC card printers (print double-sided). Colours are fixed print colours and do not change with dark mode.
- **Employees → card view** (third view button) shows every card; **"Print ID cards"** prints the whole filtered list on A4.
- **Card photo**: HR uploads it on the profile ("Card photo"), crops it to the photo frame and it is saved as a 600 × 710 JPEG in Oracle (`employee_photos`, served through a random token that changes on every upload). Without one, the person's own profile photo is used, else initials.
- **QR**: points to `<public address>/verify-card/<token>`. Set **Settings → Company → Public web address** to the address people reach from their phones (otherwise the address of the browser that printed the card is used — `127.0.0.1` works only on that computer). The public page shows only: genuine / no longer active, company, employee code, masked name and position — never salary, phone, ID number, date of birth or address. Each check is logged in `qr_verifications`. Scanning the card inside the app (QR page) with employee access opens the employee directly.

## 10h. Equipment pages

- List: fleet slideshow with live totals (units, % in use, service due), status tiles with share bars, type chips with a photo of each machine type, search (name, plate, operator, project), sort (code, name, service soonest, fuel cost), grid or list view (remembered). Cards show status, operator, project, number plate, hours/km, fuel and repair cost and a coloured next-service bar.
- Detail: large photo header, four key figures, fuel-cost chart, service gauge (hours since last service ÷ interval: green < 70 %, yellow < 90 %, red), specifications, operator and project, and history tables limited to 10 rows with "Show all".

## 10i. Scanning (QR, documents, cards)

- **Guided camera** (`src/components/CameraCapture.jsx`): full-screen live camera with a yellow frame shaped like the document (ID card / licence, receipt, A4), sweeping guide line, torch (when the phone supports it), front/back switch and a shutter sound. The frame area becomes the starting crop, so the document already fills the image before OCR. A live camera needs HTTPS (or localhost); otherwise the button falls back to the phone's own camera app.
- **Document scanner**: step bar (Photo → Read → Check → Saved), document types as picture tiles, drag-and-drop zone, "Camera with guide", plus the phone camera app and file upload.
- **QR scanner**: viewfinder with frame and laser line, torch and camera switch, **Scan from image** (reads a QR from a photo or screenshot — works without HTTPS), a green/red flash with sound and vibration, "What can I scan?" and the last 8 scans on this device (kept only in the browser). Sound can be turned off (`rccms.sound`).
- Every page shows a banner when the internet connection drops and when it comes back.

## 10j. Morning / afternoon attendance QR

- **Attendance → Open attendance QR** (roles with *attendance · edit*: admin, HR, project managers for their own sites): pick the worksite, then set today's **morning** start/end, **afternoon** start/end and a grace period. The dialog pre-fills today's times, else the site's last times, else *Settings → work start / end*.
- The site tablet then shows the rotating QR, which half is open now, live counts per half, how many were late and the latest scans. *Change times* re-opens the dialog.
- Workers scan **once in the morning and once in the afternoon**. The server clock decides the half: from 2 h before the morning start until the morning end = morning; from then until the afternoon end = afternoon; after that scanning is closed. Late = after the half's start + grace (a scan during lunch is on time for the afternoon). A second scan in the same half is refused (database primary key, not only the UI).
- Each scanned half credits its scheduled length to *work hours*; the daily table shows *Morning / Afternoon* chips (amber = late) and *My portal* shows both halves. Rules are unit-tested (`halfFor`, `sessionHours`) and covered by an integration test.
- Old in/out site QR codes (without a session) still work.

## 10k. One colour language

Navy + yellow everywhere: card icons are navy tiles with a yellow icon, every stat card is the same navy card (the icon turns green / red only when the number means good / needs attention), initials avatars use the brand pair, and green / amber / red are kept for status. The equipment list uses 560 px photo copies (`public/equipment/sm/`, ~5× smaller), CSS entrance animations instead of per-card JavaScript animation, skips off-screen card rendering and filters while typing without lag.

## 10l. Phone menu and frosted glass

- On phones the **Menu** button opens a bottom sheet (about ¾ of the screen) with every page as an icon tile, grouped like the sidebar; drag the handle down, tap outside or press Esc to close. The left sidebar is now desktop-only.
- Cards, dialogs, dropdowns, the top bar and the bottom bar are frosted glass (translucent + blur) over slowly drifting brand-colour glows. Falls back to solid panels for *reduce transparency*, stops moving for *reduce motion*, and prints solid.

## 10m. Drivers & vehicles, plate lookup, scan-required employees

Migration `08_drivers.sql`: employees get `is_driver`, `licence_no`, `licence_class`, `licence_expiry`; `vehicle_assignments` gets `holder_role` (PRIMARY / SUBSTITUTE), `status` (ACTIVE / PAUSED / ENDED), `planned_end`, `replaces_id`, `reason`; new system role **DRIVER**.

- **One vehicle, one driver** is enforced by the database: unique function-based indexes allow only one ACTIVE holder per vehicle and one ACTIVE vehicle per driver. The API (`/api/fleet`) also refuses non-drivers, inactive staff, drivers with no or expired licence, and drivers on approved leave.
- **Drivers & vehicles page** (`/drivers`, module *vehicles*): type a plate or machine code to see the vehicle at once, assign a regular driver (taking a held vehicle needs a confirmation), assign a **substitute** until a date with a reason, give it back, or park it. The regular driver is paused, not removed, and gets the vehicle back automatically the day after the cover ends if they can drive; otherwise the vehicle becomes free. Holders who are on leave or whose licence has expired are listed as alerts; approving a leave for a vehicle holder notifies Admin/PM.
- **Vehicle form** no longer sets the driver (the server ignores `driver_id` there); drivers change only through `/api/fleet`, so every change is audited.
- **Plate picker**: fuel, maintenance and expense forms pick the vehicle by plate/code with a photo and info card; fuel fills fuel type and project.
- **Driver portal**: a DRIVER sees *My vehicle* in My Portal and can hand it back, or take one free vehicle by plate.
- **New employees require a scan** of their ID card or driving licence: the form uploads the card first and the server refuses `POST /employees` without `id_document_id` pointing to a fresh (24 h), unlinked NATIONAL_ID / DRIVING_LICENSE document uploaded by the same user. The document is linked in the same transaction. A licence scan pre-fills the driver fields (still editable before saving).

## 10n. Strong passwords, sidebar machines

- **Password policy** (`shared/password.js`, one file used by both the API and the web app): at least 10 characters with a small letter, a capital letter, a number and a symbol; English letters, numbers and symbols only (no spaces, Khmer letters or emoji, so it can always be typed on the login screen); no easy patterns (`aaa`, `1234`, `qwer`); no common words even with letter swaps (`P@ssw0rd`, `admin`, `rccms`…); not the person's own name or e-mail. **The server enforces it** on new users, admin password resets and *Change password* (which also refuses the current password again). The form shows a live checklist, a strength bar and a *Generate* button for a random 14-character password.
- Existing protections still apply: bcrypt (cost 12), login rate limit, account lock after repeated failures, and every password change signs the account out everywhere.
- The demo password `Rccms@2026` does **not** pass the new policy: it still works for the seeded demo accounts, but change every account's password before real use.
- The dashboard *Equipment status* tiles use cut-out machines (`public/machines/*.png`, transparent PNG) on a soft glow in the status colour: bulldozer = available, dump truck = in use, roller = in maintenance. The sidebar no longer has a *Current project* card (projects are on the dashboard and the Projects page).
- **Old tabs after an update:** signing in reloads the page when a newer build is on the server, and an open tab shows a *new version — Reload* bar when you come back to it. Links to records that no longer exist (for example after `db:reset`, which gives every record a new ID) show a friendly *not found* page with a way back instead of a raw error.

## 10o. Document store (per-person, private documents)

- **Menu → HR → Document store** (`/documents`). Every signed-in employee sees *My documents*; HR and managers with *documents · view* also get *Staff documents*: a searchable people list (document count, lock / restricted / expiring markers, staff with no ID on file, documents not linked to anyone) and that person's shelf. The employee profile *Documents* tab uses the same shelf.
- **Three privacy levels, enforced by the API (not by hiding buttons):**
  - **HR & managers** (`STAFF`): the owner plus anyone with *documents · view*.
  - **Restricted** (`RESTRICTED`): the owner plus roles with the new permission *documents · restricted* (Super Admin and HR by default; set it in *Roles*). Use it for contracts, medical or police records.
  - **Private** (`PRIVATE`): **only the owner**, not even Super Admin. Others see a locked card with no title, number, dates or file; search, OCR, the dashboard, reports and the duplicate-file message never reveal it. Only the owner can set or remove *Private*; staff cannot make someone else's document private.
- **Self upload:** employees add their own personal documents (ID, passport, family book, birth certificate, CV, certificates, medical, bank book, police record, driving licence) from *My documents*; they are *Private* by default. Owners may delete only documents they uploaded themselves; documents filed by HR stay (an audit trail).
- **Who opened it:** every view, upload, change, privacy change and delete is written to the audit log. Each card has a *Who opened* list, and *My documents* shows when anyone else opened your files.
- **Encryption at rest:** file contents are encrypted with AES-256-GCM before they reach the database when `DOCS_ENC_KEY` is set in `server/.env` (a 32-byte base64 key; create it with `npm run vault:key`). `npm run vault:encrypt` encrypts files stored before the key existed. The server logs a warning at start-up if the key is missing. **Back the key up offline (separately from database backups): without it encrypted documents cannot be opened. Never put it in frontend code or commit it.**
- File links are short-lived signed URLs tied to the user who asked for them; a link copied to someone else returns 403.
- Database: migration `09_document_vault.sql` (privacy, encryption marker, notes, new document types).

## 10p. Work crews (foreman, members, crew attendance, crew money)

- **Menu → People → Work crews** (`/crews`, permission *crews · view*): each crew has **one foreman (មេការ) who holds it** and its members. A foreman leads only one active crew, and a worker is in only one crew at a time (database unique indexes, not just the form). Removing a member or archiving a crew keeps the history; nothing is deleted.
- **My crew** (`/crew`): appears in the menu for whoever is the foreman of an active crew, whatever their role (the link is by employee, e.g. `borey@rccms.local` in the demo). My portal shows a shortcut; crew members see their crew, the foreman's phone and the crew money they received.
- **Crew attendance:** the foreman scans each member's **employee ID card QR** (the camera stays on, one card after another) or taps *Here* for someone who forgot the card. The server clock decides morning / afternoon and lateness, using the site's attendance session times when the site QR is open today, otherwise the company work hours. Only members of that crew are accepted; a second record in the same half is refused; closed months are refused. Records are marked method `CREW` with who recorded them, and every one is in the audit log.
- **Crew money:** the foreman asks for an amount for the crew, shared **equally** or **by days present** in a period (half days count 0.5). The split is done on the server in whole cents / riel with exact decimals, so the shares always add up to the total; amounts can be adjusted before sending. Then:
  1. an approver (*crews · approve*: Super Admin, Admin, Accountant by default) approves or rejects with a reason. **Whoever asked for the payout and the crew's foreman can never approve it** (the creator rule follows the *allow self-approval* setting; the foreman rule has no exception);
  2. the foreman hands the cash to each person and **scans their card** (or taps) as the receipt. When everyone has received, the payout becomes *Paid*.
  Payouts are never deleted: they end as Paid, Rejected or Cancelled (only a payout still waiting for approval can be cancelled). A member with money still waiting cannot be removed from the crew.
- Database: migration `10_crews.sql` (`crews`, `crew_members`, `crew_payouts`, `crew_payout_lines`, attendance method `CREW`). Crew payouts are cash handed out on site; they are not part of payroll.

## 10q. Site operations (crew board, crew workspace, work orders, notices, safety)

Migration `11_site_ops.sql` adds `crew_diaries`, `work_orders`, `announcements` and `safety_incidents`. It is included in `npm run db:migrate` / `db:reset`.

- **Crew board** (`/crews`, `GET /api/crews/board`): every site, its crews, the foreman and each member, with today's attendance dot and this month's days present/late. Search a name or ID to see the person's crew, foreman and site. A "Not in a crew" list shows site staff without a crew; an option adds office staff.
- **Crew workspace** (`/crew` for the foreman, `/crews/:id` for managers) has these tabs:
  - **Today**: attendance by card scan or tap, and payouts.
  - **Work**: the crew's work orders; the foreman reports progress.
  - **Diary**: a daily site diary with weather, work done, location and issues. Headcount is taken from attendance. The foreman can write today and yesterday; `crews.edit` can write any past day.
  - **Attendance sheet**: a printable monthly grid. Totals count only the days the person was in the crew.
- **Pay chosen members**: a crew payout can include only selected members (`employee_ids` in `/crews/:id/payouts/split`). Anyone who is not in the crew is rejected with 403. The approval rules are unchanged: another person approves.
- **Payout signing sheet** (`/crews/payouts/:pid/print`): APPROVED/PAID payouts print with a signature/thumbprint column and requested/approved/paid-by blocks.
- **Work orders** (`/work-orders`, `/api/work-orders`):
  - Numbered `WO-YYYY-0001`, with priority, due date and progress 0–100.
  - Managers with `workorders.edit` create work orders and close or cancel them.
  - The crew's foreman can set OPEN/IN_PROGRESS/DONE with a note. A finished order cannot be reopened by the foreman.
  - The foreman is notified of a new order; the creator is notified when it is done.
- **Notice board** (`/announcements`, `GET /api/announcements/feed`):
  - Notices have a severity (INFO/IMPORTANT/URGENT), can be pinned, and have publish/expiry dates.
  - A notice can target one project. Then only people on that project see it, plus anyone with `announcements.view`.
  - Shown on the dashboard and on My portal.
- **Site safety** (`/safety`, `/api/safety`):
  - Anyone can report an incident (`POST /report`) and see their own reports.
  - People with `safety.view` see every incident. They investigate it and close it; closing requires the action taken.
  - Closed incidents are locked, except for SUPER_ADMIN.
  - HR and ADMIN are notified of each new incident.
  - The dashboard shows a "days without injury" strip (`GET /stats`).
- **Birthdays & work anniversaries** (`GET /api/dashboard/people-events`): the next 30 days, for `employees.view` only. It shows day and month only; birth year or age is never sent.
- **Reports** (group "Crews & site safety"): crew payouts, crew attendance (month), work orders and safety incidents.
- **New permissions**:
  - `workorders.view/edit` (default: SA/AD/PM/HR view, SA/AD/PM edit)
  - `safety.view/edit/export` (SA/AD/HR/PM; export SA/AD/HR)
  - `announcements.view/edit` (SA/AD/HR)
  - All are editable in Users → Roles.
- **Seed**: 4 work orders, 4 diary days for CRW-001, 3 notices and 3 incidents (one injury 47 days ago, so the strip reads 47 days).

## 11. Security notes

- Every permission is checked on the server (`server/src/lib/permissions.js`, stored in `ROLE_PERMISSIONS`); hiding buttons in the UI is only a convenience. Without `employees.salary` the API removes salary/bank fields from responses and ignores them on update.
- Passwords: bcrypt (12 rounds), 10+ characters with letters and numbers; 5 failed logins lock the account for 15 minutes; login is rate-limited. Changing role/status/password ends existing sessions (`token_version`).
- Money is stored as `NUMBER(14,2)` and calculated with `decimal.js` — never floating point. Database CHECK constraints enforce gross/net and fuel totals.
- Locked/paid payroll, loan repayments and audit logs cannot be modified or deleted (database triggers). Financial records are never hard-deleted; they are rejected or cancelled with a reason.
- Segregation of duties: the creator of an expense, income, overtime or loan cannot approve it, and the payroll approver must differ from the HR and accounting reviewers (configurable exception: Settings → Payroll → "Allow self-approval").
- Private files are never public: they are served only with a bearer token or a 5-minute signed link. Uploads are checked by content (magic bytes) and duplicates are detected by SHA-256.
- Public payslip verification shows only company, payslip number, period, status and a masked name — never amounts.
- Attendance QR codes rotate (default 60 s), can be used once per employee/action, and the server clock decides the time.
- Exchange rates are stored per transaction, so later rate changes never rewrite history.

## 12. Data model (main tables)

```mermaid
erDiagram
  ROLES ||--o{ USERS : has
  ROLES ||--o{ ROLE_PERMISSIONS : grants
  PROJECTS ||--o{ PROJECT_SITES : "work sites"
  EMPLOYEES ||--o| USERS : "login for"
  POSITIONS ||--o{ EMPLOYEES : ""
  EMPLOYEES ||--o{ SALARY_SETTINGS : history
  EMPLOYEES ||--o{ EMPLOYEE_DOCUMENTS : owns
  EMPLOYEE_DOCUMENTS ||--o{ OCR_RESULTS : scanned
  EMPLOYEES ||--o{ ATTENDANCE : ""
  PROJECTS ||--o{ ATTENDANCE : "worked at"
  PROJECTS ||--o{ ATTENDANCE_QR_TOKENS : "site QR"
  EMPLOYEES ||--o{ OVERTIME_RECORDS : ""
  EMPLOYEES ||--o{ EMPLOYEE_LOANS : ""
  EMPLOYEE_LOANS ||--o{ LOAN_REPAYMENTS : ""
  PAYROLL_PERIODS ||--o{ PAYROLLS : lines
  EMPLOYEES ||--o{ PAYROLLS : ""
  PAYROLLS ||--o{ PAYROLL_ITEMS : details
  PAYROLLS ||--o| PAYSLIPS : issues
  PAYROLLS ||--o{ LOAN_REPAYMENTS : deducts
  PROJECTS ||--o{ PROJECT_ASSIGNMENTS : team
  EMPLOYEES ||--o{ PROJECT_ASSIGNMENTS : ""
  PROJECTS ||--o{ PROJECT_PROGRESS : ""
  VEHICLES ||--o{ VEHICLE_ASSIGNMENTS : ""
  VEHICLES ||--o{ FUEL_RECORDS : ""
  VEHICLES ||--o{ MAINTENANCE_RECORDS : ""
  EXPENSE_CATEGORIES ||--o{ EXPENSES : ""
  PROJECTS ||--o{ EXPENSES : ""
  FUEL_RECORDS ||--o| EXPENSES : "linked (source=FUEL)"
  MAINTENANCE_RECORDS ||--o| EXPENSES : "linked (source=MAINTENANCE)"
  PROJECTS ||--o{ INCOME_RECORDS : ""
  USERS ||--o{ AUDIT_LOGS : performs
```

Full DDL: [server/sql/01_schema.sql](server/sql/01_schema.sql) and [server/sql/02_roles_maps.sql](server/sql/02_roles_maps.sql).

## 13. Project layout

```
src/                 React app (pages/, components/, lib/)
public/equipment/    Machine photos (Wikimedia Commons, see CREDITS.md)
server/src/          Express API — routes/, lib/ (money, permissions, crud), auth.js, db.js
server/sql/          Oracle schema
server/scripts/      migrate.js, seed.js
server/test/         unit + integration tests
```

Equipment photos are from Wikimedia Commons under their respective licenses — see [public/equipment/CREDITS.md](public/equipment/CREDITS.md).
