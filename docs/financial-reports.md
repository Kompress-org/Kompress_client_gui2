# Financial reports

Open **Accounting → Financial reports** and select the profile at the top.
The reports use the accounting period already configured for that profile.

1. In the account catalogue, classify each account with balances or movements:
   **A** assets, **P** equity/liabilities, **N** expenses, **V** revenue.
   Subaccounts need their own classification. Account groups are optional.
   **Open trial balance only** goes to the existing trial balance, which does not
   require classifications.
2. Choose **Preview all three reports**. Open periods default to **Include open
   journals**, so the preview includes your current draft entries. Closed periods
   default to **Posted activity** and use frozen balances. You can explicitly
   choose **Posted activity** for an open period to exclude draft entries.
3. Switch between **Balance sheet**, **Trial balance**, and **Profit and loss**. Amounts and totals
   come from the server. Search filters account rows; totals still describe the
   entire report. Parent rows in trial balance include their descendants.
4. Review reported issues. Saving requires closed source periods and reconciled
   balances and movements. An unexpected balance-side warning allows saving.
   **Save all three reports** recalculates and stores the bundle and its source
   data. This does not close or approve the accounting books.
5. Open stored results under **Saved reports**. The screen explains whether the
   source periods have since changed or been removed. Saved figures stay intact.

Balance sheet uses closing balances; its untransferred N/V result may include carried
amounts. Profit and loss uses period movements and excludes opening balances, so its
profit need not equal the untransferred result.

If year-end transfers have zeroed accounts, select **Before technical closing
transfers (advanced)**. Select the complete set of closed technical journals,
specify income/balance transfer purpose, and enter each closing account. Their
date must match the report end. Generated revaluation journals and reversals are
not eligible. The server validates the complete selection. Changing report
options requires another preview before saving.

Administrators enable `accounting` and `financial_reports_basic` and grant access
to period balances and account metadata. Technical exclusions also need closing
activity access. Users need journal and account-catalogue read permission.

These are account-level reports. This screen does not add statutory form layouts
or tax calculations.

Focused regression test (no build or database required):

```sh
node --test --experimental-strip-types src/lib/financialReports.test.ts
```

Choose **Include open journals** for a working preview of all three reports with draft movements inside the selected period. Opening balances stay unchanged. Imbalances are displayed; this basis is preview-only even when balanced. Select posted journals again to save a finalized report. Technical-closing reconstruction is a separate basis.
