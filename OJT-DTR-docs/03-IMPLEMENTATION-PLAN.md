# DSWD OJT DTR System — Implementation Plan

Read `01-PROJECT-CONTEXT.md` and `02-FOLDER-STRUCTURE.md` first.

**Rule:** Each phase starts only after the previous phase is approved and any decisions
it depends on (see Section 19 of the context document) are answered. Within a phase,
work task by task.

---

## 0. Phase Overview

| Phase | Name                                     | Priority | Depends on       |
| ----- | ---------------------------------------- | -------- | ---------------- |
| 0     | Foundation and environment               | High     | —                |
| 1     | Authentication and registration          | High     | 0, D1            |
| 2     | Registration approval and intern records | High     | 1                |
| 3     | Schedules, arrangements, and audit base  | Medium   | 0, D4            |
| 4     | QR generation and ID card                | High     | 2, D6            |
| 7     | Intern dashboard and DTR view            | High     | 6                |
| 5     | QR scanner and attendance validation     | High     | 3, 4, D2, D3, D8 |
| 6     | Daily records and OJT hours              | High     | 5                |
| 8     | Admin attendance management              | Medium   | 5, 6             |
| 9     | Holidays                                 | Medium   | 3, D5            |
| 10    | ID template editor                       | Medium   | 4, D7            |
| 11    | DTR reports (Excel and PDF)              | Medium   | 6, 9             |
| 12    | Admin dashboard                          | Medium   | 5, 6, 9          |
| 13    | Hardening, testing, and deployment prep  | High     | all              |

Phase 3 includes the audit log foundation because later phases depend on it.

---

<!--
## 1. Phase 0 — Foundation and Environment (finished)

**Objective:** Two working, separately installed apps connected to one MySQL database.

### Tasks

1. Create the root folder `ojt-dtr/` with `docs/`, `backend/`, `frontend/`. (finished)
2. Create the Laravel app in `backend/`. (finished)
   - Set `APP_TIMEZONE=Asia/Manila` in `config/app.php`. (finished)
   - Create database `dswd_ojt_dtr` in Laragon MySQL. (finished)
   - Configure `.env` and `.env.example`. (finished)
3. Install backend packages: `laravel/sanctum` (per D1), `maatwebsite/excel`, `barryvdh/laravel-dompdf`, `pestphp/pest`. (finished)
4. Configure `config/cors.php` for `http://localhost:5173`. (finished)
5. Create the Vite React TypeScript app in `frontend/`. (finished)
6. Install frontend packages: Tailwind CSS, shadcn/ui, React Router, TanStack Query, React Hook Form, Zod, Lucide React, Vitest, Testing Library. (finished)
7. Create `frontend/.env` with `VITE_API_BASE_URL`. (finished)
8. Add a health endpoint `GET /api/v1/health` and call it from the frontend once to verify the connection. (finished)
9. Set up the design tokens (`styles/tokens.css`) from the color palette. (finished)
10. Create `README.md` at the root with setup steps for both apps. (finished)

### Files created or modified

- `backend/config/app.php`, `backend/config/cors.php`, `backend/.env.example`, `backend/routes/api.php`
- `frontend/vite.config.ts`, `frontend/src/styles/tokens.css`, `frontend/src/config/env.ts`, `frontend/.env.example`
- `README.md`

### Done when

- `php artisan migrate` runs against `dswd_ojt_dtr`.
- `npm run dev` serves the SPA, and the health call succeeds from the browser.
- Backend and frontend test runners execute (even if no tests exist yet).

**Approval gate 0.**
-->

---

<!--
## 2. Phase 1 — Authentication and Registration (finished)

**Objective:** Interns register; admin and interns log in; access is role-based.

**Requires decision:** D1 (auth mode).

### Backend tasks

1. Migration: `users` table (`name`, `email`, `password`, `role`, `account_status`: `pending`/`active`/`rejected`/`disabled`). (finished)
2. Migration: `intern_profiles` table (1:1 with `users`: `intern_code`, `last_name`, `first_name`, `middle_name`, `school`, `course`, `contact_number`, `required_minutes`, `start_date`, `expected_end_date`, `ojt_status`, `completed_at`, `approved_by`, `approved_at`, `rejection_reason`). (finished)
3. Enums: `UserRole`, `AccountStatus`, `OjtStatus`. (finished)
4. `POST /api/v1/auth/register` with Form Request validation. Creates user (Pending) and intern profile. (finished)
5. `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`. (finished)
6. Middleware: `EnsureAccountApproved`, `EnsureRole`. (finished)
7. Seeder: one admin account, credentials supplied via `.env` or prompt (never hardcoded). (finished)
8. Login rejects Pending and Rejected accounts with a clear message. (finished)

### Frontend tasks

1. `AuthProvider` and `api/client.ts` with token/cookie handling per D1. (finished)
1. `LoginPage` and `RegisterPage` with React Hook Form and Zod. (finished)
1. Route guards in `router.tsx`: `/admin/*` for admin, `/intern/*` for approved interns. (finished)
1. Post-registration screen: "Your registration is pending approval." (finished)

### Tests

- Feature: register creates Pending account; login blocked when Pending; login succeeds when Approved; role guards return 403 for wrong role. (finished)
- Frontend: login form validation; redirect by role. (finished)

**Approval gate 1.**
-->

---

<!--
## 3. Phase 2 — Registration Approval and Intern Records (finished)

**Objective:** Admin reviews registrations and manages intern records.

### Backend tasks

3. `GET /api/v1/admin/registrations` (filter by status). (finished)
4. `POST /api/v1/admin/registrations/{user}/approve` and `/reject`. Both write to the audit log. (finished)
5. `GET /api/v1/admin/interns` with search and pagination. (finished)
6. `GET|PATCH /api/v1/admin/interns/{intern}`. Editing `ojt_required_hours` is allowed; it is audit-logged with old and new values. (finished)
7. Intern status change endpoint (Ongoing, Completed is automatic; admin can deactivate account). (finished)
8. Services: `RegistrationService` (approve and reject logic), `InternService`. (finished)

### Frontend tasks

4. Admin registrations page: table, status tabs, approve and reject with confirm dialog. (finished)
5. Admin interns list and intern detail page (edit profile fields). (finished)
6. Empty states and error handling using the shared `DataTable` and `EmptyState`. (finished)

### Tests

- Approve sets status and creates QR-ready state; reject does not allow login. (finished)
- Audit record created on approve, reject, and hours change. (finished)

**Approval gate 2.**
-->

---

<!--
## 4. Phase 3 — Schedules, Arrangements, and Audit Base (finished)

**Objective:** Working schedule is configurable, versioned, and never rewrites history. Audit log exists.

**Requires decision:** D4 (required daily hours and working days).

### Backend tasks

1. Migration: `work_schedules` (`name`, `effective_from`, `working_days`, `morning_in_opens`, `morning_in_late_after`, `morning_out_opens`, `afternoon_in_opens`, `afternoon_in_late_after`, `afternoon_out_opens`, `day_closes`, `grace_minutes`, `required_minutes_per_day`, `max_minutes_per_day`, `created_by`). (finished)
2. Migration: `attendance_arrangements` (`intern_profile_id`, `work_date`, `arrangement`, `reason`, `set_by`; unique on `intern_profile_id` + `work_date`). (finished)
3. Migration: `audit_logs` (`user_id`, `action`, `subject_type`, `subject_id`, `old_values` JSON, `new_values` JSON, `reason`, `ip_address`, `created_at`). No update or delete routes exist for this table. (finished)
4. `ScheduleService`: creating a new version sets `effective_from`; lookups resolve the version for a given date. (finished)
5. `AuditLogger` service used everywhere an admin action happens. (finished)
6. Endpoints: `GET|POST /api/v1/admin/schedules`, `GET /api/v1/admin/audit-logs` (read-only). (finished)
7. Endpoint: set arrangement for a date or date range. (finished)
8. Seeder: initial example schedule (values marked as examples). (finished)

### Frontend tasks

1. Schedule configuration page with version history (read-only list of past versions). (finished)
2. Arrangement dialog on the attendance page (Full Day, Morning Only, Afternoon Only). (finished)
3. Audit log page: filter by action, date, and admin; read-only. (finished)

### Tests

- Changing schedule does not alter the version used for a past date. (finished)
- Audit log has no update or delete routes (test asserts 404 or 405). (finished)

**Approval gate 3.**
-->

---

<!--
## 5. Phase 4 — QR Generation and ID Card (finished)

**Objective:** Each approved intern gets a unique, revocable QR identifier and a printable ID.

**Requires decision:** D6 (QR payload format — resolved: plain random 64-char opaque token).

### Backend tasks

6. Migration: `qr_codes` (`intern_profile_id`, `token`, `issued_by`, `issued_at`, `revoked_at`, `revoked_by`, `revoke_reason`). Plain random 64-char token provisional pending D6. (finished)
7. `QrCodeService`: generate on approval, revoke, replace (revokes old and issues new, audit-logged). (finished)
8. Endpoints: `POST /api/v1/admin/interns/{intern}/qr/replace`, `POST .../qr/revoke`. (finished)
9. Endpoint: `GET /api/v1/admin/interns/{intern}/id-card` returns card data (not sensitive fields beyond what is printed). (finished)
10. Intern endpoint: `GET /api/v1/intern/me/qr` returns the intern's own QR payload for display. (finished)

### Frontend tasks

4. QR display component (renders the payload as a QR image; uses a QR library such as `qrcode.react`). (finished)
5. Admin ID card page: preview card, generate QR, replace or revoke with confirm. (finished)
6. Intern profile page: view own ID number and QR. (finished)

### Tests

- Each intern has exactly one active QR at a time. (finished)
- Revoked QR fails validation at scan time (tested in Phase 5). (finished)

**Approval gate 4.**
-->

---

<!--
## 6. Phase 5 — QR Scanner and Attendance Validation (finished)

**Objective:** The core module. Scans produce the correct action, reliably, with no duplicates.

**Requires decisions:** D2 (resolved: AM & PM In strictly after `late_after + grace_minutes`), D3 (resolved: flex make-up up to `day_closes`, capped at `max_minutes_per_day`), D8 (resolved: online-only scanner).

### Backend tasks

1. Migration: `attendance_days` (`intern_profile_id`, `work_date`, `work_schedule_id`, `arrangement`, `status`: `present`/`late`/`incomplete`/`absent`, `rendered_minutes`, `remarks`; unique on `intern_profile_id` + `work_date`) and `attendance_scans` (`attendance_day_id`, `scan_type`, `recorded_at` UTC, `method`: `qr`/`manual`/`correction`, `is_late`, `qr_code_id`, `recorded_by`, `corrects_scan_id`, `is_voided`, `reason`, `created_at`; unique on `attendance_day_id` + generated `original_scan_key` where `corrects_scan_id IS NULL`). (finished)
2. `SessionResolver`: given a timestamp in Asia/Manila, the schedule version, and the intern's arrangement, returns the eligible session and action. Pure function, unit-tested. (finished)
3. `ScanService`: (finished)
   - Resolve QR to active, approved intern. (finished)
   - Resolve date and time in Manila. (finished)
   - Load schedule and arrangement. (finished)
   - Check existing logs for the date. (finished)
   - Choose action; write log inside a DB transaction with row lock. (finished)
   - Return a result enum: Success, InvalidQr, NotApproved, Duplicate, InvalidTime, Completed. (finished)
4. `LateCalculator`: marks Late per grace rules (D2). (finished)
5. Endpoint: `POST /api/v1/admin/scanner/scan` with the QR payload. Returns result state, intern display name, action, actual time, and session. (finished)
6. Reject scans from non-admin callers. (finished)

### Frontend tasks

1. Scanner page (`features/admin/scanner`), optimized for laptop screens. (finished)
2. Camera scanner component; sends payload to the scan endpoint; shows the result states from the context document. (finished)
3. Auto-return to Ready after a short timeout (for example, 3 to 5 seconds). (finished)
4. Audio and color feedback (success green, duplicate amber, invalid red). (finished)
5. Keep the scanner page open. Handle camera permission errors with clear guidance. (finished)

### Tests (mandatory before approval)

- Unit: `SessionResolver` for normal day, late arrival, Morning Only, Afternoon Only, before first session, after last session. (finished)
- Feature: first scan of the day is Morning Time In; second is Morning Time Out; duplicate returns Duplicate; revoked QR returns Invalid QR; unapproved intern returns Pending; scan after completed day returns Completed. (finished)
- Concurrency: two simultaneous scans for the same intern and session produce one log. (finished)
- Timezone: a scan at 11:59 PM Manila time is assigned to the correct date. (finished)

**Approval gate 5.**
-->

---

<!--
## 7. Phase 6 — Daily Records and OJT Hours (finished)

**Objective:** Raw logs become daily records. Valid rendered hours become OJT progress.

**Requires decision:** D3 (make-up rule) must be final before this phase.

### Backend tasks

6. `DaySummaryService`: derives and updates `attendance_days` (`rendered_minutes` from effective non-voided scans, `status`: `present`/`late`/`incomplete`/`absent`) whenever a scan or correction is written. Does not zero out for holidays (holiday exclusion runs on OJT sum). (finished)
7. `RenderedHoursCalculator`: pure function. Excludes lunch. Respects arrangement. Applies D3 make-up/cap rule. Unit-tested heavily. (finished)
8. `OjtProgressService`: sums `attendance_days.rendered_minutes` excluding dates with confirmed holidays where `counts_toward_hours = false`, computes remaining and percent, sets `ojt_status` to `completed` (and `completed_at`) when threshold reached, and back to `ongoing` if a correction or holiday lowers hours. (finished)
9. Recalculate on any scan/correction inside the same transaction. (finished)
10. Intern endpoints: `GET /api/v1/intern/me/dashboard`, `GET /api/v1/intern/me/dtr?from=&to=`. (finished)

### Tests

- Normal day = expected minutes; late arrival with make-up = expected minutes; half-day = expected minutes. (finished)
- Holiday day adds zero hours. (finished)
- Correction lowering hours moves status from Completed back to Ongoing. (finished)
- Double counting impossible: same session cannot add minutes twice. (finished)

**Approval gate 6.**
-->

---

<!--
## 8. Phase 7 — Intern Dashboard and DTR View (finished)

**Objective:** Interns see their own progress and records. Read-only.

### Frontend tasks

1. Intern dashboard: required, completed, remaining hours; overall progress bar; today's status; recent activity; latest records. (finished)
2. DTR page: date range filter; table with Date, AM In, AM Out, PM In, PM Out, Hours, Status. (finished)
3. Mobile-responsive layout (tables collapse to cards on small screens). (finished)
4. Profile page: own info, ID number, QR. (finished)

### Backend tasks

1. Confirm all intern endpoints scope to `auth()->user()->intern` only. (finished)
2. Feature tests: intern A cannot read intern B's DTR (403 or 404). (finished)

**Approval gate 7.**
-->

---

<!--
## 9. Phase 8 — Admin Attendance Management (finished)

**Objective:** Admin views, searches, adds, and corrects attendance with reasons and audit.

### Backend tasks

1. `GET /api/v1/admin/attendance` with filters: search (name or ID), date, status, incomplete only. (finished)
2. `GET /api/v1/admin/attendance/missing` for incomplete or absent records on a date. (finished)
3. `POST /api/v1/admin/attendance/manual`: creates a scan with `method = manual`, requires `reason`, audit-logged. (finished)
4. `POST /api/v1/admin/attendance/{scan}/correct`: creates a new correcting scan (`method = correction`, `corrects_scan_id` set, optional `is_voided`), requires `reason`, audit-logged. Original scan is never edited. (finished)
5. Each write triggers `DaySummaryService` and `OjtProgressService`. (finished)

### Frontend tasks

1. Attendance table with search, filters, and status badges. (finished)
2. Per-intern daily view. (finished)
3. Manual entry dialog (reason required). (finished)
4. Correction dialog showing old and new values. (finished)

### Tests

- Manual entry without reason is rejected. (finished)
- Correction creates a new log and keeps the original. (finished)
- Audit log entry created with previous and new values. (finished)

**Approval gate 8.**
-->

---

<!--
## 10. Phase 9 — Holidays (finished)

**Objective:** Holidays are confirmed by admin and applied to the calendar without causing absences.

**Decision D5 (resolved):** Nager.Date free JSON API (`https://date.nager.at/api/v3/PublicHolidays/{year}/PH`), monthly scheduled check + manual admin check button, plus manual admin entry. All-intern scope for MVP.

### Backend tasks

1. Migration: `holidays` (`holiday_date`, `name`, `type`, `attendance_required`, `counts_toward_hours`, `notes`, `created_by`; unique on `holiday_date` + `name`) and `holiday_candidates` (`holiday_date`, `name`, `suggested_type`, `source`, `source_ref`, `detected_at`, `status`: `pending`/`confirmed`/`dismissed`, `reviewed_by`, `reviewed_at`, `holiday_id`; unique on `holiday_date` + `name` + `source`). (finished)
2. `HolidayService`: add, edit, remove (with reason + audit log), confirm candidate, dismiss candidate. (finished)
3. Rules: confirmed holidays with `attendance_required = false` never create absences (`special_working` / `attendance_required = true` still can); holiday dates with `counts_toward_hours = false` are excluded in `OjtProgressService`. (finished)
4. `HolidayDetectionService`: fetches current + next year PH holidays from Nager.Date, inserts non-duplicate `pending` candidates, fails gracefully if offline/blocked. Manual admin trigger endpoint (`POST /api/v1/admin/holidays/detect`). (finished)
5. Artisan command (`holidays:detect`) scheduled monthly. (finished)

### Frontend tasks

1. Holiday calendar and list. (finished)
2. Pending candidates panel with confirm, edit, dismiss. (finished)
3. Add or edit holiday dialog. (finished)

**Approval gate 9.**
-->

---

<!--
## 11. Phase 10 — ID Template Editor (finished)

**Objective:** Admin customizes and previews the printable ID card.

**Decision D7 (resolved):** Portrait CR80 default (`54mm × 86mm`, editable in template settings), A4 multi-card print sheet with crop/cut guides, built-in DSWD logo + optional PNG/SVG/JPG upload with visibility, size, and position controls.

### Backend tasks

1. Migration: `id_templates` (`name`, `settings` JSON, `is_active`, `updated_by`). Only one active template. (finished)
2. Endpoints: get, update, preview data. (finished)
3. Validate the config schema (positions, font sizes, colors, dimensions). (finished)
4. Audit-log template changes. (finished)

### Frontend tasks

1. Template editor with live preview (positions, colors, fonts, logo). (finished)
2. Print view for a single intern card and a sheet of multiple cards. (finished)

**Approval gate 10.**
-->

---

<!--
## Change Request — Sequential Scan Resolution & Credited Times (finished)

**Objective:** Resolve QR scans strictly in order (`AM In → AM Out → PM In → PM Out`), derive credited display/calculation times (`7:00 AM`, `12:00 PM`, `1:00 PM`) from immutable raw timestamps, add double-scan protection (`10 min` In→Out / `5 sec` AM Out→PM In), and show an informational Late Out indicator when Morning Out is scanned after `morning_out_closes`.

### Tasks

1. Update `01-PROJECT-CONTEXT.md` and `03-IMPLEMENTATION-PLAN.md` with sequential scan and credited time rules. (finished)
2. Add migration for `work_schedules.afternoon_start` (`13:00:00`) and `work_schedules.min_scan_gap_minutes` (`10`), update `ScheduleSeeder`, `WorkSchedule`, `StoreScheduleRequest`, `WorkScheduleResource`, and recalculate existing attendance days/progress. (finished)
3. Implement `CreditedTimeResolver`, rewrite `SessionResolver` for sequential resolution, update `RenderedHoursCalculator` and `ScanService` (10-min / 5-sec scan gaps + Late Out indicator). (finished)
4. Update API resources and services (`ScanResultResource`, `AdminAttendanceDayResource`, `InternDtrService`, `DtrReportService`, `DtrInternSheet`) to expose credited times, raw times, and Late Out indicator (clean credited times on PDF/Excel exports). (finished)
5. Update frontend (`ScannerPage`, `ScanStatusModal`, `DtrTable`, `InternDailyViewDialog`, `SchedulesPage`, TS types) with Late Out indicator and updated schedule fields. (finished)
6. Add and update Pest unit/feature tests and Vitest tests; run full backend + frontend test suites and Pint. (finished)
-->

---

<!--
## Change Request — Standalone Kiosk Scanner URL, Expiry & Revocation (finished)

**Objective:** Move the QR attendance scanner to a standalone `/scanner` kiosk page for a dedicated table laptop, activated via an admin-generated one-time public URL (`/scanner#k=<claim_token>`) with configurable day duration (e.g. 1 day, 4 days Mon–Thu, 7 days, or custom days expiring at `23:59:59 Asia/Manila`), strict Sanctum ability isolation (`scanner:kiosk` vs `admin:full`), and instant admin revocation.

### Tasks

1. Update `01-PROJECT-CONTEXT.md`, `02-FOLDER-STRUCTURE.md`, and `03-IMPLEMENTATION-PLAN.md` with standalone `/scanner` kiosk URL, expiry, and revocation rules. (finished)
2. Implement `ScannerKioskService`, `ScannerSessionController`, `CreateScannerSessionRequest`, `ScannerSessionResource`, ability middleware isolation (`session:web`, `admin:full`, `scanner:claim`, `scanner:kiosk`), and `/api/v1/scanner/*` + `/api/v1/admin/scanner/session` routes. (finished)
3. Add Pest feature tests covering link generation, `Asia/Manila` end-of-day expiry, one-time claim exchange, `403` isolation on `/api/v1/admin/*` and `/api/v1/auth/me`, instant revocation, and audit log entries. (finished)
4. Replace `ActivateScannerDialog` with the Admin Scanner Kiosk Link Manager (duration presets + custom days, Generate URL, Copy Link, Open `/scanner`, live Pending/Active/Inactive status, `last_used_at`, `expires_at`, and End Scanning / Revoke button). (finished)
5. Update `router.tsx`, `scanner.ts`, and `ScannerPage.tsx` for standalone `/scanner` route, isolated `dswd_ojt_kiosk_token` storage, 1-click `#k=` claim + URL fragment stripping, removal of admin `Back` button on kiosk devices, Fullscreen + Screen Wake Lock toggle, periodic status check, and Session Ended/Expired lock screen, plus Vitest tests. (finished)
-->

---

<!--
## Change Request — Admin QR Scanner Management Page & Kiosk Greeting Display (finished)

**Objective:** Replace the admin scanner link modal with a dedicated Admin QR Scanner management page in the sidebar (URL generation, session duration/expiry, live attendance logs, summary, and end scanning), and replace the kiosk `/scanner` recent scans panel with an intern greeting card (placeholder avatar, greeting, full name, and scan status/time, auto-resetting after 4–5s).

### Tasks

1. Add `/admin/scanner` route, sidebar navigation link, and `AdminScannerPage` (URL generator, duration presets, live session status/summary, live attendance logs/recent scans, and End Scanning action). (finished)
2. Remove `ScannerLinkDialog` trigger from the sidebar (and retire or refactor any modal-only wiring). (finished)
3. Update kiosk `ScannerPage.tsx` side panel to show an idle welcome/instructions card and, on scan, an intern greeting card (placeholder avatar/initials, greeting, full name, scan status/time) with 4–5s auto-reset. (finished)
4. Update and run Vitest tests for `Sidebar`, `AdminScannerPage`, and `ScannerPage`. (finished)
-->

---

<!--
## Change Request — Intern Registration Photo Upload & Profile/ID/Scanner Display (finished)

**Objective:** Require interns to upload a profile photo during registration so that upon admin approval, their photo links to their intern profile, ID card, and kiosk QR scanner greeting display (with initials fallback for existing interns without a photo).

### Tasks

1. Backend: Add photo upload validation and storage on registration (`RegisterRequest`, `User`/`InternProfile` `photo_path` / `photo_url`), expose photo URL in `InternResource` and `ScanResultResource`. (finished)
2. Frontend Registration: Add required photo upload field with preview and validation to `RegisterPage.tsx`. (finished)
3. Frontend Profile & ID Card: Display uploaded intern photo on `InternDetailPage.tsx` and `InternIdCardPage.tsx` (with initials fallback). (finished)
4. Frontend Kiosk Scanner: Display the intern's uploaded photo on `/scanner` greeting card when scanned (with initials fallback). (finished)
-->

---

<!--
## Change Request — Intern Assigned Office & Section/Unit (finished)

**Objective:** Interns select their assigned DSWD Region 10 office/division during registration from an admin-managed list. Admin later records the specific section/unit as free text. Admin can view/filter interns by office and reassign with audit logging.

**Decisions (confirmed):**

- Registration: required flat dropdown of offices (full 52-item DSWD Region 10 list) from admin-managed `offices` table.
- Section/unit: **free text**, entered by admin only, after registration. May stay blank (shown as "Unassigned").
- Admin can change intern's office and section/unit later; change requires reason and writes to audit log. Interns cannot edit.
- Offices are never deleted once in use — admin deactivates them (hidden from registration dropdown; existing interns keep it).
- Display: admin intern list (column + filter) and intern detail page only.

**Seed list (confirmed):**

1. Office of the Regional Director (ORD)
2. Office of the Assistant Regional Director for Operations (ARDO)
3. Office of the Assistant Regional Director for General Administration and Support Services (ARGASS)
4. Policy and Plans Division (PPD)
5. Promotive Services Division
6. Protective Services Division
7. Disaster Response Management Division (DRMD)
8. Financial Management Division (FMD)
9. Administrative Division (AD)
10. Human Resource Management and Development Division (HRMDD)
11. Pantawid Pamilyang Pilipino Program Division (4Ps)
12. Innovations Division
13. Regional Information and Communications Technology Management Section (RICT)
14. Policy Development and Planning Section
15. National Household Targeting Section
16. Standards Section
17. Accounting Section
18. Budget Section
19. Cash Section
20. Property and Supply Section
21. Procurement Section
22. Records Management Section
23. General Services Section
24. Personnel Administration Section
25. Learning and Development Section
26. Human Resource Planning and Performance Management Section
27. Human Resource Welfare Section
28. Capacity Building Section
29. Crisis Intervention Section
30. Community-Based Section
31. Center-Based Section
32. Adoption Resources and Referral Unit
33. Social Pension Program Management Office
34. Supplementary Feeding Program Management Office
35. Sustainable Livelihood Program Management Office
36. KALAHI-CIDSS Program Management Office
37. Disaster Response and Rehabilitation Section
38. Regional Resource Operations Section
39. Disaster Response Information and Management Section
40. Internal Audit Unit (IAU)
41. Social Marketing Unit (SMU)
42. Peace and Development – Buong Bansa Mapayapa Program
43. Bukidnon SWAD Office
44. Camiguin SWAD Office
45. Lanao del Norte SWAD Office
46. Misamis Occidental SWAD Office
47. Misamis Oriental SWAD Office
48. Regional Rehabilitation Center for Youth (RRCY)
49. Reception and Study Center for Children (RSCC)
50. Home for Girls (HFG)
51. Regional Haven for Women (RHW)
52. Bahay Silungan

### Tasks

1. Backend: Migration + model for `offices` (`name`, `is_active`); add nullable `office_id` FK and nullable `section_unit` (string) to `intern_profiles`. Seeder with confirmed office list. (finished)
2. Backend: Public endpoint listing active offices (registration dropdown). Admin endpoints to list/create/rename/activate/deactivate offices (Form Requests, Service, API Resource, audit log; no hard delete). (finished)
3. Backend: `RegisterRequest` requires valid active `office_id`; persist on registration. Expose `office` and `section_unit` in `InternResource`. (finished)
4. Backend: Admin endpoint to update intern `office_id` / `section_unit` with required reason + audit log entry. Add `office_id` filter to admin intern list. (finished)
5. Frontend Registration: Required Office/Division dropdown on `RegisterPage.tsx`. (finished)
6. Frontend Admin: Offices management page; office column + filter on intern list; office + section/unit display ("Unassigned" if blank) and edit dialog (with reason) on `InternDetailPage.tsx`. (finished)
7. Tests: Pest (registration office validation, inactive office rejected, admin update + audit, filter, office admin auth) and Vitest (registration dropdown, admin edit flow). (finished)
-->

---

<!--
## 12. Phase 11 — DTR Reports (Excel and PDF) (finished)

**Objective:** Official, printable DTR files for one or many interns.

### Backend tasks

1. `DtrPdfExporter` using DomPDF and Blade templates in `resources/views/reports/`. (finished)
2. `DtrExcelExporter` using maatwebsite/excel. (finished)
3. `GET /api/v1/admin/reports/dtr?intern_ids[]=&from=&to=&format=pdf|xlsx`. Generation logic lives in services, not controllers. (finished)
4. Layout includes: intern information, daily records, daily and total rendered hours, incomplete attendance, signature fields. (finished)
5. Export is audit-logged (who exported, what range). (finished)

### Frontend tasks

1. Reports page: select interns (single or multiple), date range, format. (finished)
2. Download handling with blob responses and filename from headers. (finished)

### Tests

- Totals in the export match the Phase 6 calculator. (finished)
- Exports respect date range and selected interns. (finished)

**Approval gate 11.**
-->

---

<!--
## 13. Phase 12 — Admin Dashboard (finished)

**Objective:** Summary view for the administrator, built on existing data.

### Backend tasks

1. `GET /api/v1/admin/dashboard` returns: total interns, pending approvals, approved, ongoing; today's present, late, absent, incomplete; total rendered hours; upcoming confirmed holidays; recent activity; recent records; scanner status. (finished)

### Frontend tasks

1. Summary cards, attendance overview, OJT progress overview, calendar, upcoming holidays, recent activity table. (finished)
2. Keep layout consistent with the reference image. Adapt content; do not copy every element blindly. (finished)

**Approval gate 12.**
-->

---

<!--
## Change Request — Password Recovery, Admin Reset & Forced Password Change (finished)

**Objective:** Allow interns who forget their password to notify the administrator (in-app, no email server required), allow admins to reset or set an intern's temporary password (audited, revoking active tokens), force interns to choose a new password on first login after a reset, and allow admins to update their own password.

### Tasks

1. Backend: Migration adding `must_change_password` boolean on `users`; expose on `UserResource`; `EnsurePasswordChanged` middleware blocking `/intern/*` and `/admin/*` until password is updated. (finished)
2. Backend: Rate-limited `POST /api/v1/auth/forgot-password` (anti-enumeration response, deduplicated admin in-app notification, audit log). (finished)
3. Backend: `POST /api/v1/admin/interns/{intern}/reset-password` (auto-generated or custom temp password, required reason, revokes intern tokens, sets `must_change_password = true`, audit log without secret leakage, marks reset notification read). (finished)
4. Backend: `POST /api/v1/auth/change-password` (allowed for interns ONLY when `must_change_password = true`, and for admins anytime; verifies current password, requires different new password, revokes other tokens, audit-logged). (finished)
5. Frontend: Forgot Password page + link on LoginPage; Forced Change Password page + router guard; Admin Reset Password dialog (with one-time copyable temporary password) on `InternDetailPage`; Admin own-password change on `SettingsPage`; notification & audit labels. (finished)
6. Tests: Pest feature tests for forgot-password, admin reset, forced-change middleware guard, intern self-change block, admin password change; Vitest tests for new frontend flows. (finished)
-->

---

<!--
## 14. Phase 13 — Hardening, Testing, and Deployment Prep (finished)

### Tasks

1. Security review: authorization on every admin and intern route; rate limiting on login and scan endpoints; no sensitive fields in QR payloads or logs. (finished)
2. Input validation review on all Form Requests. (finished)
3. Confirm no endpoint allows interns to modify attendance. (finished)
4. Database integrity: foreign keys, unique constraints, indexes on `attendance_date` and `intern_id`. (finished)
5. Run the full test suite (backend and frontend). (finished)
6. Accessibility pass on scanner and dashboards. (finished)
7. Responsive check on laptop, tablet, and mobile. (finished)
8. Prepare production `.env` template and deployment notes. Do not add unnecessary services. (finished)
9. Final SRS update to match what was built. (finished)

**Approval gate 13 (final).**
-->

---

## 15. Testing Strategy (All Phases)

| Layer              | Tool               | Focus                                                          |
| ------------------ | ------------------ | -------------------------------------------------------------- |
| Backend unit       | Pest               | `SessionResolver`, `RenderedHoursCalculator`, `LateCalculator` |
| Backend feature    | Pest HTTP tests    | Auth, roles, scan flow, corrections, exports                   |
| Frontend unit      | Vitest             | Date formatting, status mapping, form schemas                  |
| Frontend component | Testing Library    | Scanner states, DTR table, forms                               |
| Manual             | Browser on Laragon | Scanner with a real camera and printed ID                      |

Every attendance and hour rule must have a test before its phase is approved.

---

## 16. Commit and Review Practice

- One branch or commit group per phase.
- Commit message format: `phase-N: short description` (for example, `phase-5: add scan service and session resolver`).
- Each phase ends with a summary: what was built, what was tested, what remains, and any open decisions.

---

## 17. Immediate Next Steps

1. Answer decisions **D1 through D9** (see Section 19 of `01-PROJECT-CONTEXT.md`). D1, D4, and D6 are needed first.
2. Approve this plan and the folder structure.
3. Begin **Phase 0** task by task. Pause at Approval Gate 0.
