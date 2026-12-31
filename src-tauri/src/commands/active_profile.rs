//! Connects the person's active profile (`profile_scope`) to the commands of the app.

use common::proto::kompress::table_definition::{GetProfileDetailsResponse, ProfileTreeResponse};
use profile_scope::Scope;
use tauri::{
    Manager, Runtime, State,
    ipc::{Invoke, InvokeBody},
};

use crate::state::AppState;

/// Checks every command against the active profile before it runs.
pub fn guarded<R: Runtime>(
    commands: impl Fn(Invoke<R>) -> bool + Send + Sync + 'static,
) -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    move |invoke| {
        if let InvokeBody::Json(arguments) = invoke.message.payload() {
            let scope = invoke
                .message
                .webview_ref()
                .try_state::<AppState>()
                .map(|state| state.active_profile.scope())
                .unwrap_or_default();
            if let Err(error) = scope.check_command(invoke.message.command(), arguments) {
                invoke.resolver.reject(error.to_json());
                return true;
            }
        }
        commands(invoke)
    }
}

/// The person chose this profile. Nothing else may call it.
#[tauri::command]
pub fn select_active_profile(state: State<'_, AppState>, chosen: String) -> Result<Option<String>, String> {
    Ok(name(&state.active_profile.select(&chosen)?))
}

#[tauri::command]
pub fn get_active_profile(state: State<'_, AppState>) -> Option<String> {
    name(&state.active_profile.scope())
}

/// A script names its table only by number. `visible` lists the tables of the
/// profile the person works in, together with the shared ones.
pub(crate) fn check_script_table(scope: &Scope, visible: &GetProfileDetailsResponse, table_id: i64) -> Result<(), String> {
    let table = visible
        .tables
        .iter()
        .find(|table| table.id == table_id)
        .ok_or("This table is not in the profile you work in")?;
    Ok(scope.check(&table.profile_name)?)
}

/// The first table may create its profile. A profile that exists already is
/// only open to a new table while the person works in it.
pub(crate) fn check_new_table(scope: &Scope, tree: &ProfileTreeResponse, profile: &str) -> Result<(), String> {
    if tree.profiles.iter().any(|existing| existing.name == profile) {
        scope.check(profile)?;
    }
    Ok(())
}

fn name(scope: &Scope) -> Option<String> {
    scope.active().map(str::to_owned)
}

#[cfg(test)]
mod tests {
    use super::*;
    use common::proto::kompress::table_definition::{TableDetail, profile_tree_response::Profile};
    use profile_scope::{ActiveProfile, Owner};

    fn working_in(profile: &str) -> Scope {
        let active = ActiveProfile::default();
        active.signed_in(Owner { server_id: "server".into(), user_id: "ana".into() });
        active.select(profile).unwrap()
    }

    #[test]
    fn a_script_is_added_only_to_an_own_or_a_shared_table() {
        let table = |id, owner: &str| TableDetail { id, profile_name: owner.into(), ..Default::default() };
        let visible = GetProfileDetailsResponse {
            tables: vec![table(1, "y2025"), table(2, "y2026"), table(9, "global")],
            ..Default::default()
        };
        let scope = working_in("y2026");
        assert!(check_script_table(&scope, &visible, 2).is_ok());
        assert!(check_script_table(&scope, &visible, 9).is_ok());
        assert!(check_script_table(&scope, &visible, 1).is_err());
        assert!(check_script_table(&scope, &visible, 7).is_err());
        assert!(check_script_table(&working_in("global"), &visible, 2).is_err());
    }

    fn tree() -> ProfileTreeResponse {
        let profile = |name: &str| Profile { name: name.into(), ..Default::default() };
        ProfileTreeResponse {
            profiles: vec![profile("y2025"), profile("y2026")],
            ..Default::default()
        }
    }

    #[test]
    fn a_table_is_created_in_the_active_the_shared_or_a_brand_new_profile() {
        let scope = working_in("y2026");
        for profile in ["y2026", "global", "y2027"] {
            assert!(check_new_table(&scope, &tree(), profile).is_ok(), "{profile}");
        }
        assert!(check_new_table(&scope, &tree(), "y2025").is_err());
    }
}
