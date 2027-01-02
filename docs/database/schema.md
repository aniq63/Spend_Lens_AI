# Database Schema

SpendLens AI uses PostgreSQL (hosted on Supabase) with SQLAlchemy 2.x models in
`api/database/models.py` and a reference DDL script in
`api/database/spendlens_schema.sql`. The backend connects directly through
Psycopg 3 (`postgresql+psycopg://`) using `DATABASE_URL`; Supabase client
libraries are not used by the API code.

> **Important:** the DDL script and the ORM models are not perfectly in sync.
> See [Differences between the ORM and the SQL schema](#differences-between-the-orm-and-the-sql-schema).

## Conventions

- Schema: `public`.
- Primary keys: `UUID DEFAULT gen_random_uuid()` (requires `pgcrypto`).
- Timestamps: `TIMESTAMPTZ NOT NULL DEFAULT NOW()`; `updated_at` also set by
  SQLAlchemy `onupdate=func.now()` and by a database trigger (see below).
- Ownership: almost every table has `user_id UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE`; the API always filters by the authenticated user.
- Money: `NUMERIC(12,2)`; quantities `NUMERIC(12,3)`; confidence
  `NUMERIC(5,2)`; percentage change `NUMERIC(8,2)`.

## Entity-relationship diagram

```mermaid
erDiagram
    profiles ||--o{ categories : "owns (optional)"
    profiles ||--o{ user_categories : "selects"
    categories ||--o{ user_categories : "selected in"
    profiles ||--o{ merchants : "owns"
    profiles ||--o{ receipts : "records"
    merchants |o--o{ receipts : "named on"
    categories |o--o{ receipts : "classifies"
    profiles ||--o{ products : "owns"
    categories |o--o{ products : "classifies"
    receipts ||--|{ receipt_items : "contains"
    profiles ||--o{ receipt_items : "owns"
    categories |o--o{ receipt_items : "classifies"
    products |o--o{ receipt_items : "identifies"
    products ||--o{ product_aliases : "has"
    profiles ||--o{ assistant_conversations : "owns"
    assistant_conversations ||--|{ assistant_messages : "has"
    profiles ||--o{ assistant_messages : "owns"
    profiles ||--o{ notifications : "receives"
    profiles ||--o{ monthly_reports : "has"
    categories |o--o{ monthly_reports : "top category"
    profiles ||--o{ restock_predictions : "has"
    products ||--o{ restock_predictions : "predicted for"
    restock_predictions ||--o{ restock_feedback : "receives"
    profiles ||--o{ restock_feedback : "gives"
```

Tables `user_categories`, `products`, `product_aliases`, `restock_predictions`,
and `restock_feedback` exist in the schema/models but have no API endpoints
except `user_categories`, which backs the category selection endpoints.

## Tables

### 1. `profiles`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `full_name` | VARCHAR(150) | yes | | |
| `email` | VARCHAR(255) | no | | UNIQUE; stored lowercased |
| `password_hash` | VARCHAR(255) | no (ORM) / yes (SQL) | | PBKDF2 string (`pbkdf2_sha256$iters$salt$hash`) |
| `timezone` | VARCHAR(100) | no | `'UTC'` | IANA zone used by analytics |
| `preferred_currency_code` | VARCHAR(3) | no | `'USD'` | |
| `created_at` | TIMESTAMPTZ | no | `NOW()` | |
| `updated_at` | TIMESTAMPTZ | no | `NOW()` | |

### 2. `categories`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `user_id` | UUID | yes | | FK → `profiles.id` ON DELETE CASCADE |
| `name` | VARCHAR(100) | no | | |
| `icon` | VARCHAR(100) | yes | | |
| `colour` | VARCHAR(20) | yes | | |
| `is_system` | BOOLEAN | no | `FALSE` | |
| `created_at` / `updated_at` | TIMESTAMPTZ | no | `NOW()` | |

Constraints: `ck_categories_system_owner` — `(is_system = TRUE AND user_id IS NULL)
OR (is_system = FALSE AND user_id IS NOT NULL)`; index `ix_categories_user_id`.
No unique constraint on `(user_id, name)` at the DB level.

### 3. `user_categories` *(ORM/model only — missing from `spendlens_schema.sql`)*

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `user_id` | UUID | no | | FK → `profiles.id` ON DELETE CASCADE |
| `category_id` | UUID | no | | FK → `categories.id` ON DELETE CASCADE |
| `created_at` | TIMESTAMPTZ | no | `NOW()` | |

Constraints: UNIQUE `uq_user_categories(user_id, category_id)`; index
`ix_user_categories_user_id`. Used by `GET/PUT /api/v1/categories*`.

### 4. `merchants`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `user_id` | UUID | no | | FK → `profiles.id` ON DELETE CASCADE |
| `name` | VARCHAR(200) | no | | trimmed display name |
| `normalized_name` | VARCHAR(200) | no | | receipt service: lowercase, non-alphanumerics → spaces, collapsed whitespace; transaction service: lowercase + whitespace collapse only |
| `visits` | INTEGER | no | `0` | ORM only; **not in `spendlens_schema.sql`**; never incremented by application code |
| `created_at` / `updated_at` | TIMESTAMPTZ | no | `NOW()` | |

Constraints: UNIQUE `uq_merchants_user_normalized(user_id, normalized_name)`;
index `ix_merchants_user_id`.

### 5. `receipts` (also stores manual expenses)

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `user_id` | UUID | no | | FK → `profiles.id` ON DELETE CASCADE |
| `merchant_id` | UUID | yes | | FK → `merchants.id` ON DELETE SET NULL |
| `category_id` | UUID | yes | | FK → `categories.id` ON DELETE SET NULL |
| `description` | VARCHAR(255) | yes | | set to `merchant_name` on save |
| `ocr_text` | TEXT | yes | | OCR text for scanned receipts |
| `ocr_confidence` | NUMERIC(5,2) | yes | | 0–100 |
| `receipt_date` | DATE | no | | |
| `subtotal` | NUMERIC(12,2) | yes | | |
| `discount` | NUMERIC(12,2) | no | `0` | |
| `tax` | NUMERIC(12,2) | no | `0` | |
| `total` | NUMERIC(12,2) | no | | CHECK `total >= 0` |
| `currency_code` | VARCHAR(3) | no | | |
| `source` | VARCHAR(20) | no | | CHECK in (`ocr`, `manual`) |
| `processing_state` | VARCHAR(30) | no | `'completed'` | CHECK in (`pending`, `processing`, `review_required`, `completed`, `failed`); saves always write `completed` |
| `payment_method` | VARCHAR(100) | yes | | ORM only; **not in `spendlens_schema.sql`** |
| `reviewed_at` | TIMESTAMPTZ | yes | | set to save time by `ReceiptService` |
| `notes` | TEXT | yes | | |
| `created_at` / `updated_at` | TIMESTAMPTZ | no | `NOW()` | |

Indexes: `ix_receipts_user_date(user_id, receipt_date)`,
`ix_receipts_merchant_id(merchant_id)`.

### 6. `products` (product identity/catalog)

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `user_id` | UUID | no | | FK → `profiles.id` ON DELETE CASCADE |
| `category_id` | UUID | yes | | FK → `categories.id` ON DELETE SET NULL |
| `name` | VARCHAR(255) | no | | first seen `raw_name` |
| `normalized_name` | VARCHAR(255) | no | | normalized item name |
| `default_unit` | VARCHAR(30) | yes | | first seen unit |
| `created_at` / `updated_at` | TIMESTAMPTZ | no | `NOW()` | |

Constraints: UNIQUE `uq_products_user_normalized(user_id, normalized_name)`;
index `ix_products_user_id`.

### 7. `receipt_items`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `receipt_id` | UUID | no | | FK → `receipts.id` ON DELETE CASCADE |
| `user_id` | UUID | no | | FK → `profiles.id` ON DELETE CASCADE |
| `category_id` | UUID | yes | | FK → `categories.id` ON DELETE SET NULL |
| `product_id` | UUID | yes | | FK → `products.id` ON DELETE SET NULL |
| `raw_name` | VARCHAR(255) | no | | |
| `normalized_name` | VARCHAR(255) | no | | |
| `quantity` | NUMERIC(12,3) | no | | CHECK `quantity > 0` |
| `unit` | VARCHAR(30) | yes | | |
| `unit_price` | NUMERIC(12,2) | yes | | |
| `line_total` | NUMERIC(12,2) | no | | CHECK `line_total >= 0` |
| `created_at` / `updated_at` | TIMESTAMPTZ | no | `NOW()` | |

Indexes: `ix_receipt_items_receipt_id(receipt_id)`,
`ix_receipt_items_user_product(user_id, product_id)`.

### 8. `product_aliases`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `user_id` | UUID | no | | FK → `profiles.id` ON DELETE CASCADE |
| `product_id` | UUID | no | | FK → `products.id` ON DELETE CASCADE |
| `alias_name` | VARCHAR(255) | no | | raw name variant |
| `normalized_alias` | VARCHAR(255) | no | | |
| `created_at` | TIMESTAMPTZ | no | `NOW()` | |

Constraints: UNIQUE `uq_product_aliases_user_alias(user_id, normalized_alias)`;
index `ix_product_aliases_product_id`. Created automatically by
`ReceiptService._get_or_create_product` when an item's raw name differs from the
product's normalized name.

### 9. `assistant_conversations`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `user_id` | UUID | no | | FK → `profiles.id` ON DELETE CASCADE |
| `title` | VARCHAR(255) | yes | | default app-level `"New conversation"`; auto-set to first 70 chars of first message |
| `created_at` / `updated_at` | TIMESTAMPTZ | no | `NOW()` | |

Index: `ix_assistant_conversations_user_updated(user_id, updated_at)`.

### 10. `assistant_messages`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `conversation_id` | UUID | no | | FK → `assistant_conversations.id` ON DELETE CASCADE |
| `user_id` | UUID | no | | FK → `profiles.id` ON DELETE CASCADE |
| `role` | VARCHAR(20) | no | | CHECK in (`user`, `assistant`) |
| `content` | TEXT | no | | |
| `metadata` | JSONB | yes | | exposed by API as `metadata_`; assistant rows store `{"model": "openai/gpt-oss-20b"}` |
| `created_at` | TIMESTAMPTZ | no | `NOW()` | |

Index: `ix_assistant_messages_conversation_created(conversation_id, created_at)`.

### 11. `notifications`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `user_id` | UUID | no | | FK → `profiles.id` ON DELETE CASCADE |
| `type` | VARCHAR(40) | no | | only `monthly_report` is produced today |
| `title` | VARCHAR(200) | no | | |
| `message` | TEXT | no | | |
| `reference_id` | UUID | yes | | no FK; report UUID for `monthly_report` |
| `reference_type` | VARCHAR(40) | yes | | `monthly_report` |
| `is_read` | BOOLEAN | no | `FALSE` | |
| `read_at` | TIMESTAMPTZ | yes | | |
| `created_at` | TIMESTAMPTZ | no | `NOW()` | |

Index: `ix_notifications_user_read_created(user_id, is_read, created_at)`.

### 12. `monthly_reports`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `user_id` | UUID | no | | FK → `profiles.id` ON DELETE CASCADE |
| `year` | INTEGER | no | | |
| `month` | INTEGER | no | | CHECK `month BETWEEN 1 AND 12` |
| `period_start` | DATE | no | | first day of month |
| `period_end` | DATE | no | | first day of next month (exclusive); CHECK `period_end > period_start` |
| `total_spending` | NUMERIC(12,2) | no | `0` | preferred currency |
| `previous_month_spending` | NUMERIC(12,2) | yes | | |
| `percentage_change` | NUMERIC(8,2) | yes | | `null` when previous total is 0 |
| `top_category_id` | UUID | yes | | FK → `categories.id` ON DELETE SET NULL |
| `top_category_amount` | NUMERIC(12,2) | yes | | |
| `transaction_count` | INTEGER | no | `0` | receipts in preferred currency |
| `biggest_expense` | NUMERIC(12,2) | no | `0` | |
| `daily_average` | NUMERIC(12,2) | no | `0` | |
| `ai_summary` | TEXT | yes | | Groq-generated; null if generation fails |
| `metrics` | JSONB | no | `'{}'::jsonb` | full metric snapshot |
| `highlights` | JSONB | no | `'[]'::jsonb` | typed highlight objects (ORM annotation says `dict`, stored as JSON array) |
| `status` | VARCHAR(20) | no | `'pending'` | CHECK in (`pending`, `processing`, `completed`, `failed`); generation writes `processing` then `completed` |
| `generated_at` | TIMESTAMPTZ | yes | | set on completion (UTC) |
| `created_at` / `updated_at` | TIMESTAMPTZ | no | `NOW()` | |

Constraints: UNIQUE `uq_monthly_reports_user_period(user_id, year, month)`;
index `ix_monthly_reports_user_period(user_id, year, month)`.

### 13. `restock_predictions` *(schema/model only — no API)*

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `user_id` | UUID | no | | FK → `profiles.id` ON DELETE CASCADE |
| `product_id` | UUID | no | | FK → `products.id` ON DELETE CASCADE |
| `predicted_restock_date` | DATE | yes | | |
| `days_until_restock` | INTEGER | yes | | |
| `prediction_confidence` | NUMERIC(5,2) | yes | | |
| `suggested_quantity` | NUMERIC(12,3) | yes | | |
| `unit` | VARCHAR(30) | yes | | |
| `model_version` | VARCHAR(50) | no | | |
| `features_snapshot` | JSONB | yes | | |
| `status` | VARCHAR(20) | no | `'pending'` | CHECK in (`pending`, `viewed`, `dismissed`, `purchased`, `expired`) |
| `generated_at` | TIMESTAMPTZ | no | `NOW()` | |
| `expires_at` | TIMESTAMPTZ | yes | | |
| `created_at` / `updated_at` | TIMESTAMPTZ | no | `NOW()` | |

Indexes: `ix_restock_predictions_user_status(user_id, status)`,
`ix_restock_predictions_product_generated(product_id, generated_at)`.

### 14. `restock_feedback` *(schema/model only — no API)*

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `user_id` | UUID | no | | FK → `profiles.id` ON DELETE CASCADE |
| `prediction_id` | UUID | no | | FK → `restock_predictions.id` ON DELETE CASCADE |
| `action` | VARCHAR(30) | no | | CHECK in (`purchased`, `dismissed`, `snoozed`, `not_needed`) |
| `actual_purchase_date` | DATE | yes | | |
| `actual_quantity` | NUMERIC(12,3) | yes | | |
| `actual_unit` | VARCHAR(30) | yes | | |
| `notes` | TEXT | yes | | |
| `created_at` | TIMESTAMPTZ | no | `NOW()` | |

Index: `ix_restock_feedback_prediction_id(prediction_id)`.

## Row Level Security (from `spendlens_schema.sql`)

- RLS is enabled on all 13 SQL tables.
- `profiles`: `SELECT` and `UPDATE` for role `authenticated` where
  `id = (SELECT auth.uid())` (no insert/delete policy).
- `categories`: `SELECT` own or `is_system = TRUE`; `INSERT`/`UPDATE`/`DELETE`
  only own non-system rows.
- All other tables: a `_owner_all` policy for `ALL` using
  `user_id = (SELECT auth.uid())` (loop over `merchants`, `receipts`, `products`,
  `receipt_items`, `product_aliases`, `assistant_conversations`,
  `assistant_messages`, `notifications`, `monthly_reports`,
  `restock_predictions`, `restock_feedback`).

**Caveats**

1. The API authenticates with its own JWT and has no Supabase session, so
   `auth.uid()` is not set. These policies only make sense if the client talks
   to Supabase directly (it does not) or if the API connects with a role that
   bypasses RLS (the Supabase `postgres` role used by the pooler connection
   string does bypass RLS). Do not assume RLS protects queries issued by the
   FastAPI app.
2. `user_categories` has no SQL definition or RLS policy in the script; if it is
   created manually in the live database, RLS is not covered by the script.
3. There is no `auth.users` trigger; comment at the end of the script states
   authentication is handled by the FastAPI auth routes.

## Triggers

`public.set_updated_at()` is a `BEFORE UPDATE` trigger function that sets
`NEW.updated_at = NOW()`. It is attached via a DO block to `profiles`,
`categories`, `merchants`, `receipts`, `products`, `receipt_items`,
`assistant_conversations`, `monthly_reports`, `restock_predictions`.
Tables without an `updated_at` trigger: `user_categories` (no column),
`product_aliases`, `assistant_messages`, `notifications`, `restock_feedback`.

## Differences between the ORM and the SQL schema

| Item | `api/database/models.py` | `api/database/spendlens_schema.sql` | Impact |
| --- | --- | --- | --- |
| `user_categories` table | Defined (`UserCategory`) and used by `/api/v1/categories*` | Not present | A database created only from the SQL script will fail on category selection endpoints. A deployment note in the project's earlier verification states the live database does contain this table. |
| `merchants.visits` | Defined | Not present | Dashboard/analytics/transactions select `merchants.visits`; SQL-only databases fail. Added in commit `b81f9b2`. |
| `receipts.payment_method` | Defined and written by `ReceiptService.save_receipt` | Not present | Saving receipts fails on SQL-only databases. |
| `profiles.password_hash` nullability | `nullable=False` | Nullable | SQL allows a profile without a password hash, but login will fail for such a row (`verify_password` returns false for empty hash). |
| `monthly_reports.highlights` type | Annotated `Mapped[dict]` | `JSONB NOT NULL DEFAULT '[]'::jsonb` (array) | Typing mismatch only; JSON array works at runtime. |

**Developer action required:** regenerate the DDL (for example with Alembic or a
fresh dump) so `spendlens_schema.sql` matches the models and the live database.
This documentation reflects both sources and does not claim which one the live
database matches, except where explicitly noted.

## Data lifecycle notes

- Deleting a receipt (transaction) cascades to its `receipt_items`; `merchants`
  and `products` remain.
- Deleting a conversation cascades to its `assistant_messages`.
- `ReceiptService` creates `merchants`, `products`, and `product_aliases` on
  demand per user; `TransactionService` reuses/creates merchants on update but
  does not create products or aliases.
- `spendlens_schema.sql` contains no seed data for system categories; the
  categories table must be seeded separately (not present in the repository).
