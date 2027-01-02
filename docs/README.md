# SpendLens AI Documentation

This directory documents the SpendLens AI implementation as found in the code
(`api/`, `mobile/`, `ml/`). Where the implementation and earlier descriptions
differ, the implementation is described and the difference is noted.

## Contents

| Document | What it covers |
| --- | --- |
| [architecture.md](architecture.md) | System layers, Mermaid component and request-flow diagrams, backend module map, local deployment view |
| [api/overview.md](api/overview.md) | FastAPI app config, router registration, authentication model, error formats, logging, environment variables, AI/OCR integrations |
| [api/endpoints.md](api/endpoints.md) | Every endpoint with methods, params, request bodies, responses, and error codes |
| [database/schema.md](database/schema.md) | ER diagram, all 14 tables (incl. 13 in the SQL script), indexes, constraints, RLS policies, triggers, and ORM-vs-SQL discrepancies |
| [workflows.md](workflows.md) | Receipt scan → save, dashboard/analytics calculations, transactions, assistant, monthly reports, notifications, auth session lifecycle, client formatting rules |
| [mobile.md](mobile.md) | Expo app structure, navigation map, auth context, cache and service layers, screen inventory, design system, utilities, known limitations |
| [security.md](security.md) | Password hashing, JWT model, token storage, CORS, RLS caveat, secrets issues (incl. notebook key exposure), hardening recommendations |
| [development.md](development.md) | Setup steps, environment variables, run commands, tests and checks, known gaps |
| [analytics-donut-chart.md](analytics-donut-chart.md) | Implementation notes for the insights donut chart and `formatCompactMoney` (uncommitted changes) |

Brand assets live in `docs/assets/logos/`:

- `SpendLens AI logo.jpeg` (README header)
- `SpendLens AI Application Logo.jpeg`

## Quick facts

- **API base path:** `/api/v1` (plus `/`, `/health`, `/docs`, `/redoc`,
  `/openapi.json`).
- **Route groups:** auth, categories, currency, receipts, dashboard,
  transactions, analytics, assistant, notifications, reports.
- **AI models:** Groq `openai/gpt-oss-20b` for receipt parsing, assistant, and
  monthly report summaries; OCR.space Engine 3 for receipt OCR.
- **Auth:** own HS256 JWTs (PBKDF2-SHA256 passwords), separate from the
  Supabase-style RLS policies present in the SQL schema.
- **Supported currencies:** USD, GBP, PKR, EUR.
- **Not implemented in API/routes:** restock predictions, budgets, bill
  reminders (restock tables exist in the database only).

## Items requiring developer confirmation

1. The live database's exact schema relative to `spendlens_schema.sql` — the
   script is missing `user_categories`, `merchants.visits`, and
   `receipts.payment_method` that the ORM and endpoints use.
2. Whether the intended authorization layer is the FastAPI JWT model or
   Supabase RLS (the two currently do not work together).
3. Rotation of the OCR.space key visible in
   `ml/notebooks/OCR_Experimenation.ipynb` output.
4. Whether `pyjwt` should be added to `api/requirements.txt` (the code imports
   it).
5. Whether the uncommitted changes in `mobile/src/app/insights.tsx` and
   `mobile/src/utils/format.ts` should be committed.
6. Full end-to-end verification of receipt scanning, report generation, and
   assistant calls against live OCR.space/Groq credentials was not repeated
   during this documentation pass; behavior described here comes from reading
   the code.
