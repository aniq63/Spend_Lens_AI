# Analytics Donut Chart

Implementation notes for the category spending donut chart on the Insights
screen and the compact money formatter it uses.

> Status: these edits are in the working tree and **not yet committed**:
> `mobile/src/app/insights.tsx` and `mobile/src/utils/format.ts`.

## Files

- `mobile/src/app/insights.tsx` — Insights screen (analytics charts)
- `mobile/src/utils/format.ts` — `formatCompactMoney` helper

## Donut geometry (`insights.tsx`)

Constants (`insights.tsx:53-57`):

| Constant | Value | Purpose |
| --- | --- | --- |
| `DONUT_SIZE` | `144` | Maximum rendered size in px |
| `DONUT_VIEW` | `100` | SVG viewBox width/height |
| `DONUT_RADIUS` | `38` | Circle radius in viewBox units |
| `DONUT_STROKE` | `12` | Stroke width in viewBox units |
| `DONUT_CIRCUMFERENCE` | `2 * Math.PI * DONUT_RADIUS` | Dash length equal to one full ring |

Responsive sizing (`insights.tsx:64-67`):

- `donutSize = Math.max(116, Math.min(144, Math.round(width * 0.36)))` — the
  rendered box scales with screen width between 116 px and 144 px.
- `stackBreakdown = width < 340 || fontScale >= 1.3` — the donut and legend
  stack vertically on very narrow screens or when the user's font scale is
  large; otherwise they sit side by side.

Segment computation (`insights.tsx:128-154`):

- Iterates `analytics.category_breakdown.categories`.
- Each raw percentage is clamped to `[0, 100]`; the cumulative offset is capped
  at 100 and each segment is limited to the remaining percentage so rounding
  overshoot from the server can never draw past the full ring.
- `dashArray = "<length> <circumference - length>"` (second value floored at 0)
  and `dashOffset = -(offset / 100) * circumference`.
- Segment colors cycle through `chartPalette` (8 colors) by index.
- Keys are `category_id ?? category_name` plus the index.

Rendering (`insights.tsx:363-393`):

- `<Svg viewBox="0 0 100 100" width={donutSize} height={donutSize}>` with
  `accessibilityLabel="Category spending donut chart"`.
- All circles are wrapped in `<G rotation={-90} origin="50, 50">` so segments
  start at 12 o'clock.
- A full background ring is drawn with `colors.surfaceContainerHigh`; segments
  are drawn on top with `strokeLinecap="round"`.
- Center label (`insights.tsx:396-415`): the total spending formatted with
  `formatCompactMoney(analytics.category_breakdown.total_spending, currency)`,
  rendered with `numberOfLines={1}`, `adjustsFontSizeToFit`,
  `minimumFontScale={0.6}` and horizontal padding
  `Math.round(donutSize * 0.16)` so the text fits inside the ring.
- Legend (`insights.tsx:418-445`): one row per segment with a colored dot, the
  category name (single line), and the rounded whole percentage
  (`Math.round(segment.percentage)%`).

Empty state: when there are no categories for the selected month/currency, an
`EmptyState` ("No category spending yet") replaces the donut and legend.

## `formatCompactMoney` (`mobile/src/utils/format.ts:108-135`)

Added to keep the donut center label short for large totals:

| Input magnitude (`abs`) | Output pattern | Examples |
| --- | --- | --- |
| `< 100,000` | Whole amount with digit grouping (`formatMoney` with `decimals: 0`) | `12345` → `$12,345`; `-12.4` → `-$12` |
| `>= 100,000` and `< 1,000,000` | `K` suffix; one decimal unless the scaled value is ≥ 100 or the decimal is `.0` | `123456` → `$123K`; `250000` → `$250K`; `100500` → `$100K` (rounded) |
| `>= 1,000,000` | `M` suffix; same decimal rule | `1250000` → `$1.3M`; `1000000` → `$1M`; `250000000` → `$250M` |

Details:

- Uses `getCurrencySymbol(currencyCode)`; the sign `-` is placed before the
  symbol for negative amounts (`-$1.2K`).
- `scaled >= 100` is rounded to an integer; otherwise `toFixed(1)` is used with a
  trailing `.0` stripped.
- Null/undefined/invalid values go through `toNumber` and become `$0`.

## Behavior summary

- The donut always shows the server-computed share percentages; client-side
  clamping only guards the rendered arcs.
- The chart remains legible with large font scales because the donut shrinks
  responsively, the legend stacks below, and the center total is compacted and
  auto-shrunk.
