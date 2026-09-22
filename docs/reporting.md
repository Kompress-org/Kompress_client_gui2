# Viewing reports

Open **Reports** and choose a report. It opens with its original scope.
Use **View period** to temporarily narrow it, or change existing filters and press **Refresh**.
The dates and filters under **Displayed results** describe the results on screen.
Changes in the controls do not affect those results until they are applied.

Frequently used filters appear beside the period. Other filters are under
**More filters**; applied values stay visible below the controls. **Reset filters**
restores the report's defaults without changing the layout.

Table rows expose the report's detail actions directly. Chart values expose their
actions when selected, with the data table available as a keyboard alternative.
Report-to-report and record navigation provide a return action and retain the
previous selection. Selections are held in memory for the current authenticated
workspace; query results are fetched again when returning.

**Saved selections** opens the saved-selection controls. **Customize layout** opens panel settings. A saved
selection stores report-defined dates, filters and layout, not a moving date preset
or the temporary viewing range.
Compatible selections survive republication. If filters or panels become
incompatible, the viewer asks for review before running the changed selection.

# Temporarily viewing a date range

In **View report**, choose **View period**, enter the inclusive start and end dates,
and select **Apply range**. **Discard range ×** restores the report's original
scope. Refresh and panel CSV exports use the active range. It is local to the
open viewer: it does not change the report, saved selections, or SQL, and it clears
when leaving the viewer, selecting a saved selection, or loading a new report
version. Other filters and panel layout remain intact when discarding the range.

The report author enables **Edit → Filters → View period → Allow date-range
filtering** for each query that should respond. Select its source table and a
schema-typed **Date** column. No new query parameters or default dates are needed.
For standalone datasets the same setting appears in their SQL editor.
Filtering happens on the permitted source table before joins and aggregation,
so totals, rankings and limits are recomputed. Existing SQL predicates still apply;
the temporary range cannot expand the report's original scope. A query can map
one date source; timestamp and free-text columns are not accepted. A source name
shadowed by a same-named SQL CTE must be renamed to make the mapping unambiguous.
Panels without a mapping are explicitly marked as unaffected while a range is active.

Reports still execute within one profile. This feature does not add cross-profile
queries. Existing report-defined periods and their filter mappings are preserved.

# Existing report-defined periods

Report managers open a report and choose **Edit**. See [Creating a report](report-authoring.md) for the SQL, chart, definition import/export and publication workflow.
Existing report-defined periods remain under **Filters → Report-defined period**:

1. Add dashboard filters and connect them to the relevant dataset parameters.
2. Mark frequently used filters **Always show this filter**. Required filters
   also remain visible.
3. Choose the period type and identify its existing filter keys:
   - **Date range:** two single date filters. Month, calendar quarter, calendar
     year, custom dates and previous/next navigation use these fields.
   - **Accounting period:** a single integer filter holding the period ID.
     Choices come from the profile's existing accounting periods, including their
     actual dates and open/closed status.
   - **As of a date:** one single date filter for point-in-time reports.
4. Describe the date basis, such as posting date or invoice date.
5. Match the end boundary to the dataset query: inclusive for `date <= $to`,
   exclusive for `date < $to`. The viewer always displays the included last day.
6. Set meaningful filter defaults, validate the report and publish it. Preview is optional.

Period filters cannot also define custom choices or lookup datasets. Accounting
periods require access to the accounting-period listing. Use accounting periods
for fiscal calendars rather than assuming that a calendar year is a fiscal year.

A panel not connected to all period filters is marked as not limited to that
period. Give those panels an explicit description of their own date scope.
Old reports remain usable without period metadata; their date fields remain
ordinary filters. Temporary viewing ranges do not replace their existing filters.

# Focused verification

The temporal report regressions can be run with:

```sh
node --test --experimental-strip-types src/lib/temporalReports.test.ts
```

They cover canonical and invalid dates, opt-in mappings, discard behavior,
unchanged definitions, old report imports, display formatting, and exports.
Rust regressions cover filtering before aggregation, inclusive boundaries,
restoring full results, source aliases, access restrictions, and invalid mappings.
From the parent workspace, run `cargo test -p server viewing_period` and
`cargo test -p common viewing_date_mapping` using the existing cached build setup.
Rust tests, builds and type checks were not run under the repository's execution
restrictions. In the UI, apply a range, export a panel, discard the range, and
confirm the original totals return without changing the report or saved selections.
