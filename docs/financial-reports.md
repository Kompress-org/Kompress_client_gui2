# Financial reports

Open **Accounting → Financial reports** and select the profile at the top.
The configured accounting period loads automatically. The report header shows
the profile, period and bookkeeping currency; **Refresh** recalculates the figures.

Open periods default to **Include open journals**. The status bar identifies the
figures as **Provisional**, shows how many open journals are included and labels
the preview **Not saved**. Turn the switch off to view posted journals only.
Changing the scope recalculates automatically and preserves the selected report
tab and account search. Closed periods use balances frozen at closing.

Switch between **Balance sheet**, **Trial balance**, and **Profit and loss**.
Each report starts with its totals, followed by **Find account** and the account
table. Search only filters displayed rows; totals still cover every account.
Trial balance parent rows include descendants, while totals count direct amounts
once. Loading, failed calculation, an empty scope and no search matches have
separate messages. Reconciliation issues remain visible alongside the figures.

**Calculation details** is collapsed by default. It explains the selected report,
A/P/N/V, its source periods and catalogue, and individual warnings. Balance sheet
uses closing balances and the untransferred N/V result, including carried amounts.
Profit and loss uses period movements, so its result can differ from that amount.

**Save snapshot** recalculates and stores all three reports with their source data.
Saving requires closed source periods, a basis excluding open journals and
reconciled balances and movements. Unexpected balance-side warnings allow saving.
A disabled save button has one explanation and links to **Closing & settings**
when periods are open. Saving does not close or approve the accounting books.

**Saved reports** opens a separate list, newest first. Opening a snapshot displays
**Saved snapshot**, its identity, creation time and author, and whether its source
periods have changed. Refreshing a saved snapshot reloads its stored figures; it
does not recalculate them. **Current figures** returns to a fresh preview using
the current scope. Saved figures are never rewritten by later accounting changes.

If closing transfers have zeroed accounts, expand **Report options** and enable
**Before technical closing transfers (advanced)**. Select the complete set of
closed technical journals, their income/balance transfer purpose and exact closing
accounts. Their date must match the period end. Revaluation journals and reversals
are not eligible. This basis uses posted journals; open journals cannot be combined
with it. Complete selections recalculate automatically after a brief typing delay.

The existing account catalogue supplies A/P/N/V. Every account with direct balances
or movements, including subaccounts, needs its own classification. Account groups
are optional. **Account setup and access**, shown with calculation errors, provides
catalogue, module settings and standalone trial balance links. Standalone trial
balance does not require classifications. Errors show the actual server explanation.

Administrators enable `accounting` and `financial_reports_basic` and grant access
to period balances and account metadata. Technical exclusions also need closing
activity access. Users need journal and account-catalogue read permission.
These are account-level reports, without statutory form layouts or tax calculations.

Focused regression test (no build or database required):

```sh
node --test --experimental-strip-types src/lib/financialReports.test.ts
```

UI verification: open a period with only open journals; switch scope and tabs;
refresh; filter accounts without changing totals; change scope during a pending
request; check calculation errors and imbalances; open a historical snapshot and
return to current figures. Verify closed, reconciled previews can be saved and
open-journal previews cannot be saved.
