# Temporal data in client-gui2

`[i18n].date_order` in the shared `config.toml` controls date display and input:
`day-month-year` shows `18-09-2026`; `year-month-day` shows `2026-09-18`.
Tauri validates the setting and React applies it during startup.

## Adding a field or screen

Keep dates in canonical ISO form in component state, records, filters, API
requests, sorting, calculations, and machine-readable exports. Format only at
the display boundary. Never sort formatted day-first strings.

Use the existing shared input, with canonical values and ordinary change handlers:

```tsx
import { Input } from "@/shared/ui/input";
import { formatTemporal } from "@/shared/temporal/temporal";

<Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
<Input type="datetime-local" value={timestamp} onChange={(event) => setTimestamp(event.target.value)} />
<span>{formatTemporal(record.created_at)}</span>
```

The Input displays the configured order and converts `event.target.value` back
to ISO before calling the handler. It retains partial drafts and the caret.
`min` and `max` are canonical values. Timestamp callers still decide whether a
timezone is required. The input adapter does not add a timezone or change one.

For schema-driven fields, use `temporalInputType(dataType)` for the input and
`formatFieldValue(value, dataType)` for display. For searches and pickers, use
`useRecordFormatting(profile)` and supply the table and column names. Do not
identify date fields merely because their text resembles a date.

`formatTemporal` preserves time, fractional precision and offsets. Use
`formatLocalDateTime` only when the screen intentionally displays an instant in
the browser's timezone. Time-only values do not have a date order.

When memoizing formatted values or constructing third-party charts/grids,
subscribe to `subscribeDateOrder` with `getDateOrder` and include the resulting
order in memo/effect dependencies. Do not cache formatted values in domain state.

Avoid native `<input type="date">`, locale-dependent date formatting, and
hand-built display dates. `Intl.DateTimeFormat(...).formatToParts(...)` is
appropriate for canonical timezone calculations; weekday/time-only formatting
is also allowed. Use `Intl.NumberFormat` for localized numbers.

## Dates outside the accounting period

A screen that writes a record asks before it saves a date outside the accounting
period of the profile being worked in. Use `src/records/outsidePeriod`:

- `datesToSave(writes, dateColumns(fields))` picks the days out of exactly what is
  about to be written. Pass the saved values too when the record already exists,
  so an unchanged date is not asked about again.
- `confirmDates(profile, dates, isCurrent)` asks, and returns whether to save.
  The record form and the grid use `useConfirmRecordChanges` instead, which asks
  about resets in the same dialog.
- For a record of a shared table pass `recordSearchProfile(owner, workspace)`.
- A dialog that already asks about one date adds `outsidePeriodNote` to its text.

Rust decides which days are outside. A posting date outside the period is refused,
not asked about, and a date nobody entered, such as a calculated one, is left alone.

## Regression tests

Run `yarn test:temporal` (also the default `yarn test`). No build output or new
dependencies are required. The suite covers:

- Both date orders, type mapping, invalid configuration and subscriptions.
- The actual shared Input rendered with React, including masks and unchanged
  text/time-only fields. This is server rendering, not a browser interaction test.
- The shared input event adapter: ISO submission, precision/offsets, validation,
  bounds, caret/draft preservation and restoration if a handler throws.
- Reports: chart labels/tooltips, chronological sorting, canonical drill filters,
  lookup identities, timezone defaults and unchanged machine-readable exports.
- Source-policy guards scanning every production `.ts` and `.tsx` under `src`,
  including newly added files. They reject common browser-formatting bypasses,
  native temporal inputs, and raw temporal property names rendered in JSX or
  translation arguments. Failures identify the file and explain the intended API.
  Separate positive/negative fixtures verify that these guards detect regressions.

The guards are deliberately not a full type/data-flow analysis. Arbitrary
variable names, custom wrappers, dynamic field access, and new temporal domain
types still need review and focused tests. A new temporal type should be added
to `temporalInputType` and its mapping test. If a guard flags a valid case, prefer
formatting at the rendering boundary; do not add a blanket file exemption.

The Rust test `date_order_is_typed_and_invalid_configuration_is_rejected` in
`src-tauri/src/commands/settings.rs` checks the Tauri configuration contract.
It is separate from the Node suite and requires the existing cached Rust setup.
No CI configuration exists in this package; these guards take effect when the
suite runs. Future CI should invoke `yarn test:temporal`.
