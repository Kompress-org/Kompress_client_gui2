//! The profile the person works in, and the boundary around it.
//!
//! It changes only when the person chooses a profile, which reaches Rust through
//! [`select_active_profile`]. Every command may touch the active profile and the
//! shared one, and nothing else unless [`MAY_LEAVE_SCOPE`] names it. The last
//! choice of each person is remembered by the interface, not here.

use std::sync::{Mutex, MutexGuard};

use common::proto::kompress::table_definition::ProfileTreeResponse;
use serde_json::Value;
use tauri::{
    Manager, Runtime, State,
    ipc::{Invoke, InvokeBody},
};

use crate::state::AppState;

/// The profile whose tables belong to every other profile.
const SHARED_PROFILE: &str = "global";

/// The commands that may name another profile. Everything else stays in the
/// active one, also a command added later that nobody listed here.
///
/// A command that names only a period is not seen here. Reading one stays open,
/// because a year is compared with the year before. Changing one is refused by
/// `accounting::check_period_profile`.
const MAY_LEAVE_SCOPE: &[&str] = &[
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
    // Lists what uses a shared table in every profile before it is renamed or imported into.
    "list_enabled_document_templates",
    "connect_list",
    // A report can be copied from another profile. Saving it is checked.
    "list_report_assets",
    "get_report_asset",
    // Accounting compares with the previous year and carries its balances forward.
    "list_accounting_periods",
    "single_entry_get_workspace",
    "single_entry_get_statements",
    // A shared company lists the updates waiting in every year. Applying them is checked.
    "list_company_updates",
    "preview_company_update",
    // The history of shared invoices opens files issued in every year. Issuing is checked.
    "einvoicing_preview_outgoing",
    "einvoicing_get_issued",
    "einvoicing_render_document",
    "get_document_revision",
    "get_document_template",
    "get_document_output",
    "preview_document_pdf",
    // The developer guide only publishes which screen is shown.
    "ui_guide_publish",
];

/// Maps from a column or another name the person chose to a value. A column may
/// well be called `profile`, so nothing inside them names a profile.
/// Written as [`plain`] writes a key.
const ENTERED_VALUES: &[&str] = &[
    // Records, and what scripts, warnings and posting templates read from them.
    "data",
    "rowdata",
    "inputs",
    "linkedrows",
    "values",
    "originalvalues",
    "acceptedlinks",
    // Unsaved edits of an open record.
    "baselinevalues",
    "stickyvalues",
    "lastrowvalues",
    "companyqueries",
    "valueoverrides",
    "inheritedinstants",
    // Settings of a postman, and the names shown for the values of a list.
    "headers",
    "credentials",
    "testcredentials",
    "enumlabels",
];

/// The active profile, empty until the person chooses one.
#[derive(Default)]
pub struct ActiveProfile(Mutex<String>);

impl ActiveProfile {
    /// A change assigns the whole name, so a poisoned lock still holds a valid one.
    fn name(&self) -> MutexGuard<'_, String> {
        self.0.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn current(&self) -> String {
        self.name().clone()
    }

    fn set(&self, profile: String) {
        *self.name() = profile;
    }

    pub(crate) fn clear(&self) {
        self.set(String::new());
    }

    /// Refuses a profile the person does not work in.
    pub(crate) fn check(&self, profile: &str) -> Result<(), String> {
        check(&self.name(), profile)
    }

    /// The first table may create its profile. A profile that exists already is
    /// only open to a new table while the person works in it.
    pub(crate) fn check_new_table(&self, tree: &ProfileTreeResponse, profile: &str) -> Result<(), String> {
        if tree.profiles.iter().any(|existing| existing.name == profile) {
            self.check(profile)?;
        }
        Ok(())
    }
}

/// The person chose this profile, or left theirs without choosing another one.
#[tauri::command]
pub fn select_active_profile(state: State<'_, AppState>, chosen: String) {
    state.active_profile.set(chosen);
}

/// Checks every command against the active profile before it runs.
pub fn guarded<R: Runtime>(
    commands: impl Fn(Invoke<R>) -> bool + Send + Sync + 'static,
) -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    move |invoke| {
        if let InvokeBody::Json(arguments) = invoke.message.payload() {
            let active = invoke
                .message
                .webview_ref()
                .try_state::<AppState>()
                .map(|state| state.active_profile.current())
                .unwrap_or_default();
            if let Err(error) = check_command(&active, invoke.message.command(), arguments) {
                invoke.resolver.reject(error);
                return true;
            }
        }
        commands(invoke)
    }
}

/// An empty name is no profile: shared rules and tables are saved without one,
/// and the server refuses it wherever it needs one.
fn check(active: &str, profile: &str) -> Result<(), String> {
    if profile.is_empty() || profile == SHARED_PROFILE || profile == active {
        return Ok(());
    }
    let (message, key) = if active.is_empty() {
        (format!("Choose a profile before opening {profile}"), "profile-scope-none")
    } else {
        (
            format!("Profile {profile} is not available while you work in {active}"),
            "profile-scope-outside",
        )
    };
    Err(serde_json::json!({
        "kind": "profile_scope",
        "message": message,
        "i18n_key": key,
        "args": { "profile": profile, "active": active },
    })
    .to_string())
}

fn check_command(active: &str, command: &str, arguments: &Value) -> Result<(), String> {
    if MAY_LEAVE_SCOPE.contains(&command) {
        return Ok(());
    }
    // Received invoices are shared. Their year is the profile they are booked in.
    check_fields(active, arguments, command.starts_with("einvoicing_"))
}

/// Looks for the names of profiles in every object and every list.
fn check_fields(active: &str, value: &Value, has_year: bool) -> Result<(), String> {
    match value {
        Value::Array(items) => items
            .iter()
            .try_for_each(|item| check_fields(active, item, has_year)),
        Value::Object(fields) => fields.iter().try_for_each(|(key, value)| {
            let key = plain(key);
            if value.is_object() && ENTERED_VALUES.contains(&key.as_str()) {
                return Ok(());
            }
            if key.ends_with("profile") || key.ends_with("profilename") || has_year && key == "year" {
                check_names(active, value)?;
            }
            check_fields(active, value, has_year)
        }),
        _ => Ok(()),
    }
}

/// A field that names a profile holds one name or a list of them.
fn check_names(active: &str, value: &Value) -> Result<(), String> {
    match value {
        Value::String(profile) => check(active, profile),
        Value::Array(names) => names
            .iter()
            .filter_map(Value::as_str)
            .try_for_each(|profile| check(active, profile)),
        _ => Ok(()),
    }
}

/// `profileName` and `profile_name` are the same field.
fn plain(key: &str) -> String {
    key.replace('_', "").to_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;
    use common::proto::kompress::table_definition::profile_tree_response::Profile;
    use serde_json::json;

    fn error(active: &str, profile: &str) -> Value {
        serde_json::from_str(&check(active, profile).unwrap_err()).unwrap()
    }

    #[test]
    fn a_profile_allows_itself_and_the_shared_one_only() {
        for allowed in ["y2026", "global", ""] {
            assert!(check("y2026", allowed).is_ok(), "{allowed:?}");
        }
        for other in ["y2025", "Y2026", " y2026", "y2026 "] {
            assert!(check("y2026", other).is_err(), "{other:?}");
        }
        assert!(check("global", "global").is_ok());
        assert!(check("global", "y2026").is_err());
    }

    #[test]
    fn the_error_names_both_profiles_for_the_translation() {
        let outside = error("y2026", "y2025");
        assert_eq!(outside["kind"], "profile_scope");
        assert_eq!(outside["i18n_key"], "profile-scope-outside");
        assert_eq!(outside["args"], json!({ "profile": "y2025", "active": "y2026" }));
        assert!(check("", "global").is_ok());
        assert_eq!(error("", "y2026")["i18n_key"], "profile-scope-none");
    }

    #[test]
    fn the_last_choice_counts_and_signing_out_ends_it() {
        let active = ActiveProfile::default();
        assert!(active.check("y2026").is_err());
        active.set("y2025".into());
        active.set("y2026".into());
        assert!(active.check("y2026").is_ok());
        assert!(active.check("y2025").is_err());
        active.clear();
        assert!(active.check("y2026").is_err());
    }

    #[test]
    fn commands_stay_in_the_active_and_the_shared_profile() {
        for profile in ["y2026", "global"] {
            assert!(check_command("y2026", "export_csv", &json!({ "profileName": profile })).is_ok());
        }
        for command in ["export_csv", "start_import_csv", "create_record", "a_new_command"] {
            assert!(check_command("y2026", command, &json!({ "profileName": "y2025" })).is_err(), "{command}");
        }
        assert!(check_command("y2026", "buffers_open_table", &json!({ "profile": "y2025", "table": "bills" })).is_err());
        assert!(check_command("global", "create_record", &json!({ "profileName": "y2026" })).is_err());
        assert!(check_command("", "list_themes", &Value::Null).is_ok());
    }

    #[test]
    fn a_profile_is_found_in_every_object_and_list() {
        for (command, arguments) in [
            (
                "einvoicing_issue_outgoing",
                json!({ "profileName": "global", "layout": { "Template": { "profile_name": "y2025", "template_name": "Invoice" } } }),
            ),
            (
                "delete_document_template",
                json!({ "profileName": "y2026", "expected_deletion_tables": [
                    { "profile_name": "y2026", "attachment_profile_name": "y2026" },
                    { "profile_name": "global", "attachment_profile_name": "y2025" },
                ] }),
            ),
            (
                "apply_invoice_template_table",
                json!({ "profileName": "y2026", "fieldBindings": [{ "source": { "path": [{ "profile_name": "y2025" }] } }] }),
            ),
            ("a_new_command", json!({ "wrapper": { "deeper": [[{ "ownerProfile": "y2025" }]] } })),
            ("a_new_command", json!({ "source_profile": ["y2026", "y2025"] })),
        ] {
            assert!(check_command("y2026", command, &arguments).is_err(), "{command} {arguments}");
        }
        assert!(check_command("y2025", "a_new_command", &json!({ "template": { "profile_name": "y2025" } })).is_ok());
    }

    #[test]
    fn entered_values_are_not_mistaken_for_a_profile() {
        for arguments in [
            json!({ "profileName": "y2026", "data": { "profile": "manager" } }),
            json!({ "profileName": "y2026", "rows": [{ "data": { "profile": "manager" } }] }),
            json!({ "row_data": { "customer_profile": "manager" } }),
            json!({ "profileName": "y2026", "acceptedLinks": { "profile": { "id": "9007199254740993", "revision": "7" } } }),
            json!({ "edits": { "draft": {
                "values": { "profile": "manager" }, "baselineValues": { "profile": "clerk" },
                "stickyValues": { "profile": "clerk" }, "lastRowValues": { "profile": "clerk" },
            } } }),
        ] {
            assert!(check_command("y2026", "a_command", &arguments).is_ok(), "{arguments}");
        }
        // Only the map of values is skipped, not the request around it or a list with such a name.
        for arguments in [
            json!({ "profileName": "y2025", "data": { "profile": "manager" } }),
            json!({ "data": [{ "profile_name": "y2025" }] }),
        ] {
            assert!(check_command("y2026", "a_command", &arguments).is_err(), "{arguments}");
        }
    }

    #[test]
    fn a_received_invoice_is_booked_only_in_the_active_year() {
        let booked_in = |year: &str| json!({ "target": { "profile_name": "global", "id": "1", "year": year } });
        assert!(check_command("y2026", "einvoicing_create_missing", &booked_in("y2026")).is_ok());
        assert!(check_command("y2026", "einvoicing_create_missing", &booked_in("")).is_ok());
        assert!(check_command("y2026", "einvoicing_create_missing", &booked_in("y2025")).is_err());
        assert!(check_command("y2026", "list_rates", &json!({ "year": "2025" })).is_ok());
    }

    #[test]
    fn other_years_are_read_but_not_changed() {
        let arguments = json!({ "profileName": "y2025", "template": { "profile_name": "y2025" } });
        for read in [
            "get_profile_details", "single_entry_get_statements", "connect_list",
            "list_company_updates", "preview_company_update",
            "get_document_revision", "get_document_template", "get_document_output", "preview_document_pdf",
            "einvoicing_preview_outgoing", "einvoicing_get_issued", "einvoicing_render_document",
        ] {
            assert!(check_command("y2026", read, &arguments).is_ok(), "{read}");
        }
        for write in [
            "apply_company_updates", "einvoicing_issue_outgoing", "delete_document_template",
            "apply_invoice_template_table", "post_table_script",
        ] {
            assert!(check_command("y2026", write, &arguments).is_err(), "{write}");
        }
    }

    #[test]
    fn every_listed_command_exists_and_goes_through_the_check() {
        let app = include_str!("../lib.rs");
        assert!(app.contains("active_profile::guarded(tauri::generate_handler!["));
        for command in MAY_LEAVE_SCOPE {
            assert!(app.contains(&format!("::{command},")), "{command} is not a command");
        }
    }

    #[test]
    fn a_table_is_created_in_the_active_the_shared_or_a_brand_new_profile() {
        let profile = |name: &str| Profile { name: name.into(), ..Default::default() };
        let tree = ProfileTreeResponse {
            profiles: vec![profile("y2025"), profile("y2026")],
            ..Default::default()
        };
        let active = ActiveProfile::default();
        active.set("y2026".into());
        for profile in ["y2026", "global", "y2027"] {
            assert!(active.check_new_table(&tree, profile).is_ok(), "{profile}");
        }
        assert!(active.check_new_table(&tree, "y2025").is_err());
    }
}
