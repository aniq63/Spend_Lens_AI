# Security Notes

This document describes the security mechanisms that exist in the code, plus
gaps and risks a developer should address. It does not claim any hardening that
is not present in the repository.

## Authentication

- **Custom JWT auth** (`api/routes/auth.py`): email + password login with
  PBKDF2-HMAC-SHA256 password hashing (310,000 iterations, 16-byte random salt
  from `secrets.token_bytes`) and constant-time comparison via
  `hmac.compare_digest`.
- **JWT signing**: HS256 with `JWT_SECRET` from `.env`. Startup fails if the
  secret is missing. Tokens contain `sub` (user UUID), `type` (`access` /
  `refresh`), `iat`, `exp`, and random `jti`.
- **Token lifetimes**: `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` (default 60) and
  `JWT_REFRESH_TOKEN_EXPIRE_DAYS` (default 30).
- **Refresh tokens** are stateless and reusable until expiry; there is no
  rotation tracking, denylist, or server-side logout invalidation. Compromised
  tokens remain valid until they expire.
- **No email verification, password reset, MFA, or account lockout/rate
  limiting** exists in the code.
- `POST /auth/login` returns the same error for unknown email and wrong
  password (`"Invalid login credentials."`), which avoids user enumeration on
  login; signup still reveals whether an email exists (`409`).
- `GET /auth/me` returns `email_confirmed_at` equal to `created_at` even though
  no confirmation happened.

## Authorization

- Every data route derives `user_id` from the JWT subject and scopes queries to
  that user (`Receipt.user_id == user_id`, `Merchant.user_id == user_id`, etc.).
- Reference IDs passed in bodies/params (`category_id`, `merchant_id`,
  `product_id`, receipt item IDs, transaction IDs, conversation IDs,
  notification IDs) are checked against the user (or system categories). Cross-
  user access yields `404` or a validation `ValueError` (`400`).
- **No roles or admin endpoints** exist; every authenticated user has the same
  capabilities over their own data.

## Mobile token storage

- Tokens and the cached user object are stored with `expo-secure-store`
  (Android Keystore / iOS Keychain) under keys `spendlens.accessToken`,
  `spendlens.refreshToken`, `spendlens.user`.
- The API client attaches `Authorization: Bearer <access_token>` only through
  `authedRequest`; `signOut` clears local storage even if the server logout call
  fails.
- On a 401, the client refreshes once and retries; if the refresh fails, it
  clears the stored session.

## Data in transit and at rest

- Passwords are stored only as PBKDF2 hashes. The repository contains no plain
  password handling beyond login/signup request payloads.
- OCR text, parsed receipt data, and financial data are stored in PostgreSQL in
  the tables described in `docs/database/schema.md`.
- The development setup uses plain HTTP (`http://<LAN-IP>:8000`) between the
  phone and the local backend; use HTTPS in any real deployment.

## CORS

- `api/main.py` sets `allow_origins=["*"]`, `allow_credentials=False`,
  `allow_methods=["*"]`, `allow_headers=["*"]`, with an inline comment
  suggesting restricting origins when needed. This is permissive and should be
  narrowed for production.

## Database Row Level Security (RLS)

- `api/database/spendlens_schema.sql` enables RLS and defines policies using
  Supabase's `auth.uid()` for the `authenticated` role.
- The API does **not** use Supabase Auth sessions, so `auth.uid()` is not set
  on connections made by the backend. Access control in practice comes from the
  FastAPI route filters. If the API connects with a Supabase role that does not
  bypass RLS, queries would be blocked; if it connects with the `postgres` role
  (as with the pooler URL in `.env_example`), RLS is bypassed. Do not rely on
  these policies for API-enforced isolation without redesigning them around the
  application's own JWT identity.
- The SQL script does not cover `user_categories` (absent from the script).

## Secrets in the repository

- `.env` is gitignored; `.env_example` contains placeholders only.
- `.env_example` contains informal placeholder text for `GROQ_API_KEY` and
  `OCR_API_KEY`; it does not contain real keys.
- **Security issue found during inspection:** `ml/notebooks/OCR_Experimenation.ipynb`
  is a Colab experiment notebook whose saved cell output includes what appears
  to be an OCR.space API key (entered via an `input()`/getpass prompt). No key
  value is reproduced in this documentation. The owner should revoke/rotate
  that key and clear the notebook outputs before considering the repository
  public.
- Never commit real values for `DATABASE_URL`, `JWT_SECRET`, `GROQ_API_KEY`, or
  `OCR_API_KEY`.

## Dependency and configuration notes

- `api/routes/auth.py` imports `jwt` (PyJWT), but `api/requirements.txt` does
  **not** list `pyjwt` (or `cryptography`). Environment setup depends on PyJWT
  already being installed (for example transitively via `supabase`). Add
  `pyjwt` explicitly to the requirements.
- `api/requirements.txt` lists `uvicorn` and `fastapi` twice and includes
  `pathlib` (unnecessary on Python 3.10+).
- `api/routes/analytics.py` etc. expose detailed service error details via
  `detail` on `ValueError`; these are business messages, not stack traces.
  Unhandled exceptions return generic `500` messages and log details.
- Logs are written to `api/logs/*.log` (rotating, 5 MB × 3). Check that logs do
  not capture sensitive data before sharing them; the code logs user IDs,
  notification types, file sizes, and error messages/tracebacks.
- The backend logs in the default logger name `API-Genius` (inherited name).
- The API reads `GROQ_API_KEY` and `OCR_API_KEY` only from environment
  variables; no keys are hardcoded in `api/`.

## Recommended hardening (not implemented)

1. Rotate the OCR.space key exposed in the notebook and remove notebook outputs.
2. Add `pyjwt` to `api/requirements.txt` and pin dependency versions.
3. Introduce refresh-token rotation/revocation and a logout denylist.
4. Restrict CORS origins and require HTTPS for deployed APIs.
5. Add rate limiting on `/auth/login`, `/auth/signup`, and `/auth/refresh`.
6. Decide on one authorization model for Supabase RLS vs. the FastAPI JWT
   (e.g. remove/disable RLS for the API role, or set claims per transaction).
7. Replace the dev LAN-HTTP setup with TLS for any shared environment.
