# Profile blueprint import

The current profile blueprint format is version 5. Work on a copy when resolving an import error so the original stays intact.

The obsolete `invoice_bindings.accounting_role` field is rejected. Use `module_role` with one of the current accounting roles: `accounting:name`, `accounting:tax_point_date`, `accounting:account`, `accounting:debit`, or `accounting:credit`.

The importer also rejects obsolete `accounting_transfer` table markers and `accounting_transfer_*` column or script target types. Import review and server validation continue to check all current business rules.

## Record actions

All ordinary tables support Lock, Unlock, Retire and Restore. Unlock and Restore leave frozen LOOKUP values in place. Provider acceptance of an e-invoice and approval of the books seal records permanently. Record history is automatic.

Only `owner_link_column` and `on_profile_approval` belong in `tables[].lifecycle_policy`. The importer accepts the old defaults of manual locking, allowed unlocking and enabled retirement. A parent lock on the same link as an explicit owner is redundant and imports automatically.

If import reports an obsolete setting, review its effect before changing the copy.

- For `parent_freeze_link_column`, set `owner_link_column` only if the child belongs to that parent. An ordinary reference stays independent when the parent is locked. Remove the old field once you have chosen.
- For `freeze_mode`, `unfreeze_policy` or `retirement`, remove the setting only if the standard actions are acceptable. In particular, new rows will be editable. There is no automatic seal on insert.
- Remove `versioning_mode` from the copy. The server manages record history automatically.
