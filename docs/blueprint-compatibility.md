# Profile blueprint import

Imports accept only profile blueprint version 4. Older blueprint versions and obsolete internal fields are rejected; they are not converted during import.

Version 4 rejects the obsolete `invoice_bindings.accounting_role` field. Use `module_role` with one of the current accounting roles: `accounting:name`, `accounting:tax_point_date`, `accounting:account`, `accounting:debit`, or `accounting:credit`.

Version 4 also rejects obsolete `accounting_transfer` table markers and `accounting_transfer_*` column or script target types. Import review and server validation continue to check all current business rules.

Record history is automatic. If an older file contains `tables[].lifecycle_policy.versioning_mode`, remove that field from a copy before importing it. Keep the other lifecycle settings, including freezing and retirement. The original file can stay unchanged.
