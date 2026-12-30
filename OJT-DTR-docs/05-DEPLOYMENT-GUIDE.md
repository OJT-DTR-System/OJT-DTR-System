# DSWD OJT DTR System — Production Deployment Guide

Minimal deployment checklist for the decoupled Laravel API (`backend/`) and React Vite SPA (`frontend/`). No Redis, Docker, or extra queues/services are required.

## 1. Server Requirements

- **Web server:** Apache 2.4+ or Nginx with HTTPS (TLS required for browser camera access on QR scanner).
- **PHP:** 8.3+ with extensions: `pdo_mysql`, `mbstring`, `openssl`, `tokenizer`, `xml`, `ctype`, `json`, `fileinfo`, `gd`, `zip`.
- **Database:** MySQL 8.0+ (or MariaDB 10.6+) with `mysqldump` available for scheduled backups.
- **Build machine:** Composer 2+ and Node.js 20 LTS+ (Node is only needed at build time for `frontend/dist/`).

## 2. Backend Deployment (`backend/`)

1. Copy production env template and fill secrets:
   ```bash
   cp .env.production.example .env
   ```
   Verify:
   - `APP_ENV=production` and `APP_DEBUG=false`
   - `APP_TIMEZONE=UTC` (all business rules and UI render in `Asia/Manila`; DB stays UTC)
   - `APP_URL` matches the public HTTPS API origin
   - `FRONTEND_URL` matches the exact SPA origin (used by `config/cors.php`)
   - Strong `DB_PASSWORD`, `ADMIN_PASSWORD`, and optional `SCANNER_KIOSK_CODE` (32+ random chars)

2. Install dependencies, generate key, migrate, and seed baseline data:
   ```bash
   composer install --no-dev --optimize-autoloader
   php artisan key:generate
   php artisan migrate --force
   php artisan db:seed --force
   ```
   > **Important:** Sign in with the seeded admin credentials immediately and rotate the password on **Admin → Settings → Change password**.

3. Cache configuration, routes, and views:
   ```bash
   php artisan config:cache
   php artisan route:cache
   php artisan view:cache
   ```

4. Ensure writable permissions on `backend/storage/` and `backend/bootstrap/cache/`, and point the API virtual host document root strictly to `backend/public/` (never the repo root).

## 3. Scheduler (Cron / Windows Task Scheduler)

The Laravel scheduler runs two built-in tasks (`routes/console.php`):
- Monthly Philippine holiday detection (`holidays:detect`, 1st of month 02:00 `Asia/Manila`)
- Weekday database backup (`dtr:backup --trigger=scheduled`, default 17:15 `Asia/Manila`, keeps 5 latest private ZIPs)

**Linux cron (every minute):**
```cron
* * * * * cd /path/to/OJT-DTR-System/backend && php artisan schedule:run >> /dev/null 2>&1
```

**Windows Task Scheduler (Laragon/IIS):**
Create a scheduled task repeating every 1 minute running:
`php.exe C:\laragon\www\OJT-DTR-System\backend\artisan schedule:run`

## 4. Frontend Deployment (`frontend/`)

1. Copy env template and set the production API URL:
   ```bash
   cp .env.production.example .env.production
   ```
2. Install and build static assets:
   ```bash
   npm ci
   npm run build
   ```
3. Serve `frontend/dist/` from Apache or Nginx with SPA fallback routing to `index.html` (so client-side routes like `/scanner/:code`, `/admin/*`, `/intern/*`, `/change-password` work on refresh).

## 5. Post-Deployment Verification Checklist

- [ ] `GET https://<api-host>/api/v1/health` returns `{"status":"ok","database":"connected"}` with `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Strict-Transport-Security`.
- [ ] Admin login succeeds; seeded admin password rotated via **Settings**.
- [ ] Intern registration, admin approval, QR ID card preview/print, and live camera QR scan succeed over HTTPS.
- [ ] Forgot-password request notifies admin; admin password reset issues one-time temporary password and forces intern password change on login.
- [ ] Manual backup trigger and download work on **Admin → Backups**.
- [ ] `APP_DEBUG=false` confirmed (no stack traces on error responses).
