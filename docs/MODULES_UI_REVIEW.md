# Module system: UI review

Use a server running `feature/profile-module-selection`. Module management requires the **profile management** permission.

| Navigate to | What to review |
| --- | --- |
| **Server → Modules** | Select modules globally. Global selections are inherited by every profile. Save, refresh, and inspect any activation or deactivation error. |
| **Profile settings → choose a profile → Modules** | See available modules, local selections, global inheritance, and the currently enabled modules. Removing a local selection does not disable an inherited module. |
| **Create table → choose a profile / enter a new profile name → Modules** | Configure modules before creating a table. Accounting field types and new-profile currency settings follow the enabled modules. A plain profile does not require accounting. |
| **Table settings → Columns** | Accounting field types are offered only when the destination has Accounting enabled. Existing staged columns are checked again when applied. |
| **Profile settings → Blueprints → Import profile → Destination modules** | Configure the import destination, including a new profile, before importing. The blueprint does not silently enable modules. |
| **Accounting → choose a profile** | A disabled Accounting module shows a clear status instead of attempting to load accounting reports. Switch profiles or open module settings from that status. |
| **Exchange rates → choose a profile** | A disabled Exchange rates module shows a clear status. Currency-source editing is limited to users with table-management permission. |
| **Exchange rates → Preview conversion** | Enter an amount, currency, and date. Try the default policy, official rates, saved custom rates, and a one-off manual quote. Explicit dates and manual quotes require an audit reason. Previewing saves nothing. |
| **Exchange rates → Conversion audit → Find evidence** | Inspect the conversion module and expand **Provider audit evidence**. Large record/evidence identifiers and the original provider evidence are preserved exactly. |
| **Tables → an accounting table → open a record → Edit → Save with rate options** | Choose the rate for this save only. If another profile uses the row version, review the affected profiles and confirm. Ordinary **Save** uses the server default; the next record does not inherit the override. |
| **An accounting record → Ledger → Open conversion evidence** | Open the exact evidence record using the table identity returned with the journal line. Access still requires permission to read that table. |
| **Accounting → Periods → Close → revaluation preview** | See the conversion module for each valuation and expand the provider audit evidence before confirming closure. |

Global changes affect existing and future profiles. The server can refuse disabling a module while its structures or data are still in use; the UI displays that refusal without treating the change as saved.

Accounting activation requires a profile accounting currency. For a new profile, select Accounting first and choose the currency in **Create table**. The exposed API has no operation for adding an accounting currency to an existing plain profile; such activation errors remain visible.

Users without profile-management permission cannot read the module configuration API. Their existing data permissions still control access, and the server remains responsible for rejecting operations on disabled modules.

All new labels are available in English, Slovak, and Czech. Module inheritance and conversion-option tests passed. Remaining verification: the Rust module-scope and conversion-evidence ID tests, the modified journal-preview test, and this UI walkthrough. Builds and Rust tests were not run under the repository’s build/cache restrictions.
