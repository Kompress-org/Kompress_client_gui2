# Viewing reports

Open **Reports**, choose a report, select its period and press **Update results**.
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

**More** contains saved selections and optional layout customization. A saved
selection stores exact dates, filters and layout, not a moving date preset.
Compatible selections survive republication. If filters or panels become
incompatible, the viewer asks for review before running the changed selection.

# Setting up the period

Report managers open **Report setup → Manage reports**. See [Creating a report](report-authoring.md) for the SQL, chart, definition import/export and publication workflow.
In the **User controls** tab:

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
ordinary filters until an author configures and publishes the period mapping.

# Focused verification

The artifact-free tests written for this change can be run with:

```sh
node --experimental-strip-types src/lib/reporting/viewer.test.ts
```

They cover date boundaries, leap years, custom-period navigation, typed period
transfer, selection restoration and workspace isolation. Rust period-validation
tests were added in `server/src/reporting/parameters.rs`. Builds, type checks and
Rust tests were not run under the repository's execution restrictions. Mounted
UI behavior still needs verification against a running application.
