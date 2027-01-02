# System Architecture

SpendLens AI is a mobile-first personal expense tracker with three layers:

1. **Mobile client** — Expo SDK 58 / React Native 0.88 / Expo Router app in `mobile/`.
2. **Backend API** — FastAPI application in `api/`, served under `/api/v1`.
3. **PostgreSQL database** — hosted on Supabase, accessed directly by the API
   through SQLAlchemy + Psycopg 3.

External services used by the backend: **OCR.space** (image → text) and
**Groq** (LLM `openai/gpt-oss-20b` for receipt parsing, the assistant, and
monthly report summaries).

## Component diagram

```mermaid
flowchart LR
    subgraph Mobile["Mobile app (Expo / React Native)"]
        Screens["Screens (expo-router)\nhome, transactions, insights,\nassistant, report, notifications,\nprofile, preferences,\nadd-expense, receipt-camera,\nreceipt-review"]
        Ctx["AuthContext\nReceiptDraftContext"]
        Hooks["useAuthGuard\nuseCachedResource"]
        Services["services/*.ts\nfetch via api.ts"]
        Cache["In-memory cache\n(TTL 30s + invalidation)"]
        Store["expo-secure-store\nJWTs + user"]
    end

    subgraph Backend["FastAPI backend (api/main.py, prefix /api/v1)"]
        Main["main.py\nCORS, exception handlers,\n/ and /health"]
        Auth["routes/auth.py\nPBKDF2 + HS256 JWT"]
        Routes["routes/*\nreceipts, dashboard, transactions,\nanalytics, assistant, notifications,\nreports, categories, currency"]
        ServicesBe["services/*\nReceiptService, TransactionService,\nDashboardService, AnalyticsService,\nAssistantService, MonthlyReportService,\nNotificationService, ReceiptParser,\nOCRSpaceService"]
        ORM["database/models.py\nSQLAlchemy ORM"]
        Conn["database/connection.py\npsycopg3 engine/session"]
    end

    subgraph Data["Data"]
        PG[("PostgreSQL / Supabase\n14 tables incl. RLS policies")]
    end

    subgraph AI["External services"]
        OCR["OCR.space API\nEngine 3"]
        Groq["Groq Chat Completions\nopenai/gpt-oss-20b"]
    end

    Screens --> Hooks --> Services
    Screens --> Ctx
    Services --> Cache
    Ctx --> Store
    Services -- "HTTPS REST + Bearer token" --> Main
    Main --> Auth
    Main --> Routes
    Routes --> ServicesBe
    ServicesBe --> ORM --> Conn --> PG
    ServicesBe -- "receipt scan" --> OCR
    ServicesBe -- "parse / chat / report summary" --> Groq
```

## Backend module map

| Module | Responsibility |
| --- | --- |
| `api/main.py` | FastAPI app, versioned router registration, CORS, global exception handlers, `/` and `/health`. |
| `api/routes/*.py` | Request validation, auth dependency, ownership checks, HTTP error mapping. Route files: `auth`, `categories`, `currency_code`, `receipts`, `dashboard`, `transactions`, `analytics`, `assistant`, `notifications`, `reports`. |
| `api/schemas/*.py` | Pydantic request/response models. |
| `api/services/receipt_service.py` | Saves OCR/manual receipts, resolves categories, merchants, products, product aliases. |
| `api/services/ocr_service.py` | OCR.space integration with image compression. |
| `api/services/receipt_parser.py` | Groq structured JSON extraction from OCR text with user categories. |
| `api/services/dashboard_service.py` | Home dashboard aggregation (current/previous month, categories, recent items). |
| `api/services/analytics_service.py` | Period analytics: category breakdown, month comparison, 6-month trend, top merchants. |
| `api/services/transaction_service.py` | Transaction listing/filtering, detail, update (with item edits/deletes), delete. |
| `api/services/assistant_service.py` | Conversations, financial context building, Groq chat. |
| `api/services/notification_service.py` | Create/list/mark read/delete notifications. |
| `api/services/report_service.py` | Monthly report computation, Groq summary, staleness check and regeneration. |
| `api/utilis/logging.py` | Rotating file + console logger. |
| `api/utilis/exception.py` | `MyException` and `error_message_detail`. |
| `api/database/connection.py` | Env loading, URL normalization, engine, session factory, `get_db`. |
| `api/database/models.py` | ORM models for all tables. |
| `api/database/spendlens_schema.sql` | PostgreSQL DDL + RLS + triggers (partially out of sync with models). |

## Request lifecycle

```mermaid
sequenceDiagram
    participant App as Mobile app
    participant API as FastAPI route
    participant Auth as get_current_user
    participant Svc as Service layer
    participant DB as PostgreSQL
    participant Ext as OCR.space / Groq

    App->>API: HTTP request (Bearer access token)
    API->>Auth: HTTPBearer decode (HS256, type=access)
    Auth->>DB: Load profile by sub UUID
    alt token missing/invalid/expired
        Auth-->>App: 401 {"detail": "..."}
    else valid
        Auth-->>API: serialized user dict
        API->>Svc: call with user_id (UUID from current_user["id"])
        Svc->>DB: SQL queries / writes (scoped by user_id)
        opt AI/OCR features
            Svc->>Ext: blocking HTTP call (run_in_threadpool in routes)
            Ext-->>Svc: OCR text / JSON / message
        end
        Svc-->>API: dict / ORM object / Pydantic model
        API-->>App: 200/201 JSON (or 4xx/5xx {"detail": ...})
    end
```

Notes:
- Business logic is implemented in static/instance methods on service classes;
  routes map `ValueError` to `HTTPException` with endpoint-specific codes.
- Blocking OCR/LLM calls in `receipts.scan` and `assistant.send` are wrapped in
  `starlette.concurrency.run_in_threadpool`; the assistant send route is
  `async def`.
- `categories` and `currency_code` routes catch unexpected errors and raise
  `MyException`, which is converted by the global handler into a `500` JSON body
  with `{success: false, message, path}`.
- The duplicate `get_user_id` / `authenticated_user_id` helpers in route files
  all accept either a dict or an object with an `id` attribute and parse it into
  a UUID.

## Mobile architecture summary

- Expo Router file-based routes under `mobile/src/app/`.
- Global state: `AuthProvider` (auth state, token persistence, automatic
  refresh on 401 via `authedRequest`) and `ReceiptDraftProvider` (in-memory
  receipt draft between camera/library/manual → review screen).
- Data fetching: `useCachedResource(key, loader, {ttlMs, enabled})` backed by an
  in-memory `Map` cache (`services/cache.ts`) with prefix-based invalidation
  after mutations (`services/cacheKeys.ts`).
- API client: single `apiRequest<T>(path, options)` wrapper using `fetch` with
  AbortController timeouts, JSON/FormData, optional `Authorization` header, and
  typed `ApiError` kinds (`config`, `network`, `timeout`, `http`, `unauthorized`).
- Full details in [mobile.md](mobile.md).

## Deployment view (local development)

```mermaid
flowchart LR
    Phone["Physical phone (Expo Go)\nEXPO_PUBLIC_API_BASE_URL=http://LAN_IP:8000"] -->|Wi-Fi HTTP| PC["Development computer\nuvicorn api.main:app --host 0.0.0.0 --port 8000"]
    PC -->|pooler :6543 psycopg3| Supabase[("Supabase PostgreSQL")]
    PC -->|HTTPS| OCRS["OCR.space"]
    PC -->|HTTPS| GRQ["Groq"]
```

- `mobile/.env` holds **only the origin** of the API, for example
  `EXPO_PUBLIC_API_BASE_URL=http://192.168.1.50:8000` (no `/api/v1` suffix;
  service modules prepend `/api/v1/...` themselves).
- The backend must bind to `0.0.0.0` for a physical device to reach it, and the
  device must be on the same network (or the API must be reachable otherwise).
- In this workspace the development `.env` points the mobile app at a LAN IP on
  port 8000.
