# Creating a report in client-gui2

Open **Reports → Report setup → Manage reports → New report**. A report contains
its own named queries, charts and user controls. It does not need
separately published datasets. Creating, saving, validating and publishing a report
does not fetch the SQL query's result rows.

The header shows the report name, publication version, draft changes and unsaved
edits. The editor has three tabs:

- **SQL:** edit a named DataFusion query, its parameters and declared output
  columns. The collapsible catalog shows schema metadata. The query key connects
  the query to charts and controls; **Rename and update references** updates all
  local references together. Queries still used by charts or controls cannot be
  removed through the query editor.
- **Charts:** select the query, chart kind and columns. Appearance, sorting and
  detail actions are expandable. Small/medium/wide sizes have defaults. Duplicate
  a chart to retain its settings. **Edit chart definitions as JSON** edits these
  same charts as text.
- **User controls:** connect report filters to query parameters, choose primary
  filters, and configure the period selector and defaults.

**Save draft** accepts unfinished SQL, missing chart mappings and unfinished
control settings. It still requires a well-formed, typed report definition.
**Validate** saves the draft, checks the definition and plans its queries using
DataFusion against the authorized schema. It checks result columns/types and
bindings without starting query execution. Missing required input values may be
supplied later by the user; declared defaults are checked when present.

Validation verifies structure, not business meaning, row-dependent chart
constraints, runtime performance, or another user's access. For example, a KPI
can still fail at runtime if its query returns several rows. **Preview** explicitly
runs queries using your account and displays current data. It is optional and
closes when configuration changes. **Publish** revalidates and publishes the saved
draft atomically; subsequent draft edits do not affect that publication.

# Use table-defined values

Choose fields from the permission-filtered catalog. Its types and currencies come
from table definitions; prefer an existing amount, balance or total to rebuilding
that calculation in report SQL. For example, the stock reports use
`Skladova_karta.Hodnota`, not quantity multiplied by purchase price.

Chart formatting is display metadata, not an SQL type conversion. DataFusion
plans arithmetic using the operand types: casting the final product does not fix
an invalid multiplication of two high-scale decimals. When a new formula is
actually required, inspect the source types, choose operand precision and scale
explicitly, and preview it in DataFusion. PostgreSQL validation alone does not
verify DataFusion's decimal coercion rules. Do not silently lower precision just
to make a query run.

# One editable definition

**Report actions** contains complete-definition editing, import/export, duplication,
version history, draft reload and archive/restore. Imported definitions create
unpublished drafts. Import does not execute queries or publish a report.

Use [report-example.json](report-example.json) as a compact example. Its SQL assumes
an `invoices` table with `invoice_date` (Date) and `amount` (exact numeric) aliases.
Replace them with aliases in your profile and choose the correct amount, date
basis and currency. Published reports are available to users who can read all
query sources used by their charts and filter lookups. There are no report grants.
Filtering, detail actions and personal views need no extra permission. Existing
source-table export permissions and destination-record permissions still apply.

The file uses the shared report contract:

- `schema_version`: `1`.
- `content.Dashboard`: the report, including `title` and optional `description`.
- `queries`: objects with a unique `key` and a dataset `definition` containing
  `sql`, `parameters`, `columns`, and optional `max_rows` (default 1000).
- `panels`: charts referencing a query key through `dataset_id`.
- `filters`: parameters exposed to users, plus their query parameter targets.
- `period`: optional DateRange, AsOfFilter or AccountingPeriodFilter selection.

A minimal chart is:

```json
{
  "id": "sales_chart",
  "title": "Monthly invoice totals",
  "dataset_id": "sales",
  "kind": "Bar",
  "x_field": "month",
  "y_fields": ["revenue"]
}
```

Chart kinds: `Bar`, `Line`, `Area`, `Pie`, `Donut`, `Scatter`, `Heatmap`, `Treemap`,
`Funnel`, `Gauge`, `Waterfall`, `Table`, `Kpi`. Optional chart fields correspond to
the appearance and action controls: `width`, `height`, `colors`, `orientation`,
`stacked`, `show_legend`, `show_labels`, `sort_order`, `sort_field`, `null_policy`,
`axis_min`, `axis_max`, `series_field`, `size_field`, `table_fields`, `actions`.
A chart defaults to width 6, height 360, source ordering and gaps for missing values.
The supported definition is typed; arbitrary JavaScript/ECharts options are not
part of this format. Exact calculations and grouping belong in DataFusion SQL.

Use symbolic enum names in text definitions. Data types are `Text`, `Integer`,
`Decimal`, `Date`, `Timestamp`, `Boolean`; number formats are `Number`, `Currency`,
`Percent`, `Compact`. Parameter controls default from their types. Date defaults
can be `Today`, `MonthStart`, `YearStart`, or `Literal`. Fixed scalar values use,
for example, `{ "value": { "Decimal": "123.45" } }`. Integer and decimal values
are strings to retain precision. Unknown fields and enum values are rejected
with their location. Native numeric enum codes are also accepted.

Edit text, then **Apply definition** to update the same draft shown in the tabs.
Invalid JSON remains in the editor until corrected or discarded. It cannot be
saved to the typed backend, but complete-definition text can be exported as a
file while unfinished. Navigating away prompts before discarding text edits.

When editing an existing report backed by separately published datasets, their
selected definitions are copied into the report draft. Saving/publishing that
draft makes those queries report-owned. Export includes these definitions;
missing source definitions must be repaired before a complete export. Report-to-
report detail actions still reference their destination report in the profile.

# Verification

Run the new artifact-free authoring tests without installing dependencies:

```sh
node --experimental-strip-types src/lib/reporting/authoring.test.ts
```

Rust regression tests cover draft/publication separation, embedded query keys,
and schema validation with a table provider that refuses all row scans. Builds,
type checks and Rust tests were not run under the repository restrictions.
Mounted UI and server integration still require verification in the existing app.
