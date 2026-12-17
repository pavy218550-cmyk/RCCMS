# RCCMS — Database design (ការរចនា Database)

> Generated from the live Oracle schema by `npm run db:doc` on 2026-12-16 — 73 tables.
> Legend: **PK** primary key · **FK** foreign key · **UK** unique · 🔒 encrypted column (AES-256-GCM) · ✱ required (NOT NULL)

## 1. Security design (ការការពារទិន្នន័យ)

| Layer | What protects the data |
|---|---|
| Sign-in | bcrypt (cost 12) password hashes, never the password. 5 wrong passwords → account locked 15 min; the owner gets an alert at the 3rd try and at the lock, the Super Admin at the lock (`users.failed_logins`, `locked_until`). 20 tries / 15 min per connection. |
| Sessions | Signed token (JWT, 8 h) bound to the device that signed in (`d` claim = hash of the browser): a copied token is refused and logged (`SESSION_DEVICE_MISMATCH`). Changing the password ends every session (`users.token_version`). New devices are remembered in `user_devices` and the owner is alerted. |
| Permissions | Every API call re-reads the user and checks the role's permissions (`role_permissions`); data scope (own projects / own crew) is applied in SQL. |
| Personal data | 🔒 columns are encrypted field by field (AES-256-GCM, key outside the database). A copy of the database alone does not reveal them. |
| Files | Documents, photos and signatures are stored encrypted (vault) as BLOBs, never as public files. |
| Audit | `audit_logs` records every change, sign-in and failed sign-in. A trigger makes it append-only. |
| Nothing is lost | Every delete is copied into `recycle_bin` first. A trigger stops anyone (even in SQL) from deleting or changing those copies. Only the Super Admin restores. |
| Money rules | Triggers: payroll rows cannot be deleted after DRAFT nor changed when locked; loan repayments cannot be deleted. |
| Documents | Letters and statements carry a verification number + code (`doc_verifications`, only a hash is searched). |

## 2. Modules

1. [Users, roles & security — អ្នកប្រើ តួនាទី និងសុវត្ថិភាព](#21-users-roles--security) (14 tables)
2. [Employees & HR — បុគ្គលិក និងធនធានមនុស្ស](#22-employees--hr) (13 tables)
3. [Attendance & payroll — វត្តមាន និងប្រាក់ខែ](#23-attendance--payroll) (14 tables)
4. [Crews & site work — ក្រុមការងារ និងការដ្ឋាន](#24-crews--site-work) (12 tables)
5. [Machines & finance — គ្រឿងចក្រ និងហិរញ្ញវត្ថុ](#25-machines--finance) (8 tables)
6. [Other — ផ្សេងៗ](#26-other) (12 tables)

### 2.1 Users, roles & security — អ្នកប្រើ តួនាទី និងសុវត្ថិភាព

```mermaid
erDiagram
  users {
    varchar2 id PK
    varchar2 email UK
    varchar2 google_sub UK
    varchar2 role_code FK
    varchar2 employee_id FK
    varchar2 status
  }
  roles {
    varchar2 code PK
    nvarchar2 name_en
  }
  role_permissions {
    varchar2 role_code PK,FK
    varchar2 perm_key PK
  }
  perm_catalog {
    varchar2 perm_key PK
  }
  user_avatars {
    varchar2 user_id PK,FK
    varchar2 token UK
  }
  user_devices {
    varchar2 user_id PK,FK
    varchar2 device_hash PK
  }
  audit_logs {
    varchar2 id PK
  }
  notifications {
    varchar2 id PK
    varchar2 user_id FK
  }
  recycle_bin {
    varchar2 id PK
    varchar2 status
  }
  doc_verifications {
    varchar2 id PK
    varchar2 doc_no UK
    varchar2 code_hash UK
    varchar2 code
    varchar2 status
  }
  telegram_links {
    varchar2 employee_id PK,FK
    varchar2 chat_id UK
  }
  telegram_link_codes {
    varchar2 code_hash PK
    varchar2 employee_id FK
  }
  company_settings {
    varchar2 setting_key PK
  }
  exchange_rates {
    varchar2 id PK
    varchar2 set_by FK
  }
  roles ||--o{ users : "role_code"
  users ||--o{ exchange_rates : "set_by (optional)"
  roles ||--o{ role_permissions : "role_code"
  users ||--o{ user_avatars : "user_id"
  users ||--o{ user_devices : "user_id"
  users ||--o{ notifications : "user_id (optional)"
```

*Links to other modules:* `users.employee_id` → `employees` · `telegram_links.employee_id` → `employees` · `telegram_link_codes.employee_id` → `employees`

#### `users`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| email | varchar2(160) | UK | ✱ |
| full_name | nvarchar2(160) |  | ✱ |
| password_hash | varchar2(100) |  |  |
| google_sub | varchar2(64) | UK |  |
| role_code | varchar2(30) | FK → `roles` | ✱ |
| employee_id | varchar2(32) | FK → `employees` |  |
| status | varchar2(10) |  | ✱ |
| failed_logins | number(3) |  | ✱ |
| locked_until | timestamp tz |  |  |
| token_version | number(6) |  | ✱ |
| language | varchar2(2) |  |  |
| last_login_at | timestamp tz |  |  |
| created_at | timestamp tz |  | ✱ |
| phone | varchar2(30) |  |  |
| name_km | nvarchar2(120) |  |  |
| must_change_password | char(1) |  | ✱ |
| session_id | varchar2(32) |  |  |
| login_photo | char(1) |  | ✱ |
| login_photo_required | char(1) |  | ✱ |
| login_photo_mode | varchar2(10) |  | ✱ |

#### `roles`

| Column | Type | Key | Notes |
|---|---|---|---|
| code | varchar2(30) | PK | ✱ |
| name_en | nvarchar2(60) |  | ✱ |
| name_km | nvarchar2(120) |  | ✱ |
| sort_order | number(3) |  |  |
| description_en | nvarchar2(300) |  |  |
| description_km | nvarchar2(600) |  |  |
| data_scope | varchar2(20) |  | ✱ |
| color | varchar2(9) |  |  |
| is_system | char(1) |  | ✱ |
| perms_initialized | char(1) |  | ✱ |
| created_at | timestamp tz |  |  |

#### `role_permissions`

| Column | Type | Key | Notes |
|---|---|---|---|
| role_code | varchar2(30) | PK FK → `roles` | ✱ deleted with parent |
| perm_key | varchar2(60) | PK | ✱ |

#### `perm_catalog`

| Column | Type | Key | Notes |
|---|---|---|---|
| perm_key | varchar2(60) | PK | ✱ |
| added_at | timestamp tz |  | ✱ |

#### `user_avatars`

| Column | Type | Key | Notes |
|---|---|---|---|
| user_id | varchar2(36) | PK FK → `users` | ✱ deleted with parent |
| token | varchar2(64) | UK | ✱ |
| mime_type | varchar2(40) |  | ✱ |
| content | blob |  | ✱ |
| updated_at | timestamp tz |  | ✱ |

#### `user_devices`

| Column | Type | Key | Notes |
|---|---|---|---|
| user_id | varchar2(32) | PK FK → `users` | ✱ deleted with parent |
| device_hash | varchar2(64) | PK | ✱ |
| label | varchar2(80) |  |  |
| first_ip | varchar2(45) |  |  |
| last_ip | varchar2(45) |  |  |
| first_seen | timestamp tz |  | ✱ |
| last_seen | timestamp tz |  | ✱ |
| sign_ins | number(8) |  | ✱ |

#### `audit_logs`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| user_id | varchar2(32) |  |  |
| user_email | varchar2(160) |  |  |
| action | varchar2(40) |  | ✱ |
| table_name | varchar2(40) |  |  |
| record_id | varchar2(64) |  |  |
| old_values | clob |  |  |
| new_values | clob |  |  |
| ip_address | varchar2(60) |  |  |
| user_agent | varchar2(300) |  |  |
| created_at | timestamp tz |  | ✱ |

#### `notifications`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| user_id | varchar2(32) | FK → `users` | deleted with parent |
| role_code | varchar2(30) |  |  |
| title | nvarchar2(200) |  | ✱ |
| message | nvarchar2(1000) |  |  |
| link | varchar2(200) |  |  |
| severity | varchar2(10) |  |  |
| is_read | char(1) |  |  |
| created_at | timestamp tz |  | ✱ |

#### `recycle_bin`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| table_name | varchar2(60) |  | ✱ |
| record_id | varchar2(64) |  |  |
| label | nvarchar2(300) |  | ✱ |
| snapshot | clob |  | ✱ |
| bytes | number(12) |  | ✱ |
| deleted_by | varchar2(32) |  |  |
| deleted_at | timestamp tz |  | ✱ |
| delete_reason | nvarchar2(500) |  |  |
| status | varchar2(10) |  | ✱ |
| requested_by | varchar2(32) |  |  |
| requested_at | timestamp tz |  |  |
| request_reason | nvarchar2(500) |  |  |
| decided_by | varchar2(32) |  |  |
| decided_at | timestamp tz |  |  |
| decision_note | nvarchar2(500) |  |  |

#### `doc_verifications`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| doc_kind | varchar2(20) |  | ✱ |
| doc_no | varchar2(40) | UK | ✱ |
| code_hash | varchar2(64) | UK | ✱ |
| code | varchar2(200) |  | ✱ |
| ref_id | varchar2(32) |  |  |
| facts | clob |  | ✱ |
| status | varchar2(10) |  | ✱ |
| issued_by | varchar2(32) |  |  |
| issued_at | timestamp tz |  | ✱ |
| expires_at | timestamp tz |  | ✱ |
| checks | number(8) |  | ✱ |

#### `telegram_links`

| Column | Type | Key | Notes |
|---|---|---|---|
| employee_id | varchar2(32) | PK FK → `employees` | ✱ |
| chat_id | varchar2(30) | UK | ✱ |
| tg_username | varchar2(80) |  |  |
| linked_at | timestamp tz |  | ✱ |

#### `telegram_link_codes`

| Column | Type | Key | Notes |
|---|---|---|---|
| code_hash | varchar2(64) | PK | ✱ |
| employee_id | varchar2(32) | FK → `employees` | ✱ deleted with parent |
| expires_at | timestamp tz |  | ✱ |
| used_at | timestamp tz |  |  |

#### `company_settings`

| Column | Type | Key | Notes |
|---|---|---|---|
| setting_key | varchar2(60) | PK | ✱ |
| setting_value | nvarchar2(2000) |  |  |
| updated_by | varchar2(32) |  |  |
| updated_at | timestamp tz |  |  |

#### `exchange_rates`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| rate_date | date |  | ✱ |
| usd_to_khr | number(10,2) |  | ✱ |
| source | varchar2(60) |  |  |
| set_by | varchar2(32) | FK → `users` |  |
| created_at | timestamp tz |  | ✱ |

### 2.2 Employees & HR — បុគ្គលិក និងធនធានមនុស្ស

```mermaid
erDiagram
  employees {
    varchar2 id PK
    varchar2 emp_code UK
    nvarchar2 name_en
    varchar2 email
    varchar2 position_id FK
    varchar2 status
    varchar2 qr_token UK
  }
  positions {
    varchar2 id PK
    varchar2 name_en UK
  }
  employee_skills {
    varchar2 employee_id PK,FK
    varchar2 skill_code PK
  }
  employee_photos {
    varchar2 employee_id PK,FK
    varchar2 token UK
  }
  employee_signatures {
    varchar2 id PK
    varchar2 employee_id FK,UK
    varchar2 party UK
  }
  employee_documents {
    varchar2 id PK
    varchar2 employee_id FK
    varchar2 sha256 UK
  }
  ocr_results {
    varchar2 id PK
    varchar2 document_id FK
    varchar2 status
  }
  salary_settings {
    varchar2 id PK
    varchar2 employee_id FK
    varchar2 created_by FK
  }
  job_applications {
    varchar2 id PK
    varchar2 app_no UK
    varchar2 name_en
    varchar2 status
    varchar2 employee_id FK
  }
  job_application_files {
    varchar2 id PK
    varchar2 application_id FK,UK
    varchar2 kind UK
  }
  job_application_events {
    varchar2 id PK
    varchar2 application_id FK
    varchar2 status
  }
  leave_types {
    varchar2 code PK
    varchar2 name_en
  }
  leave_requests {
    varchar2 id PK
    varchar2 leave_no UK
    varchar2 employee_id FK
    varchar2 leave_type FK
    varchar2 status
  }
  positions ||--o{ employees : "position_id (optional)"
  employees ||--o{ salary_settings : "employee_id"
  employees ||--o{ employee_documents : "employee_id (optional)"
  employee_documents ||--o{ ocr_results : "document_id"
  employees ||--o{ leave_requests : "employee_id"
  leave_types ||--o{ leave_requests : "leave_type"
  employees ||--o{ employee_photos : "employee_id"
  employees ||--o{ job_applications : "employee_id (optional)"
  job_applications ||--o{ job_application_files : "application_id"
  employees ||--o{ employee_signatures : "employee_id"
  job_applications ||--o{ job_application_events : "application_id"
  employees ||--o{ employee_skills : "employee_id"
```

*Links to other modules:* `salary_settings.created_by` → `users`

#### `employees`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| emp_code | varchar2(20) | UK | ✱ |
| name_km | nvarchar2(200) |  | ✱ |
| name_en | nvarchar2(120) |  | ✱ |
| gender | varchar2(10) |  |  |
| dob | date |  |  |
| phone | varchar2(30) |  |  |
| email | varchar2(160) |  |  |
| address | nvarchar2(2000) |  | 🔒 encrypted |
| emergency_contact | nvarchar2(2000) |  | 🔒 encrypted |
| national_id | varchar2(300) |  | 🔒 encrypted |
| position_id | varchar2(32) | FK → `positions` |  |
| department | nvarchar2(60) |  |  |
| join_date | date |  | ✱ |
| status | varchar2(20) |  | ✱ |
| basic_salary | number(14,2) |  | ✱ |
| allowance | number(14,2) |  | ✱ |
| salary_currency | varchar2(3) |  | ✱ |
| bank_account | varchar2(300) |  | 🔒 encrypted |
| photo_url | varchar2(400) |  |  |
| notes | nvarchar2(1000) |  |  |
| qr_token | varchar2(64) | UK | ✱ |
| created_at | timestamp tz |  | ✱ |
| updated_at | timestamp tz |  |  |
| is_driver | char(1) |  | ✱ |
| licence_no | varchar2(300) |  | 🔒 encrypted |
| licence_class | varchar2(20) |  |  |
| licence_expiry | date |  |  |
| skin_tone | varchar2(7) |  |  |
| bakong_id | varchar2(300) |  | 🔒 encrypted |
| reg_letter_no | varchar2(30) |  |  |

#### `positions`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| name_en | varchar2(100) | UK | ✱ |
| name_km | nvarchar2(200) |  |  |
| department | nvarchar2(60) |  | ✱ |
| skill_code | varchar2(20) |  |  |

#### `employee_skills`

| Column | Type | Key | Notes |
|---|---|---|---|
| employee_id | varchar2(32) | PK FK → `employees` | ✱ deleted with parent |
| skill_code | varchar2(30) | PK | ✱ |
| added_at | timestamp tz |  | ✱ |

#### `employee_photos`

| Column | Type | Key | Notes |
|---|---|---|---|
| employee_id | varchar2(32) | PK FK → `employees` | ✱ deleted with parent |
| token | varchar2(64) | UK | ✱ |
| mime_type | varchar2(40) |  | ✱ |
| content | blob |  | ✱ |
| updated_by | varchar2(36) |  |  |
| updated_at | timestamp tz |  | ✱ |

#### `employee_signatures`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| employee_id | varchar2(32) | FK → `employees` UK | ✱ |
| party | varchar2(10) | UK | ✱ |
| signer_name | nvarchar2(160) |  | ✱ |
| signer_title | nvarchar2(120) |  |  |
| signer_user_id | varchar2(32) |  |  |
| image | blob |  | ✱ |
| image_sha256 | varchar2(64) |  | ✱ |
| content_sha256 | varchar2(64) |  | ✱ |
| signed_at | timestamp tz |  | ✱ |
| ip_address | varchar2(60) |  |  |
| user_agent | varchar2(300) |  |  |

#### `employee_documents`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| employee_id | varchar2(32) | FK → `employees` |  |
| doc_type | varchar2(30) |  | ✱ |
| title | nvarchar2(200) |  |  |
| doc_number | varchar2(300) |  | 🔒 encrypted |
| issue_date | date |  |  |
| expiry_date | date |  |  |
| file_name | nvarchar2(200) |  |  |
| mime_type | varchar2(80) |  |  |
| file_size | number(12) |  |  |
| content | blob |  |  |
| sha256 | varchar2(64) | UK |  |
| uploaded_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |
| privacy | varchar2(12) |  | ✱ |
| enc_alg | varchar2(20) |  |  |
| notes | nvarchar2(500) |  |  |
| updated_at | timestamp tz |  |  |

#### `ocr_results`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| document_id | varchar2(32) | FK → `employee_documents` | ✱ |
| doc_type | varchar2(30) |  | ✱ |
| provider | nvarchar2(40) |  | ✱ |
| fields_json | clob |  |  |
| confidence | number(5,2) |  |  |
| status | varchar2(12) |  | ✱ |
| verified_by | varchar2(32) |  |  |
| verified_at | timestamp tz |  |  |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |
| raw_text | nclob |  |  |

#### `salary_settings`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| employee_id | varchar2(32) | FK → `employees` | ✱ |
| basic_salary | number(14,2) |  | ✱ |
| allowance | number(14,2) |  | ✱ |
| currency | varchar2(3) |  | ✱ |
| effective_from | date |  | ✱ |
| reason | nvarchar2(300) |  |  |
| created_by | varchar2(32) | FK → `users` |  |
| created_at | timestamp tz |  | ✱ |

#### `job_applications`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| app_no | varchar2(20) | UK | ✱ |
| source | varchar2(10) |  | ✱ |
| full_name | nvarchar2(200) |  | ✱ |
| name_en | varchar2(120) |  |  |
| gender | varchar2(10) |  |  |
| dob | date |  |  |
| phone | varchar2(30) |  | ✱ |
| address | nvarchar2(2000) |  | 🔒 encrypted |
| skills | varchar2(400) |  |  |
| experience_years | number(3) |  |  |
| id_doc_type | varchar2(20) |  |  |
| id_number | varchar2(300) |  | 🔒 encrypted |
| licence_class | varchar2(20) |  |  |
| licence_expiry | date |  |  |
| note | nvarchar2(1000) |  |  |
| telegram_chat_id | varchar2(30) |  |  |
| telegram_user | varchar2(80) |  |  |
| status | varchar2(12) |  | ✱ |
| decided_by | varchar2(32) |  |  |
| decided_at | timestamp tz |  |  |
| decision_note | nvarchar2(500) |  |  |
| employee_id | varchar2(32) | FK → `employees` |  |
| ip_address | varchar2(60) |  |  |
| created_at | timestamp tz |  | ✱ |
| track_hash | varchar2(64) |  |  |
| user_id | varchar2(32) |  |  |
| bakong_id | varchar2(400) |  | 🔒 encrypted |

#### `job_application_files`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| application_id | varchar2(32) | FK → `job_applications` UK | ✱ deleted with parent |
| kind | varchar2(12) | UK | ✱ |
| mime_type | varchar2(40) |  | ✱ |
| content | blob |  | ✱ |
| enc_alg | varchar2(20) |  |  |
| created_at | timestamp tz |  | ✱ |

#### `job_application_events`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| application_id | varchar2(32) | FK → `job_applications` | ✱ deleted with parent |
| status | varchar2(12) |  | ✱ |
| note | nvarchar2(500) |  |  |
| created_at | timestamp tz |  | ✱ |

#### `leave_types`

| Column | Type | Key | Notes |
|---|---|---|---|
| code | varchar2(20) | PK | ✱ |
| name_en | varchar2(80) |  | ✱ |
| name_km | nvarchar2(80) |  | ✱ |
| days_per_year | number(5,1) |  |  |
| paid | char(1) |  | ✱ |
| needs_document | char(1) |  | ✱ |
| color | varchar2(7) |  | ✱ |
| active | char(1) |  | ✱ |
| sort_order | number(3) |  | ✱ |

#### `leave_requests`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| leave_no | varchar2(20) | UK | ✱ |
| employee_id | varchar2(32) | FK → `employees` | ✱ |
| leave_type | varchar2(20) | FK → `leave_types` | ✱ |
| start_date | date |  | ✱ |
| end_date | date |  | ✱ |
| half_day | varchar2(2) |  | ✱ |
| days | number(5,1) |  | ✱ |
| reason | nvarchar2(500) |  |  |
| contact_phone | varchar2(30) |  |  |
| status | varchar2(10) |  | ✱ |
| decision_note | nvarchar2(500) |  |  |
| decided_by | varchar2(32) |  |  |
| decided_at | timestamp tz |  |  |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |

### 2.3 Attendance & payroll — វត្តមាន និងប្រាក់ខែ

```mermaid
erDiagram
  attendance {
    varchar2 id PK
    varchar2 employee_id FK,UK
    date work_date UK
    varchar2 project_id FK
    varchar2 status
    varchar2 leave_id FK
  }
  attendance_periods {
    varchar2 period_month PK
  }
  attendance_sessions {
    varchar2 id PK
    varchar2 project_id FK,UK
    date work_date UK
  }
  attendance_half_scans {
    varchar2 employee_id PK,FK
    date work_date PK
    varchar2 half PK
    varchar2 session_id FK
    varchar2 token_id FK
  }
  attendance_qr_tokens {
    varchar2 id PK
    varchar2 project_id FK
    varchar2 token_hash UK
    varchar2 session_id FK
  }
  attendance_qr_uses {
    varchar2 token_id PK,FK
    varchar2 employee_id PK,FK
    varchar2 action PK
  }
  overtime_records {
    varchar2 id PK
    varchar2 employee_id FK
    varchar2 project_id FK
    number amount
    varchar2 status
    varchar2 payroll_id FK
  }
  payroll_periods {
    varchar2 id PK
    varchar2 status
  }
  payrolls {
    varchar2 id PK
    varchar2 period_id FK,UK
    varchar2 employee_id FK,UK
  }
  payroll_items {
    varchar2 id PK
    varchar2 payroll_id FK
    number amount
  }
  payslips {
    varchar2 id PK
    varchar2 payroll_id FK,UK
    varchar2 payslip_no UK
    varchar2 verify_token UK
  }
  qr_verifications {
    varchar2 id PK
  }
  employee_loans {
    varchar2 id PK
    varchar2 loan_no UK
    varchar2 employee_id FK
    varchar2 status
  }
  loan_repayments {
    varchar2 id PK
    varchar2 loan_id FK,UK
    varchar2 payroll_id FK,UK
    number amount
  }
  payrolls ||--o{ overtime_records : "payroll_id (optional)"
  employee_loans ||--o{ loan_repayments : "loan_id"
  payrolls ||--o{ loan_repayments : "payroll_id (optional)"
  attendance_sessions ||--o{ attendance_half_scans : "session_id"
  attendance_qr_tokens ||--o{ attendance_half_scans : "token_id"
  attendance_qr_tokens ||--o{ attendance_qr_uses : "token_id"
  payroll_periods ||--o{ payrolls : "period_id"
  payrolls ||--o{ payroll_items : "payroll_id"
  payrolls ||--o{ payslips : "payroll_id"
  attendance_sessions ||--o{ attendance_qr_tokens : "session_id (optional)"
```

*Links to other modules:* `overtime_records.employee_id` → `employees` · `overtime_records.project_id` → `projects` · `employee_loans.employee_id` → `employees` · `attendance.employee_id` → `employees` · `attendance.project_id` → `projects` · `attendance.leave_id` → `leave_requests` · `attendance_sessions.project_id` → `projects` · `attendance_half_scans.employee_id` → `employees` · `attendance_qr_tokens.project_id` → `projects` · `attendance_qr_uses.employee_id` → `employees` · `payrolls.employee_id` → `employees`

#### `attendance`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| employee_id | varchar2(32) | FK → `employees` UK | ✱ |
| work_date | date | UK | ✱ |
| project_id | varchar2(32) | FK → `projects` |  |
| status | varchar2(10) |  | ✱ |
| check_in | timestamp tz |  |  |
| check_out | timestamp tz |  |  |
| work_hours | number(5,2) |  |  |
| is_late | char(1) |  |  |
| is_early_leave | char(1) |  |  |
| method | varchar2(10) |  | ✱ |
| notes | nvarchar2(500) |  |  |
| recorded_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |
| updated_at | timestamp tz |  |  |
| leave_id | varchar2(32) | FK → `leave_requests` |  |
| am_in | timestamp tz |  |  |
| pm_in | timestamp tz |  |  |
| am_late | char(1) |  |  |
| pm_late | char(1) |  |  |

#### `attendance_periods`

| Column | Type | Key | Notes |
|---|---|---|---|
| period_month | varchar2(7) | PK | ✱ |
| closed_by | varchar2(32) |  |  |
| closed_at | timestamp tz |  |  |

#### `attendance_sessions`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| project_id | varchar2(32) | FK → `projects` UK | ✱ |
| work_date | date | UK | ✱ |
| am_start | varchar2(5) |  | ✱ |
| am_end | varchar2(5) |  | ✱ |
| pm_start | varchar2(5) |  | ✱ |
| pm_end | varchar2(5) |  | ✱ |
| grace_minutes | number(3) |  | ✱ |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |
| updated_by | varchar2(32) |  |  |
| updated_at | timestamp tz |  |  |

#### `attendance_half_scans`

| Column | Type | Key | Notes |
|---|---|---|---|
| employee_id | varchar2(32) | PK FK → `employees` | ✱ |
| work_date | date | PK | ✱ |
| half | varchar2(2) | PK | ✱ |
| session_id | varchar2(32) | FK → `attendance_sessions` | ✱ |
| token_id | varchar2(32) | FK → `attendance_qr_tokens` | ✱ |
| scanned_at | timestamp tz |  | ✱ |
| is_late | char(1) |  | ✱ |
| ip_address | varchar2(60) |  |  |
| latitude | number(9,6) |  |  |
| longitude | number(9,6) |  |  |
| accuracy_m | number(8,1) |  |  |
| distance_m | number(10,1) |  |  |

#### `attendance_qr_tokens`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| project_id | varchar2(32) | FK → `projects` | ✱ |
| token_hash | varchar2(64) | UK | ✱ |
| expires_at | timestamp tz |  | ✱ |
| revoked | char(1) |  |  |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |
| session_id | varchar2(32) | FK → `attendance_sessions` |  |

#### `attendance_qr_uses`

| Column | Type | Key | Notes |
|---|---|---|---|
| token_id | varchar2(32) | PK FK → `attendance_qr_tokens` | ✱ |
| employee_id | varchar2(32) | PK FK → `employees` | ✱ |
| action | varchar2(10) | PK | ✱ |
| used_at | timestamp tz |  | ✱ |
| ip_address | varchar2(60) |  |  |
| latitude | number(9,6) |  |  |
| longitude | number(9,6) |  |  |
| accuracy_m | number(8,1) |  |  |
| distance_m | number(10,1) |  |  |

#### `overtime_records`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| employee_id | varchar2(32) | FK → `employees` | ✱ |
| project_id | varchar2(32) | FK → `projects` |  |
| work_date | date |  | ✱ |
| start_time | varchar2(5) |  | ✱ |
| end_time | varchar2(5) |  | ✱ |
| hours | number(5,2) |  | ✱ |
| hourly_rate | number(12,4) |  | ✱ |
| multiplier | number(4,2) |  | ✱ |
| amount | number(14,2) |  | ✱ |
| currency | varchar2(3) |  | ✱ |
| reason | nvarchar2(500) |  |  |
| status | varchar2(10) |  | ✱ |
| approved_by | varchar2(32) |  |  |
| approved_at | timestamp tz |  |  |
| payroll_id | varchar2(32) | FK → `payrolls` |  |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |

#### `payroll_periods`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| period_month | varchar2(7) |  | ✱ |
| status | varchar2(10) |  | ✱ |
| exchange_rate | number(10,2) |  | ✱ |
| hr_reviewed_by | varchar2(32) |  |  |
| hr_reviewed_at | timestamp tz |  |  |
| acct_reviewed_by | varchar2(32) |  |  |
| acct_reviewed_at | timestamp tz |  |  |
| approved_by | varchar2(32) |  |  |
| approved_at | timestamp tz |  |  |
| locked_by | varchar2(32) |  |  |
| locked_at | timestamp tz |  |  |
| paid_at | timestamp tz |  |  |
| cancelled_by | varchar2(32) |  |  |
| cancel_reason | nvarchar2(500) |  |  |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |

#### `payrolls`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| period_id | varchar2(32) | FK → `payroll_periods` UK | ✱ |
| employee_id | varchar2(32) | FK → `employees` UK | ✱ |
| position_name | nvarchar2(120) |  |  |
| currency | varchar2(3) |  | ✱ |
| days_present | number(4,1) |  |  |
| days_absent | number(4,1) |  |  |
| basic_salary | number(14,2) |  | ✱ |
| overtime_hours | number(7,2) |  | ✱ |
| overtime_amount | number(14,2) |  | ✱ |
| allowances | number(14,2) |  | ✱ |
| bonuses | number(14,2) |  | ✱ |
| other_income | number(14,2) |  | ✱ |
| loan_deduction | number(14,2) |  | ✱ |
| other_deductions | number(14,2) |  | ✱ |
| gross_salary | number(14,2) |  | ✱ |
| net_salary | number(14,2) |  | ✱ |
| flagged | char(1) |  |  |
| flag_reason | nvarchar2(300) |  |  |
| payment_status | varchar2(10) |  | ✱ |
| payment_date | date |  |  |
| payment_method | varchar2(20) |  |  |
| payment_currency | varchar2(3) |  |  |
| created_at | timestamp tz |  | ✱ |
| khqr_md5 | varchar2(32) |  |  |
| khqr_issued | timestamp tz |  |  |
| payment_ref | varchar2(64) |  |  |
| paid_by | varchar2(32) |  |  |
| paid_at | timestamp tz |  |  |

#### `payroll_items`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| payroll_id | varchar2(32) | FK → `payrolls` | ✱ deleted with parent |
| item_type | varchar2(10) |  | ✱ |
| item_code | varchar2(30) |  | ✱ |
| description | nvarchar2(300) |  |  |
| amount | number(14,2) |  | ✱ |
| ref_table | varchar2(40) |  |  |
| ref_id | varchar2(32) |  |  |

#### `payslips`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| payroll_id | varchar2(32) | FK → `payrolls` UK | ✱ |
| payslip_no | varchar2(30) | UK | ✱ |
| verify_token | varchar2(64) | UK | ✱ |
| issued_at | timestamp tz |  | ✱ |

#### `qr_verifications`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| qr_kind | varchar2(20) |  | ✱ |
| token_hint | varchar2(12) |  |  |
| result | varchar2(20) |  | ✱ |
| ip_address | varchar2(60) |  |  |
| created_at | timestamp tz |  | ✱ |

#### `employee_loans`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| loan_no | varchar2(20) | UK | ✱ |
| employee_id | varchar2(32) | FK → `employees` | ✱ |
| loan_date | date |  | ✱ |
| principal | number(14,2) |  | ✱ |
| currency | varchar2(3) |  | ✱ |
| monthly_deduction | number(14,2) |  | ✱ |
| repaid_amount | number(14,2) |  | ✱ |
| reason | nvarchar2(500) |  |  |
| status | varchar2(12) |  | ✱ |
| approved_by | varchar2(32) |  |  |
| approved_at | timestamp tz |  |  |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |

#### `loan_repayments`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| loan_id | varchar2(32) | FK → `employee_loans` UK | ✱ |
| payroll_id | varchar2(32) | FK → `payrolls` UK |  |
| amount | number(14,2) |  | ✱ |
| repay_date | date |  | ✱ |
| method | varchar2(10) |  | ✱ |
| note | nvarchar2(300) |  |  |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |

### 2.4 Crews & site work — ក្រុមការងារ និងការដ្ឋាន

```mermaid
erDiagram
  crews {
    varchar2 id PK
    varchar2 code UK
    nvarchar2 name
    varchar2 project_id FK
    varchar2 foreman_id FK
    varchar2 status
  }
  crew_members {
    varchar2 id PK
    varchar2 crew_id FK
    varchar2 employee_id FK
  }
  crew_payouts {
    varchar2 id PK
    varchar2 pay_no UK
    varchar2 crew_id FK
    varchar2 foreman_id FK
    number total_amount
    varchar2 status
  }
  crew_payout_lines {
    varchar2 id PK
    varchar2 payout_id FK,UK
    varchar2 employee_id FK,UK
    number amount
  }
  crew_diaries {
    varchar2 id PK
    varchar2 crew_id FK,UK
    date work_date UK
  }
  work_orders {
    varchar2 id PK
    varchar2 wo_no UK
    varchar2 crew_id FK
    varchar2 project_id FK
    varchar2 status
  }
  safety_incidents {
    varchar2 id PK
    varchar2 inc_no UK
    varchar2 project_id FK
    varchar2 crew_id FK
    varchar2 status
  }
  announcements {
    varchar2 id PK
    varchar2 project_id FK
    varchar2 status
  }
  projects {
    varchar2 id PK
    varchar2 code UK
    nvarchar2 name
    varchar2 manager_id FK
    varchar2 status
    varchar2 customer_id FK
  }
  project_sites {
    varchar2 id PK
    varchar2 project_id FK
    nvarchar2 name
    varchar2 status
    varchar2 responsible_id FK
  }
  project_assignments {
    varchar2 id PK
    varchar2 project_id FK
    varchar2 employee_id FK
  }
  project_progress {
    varchar2 id PK
    varchar2 project_id FK
  }
  projects ||--o{ project_assignments : "project_id"
  projects ||--o{ project_progress : "project_id"
  projects ||--o{ project_sites : "project_id"
  projects ||--o{ crews : "project_id (optional)"
  crews ||--o{ crew_members : "crew_id"
  crews ||--o{ crew_payouts : "crew_id"
  crew_payouts ||--o{ crew_payout_lines : "payout_id"
  crews ||--o{ crew_diaries : "crew_id"
  crews ||--o{ work_orders : "crew_id"
  projects ||--o{ work_orders : "project_id (optional)"
  projects ||--o{ announcements : "project_id (optional)"
  projects ||--o{ safety_incidents : "project_id (optional)"
  crews ||--o{ safety_incidents : "crew_id (optional)"
```

*Links to other modules:* `projects.manager_id` → `employees` · `project_assignments.employee_id` → `employees` · `projects.customer_id` → `customers` · `project_sites.responsible_id` → `employees` · `crews.foreman_id` → `employees` · `crew_members.employee_id` → `employees` · `crew_payouts.foreman_id` → `employees` · `crew_payout_lines.employee_id` → `employees`

#### `crews`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| code | varchar2(20) | UK | ✱ |
| name | nvarchar2(120) |  | ✱ |
| project_id | varchar2(32) | FK → `projects` |  |
| foreman_id | varchar2(32) | FK → `employees` | ✱ |
| status | varchar2(10) |  | ✱ |
| notes | nvarchar2(500) |  |  |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |
| updated_at | timestamp tz |  |  |

#### `crew_members`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| crew_id | varchar2(32) | FK → `crews` | ✱ |
| employee_id | varchar2(32) | FK → `employees` | ✱ |
| joined_on | date |  | ✱ |
| left_on | date |  |  |
| added_by | varchar2(32) |  |  |
| removed_by | varchar2(32) |  |  |

#### `crew_payouts`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| pay_no | varchar2(20) | UK | ✱ |
| crew_id | varchar2(32) | FK → `crews` | ✱ |
| foreman_id | varchar2(32) | FK → `employees` | ✱ |
| purpose | nvarchar2(300) |  | ✱ |
| period_from | date |  |  |
| period_to | date |  |  |
| currency | varchar2(3) |  | ✱ |
| total_amount | number(14,2) |  | ✱ |
| status | varchar2(12) |  | ✱ |
| created_by | varchar2(32) |  | ✱ |
| created_at | timestamp tz |  | ✱ |
| decided_by | varchar2(32) |  |  |
| decided_at | timestamp tz |  |  |
| decision_note | nvarchar2(300) |  |  |
| paid_at | timestamp tz |  |  |

#### `crew_payout_lines`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| payout_id | varchar2(32) | FK → `crew_payouts` UK | ✱ |
| employee_id | varchar2(32) | FK → `employees` UK | ✱ |
| days_present | number(4,1) |  |  |
| amount | number(14,2) |  | ✱ |
| handed_at | timestamp tz |  |  |
| handed_by | varchar2(32) |  |  |
| hand_method | varchar2(10) |  |  |
| pay_ref | varchar2(64) |  |  |

#### `crew_diaries`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| crew_id | varchar2(32) | FK → `crews` UK | ✱ |
| work_date | date | UK | ✱ |
| weather | varchar2(12) |  | ✱ |
| work_done | nvarchar2(2000) |  | ✱ |
| location | nvarchar2(200) |  |  |
| issues | nvarchar2(1000) |  |  |
| headcount | number(4) |  |  |
| created_by | varchar2(32) |  | ✱ |
| created_at | timestamp tz |  | ✱ |
| updated_by | varchar2(32) |  |  |
| updated_at | timestamp tz |  |  |

#### `work_orders`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| wo_no | varchar2(20) | UK | ✱ |
| crew_id | varchar2(32) | FK → `crews` | ✱ |
| project_id | varchar2(32) | FK → `projects` |  |
| title | nvarchar2(200) |  | ✱ |
| details | nvarchar2(2000) |  |  |
| location | nvarchar2(200) |  |  |
| priority | varchar2(8) |  | ✱ |
| start_date | date |  |  |
| due_date | date |  |  |
| status | varchar2(12) |  | ✱ |
| progress | number(3) |  | ✱ |
| foreman_note | nvarchar2(1000) |  |  |
| created_by | varchar2(32) |  | ✱ |
| created_at | timestamp tz |  | ✱ |
| updated_by | varchar2(32) |  |  |
| updated_at | timestamp tz |  |  |
| done_at | timestamp tz |  |  |

#### `safety_incidents`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| inc_no | varchar2(20) | UK | ✱ |
| incident_date | date |  | ✱ |
| incident_time | varchar2(5) |  |  |
| project_id | varchar2(32) | FK → `projects` |  |
| crew_id | varchar2(32) | FK → `crews` |  |
| inc_type | varchar2(16) |  | ✱ |
| severity | varchar2(10) |  | ✱ |
| location | nvarchar2(200) |  |  |
| description | nvarchar2(2000) |  | ✱ |
| people_involved | nvarchar2(500) |  |  |
| action_taken | nvarchar2(1000) |  |  |
| lost_days | number(4) |  | ✱ |
| status | varchar2(14) |  | ✱ |
| reported_by | varchar2(32) |  | ✱ |
| created_at | timestamp tz |  | ✱ |
| closed_by | varchar2(32) |  |  |
| closed_at | timestamp tz |  |  |

#### `announcements`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| title | nvarchar2(200) |  | ✱ |
| body | nvarchar2(2000) |  | ✱ |
| severity | varchar2(10) |  | ✱ |
| project_id | varchar2(32) | FK → `projects` |  |
| pinned | char(1) |  | ✱ |
| publish_on | date |  | ✱ |
| expires_on | date |  |  |
| status | varchar2(10) |  | ✱ |
| created_by | varchar2(32) |  | ✱ |
| created_at | timestamp tz |  | ✱ |

#### `projects`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| code | varchar2(20) | UK | ✱ |
| name | nvarchar2(200) |  | ✱ |
| name_km | nvarchar2(300) |  |  |
| location | nvarchar2(300) |  |  |
| province | nvarchar2(80) |  |  |
| latitude | number(9,6) |  |  |
| longitude | number(9,6) |  |  |
| road_length_km | number(8,2) |  |  |
| client | nvarchar2(200) |  |  |
| start_date | date |  |  |
| expected_end_date | date |  |  |
| actual_end_date | date |  |  |
| budget | number(16,2) |  | ✱ |
| currency | varchar2(3) |  | ✱ |
| manager_id | varchar2(32) | FK → `employees` |  |
| description | nvarchar2(2000) |  |  |
| status | varchar2(20) |  | ✱ |
| progress | number(5,2) |  | ✱ |
| planned_progress | number(5,2) |  | ✱ |
| photo_url | varchar2(400) |  |  |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |
| route_geojson | clob |  |  |
| map_zoom | number(4,1) |  |  |
| customer_id | varchar2(32) | FK → `customers` |  |

#### `project_sites`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| project_id | varchar2(32) | FK → `projects` | ✱ |
| name | nvarchar2(200) |  | ✱ |
| name_km | nvarchar2(300) |  |  |
| site_type | varchar2(20) |  | ✱ |
| latitude | number(9,6) |  | ✱ |
| longitude | number(9,6) |  | ✱ |
| chainage | nvarchar2(40) |  |  |
| description | nvarchar2(1000) |  |  |
| status | varchar2(20) |  | ✱ |
| progress | number(5,2) |  | ✱ |
| planned_start | date |  |  |
| planned_end | date |  |  |
| responsible_id | varchar2(32) | FK → `employees` |  |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |
| updated_at | timestamp tz |  |  |

#### `project_assignments`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| project_id | varchar2(32) | FK → `projects` | ✱ |
| employee_id | varchar2(32) | FK → `employees` | ✱ |
| site_role | nvarchar2(80) |  |  |
| start_date | date |  | ✱ |
| end_date | date |  |  |
| assigned_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |

#### `project_progress`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| project_id | varchar2(32) | FK → `projects` | ✱ |
| report_date | date |  | ✱ |
| progress | number(5,2) |  | ✱ |
| note | nvarchar2(1000) |  |  |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |

### 2.5 Machines & finance — គ្រឿងចក្រ និងហិរញ្ញវត្ថុ

```mermaid
erDiagram
  vehicles {
    varchar2 id PK
    varchar2 code UK
    nvarchar2 name
    varchar2 driver_id FK
    varchar2 project_id FK
    varchar2 status
    varchar2 crew_id FK
  }
  vehicle_assignments {
    varchar2 id PK
    varchar2 vehicle_id FK
    varchar2 driver_id FK
    varchar2 project_id FK
    varchar2 status
    varchar2 replaces_id FK
  }
  fuel_records {
    varchar2 id PK
    varchar2 fuel_no UK
    varchar2 vehicle_id FK
    varchar2 project_id FK
    number total_amount
    varchar2 receipt_doc_id FK
    varchar2 crew_id FK
    varchar2 site_id FK
    varchar2 work_order_id FK
  }
  maintenance_records {
    varchar2 id PK
    varchar2 maint_no UK
    varchar2 vehicle_id FK
    varchar2 status
    varchar2 receipt_doc_id FK
  }
  expense_categories {
    varchar2 id PK
    varchar2 code UK
    nvarchar2 name_en
  }
  expenses {
    varchar2 id PK
    varchar2 txn_no UK
    varchar2 category_id FK
    number amount
    varchar2 project_id FK
    varchar2 vehicle_id FK
    varchar2 receipt_doc_id FK
    varchar2 status
    varchar2 crew_id FK
  }
  expense_attachments {
    varchar2 expense_id PK,FK
    varchar2 document_id PK,FK
  }
  income_records {
    varchar2 id PK
    varchar2 income_no UK
    varchar2 project_id FK
    number amount
    varchar2 document_id FK
    varchar2 status
  }
  vehicles ||--o{ vehicle_assignments : "vehicle_id"
  vehicle_assignments ||--o{ vehicle_assignments : "replaces_id (optional)"
  expense_categories ||--o{ expenses : "category_id"
  vehicles ||--o{ expenses : "vehicle_id (optional)"
  expenses ||--o{ expense_attachments : "expense_id"
  vehicles ||--o{ fuel_records : "vehicle_id (optional)"
  vehicles ||--o{ maintenance_records : "vehicle_id"
```

*Links to other modules:* `vehicles.driver_id` → `employees` · `vehicles.project_id` → `projects` · `vehicle_assignments.driver_id` → `employees` · `vehicle_assignments.project_id` → `projects` · `fuel_records.work_order_id` → `work_orders` · `vehicles.crew_id` → `crews` · `expenses.project_id` → `projects` · `expenses.receipt_doc_id` → `employee_documents` · `expense_attachments.document_id` → `employee_documents` · `expenses.crew_id` → `crews` · `fuel_records.project_id` → `projects` · `fuel_records.receipt_doc_id` → `employee_documents` · `maintenance_records.receipt_doc_id` → `employee_documents` · `income_records.project_id` → `projects` · `income_records.document_id` → `employee_documents` · `fuel_records.crew_id` → `crews` · `fuel_records.site_id` → `project_sites`

#### `vehicles`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| code | varchar2(20) | UK | ✱ |
| name | nvarchar2(120) |  | ✱ |
| vehicle_type | varchar2(30) |  | ✱ |
| brand | nvarchar2(60) |  |  |
| model | nvarchar2(60) |  |  |
| plate_no | varchar2(30) |  |  |
| manufacture_year | number(4) |  |  |
| purchase_date | date |  |  |
| purchase_price | number(16,2) |  |  |
| currency | varchar2(3) |  |  |
| driver_id | varchar2(32) | FK → `employees` |  |
| project_id | varchar2(32) | FK → `projects` |  |
| location | nvarchar2(200) |  |  |
| engine_hours | number(10,1) |  |  |
| odometer_km | number(10,1) |  |  |
| service_interval_hours | number(6) |  |  |
| last_service_hours | number(10,1) |  |  |
| fuel_type | varchar2(10) |  |  |
| status | varchar2(20) |  | ✱ |
| photo_url | varchar2(400) |  |  |
| notes | nvarchar2(1000) |  |  |
| created_at | timestamp tz |  | ✱ |
| crew_id | varchar2(32) | FK → `crews` |  |
| fuel_rate_lph | number(6,2) |  |  |
| hours_per_day | number(4,1) |  | ✱ |

#### `vehicle_assignments`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| vehicle_id | varchar2(32) | FK → `vehicles` | ✱ |
| driver_id | varchar2(32) | FK → `employees` |  |
| project_id | varchar2(32) | FK → `projects` |  |
| start_date | date |  | ✱ |
| end_date | date |  |  |
| assigned_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |
| holder_role | varchar2(10) |  | ✱ |
| status | varchar2(10) |  | ✱ |
| planned_end | date |  |  |
| replaces_id | varchar2(32) | FK → `vehicle_assignments` |  |
| reason | nvarchar2(300) |  |  |
| ended_by | varchar2(32) |  |  |
| ended_at | timestamp tz |  |  |

#### `fuel_records`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| fuel_no | varchar2(20) | UK | ✱ |
| fuel_date | date |  | ✱ |
| vehicle_id | varchar2(32) | FK → `vehicles` |  |
| project_id | varchar2(32) | FK → `projects` |  |
| fuel_type | varchar2(10) |  | ✱ |
| liters | number(10,2) |  | ✱ |
| unit_price | number(12,4) |  | ✱ |
| total_amount | number(14,2) |  | ✱ |
| currency | varchar2(3) |  | ✱ |
| exchange_rate | number(10,2) |  | ✱ |
| meter_reading | number(10,1) |  |  |
| supplier | nvarchar2(120) |  |  |
| receipt_doc_id | varchar2(32) | FK → `employee_documents` |  |
| anomaly_flag | char(1) |  |  |
| anomaly_note | nvarchar2(300) |  |  |
| recorded_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |
| crew_id | varchar2(32) | FK → `crews` |  |
| site_id | varchar2(32) | FK → `project_sites` |  |
| work_order_id | varchar2(32) | FK → `work_orders` |  |
| work_note | nvarchar2(200) |  |  |

#### `maintenance_records`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| maint_no | varchar2(20) | UK | ✱ |
| vehicle_id | varchar2(32) | FK → `vehicles` | ✱ |
| maint_date | date |  | ✱ |
| maint_type | varchar2(20) |  | ✱ |
| description | nvarchar2(1000) |  |  |
| provider | nvarchar2(160) |  |  |
| spare_parts | nvarchar2(500) |  |  |
| parts_cost | number(14,2) |  | ✱ |
| labor_cost | number(14,2) |  | ✱ |
| total_cost | number(14,2) |  | ✱ |
| currency | varchar2(3) |  | ✱ |
| exchange_rate | number(10,2) |  | ✱ |
| next_service_date | date |  |  |
| engine_hours | number(10,1) |  |  |
| downtime_days | number(5,1) |  |  |
| status | varchar2(12) |  | ✱ |
| receipt_doc_id | varchar2(32) | FK → `employee_documents` |  |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |

#### `expense_categories`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| code | varchar2(30) | UK | ✱ |
| name_en | nvarchar2(80) |  | ✱ |
| name_km | nvarchar2(160) |  |  |
| color | varchar2(10) |  |  |

#### `expenses`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| txn_no | varchar2(20) | UK | ✱ |
| txn_date | date |  | ✱ |
| category_id | varchar2(32) | FK → `expense_categories` | ✱ |
| description | nvarchar2(500) |  | ✱ |
| amount | number(16,2) |  | ✱ |
| currency | varchar2(3) |  | ✱ |
| exchange_rate | number(10,2) |  | ✱ |
| payment_method | varchar2(20) |  |  |
| vendor | nvarchar2(200) |  |  |
| project_id | varchar2(32) | FK → `projects` |  |
| vehicle_id | varchar2(32) | FK → `vehicles` |  |
| receipt_doc_id | varchar2(32) | FK → `employee_documents` |  |
| source | varchar2(12) |  | ✱ |
| source_id | varchar2(32) |  |  |
| status | varchar2(10) |  | ✱ |
| created_by | varchar2(32) |  |  |
| approved_by | varchar2(32) |  |  |
| approved_at | timestamp tz |  |  |
| reject_reason | nvarchar2(300) |  |  |
| created_at | timestamp tz |  | ✱ |
| crew_id | varchar2(32) | FK → `crews` |  |

#### `expense_attachments`

| Column | Type | Key | Notes |
|---|---|---|---|
| expense_id | varchar2(32) | PK FK → `expenses` | ✱ |
| document_id | varchar2(32) | PK FK → `employee_documents` | ✱ |

#### `income_records`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| income_no | varchar2(20) | UK | ✱ |
| income_date | date |  | ✱ |
| project_id | varchar2(32) | FK → `projects` |  |
| client | nvarchar2(200) |  |  |
| description | nvarchar2(500) |  | ✱ |
| amount | number(16,2) |  | ✱ |
| currency | varchar2(3) |  | ✱ |
| exchange_rate | number(10,2) |  | ✱ |
| payment_method | varchar2(20) |  |  |
| document_id | varchar2(32) | FK → `employee_documents` |  |
| status | varchar2(10) |  | ✱ |
| created_by | varchar2(32) |  |  |
| approved_by | varchar2(32) |  |  |
| approved_at | timestamp tz |  |  |
| created_at | timestamp tz |  | ✱ |

### 2.6 Other — ផ្សេងៗ

```mermaid
erDiagram
  customers {
    varchar2 id PK
    varchar2 customer_no UK
    nvarchar2 name
    varchar2 email
    varchar2 status
  }
  portal_messages {
    varchar2 id PK
    varchar2 thread_id FK
    varchar2 sender_id FK
  }
  portal_services {
    varchar2 id PK
    varchar2 name_en
  }
  portal_showcase {
    varchar2 id PK
    varchar2 created_by FK
  }
  portal_threads {
    varchar2 id PK
    varchar2 customer_id FK
    varchar2 service_id FK
    varchar2 status
  }
  record_types {
    varchar2 entity PK
    varchar2 record_id PK
    varchar2 list_key PK,FK
    varchar2 item_id FK
  }
  sign_in_events {
    varchar2 id PK
    varchar2 user_id FK
  }
  telegram_notify_chats {
    varchar2 chat_id PK
  }
  type_items {
    varchar2 id PK
    varchar2 list_key FK,UK
    varchar2 code UK
    varchar2 name_en
  }
  type_lists {
    varchar2 list_key PK
    varchar2 name_en
  }
  user_layouts {
    varchar2 user_id PK,FK
    varchar2 layout_key PK
    varchar2 device PK
  }
  user_prefs {
    varchar2 user_id PK,FK
  }
  type_lists ||--o{ type_items : "list_key"
  type_lists ||--o{ record_types : "list_key"
  type_items ||--o{ record_types : "item_id"
  portal_services ||--o{ portal_threads : "service_id (optional)"
  portal_threads ||--o{ portal_messages : "thread_id"
```

*Links to other modules:* `user_prefs.user_id` → `users` · `sign_in_events.user_id` → `users` · `portal_showcase.created_by` → `users` · `portal_threads.customer_id` → `users` · `user_layouts.user_id` → `users` · `portal_messages.sender_id` → `users`

#### `customers`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| customer_no | varchar2(20) | UK | ✱ |
| name | nvarchar2(200) |  | ✱ |
| name_km | nvarchar2(200) |  |  |
| contact_person | nvarchar2(120) |  |  |
| phone | varchar2(40) |  |  |
| email | varchar2(120) |  |  |
| address | nvarchar2(300) |  |  |
| province | varchar2(80) |  |  |
| tax_id | varchar2(40) |  |  |
| note | nvarchar2(1000) |  |  |
| status | varchar2(10) |  | ✱ |
| created_by | varchar2(32) |  |  |
| created_at | timestamp tz |  | ✱ |

#### `portal_messages`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| thread_id | varchar2(32) | FK → `portal_threads` | ✱ deleted with parent |
| sender_id | varchar2(32) | FK → `users` |  |
| from_side | varchar2(10) |  | ✱ |
| body | nvarchar2(2000) |  | ✱ |
| created_at | timestamp tz |  | ✱ |

#### `portal_services`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| name_en | varchar2(160) |  |  |
| name_km | nvarchar2(320) |  | ✱ |
| desc_en | varchar2(1000) |  |  |
| desc_km | nvarchar2(1000) |  |  |
| image_url | varchar2(500) |  |  |
| unit_en | varchar2(60) |  |  |
| unit_km | nvarchar2(120) |  |  |
| price_from | number(14,2) |  |  |
| price_to | number(14,2) |  |  |
| published | char(1) |  | ✱ |
| sort_order | number(5) |  |  |
| created_at | timestamp tz |  | ✱ |

#### `portal_showcase`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| title_en | varchar2(160) |  |  |
| title_km | nvarchar2(320) |  | ✱ |
| summary_en | varchar2(600) |  |  |
| summary_km | nvarchar2(600) |  |  |
| body_en | clob |  |  |
| body_km | nclob |  |  |
| cover_url | varchar2(500) |  |  |
| location | nvarchar2(200) |  |  |
| value_usd | number(14,2) |  |  |
| completed_on | date |  |  |
| published | char(1) |  | ✱ |
| sort_order | number(5) |  |  |
| created_at | timestamp tz |  | ✱ |
| created_by | varchar2(32) | FK → `users` |  |

#### `portal_threads`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| customer_id | varchar2(32) | FK → `users` | ✱ deleted with parent |
| subject | nvarchar2(240) |  | ✱ |
| service_id | varchar2(32) | FK → `portal_services` |  |
| status | varchar2(10) |  | ✱ |
| unread_staff | number(5) |  | ✱ |
| unread_cust | number(5) |  | ✱ |
| created_at | timestamp tz |  | ✱ |
| last_at | timestamp tz |  | ✱ |

#### `record_types`

| Column | Type | Key | Notes |
|---|---|---|---|
| entity | varchar2(30) | PK | ✱ |
| record_id | varchar2(32) | PK | ✱ |
| list_key | varchar2(30) | PK FK → `type_lists` | ✱ deleted with parent |
| item_id | varchar2(32) | FK → `type_items` | ✱ |

#### `sign_in_events`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| user_id | varchar2(32) | FK → `users` | ✱ deleted with parent |
| method | varchar2(20) |  | ✱ |
| ip_address | varchar2(60) |  |  |
| device | varchar2(80) |  |  |
| latitude | number(9,6) |  |  |
| longitude | number(9,6) |  |  |
| accuracy_m | number(8,1) |  |  |
| photo | varchar2(12) |  | ✱ |
| created_at | timestamp tz |  | ✱ |

#### `telegram_notify_chats`

| Column | Type | Key | Notes |
|---|---|---|---|
| chat_id | varchar2(30) | PK | ✱ |
| active | char(1) |  | ✱ |
| started_at | timestamp tz |  | ✱ |

#### `type_items`

| Column | Type | Key | Notes |
|---|---|---|---|
| id | varchar2(32) | PK | ✱ |
| list_key | varchar2(30) | FK → `type_lists` UK | ✱ deleted with parent |
| code | varchar2(30) | UK | ✱ |
| name_en | varchar2(100) |  | ✱ |
| name_km | nvarchar2(100) |  |  |
| color | varchar2(9) |  | ✱ |
| sort_order | number(4) |  | ✱ |
| active | char(1) |  | ✱ |

#### `type_lists`

| Column | Type | Key | Notes |
|---|---|---|---|
| list_key | varchar2(30) | PK | ✱ |
| applies_to | varchar2(30) |  | ✱ |
| name_en | varchar2(100) |  | ✱ |
| name_km | nvarchar2(100) |  |  |
| is_system | char(1) |  | ✱ |
| required | char(1) |  | ✱ |
| sort_order | number(4) |  | ✱ |
| created_at | timestamp tz |  | ✱ |

#### `user_layouts`

| Column | Type | Key | Notes |
|---|---|---|---|
| user_id | varchar2(32) | PK FK → `users` | ✱ deleted with parent |
| layout_key | varchar2(40) | PK | ✱ |
| device | varchar2(10) | PK | ✱ |
| config | clob |  | ✱ |
| updated_at | timestamp tz |  | ✱ |

#### `user_prefs`

| Column | Type | Key | Notes |
|---|---|---|---|
| user_id | varchar2(32) | PK FK → `users` | ✱ deleted with parent |
| prefs | clob |  | ✱ |
| updated_at | timestamp tz |  | ✱ |

## 3. Triggers (rules the database enforces itself)

| Trigger | Table | On |
|---|---|---|
| trg_audit_logs_immutable | audit_logs | UPDATE OR DELETE |
| trg_no_delete_finance | loan_repayments | DELETE |
| trg_payroll_no_delete | payrolls | DELETE |
| trg_payroll_locked | payrolls | UPDATE |
| trg_recycle_bin_keep | recycle_bin | UPDATE OR DELETE |
