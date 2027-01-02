# Development Guide

Verified against the repository contents and local tooling at the time of
writing. Commands are PowerShell-oriented (Windows workspace).

## Prerequisites

- Python 3.10+ (the code uses `X | Y` type unions and `zoneinfo`)
- Node.js + npm (for Expo SDK 58)
- A PostgreSQL database (Supabase project or local PostgreSQL)
- OCR.space API key and Groq API key for receipt scanning/AI features
- Expo Go on a physical Android/iOS device, or an emulator/simulator

## 1. Database

Run `api/database/spendlens_schema.sql` against the target PostgreSQL database
(via the Supabase SQL editor/psql). The script creates `pgcrypto`, 13 tables,
indexes, constraints, RLS policies, and `updated_at` triggers.

**Before relying on a fresh database**, note that the SQL script is missing
columns/tables that the ORM and code use:

- `user_categories` (category selection endpoints),
- `merchants.visits` (dashboard/analytics/transactions),
- `receipts.payment_method` (receipt save).

See [docs/database/schema.md](database/schema.md#differences-between-the-orm-and-the-sql-schema).
Until the DDL is updated, apply equivalent `ALTER TABLE` / `CREATE TABLE`
statements matching `api/database/models.py` (including `user_categories`'s
unique constraint `(user_id, category_id)`).

Also seed system categories (`categories` rows with `is_system = true`,
`user_id = null`) before scanning/saving receipts — no seed script exists in
the repository, and `POST /receipts/scan` returns `"Please configure your
categories first"` when a user has no accessible categories.

## 2. Backend

From the repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r api/requirements.txt
```

Create `.env` in the repository root (template: `.env_example`):

```dotenv
DATABASE_URL=postgresql://postgres.[PROJECT-REF]:[PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres
JWT_SECRET=<long random secret>
JWT_ACCESS_TOKEN_EXPIRE_MINUTES=60
JWT_REFRESH_TOKEN_EXPIRE_DAYS=30
GROQ_API_KEY=<groq api key>
OCR_API_KEY=<ocr.space api key>
```

- `DATABASE_URL` may use `postgresql://`, `postgres://`, or
  `postgresql+psycopg://`; `connection.py` rewrites it to `postgresql+psycopg://`
  and URL-encodes the credentials.
- `JWT_SECRET` is mandatory — `api/routes/auth.py` raises at import if missing.
  Generate with `python -c "import secrets; print(secrets.token_hex(32))"`.
- `api/requirements.txt` does not list `pyjwt`, which `auth.py` imports. If
  `import jwt` fails, install `pyjwt` (it is often already present via
  `supabase`).

Run the API from the repository root (so `api.main:app` resolves):

```powershell
.\.venv\Scripts\python.exe -m uvicorn api.main:app --host 0.0.0.0 --port 8000 --reload
```

- Bind to `0.0.0.0` so a phone on the LAN can reach it.
- After editing service/route files, restart uvicorn if not running with
  `--reload` (or if the reloader misses a change).

Verify:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```

Interactive docs: `http://127.0.0.1:8000/docs` and `/redoc`.

## 3. Mobile app

```powershell
Set-Location mobile
npm install
```

Create `mobile/.env` (template: `mobile/.env.example`):

```dotenv
EXPO_PUBLIC_API_BASE_URL=http://<BACKEND-HOST-OR-IP>:8000
```

- Include **only** scheme/host/port — no `/api/v1` and no trailing slash
  (services append `/api/v1/...`; `getApiBaseUrl()` trims trailing slashes).
- On a physical device use the computer's LAN IP; `localhost`/`127.0.0.1` on the
  phone points to the phone itself. The current workspace `.env` points to a
  LAN IP on port 8000.
- Restart Expo after changing `.env`.

Start:

```powershell
npm start
```

Scripts from `mobile/package.json`: `npm start`, `npm run android`,
`npm run ios`, `npm run web`, `npm run lint` (`expo lint`),
`npm run reset-project`.

Checks used in this project's workflow:

```powershell
npx tsc --noEmit
npx expo lint
```

## 4. Backend tests

`api/pytest.ini` sets `pythonpath = .` and `testpaths = tests`. The test file
imports `from database.connection import engine`, so pytest must be run from
the `api/` directory (the `database` package only resolves relative to `api/`):

```powershell
Set-Location api
..\.venv\Scripts\python.exe -m pytest
```

Current tests (`api/tests/test_connection.py`):

- `test_database_environment_is_configured` — asserts `engine.url.database == "postgres"`
  and that username/password are present.
- `test_database_connection` — runs `SELECT 1` and fails via `pytest.fail` on
  connection error.

Both require a reachable database configured via `.env`; there are no unit
tests for routes/services.

Verification performed while writing these docs: `pytest --collect-only -q`
run from `api/` collects the two tests successfully. Full test execution was
not re-run here.

## 5. Repository state / known gaps

- **Uncommitted changes** (working tree): `mobile/src/app/insights.tsx` and
  `mobile/src/utils/format.ts` (analytics donut fix + `formatCompactMoney`).
  See [analytics-donut-chart.md](analytics-donut-chart.md).
- **SQL schema vs ORM drift**: see database section above.
- **`api/requirements.txt`**: missing `pyjwt`; duplicate `uvicorn`/`fastapi`
  entries; unnecessary `pathlib`.
- **Unimplemented features referenced in UI copy/README**: restock predictions
  (tables/models only), budgets, bill reminders; no budget/restock notifications
  are generated. The only notification producer is monthly report generation.
- **`merchants.visits`** is read in responses but never incremented by the API.
- **`api/tests/`** has no `__init__.py`; tests rely on the `api/` working
  directory and the local `.env`.
- **`mobile/.env.example`** has duplicate `EXPO_PUBLIC_API_BASE_URL` lines with
  example IPs.
- **`mobile/README.md`** is the default Expo template.
- **`ml/notebooks/OCR_Experimenation.ipynb`** is an experiment notebook whose
  saved output contains what looks like an OCR.space API key — rotate it and
  clear outputs (see [security.md](security.md#secrets-in-the-repository)).
- **Docs directories** `docs/api/` and `docs/database/` existed but were empty
  before this documentation pass; `docs/analytics-donut-chart.md` was also
  missing and is recreated here.
- **`docs/assets/logos/`** holds the two brand logo images referenced by the
  README.

## 6. API base path reminder

All backend routes except `/`, `/health`, `/docs`, `/redoc`, `/openapi.json`
live under `/api/v1`. The mobile services hard-code that prefix per module
(`AUTH_PREFIX = '/api/v1/auth'`, etc.), so the mobile env var must not include
it.
