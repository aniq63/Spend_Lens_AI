# API Endpoint Reference

All endpoints below are prefixed with `/api/v1` unless stated otherwise. Every
endpoint except `/`, `/health`, `POST /api/v1/auth/signup`, `POST /api/v1/auth/login`,
and `POST /api/v1/auth/refresh` requires:

```
Authorization: Bearer <access_token>
```

Derived from the route decorators and Pydantic schemas in `api/routes/` and
`api/schemas/`. "Auth: user" means `Depends(get_current_user)` is applied and
only the caller's own rows are accessible.

---

## General (no prefix)

### GET /
Returns welcome metadata: `{ success, message, version, documentation }`. No auth.

### GET /health
Returns `{ success: true, status: "healthy", service: "SpendLens AI API" }`. No auth.

---

## Authentication — `/api/v1/auth`

Source: `api/routes/auth.py`, `api/schemas/auth_schema.py`.

User object shape returned by auth endpoints (`serialize_user`):

```json
{
  "id": "uuid",
  "email": "user@example.com",
  "full_name": "Full Name",
  "email_confirmed_at": "2026-01-01T00:00:00+00:00",
  "created_at": "2026-01-01T00:00:00+00:00"
}
```

`email_confirmed_at` mirrors `created_at`; there is no email verification flow.

Token pair shape (`issue_tokens`):

```json
{
  "access_token": "<jwt>",
  "refresh_token": "<jwt>",
  "token_type": "bearer",
  "expires_in": 3600
}
```

### POST /auth/signup — 201
Public. Body (`SignupRequest`):

| Field | Type | Constraints |
| --- | --- | --- |
| `full_name` | string | 2–150 chars, trimmed |
| `email` | string | 5–255 chars, lowercased, regex `^[^@\s]+@[^@\s]+\.[^@\s]+$` |
| `password` | string | min 8 chars |

Response: `{ "message": "Registration successful.", "user": <user>, "session": <token pair> }`.

Errors: `400` `"Please enter a valid email address."`; `409`
`"An account with this email already exists. Please sign in."`; `422`
validation. Logs `New user registered: user_id=...`.

### POST /auth/login — 200
Public. Body (`LoginRequest`): `email` (5–255 chars), `password` (min 1).

Response: `{ "message": "Login successful.", ...token pair fields..., "user": <user> }`
(flattened: `access_token`, `refresh_token`, `token_type`, `expires_in` at top level).

Errors: `401` `"Invalid login credentials."` (same for unknown email and wrong
password). Logs `User logged in: user_id=...`.

### POST /auth/refresh — 200
Public. Body (`RefreshTokenRequest`): `refresh_token` (min 1).

Response: `{ "message": "Token refreshed successfully.", ...new token pair... }`.

Errors: `401` `"Invalid or expired token."` (bad signature, expired, wrong token
type, or profile no longer exists).

### GET /auth/me — 200
Auth: user. Returns the user object directly.

Errors: `401`.

### POST /auth/logout — 200
Auth: user. Response: `{ "message": "Logout successful." }`. Logs
`User logged out: user_id=...`. Does not invalidate tokens server-side.

---

## Categories — `/api/v1/categories`

Source: `api/routes/categories.py`, `api/schemas/category.py`.

`CategoryResponse`: `{ id, name, icon, colour, is_system, is_selected }`.

### GET /categories/ — 200
Auth: user. Returns all system categories (`is_system = true`) plus categories
owned by the user, ordered by `name` ascending. `is_selected` is `true` when a
row exists in `user_categories` for `(user_id, category_id)`.

Errors: unexpected failures raise `MyException` → `500` global handler format.

### PUT /categories/selection — 200
Auth: user. Replaces the user's selected categories.

Body (`CategorySelectionRequest`):

```json
{ "category_ids": ["<uuid>", "..."] }
```

Validation: at least 1 ID (422 otherwise); duplicate IDs → `400`
`"Duplicate category IDs are not allowed."`; every ID must exist and be either
system-owned or owned by the caller → `400`
`"One or more categories are invalid or unavailable."`

Behavior: deletes all existing `user_categories` rows for the user, inserts the
new set, commits. Response (`CategorySelectionResponse`):
`{ "message": "Category selection saved successfully.", "selected_category_ids": [...] }`.
Logs `Category selection saved: user_id=... count=...`.

Note: the categories endpoints do **not** create, rename, or delete categories,
and `ReceiptService` does not restrict scanning/saving to *selected* categories —
it uses all system + user-owned categories.

---

## Currency — `/api/v1/currency`

Source: `api/routes/currency_code.py`, `api/schemas/currency.py`.

Supported currencies (`SUPPORTED_CURRENCIES`):

| Code | Name | Symbol |
| --- | --- | --- |
| USD | US Dollar | `$` |
| GBP | British Pound | `£` |
| PKR | Pakistani rupee | `Rs` |
| EUR | Euro | `€` |

### GET /currency/ — 200
Auth: user. Returns the list above as `CurrencyResponse[]`
(`{ code, name, symbol }`).

### GET /currency/preference — 200
Auth: user. Returns `{ "preferred_currency_code": "<CODE>" }` for the profile.

Errors: `404` `"User profile not found."`; unexpected failures → `500` global
handler format.

### PUT /currency/preference — 200
Auth: user. Body (`CurrencyUpdateRequest`): `currency_code` (exactly 3 letters,
pattern `^[A-Za-z]{3}$`, uppercased before validation against the supported list).

Response (`CurrencyPreferenceResponse`):
`{ "message": "Currency preference updated successfully.", "preferred_currency_code": "USD" }`.

Errors: `400` `"Unsupported currency code."`; `404` `"User profile not found."`;
unexpected failures → `500` global handler format. Logs
`Currency preference updated: user_id=... currency=...`.

---

## Receipts — `/api/v1/receipts`

Source: `api/routes/receipts.py`, `api/schemas/receipt.py`,
`api/services/ocr_service.py`, `receipt_parser.py`, `receipt_service.py`.

### POST /receipts/scan — 200
Auth: user. `multipart/form-data` with a single required `file` part.

Server-side checks (in order):
1. `content_type` must be `image/jpeg`, `image/png`, or `image/webp` → else `415`
   `"Only JPEG, PNG and WebP images are supported"`.
2. Empty file → `400` `"Uploaded image is empty"`.
3. Larger than 10 MB (`MAX_IMAGE_SIZE = 10 * 1024 * 1024`) → `413`
   `"Image must be 10 MB or smaller"`.
4. User must have at least one category (system or own) → else `400`
   `"Please configure your categories first"`.

Processing runs in the threadpool:
`OCRSpaceService.extract_text(...)` → `ReceiptParser.parse(text, category_names)`.
The parser returns JSON containing `merchant_name`, `receipt_date`,
`currency_code`, `subtotal`, `discount`, `tax`, `total`, `receipt_category`,
`items[]` (each: `raw_name`, `normalized_name`, `quantity`, `unit`, `unit_price`,
`line_total`, `category`), and `notes[]`.

Warnings built by the route: each parser note, plus `"Merchant name needs review"`,
`"Receipt date needs review"`, `"Receipt total needs review"`,
`"No purchased items were identified"`, and per item `"Item N: quantity needs review"` /
`"Item N: price needs review"`.

Response (`ReceiptScanResponse`):

| Field | Type | Notes |
| --- | --- | --- |
| `extracted_text` | string | OCR.space `ParsedText` joined with newlines |
| `ocr_confidence` | number \| null | Average word confidence (0–100) when OCR.space returns word confidences |
| `processing_time_ms` | integer \| null | From OCR.space response |
| `parsed_data` | object | Raw Groq JSON (see fields above) |
| `warnings` | string[] | Items needing manual review |

Errors: `400`, `413`, `415` as above; any OCR/LLM/other exception → `502`
`"Unable to process receipt. Please try again."` (logged).

### POST /receipts/confirm — 201
Auth: user. Saves a reviewed **OCR** receipt. Body (`ReceiptConfirmRequest`):

| Field | Type | Constraints |
| --- | --- | --- |
| `merchant_name` | string \| null | max 200 |
| `receipt_date` | date | required |
| `receipt_category` | string \| null | max 100; must match an accessible category name |
| `payment_method` | string \| null | max 100 |
| `subtotal` | decimal \| null | ≥ 0 |
| `discount` | decimal | ≥ 0, default `0` |
| `tax` | decimal | ≥ 0, default `0` |
| `total` | decimal | ≥ 0, required |
| `currency_code` | string | uppercased; must be USD/GBP/PKR/EUR |
| `items` | array | min 1 item (`ReceiptItemInput`) |
| `ocr_text` | string \| null | required non-empty for OCR receipts |
| `ocr_confidence` | decimal \| null | 0–100 |
| `source` | string | default `"ocr"`; must be `ocr` or `manual` |

`ReceiptItemInput`: `raw_name` (1–255), `normalized_name` (1–255),
`quantity` (> 0), `unit` (≤ 30, optional), `unit_price` (≥ 0, optional),
`line_total` (≥ 0), `category_name` (1–100).

Route checks: `source` must be `"ocr"` → else `400`
`"Use the manual endpoint for manual expenses"`; `ocr_text` must be present → else
`400` `"OCR text is required for an OCR receipt"`.

Response (`ReceiptSavedResponse`):
`{ "id": "<uuid>", "message": "Receipt saved successfully", "source": "ocr", "processing_state": "completed", "item_count": <n> }`.

Errors: `400`, `422` (schema or `ValueError` from `ReceiptService`, e.g.
`"Invalid receipt category for this user"`, `"Invalid product category: <name>"`,
`"No categories are configured for this user"`), `500` `"Unable to save receipt"`.

### POST /receipts/manual — 201
Auth: user. Same request body as `/confirm`, but `source` must be `"manual"`
→ else `400` `"Manual endpoint requires source='manual'"`, and `ocr_text` must be
absent/empty → else `400` `"Manual expenses cannot contain OCR text"`.

Response: same shape as `/confirm` with `"message": "Manual expense saved successfully"`.
Errors: `400`, `422`, `500` `"Unable to save manual expense"`.

---

## Dashboard — `/api/v1/dashboard`

Source: `api/routes/dashboard.py`, `api/schemas/dashboard.py`,
`api/services/dashboard_service.py`.

### GET /dashboard/ — 200
Auth: user. No query parameters. Uses the server's local `date.today()`.

Response (`DashboardResponse`):

```json
{
  "user": { "full_name": "string|null", "preferred_currency_code": "USD" },
  "spending": {
    "current_month": 0.0,
    "previous_month": 0.0,
    "percentage_change": 0.0,
    "currency_code": "USD",
    "receipt_count": 0
  },
  "categories": [
    { "category_id": "uuid|null", "category_name": "string", "amount": 0.0, "percentage": 0.0 }
  ],
  "recent_transactions": [
    {
      "id": "uuid",
      "merchant_id": "uuid|null",
      "merchant_name": "string|null",
      "merchant_visits": 0,
      "description": "string|null",
      "receipt_date": "YYYY-MM-DD",
      "total": 0.0,
      "currency_code": "USD",
      "category_name": "string|null"
    }
  ]
}
```

Semantics (see also `docs/workflows.md`):
- Only `processing_state = "completed"` receipts in the user's
  `preferred_currency_code` are counted.
- Month ranges are `[first of month, first of next month)`; previous month wraps
  to December of the previous year.
- `percentage_change`: `100.0` when previous month is 0 and current > 0, `0.0`
  when both are 0, otherwise `round((current - previous) / previous * 100, 2)`.
- `categories`: receipt-level category gets the full receipt total; receipts
  with no receipt-level category have item line totals scaled by
  `receipt.total / sum(item line totals)` across their items. Sorted by amount
  descending. `percentage` is share of current-month total, rounded to 2 decimals.
- `recent_transactions`: latest 5 completed receipts in the preferred currency,
  ordered by `receipt_date desc, created_at desc`; `merchant_visits` comes from
  `merchants.visits`.

Errors: `404` with the `ValueError` message (`"User profile not found"`); `500`
`"Unable to load dashboard"`.

---

## Transactions — `/api/v1/transactions`

Source: `api/routes/transactions.py`, `api/schemas/transaction.py`,
`api/services/transaction_service.py`.

Transactions are rows in `receipts`; an item is a row in `receipt_items`.

### GET /transactions/ — 200
Auth: user. Query parameters:

| Param | Type | Default / constraints |
| --- | --- | --- |
| `page` | int | default 1, ≥ 1 |
| `page_size` | int | default 20, 1–100 |
| `search` | string | optional, max 255 chars; case-insensitive substring match against merchant name, `receipts.description`, `receipts.notes`, item `raw_name` and item `normalized_name` |
| `start_date` | date | optional, `receipt_date >= start_date` |
| `end_date` | date | optional, `receipt_date <= end_date` |
| `category_id` | UUID | optional; matches receipt-level category OR any item with that category |
| `merchant_id` | UUID | optional |
| `min_amount` | decimal | optional, ≥ 0 |
| `max_amount` | decimal | optional, ≥ 0 |
| `currency_code` | string | optional, exactly 3 chars; uppercased |
| `sort_by` | enum | `newest` (default), `oldest`, `highest`, `lowest` |

Sorting: `newest`/`oldest` use `receipt_date` then `created_at`;
`highest`/`lowest` use `total` then `receipt_date desc`.

Response (`TransactionListResponse`): `{ items: TransactionListItem[], total, page, page_size, total_pages }`,
where `total_pages = ceil(total / page_size)` (0 when no results).
`TransactionListItem` fields: `id`, `merchant_id`, `merchant_name`,
`merchant_visits`, `description`, `category_id`, `category_name`, `receipt_date`,
`total`, `currency_code`, `source`, `processing_state`, `created_at`.

Errors: `400` `"start_date cannot be after end_date"`; `400`
`"min_amount cannot exceed max_amount"`; `500` `"Unable to retrieve transactions"`.

### GET /transactions/{transaction_id} — 200
Auth: user (scoped to owner). Response (`TransactionDetailResponse`): `id`,
`merchant_id`, `merchant_name`, `merchant_visits`, `category_id`, `category_name`,
`description`, `receipt_date`, `subtotal`, `discount`, `tax`, `total`,
`currency_code`, `source`, `processing_state`, `ocr_confidence`, `ocr_text`,
`notes`, `reviewed_at`, `items` (`TransactionItemResponse[]`: `id`, `product_id`,
`category_id`, `category_name`, `raw_name`, `normalized_name`, `quantity`,
`unit`, `unit_price`, `line_total`), `created_at`, `updated_at`.

Errors: `404` `"Transaction not found"`; `500` `"Unable to retrieve transaction"`.

### PATCH /transactions/{transaction_id} — 200
Auth: user. Body (`TransactionUpdate`, all fields optional; only provided fields
are applied via `exclude_unset=True`):

| Field | Type | Constraints |
| --- | --- | --- |
| `merchant_id` | UUID \| null | must belong to the user |
| `merchant_name` | string \| null | max 200; creates/reuses normalized merchant; empty/null clears merchant |
| `category_id` | UUID \| null | must be user-owned or system category |
| `description` | string \| null | max 255 |
| `receipt_date` | date \| null | |
| `subtotal` | decimal \| null | ≥ 0 |
| `discount` | decimal \| null | ≥ 0 |
| `tax` | decimal \| null | ≥ 0 |
| `total` | decimal \| null | ≥ 0 |
| `currency_code` | string \| null | 3 chars, uppercased (not restricted to supported list on update) |
| `notes` | string \| null | |
| `items` | array \| null | `TransactionItemUpdate[]` |
| `delete_item_ids` | UUID[] | default `[]` |

`TransactionItemUpdate`: `id` (optional; present = update existing item);
`raw_name` (1–255), `normalized_name` (≤ 255), `quantity` (> 0), `unit` (≤ 30),
`unit_price` (≥ 0), `line_total` (≥ 0), `category_id`, `product_id`.

Rules:
- `merchant_id` and `merchant_name` cannot both be present → `400`
  `"Provide either merchant_id or merchant_name"`.
- Duplicate item IDs in `items` → `422` `"Duplicate receipt item IDs are not allowed"`.
- Same item ID in `items` and `delete_item_ids` → `422`
  `"An item cannot be updated and deleted together"`.
- Row is locked with `SELECT ... FOR UPDATE`; ownership violations on items or
  references raise `ValueError` → `400`.
- New items (no `id`) require `raw_name`, `quantity`, `line_total` → else `400`
  `"New items require raw_name, quantity and line_total"`. `normalized_name`
  defaults to a lowercased, whitespace-collapsed name; an empty `raw_name` → `400`
  `"Item name cannot be empty"`.
- Deleting item IDs that do not belong to the transaction → `400`
  `"One or more items to delete do not belong to this transaction"`.
- `delete_item_ids` are removed, then items are updated/created, then commit.

Response: the refreshed `TransactionDetailResponse`.
Errors: `400`, `404` `"Transaction not found"`, `500` `"Unable to update transaction"`.

### DELETE /transactions/{transaction_id} — 200
Auth: user. Deletes the receipt (items cascade via FK, products/merchants are
kept). Response: `{ "message": "Transaction deleted successfully", "transaction_id": "uuid" }`.
Errors: `404` `"Transaction not found"`; `500` `"Unable to delete transaction"`.

---

## Analytics — `/api/v1/analytics`

Source: `api/routes/analytics.py`, `api/schemas/analytics.py`,
`api/services/analytics_service.py`.

### GET /analytics/ — 200
Auth: user. Query parameters:

| Param | Type | Default / constraints |
| --- | --- | --- |
| `year` | int | optional; 2000–2100 (defaults to current year in profile timezone — see below) |
| `month` | int | optional; 1–12 |
| `currency_code` | string | optional, exactly 3 chars; defaults to profile `preferred_currency_code`; must be USD/GBP/PKR/EUR |
| `merchant_limit` | int | default 5; 1–20 |

Note on "current" period: the service computes today in `profile.timezone`
(ZoneInfo, falls back to UTC if the zone is unknown); if only `year` or only
`month` is supplied, the missing component is taken from that local current
date.

Response (`AnalyticsResponse`):

```json
{
  "period": { "year": 2026, "month": 1, "start_date": "2026-01-01", "end_date": "2026-01-31", "currency_code": "USD" },
  "month_comparison": {
    "category_name": "Food & Groceries|null",
    "current_amount": "0.00",
    "previous_amount": "0.00",
    "percentage_change": "0.00|null",
    "direction": "increased|decreased|unchanged",
    "message": "string"
  },
  "category_breakdown": {
    "total_spending": "0.00",
    "categories": [
      { "category_id": "uuid", "category_name": "string", "amount": "0.00", "percentage": "0.00" }
    ]
  },
  "spending_trend": {
    "months": [ { "year": 2025, "month": 8, "label": "Aug", "total_spending": "0.00" } ],
    "average_monthly_spending": "0.00",
    "total_spending": "0.00"
  },
  "top_merchants": [
    { "merchant_id": "uuid", "merchant_name": "string", "visits": 2, "all_time_visits": 0, "total_spending": "0.00", "average_spending": "0.00" }
  ]
}
```

Semantics:
- **Category allocation**: a receipt with a receipt-level category contributes
  its full `total` to that category; otherwise each classified item contributes
  `round(money(line_total) * (receipt.total / sum(item line_totals)), 2)`.
  Unclassified items on uncategorized receipts are excluded (their totals are in
  `total_spending` but not in any category row). Amounts are rounded HALF_UP to
  2 decimals.
- **Category comparison**: compares every category present in either month;
  `direction` is `increased`/`decreased`/`unchanged` by amount; percentage
  change is `(current - previous) / previous * 100` (2 dp) or `null` when
  previous was 0. Selection: the category with the largest positive percentage
  change; if none increased, the category with the largest absolute change;
  if no categories exist, `category_name = null`, zeros, `direction = "unchanged"`,
  message `"Not enough spending data to compare categories yet."`.
  Messages: `"You started spending on <category> this month."`,
  `"<category> spending increased by <x>% compared with last month."`,
  `"<category> spending decreased by <x>% compared with last month."`,
  `"<category> spending remained unchanged."`.
- **Overall change**: the service computes `overall_percentage_change` and adds
  it to the comparison dict, but `MonthComparison` does not declare the field,
  so FastAPI's response model drops it from the response.
- **Spending trend**: six months ending with the requested month (`offset`
  `-5..0`), each `total_spending` summed with the same currency and completed
  state; `average_monthly_spending` divides the 6-month total by 6 (always 6, not
  by months with data); labels are English month abbreviations (`Jan`…`Dec`).
- **Top merchants**: merchants ranked by current-month spending in the selected
  currency; `visits` is the number of matching receipts in the period,
  `average_spending = total_spending / visits`, `all_time_visits` is the raw
  `merchants.visits` column (currently never incremented anywhere in the code).
- Money fields in analytics responses are `Decimal` → serialized as strings.

Errors: `400` with `ValueError` message (e.g. `"Month must be between 1 and 12"`,
`"Invalid year"`, `"Unsupported currency code"`, `"User profile not found"`);
`500` `"Unable to generate analytics"`.

---

## AI Assistant — `/api/v1/assistant`

Source: `api/routes/assistant.py`, `api/schemas/assistant.py`,
`api/services/assistant_service.py`.

`ConversationResponse`: `{ id, title, created_at, updated_at }`.
`MessageResponse`: `{ id, conversation_id, role, content, metadata_, created_at }`
(note the JSON key is `metadata_`; the database column is `metadata`).

### POST /assistant/conversations — 201
Auth: user. Body (`ConversationCreate`): `title` (optional, max 255). If omitted
or null, the service stores `"New conversation"`.
Response: `ConversationResponse`.

### GET /assistant/conversations — 200
Auth: user. Query: `limit` (default 30, 1–100), `offset` (default 0, ≥ 0).
Returns `ConversationResponse[]` ordered by `updated_at desc`.

### GET /assistant/conversations/{conversation_id} — 200
Auth: user. Response: `{ "conversation": ConversationResponse, "messages": MessageResponse[] }`
with messages ordered by `created_at asc`.
Errors: `404` `"Conversation not found"`.

### POST /assistant/conversations/{conversation_id}/messages — 200
Auth: user. Body (`MessageCreate`): `content` (1–10000 chars, trimmed).

Behavior: verifies ownership (`404` `"Conversation not found"`); the user
message is persisted immediately; if the conversation title is null or
`"New conversation"` it is replaced with the first 70 characters of the
message; builds financial context (current month totals per currency for the
month-to-date, previous month totals per currency, item-level category sums,
latest 5 receipts), loads the last 12 messages (including the new user message),
calls Groq, saves the assistant message with `metadata_ = {"model": "openai/gpt-oss-20b"}`,
refreshes the conversation (which bumps `updated_at`).

Response (`AssistantChatResponse`): `{ conversation_id, user_message, assistant_message }`.

Errors: `404`, `422` validation, `502`
`"The AI assistant is temporarily unavailable"` on any failure after
persistence (the user message remains saved).

### DELETE /assistant/conversations/{conversation_id} — 204
Auth: user. Deletes the conversation; messages cascade. Empty body.
Errors: `404` `"Conversation not found"`.

---

## Notifications — `/api/v1/notifications`

Source: `api/routes/notifications.py`, `api/schemas/notification.py`,
`api/services/notification_service.py`.

`NotificationResponse`: `{ id, type, title, message, reference_id, reference_type, is_read, read_at, created_at }`.

### GET /notifications/ — 200
Auth: user. Query: `limit` (default 30, 1–100), `offset` (default 0, ≥ 0),
`unread_only` (bool, default false).

Response (`NotificationListResponse`): `{ notifications: NotificationResponse[], unread_count, total }`.
`notifications` ordered by `created_at desc`; `unread_count` counts all unread
rows regardless of `unread_only`; `total` is the count matching the filter.

### GET /notifications/unread-count — 200
Auth: user. Response: `{ "unread_count": <int> }`.

### PATCH /notifications/{notification_id}/read — 200
Auth: user. Marks one notification read (`is_read = true`, `read_at = now(UTC)`)
if it was unread; returns the notification. Idempotent for already-read rows.
Errors: `404` `"Notification not found"`.

### PATCH /notifications/read-all — 200
Auth: user. Marks every unread notification for the user as read.
Response: `{ "message": "Notifications marked as read", "updated_count": <int> }`.

### DELETE /notifications/{notification_id} — 204
Auth: user. Deletes the notification; returns empty `204` response.
Errors: `404` `"Notification not found"`.

Note: the only place in the codebase that creates notifications is
`MonthlyReportService.generate_report` in `report_service.py`, which inserts
type `monthly_report`, title `"Your monthly report is ready"`, message
`"Your <Month> <Year> spending report is ready to view."`,
`reference_type = "monthly_report"`, and `reference_id = report.id`. Budget and
restock notifications are not implemented.

---

## Monthly Reports — `/api/v1/reports`

Source: `api/routes/reports.py`, `api/schemas/report.py`,
`api/services/report_service.py`.

`MonthlyReportResponse`:

```json
{
  "id": "uuid",
  "year": 2026,
  "month": 1,
  "period_start": "2026-01-01",
  "period_end": "2026-02-01",
  "total_spending": "0.00",
  "previous_month_spending": "0.00",
  "percentage_change": "0.00|null",
  "top_category_id": "uuid|null",
  "top_category_amount": "0.00|null",
  "transaction_count": 0,
  "biggest_expense": "0.00",
  "daily_average": "0.00",
  "ai_summary": "string|null",
  "metrics": {},
  "highlights": [],
  "status": "completed",
  "generated_at": "timestamp|null",
  "created_at": "timestamp",
  "updated_at": "timestamp"
}
```

`period_end` is the first day of the following month (exclusive end).

### POST /reports/{year}/{month}/generate — 200
Auth: user. Path params are plain integers (no query constraints; service
validates). Regenerates (upserts) the report for the period.

Behavior: rejects `month` outside 1–12 and any `(year, month)` after the current
`date.today()` month with `ValueError` → `422`. Computes totals for the user's
preferred currency for the month and previous month (all receipts, regardless of
`processing_state`), percentage change (`null` if previous total is 0),
`daily_average` over elapsed days (for the current month: through today; for
past months: full calendar month; minimum 1), `biggest_expense` (max receipt
total in the currency, also regardless of processing state), category breakdown
for the preferred currency (receipt-level category or proportional item
allocation; uncategorized items grouped as `category_id: null`,
`category_name: "Uncategorized"`), highlights (`top_category`, `monthly_comparison`
when previous total > 0, `biggest_expense` when > 0), and `metrics` (period,
currency, totals, counts, `calendar_days_elapsed`, `category_breakdown`,
`currency_breakdown` for all currencies in the month). The report is committed
once with `status = "processing"`, then the Groq summary is generated (failure
→ `ai_summary` stays null), then `status = "completed"`, `generated_at = now(UTC)`,
and — only if the report row did not exist before — a `monthly_report`
notification is created.

Response (`MonthlyReportGenerateResponse`):
`{ "message": "Monthly report generated successfully", "report": MonthlyReportResponse }`.

Errors: `422` `ValueError` message (`"Month must be between 1 and 12"`,
`"Cannot generate a report for a future month"`, `"User profile not found"`);
`500` `"Unable to generate monthly report"`.

### GET /reports/ — 200
Auth: user. Query: `limit` (default 12, 1–60), `offset` (default 0, ≥ 0).
Returns `MonthlyReportResponse[]` ordered by `year desc, month desc`.

### GET /reports/{year}/{month} — 200
Auth: user. Route validates `month` 1–12 (`422` `"Month must be between 1 and 12"`).
If no report row exists → `404` `"Monthly report not found"`.
If a report exists, the service checks staleness and **regenerates it inline
(including a new Groq call, and possibly a notification if the previous state was
not completed) when any of these hold**:
- `status != "completed"` or `generated_at is null`;
- the user's preferred currency differs from `metrics.currency`;
- `metrics.period.year/month` differ from the requested period;
- current-month total or receipt count (preferred currency) differs from the
  stored `total_spending` / `transaction_count`;
- previous-month total or receipt count differs from stored
  `previous_month_spending` / `metrics.previous_month_receipt_count`;
- the latest `updated_at`/`created_at` timestamp of receipts or receipt items in
  the period (regardless of `processing_state`) is later than `generated_at`.
If regeneration fails (e.g. Groq or DB error), the service rolls back, logs, and
returns the existing stored report.

---

## Authorization and ownership summary

- Every resource route filters by `user_id` derived from the JWT subject;
  cross-user IDs return `404` (or `400` for reference validation failures).
- All list/detail queries hit rows owned by the caller; `transactions` are
  `receipts` rows; `receipt_items` rows also carry `user_id` and are checked.
- `category_id`/`product_id` references are validated against user-owned rows
  (categories may also be system categories); `merchant` references must be owned.
- `GET /categories/` includes all system categories regardless of selection.
