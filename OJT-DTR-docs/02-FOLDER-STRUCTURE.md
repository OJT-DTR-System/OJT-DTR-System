# DSWD OJT DTR System — Folder Structure

The system is split into two independent applications: a Laravel API (`backend/`) and a
React + TypeScript SPA (`frontend/`). Each has its own dependencies, environment file,
and install step. Nothing is merged into one framework project.

Optionally, each folder can later become its own Git repository. The layout below works
either way.

---

## 1. Root Layout

```
ojt-dtr/
├── docs/                      # Project documentation (this folder)
│   ├── 01-PROJECT-CONTEXT.md
│   ├── 02-FOLDER-STRUCTURE.md
│   ├── 03-IMPLEMENTATION-PLAN.md
│   └── 04-DATABASE-SCHEMA.md
├── backend/                   # Laravel API (independent app)
├── frontend/                  # React + TypeScript SPA (independent app)
├── .gitignore
└── README.md                  # Setup summary for both apps
```

---

## 2. Backend (Laravel API)

Laravel 13 (PHP 8.3+), Laravel Sanctum, MySQL, Pest 4, and Laravel Pint. Created with `composer create-project laravel/laravel backend`, structured for **Thin Controllers, Fat Services**:

```text
Route -> Middleware -> Form Request -> Controller -> Service -> Model / DB -> API Resource
```

```
backend/
├── app/
│   ├── Console/
│   │   └── Commands/                  # Artisan commands (e.g., holiday sync, recalc)
│   ├── Enums/                         # PHP 8.3+ backed string enums
│   │   ├── AccountStatus.php          # Pending, Active, Rejected, Disabled
│   │   ├── OjtStatus.php              # Ongoing, Completed
│   │   ├── AttendanceSession.php      # MorningIn, MorningOut, AfternoonIn, AfternoonOut
│   │   ├── AttendanceArrangement.php  # FullDay, MorningOnly, AfternoonOnly
│   │   ├── AttendanceStatus.php       # Present, Late, Incomplete, Absent
│   │   ├── ScanMethod.php             # Qr, Manual, Correction
│   │   ├── HolidayType.php
│   │   └── UserRole.php               # Admin, Intern
│   ├── Exceptions/
│   │   └── Attendance/                # Domain exceptions (DuplicateScanException, OutsideSessionException, AccountNotApprovedException)
│   ├── Http/
│   │   ├── Controllers/               # Thin (~10–25 lines/action): FormRequest -> authorize -> 1 Service call -> API Resource
│   │   │   └── Api/
│   │   │       ├── V1/
│   │   │       │   ├── Auth/          # Login, logout, register, me
│   │   │       │   ├── Admin/         # Admin-only controllers (grouped by module)
│   │   │       │   │   ├── RegistrationController.php
│   │   │       │   │   ├── InternController.php
│   │   │       │   │   ├── QrCodeController.php
│   │   │       │   │   ├── ScannerController.php
│   │   │       │   │   ├── AttendanceController.php
│   │   │       │   │   ├── ScheduleController.php
│   │   │       │   │   ├── HolidayController.php
│   │   │       │   │   ├── IdTemplateController.php
│   │   │       │   │   ├── ReportController.php
│   │   │       │   │   ├── DashboardController.php
│   │   │       │   │   └── AuditLogController.php
│   │   │       │   └── Intern/        # Intern-only controllers (read-only, scoped to $request->user()->intern)
│   │   │       │       ├── DashboardController.php
│   │   │       │       └── DtrController.php
│   │   ├── Middleware/
│   │   │   ├── EnsureAccountApproved.php
│   │   │   └── EnsureRole.php
│   │   ├── Requests/                  # One Form Request per write endpoint; Rule::enum(), required `reason` on admin mutations
│   │   │   ├── Auth/
│   │   │   ├── Admin/
│   │   │   └── Intern/
│   │   └── Resources/                 # API Resources (never return raw models; Asia/Manila output, whenLoaded())
│   ├── Models/                        # Lean: $fillable, casts() w/ enums, relationships, scopes (no workflow/audit observers)
│   │   ├── User.php
│   │   ├── InternProfile.php
│   │   ├── QrCode.php
│   │   ├── WorkSchedule.php
│   │   ├── AttendanceArrangement.php
│   │   ├── AttendanceDay.php          # Derived per-intern, per-date summary
│   │   ├── AttendanceScan.php         # Immutable raw qr/manual/correction events (append-only)
│   │   ├── Holiday.php
│   │   ├── HolidayCandidate.php       # Detected (Nager.Date), awaiting admin confirmation
│   │   ├── IdTemplate.php
│   │   └── AuditLog.php               # Append-only (written via AuditLogger in same DB::transaction)
│   ├── Policies/                      # Authorization (InternPolicy, AttendancePolicy, ...)
│   ├── Providers/
│   └── Services/                      # ALL domain logic lives here (DB::transaction, lockForUpdate, domain exceptions)
│       ├── Attendance/
│       │   ├── ScanService.php        # Resolves QR, picks action, writes immutable log
│       │   ├── SessionResolver.php    # Maps Asia/Manila time + schedule + arrangement to session
│       │   ├── DaySummaryService.php
│       │   ├── LateCalculator.php
│       │   └── ManualEntryService.php
│       ├── Hours/
│       │   ├── RenderedHoursCalculator.php
│       │   └── OjtProgressService.php
│       ├── Schedule/
│       │   └── ScheduleService.php    # Versioning, effective dates (no retroactive rewrites)
│       ├── Holiday/
│       │   ├── HolidayDetectionService.php
│       │   └── HolidayService.php
│       ├── Qr/
│       │   └── QrCodeService.php      # Generate, revoke, replace
│       ├── IdCard/
│       │   └── IdCardRenderer.php
│       ├── Reports/
│       │   ├── DtrPdfExporter.php
│       │   └── DtrExcelExporter.php
│       └── Audit/
│           └── AuditLogger.php        # Append-only audit writer called inside service transactions
├── bootstrap/
├── config/
│   ├── app.php                        # DB timestamps stored in UTC; Asia/Manila for business logic & display
│   ├── cors.php                       # allow frontend origin
│   ├── sanctum.php                    # stateful domains (if D1 = cookie auth)
│   └── dtr.php                        # OJT rules: grace periods, daily hours (custom)
├── database/
│   ├── factories/
│   ├── migrations/                    # Ordered, one concern per migration
│   └── seeders/
│       ├── AdminSeeder.php
│       └── ScheduleSeeder.php         # Initial example values only
├── public/
├── resources/                         # Not used for UI (API only); keep views for PDF templates
│   └── views/
│       └── reports/
│           ├── dtr-individual.blade.php
│           └── dtr-multi.blade.php
├── routes/
│   ├── api.php                        # Registers versioned route files below
│   ├── api/
│   │   ├── v1-auth.php
│   │   ├── v1-admin.php
│   │   └── v1-intern.php
│   ├── console.php
│   └── web.php                        # Unused by the SPA; keep minimal
├── storage/
├── tests/
│   ├── Feature/                       # Endpoint tests: auth, role guard, validation, happy path, DB state, audit log
│   │   ├── Auth/
│   │   ├── Admin/
│   │   ├── Attendance/                # Scan rules, duplicates, late, half-day
│   │   ├── Hours/                     # OJT calculation
│   │   ├── Holiday/
│   │   └── Reports/
│   ├── Unit/                          # Pure domain rules: late grace, half-day, lunch exclusion, UTC <-> Asia/Manila
│   │   ├── Attendance/
│   │   └── Hours/
│   └── Pest.php                       # Pest 4 configuration
├── .env                               # Local secrets (not committed)
├── .env.example
├── artisan
├── composer.json
└── phpunit.xml
```

### Backend architecture & naming conventions

- **Strict types & enums:** Start new PHP files with `declare(strict_types=1);`. Use PHP 8.3+ backed string enums in `app/Enums/`, stored as string columns in MySQL.
- **Thin controllers:** `{Module}Controller` under the role folder; ~10–25 lines per action. No Eloquent queries, `DB::transaction()`, domain branching, audit writes, or raw `$request->validate()`.
- **Fat domain services:** Verb or noun describing the domain action (`ScanService`, `LateCalculator`). Use constructor promotion, `DB::transaction()` + `lockForUpdate()` for attendance/multi-step writes, explicit domain exceptions (`app/Exceptions/Attendance/*`), and `AuditLogger` inside the same transaction.
- **Form Requests:** One request class per write endpoint under `app/Http/Requests/{Auth,Admin,Intern}/`. Use `Rule::enum(...)` for enum fields and require `reason` (`required|string|min:5|max:500`) on admin manual attendance, correction, rejection, and revocation endpoints.
- **Lean models & API Resources:** Models are singular PascalCase (`AttendanceScan`), tables plural snake_case (`attendance_scans`). Do not put business workflows or audit logging in Eloquent observers. Always return API Resources (`whenLoaded()`, `Asia/Manila` formatted timestamps); never return raw Eloquent models. Eager-load (`with(...)`) and paginate (`paginate()`) list/report queries.
- **Migrations:** One concern per file. Never edit a migration after it has been applied to a shared database.
- **Verification:** Run `php artisan test` (Pest 4) and `vendor/bin/pint --test` (Laravel Pint) from `backend/` before finishing backend work.

### Backend API route convention

All endpoints are prefixed with `/api/v1`.

| Area    | Prefix              | Access                              |
| ------- | ------------------- | ----------------------------------- |
| Auth    | `/api/v1/auth/*`    | Public or web-session auth          |
| Intern  | `/api/v1/intern/*`  | Intern only                         |
| Admin   | `/api/v1/admin/*`   | Admin only (`ability:admin:full`)   |
| Scanner | `/api/v1/scanner/*` | Kiosk or Admin (`scanner:kiosk`)    |

Scanner endpoints (dedicated kiosk `/scanner`): `POST /api/v1/scanner/claim`, `GET /api/v1/scanner/bootstrap`, `POST /api/v1/scanner/scan`, `GET /api/v1/scanner/recent`. Admin kiosk management: `GET|POST|DELETE /api/v1/admin/scanner/session`.

---

## 3. Frontend (React + TypeScript SPA)

Created with Vite: `npm create vite@latest frontend -- --template react-ts`, then adjusted below.

```
frontend/
├── public/
│   └── assets/
│       ├── dswd-logo.svg
│       └── dswd-logo-small.svg
├── src/
│   ├── app/
│   │   ├── App.tsx                    # Root component, providers
│   │   ├── main.tsx                   # Entry point (imported by index.html)
│   │   ├── router.tsx                 # Route tree, guards
│   │   └── providers/
│   │       ├── QueryProvider.tsx      # TanStack Query client
│   │       └── AuthProvider.tsx       # Current user, login state
│   ├── config/
│   │   ├── env.ts                     # Typed access to VITE_* variables
│   │   └── constants.ts               # Status labels, session names, colors
│   ├── lib/
│   │   ├── api/
│   │   │   ├── client.ts              # Axios/fetch instance, base URL, interceptors
│   │   │   ├── errors.ts              # Normalize API errors
│   │   │   └── endpoints/             # One file per backend module
│   │   │       ├── auth.ts
│   │   │       ├── registrations.ts
│   │   │       ├── interns.ts
│   │   │       ├── qr.ts
│   │   │       ├── scanner.ts
│   │   │       ├── attendance.ts
│   │   │       ├── schedules.ts
│   │   │       ├── holidays.ts
│   │   │       ├── idTemplate.ts
│   │   │       ├── reports.ts
│   │   │       ├── dashboard.ts
│   │   │       └── audit.ts
│   │   ├── date/
│   │   │   └── manila.ts              # Format UTC timestamps in Asia/Manila
│   │   └── utils/
│   ├── types/                         # Shared TypeScript types mirroring API resources
│   │   ├── auth.ts
│   │   ├── intern.ts
│   │   ├── attendance.ts
│   │   ├── schedule.ts
│   │   ├── holiday.ts
│   │   └── api.ts                     # Pagination, error envelope
│   ├── components/
│   │   ├── ui/                        # shadcn/ui primitives (Button, Card, Table, Dialog ...)
│   │   ├── layout/
│   │   │   ├── AppShell.tsx
│   │   │   ├── Sidebar.tsx            # White sidebar, DSWD logo at top
│   │   │   ├── Header.tsx
│   │   │   └── navItems.ts            # Admin and intern nav definitions
│   │   ├── common/
│   │   │   ├── StatCard.tsx
│   │   │   ├── StatusBadge.tsx
│   │   │   ├── ProgressRing.tsx
│   │   │   ├── DataTable.tsx
│   │   │   ├── EmptyState.tsx
│   │   │   └── ConfirmDialog.tsx
│   │   └── attendance/
│   │       ├── DtrTable.tsx
│   │       └── AttendanceCalendar.tsx
│   ├── features/                      # Feature modules: each owns its pages, hooks, forms
│   │   ├── auth/
│   │   │   ├── pages/LoginPage.tsx
│   │   │   ├── pages/RegisterPage.tsx
│   │   │   └── hooks/useLogin.ts
│   │   ├── admin/
│   │   │   ├── dashboard/
│   │   │   ├── registrations/
│   │   │   ├── interns/
│   │   │   ├── idcards/               # ID card generation, template editor, preview
│   │   │   ├── scanner/               # Kiosk page: camera, scan result, states
│   │   │   ├── attendance/            # Search, filter, manual entry, corrections
│   │   │   ├── schedules/
│   │   │   ├── holidays/
│   │   │   ├── reports/
│   │   │   └── audit/
│   │   └── intern/
│   │       ├── dashboard/
│   │       ├── dtr/
│   │       └── profile/               # View ID and QR only
│   ├── hooks/                         # Shared hooks (useDebounce, useMediaQuery ...)
│   ├── styles/
│   │   ├── index.css                  # Tailwind entry, CSS variables for brand tokens
│   │   └── tokens.css                 # Color tokens from the design system
│   └── test/
│       ├── setup.ts                   # Vitest + Testing Library setup
│       └── utils.tsx                  # Render helpers with providers
├── .env                               # Local config (not committed)
├── .env.example
├── index.html
├── package.json
├── tsconfig.json
├── tsconfig.app.json
├── vite.config.ts                     # Dev server port, proxy if used
├── tailwind.config.ts
└── components.json                    # shadcn/ui config
```

### Frontend naming conventions

- Components: PascalCase files and exports (`StatCard.tsx`).
- Hooks: `useX.ts`, one hook per file where practical.
- API endpoint modules: camelCase file names, one per backend module.
- Feature folders: kebab-case or single word, grouped by role under `features/admin` and `features/intern`.
- Types mirror backend API resources. Keep field names identical to the API JSON.

### Frontend rules

- The frontend never calculates official hours or decides attendance actions. It only displays backend results.
- All dates and times come from the API as UTC ISO strings. Format them with `lib/date/manila.ts`.
- Role-based routes are enforced in `router.tsx`, and the backend still enforces the same rules.
- Use the shared `AppShell` for all authenticated pages so the sidebar and header stay consistent.

### Frontend environment

```
VITE_API_BASE_URL=http://ojt-dtr-api.test/api/v1
```

(Adjust the host to match the Laragon virtual host or `http://localhost:8000/api/v1`.)

---

## 4. Environment Setup Summary (Laragon)

| Component | Where it runs                                                  |
| --------- | -------------------------------------------------------------- |
| MySQL     | Laragon MySQL service, database `dswd_ojt_dtr`                 |
| PHP       | Laragon PHP (8.3+), with `pdo_mysql`, `gd`, `zip`              |
| Backend   | Laragon virtual host `ojt-dtr-api.test` or `php artisan serve` |
| Frontend  | Vite dev server on `http://localhost:5173`                     |
| Node.js   | Installed via Laragon or nodejs.org (LTS)                      |

### CORS and auth (must match)

- `backend/config/cors.php` allows `http://localhost:5173`.
- If D1 = cookie auth: `SANCTUM_STATEFUL_DOMAINS` includes `localhost:5173`, and `SESSION_DOMAIN` is set correctly.
- If D1 = token auth: frontend stores the token and sends `Authorization: Bearer` on each request.

---

## 5. Git and Ignore Rules

- Commit `backend/.env.example` and `frontend/.env.example`. Never commit real `.env` files.
- Ignore `backend/vendor/`, `backend/storage/*.key`, `frontend/node_modules/`, `frontend/dist/`.
- Keep `docs/` in the root repository so requirements and code evolve together.
