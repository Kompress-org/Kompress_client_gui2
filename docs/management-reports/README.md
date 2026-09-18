# Management reports for `rok_2017`

Import each JSON file through **Reports → Import → Choose file** with the
`rok_2017` profile selected. Import opens a temporary report. Preview it, choose
**Save report** to keep a draft, and use **Publish** separately when it is ready
for other users. These files contain definitions, not business data.

| File | Management question | Visuals |
| --- | --- | --- |
| `01-financial-performance.json` | How are revenue postings, expenses and the net result developing? | Three KPIs, monthly comparison, cumulative result, centre ranking, coverage checks |
| `02-cost-drivers.json` | Which accounts, centres and linked partners explain costs? | Cost ranking, monthly heatmap, partner and centre comparisons, expense changes |
| `03-stock-capital.json` | Where is stock capital concentrated? | Three KPIs, supplier donut, warehouse ranking, product treemap, valuation exceptions |
| `04-stock-activity.json` | Which stocked cards deserve review, and when are warehouses busy? | Recency groups, signed movement activity, warehouse heatmap, actionable detail lists |

The definitions use only the schema inspected in **multi_rust_dev2**. No data or
findings from another database were used. This profile's source tables were empty
when the reports were prepared; no company-performance conclusions are claimed.

## Reading the numbers

- Financial reports default to **1 January–31 December 2017**, inclusive. Change
  the date filters to the period you want. They use `Uctovnictvo.Datum`.
- Revenue postings are **D − MD** on accounts classified **V** in
  `Uc_Osnova.APNV`. Expenses are **MD − D** on accounts classified **N**. The
  result is their difference. Revenue includes all V accounts, not only sales.
- Account mappings are reduced to one row per account before joining. Duplicate,
  missing or invalid classifications are excluded from financial totals and
  counted as unclassified. Corrections and closing postings remain included.
  This is a management view of source postings, not a statutory P&L, EBITDA or
  cash-flow statement. Reconcile it before presenting it as company performance.
- Partner costs mean expense postings carrying a `Firma` link. They do not
  represent a complete procurement ledger or cash paid to suppliers. Centre
  comparisons depend on consistent cost and revenue allocation.
- Stock value uses the table-defined **`Hodnota`** field on cards with positive
  `Pocet MJ` and nonnegative `Hodnota`, shown in the profile currency EUR. It is
  not recalculated from quantity and purchase price. Missing/invalid values and
  negative quantities are excluded and counted separately. Current card balances are not historical inventory balances.
  Quantities from different cards are never added together as if all units matched.
- Supplier concentration includes the largest eight suppliers **plus Other**.
  Product, warehouse and account rankings have explicit top-N limits. Detail
  tables use stable IDs to distinguish repeated names.
- Stock recency is measured relative to the **latest movement date in this
  profile**, not today's date. No movement history is a separate category, not
  evidence of dead stock. The report shows its actual date coverage.
- Positive and negative movement rows are labelled by their sign. The reports do
  not assume a sign means sales or purchases, or that movement price is unit cost.
- Empty source tables leave monetary aggregates blank and record counts at zero.
  Missing months are not invented; expense changes compare successive observed
  months. Quality checks are part of the presentation, not a hidden adjustment.

## Suggested presentation

1. Confirm source coverage, period and classifications in report 01.
2. Explain the performance trend, then use report 02 to identify accounts and
   allocations that deserve investigation. Compare like-for-like periods.
3. Show where stock capital sits in report 03, including valuation exclusions.
4. Use report 04 to assign a review of high-value cards with old or missing
   movements. Confirm demand, history completeness and stock accuracy before
   changing ordering or discounting policies.

Each chart includes a short interpretation note. Detail tables support review and
CSV export. All queries are embedded, so no separately installed dataset or report
ID is needed. Source-table permissions still apply.

## Verification

The accompanying `reports.test.ts` checks import/export round trips, query/filter
references, chart fields and chart construction with synthetic and empty results.
It installs nothing and emits no build artifacts:

```sh
node --experimental-strip-types --test client-gui2/docs/management-reports/reports.test.ts
```

All 21 queries also passed PostgreSQL planning against `multi_rust_dev2` and
execution with fictional CTE rows in a read-only transaction. Assertions cover
financial totals, reversal signs, duplicate account mappings, stock valuation
exclusions (including a recorded Hodnota different from quantity × price), supplier reconciliation and recency relative to historical data.
No temporary rows were inserted. To repeat that test from the repository root:

```sh
python3 client-gui2/docs/management-reports/sql.test.py
```

PostgreSQL planning does not guarantee identical DataFusion behaviour.
Live DataFusion preview is still required after import. These files have not been
saved or published into the application.
