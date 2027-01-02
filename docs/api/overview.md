# Backend API Overview

The SpendLens AI backend is a FastAPI application (`api/main.py`) that exposes a
versioned REST API under `/api/v1`. It handles authentication (own JWT, not
Supabase Auth), receipt OCR and AI parsing, transaction management, dashboard
and analytics aggregation, a conversational assistant, notifications, and
monthly reports.

Source of truth for this document: `api/main.py`, `api/routes/*`, `api/schemas/*`,
`api/services/*`, `api/database/*`. Where documentation and code disagree, the
code is authoritative and the difference is called out.

## Application configuration (`api/main.py`)

| Setting | Value |
| --- | --- |
| Title | `SpendLens AI API` |
| Version | `1.0.0` |
| Description | "An AI-powered personal expense intelligence system for receipt processing, expense tracking, analytics, and intelligent financial insights." |
| OpenAPI / Swagger | `/docs` |
| ReDoc | `/redoc` |
| OpenAPI JSON | `/openapi.json` |
| Lifespan | Logs "SpendLens AI API starting..." on startup and "...shutting down..." on shutdown |
| CORS | `allow_origins=["*"]`, `allow_credentials=False`, methods `*`, headers `*` |

### Non-versioned endpoints

| Method | Path | Handler | Response |
| --- | --- | --- | --- |
| GET | `/` | `root` | `{ "success": true, "message": "Welcome to SpendLens AI API.", "version": "1.0.0", "documentation": "/docs" }` |
| GET | `/health` | `health_check` | `{ "success": true, "status": "healthy", "service": "SpendLens AI API" }` |

### Router registration

All application routers are included with the prefix `/api/v1`
(`API_PREFIX = "/api/v1"`):

| Router module | Router prefix | Tag | Full base path |
| --- | --- | --- | --- |
| `api/routes/auth.py` | `/auth` | Authentication | `/api/v1/auth` |
| `api/routes/categories.py` | `/categories` | Categories | `/api/v1/categories` |
| `api/routes/currency_code.py` | `/currency` | Currency | `/api/v1/currency` |
| `api/routes/receipts.py` | `/receipts` | Receipts | `/api/v1/receipts` |
| `api/routes/dashboard.py` | `/dashboard` | Dashboard | `/api/v1/dashboard` |
| `api/routes/transactions.py` | `/transactions` | Transactions | `/api/v1/transactions` |
| `api/routes/analytics.py` | `/analytics` | Analytics | `/api/v1/analytics` |
| `api/routes/assistant.py` | `/assistant` | AI Assistant | `/api/v1/assistant` |
| `api/routes/notifications.py` | `/notifications` | Notifications | `/api/v1/notifications` |
| `api/routes/reports.py` | `/reports` | Monthly Reports | `/api/v1/reports` |

There are **no** routes for restock predictions, budgets, bills, or user
profile editing. `restock_predictions` / `restock_feedback` exist only as
database tables and ORM models (`api/database/models.py`).

## Authentication model

- Implemented in `api/routes/auth.py`; **no Supabase Auth is used** even though
  the schema enables Supabase-style RLS (see `docs/security.md`).
- Passwords are hashed with PBKDF2-HMAC-SHA256 using 310,000 iterations and a
  16-byte random salt. Stored format:
  `pbkdf2_sha256$<iterations>$<salt hex>$<derived key hex>`.
- Tokens are JWTs signed with `JWT_SECRET` using **HS256** (PyJWT). The
  application fails at import time if `JWT_SECRET` is missing
  (`ValueError("JWT_SECRET is missing from .env")`).
- Token payload: `sub` (profile UUID string), `type` (`access` or `refresh`),
  `iat`, `exp`, `jti` (random hex).
- Default lifetimes: access token 60 minutes
  (`JWT_ACCESS_TOKEN_EXPIRE_MINUTES`), refresh token 30 days
  (`JWT_REFRESH_TOKEN_EXPIRE_DAYS`).
- Protected routes depend on `get_current_user`, which reads the
  `Authorization: Bearer <token>` header (`HTTPBearer(auto_error=False)`),
  verifies the token type is `access`, loads the profile, and returns a
  serialized user dict. Missing/invalid tokens return `401` with
  `detail = "Authentication required."` (missing) or `"Invalid or expired token."`.
- Refresh tokens are accepted only by `POST /api/v1/auth/refresh`, which issues
  a brand-new token pair.
- There is no server-side token revocation / denylist. `POST /logout` only logs
  the event; the mobile app deletes stored tokens locally.
- `serialize_user` returns `email_confirmed_at` equal to the profile's
  `created_at` (there is no real email-confirmation flow).

## Request/response conventions

- **Request bodies**: JSON (`Content-Type: application/json`) except
  `POST /api/v1/receipts/scan`, which uses `multipart/form-data` with a `file`
  field.
- **Successful responses**: JSON. Detail strings returned by the API are
  plain-language messages (for example `"Transaction not found"`).
- **Dates**: ISO `YYYY-MM-DD` strings. **Timestamps**: ISO-8601 datetimes with
  timezone (PostgreSQL `TIMESTAMPTZ` serialized by Pydantic).
- **Money**: `numeric` columns → Pydantic `Decimal` (serialized as strings in
  JSON) for transactions/analytics/reports, or `float` for dashboard responses.
  Mixing is intentional per schema and is documented per endpoint.
- **IDs**: UUID strings.

### Error formats

1. **Standard FastAPI errors** (`HTTPException`): `{"detail": "<message>"}`
   with the status code raised by the route. Request-validation failures use
   FastAPI's default `422` structure (`detail` is an array of objects with
   `loc`, `msg`, `type`).
2. **Unhandled `MyException`** (raised by categories and currency routes for
   unexpected failures): global handler returns `500`:
   ```json
   { "success": false, "message": "An internal application error occurred.", "path": "<request path>" }
   ```
3. **Any other unhandled exception**: global handler returns `500`:
   ```json
   { "success": false, "message": "Internal server error.", "path": "<request path>" }
   ```

Common status codes used across routes: `400` (business-rule/check failures),
`401` (auth), `404` (not found / not owned), `409` (duplicate email),
`413`/`415` (receipt image too large / wrong type), `422` (validation and
service `ValueError` in some routes), `500` (unexpected), `502` (OCR/AI
processing failure).

## Error message normalization on the client

The mobile client (`mobile/src/services/api.ts`) extracts `detail` from error
responses (string or validation array) and normalizes some server messages:
`"invalid login credentials"`/`"invalid_grant"` → "Incorrect email or password.
Please try again."; `429` → "Too many attempts. Please wait a moment and try
again."; `5xx` → "Something went wrong on the server. Please try again shortly."
This is client behavior, not server behavior.

## Logging and configuration

- `api/utilis/logging.py`: logger named `API-Genius` (default), level DEBUG.
  Writes to `api/logs/<MM_DD_YYYY_HH_MM_SS>.log` (directory is `api/logs/`
  because the project root is computed one level above `api/utilis`), rotating
  at 5 MB with 3 backups; console handler at INFO. Format:
  `[%(asctime)s] %(name)s - %(levelname)s - %(message)s`.
- `api/utilis/exception.py`: `MyException` captures file and line via
  `sys.exc_info()` and logs it; `error_message_detail` returns a descriptive
  string.
- `api/database/connection.py`: loads `.env`, normalizes `postgres://` and
  `postgresql://` to `postgresql+psycopg://`, percent-encodes username/password,
  creates the SQLAlchemy engine with `pool_pre_ping=True`, `pool_size=5`,
  `max_overflow=5`, `echo=False`. Sessions: `autoflush=False`,
  `autocommit=False`, `expire_on_commit=False`. `get_db` yields a session and
  closes it in `finally`.

### Environment variables consumed by the backend

| Variable | Required | Default | Read by |
| --- | --- | --- | --- |
| `DATABASE_URL` | yes | — | `api/database/connection.py` |
| `JWT_SECRET` | yes | — | `api/routes/auth.py` |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | no | `60` | `api/routes/auth.py` |
| `JWT_REFRESH_TOKEN_EXPIRE_DAYS` | no | `30` | `api/routes/auth.py` |
| `GROQ_API_KEY` | required for AI features | — | `receipt_parser.py`, `assistant_service.py`, `report_service.py` (optional there: report still saves with `ai_summary = null` and a warning log) |
| `OCR_API_KEY` | required for scanning | — | `ocr_service.py` |

Startup behavior when keys are missing: `connection.py` and `auth.py` raise at
import time; `OCRSpaceService`, `ReceiptParser`, and `AssistantService` raise
when instantiated on a request; `MonthlyReportService._generate_ai_summary`
returns `None` and logs a warning.

## AI and OCR integrations

| Integration | Module | Details |
| --- | --- | --- |
| OCR.space | `api/services/ocr_service.py` (`OCRSpaceService`) | `POST https://api.ocr.space/parse/image`, header `apikey`; form data `OCREngine=3`, `isTable=true`, `scale=true`, `detectOrientation=true`; timeout 180 s. Images over 950 KB are converted to RGB, EXIF-transposed, downscaled to max dimension 2400 px, and JPEG-compressed at qualities 85/75/65/55, then repeatedly resized ×0.75 (until max side ≤ 600) while still oversized. Average word confidence is computed from `TextOverlay` word `WordConf` values when present. |
| Groq (receipt parsing) | `api/services/receipt_parser.py` (`ReceiptParser`) | Model `openai/gpt-oss-20b`; strict JSON-schema `response_format` (`spendlens_receipt`) with enums for currency (USD/GBP/PKR/EUR) and user categories; `temperature=0`, `reasoning_effort="medium"`. Prompt instructs not to invent data and treats OCR text as untrusted. |
| Groq (assistant) | `api/services/assistant_service.py` (`AssistantService`) | Model `openai/gpt-oss-20b`; system prompt embeds a financial context JSON; last `HISTORY_LIMIT = 12` messages included; `temperature=0.3`, `max_completion_tokens=1200`. |
| Groq (monthly report summary) | `api/services/report_service.py` (`MonthlyReportService`) | Model `openai/gpt-oss-20b`; prompt receives calculated `metrics` and `highlights` and is instructed not to compute or change numbers; `temperature=0.2`, `max_completion_tokens=700`. Failures are swallowed and logged; `ai_summary` stays `None`. |

## Related documentation

- Endpoint reference: [endpoints.md](endpoints.md)
- Database schema: [../database/schema.md](../database/schema.md)
- End-to-end workflows: [../workflows.md](../workflows.md)
- Security: [../security.md](../security.md)
