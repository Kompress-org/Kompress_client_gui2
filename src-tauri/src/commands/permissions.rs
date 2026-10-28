use crate::state::AppState;
use tauri::State;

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
    serde_json::to_value(snap).map_err(crate::commands::command_error)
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
    Ok(
        serde_json::json!({"role": role, "permissions": perms.permissions, "effective": perms.effective_permissions, "objects": objects, "groups": groups, "grant_parent": "", "has_direct": !perms.permissions.is_empty()}),
    )
}

fn build_groups(
    objects: &[common::proto::komp_ac::auth::GrantableObject],
    direct: &[common::proto::komp_ac::auth::Permission],
    effective: &[common::proto::komp_ac::auth::Permission],
) -> Vec<serde_json::Value> {
    const ACTIONS: [&str; 7] = [
        "read",
        "insert",
        "update",
        "delete",
        "export",
        "import",
        "deny_read",
    ];
    let mut titles: Vec<(String, bool)> = vec![];
    let mut rows_per_group: Vec<Vec<serde_json::Value>> = vec![];
    for obj in objects {
        let global = obj.profile.is_empty();
        let title = obj.profile.clone();
        let idx = match titles.iter().position(|(t, _)| t == &title) {
            Some(i) => i,
            None => {
                titles.push((title.clone(), global));
                rows_per_group.push(vec![]);
                titles.len() - 1
            }
        };
        let cells: Vec<serde_json::Value> = ACTIONS.iter().map(|action| {
      let held = direct.iter().any(|p| p.object == obj.object && p.action == *action);
      let inherited = !held && effective.iter().any(|p| p.action == *action && {
        match p.object.strip_suffix('*') { Some(prefix) => obj.object.starts_with(prefix), None => p.object == obj.object }
      });
      serde_json::json!({"action": action, "allowed": obj.allowed_actions.iter().any(|a| a==action), "direct": held, "inherited": inherited })
    }).collect();
        rows_per_group[idx].push(serde_json::json!({"object": obj.object, "label": obj.table, "wildcard": obj.table.is_empty(), "cells": cells}));
    }
    titles.into_iter().zip(rows_per_group).map(|((title,global),rows)| serde_json::json!({"title": title, "global": global, "rows": rows})).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn diagnostic_restrictions_are_exposed_in_the_grant_matrix() {
        let object = "diagnostics:internal-errors";
        let groups = build_groups(
            &[common::proto::komp_ac::auth::GrantableObject {
                object: object.into(),
                allowed_actions: vec!["deny_read".into()],
                ..Default::default()
            }],
            &[common::proto::komp_ac::auth::Permission {
                object: object.into(),
                action: "deny_read".into(),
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
    fn all_profiles_grants_are_separate_from_the_global_profile() {
        let objects = vec![
            common::proto::komp_ac::auth::GrantableObject {
                object: "data:*".into(),
                ..Default::default()
            },
            common::proto::komp_ac::auth::GrantableObject {
                object: "data:global/*".into(),
                profile: "global".into(),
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
    let grants: Vec<(&str, &str)> = match access.as_str() {
        "Read-only" | "read" => vec![
            ("data:*", "read"),
            ("journal:*", "read"),
            ("exchange-rates:*", "read"),
        ],
        "Full access" | "full" => {
            let mut g = vec![("exchange-rates:*", "read")];
            for o in ["data:*", "journal:*"] {
                for a in ["read", "insert", "update", "delete"] {
                    g.push((o, a));
                }
            }
            g.push(("data:*", "export"));
            g.push(("data:*", "import"));
            g
        }
        _ => vec![],
    };
    for (object, action) in grants {
        if let Err(e) = auth
            .grant_permission(&token, name.clone(), object.into(), action.into())
            .await
        {
            return Err(format!(
                "Role '{name}' was created, but granting {action} on {object} failed: {e:#}"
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
        .any(|p| p.object == object && p.action == action);
    if held {
        auth.revoke_permission(&token, role.clone(), object.clone(), action.clone())
            .await
            .map_err(crate::commands::command_error)?;
    } else {
        auth.grant_permission(&token, role.clone(), object.clone(), action.clone())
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
    const ACTIONS: [&str; 6] = ["read", "insert", "update", "delete", "export", "import"];
    let (granting, pairs): (bool, Vec<(String, String)>) = match shortcut.as_str() {
        "start-over" => {
            let perms = auth
                .list_role_permissions(&token, role.clone())
                .await
                .map_err(crate::commands::command_error)?;
            (
                false,
                perms
                    .permissions
                    .into_iter()
                    .map(|p| (p.object, p.action))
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
                .filter(|o| o.profile.is_empty() && o.table.is_empty())
                .flat_map(|o| {
                    ACTIONS
                        .into_iter()
                        .filter(|a| !read_only || *a == "read")
                        .filter(|a| o.allowed_actions.iter().any(|x| x == *a))
                        .map(|a| (o.object.clone(), a.to_string()))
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
            let in_group = |o: &common::proto::komp_ac::auth::GrantableObject| o.profile == target;
            match op {
                "row-full" => (
                    true,
                    objects
                        .iter()
                        .filter(|o| o.object == target)
                        .flat_map(|o| {
                            ACTIONS
                                .into_iter()
                                .filter(|a| o.allowed_actions.iter().any(|x| x == a))
                                .map(|a| (o.object.clone(), a.to_string()))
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
                        .map(|p| (p.object.clone(), p.action.clone()))
                        .collect(),
                ),
                "group-read" | "group-full" => {
                    let ro = op == "group-read";
                    (
                        true,
                        objects
                            .iter()
                            .filter(|o| in_group(o) && o.table.is_empty())
                            .flat_map(|o| {
                                ACTIONS
                                    .into_iter()
                                    .filter(|a| !ro || *a == "read")
                                    .filter(|a| o.allowed_actions.iter().any(|x| x == a))
                                    .map(|a| (o.object.clone(), a.to_string()))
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
                            .map(|p| (p.object.clone(), p.action.clone()))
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
