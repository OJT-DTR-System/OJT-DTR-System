# DSWD OJT DTR System

Decoupled monorepo for the DSWD On-the-Job Training Daily Time Record (DTR) System:
- `backend/` — Laravel REST API (MySQL, Sanctum, Pest)
- `frontend/` — React + TypeScript + Vite SPA (Tailwind CSS v4, shadcn/ui, TanStack Query, Vitest)
- `OJT-DTR-docs/` — Project context, folder structure, and phased implementation plan

## Prerequisites

- Laragon (Windows): PHP 8.3+ (`pdo_mysql`, `gd`, `zip`), MySQL 8+, Composer
- Node.js (LTS) + npm

## Backend Setup (`backend/`)

```powershell
cd backend
composer install
copy .env.example .env
php artisan key:generate
```

Configure `.env` with your local MySQL credentials (`DB_DATABASE=dswd_ojt_dtr`, `DB_USERNAME`, `DB_PASSWORD`), `APP_TIMEZONE=UTC` (business logic and display run in `Asia/Manila`), and `FRONTEND_URL=http://localhost:5173`.

For production environment templates and deployment instructions, see [`OJT-DTR-docs/05-DEPLOYMENT-GUIDE.md`](OJT-DTR-docs/05-DEPLOYMENT-GUIDE.md).

Run migrations and start the API server:

```powershell
php artisan migrate
php artisan serve
```

Verify health endpoint: `http://localhost:8000/api/v1/health`

Run backend tests:

```powershell
php artisan test
```

## Frontend Setup (`frontend/`)

```powershell
cd frontend
npm install
copy .env.example .env
```

Ensure `frontend/.env` points to the running backend:

```env
VITE_API_BASE_URL=http://localhost:8000/api/v1
```

Start the dev server:

```powershell
npm run dev
```

Open `http://localhost:5173` (verifies CORS and `/api/v1/health`).

Run frontend tests and build:

```powershell
npm test
npm run build
```
