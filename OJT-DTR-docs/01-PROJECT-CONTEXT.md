# DSWD OJT DTR System — Project Context

**Project:** DSWD OJT Daily Time Record (DTR) System
**Type:** Web-based attendance and DTR management system (decoupled API + SPA)
**Organization:** Department of Social Welfare and Development (DSWD), Philippines
**Status:** Planning approved in principle. Implementation not started.
**Timezone:** Asia/Manila (UTC+08:00) for all business logic and display.

---

## 1. Purpose

Digitize OJT intern attendance. Interns scan a QR code printed on their ID at a
laptop kiosk operated by the administrator. The system determines the correct
attendance action, calculates rendered hours, tracks OJT completion, and produces
printable DTRs.

### Objectives

- Replace manual OJT attendance recording with QR-based attendance.
- Provide accurate, centralized attendance records.
- Let interns monitor their own DTR and OJT progress.
- Simplify administrative attendance management.
- Calculate rendered OJT hours automatically.
- Export professional DTR reports (Excel and PDF).
- Keep attendance records reliable and traceable.

---

## 2. Users and Roles

Two roles for the MVP.

### Administrator (single account for MVP)

- Review, approve, or reject intern registrations.
- Manage intern information and OJT required hours.
- Generate intern IDs and unique QR codes; revoke or replace them.
- Customize and preview the printable ID card template.
- Operate the QR scanner page.
- View, search, and filter attendance records.
- Manually record missed attendance (with a reason).
- Correct attendance records (with a reason).
- Configure working schedules and per-date attendance arrangements.
- Manage holidays and office suspensions.
- Monitor OJT progress.
- Generate and export DTR reports.
- Manage system settings and review the audit log.

### OJT Intern

- Register and submit personal and OJT information.
- Log in after administrator approval.
- View own intern ID and QR code.
- View own daily attendance, attendance status, and recent activity.
- View completed, remaining, and overall OJT progress.

**Interns can never modify attendance records.** They can only see their own data.

---

## 3. Registration and Approval

### Registration fields

| Field              | Requirement |
| ------------------ | ----------- |
| Last Name          | Required    |
| First Name         | Required    |
| Middle Name        | Optional    |
| School             | Required    |
| Course / Program   | Required    |
| OJT Required Hours | Required    |
| Email Address      | Required    |
| Contact Number     | Optional    |
| Password           | Required    |
| OJT Start Date     | Required    |

### Account status

`Pending` → `Active` (approved), `Rejected`, or `Disabled`.

Only `Active` (approved) interns can log in to the intern area or record attendance.
`Pending` is an **account** status used before approval. It is not an OJT status. `Disabled` deactivates an account without deleting historical records.

### Workflow

1. Intern submits registration. Account is `Pending`.
2. Administrator reviews and approves or rejects.
3. On approval, the system generates a unique Intern ID and QR identifier.
4. Administrator generates and prints the intern ID card.

---

## 4. Intern ID and QR Code

### ID card contents

- DSWD logo or branding
- Intern ID number
- Full name
- School
- QR code

### QR code rules

- Each intern has exactly one active QR identifier.
- The QR payload is an opaque random identifier (for example, a UUID or random token). It must not contain personal data.
- The backend resolves the QR identifier to the intern. Scans are always validated server-side.
- QR codes must be revocable and replaceable if an ID is lost.
- Only approved and active interns' QR codes are accepted.

### ID template editor

An administrator page to customize the template: logo, background, colors, text and
element positioning, font sizes, displayed fields, QR position, and card dimensions.
The administrator must preview before printing. Template changes are audit-logged.

---

## 5. QR Attendance Scanner

Core module. The administrator generates a time-bounded public scanner URL (for example, 1 day or 4 days for Mon–Thu) and opens `/scanner` on a dedicated kiosk laptop left on the office table through the working day. The administrator can end scanning (revoke the URL/session) at any time. Interns scan their ID. **Interns never choose Time In or Time Out manually.** The backend decides the action.

- **Kiosk session isolation:** The generated URL uses a one-time claim fragment (`/scanner#k=<claim_token>`) exchanged on first activation for a device-bound Sanctum token scoped strictly to `scanner:kiosk` (with no access to `/api/v1/admin/*` or `/api/v1/auth/me`), expiring at `11:59:59 PM` (`Asia/Manila`) on the final configured day or immediately upon admin revocation.

### Sessions

Four attendance events per full day, recorded **in strict sequence** (no blank gaps between morning/afternoon pairs):

1. Morning Time In
2. Morning Time Out
3. Afternoon Time In
4. Afternoon Time Out

**Sequential resolution & credited time rules:**
- Each scan fills the **next empty session** for the intern's date arrangement (`Morning In → Morning Out → Afternoon In → Afternoon Out`).
- **Morning-absent exception:** If Morning In is blank and the first scan is at or after `afternoon_in_opens` (default `12:45 PM`), morning stays blank (absent) and the scan records **Afternoon Time In**.
- **Credited vs. recorded time:** The raw scan timestamp (`recorded_at`) is always stored unchanged in UTC for auditability. Display and hour calculations derive the credited time from the date's schedule:
  - **Morning Time In** before `morning_in_opens` (default `7:00 AM`) → credited and shown as `7:00 AM`; late if after `morning_in_late_after` (default `8:00 AM`).
  - **Morning Time Out** after `morning_out_opens` (default `12:00 PM`) → credited and shown as `12:00 PM` (never marked late). If a QR Morning Time Out is scanned after `morning_out_closes` (default `12:20 PM`), an informational **Late Out** indicator is displayed in the app UI (showing the real scan time) without blocking hours or requiring admin approval.
  - **Afternoon Time In** opens at `afternoon_in_opens` (default `12:45 PM`); scans before `afternoon_start` (default `1:00 PM`) are credited and shown as `1:00 PM`; late if after `afternoon_in_late_after` (default `1:15 PM`).
  - **Afternoon Time Out** is credited at actual time up to `day_closes` (default `7:00 PM`), with daily total capped at `max_minutes_per_day`.
- **Double-scan protection:** Minimum `min_scan_gap_minutes` (default `10` min) between `In → Out` of the same half-day; `5` seconds between `Morning Out → Afternoon In` so an intern who forgot Morning Out can immediately scan Afternoon In right after.

Example schedule (configurable, not hardcoded):

| Session            | Example Schedule                                                |
| ------------------ | --------------------------------------------------------------- |
| Morning Time In    | Credits from 7:00 AM; late after 8:00 AM                        |
| Morning Time Out   | Lunch cutoff 12:00 PM; normal out until 12:20 PM                |
| Afternoon Time In  | Opens 12:45 PM; credits from 1:00 PM; late after 1:15 PM        |
| Afternoon Time Out | Actual time up to 7:00 PM (daily cap 10h)                       |

### Validation checks (in order)

1. Current time in Asia/Manila.
2. QR identifier resolves to an active, approved intern.
3. Configured working schedule for the date.
4. Intern's attendance arrangement for the date (Full Day, Morning Only, Afternoon Only).
5. Existing attendance records for the date.
6. Eligible session and action.
7. Duplicate scan protection.

### Scanner states

| State        | Message                          |
| ------------ | -------------------------------- |
| Ready        | Waiting for Scan                 |
| Success      | Attendance Successfully Recorded |
| Invalid QR   | QR Code Not Recognized           |
| Pending      | Account Not Approved             |
| Duplicate    | Attendance Already Recorded      |
| Invalid Time | No Attendance Session Available  |
| Completed    | Today's Attendance Completed     |

After showing a result, the scanner returns to Ready automatically.

### Success confirmation shows

Intern name, action (Time In / Time Out), actual time, and session.

### Late attendance

- Record the actual time-in.
- Mark the session as Late according to the configured grace period.
- Calculate actual rendered hours.
- The system must not assume every intern renders the same hours.

### Half-day attendance

- Administrator sets a per-date arrangement: Full Day, Morning Only, or Afternoon Only.
- The scanner respects that arrangement. A Morning Only intern is never marked absent for the afternoon.

---

## 6. Attendance Management (Admin)

- View all attendance; search by name or ID; filter by date and status.
- View individual daily attendance.
- View missing or incomplete attendance.
- Add manual attendance (for forgotten IDs or scanner problems).
- Correct existing attendance.
- Every manual entry or correction requires a reason and creates an audit record.

Manual entry captures: intern, date, session, actual time, reason, administrator, and
modification timestamp.

---

## 7. Intern Dashboard

Displays:

- Required, completed, and remaining OJT hours.
- Overall progress bar (updates when valid hours are recorded or corrected).
- Today's attendance status.
- Recent attendance activity.
- Daily Time Record table (Date, AM In, AM Out, PM In, PM Out, Hours, Status).

Interns only see their own records.

---

## 8. OJT Hours and Completion

### Example

- Required: 500 hours
- Completed: 420 hours
- Remaining: 80 hours
- Progress: 84%

### OJT statuses

- **Ongoing**
- **Completed** (set automatically when completed hours reach the required hours)

### Calculation rules

- Only valid rendered hours count toward completion.
- Lunch breaks are never counted.
- Hours are computed from each scan's **credited time** (early AM In → `morning_in_opens`, late AM Out → `morning_out_opens`, early PM In → `afternoon_start`) while preserving raw `recorded_at` timestamps unchanged.
- No double-counting of sessions.
- Holidays do not automatically add hours.
- Administrative corrections recalculate totals.
- Required hours are configurable per intern.
- Calculations are based on actual attendance records and the schedule that applied on each date.

---

## 9. Schedules

Admin configures:

- Morning time-in start and deadline
- Morning time-out
- Afternoon time-in and time-out
- Daily required working hours
- Late rules and grace periods
- Applicable working days

**Schedule changes never rewrite history.** Each attendance date stores or references
the schedule version that applied to it.

---

## 10. Holidays

### Holiday types

- Regular Holiday
- Special Non-Working Holiday
- Special Working Holiday
- Local Holiday
- Office Suspension

### Workflow

1. System detects announced PH holidays via Nager.Date (monthly scheduled check + manual admin check button) and saves them as `pending` candidates.
2. Admin confirms, edits, or dismisses each candidate.
3. Confirmed holidays apply to the attendance calendar.

Admin can also add, edit, and remove holidays manually (covering local holidays, Eid proclamations, and sudden office suspensions) and choose whether attendance is required or counts toward hours. For MVP, confirmed holidays apply to all interns (per-intern scope is deferred post-MVP).

### Holiday rules

- Confirmed holidays never automatically mark interns absent.
- Holidays appear in the DTR calendar.
- Holiday hours do not count toward OJT completion unless the admin overrides.
- Special working holidays require attendance when applicable.

Do not rely only on hardcoded holiday dates.

---

## 11. DTR Reports

Formats: **Excel (.xlsx)** and **PDF**.

- Individual intern DTR.
- Multi-intern reports.
- Filter by date range and intern.
- Total rendered hours, attendance status, incomplete attendance.
- Printable layout for official recordkeeping, with intern information, daily records,
  daily and total rendered hours, and signature fields.

---

## 12. Admin Dashboard

- **Summary cards:** Total Interns, Pending Approvals, Approved Interns, Ongoing Interns.
- **Attendance today:** Present, Late, Absent, Incomplete.
- **Other sections:** Total rendered hours, OJT progress overview, attendance calendar,
  recent activity, recent records, upcoming confirmed holidays, QR scanner status.

---

## 13. Audit Trail

Log every administrative action:

- Registration approval or rejection
- Intern information changes
- Attendance corrections and manual entries
- Schedule changes
- Holiday additions and changes
- ID template changes
- Intern status changes (including QR revoke/replace)

Each record stores: administrator, action, affected record, previous value, new value,
reason, and timestamp. **The audit log is append-only.** No ordinary admin operation
can edit or delete it.

---

## 14. Design System

Reference: the attached DSWD dashboard image is the primary visual direction.
Modern, minimal, professional government portal. Avoid oversized cards, heavy
gradients, and decorative clutter.

### Colors

| Token             | Hex       | Usage                                |
| ----------------- | --------- | ------------------------------------ |
| Primary Blue      | `#003DA5` | Primary buttons, active icons, links |
| Dark Navy         | `#172554` | Headings, primary text               |
| Accent Red        | `#CE1126` | DSWD branding, important alerts      |
| Accent Yellow     | `#FCD116` | Highlights, holiday accents          |
| Background        | `#F4F7FC` | App background                       |
| Surface           | `#FFFFFF` | Cards, panels, sidebar               |
| Secondary Text    | `#64748B` | Supporting text                      |
| Border            | `#E2E8F0` | Borders, dividers                    |
| Active Background | `#E8F0FF` | Active sidebar item                  |
| Sidebar Text      | `#334155` | Navigation labels                    |

Status colors: Success/Present `#16A34A`, Warning/Late `#F59E0B`,
Danger/Absent `#DC2626`, Information `#2563EB`, Holiday `#CE1126`.

### Layout rules

- **Sidebar is white, not blue.** DSWD logo sits directly at the top with no colored container.
- Same sidebar style for admin and intern; navigation items differ by role.
- White top header with system title, page subtitle, notifications, and profile dropdown.
- Blue-gray page background, white cards, light borders, 10–14px radius.
- Font: Inter. Icons: Lucide only.
- Primary buttons: DSWD blue. Secondary: white with border. Destructive: red.
- Admin scanner page optimized for laptop. Intern dashboard usable on mobile.
- Light theme first. Dark mode is a later iteration.

---

## 15. MVP Scope

| Priority | Module                          |
| -------- | ------------------------------- |
| High     | Authentication and registration |
| High     | Registration approval           |
| High     | Intern ID and QR generation     |
| High     | QR attendance scanner           |
| High     | Attendance validation           |
| High     | Intern dashboard                |
| High     | DTR management                  |
| High     | OJT hours calculation           |
| Medium   | Schedule management             |
| Medium   | Manual attendance               |
| Medium   | Attendance corrections          |
| Medium   | ID template editor              |
| Medium   | Holiday management              |
| Medium   | DTR Excel and PDF export        |
| Medium   | Admin dashboard                 |
| Medium   | Audit trail                     |

Do not add features outside this list without approval.

---

## 16. Business Rules (Authoritative)

1. Only approved interns can record attendance.
2. Each intern has one active QR identifier.
3. A QR scan records at most one valid attendance action.
4. The action follows the strict sequential order (`Morning In → Morning Out → Afternoon In → Afternoon Out`) based on the schedule, arrangement, and existing records for that date (skipping to Afternoon In only when Morning In is blank at or after `afternoon_in_opens`).
5. A full working day has four attendance events.
6. Half-day arrangements are controlled by the administrator.
7. Rendered hours are calculated from credited timestamps derived from immutable raw scan timestamps and the date's schedule.
8. Lunch breaks are never counted.
9. Late attendance must be identified.
10. Interns cannot modify attendance records.
11. Manual entries and corrections require a reason and an audit record.
12. Holidays require administrator confirmation before taking effect.
13. Holidays never generate absences automatically.
14. Only valid rendered hours count toward OJT completion.
15. Historical records remain traceable.
16. All business logic uses Asia/Manila.
17. Required OJT hours are configurable per intern.
18. Schedule changes never silently alter history.
19. Administrative modifications are logged.
20. OJT completion is determined automatically from accumulated valid hours.

---

## 17. Technology Stack (Confirmed)

| Layer             | Choice                                                     |
| ----------------- | ---------------------------------------------------------- |
| Backend           | Laravel (latest supported), REST JSON API                  |
| Frontend          | React + TypeScript, built with Vite (SPA)                  |
| Database          | MySQL                                                      |
| Local environment | Laragon (Windows): Apache/Nginx, PHP, MySQL, Node.js       |
| Auth              | Laravel Sanctum (see Decision D1)                          |
| Styling           | Tailwind CSS + shadcn/ui, Lucide icons                     |
| Server state      | TanStack Query                                             |
| Routing           | React Router                                               |
| Forms             | React Hook Form + Zod                                      |
| QR scanning       | Browser camera scanner library (for example, html5-qrcode) |
| Excel export      | maatwebsite/excel (PhpSpreadsheet)                         |
| PDF export        | barryvdh/laravel-dompdf                                    |
| Testing           | Pest (backend), Vitest + Testing Library (frontend)        |

The backend and frontend are **separate applications** in separate folders, each with
its own dependencies, environment file, and install step. The frontend talks to the
backend only through the HTTP API.

---

## 18. Architecture Principles

- Backend is the **single source of truth** for attendance validation and hour calculation.
- The frontend never calculates official hours or decides attendance actions.
- Business logic lives in service classes, not controllers.
- Controllers only validate input (Form Requests), authorize, call services, and return resources.
- Attendance writes run inside database transactions with unique constraints to block duplicates.
- Attendance events are stored as immutable raw logs. Daily summaries are derived from them.
- Corrections create new events that reference the original. Originals are never overwritten.
- Timestamps are stored in UTC and rendered in Asia/Manila.

---

## 19. Open Decisions

These must be resolved before the relevant phase begins. Do not assume answers.

| ID  | Decision                                                                                                                                                                                                     | Needed by |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| D1  | **Resolved:** Sanctum Bearer token (`personal_access_tokens`, `Authorization: Bearer <token>`).                                                                                                              | Phase 1   |
| D2  | **Resolved:** Mark Late if scan time is strictly after (`late_after` + `grace_minutes`) for both Morning Time In and Afternoon Time In; actual timestamp is always recorded.                                 | Phase 4   |
| D3  | **Resolved:** Flex make-up capped at `max_minutes_per_day` (e.g. `600` min): late interns may stay until `day_closes` to make up missed time; lunch excluded, daily total capped at `max_minutes_per_day`.   | Phase 4   |
| D4  | **Resolved:** Default compressed workweek `Mon–Thu` (admin-configurable to include Fri, etc.), `10 hours/day` (`600` min), flex window `7:00–8:00 AM` to `12:00 PM` and `1:00 PM` to `6:00–7:00 PM`.         | Phase 3   |
| D5  | **Resolved:** Nager.Date free JSON API (`https://date.nager.at/api/v3/PublicHolidays/{year}/PH`), monthly auto-check + manual admin check button, plus manual admin holiday entry. All-intern scope for MVP. | Phase 9   |
| D6  | **Resolved:** Plain random 64-char opaque token (server-side DB lookup only, no PII, instant revocation).                                                                                                   | Phase 4   |
| D7  | **Resolved:** Portrait CR80 default (`54mm × 86mm`, editable in template settings), A4 multi-card print sheet with cut guides, built-in DSWD logo + optional PNG/SVG/JPG upload with visibility/size/position controls. | Phase 10  |
| D8  | **Resolved:** Online-only scanner. Show a clear network error state if the backend is unreachable; no offline queue.                                                                                         | Phase 4   |
| D9  | **Resolved:** Interns may submit attendance correction requests (date, session, requested time, reason); admins review and approve (creating an audited manual/correction scan) or reject with reason. Interns still cannot directly modify attendance. | Phase 6   |

---

## 20. Working Rules for Development

- Work task by task. Do not implement the whole system in one pass.
- Each task: state objective → list files → explain approach → implement → test → summarize.
- Wait for explicit approval before each major phase.
- If a business rule is unclear, ask. Do not guess attendance or hour logic.
- Write tests for every attendance and hour calculation before relying on it.
- Avoid unnecessary infrastructure, packages, and abstractions.

---

## 21. Implemented Extensions (Approved Change Requests)

In addition to the core MVP modules in §15, the following approved extensions are implemented and tested in the system:

- **Sequential scan resolution & credited times:** Strict `Morning In → Morning Out → Afternoon In → Afternoon Out` progression with schedule-based credited timestamps while preserving immutable raw scan timestamps.
- **Standalone kiosk scanner URL & session management:** Secret-code kiosk mode (`/scanner/:code`) with admin scanner management, failed-scan audit review, scan verification photo capture, and greeting display.
- **Intern profile photos:** Required compressed photo upload on registration with private signed URL streaming and admin replacement.
- **Assigned offices & section/unit:** Admin-managed DSWD offices/divisions table (deactivate-only) with required office selection on registration and audited admin reassignment + optional section/unit.
- **Attendance correction & leave requests:** Intern-submitted correction requests (with reference numbers and admin single/bulk approval) and leave/excused absence requests (with supporting document upload and admin review).
- **Logbook import & missing attendance tracking:** Admin CSV/logbook bulk attendance import and missing time-out/in review view.
- **In-app notifications:** Database-backed real-time notifications for admins and interns across registrations, flagged scans, correction/leave requests, admin attendance updates, QR status changes, and password reset requests.
- **Local database backups:** Scheduled weekday + manual admin database ZIP backups stored privately with retention cap and audited download.
- **Password recovery, admin reset & forced password change:** Rate-limited anti-enumeration forgot-password request (in-app admin notification, no email server required), audited admin password reset issuing a one-time temporary password (generated or custom) that revokes active intern sessions and enforces `must_change_password` on next login, voluntary intern self-changes blocked, and admin own-password rotation in Settings.
- **Production deployment preparation:** Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `HSTS`), route-level throttling, production `.env` templates (`backend/.env.production.example`, `frontend/.env.production.example`), and `OJT-DTR-docs/05-DEPLOYMENT-GUIDE.md`.
