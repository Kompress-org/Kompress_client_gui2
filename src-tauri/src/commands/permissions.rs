use crate::state::AppState;
use common::permission::{action_name, parse_action};
use common::proto::kompress::auth::{GrantableObject, GrantableObjectKind, Permission, PermissionAction};
use tauri::State;

/// The pages name an action by the word its grant is stored under.
fn name(action: PermissionAction) -> &'static str {
    action_name(action as i32).unwrap_or_default()
}

fn permission_json(permission: &Permission) -> serde_json::Value {
    serde_json::json!({"object": permission.object, "action": action_name(permission.action)})
}

fn object_json(object: &GrantableObject) -> serde_json::Value {
    let actions: Vec<_> = object.allowed_actions.iter().map(|action| action_name(*action)).collect();
    serde_json::json!({
        "object": object.object,
        "profile_name": object.profile_name,
        "table_name": object.table_name,
        "kind": object.kind,
        "allowed_actions": actions,
    })
}

#[tauri::command]
pub async fn get_authorization(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (
            c.channel.clone(),
            c.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let mut auth = crate::auth_client::AuthClient::with_channel(channel)
        .await
        .map_err(crate::commands::command_error)?;
    let snap = auth
        .get_authorization(&token)
        .await
        .map_err(crate::commands::command_error)?;
    let permissions: Vec<_> = snap.permissions.iter().map(permission_json).collect();
    Ok(serde_json::json!({"role": snap.role, "permissions": permissions}))
}

#[tauri::command]
pub async fn list_roles(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (
            c.channel.clone(),
            c.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let mut auth = crate::auth_client::AuthClient::with_channel(channel)
        .await
        .map_err(crate::commands::command_error)?;
    let roles = auth
        .list_roles(&token)
        .await
        .map_err(crate::commands::command_error)?;
    Ok(serde_json::json!({"roles": roles}))
}

#[tauri::command]
pub async fn list_users(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (
            c.channel.clone(),
            c.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let mut auth = crate::auth_client::AuthClient::with_channel(channel)
        .await
        .map_err(crate::commands::command_error)?;
    let users = auth
        .list_users(&token)
        .await
        .map_err(crate::commands::command_error)?;
    Ok(serde_json::json!({"users": users}))
}

#[tauri::command]
pub async fn list_grants(
    state: State<'_, AppState>,
    role: String,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (
            c.channel.clone(),
            c.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let mut auth = crate::auth_client::AuthClient::with_channel(channel)
        .await
        .map_err(crate::commands::command_error)?;
    let perms = auth
        .list_role_permissions(&token, role.clone())
        .await
        .map_err(crate::commands::command_error)?;
    let objects = auth
        .list_grantable_objects(&token, role.clone())
        .await
        .map_err(crate::commands::command_error)?;
    // Build grouped grant matrix like `gui_app/permissions/mod.rs:822 build_groups`
    let groups = build_groups(&objects, &perms.permissions, &perms.effective_permissions);
    let permissions: Vec<_> = perms.permissions.iter().map(permission_json).collect();
    let effective: Vec<_> = perms.effective_permissions.iter().map(permission_json).collect();
    let objects: Vec<_> = objects.iter().map(object_json).collect();
    Ok(
        serde_json::json!({"role": role, "permissions": permissions, "effective": effective, "objects": objects, "groups": groups, "grant_parent": "", "has_direct": !permissions.is_empty()}),
    )
}

fn build_groups(
    objects: &[GrantableObject],
    direct: &[Permission],
    effective: &[Permission],
) -> Vec<serde_json::Value> {
    const ACTIONS: [PermissionAction; 7] = [
        PermissionAction::Read,
        PermissionAction::Insert,
        PermissionAction::Update,
        PermissionAction::Delete,
        PermissionAction::Export,
        PermissionAction::Import,
        PermissionAction::DenyRead,
    ];
    let mut titles: Vec<(String, bool)> = vec![];
    let mut rows_per_group: Vec<Vec<serde_json::Value>> = vec![];
    let mut counts: Vec<[u32; 4]> = vec![];
    for obj in objects {
        let global = obj.profile_name.is_empty();
        let title = obj.profile_name.clone();
        let idx = match titles.iter().position(|(t, _)| t == &title) {
            Some(i) => i,
            None => {
                titles.push((title.clone(), global));
                rows_per_group.push(vec![]);
                counts.push([0; 4]);
                titles.len() - 1
            }
        };
        let actions: &[PermissionAction] = if obj.kind() == GrantableObjectKind::Templates {
            &[PermissionAction::CreateDelete]
        } else {
            &ACTIONS
        };
        let cells: Vec<serde_json::Value> = actions.iter().map(|action| {
      let held = direct.iter().any(|p| p.object == obj.object && p.action() == *action);
      let inherited = !held && effective.iter().any(|p| p.action() == *action && covers(&p.object, &obj.object));
      serde_json::json!({"action": name(*action), "allowed": obj.allowed_actions.contains(&i32::from(*action)), "direct": held, "inherited": inherited })
    }).collect();
        let allowed = |action: PermissionAction| obj.allowed_actions.contains(&i32::from(action));
        let rules = RowRules { object: &obj.object, direct, effective };
        let covered = |action: PermissionAction| rules.allowed(action, true);
        let default_covered = |action: PermissionAction| rules.allowed(action, false);
        let level = AccessLevel::from_held(covered);
        let default_level = AccessLevel::from_held(default_covered);
        let default_from_wildcard = AccessLevel::LADDER.iter().any(|action| {
            default_covered(*action)
                && direct.iter().any(|p| {
                    p.action() == *action && p.object != obj.object && covers(&p.object, &obj.object)
                })
        });
        let max_level = AccessLevel::ALL
            .into_iter()
            .rev()
            .find(|level| {
                level
                    .actions()
                    .iter()
                    .all(|action| allowed(*action) && !rules.denied_elsewhere(*action))
            })
            .unwrap_or(AccessLevel::None);
        let custom = AccessLevel::LADDER
            .iter()
            .any(|action| covered(*action) != level.actions().contains(action));
        let default_source = match (default_level, default_from_wildcard) {
            (AccessLevel::None, _) => None,
            (_, true) => Some("default"),
            (_, false) => Some("parent"),
        };
        if !obj.table_name.is_empty() && max_level > AccessLevel::None {
            counts[idx][level as usize] += 1;
        }
        rows_per_group[idx].push(serde_json::json!({
            "object": obj.object,
            "label": obj.table_name,
            "wildcard": obj.table_name.is_empty(),
            "cells": cells,
            "level": level,
            "default_level": default_level,
            "default_source": default_source,
            "max_level": max_level,
            "custom": custom,
            "export": covered(PermissionAction::Export),
            "import": covered(PermissionAction::Import),
        }));
    }
    titles
        .into_iter()
        .zip(rows_per_group)
        .zip(counts)
        .map(|(((title, global), rows), counts)| {
            serde_json::json!({
                "title": title,
                "global": global,
                "rows": rows,
                "counts": {"none": counts[0], "view": counts[1], "edit": counts[2], "full": counts[3]},
            })
        })
        .collect()
}

/// How far up the read/insert/update/delete ladder a role goes on one object.
/// Export, import and deny_read sit outside the ladder.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
enum AccessLevel {
    None,
    View,
    Edit,
    Full,
}

impl AccessLevel {
    const ALL: [AccessLevel; 4] = [Self::None, Self::View, Self::Edit, Self::Full];
    const LADDER: [PermissionAction; 4] =
        [PermissionAction::Read, PermissionAction::Insert, PermissionAction::Update, PermissionAction::Delete];

    fn actions(self) -> &'static [PermissionAction] {
        match self {
            Self::None => &[],
            Self::View => &[PermissionAction::Read],
            Self::Edit => &[PermissionAction::Read, PermissionAction::Insert, PermissionAction::Update],
            Self::Full => &Self::LADDER,
        }
    }

    /// The highest level whose actions are all held.
    fn from_held(held: impl Fn(PermissionAction) -> bool) -> Self {
        Self::ALL
            .into_iter()
            .rev()
            .find(|level| level.actions().iter().all(|action| held(*action)))
            .unwrap_or(Self::None)
    }
}

/// Whether a granted object (possibly a `prefix*` wildcard) covers `object`.
fn covers(granted: &str, object: &str) -> bool {
    match granted.strip_suffix('*') {
        Some(prefix) => object.starts_with(prefix),
        None => granted == object,
    }
}

/// What the rules say about one action on one object. Rules set on the object
/// itself are told apart from those that reach it through a wildcard or a
/// parent role, because only the first can be changed from this row.
struct RowRules<'a> {
    object: &'a str,
    direct: &'a [Permission],
    effective: &'a [Permission],
}

impl RowRules<'_> {
    fn set_here(&self, action: PermissionAction) -> bool {
        self.direct.iter().any(|p| p.object == self.object && p.action() == action)
    }

    fn reaches_from_elsewhere(&self, action: PermissionAction) -> bool {
        let set_here = self.set_here(action);
        self.effective.iter().any(|p| {
            p.action() == action && covers(&p.object, self.object) && !(p.object == self.object && set_here)
        })
    }

    fn denial(action: PermissionAction) -> PermissionAction {
        match action {
            PermissionAction::Read => PermissionAction::DenyRead,
            PermissionAction::Insert => PermissionAction::DenyInsert,
            PermissionAction::Update => PermissionAction::DenyUpdate,
            PermissionAction::Delete => PermissionAction::DenyDelete,
            PermissionAction::Export => PermissionAction::DenyExport,
            _ => PermissionAction::DenyImport,
        }
    }

    fn denied_elsewhere(&self, action: PermissionAction) -> bool {
        self.reaches_from_elsewhere(Self::denial(action))
    }

    /// Whether the role may do `action` here; `own` counts the rules set on this object.
    fn allowed(&self, action: PermissionAction, own: bool) -> bool {
        let denial = Self::denial(action);
        let granted = self.reaches_from_elsewhere(action) || (own && self.set_here(action));
        let denied = self.reaches_from_elsewhere(denial) || (own && self.set_here(denial));
        granted && !denied
    }
}

#[derive(serde::Deserialize)]
pub struct GrantChange {
    object: String,
    level: AccessLevel,
    export: bool,
    import: bool,
}

type GrantPairs = Vec<(String, PermissionAction)>;

/// Turns the wanted state of each object into the rules to add and the rules on
/// that object to remove. Going below what a wider grant or a parent gives is
/// done with a denial on the object, so the wider grant keeps covering new tables.
fn plan_grant_changes(
    objects: &[GrantableObject],
    direct: &[Permission],
    effective: &[Permission],
    changes: &[GrantChange],
) -> Result<(GrantPairs, GrantPairs), String> {
    let mut revokes = vec![];
    let mut grants = vec![];
    for change in changes {
        let obj = objects
            .iter()
            .find(|o| o.object == change.object)
            .ok_or_else(|| format!("'{}' cannot be granted to this role", change.object))?;
        let rules = RowRules { object: &obj.object, direct, effective };
        let mut wanted = change.level.actions().to_vec();
        if change.export {
            wanted.push(PermissionAction::Export);
        }
        if change.import {
            wanted.push(PermissionAction::Import);
        }
        let pair = |action: PermissionAction| (obj.object.clone(), action);
        let grantable = |action: PermissionAction| {
            obj.allowed_actions.contains(&i32::from(action))
                .then_some(())
                .ok_or_else(|| format!("'{}' cannot be granted on '{}'", name(action), obj.object))
        };
        for action in AccessLevel::LADDER.into_iter().chain([PermissionAction::Export, PermissionAction::Import]) {
            let denial = RowRules::denial(action);
            let (own_allow, own_deny) = (rules.set_here(action), rules.set_here(denial));
            let (other_allow, other_deny) = (rules.reaches_from_elsewhere(action), rules.reaches_from_elsewhere(denial));
            if wanted.contains(&action) {
                if other_deny {
                    return Err(format!("'{}' on '{}' is denied by a wider rule or a parent role", name(action), obj.object));
                }
                if own_deny {
                    revokes.push(pair(denial));
                }
                if !own_allow && !other_allow {
                    grantable(action)?;
                    grants.push(pair(action));
                }
            } else {
                if own_allow {
                    revokes.push(pair(action));
                }
                if other_allow && !own_deny && !other_deny {
                    grantable(denial)?;
                    grants.push(pair(denial));
                } else if !other_allow && own_deny {
                    revokes.push(pair(denial));
                }
            }
        }
    }
    // Revoke the top of the ladder first and grant its bottom first.
    revokes.reverse();
    Ok((revokes, grants))
}

#[tauri::command]
pub async fn apply_grant_changes(
    state: State<'_, AppState>,
    role: String,
    changes: Vec<GrantChange>,
) -> Result<serde_json::Value, String> {
    if role.trim().is_empty() {
        return Err("No role selected".into());
    }
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (
            c.channel.clone(),
            c.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let mut auth = crate::auth_client::AuthClient::with_channel(channel)
        .await
        .map_err(crate::commands::command_error)?;
    let objects = auth
        .list_grantable_objects(&token, role.clone())
        .await
        .map_err(crate::commands::command_error)?;
    let perms = auth
        .list_role_permissions(&token, role.clone())
        .await
        .map_err(crate::commands::command_error)?;
    let (revokes, grants) = plan_grant_changes(
        &objects,
        &perms.permissions,
        &perms.effective_permissions,
        &changes,
    )?;
    for (object, action) in revokes {
        auth.revoke_permission(&token, role.clone(), object, action)
            .await
            .map_err(crate::commands::command_error)?;
    }
    for (object, action) in grants {
        auth.grant_permission(&token, role.clone(), object, action)
            .await
            .map_err(crate::commands::command_error)?;
    }
    Ok(serde_json::json!({"role": role, "changed": changes.len()}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use PermissionAction::{
        Delete, DenyDelete, DenyExport, DenyImport, DenyInsert, DenyRead, DenyUpdate, Export, Import, Insert, Read, Update,
    };

    #[test]
    fn profile_template_checkbox_defaults_off_and_reflects_the_single_grant() {
        let objects = [GrantableObject {
            kind: GrantableObjectKind::Templates as i32, profile_name: "books".into(), object: "templates:books".into(),
            allowed_actions: vec![PermissionAction::CreateDelete as i32],
            ..Default::default()
        }];
        let grant = [Permission { object: "templates:books".into(), action: PermissionAction::CreateDelete as i32 }];
        for (direct, effective, held, inherited) in [
            (&[][..], &[][..], false, false),
            (&grant[..], &grant[..], true, false),
            (&[][..], &grant[..], false, true),
        ] {
            let groups = build_groups(&objects, direct, effective);
            assert_eq!(groups[0]["title"], "books");
            assert_eq!(groups[0]["rows"][0]["cells"], serde_json::json!([
                {"action": "create_delete", "allowed": true, "direct": held, "inherited": inherited}
            ]));
        }
    }

    #[test]
    fn diagnostic_restrictions_are_exposed_in_the_grant_matrix() {
        let object = "diagnostics:internal-errors";
        let groups = build_groups(
            &[GrantableObject {
                object: object.into(),
                allowed_actions: vec![PermissionAction::DenyRead as i32],
                ..Default::default()
            }],
            &[Permission {
                object: object.into(),
                action: PermissionAction::DenyRead as i32,
            }],
            &[],
        );
        let cells = groups[0]["rows"][0]["cells"].as_array().unwrap();
        let denial = cells
            .iter()
            .find(|cell| cell["action"] == "deny_read")
            .unwrap();
        assert_eq!(denial["allowed"], true);
        assert_eq!(denial["direct"], true);
        assert!(
            cells
                .iter()
                .filter(|cell| cell["action"] != "deny_read")
                .all(|cell| cell["allowed"] == false)
        );
    }

    #[test]
    fn levels_map_to_ladder_actions_and_leave_inherited_access_alone() {
        let permission = |object: &str, action: PermissionAction| Permission {
            object: object.into(),
            action: action.into(),
        };
        let object = "data:main/invoices";
        let objects = vec![GrantableObject {
            object: object.into(),
            table_name: "invoices".into(),
            profile_name: "main".into(),
            allowed_actions: [
                Read, Insert, Update, Delete, Export, Import, DenyRead, DenyInsert, DenyUpdate, DenyDelete, DenyExport, DenyImport,
            ]
            .map(i32::from)
            .to_vec(),
            ..Default::default()
        }];
        let direct = vec![permission(object, Read), permission(object, Delete)];
        let effective = vec![permission(object, Read), permission(object, Delete), permission("data:main/*", Update)];
        let change = |level, export| GrantChange {
            object: object.into(),
            level,
            export,
            import: false,
        };

        let (revokes, grants) = plan_grant_changes(&objects, &direct, &effective, &[change(AccessLevel::Edit, true)]).unwrap();
        assert_eq!(revokes, vec![(object.to_string(), Delete)]);
        assert_eq!(grants, vec![(object.to_string(), Insert), (object.to_string(), Export)]);

        let (revokes, grants) = plan_grant_changes(&objects, &direct, &effective, &[change(AccessLevel::None, false)]).unwrap();
        assert_eq!(revokes, vec![(object.to_string(), Delete), (object.to_string(), Read)]);
        assert_eq!(grants, vec![(object.to_string(), DenyUpdate)]);
    }

    #[test]
    fn going_below_the_profile_default_stores_denials_on_the_table() {
        let object = "data:main/invoices";
        let wildcard: Vec<Permission> = [Read, Insert, Update, Delete]
            .map(|action| Permission { object: "data:main/*".into(), action: action.into() })
            .to_vec();
        let objects = vec![GrantableObject {
            object: object.into(),
            table_name: "invoices".into(),
            profile_name: "main".into(),
            allowed_actions: [
                Read, Insert, Update, Delete, Export, Import, DenyRead, DenyInsert, DenyUpdate, DenyDelete, DenyExport, DenyImport,
            ]
            .map(i32::from)
            .to_vec(),
            ..Default::default()
        }];
        let change = GrantChange { object: object.into(), level: AccessLevel::View, export: false, import: false };
        let (revokes, grants) = plan_grant_changes(&objects, &wildcard, &wildcard, &[change]).unwrap();
        assert!(revokes.is_empty());
        assert_eq!(
            grants,
            [DenyInsert, DenyUpdate, DenyDelete].map(|a| (object.to_string(), a)).to_vec()
        );

        // Once the denials exist the row reads Edit-less, and raising it again removes them.
        let mut direct = wildcard.clone();
        direct.extend([DenyInsert, DenyUpdate, DenyDelete].map(|a| Permission { object: object.into(), action: a.into() }));
        let groups = build_groups(&objects, &direct, &direct);
        let row = &groups[0]["rows"][0];
        assert_eq!(row["level"], "view");
        assert_eq!(row["default_level"], "full");
        assert_eq!(row["custom"], false);
        let change = GrantChange { object: object.into(), level: AccessLevel::Full, export: false, import: false };
        let (revokes, grants) = plan_grant_changes(&objects, &direct, &direct, &[change]).unwrap();
        assert_eq!(revokes.len(), 3);
        assert!(grants.is_empty());
    }

    #[test]
    fn rows_report_level_default_and_custom_state() {
        let permission = |object: &str, action: PermissionAction| Permission {
            object: object.into(),
            action: action.into(),
        };
        let objects = vec![GrantableObject {
            object: "data:main/invoices".into(),
            table_name: "invoices".into(),
            profile_name: "main".into(),
            allowed_actions: [Read, Insert, Update, Delete].map(i32::from).to_vec(),
            ..Default::default()
        }];
        let direct = vec![permission("data:main/*", Read), permission("data:main/invoices", Delete)];
        let effective = direct.clone();
        let groups = build_groups(&objects, &direct, &effective);
        let row = &groups[0]["rows"][0];
        assert_eq!(row["level"], "view");
        assert_eq!(row["default_level"], "view");
        assert_eq!(row["default_source"], "default");
        assert_eq!(row["max_level"], "full");
        assert_eq!(row["custom"], true);
        assert_eq!(groups[0]["counts"]["view"], 1);
    }

    #[test]
    fn all_profiles_grants_are_separate_from_the_global_profile() {
        let objects = vec![
            GrantableObject {
                object: "data:*".into(),
                ..Default::default()
            },
            GrantableObject {
                object: "data:global/*".into(),
                profile_name: "global".into(),
                ..Default::default()
            },
        ];
        let groups = build_groups(&objects, &[], &[]);
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0]["title"], "");
        assert_eq!(groups[0]["global"], true);
        assert_eq!(groups[1]["title"], "global");
        assert_eq!(groups[1]["global"], false);
        assert_eq!(groups[1]["rows"][0]["object"], "data:global/*");
    }
}

#[tauri::command]
pub async fn create_role(
    state: State<'_, AppState>,
    name: String,
    parent: String,
    access: String,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (
            c.channel.clone(),
            c.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let mut auth = crate::auth_client::AuthClient::with_channel(channel)
        .await
        .map_err(crate::commands::command_error)?;
    let parent = if parent == "(no inheritance)" {
        String::new()
    } else {
        parent
    };
    auth.add_role(&token, name.clone(), parent)
        .await
        .map_err(crate::commands::command_error)?;
    // starter grants – same wildcards as `permissions/mod.rs:87 starter_grants`
    let grants: Vec<(&str, PermissionAction)> = match access.as_str() {
        "Read-only" | "read" => vec![
            ("data:*", PermissionAction::Read),
            ("journal:*", PermissionAction::Read),
            ("exchange-rates:*", PermissionAction::Read),
        ],
        "Full access" | "full" => {
            let mut g = vec![("exchange-rates:*", PermissionAction::Read)];
            for o in ["data:*", "journal:*"] {
                for a in AccessLevel::LADDER {
                    g.push((o, a));
                }
            }
            g.push(("data:*", PermissionAction::Export));
            g.push(("data:*", PermissionAction::Import));
            g
        }
        _ => vec![],
    };
    for (object, action) in grants {
        if let Err(e) = auth
            .grant_permission(&token, name.clone(), object.into(), action)
            .await
        {
            return Err(format!(
                "Role '{name}' was created, but granting {} on {object} failed: {e:#}",
                action_name(action as i32).unwrap_or_default()
            ));
        }
    }
    Ok(serde_json::json!({"created": name}))
}

#[tauri::command]
pub async fn remove_role(
    state: State<'_, AppState>,
    name: String,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (
            c.channel.clone(),
            c.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let mut auth = crate::auth_client::AuthClient::with_channel(channel)
        .await
        .map_err(crate::commands::command_error)?;
    auth.remove_role(&token, name.clone())
        .await
        .map_err(crate::commands::command_error)?;
    Ok(serde_json::json!({"removed": name}))
}

#[tauri::command]
pub async fn assign_user_role(
    state: State<'_, AppState>,
    username: String,
    role: String,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (
            c.channel.clone(),
            c.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let mut auth = crate::auth_client::AuthClient::with_channel(channel)
        .await
        .map_err(crate::commands::command_error)?;
    auth.assign_user_role(&token, username.clone(), role.clone())
        .await
        .map_err(crate::commands::command_error)?;
    Ok(serde_json::json!({"username": username, "role": role}))
}

#[tauri::command]
pub async fn reset_user_password(
    state: State<'_, AppState>,
    username: String,
    password: String,
    confirmation: String,
) -> Result<serde_json::Value, String> {
    if username.trim().is_empty() {
        return Err("A username is required".into());
    }
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (
            c.channel.clone(),
            c.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let mut auth = crate::auth_client::AuthClient::with_channel(channel)
        .await
        .map_err(crate::commands::command_error)?;
    auth.reset_user_password(&token, username.clone(), password, confirmation)
        .await
        .map_err(crate::commands::command_error)?;
    Ok(serde_json::json!({"reset": username}))
}

#[tauri::command]
pub async fn revoke_user_sessions(
    state: State<'_, AppState>,
    username: String,
) -> Result<serde_json::Value, String> {
    if username.trim().is_empty() {
        return Err("A username is required".into());
    }
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (
            c.channel.clone(),
            c.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let mut auth = crate::auth_client::AuthClient::with_channel(channel)
        .await
        .map_err(crate::commands::command_error)?;
    auth.revoke_user_sessions(&token, username.clone())
        .await
        .map_err(crate::commands::command_error)?;
    Ok(serde_json::json!({"revoked": username}))
}

#[tauri::command]
pub async fn toggle_grant(
    state: State<'_, AppState>,
    object: String,
    action: String,
) -> Result<serde_json::Value, String> {
    // Need selected role from frontend – caller passes `object` as GrantableObject.object; role is stored client-side.
    // Frontend will call with the right role; we need to know which role to toggle. Use list_grants payload.
    Err("Use toggle_grant_for_role".into())
}

#[tauri::command]
pub async fn toggle_grant_for_role(
    state: State<'_, AppState>,
    role: String,
    object: String,
    action: String,
) -> Result<serde_json::Value, String> {
    if role.trim().is_empty() {
        return Err("No role selected".into());
    }
    let wanted = parse_action(&action).ok_or_else(|| format!("Unknown action '{action}'"))?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (
            c.channel.clone(),
            c.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let mut auth = crate::auth_client::AuthClient::with_channel(channel)
        .await
        .map_err(crate::commands::command_error)?;
    let perms = auth
        .list_role_permissions(&token, role.clone())
        .await
        .map_err(crate::commands::command_error)?;
    let held = perms
        .permissions
        .iter()
        .any(|p| p.object == object && p.action() == wanted);
    if held {
        auth.revoke_permission(&token, role.clone(), object.clone(), wanted)
            .await
            .map_err(crate::commands::command_error)?;
    } else {
        auth.grant_permission(&token, role.clone(), object.clone(), wanted)
            .await
            .map_err(crate::commands::command_error)?;
    }
    Ok(serde_json::json!({"role": role, "object": object, "action": action, "now_direct": !held}))
}

#[tauri::command]
pub async fn apply_grant_shortcut(
    state: State<'_, AppState>,
    role: String,
    shortcut: String,
) -> Result<serde_json::Value, String> {
    if role.trim().is_empty() {
        return Err("No role selected".into());
    }
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (
            c.channel.clone(),
            c.auth_token.clone().ok_or("not authenticated")?,
        )
    };
    let mut auth = crate::auth_client::AuthClient::with_channel(channel)
        .await
        .map_err(crate::commands::command_error)?;
    const ACTIONS: [PermissionAction; 6] = [
        PermissionAction::Read,
        PermissionAction::Insert,
        PermissionAction::Update,
        PermissionAction::Delete,
        PermissionAction::Export,
        PermissionAction::Import,
    ];
    let (granting, pairs): (bool, GrantPairs) = match shortcut.as_str() {
        "start-over" => {
            let perms = auth
                .list_role_permissions(&token, role.clone())
                .await
                .map_err(crate::commands::command_error)?;
            (
                false,
                perms
                    .permissions
                    .iter()
                    .map(|p| (p.object.clone(), p.action()))
                    .collect(),
            )
        }
        "read-everything" | "full-everything" => {
            let read_only = shortcut == "read-everything";
            let objects = auth
                .list_grantable_objects(&token, role.clone())
                .await
                .map_err(crate::commands::command_error)?;
            let pairs = objects
                .iter()
                .filter(|o| o.profile_name.is_empty() && o.table_name.is_empty())
                .flat_map(|o| {
                    ACTIONS
                        .into_iter()
                        .filter(|a| !read_only || *a == PermissionAction::Read)
                        .filter(|a| o.allowed_actions.contains(&i32::from(*a)))
                        .map(|a| (o.object.clone(), a))
                        .collect::<Vec<_>>()
                })
                .collect();
            (true, pairs)
        }
        _ => {
            let (op, target) = shortcut
                .split_once('|')
                .ok_or_else(|| format!("Unknown shortcut '{shortcut}'"))?;
            let objects = auth
                .list_grantable_objects(&token, role.clone())
                .await
                .map_err(crate::commands::command_error)?;
            let perms = auth
                .list_role_permissions(&token, role.clone())
                .await
                .map_err(crate::commands::command_error)?;
            let in_group = |o: &GrantableObject| o.profile_name == target;
            match op {
                "row-full" => (
                    true,
                    objects
                        .iter()
                        .filter(|o| o.object == target)
                        .flat_map(|o| {
                            ACTIONS
                                .into_iter()
                                .filter(|a| o.allowed_actions.contains(&i32::from(*a)))
                                .map(|a| (o.object.clone(), a))
                                .collect::<Vec<_>>()
                        })
                        .collect(),
                ),
                "row-clear" => (
                    false,
                    perms
                        .permissions
                        .iter()
                        .filter(|p| p.object == target)
                        .map(|p| (p.object.clone(), p.action()))
                        .collect(),
                ),
                "group-read" | "group-full" => {
                    let ro = op == "group-read";
                    (
                        true,
                        objects
                            .iter()
                            .filter(|o| in_group(o) && o.table_name.is_empty())
                            .flat_map(|o| {
                                ACTIONS
                                    .into_iter()
                                    .filter(|a| !ro || *a == PermissionAction::Read)
                                    .filter(|a| o.allowed_actions.contains(&i32::from(*a)))
                                    .map(|a| (o.object.clone(), a))
                                    .collect::<Vec<_>>()
                            })
                            .collect(),
                    )
                }
                "group-clear" => {
                    let set: std::collections::HashSet<&str> = objects
                        .iter()
                        .filter(|o| in_group(o))
                        .map(|o| o.object.as_str())
                        .collect();
                    (
                        false,
                        perms
                            .permissions
                            .iter()
                            .filter(|p| set.contains(p.object.as_str()))
                            .map(|p| (p.object.clone(), p.action()))
                            .collect(),
                    )
                }
                _ => return Err(format!("Unknown shortcut '{op}'")),
            }
        }
    };
    for (object, action) in pairs {
        if granting {
            auth.grant_permission(&token, role.clone(), object, action)
                .await
                .map_err(crate::commands::command_error)?;
        } else {
            let _ = auth
                .try_revoke_permission(&token, role.clone(), object, action)
                .await
                .map_err(crate::commands::command_error)?;
        }
    }
    Ok(serde_json::json!({"role": role, "shortcut": shortcut}))
}
