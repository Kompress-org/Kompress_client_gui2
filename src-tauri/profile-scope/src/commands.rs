//! Reads the profiles a command names from its arguments, before it runs.

use serde_json::Value;

use crate::{Scope, ScopeError};

/// The commands that work across profiles by design. Everything else stays in
/// the active profile, also a command added later that nobody listed here.
pub const MAY_LEAVE_SCOPE: &[&str] = &[
    // The person manages the profiles themselves, and names each one.
    "create_profile",
    "delete_profile",
    "copy_profile",
    "plan_profile_blueprint_import",
    "import_profile_blueprint",
    // Creates the first table of a new profile. The command itself refuses an existing one.
    "create_table",
    // Admin and the choosers show the structure of any profile without changing it.
    "get_profile_details",
    "get_table_catalog",
    "get_table_structure",
    "get_table_column_info",
    "get_table_definition",
    "get_record_count",
    "get_module_configuration",
    // Lists what uses a shared table in every profile before it is renamed.
    "list_enabled_document_templates",
    // A report can be copied from another profile. Saving it is checked.
    "list_report_assets",
    "get_report_asset",
    // Accounting compares with the previous year and carries its balances forward.
    "list_accounting_periods",
    "single_entry_get_workspace",
    "single_entry_get_statements",
    // The developer guide only publishes which screen is shown.
    "ui_guide_publish",
];

/// The arguments and fields that name a profile.
const PROFILE_KEYS: &[&str] = &[
    "profile",
    "profileName",
    "profile_name",
    "metadataProfileName",
    "sourceProfileName",
    "source_profile_name",
    "targetProfileName",
    "target_profile_name",
];

/// The fields that hold a request. Others hold what the person entered, where a
/// column may well be called `profile`.
const REQUEST_KEYS: &[&str] = &[
    "payload",
    "request",
    "target",
    "scope",
    "query",
    "channel",
    "account",
    "action",
    "asset",
    "connection",
    "review",
    "mapping",
    "document",
];

impl Scope {
    /// Refuses a command that names a profile outside this scope.
    pub fn check_command(&self, command: &str, arguments: &Value) -> Result<(), ScopeError> {
        if MAY_LEAVE_SCOPE.contains(&command) {
            return Ok(());
        }
        // Received invoices are shared. Their year is the profile they are booked in.
        self.check_fields(arguments, command.starts_with("einvoicing_"))
    }

    fn check_fields(&self, fields: &Value, has_year: bool) -> Result<(), ScopeError> {
        let Value::Object(fields) = fields else {
            return Ok(());
        };
        for (key, value) in fields {
            let key = key.as_str();
            match value {
                Value::String(profile) if PROFILE_KEYS.contains(&key) || has_year && key == "year" => {
                    self.check(profile)?;
                }
                Value::Object(_) if REQUEST_KEYS.contains(&key) => {
                    self.check_fields(value, has_year)?;
                }
                _ => {}
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn working_in(active: &str) -> Scope {
        Scope {
            active: Some(active.into()),
            sign_in: 1,
        }
    }

    #[test]
    fn commands_stay_in_the_active_and_the_shared_profile() {
        let scope = working_in("y2026");
        for profile in ["y2026", "global"] {
            assert!(scope.check_command("export_csv", &json!({ "profileName": profile })).is_ok());
        }
        for command in ["export_csv", "start_import_csv", "reindex_profile", "create_record", "a_new_command"] {
            assert!(scope.check_command(command, &json!({ "profileName": "y2025" })).is_err(), "{command}");
        }
        assert!(scope.check_command("buffers_open_table", &json!({ "profile": "y2025", "table": "bills" })).is_err());
    }

    #[test]
    fn global_never_reaches_a_year() {
        let scope = working_in("global");
        assert!(scope.check_command("create_record", &json!({ "profileName": "global" })).is_ok());
        assert!(scope.check_command("create_record", &json!({ "profileName": "y2026" })).is_err());
    }

    #[test]
    fn a_profile_inside_the_request_is_checked_too() {
        let scope = working_in("y2026");
        for arguments in [
            json!({ "payload": { "profile_name": "y2025" } }),
            json!({ "request": { "asset": { "profile_name": "y2025" } } }),
            json!({ "scope": { "kind": "profile", "profile_name": "y2025" } }),
            json!({ "action": { "kind": "beside", "target": { "kind": "table", "profile": "y2025", "table": "bills" } } }),
            json!({ "profileName": "y2026", "sourceProfileName": "y2025" }),
        ] {
            assert!(scope.check_command("some_command", &arguments).is_err(), "{arguments}");
        }
    }

    #[test]
    fn entered_values_are_not_mistaken_for_a_profile() {
        let arguments = json!({ "profileName": "y2026", "tableName": "users", "data": { "profile": "manager" } });
        assert!(working_in("y2026").check_command("create_record", &arguments).is_ok());
    }

    #[test]
    fn a_received_invoice_is_booked_only_in_the_active_year() {
        let scope = working_in("y2026");
        let booked_in = |year: &str| json!({ "target": { "profile_name": "global", "id": "1", "year": year } });
        assert!(scope.check_command("einvoicing_create_missing", &booked_in("y2026")).is_ok());
        assert!(scope.check_command("einvoicing_create_missing", &booked_in("")).is_ok());
        assert!(scope.check_command("einvoicing_create_missing", &booked_in("y2025")).is_err());
    }

    #[test]
    fn listed_commands_may_name_another_profile() {
        let scope = working_in("global");
        for command in ["copy_profile", "get_profile_details", "single_entry_get_statements"] {
            assert!(scope.check_command(command, &json!({ "payload": { "profile_name": "y2025" } })).is_ok());
        }
    }

    #[test]
    fn commands_without_a_profile_pass() {
        assert!(Scope::default().check_command("list_themes", &Value::Null).is_ok());
        assert!(Scope::default().check_command("decimal_parse", &json!({ "value": "1" })).is_ok());
    }

    #[test]
    fn every_listed_command_exists_and_goes_through_the_check() {
        let app = include_str!("../../src/lib.rs");
        assert!(app.contains("active_profile::guarded(tauri::generate_handler!["));
        for command in MAY_LEAVE_SCOPE {
            assert!(app.contains(&format!("::{command},")), "{command} is not a command");
        }
    }
}
