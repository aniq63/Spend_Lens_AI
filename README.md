<h1 align="center">
  <img src="docs/assets/logos/SpendLens%20AI%20logo.jpeg" alt="SpendLens AI" width="520">
</h1>

<p align="center">
  <strong>Make every receipt a clearer picture of your finances.</strong>
</p>

<p align="center">
  Capture, categorize, and understand personal expenses through a mobile-first receipt intelligence experience.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-in%20development-F2B84B?style=for-the-badge" alt="Project status: in development">
</p>

---

## Overview

SpendLens AI is a mobile personal-finance application that turns receipts and
manual expenses into structured records. An Expo/React Native app talks to a
FastAPI backend that uses OCR.space for receipt text extraction, Groq language
models (`openai/gpt-oss-20b`) for receipt parsing, the in-app assistant, and
monthly report summaries, and PostgreSQL (Supabase) for storage.

The repository contains:

- `mobile/` — Expo SDK 58 / React Native mobile app (Expo Router)
- `api/` — FastAPI backend served under `/api/v1`
- `api/database/` — SQLAlchemy models, connection setup, and PostgreSQL DDL
- `docs/` — architecture, API, database, workflow, mobile, and security docs
- `ml/notebooks/` — OCR experiment notebook (experimental)
- `UI_example/` — HTML/screenshot design references

## Features

### Implemented

- Email/password sign-up and sign-in with JWT access and refresh tokens
  (backend-issued, stored in `expo-secure-store`)
- Receipt scanning: camera capture or photo-library upload → OCR.space text
  extraction → Groq structured receipt parsing (merchant, date, currency,
  totals, line items, per-item categories)
- Receipt review screen plus manual expense entry
- Receipt caches/products/aliases created automatically per user
- Transactions list with search, date/category/merchant/amount/currency filters,
  sorting, pagination, detail view, edit (including item changes), and delete
- Home dashboard: current vs previous month spending, category breakdown,
  recent transactions
- Analytics: period selector, category breakdown, month-over-month comparison,
  six-month spending trend, top merchants
- AI assistant with saved conversations, financial-context grounding, and
  history
- Monthly reports with calculated metrics, highlights, AI summary, staleness
  auto-refresh, PDF/share export from the mobile app
- Notifications created when a monthly report is generated; mobile list, unread
  state, mark-read/all-read, delete
- Currency preference (USD, GBP, PKR, EUR) and category selection
- Accessibility helpers (font scaling) and pull-to-refresh/caching in the
  mobile app

### Described in the UI or designed in the schema, but not implemented in the API

- Restock predictions and restock feedback (tables/models exist in
  `api/database/`, no endpoints or services)
- Budgets and bill reminders (no tables or endpoints; mentioned in some UI copy)
- Category create/rename/delete (only selection of existing categories exists)
- User profile editing, password reset, email verification

See [docs/README.md](docs/README.md) for the implemented-vs-missing breakdown.

## Technology Stack

### Mobile (`mobile/package.json`)

- Expo `~58.1.5`, React Native `0.88.2`, React `19.3.0`, Expo Router `~58.1.2`
- TypeScript `~6.0.3`, ESLint 9 with `eslint-config-expo`
- `expo-camera`, `expo-image-picker`, `expo-file-system`, `expo-secure-store`
- `react-native-svg` (charts), `react-native-reanimated`,
  `react-native-gesture-handler`, `react-native-safe-area-context`
- `expo-print`, `expo-sharing` (report export)
- Google Fonts: Mulish (headings) and Instrument Sans (body)

### Backend (`api/requirements.txt` + code)

- Python, FastAPI, Uvicorn
- SQLAlchemy 2.x + `psycopg[binary,pool]` (Psycopg 3)
- PostgreSQL / Supabase
- PyJWT (HS256) — imported by `api/routes/auth.py` (add `pyjwt` to
  `requirements.txt`; it is currently not listed)
- `groq` SDK, `requests`, Pillow (image compression for OCR.space)
- `python-dotenv`, `python-multipart`, pytest, httpx

## Architecture

```mermaid
flowchart LR
    subgraph Mobile["Expo React Native app (mobile/)"]
        UI["Screens (expo-router)"]
        Store["expo-secure-store\nJWT + user"]
        Svc["services/* + in-memory cache"]
    end
    subgraph API["FastAPI backend (api/, /api/v1)"]
        Auth["auth routes\nPBKDF2 + JWT"]
        Routes["business routes\nreceipts, transactions, dashboard,\nanalytics, assistant, notifications,\nreports, categories, currency"]
        Services["services/*"]
    end
    DB[("PostgreSQL / Supabase")]
    OCR["OCR.space"]
    Groq["Groq (openai/gpt-oss-20b)"]

    UI --> Svc --> API
    UI --> Store
    API --> Auth
    API --> Routes --> Services --> DB
    Services --> OCR
    Services --> Groq
```

Detailed diagrams: [docs/architecture.md](docs/architecture.md) and
[docs/workflows.md](docs/workflows.md).

## Project Structure

```text
Spend_Lens_AI/
├── api/
│   ├── database/       SQLAlchemy models, connection, PostgreSQL DDL
│   ├── routes/         FastAPI endpoint modules (10 routers)
│   ├── schemas/        Pydantic request/response models
│   ├── services/       OCR, receipt parsing, dashboard, analytics,
│   │                   transactions, assistant, notifications, reports
│   ├── utilis/         logging and exception helpers
│   ├── tests/          backend tests (connection checks)
│   ├── main.py         FastAPI app entry point
│   ├── pytest.ini      pytest config
│   └── requirements.txt
├── docs/
│   ├── README.md       documentation index
│   ├── architecture.md
│   ├── workflows.md
│   ├── mobile.md
│   ├── security.md
│   ├── development.md
│   ├── analytics-donut-chart.md
│   ├── api/            overview.md, endpoints.md
│   ├── database/       schema.md
│   └── assets/logos/   brand logos
├── ml/notebooks/       OCR experiment notebook
├── mobile/
│   ├── src/app/        Expo Router screens
│   ├── src/components/ reusable UI components
│   ├── src/constants/  theme tokens
│   ├── src/context/    AuthContext, ReceiptDraftContext
│   ├── src/hooks/      useAuthGuard, useCachedResource
│   ├── src/services/   API clients, storage, cache
│   ├── src/types/      TypeScript types
│   ├── src/utils/      formatting, validation, accessibility
│   ├── app.json        Expo config
│   └── package.json
├── UI_example/         screen design references (code.html + screen.png)
├── .env_example        backend environment template
└── LICENSE             MIT
```

## Getting Started

### Prerequisites

- Python 3.10+
- Node.js and npm
- A PostgreSQL database or Supabase project
- OCR.space API key and Groq API key
- Expo Go on a physical device, or an Android/iOS emulator/simulator

### 1. Database

Run `api/database/spendlens_schema.sql` on the target PostgreSQL database.

> **Caveat:** the SQL script is missing `user_categories`, `merchants.visits`,
> and `receipts.payment_method`, which `api/database/models.py` and the API
> use. Apply equivalent `CREATE TABLE`/`ALTER TABLE` changes matching the
> models before running all features. Also seed system categories
> (`categories` rows with `is_system = true`, `user_id = null`).
> Full details: [docs/database/schema.md](docs/database/schema.md).

Example connection strings (see `.env_example`):

- Supabase transaction pooler:
  `postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres`
- Local PostgreSQL: `postgresql://username:password@host:5432/database`

### 2. Backend

From the repository root:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r api/requirements.txt
```

Create `.env` at the repository root (template in `.env_example`):

```dotenv
DATABASE_URL=postgresql://username:password@host:5432/database
JWT_SECRET=replace_with_a_long_random_secret
JWT_ACCESS_TOKEN_EXPIRE_MINUTES=60
JWT_REFRESH_TOKEN_EXPIRE_DAYS=30
GROQ_API_KEY=your_groq_api_key
OCR_API_KEY=your_ocr_space_api_key
```

Never commit real keys or credentials. `JWT_SECRET` is required or the app fails
at import time.

Start the API (bind to `0.0.0.0` so a device on the LAN can reach it):

```powershell
.\.venv\Scripts\python.exe -m uvicorn api.main:app --host 0.0.0.0 --port 8000 --reload
```

Endpoints:

- Root: `http://127.0.0.1:8000/`
- Health: `http://127.0.0.1:8000/health`
- Swagger UI: `http://127.0.0.1:8000/docs`
- ReDoc: `http://127.0.0.1:8000/redoc`

All application routes use the `/api/v1` prefix.

### 3. Mobile Application

```powershell
Set-Location mobile
npm install
```

Create `mobile/.env` with **only the API origin** (no `/api/v1` suffix; the
mobile service modules append `/api/v1/...` themselves):

```dotenv
EXPO_PUBLIC_API_BASE_URL=http://<BACKEND-HOST-OR-LAN-IP>:8000
```

- On a physical device, use the development computer's LAN IP address and make
  sure both are on the same network. Do not use `localhost`/`127.0.0.1` on the
  phone.
- Restart Expo after changing environment values.

Start the app:

```powershell
npm start
```

Other scripts: `npm run android`, `npm run ios`, `npm run web`, `npm run lint`,
`npm run reset-project`.

## Backend Tests

Run pytest from the `api/` directory (`api/pytest.ini` sets
`pythonpath = .` and `testpaths = tests`, and the tests import
`database.connection`):

```powershell
Set-Location api
..\.venv\Scripts\python.exe -m pytest
```

The current tests verify the database environment and a live `SELECT 1`
connection against the database configured in `.env`.

## API Summary

| Area | Base path | Endpoints (see [docs/api/endpoints.md](docs/api/endpoints.md)) |
| --- | --- | --- |
| Authentication | `/api/v1/auth` | `POST /signup`, `POST /login`, `POST /refresh`, `GET /me`, `POST /logout` |
| Categories | `/api/v1/categories` | `GET /`, `PUT /selection` |
| Currency | `/api/v1/currency` | `GET /`, `GET /preference`, `PUT /preference` |
| Receipts | `/api/v1/receipts` | `POST /scan`, `POST /confirm`, `POST /manual` |
| Dashboard | `/api/v1/dashboard` | `GET /` |
| Transactions | `/api/v1/transactions` | `GET /`, `GET /{id}`, `PATCH /{id}`, `DELETE /{id}` |
| Analytics | `/api/v1/analytics` | `GET /` |
| Assistant | `/api/v1/assistant` | `POST /conversations`, `GET /conversations`, `GET /conversations/{id}`, `POST /conversations/{id}/messages`, `DELETE /conversations/{id}` |
| Notifications | `/api/v1/notifications` | `GET /`, `GET /unread-count`, `PATCH /{id}/read`, `PATCH /read-all`, `DELETE /{id}` |
| Monthly Reports | `/api/v1/reports` | `POST /{year}/{month}/generate`, `GET /`, `GET /{year}/{month}` |

Auth: all routes except `/`, `/health`, `/auth/signup`, `/auth/login`, and
`/auth/refresh` require `Authorization: Bearer <access_token>`.

## Documentation

- [Documentation index](docs/README.md)
- [System architecture](docs/architecture.md)
- [API overview](docs/api/overview.md) · [Endpoint reference](docs/api/endpoints.md)
- [Database schema](docs/database/schema.md)
- [Workflows and business rules](docs/workflows.md)
- [Mobile app](docs/mobile.md)
- [Security notes](docs/security.md)
- [Development guide](docs/development.md)
- [Analytics donut chart notes](docs/analytics-donut-chart.md)

## Development Status

**In development.** The core receipt-to-analytics flow is implemented across
the mobile app and API. Restock prediction and budget features exist only as
schema/UI copy, and several gaps are listed in
[docs/development.md](docs/development.md#5-repository-state--known-gaps).

## Security Notes

- Keep `JWT_SECRET`, `DATABASE_URL`, `OCR_API_KEY`, and `GROQ_API_KEY` private.
- CORS is currently open to all origins (`allow_origins=["*"]`) and should be
  restricted before production.
- Tokens are stateless JWTs with no server-side revocation; logout clears local
  storage only.
- The Supabase RLS policies in `spendlens_schema.sql` use `auth.uid()` while the
  API authenticates with its own JWTs — do not rely on RLS for API isolation
  without revisiting the design.
- `ml/notebooks/OCR_Experimenation.ipynb` contains what appears to be an
  OCR.space API key in saved output; rotate that key and clear notebook outputs.
- See [docs/security.md](docs/security.md) for the full list.

## License

This project is licensed under the MIT License. See the `LICENSE` file for
details.
