# DSWD OJT DTR System — System Documentation

> **Basis of this document:** Written from the source code in `backend/` (Laravel migrations, models, services, routes) and `frontend/` (React pages, router, navigation) as found in the repository. Interface labels are quoted from the frontend source. Where the code and project planning docs differ, the code is treated as the source of truth (see [Section 5](#5-implementation-status-and-documentation-findings)).
>
> **Screenshots:** None are included. The application was not run for this document, and no screenshots were fabricated.

## Table of Contents

1. [About the System](#1-about-the-system)
   - [1.1 Who](#11-who)
   - [1.2 What](#12-what)
   - [1.3 Why](#13-why)
   - [1.4 Objectives](#14-objectives)
   - [1.5 Scope and Limitations](#15-scope-and-limitations)
2. [Technology Stack](#2-technology-stack)
3. [User Manual](#3-user-manual)
   - [A. Administrator Manual](#a-administrator-manual)
   - [B. Intern Manual](#b-intern-manual)
4. [Database Schema](#4-database-schema)
   - [4.1 Database Overview](#41-database-overview)
   - [4.2 Entity Relationship Diagram](#42-entity-relationship-diagram-erd)
   - [4.3 Table Documentation](#43-table-documentation)
   - [4.4 Database Relationships](#44-database-relationships)
5. [Implementation Status and Documentation Findings](#5-implementation-status-and-documentation-findings)

---

## 1. About the System

### 1.1 Who

| Stakeholder | Role in the system |
| --- | --- |
| **Administrator** (`role = admin`) | DSWD staff who approve intern registrations, manage intern records, run the QR scanner, correct attendance, maintain schedules and holidays, generate DTR reports, and review the audit log. |
| **Intern** (`role = intern`) | OJT interns who register, wait for approval, then view their dashboard, QR ID pass, and Daily Time Record (DTR). Interns cannot modify attendance records. |
| **Scanner kiosk device** | A tablet or phone authorised by an administrator through a time-limited link. It only records QR scans. |
| **Other stakeholders** | DSWD supervisors and HR personnel who use the printed or exported DTRs; academic evaluators; future developers. |

### 1.2 What

The **DSWD OJT DTR System** is a web application for managing On-the-Job Training (OJT) interns at DSWD (the project's interface text refers to DSWD Region 10 offices). It has two parts:

- A **REST API** built with Laravel (`backend/`).
- A **single-page web application** built with React and TypeScript (`frontend/`).

Its primary purpose is to record intern attendance by **QR code scanning** and to compute each intern's rendered hours, OJT progress, and Daily Time Record. The backend validates every scan and computes all official hours. The frontend only displays results.

### 1.3 Why

Based on the system's design, it addresses these problems:

- **Manual, paper-based attendance** is error-prone and hard to total. The system records scans with timestamps and computes rendered hours automatically.
- **Accountability for changes.** Raw attendance scans are never overwritten. Corrections are added as new records that reference the original, and administrator actions are written to an append-only audit log.
- **Varying duty arrangements.** Interns may be assigned full-day, morning-only, or afternoon-only duty, and holidays and schedule changes affect credited time. The system models these.
- **Controlled onboarding.** Intern accounts require administrator approval before they can sign in or use QR attendance.

### 1.4 Objectives

1. Provide a controlled registration and approval process for OJT interns.
2. Issue each approved intern a unique intern code and an opaque QR code for attendance.
3. Record four daily sessions (Morning In, Morning Out, Afternoon In, Afternoon Out) by QR scan, with administrator manual entry and correction available.
4. Compute rendered hours and OJT completion on the server.
5. Provide interns with a read-only view of their progress and DTR, and administrators with printable PDF and Excel DTR reports.
6. Maintain an audit trail of administrative actions.

### 1.5 Scope and Limitations

**In scope (implemented):** registration and approval; intern profile management; offices and divisions; QR code issuance, replacement, and revocation; printable ID card with a customisable template; kiosk QR scanner; attendance viewing, manual entry, correction, and half-day or special-duty arrangements; versioned work schedules; holidays (including detection through Nager.Date); DTR reports (PDF and Excel); intern dashboard, DTR, and ID page; audit log.

**Out of scope or limitations (from the code):**

- No scanning from the intern interface. Interns do not record their own attendance.
- No in-app notifications or activity feed. The admin Settings page shows "Notification Alerts — Coming soon".
- No offline scanning. The scanner needs a network connection (planning decision D8).
- No password reset or email verification flow in the routes. `password_reset_tokens` and `email_verified_at` exist only as default Laravel schema.
- No dedicated page for administrators to create other administrator accounts. An admin is created by `AdminSeeder`.
- Interns cannot edit their own profile or request corrections. The Profile page directs them to contact the administrator.
- The Settings page is read-only.
- Holiday sync is limited to Philippine holidays from Nager.Date.

---

## 2. Technology Stack

Versions are the resolved versions in `composer.lock`, or the declared ranges in `composer.json` / `frontend/package.json`. Local runtime: PHP 8.4.25, Node.js v24.11.1.

### 2.1 Backend

| Technology | Version | Purpose and role |
| --- | --- | --- |
| PHP | `^8.3` required (8.4.25 locally) | Server language. |
| Laravel Framework | v13.46.0 (`^13.17`) | REST API, routing, Eloquent ORM, migrations, validation (Form Requests), scheduler, rate limiting. |
| Laravel Tinker | `^3.0` | Interactive console. |
| Laravel Scheduler (`holidays:detect`) | Built in | Runs `holidays:detect` monthly on day 1 at 02:00 (`routes/console.php`). |
| Application services | — | Business logic in `app/Services` (attendance, hours, QR, holidays, reports, audit). |

### 2.2 Frontend

| Technology | Version | Purpose and role |
| --- | --- | --- |
| React / React DOM | `^19.3.1` | UI library. |
| TypeScript | `~6.0.3` | Typed JavaScript. |
| Vite | `^8.4.0` | Dev server and bundler (`@vitejs/plugin-react` `^6.3.0`). |
| React Router DOM | `^7.18.7` | Client-side routing. |
| TanStack React Query | `^5.108.7` | Server-state fetching and caching. |
| React Hook Form | `^7.93.0` | Form state; with `@hookform/resolvers` `^7.0.12`. |
| Zod | `^4.6.7` | Form schema validation. |
| `html5-qrcode` | `^2.3.9` | Camera-based QR scanning in the kiosk scanner. |
| `qrcode.react` | `^4.2.0` | Renders QR codes on ID cards. |
| `@fullcalendar/react` | `^7.1.5` | Calendar library dependency (see note in [Section 5](#5-implementation-status-and-documentation-findings)). |
| `temporal-polyfill` | `^1.0.9` | Date/time handling for the holiday calendar. |

### 2.3 Database

| Technology | Version | Purpose and role |
| --- | --- | --- |
| MySQL | Not pinned (Laragon local) | Configured connection in `backend/.env` (`DB_CONNECTION=mysql`). |
| SQLite | — | Default in `.env.example` (`DB_CONNECTION=sqlite`). |
| Eloquent ORM / Migrations | Laravel 13 | Schema and data access. |

### 2.4 Authentication and Authorization

| Technology | Version | Purpose and role |
| --- | --- | --- |
| Laravel Sanctum | v4.5.0 | Bearer personal access tokens (`personal_access_tokens`). Token abilities: `session:web`, `admin:full`, `scanner:claim`, `scanner:kiosk`. |
| Custom middleware | — | `EnsureAccountApproved` (alias `approved`), `EnsureRole` (alias `role`), `EnsureTokenAbility`, `SecurityHeaders`. |
| Rate limiters | — | `auth-login` (5/min per email+IP, 20/min per IP), `auth-register` (5 per 15 min per email+IP, 10/hour per IP), `scanner-claim` (10/min per IP). |
| Browser token storage | — | The frontend stores the login token in `localStorage` (`frontend/src/lib/api/client.ts`). |

### 2.5 UI/UX and Styling

| Technology | Version | Purpose and role |
| --- | --- | --- |
| Tailwind CSS (`@tailwindcss/vite`) | `^4.3.5` | Utility-first styling. |
| shadcn (CLI), `@base-ui/react` | `^4.24.1`, `^1.9.0` | Component primitives in `src/components/ui`. |
| `class-variance-authority`, `cn`, `tw-animate-css` | `^0.7.1`, `^0.5.2`, `^1.4.0` | Component variants, class merging, animations. |
| `lucide-react` | `^1.89.0` | Icons. |
| `@fontsource-variable/inter` | `^5.3.1` | Inter font. |

### 2.6 Libraries and Dependencies (Backend)

| Library | Version | Purpose and role |
| --- | --- | --- |
| `barryvdh/laravel-dompdf` | v3.1.2 | PDF DTR generation (`DtrPdfExporter`). |
| `maatwebsite/excel` | 4.0.7 | Excel DTR export (`DtrExcelExporter`). |

### 2.7 Development Tools and Environment

| Tool | Version | Purpose and role |
| --- | --- | --- |
| Pest (`pestphp/pest`, `pest-plugin-laravel`) | v4.7.8, `^4.1` | Backend tests (feature and unit tests in `backend/tests`). |
| PHPUnit | `^12.5.12` | Test runner used by Pest. |
| Laravel Pint | `^1.27` | PHP code style. |
| Laravel Pail, Collision, Mockery, FakerPHP | `^1.2.5`, `^8.6`, `^1.6`, `^1.23` | Log tailing, error output, test doubles, fake data. |
| Vitest, Testing Library (`react`, `user-event`, `jest-dom`), jsdom | `^5.1.2`, `^16.3.3`, `^14.6.14`, `^8.0.0`, `^31.0.1` | Frontend tests. |
| ESLint, `typescript-eslint` and plugins | `^10.15.0`, `^8.73.0` | Linting. |
| Laragon, Composer, npm | — | Local environment. The docs and `.env` use MySQL on `127.0.0.1:3306`. |

### 2.8 Other Integrations

| Integration | Purpose |
| --- | --- |
| **Nager.Date** public holiday API (`HolidayDetectionService`, source `nager_date`) | Fetches announced Philippine holidays as candidates for administrator confirmation. |
| **Timezone** | `APP_TIMEZONE=UTC` for storage. Business logic and display use `Asia/Manila`. |

---

## 3. User Manual

**General notes**

- The login page is `/login`. After sign-in, administrators go to `/admin` and interns go to `/intern`.
- All attendance times shown are in Asia/Manila time.
- Most administrative changes require a **reason** (usually at least 5 characters), which is saved to the audit log.

### A. Administrator Manual

#### A.1 Signing In

**Purpose:** Access the administrator portal.

1. Open the system URL. The login page appears.
2. Enter your **Email address** (placeholder `name@example.com`) and **Password**. The eye icon shows or hides the password.
3. Submit the form.
4. The system shows "Signing in..." and opens the **Dashboard**.

*Result:* A rejected or disabled account cannot sign in. Repeated failed attempts are rate-limited (5 per minute per email and IP). The administrator account is created through `AdminSeeder`; there is no registration page for administrators.

#### A.2 Navigating the Portal

The sidebar contains:

| Menu | Sub-items | Page |
| --- | --- | --- |
| Dashboard | — | Registration and OJT overview |
| QR Scanner | — | Kiosk management and live logs |
| Interns | All Interns, Registrations, Offices, ID Template | Intern management |
| Attendance | Daily Attendance, Schedules, Holidays | Attendance operations |
| Reports | — | DTR PDF/Excel |
| Audit Log | — | Read-only action history |

The Settings page is at `/admin/settings`. It is not listed in the sidebar navigation items. The sidebar can be collapsed with "Collapse sidebar".

#### A.3 Viewing the Dashboard

**Purpose:** See a summary of intern registrations and OJT status.

1. Select **Dashboard**. The heading reads "Hi *your name*".
2. Review the cards: **Total Interns**, **Pending Approvals**, **Active Accounts**, **Ongoing OJT**. Each card links to the related list.
3. Review the **Intern Records** panel (recently approved interns and their OJT status). Select **See all** to open the intern list.

#### A.4 Reviewing and Approving Registrations

**Purpose:** Activate intern accounts.

1. Go to **Interns → Registrations**.
2. Use the filters **Pending**, **Approved**, **Rejected**, or **All**.
3. Review the applicant's details (school, course, required OJT hours, start date).
4. To approve, choose the approve action. The **Approve registration** dialog opens. Confirm the details and submit.
5. To reject, choose the reject action. Enter a reason and confirm.

*Result on approval:* The account status becomes `active`. An intern code in the format `OJT-<year>-<profile id, 4 digits>` (for example `OJT-2026-0007`) is assigned, and an active QR code is issued automatically. *Result on rejection:* The status becomes `rejected` and the reason is stored. Both actions are written to the audit log.

#### A.5 Managing Interns

**Purpose:** View and edit intern information.

1. Go to **Interns → All Interns**.
2. Filter by **Account** (Active, Disabled), **OJT Status** (Ongoing, Completed), or **Office**, and search for an intern.
3. Open an intern to see the profile page.
4. Edit **Personal Information**, **Academic Details**, and **OJT Program** (required hours, start date, expected end date). Select **Save changes**, or **Reset** to discard. Changes are audit-logged. The email address is read-only.
5. To change the office, use the **Office Assignment** panel and **Edit**. Select an office, enter a **Reason for change**, and select **Save Assignment**.
6. To block or restore access, use **Account Access**: **Deactivate account** or **Reactivate account**. A reason is required. Attendance records are kept.

#### A.6 Managing Offices and Divisions

1. Go to **Interns → Offices** ("Offices & Divisions").
2. Select **Add Office** and enter the **Office / Division Name**.
3. Use **Rename**, **Deactivate**, or **Activate** on an existing office.

*Result:* Deactivated offices no longer appear in the registration dropdown. Existing intern assignments are kept.

#### A.7 Intern ID Card and QR Code

**Purpose:** Print ID cards and control QR codes.

1. Open an intern's profile and select **ID Card & QR**.
2. The **Intern ID Card & QR** page shows the card preview and **QR Code Controls** (QR status, issued time, issuer). The QR payload is an opaque 64-character token with no personal data.
3. Select **Print ID Card** to print.
4. Select **Generate QR** if none is active, **Replace QR** to issue a new one, or **Revoke QR**. Enter a reason (at least 5 characters), for example "Lost ID card".
5. To change the card design, select **Customize Template**. This opens the **ID Template Editor** (also under **Interns → ID Template**). The editor supports a logo upload or removal, a change note, **Print Card**, and a reset that restores the default 54 × 86 mm card.

*Result:* Replacing or revoking a QR code takes effect immediately and is audit-logged. The account must be active to issue or replace a QR code.

#### A.8 Operating the QR Scanner

**Purpose:** Authorise a kiosk device that scans intern QR codes.

*Part 1 — Administrator, on the QR Scanner page*

1. Go to **QR Scanner**. The **Kiosk Scanner** panel shows the status: **Active**, **Pending Claim**, or **Inactive**.
2. Under **Session Duration**, choose **1 Day**, **4 Days**, **7 Days**, or **Custom** (1–30 days).
3. Select **New Link**. An **Activation Link** appears (single use).
4. Select **Copy Link**, or scan the link with the kiosk tablet or phone camera.
5. To stop, select **End Scanning**, then confirm.

*Part 2 — Kiosk device*

1. Open the link (`/scanner/<key>`). The device claims the session.
2. The kiosk shows a greeting, the current session label (for example "AM Time In", "Lunch Break • AM Out Only", "Non-Working Day", "Outside Hours"), and a camera view.
3. The intern presents their QR code. The server decides which session to record, in order: Morning In → Morning Out → Afternoon In → Afternoon Out.
4. A status screen shows the result: **Recorded**, **Duplicate**, **Completed**, **Not Approved**, **Outside Window**, or **Invalid QR**. A scan can also be marked **Late**.

*Result:* The link expires at 11:59 PM (Asia/Manila) on the last selected day. While a kiosk session is active, the device is locked to the scanner page.

*Part 3 — Live Attendance Logs:* Back on the QR Scanner page, use the tabs (**Total Scans**, recorded, late, **Issues**), the search box ("Search intern name or code..."), and **All Sessions** to review recent scans. Select **Refresh** to reload.

#### A.9 Daily Attendance, Manual Entries, and Corrections

**Purpose:** Review attendance and fix missing or wrong scans.

1. Go to **Attendance → Daily Attendance**.
2. On the **Attendance Records** tab, search by name or intern ID, choose a date, choose a status (**Present**, **Late**, **Incomplete**, **Absent**), or tick **Incomplete only**. Select **Clear** to reset.
3. Select **View day** to open an intern's daily view with the individual scans.
4. To record a missed scan, select **Add Manual Entry**. In **Add Manual Attendance Entry**, choose the active **Intern**, **Work Date**, **Session**, and **Time (Asia/Manila)**, and enter a **Reason** (at least 5 characters). Submit.
5. To fix a scan, open the day and use the correct action. In **Correct Attendance Scan**, enter the **New Time**, or tick **Void this scan instead of changing time**, and give a reason.
6. The **Missing / Incomplete** tab lists active interns with missing sessions for a date. Use **Add Manual** on a row.
7. To assign half-day or special duty, select **Set Half-Day / Special Duty**. In the dialog, set **Apply To** (**One Intern** or **By School**), **Start Date**, optional **End Date**, an optional **Reason**, and the **Duty Session** (**Full Day**, **Morning Only**, **Afternoon Only**).

*Result:* Original scans are never overwritten. A manual entry or correction adds a new record that references the original, and both old and new values are audit-logged. Hours are recomputed by the server.

#### A.10 Managing Work Schedules

1. Go to **Attendance → Schedules** ("Work Schedules").
2. Select **New Schedule Version**.
3. Fill in **Version Name**, **Effective From**, **Working Days**, and the time windows: **Morning Start (Credits From)**, **Morning Late After**, **Lunch Start (AM Out Cutoff)**, **Normal Morning Out Until**, **Afternoon In Opens**, **Afternoon Start (Credits From)**, **Afternoon Late After**, **Afternoon Out Opens**, **Day Closes**. Then set **Grace Minutes**, **Required Hours / Day**, optional **Max Hours / Day**, and an optional **Reason / Memo Reference**.
4. Save. The new version is applied from the effective date.

*Result:* Past versions are read-only. Each attendance date uses the latest version effective on or before that date, so history is not rewritten. The system shows the **Active** version.

#### A.11 Managing Holidays

1. Go to **Attendance → Holidays**. The page has the tabs **Calendar**, **Pending Holidays**, and **Confirmed Holidays**.
2. Select **Check for Holidays** to fetch announced Philippine holidays from Nager.Date. The system also runs this check monthly.
3. On **Pending Holidays**, select **Confirm** or **Dismiss** for each candidate. Candidates affect attendance only after confirmation.
4. To add a holiday manually, select **Add Holiday**. Choose the **Holiday Type** (Regular Holiday, Special Non-Working Holiday, Special Working Holiday, Local Holiday, Office Suspension), enter the **Holiday Name**, and set the attendance-required and counts-toward-hours options, notes, and reason.
5. Edit, disable, or delete holidays from **Confirmed Holidays** or the **Calendar**.

*Result:* Holiday changes are audit-logged. Scans on a non-crediting holiday are excluded from OJT completion totals.

#### A.12 Monitoring Progress and Hours

Rendered hours and OJT status are computed by the server. Administrators see them as follows:

1. **Daily Attendance** shows each day's status and credited time.
2. **All Interns** and the **Dashboard** show each intern's OJT status (**Ongoing** or **Completed**).
3. Status changes to **Completed** automatically when credited minutes reach the required minutes.

#### A.13 Generating DTR Reports

1. Go to **Reports** ("DTR Reports").
2. Select interns (search by name, ID code, or school; **Select All**, **Clear**).
3. Set **From Date** and **To Date**, or use **This Month**, **Last Month**, or **Last 15 Days**. The end date must not be before the start date.
4. Choose the format: **PDF** or **Excel (.xlsx)**.
5. For PDF, select **Preview PDF** to preview, then **Download PDF**. Excel is downloaded directly.

#### A.14 Audit Log

1. Go to **Audit Log**. It is an append-only record.
2. Filter by **Action**, **Administrator**, **From Date**, and **To Date**. Select **Clear Filters** to reset.
3. Select a row to see the **Field / Before / After** detail.

#### A.15 Settings

The **Settings** page is read-only. It shows **Account Profile**, **System Defaults** (including the official time zone, Asia/Manila), a **Notification Alerts** item marked **Coming soon**, and a **Sign out** button.

### B. Intern Manual

#### B.1 Registering an Account

**Purpose:** Request an intern account.

1. On the login page, choose the registration link. The **Intern Registration** form opens (`/register`).
2. **Step 1 — Profile & Contact:** upload a **Profile photo** (JPG, PNG, or WebP, max 2 MB, required). Enter **First name**, **Middle name** (optional), **Last name**, **School / University**, **Course / Program**, **Assigned Office / Division**, and **Contact Number** (optional). Select **Continue**.
3. **Step 2 — OJT & Account:** enter **Required OJT hours** (1–5000), **OJT start date**, optional expected end date, **Email address**, **Password** (minimum 8 characters), and **Confirm password**.
4. Select **Submit registration**.
5. The **Pending Approval** page appears: "Your registration is pending approval." It shows the steps **Submitted → Admin review → Portal access**.

*Result:* The account status is `pending`. The intern cannot sign in until an administrator approves it. If rejected, the account cannot sign in.

#### B.2 Signing In

1. Open the login page and enter your **Email address** and **Password**.
2. Select the sign-in button. The **My OJT Dashboard** opens.

#### B.3 Viewing the Dashboard

1. After sign-in, the **My OJT Dashboard** appears (sidebar: **Dashboard**).
2. **OJT Progress** shows the progress bar with **Required**, **Remaining**, and **Completed** hours.
3. The **Daily Time Record** section shows **AM IN**, **AM OUT**, **PM IN**, and **PM OUT** for today, and "Credited today".
4. **Latest Records** lists recent days. Select **View full DTR** to open the full record.

#### B.4 ID Card and QR Code ("My ID & QR")

1. Select **My ID & QR** (`/intern/profile`).
2. A lanyard-style ID card appears. Click it to flip it.
3. The page shows profile details (**School**, **Course / Program**, **Email Address**, **Contact Number**, **Required OJT Hours**, **OJT Start Date**) and an **Attendance Pass** panel (**QR Pass Issued**, **Issued By**).
4. If the QR is revoked, the page says to contact the DSWD administrator for a replacement.

*Result:* Interns present the QR code at the scanner kiosk. The profile is read-only. Updates go through the administrator.

#### B.5 Daily Time Record (Attendance History)

1. Select **Daily Time Record**.
2. Set **From date** and **To date**, or use **This Month** or **Last 30 Days**. **Reset** restores the default.
3. Review each day's sessions, status (**Present**, **Late**, **Incomplete**, **Absent**, **Holiday**, **In Progress**, **Not Started**, **Non-Working Day**), and the **Total Credited Hours**.
4. Select **Print official DTR for *month*** to print the DTR.

#### B.6 Recording Attendance

Interns do **not** record attendance from their own account. Attendance is recorded when the QR code is scanned at the kiosk, or when an administrator adds a manual entry.

#### B.7 Activities and Notifications

**Not yet implemented.** The code has no intern activity feed or notification page.

---

## 4. Database Schema

### 4.1 Database Overview

| Item | Value |
| --- | --- |
| DBMS | MySQL (`DB_CONNECTION=mysql`, host `127.0.0.1`, port `3306`) |
| Database name (`backend/.env`) | `ojt_dtr_db` |
| Database name (project docs) | `dswd_ojt_dtr` (see [Section 5](#5-implementation-status-and-documentation-findings)) |
| Template default (`.env.example`) | SQLite |
| Storage timezone | UTC (`APP_TIMEZONE=UTC`). Business logic and display use Asia/Manila. |
| ORM | Eloquent, with 20 migration files |

The schema has three groups:

- **Identity:** `users`, `intern_profiles`, `offices`, `personal_access_tokens`.
- **Attendance:** `work_schedules`, `attendance_arrangements`, `attendance_days`, `attendance_scans`, `qr_codes`, `holidays`, `holiday_candidates`.
- **Support:** `audit_logs`, `id_templates`, and Laravel framework tables (`password_reset_tokens`, `sessions`, `cache`, `jobs`).

### 4.2 Entity Relationship Diagram (ERD)

The diagram shows foreign-key relationships and the polymorphic `audit_logs.subject`, which has no database foreign key.

```mermaid
erDiagram
    USERS ||--o| INTERN_PROFILES : "has profile (user_id)"
    USERS |o--o{ INTERN_PROFILES : "approves (approved_by)"
    OFFICES |o--o{ INTERN_PROFILES : "assigned (office_id)"
    INTERN_PROFILES ||--o{ QR_CODES : "owns"
    USERS ||--o{ QR_CODES : "issues (issued_by)"
    USERS |o--o{ QR_CODES : "revokes (revoked_by)"
    INTERN_PROFILES ||--o{ ATTENDANCE_DAYS : "has"
    WORK_SCHEDULES ||--o{ ATTENDANCE_DAYS : "applies to"
    ATTENDANCE_DAYS ||--o{ ATTENDANCE_SCANS : "contains"
    QR_CODES |o--o{ ATTENDANCE_SCANS : "used by"
    USERS |o--o{ ATTENDANCE_SCANS : "records (recorded_by)"
    ATTENDANCE_SCANS |o--o{ ATTENDANCE_SCANS : "corrects (corrects_scan_id)"
    INTERN_PROFILES ||--o{ ATTENDANCE_ARRANGEMENTS : "has"
    USERS ||--o{ ATTENDANCE_ARRANGEMENTS : "sets (set_by)"
    USERS ||--o{ WORK_SCHEDULES : "creates (created_by)"
    USERS |o--o{ HOLIDAYS : "creates (created_by)"
    HOLIDAYS |o--o{ HOLIDAY_CANDIDATES : "confirmed as (holiday_id)"
    USERS |o--o{ HOLIDAY_CANDIDATES : "reviews (reviewed_by)"
    USERS |o--o{ ID_TEMPLATES : "updates (updated_by)"
    USERS |o--o{ AUDIT_LOGS : "performs (user_id)"
    USERS |o--o{ SESSIONS : "user_id (no FK constraint)"

    USERS {
        bigint id PK
        string name
        string email UK
        string password
        string role
        string account_status
    }
    OFFICES {
        bigint id PK
        string name UK
        boolean is_active
    }
    INTERN_PROFILES {
        bigint id PK
        bigint user_id FK
        string intern_code UK
        bigint office_id FK
        bigint approved_by FK
        string ojt_status
    }
    QR_CODES {
        bigint id PK
        bigint intern_profile_id FK
        string token UK
        timestamp revoked_at
    }
    WORK_SCHEDULES {
        bigint id PK
        string name
        date effective_from
        bigint created_by FK
    }
    ATTENDANCE_ARRANGEMENTS {
        bigint id PK
        bigint intern_profile_id FK
        date work_date
        string arrangement
        bigint set_by FK
    }
    ATTENDANCE_DAYS {
        bigint id PK
        bigint intern_profile_id FK
        date work_date
        bigint work_schedule_id FK
        int rendered_minutes
    }
    ATTENDANCE_SCANS {
        bigint id PK
        bigint attendance_day_id FK
        string scan_type
        datetime recorded_at
        bigint qr_code_id FK
        bigint recorded_by FK
        bigint corrects_scan_id FK
    }
    HOLIDAYS {
        bigint id PK
        date holiday_date
        string name
        bigint created_by FK
    }
    HOLIDAY_CANDIDATES {
        bigint id PK
        date holiday_date
        string name
        bigint reviewed_by FK
        bigint holiday_id FK
    }
    ID_TEMPLATES {
        bigint id PK
        string name
        json settings
        bigint updated_by FK
    }
    AUDIT_LOGS {
        bigint id PK
        bigint user_id FK
        string action
        string subject_type
        bigint subject_id
    }
    SESSIONS {
        string id PK
        bigint user_id
    }
    PERSONAL_ACCESS_TOKENS {
        bigint id PK
        string tokenable_type
        bigint tokenable_id
        string token UK
    }
```

`personal_access_tokens` links to `users` through a polymorphic `tokenable` pair (no foreign key). `password_reset_tokens`, `cache`, and `jobs` have no relationships.

### 4.3 Table Documentation

Notation: **PK** primary key, **FK** foreign key, **UK** unique, **Null** = nullable. `timestamps` means nullable `created_at` and `updated_at`.

#### `users`
Login accounts for administrators and interns.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK, auto-increment |
| name | varchar(255) | |
| email | varchar(255) | UK |
| email_verified_at | timestamp | Null |
| password | varchar(255) | |
| role | varchar(20) | Default `intern` (values `admin`, `intern`) |
| account_status | varchar(20) | Default `pending`; indexed (values `pending`, `active`, `rejected`, `disabled`) |
| remember_token | varchar(100) | Null |
| created_at, updated_at | timestamp | Null |

#### `intern_profiles`
OJT details for an intern account (one per intern user).

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK |
| user_id | bigint unsigned | FK → `users.id`, UK, restrict on delete |
| intern_code | varchar(32) | UK, Null (assigned at approval) |
| last_name, first_name | varchar(255) | |
| middle_name | varchar(255) | Null |
| school, course | varchar(255) | |
| office_id | bigint unsigned | FK → `offices.id`, Null, restrict on delete |
| section_unit | varchar(255) | Null |
| contact_number | varchar(30) | Null |
| photo_path | varchar(255) | Null |
| required_minutes | int unsigned | |
| start_date | date | |
| expected_end_date | date | Null |
| ojt_status | varchar(20) | Default `ongoing`; indexed (`ongoing`, `completed`) |
| completed_at | datetime | Null |
| approved_by | bigint unsigned | FK → `users.id`, Null, restrict on delete |
| approved_at | datetime | Null |
| rejection_reason | varchar(500) | Null |
| created_at, updated_at | timestamp | Null |

*Required hours are stored as minutes (`required_minutes`).*

#### `offices`
DSWD offices and divisions available at registration.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK |
| name | varchar(255) | UK |
| is_active | boolean | Default `true`; indexed |
| created_at, updated_at | timestamp | Null |

#### `qr_codes`
Opaque QR tokens. An intern has at most one active (non-revoked) code; old codes remain for history.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK |
| intern_profile_id | bigint unsigned | FK → `intern_profiles.id`, cascade on delete |
| token | varchar(64) | UK |
| issued_by | bigint unsigned | FK → `users.id`, restrict on delete |
| issued_at | timestamp | |
| revoked_at | timestamp | Null |
| revoked_by | bigint unsigned | FK → `users.id`, Null, null on delete |
| revoke_reason | varchar(255) | Null |
| created_at, updated_at | timestamp | Null |

Index: (`intern_profile_id`, `revoked_at`).

#### `work_schedules`
Versioned attendance windows and working days.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK |
| name | varchar(120) | |
| effective_from | date | Indexed |
| working_days | varchar(20) | Comma-separated day numbers (seeder uses `1,2,3,4`) |
| morning_in_opens, morning_in_late_after, morning_out_opens | time | |
| morning_out_closes | time | Default `12:20:00` |
| afternoon_in_opens | time | |
| afternoon_start | time | Default `13:00:00` |
| afternoon_in_late_after, afternoon_out_opens, day_closes | time | |
| grace_minutes | int unsigned | Default `0` |
| min_scan_gap_minutes | int unsigned | Default `10` |
| required_minutes_per_day | int unsigned | |
| max_minutes_per_day | int unsigned | Null |
| created_by | bigint unsigned | FK → `users.id`, restrict on delete |
| created_at, updated_at | timestamp | Null |

#### `attendance_arrangements`
Per-intern, per-date duty overrides (half-day or special duty).

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK |
| intern_profile_id | bigint unsigned | FK → `intern_profiles.id`, restrict on delete |
| work_date | date | Indexed |
| arrangement | varchar(30) | `full_day`, `morning_only`, `afternoon_only` |
| reason | varchar(500) | Null |
| set_by | bigint unsigned | FK → `users.id`, restrict on delete |
| created_at, updated_at | timestamp | Null |

Unique: (`intern_profile_id`, `work_date`).

#### `attendance_days`
One summary row per intern per date.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK |
| intern_profile_id | bigint unsigned | FK → `intern_profiles.id`, restrict on delete |
| work_date | date | Indexed |
| work_schedule_id | bigint unsigned | FK → `work_schedules.id`, restrict on delete |
| arrangement | varchar(32) | Default `full_day` |
| status | varchar(32) | Default `incomplete`; indexed (`present`, `late`, `incomplete`, `absent`) |
| rendered_minutes | int unsigned | Default `0` |
| remarks | varchar(500) | Null |
| created_at, updated_at | timestamp | Null |

Unique: (`intern_profile_id`, `work_date`).

#### `attendance_scans`
Immutable scan records. Corrections are new rows that point to the original.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK |
| attendance_day_id | bigint unsigned | FK → `attendance_days.id`, restrict on delete |
| scan_type | varchar(32) | `morning_in`, `morning_out`, `afternoon_in`, `afternoon_out` |
| recorded_at | datetime | Indexed |
| method | varchar(32) | `qr`, `manual`, `correction` |
| is_late | boolean | Default `false` |
| qr_code_id | bigint unsigned | FK → `qr_codes.id`, Null, restrict on delete |
| recorded_by | bigint unsigned | FK → `users.id`, Null, restrict on delete |
| corrects_scan_id | bigint unsigned | FK → `attendance_scans.id` (self), Null, restrict on delete |
| is_voided | boolean | Default `false` |
| reason | varchar(500) | Null |
| created_at | datetime | Default current time |
| original_scan_key | varchar(32) | Null; generated (stored) column: `scan_type` when `corrects_scan_id IS NULL`, otherwise NULL |

Unique: (`attendance_day_id`, `original_scan_key`), named `attendance_scans_unique_original`. This allows one original scan per session per day. Indexes: (`attendance_day_id`, `scan_type`), `recorded_at`. The table has no `updated_at`.

#### `holidays`
Confirmed holidays and office suspensions.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK |
| holiday_date | date | Indexed |
| name | varchar(160) | |
| type | varchar(40) | `regular`, `special_non_working`, `special_working`, `local`, `office_suspension` |
| attendance_required | boolean | Default `false` |
| counts_toward_hours | boolean | Default `false` |
| is_active | boolean | Default `true`; indexed |
| notes | varchar(500) | Null |
| created_by | bigint unsigned | FK → `users.id`, restrict on delete; made nullable by a later migration |
| created_at, updated_at | timestamp | Null |

Unique: (`holiday_date`, `name`).

#### `holiday_candidates`
Holidays detected from Nager.Date, awaiting review.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK |
| holiday_date | date | Indexed |
| name | varchar(160) | |
| suggested_type | varchar(40) | |
| source | varchar(40) | Default `nager_date` |
| source_ref | varchar(255) | Null |
| detected_at | timestamp | |
| status | varchar(20) | Default `pending`; indexed (`pending`, `confirmed`, `dismissed`) |
| reviewed_by | bigint unsigned | FK → `users.id`, Null, restrict on delete |
| reviewed_at | timestamp | Null |
| holiday_id | bigint unsigned | FK → `holidays.id`, Null, null on delete |
| created_at, updated_at | timestamp | Null |

Unique: (`holiday_date`, `name`, `source`).

#### `id_templates`
ID card design settings.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK |
| name | varchar(100) | |
| settings | json | |
| is_active | boolean | Default `false`; indexed |
| updated_by | bigint unsigned | FK → `users.id`, Null, null on delete |
| created_at, updated_at | timestamp | Null |

#### `audit_logs`
Append-only record of administrative actions.

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK |
| user_id | bigint unsigned | FK → `users.id`, Null, restrict on delete |
| action | varchar(100) | Indexed |
| subject_type, subject_id | varchar, bigint unsigned | Polymorphic (`morphs`), composite index |
| old_values, new_values | json | Null |
| reason | text | Null |
| ip_address | varchar(45) | Null |
| created_at | timestamp | Default current time; indexed. No `updated_at`. |

#### `personal_access_tokens` (Sanctum)

| Column | Type | Constraints / Default |
| --- | --- | --- |
| id | bigint unsigned | PK |
| tokenable_type, tokenable_id | varchar, bigint unsigned | Polymorphic, indexed |
| name | text | |
| token | varchar(64) | UK |
| abilities | text | Null |
| last_used_at | timestamp | Null |
| expires_at | timestamp | Null, indexed |
| created_at, updated_at | timestamp | Null |

#### Laravel framework tables

| Table | Columns (summary) |
| --- | --- |
| `password_reset_tokens` | `email` (PK), `token`, `created_at` (Null). Not used by any route. |
| `sessions` | `id` (PK), `user_id` (Null, indexed, no FK constraint), `ip_address` (45, Null), `user_agent` (Null), `payload`, `last_activity` (indexed). |
| `cache`, `cache_locks`, `jobs`, `job_batches`, `failed_jobs` | Standard Laravel tables from the default migrations `0001_01_01_000001` and `0001_01_01_000002`. Their columns were not inspected individually. |

### 4.4 Database Relationships

#### One-to-one

| Relationship | Model definition |
| --- | --- |
| `users` — `intern_profiles` | `User::internProfile(): HasOne`; `InternProfile::user(): BelongsTo`. The unique `user_id` enforces one-to-one. |
| `intern_profiles` — active `qr_codes` | `InternProfile::activeQrCode(): HasOne` (non-revoked, latest by `issued_at`). |

#### One-to-many

| Parent → Child | Model definition |
| --- | --- |
| `offices` → `intern_profiles` | `Office::internProfiles(): HasMany`; `InternProfile::office(): BelongsTo` |
| `users` → `intern_profiles` (approver) | `InternProfile::approver(): BelongsTo` (`approved_by`) |
| `intern_profiles` → `qr_codes` | `InternProfile::qrCodes(): HasMany` |
| `intern_profiles` → `attendance_days` | `InternProfile::attendanceDays(): HasMany` |
| `intern_profiles` → `attendance_arrangements` | `AttendanceArrangement::internProfile(): BelongsTo` |
| `work_schedules` → `attendance_days` | `AttendanceDay::workSchedule(): BelongsTo` |
| `attendance_days` → `attendance_scans` | `AttendanceDay::scans(): HasMany` |
| `qr_codes` → `attendance_scans` | `AttendanceScan::qrCode(): BelongsTo` |
| `users` → `attendance_scans` (`recorded_by`) | `AttendanceScan::recorder(): BelongsTo` |
| `attendance_scans` → `attendance_scans` (`corrects_scan_id`) | `AttendanceScan::correctedScan(): BelongsTo` (self-reference; the original scan has many corrections) |
| `users` → `qr_codes` (`issued_by`, `revoked_by`) | `QrCode::issuer()`, `QrCode::revoker()` |
| `users` → `work_schedules`, `holidays`, `attendance_arrangements`, `holiday_candidates`, `id_templates`, `audit_logs` | `WorkSchedule::creator()`, `Holiday::creator()`, `AttendanceArrangement::setter()`, `HolidayCandidate::reviewer()`, `IdTemplate::updatedByUser()`, `AuditLog::user()` |
| `holidays` → `holiday_candidates` | `HolidayCandidate::holiday(): BelongsTo` |

#### Polymorphic

- `audit_logs.subject_type` / `subject_id` → `AuditLog::subject(): MorphTo`. The subject can be any audited model.
- `personal_access_tokens.tokenable_*` → Sanctum polymorphic token owner (`User`).

#### Many-to-many

There are no many-to-many relationships or pivot tables. Users and interns relate to attendance through `intern_profiles` and `attendance_days`.

---

## 5. Implementation Status and Documentation Findings

### 5.1 Feature Status

| Feature | Status |
| --- | --- |
| Registration, login, pending-approval page | Implemented |
| Admin registration review (approve and reject) | Implemented |
| Intern management, office assignment, account deactivation | Implemented |
| Offices management | Implemented |
| QR issue, replace, revoke; ID card print; ID template editor | Implemented |
| Kiosk QR scanner (claim link, session, live logs) | Implemented |
| Manual attendance, corrections, half-day and special duty | Implemented |
| Work schedule versions | Implemented |
| Holidays (manual, Nager.Date detection, monthly scheduled check) | Implemented |
| DTR reports (PDF preview and download, Excel) | Implemented |
| Audit log viewer | Implemented |
| Intern dashboard, DTR, ID and QR page, print DTR | Implemented |
| Admin Settings | Partially implemented (read-only; "Notification Alerts" shows "Coming soon") |
| Intern notifications and activity feed | Not yet implemented |
| Intern self-recording of attendance | Not implemented (by design) |
| Intern requests for record correction (planning item D9) | Not implemented; marked open in project docs |
| Password reset, email verification | Not implemented (no routes) |
| Offline scanning | Not implemented (planning decision D8) |
| Screenshots | Not included (app not run) |

### 5.2 Discrepancies and Observations

1. **Database name:** `backend/.env` uses `ojt_dtr_db`. The planning docs and project guidance mention `dswd_ojt_dtr`. `.env.example` defaults to SQLite.
2. **Settings page not in the sidebar:** `/admin/settings` is routed, but `navItems.ts` has no Settings entry.
3. **Hours storage:** Required OJT hours are entered in hours but stored in minutes (`required_minutes`).
4. **`@fullcalendar/react`:** It is declared as a dependency. The holiday calendar appears to use a custom `event-calendar` component. Whether FullCalendar is used was not confirmed.
5. **Route files:** The core API route files are `routes/api/v1-auth.php`, `v1-admin.php`, `v1-intern.php`, and `v1-scanner.php`. The scanner routes are also exposed under `/admin/scanner/*` for the admin page.
6. **Unverified items:** The columns of the `cache`, `jobs`, `job_batches`, and `failed_jobs` tables, and the exact label of the approve and reject buttons, were not individually inspected. The frontend text and the form field names were taken from source files. Nothing was verified by running the application.
7. **Wording check:** Interface labels were quoted from source. If a label is rendered from a variable at run time, it may differ slightly on screen.
