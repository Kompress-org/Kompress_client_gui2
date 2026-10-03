# Profile blueprint compatibility

Existing blueprints are durable business assets. Format evolution must preserve their contents and meaning. Re-exporting from the original application must not be the only recovery path: that application or profile may no longer exist.

## Supported migrations

Exports use version 3. Imports accept versions 1, 2 and 3 and normalize older formats in memory before preview, validation and import. The source file is never rewritten.

| Input | Migration |
| --- | --- |
| Version 2 | Add an empty `reports` list only when the field is absent. Preserve all supplied reports and other contents. |
| Version 1 with module settings | Also add an empty `module_tables` list when absent. Preserve explicit module selection. |
| Version 1 with top-level document settings | Move the document contract into `profile.documents_typst`, rename template `compiler_version` to `renderer_version`, and supply `source_global: false` for legacy bindings that omit it. Legacy binding sources were local to the profile. |
| Version 1 without module selection | Infer accounting, exchange-rate and document modules from their stored profile settings. |
| Document bindings with `accounting_role` | Rename it to `module_role` and qualify the five legacy role names with `accounting:`. Preserve column identities and other binding contents. Reject bindings that supply both fields. Current roles use `module_id:role_name`. |

Version 1 had several layouts despite retaining the same version number. Recognize the actual stored fields; do not assume every version 1 file has the same document layout.

Malformed supplied values are not equivalent to missing optional legacy sections. Conflicting old and new document fields must be reported rather than choosing one and losing the other. Unknown server fields remain validation errors rather than being silently discarded.

## Future changes

- Keep migrations at import boundaries. The client preview (`src/lib/blueprintDraft.ts`) and server parser (`server/src/table_definition/operations/copy_profile/portable.rs` in the adjacent server repository) must agree.
- Continue running current semantic validation and conflict review after migration. Supporting an old format does not mean bypassing table, module, document or report validation.
- Cover older layouts, preservation of supplied contents, missing versus malformed fields, migration conflicts and current-format round trips with regression tests.
- If a change cannot be migrated unambiguously, identify the affected field and design a guided mapping or conversion that preserves the original. Do not treat rejecting the entire version or requiring re-export as the finished solution.
- Do not guess how unknown future versions work. Explain the supported range and retain the original file for a compatible reader or an explicit migration.
