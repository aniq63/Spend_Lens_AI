# Mobile Application

Expo SDK 58 / React Native 0.88 / React 19 / TypeScript application in
`mobile/`. Uses Expo Router (file-based routing), `expo-secure-store` for
session storage, `react-native-svg` for charts, and Google Fonts (Mulish +
Instrument Sans) loaded at startup.

## Configuration

| File | Contents |
| --- | --- |
| `mobile/package.json` | `main: expo-router/entry`; scripts `start`, `android`, `ios`, `web`, `lint` (`expo lint`), `reset-project`; key deps: `expo ~58.1.5`, `expo-router ~58.1.2`, `expo-camera ~58.0.15`, `expo-image-picker ~58.0.10`, `expo-file-system ~58.0.18`, `expo-secure-store ~58.0.4`, `expo-print ~58.0.9`, `expo-sharing ~58.0.25`, `expo-splash-screen`, `expo-font`, `expo-image`, `expo-symbols`, `expo-glass-effect`, `@expo/ui`, `react-native-svg 15.16.0`, `react-native-reanimated 4.7.1`, `react-native-gesture-handler`, `react-native-safe-area-context`, `react-native-screens`, `@expo/vector-icons`; dev: `typescript ~6.0.3`, `eslint ^9`, `eslint-config-expo ~58.0.4`. |
| `mobile/app.json` | Name "SpendLens AI", slug `spendlens-ai`, scheme `spendlens`, portrait, light UI, icon `./assets/images/spendlensAI_logo.png`, Android adaptive icon, iOS tablet disabled, web output `server`. Plugins: `expo-router`, `expo-splash-screen` (white, logo 120 px), `expo-secure-store`, `expo-sharing`, `expo-camera` (camera permission text, microphone disabled, no audio recording, barcode scanner disabled), `expo-image-picker` (photos permission text, camera/microphone disabled). Experiments: `typedRoutes`, `reactCompiler`. |
| `mobile/.env` (gitignored) | `EXPO_PUBLIC_API_BASE_URL=<scheme>://<host>:<port>` — the **origin only**, no `/api/v1` suffix. Every service module adds its own `/api/v1/...` prefix. `mobile/.env.example` currently duplicates this key (with example LAN IPs) — a cleanup candidate. |

## Directory layout (`mobile/src/`)

```
app/                Expo Router screens
components/         Reusable UI components
constants/theme.ts  Colors, spacing, radius, fonts
context/            AuthContext, ReceiptDraftContext
hooks/              useAuthGuard, useCachedResource
services/           api, auth, storage, cache, cacheKeys, domain API clients
types/              TypeScript response/request types
utils/              format, validation, categories, receipt, accessibility
```

## Navigation map

```
app/_layout.tsx         Root Stack (headerShown: false), providers, font loading, splash screen
├── index.tsx           Animated splash; after auth resolves → router.replace(...)
├── onboarding.tsx      Landing / feature intro
├── sign-in.tsx         AuthScreen mode="signin"
├── sign-up.tsx         AuthScreen mode="signup"
├── home.tsx            Home dashboard (tab: home)
├── transactions.tsx    Transaction list, filters, grouping (tab: transactions)
├── insights.tsx        Analytics + charts (tab: insights)
├── profile.tsx         Account summary, preferences link, sign out (tab: profile)
├── dashboard.tsx       Redirects to /home (legacy route)
├── preferences.tsx     Currency + category selection
├── add-expense.tsx     Entry choice: scan / upload / manual
├── receipt-camera.tsx  Camera capture + scan upload
├── receipt-review.tsx  Review parsed/manual receipt and save
├── transaction/[id].tsx       Transaction detail
├── transaction/edit/[id].tsx  Transaction edit form
├── assistant.tsx       Conversation list + chat
├── notifications.tsx   Notification list
└── report.tsx          Monthly report (params: year, month)
```

`AppTabBar` defines the four bottom tabs: `home`, `transactions`, `insights`,
`profile` (each with icon and `accessibilityRole="tab"`).

## Auth flow (`context/AuthContext.tsx`)

- State: `status: 'loading' | 'authenticated' | 'unauthenticated'`, `user`.
- Exposes `signIn(email, password)`, `signUp(fullName, email, password)`,
  `signOut()`, `authedRequest<T>(path, options)`.
- Startup restore: loads stored session from SecureStore (`loadStoredSession`).
  If no tokens → unauthenticated. Otherwise validates with `GET /auth/me`; on
  401 it attempts a single refresh and retries `/auth/me`. If the network is
  unreachable and a cached `user` exists, it restores the cached user as
  authenticated; otherwise unauthenticated.
- `authedRequest`: attaches the access token; if a call returns 401 (or no
  token is available), it performs a refresh through `authApi.refresh`. Only
  one refresh runs at a time (`refreshInFlightRef`). A failed refresh clears the
  stored session and throws `ApiError('Your session has expired. Please sign in
  again.', {status: 401, kind: 'unauthorized'})`. Network errors during refresh
  are rethrown without clearing the session.
- `signUp`: expects `response.session` with tokens → signs the user in
  immediately; if the server response has no session tokens, returns
  `{ requiresEmailConfirmation: true, message }` (the current backend always
  returns a session, so this path is only defensive).
- `signOut`: calls `POST /auth/logout` (errors are logged and ignored), then
  clears tokens + user from state and SecureStore.
- Session persistence: `services/storage.ts` stores tokens and user in
  `expo-secure-store` under `spendlens.accessToken`, `spendlens.refreshToken`,
  `spendlens.user` (JSON-validated). Persistence failures are warnings only.

## Caching (`services/cache.ts`, `hooks/useCachedResource.ts`, `services/cacheKeys.ts`)

- In-memory `Map<string, {value, updatedAt}>`; no persistence across app restarts.
- `useCachedResource(key, loader, { ttlMs = 30000, enabled = true })`:
  - Runs on screen focus (`useFocusEffect`); serves cached data while fresh
    (within TTL), otherwise refreshes in the background.
  - Subscribes to invalidation events whose prefix matches the key, then
    force-refreshes.
  - Tracks `loading`, `refreshing`, `error`, exposes `refresh()` and ignores
    out-of-order responses via a request id.
- Cache keys (`cacheKeys`): `dashboard`, `analytics:{year}-{month}:{currency|pref}:{limit|5}`,
  `transactions:list:{queryKey}`, `transactions:detail:{id}`,
  `notifications:list:{queryKey}`, `notifications:unread`,
  `assistant:conversations:{queryKey}`, `assistant:conversation:{id}`,
  `reports:report:{year}-{month}`, `reports:list:{queryKey}`,
  `preferences:categories`, `preferences:currencies`,
  `preferences:overview`, `preferences:currency`.
- Invalidators:
  - `invalidateTransactionCaches()` → prefixes `transactions`, `dashboard`,
    `analytics`, `reports:`
  - `invalidateReportCaches()` → `reports:`, `notifications`
  - `invalidateNotificationCaches()` → `notifications`
  - `invalidateAssistantCaches(conversationId?)` → `assistant:conversations`,
    and one or all `assistant:conversation:` entries
  - `invalidatePreferenceCaches()` → `preferences:`, `dashboard`, `analytics`

## API services (`services/`)

| Module | Prefix / endpoints used |
| --- | --- |
| `api.ts` | `apiRequest<T>(path, {method, body, formData, accessToken, timeoutMs})`; `ApiError` kinds `config`, `network`, `timeout`, `http`, `unauthorized`; `DEFAULT_REQUEST_TIMEOUT_MS = 15000`; `getApiBaseUrl()` trims trailing `/` from `EXPO_PUBLIC_API_BASE_URL`; error message extraction (`detail` string or validation array) and normalization; network error copy mentions "same Wi-Fi network" (general connectivity guidance). |
| `auth.ts` | `/api/v1/auth`: signup, login, refresh, me, logout. |
| `receipts.ts` | `/api/v1/receipts`: scan (multipart; `expo-file-system` `File` + `FormData` part `{name, type, bytes}` for SDK 58; timeout 120 s), confirm (timeout 45 s), manual (timeout 45 s); invalidates transaction caches after save. |
| `transactions.ts` | `/api/v1/transactions`: list (query builder), get, update (`PATCH`), remove (`DELETE`); invalidates transaction caches. |
| `dashboard.ts` | `/api/v1/dashboard/`. |
| `analytics.ts` | `/api/v1/analytics/` with year, month, currency, merchant limit. |
| `assistant.ts` | `/api/v1/assistant`: conversations list/create/get, send message (timeout 90 s), delete conversation; cache invalidation per conversation. |
| `notifications.ts` | `/api/v1/notifications`: list, unread-count, mark read, mark all read, delete; invalidates notification caches. |
| `reports.ts` | `/api/v1/reports`: list, get `/{year}/{month}`, generate `/{year}/{month}/generate`; generation and fetch timeouts 120 s; invalidates report caches. |
| `preferences.ts` | `/api/v1/currency` (list, GET/PUT preference) and `/api/v1/categories` (GET, PUT selection); invalidates preference caches. |
| `types.ts` | `AuthedRequest` type alias and `buildQuery` helper. |
| `storage.ts` | SecureStore helpers. |
| `cache.ts`, `cacheKeys.ts` | Cache store and key/invalidation conventions. |

## Screens

- **`index.tsx`** — animated logo/brand splash using `Animated` values
  (`logoOpacity`, `logoScale`, `brandOpacity`, `screenOpacity`), then routes to
  the target based on auth status.
- **`onboarding.tsx`** — feature cards (AI Scan, Clear Budgets, Restock Alerts
  as marketing copy), brand header, hero image; buttons lead to sign-up/sign-in.
- **`sign-in.tsx` / `sign-up.tsx`** — thin wrappers around `AuthScreen`
  (`mode="signin" | "signup"`), which handles field validation (`validation.ts`),
  error banners, loading state, and reads `email`/`notice` route params.
- **`add-expense.tsx`** — choose scan (camera, `/receipt-camera`), upload from
  library (`ImagePicker.launchImageLibraryAsync`), or manual entry (creates a
  manual draft and opens `/receipt-review`). Enforces `MAX_RECEIPT_BYTES`
  (10 MB) and mime allow-list before scanning. Shows scanning/error state.
- **`receipt-camera.tsx`** — `expo-camera` `CameraView` with
  `useCameraPermissions`; capture then scan via `receiptsApi.scan`; stores
  resulting draft (`createDraftFromScan`) and navigates to `/receipt-review`.
- **`receipt-review.tsx`** — editable receipt form (merchant, date, category,
  payment method, currency, subtotal/discount/tax/total, editable items with
  raw name, quantity, unit, unit price, line total, category). Detects manual
  vs OCR via `draft.source === 'manual'`. Validation includes merchant ≤ 200,
  ISO date, category must be in loaded category names, payment method ≤ 100,
  supported currency, parseable money fields. Saves via `receiptsApi.confirm` or
  `.manual`, then returns to home.
- **`home.tsx`** — cached dashboard + analytics + unread notification count;
  greeting; current-month spending card with receipt count and comparison;
  category list (top `MAX_HOME_CATEGORIES = 5`); recent transactions; shortcuts
  to insights, transactions, assistant, notifications, profile.
- **`transactions.tsx`** — paginated list with filters (`search`, `start_date`,
  `end_date`, `category_id`, `merchant_id`, `min_amount`, `max_amount`,
  `sort_by`), date presets (`this_month`, `last_month`, `last_7_days`), filter
  sheets (date/category/merchant/sort), grouping by `receipt_date`.
- **`transaction/[id].tsx`** — detail view (merchant, date, totals, item list,
  source label "Receipt scanned"/"Added manually", OCR metadata, notes), delete
  with confirmation, link to edit.
- **`transaction/edit/[id].tsx`** — full edit form backed by
  `PATCH /transactions/{id}` with `TransactionUpdate` (receipt fields, item
  edits, new items, item deletion, category picker per receipt/item).
- **`insights.tsx`** — month selector (prev/next capped at current month),
  month-over-month comparison, category donut + legend, 6-month spending trend
  line chart, top merchants, link to `/report`. Uses `react-native-svg`.
  See `docs/analytics-donut-chart.md`.
- **`report.tsx`** — monthly report for `year`/`month` params: loads/generates
  report, shows metrics, highlights, AI summary, currency breakdown; supports
  pull-to-refresh and export via `expo-print` / `expo-sharing`; month picker
  sheet.
- **`assistant.tsx`** — conversation list and chat view; starter suggestions
  ("Top merchant this month?", "Compare food vs last month?", "How much did I
  spend this month?"); optimistic user message; delete conversation with
  confirmation; Android `BackHandler` returns from chat to list; composer with
  send state.
- **`notifications.tsx`** — list with unread dots, mark all read (optimistic
  unread count), delete; tapping routes by `reference_type` (`transaction` →
  transaction detail; `monthly_report`/`report` → report screen).
- **`profile.tsx`** — account summary and preferences overview (currency and
  selected-category counts), link to `/preferences`, sign-out confirmation →
  `/onboarding`.
- **`preferences.tsx`** — loads currencies and categories in parallel; radio
  selector for primary currency; two-column category grid (toggles); defaults to
  the backend `is_selected` flags, or, when nothing is selected, pre-selects
  default category names (`food & groceries`, `transport`, `shopping`,
  `bills & utilities`, `other`); saves currency and category selection in
  parallel then goes to `/home`; requires at least one category when categories
  exist.

## Utilities

- **`utils/format.ts`** — currency symbols/codes, `toNumber`, `formatMoney`,
  `formatCompactMoney`, `formatNumber`, `formatPercentage`, month/date helpers
  (`formatMonthYear`, `formatMonthShort`, `formatDateShort`, `todayIso`,
  `daysAgoIso`, `monthDateRange`, `parsePeriodParams`, `getCurrentPeriod`,
  `getNextMonth`, `getPreviousMonth`, `canGoToNextMonth`), `isValidIsoDate`,
  `parseAmountInput`, `getGreeting`, receipt grouping label helpers.
- **`utils/validation.ts`** — `validateFullName` (2–150), `validateEmail`
  (5–255 + regex), `validatePassword` (≥ 8 when required), `validateConfirmPassword`.
- **`utils/categories.ts`** — maps category/merchant names and icon keys to
  Ionicons names (`getCategoryIcon`, `getMerchantIcon`).
- **`utils/receipt.ts`** — `SUPPORTED_RECEIPT_CURRENCIES`, allowed MIME types
  (`image/jpeg`, `image/png`, `image/webp`), `normalizeMimeType`,
  `ensureExtension`, `buildPickedReceiptImage`, `createDraftFromScan`,
  `createManualDraft`.
- **`utils/accessibility.ts`** — `MIN_FONT_SCALE = 1.08`, `MAX_FONT_SCALE = 1.6`,
  `clampFontScale`, `getDeviceFontScale`, `useAppFontScale`, `scaleTextMetric`.
  `AppText`/`AppTextInput` and sheets consume these helpers so text scales with
  the device font setting; charts and layouts adjust stacking at larger scales
  (e.g. insights stacks the donut at `fontScale >= 1.3` or width < 340).

## Design system

- `constants/theme.ts` exposes `colors` (primary `deepNavy #193B69`, accent
  `warmGold #D4943A`, neutrals, status containers for error/success/warning/info,
  overlays/glass), `chartPalette` (8 colors), `avatarPalette` (6 colors),
  `spacing` (`xs 4`, `sm 8`, `md 12`, `lg 16`, `xl 24`, `page 20`), `radius`
  (`sm 8`, `md 12`, `lg 16`, `xl 24`, `pill 999`), and `fonts`
  (Instrument Sans 400/500/600/700 for body; Mulish 600/700/800 for headings).
- Fonts are loaded in `_layout.tsx` via `@expo-google-fonts/mulish` and
  `@expo-google-fonts/instrument-sans`; the splash screen is held with
  `SplashScreen.preventAutoHideAsync()` until ready.
- Provider tree in `_layout.tsx`: `SafeAreaProvider` → `AuthProvider` →
  `ReceiptDraftProvider` → `StatusBar` + `Stack` (all routes `headerShown:
  false`, themed content style background).
- Components (`components/`): `AppTabBar`, `AppText`, `AppTextInput`,
  `AuthScreen`, `BrandHeader`, `Card`, `CategoryIcon`, `Chip`, `EmptyState`,
  `ErrorBanner`, `FormField`, `IconButton`, `InitialsAvatar`, `LoadingState`,
  `PasswordField`, `PrimaryButton`, `ScreenHeader`, `SelectSheet`.

## Guards and drafts

- `useAuthGuard()` returns auth `status`; when it becomes `unauthenticated` it
  redirects to `/onboarding`.
- `ReceiptDraftContext` holds the in-progress receipt draft
  (`draft`, `setDraft`, `clearDraft`); `useReceiptDraft` throws if used outside
  the provider. The draft is in-memory only and is lost if the app is killed.

## Known limitations / inconsistencies

- `mobile/README.md` is the default Expo template README and does not describe
  this project.
- In `services/api.ts`, the network error message tells the user to check that
  the phone and computer are on the same Wi-Fi network; that is accurate for
  local development but misleading for deployed backends.
- `add-expense`/`receipt-camera` show the API error text directly; the error
  copy therefore inherits the same "same Wi-Fi" guidance.
- The `onboarding` marketing cards mention "Clear Budgets" and "Restock Alerts",
  but no budget or restock features exist in the API or schema routes.
- `mobile/.env.example` contains duplicate `EXPO_PUBLIC_API_BASE_URL` lines.
- The web target has no file-upload path equivalent to native
  `expo-file-system` `File` bytes; receipt scanning is designed for Android/iOS
  (Expo Go).
