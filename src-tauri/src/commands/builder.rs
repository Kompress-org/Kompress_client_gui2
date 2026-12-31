use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub async fn create_table(
    state: State<'_, AppState>,
    payload: serde_json::Value,
    owner_link_column: Option<String>,
    nonnegative_ledger_columns: Vec<String>,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    use common::proto::kompress::table_definition::{CreateOwnedTableRequest, table_definition_client::TableDefinitionClient};
    use kompress_app::transport::authenticated_request;

    let mut client = TableDefinitionClient::new(channel);
    let req: common::proto::kompress::table_definition::PostTableDefinitionRequest =
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    validate_column_link_modes(&req.columns)?;
    let scope = state.active_profile.scope();
    if !scope.contains(&req.profile_name) {
        let mut profiles = crate::grpc::GrpcClient::from_channel(channel.clone())
            .map_err(crate::commands::command_error)?;
        profiles.auth_token = token.clone();
        let tree = profiles
            .get_profile_tree()
            .await
            .map_err(crate::commands::command_error)?;
        super::active_profile::check_new_table(&scope, &tree, &req.profile_name)?;
    }
    let resp = if owner_link_column.is_some() || !nonnegative_ledger_columns.is_empty() {
        let configured = CreateOwnedTableRequest {
            definition: Some(req),
            owner_link_column: owner_link_column.unwrap_or_default(),
            nonnegative_ledger_columns,
        };
        client.create_owned_table(authenticated_request(token.as_deref(), configured)
            .map_err(crate::commands::command_error)?).await
    } else {
        client.post_table_definition(authenticated_request(token.as_deref(), req)
            .map_err(crate::commands::command_error)?).await
    }.map_err(crate::commands::command_error)?.into_inner();
    state.table_structures.clear();
    serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn list_column_types(state: State<'_, AppState>) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .list_column_types()
        .await
        .map_err(crate::commands::command_error)?;
    serde_json::to_value(resp).map_err(crate::commands::command_error)
}

pub(super) fn validate_column_link_modes(
    columns: &[common::proto::kompress::table_definition::ColumnDefinition],
) -> Result<(), String> {
    use common::field_type::FieldType;
    use common::proto::kompress::table_definition::LinkMode;

    for column in columns {
        let mode = LinkMode::try_from(column.link_mode).map_err(crate::commands::command_error)?;
        if mode == LinkMode::Copied {
            let field_type = FieldType::parse(&column.field_type).map_err(crate::commands::command_error)?;
            if column.linked_value.is_some() || !matches!(field_type, FieldType::Link(_)) {
                return Err("Only LINK columns may be COPIED".into());
            }
        }
        if let Some(linked) = &column.linked_value {
            let value = LinkMode::try_from(linked.mode).map_err(crate::commands::command_error)?;
            if let Some(link) = columns.iter().find(|candidate| candidate.name == linked.link_column)
                && !LinkMode::try_from(link.link_mode).map_err(crate::commands::command_error)?.carries(value)
            {
                return Err(format!(
                    "Linked value '{}' must be COPIED because link '{}' is COPIED",
                    column.name, linked.link_column
                ));
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use common::proto::kompress::table_definition::{ColumnDefinition, LinkMode, LinkedValueDefinition};

    #[test]
    fn link_modes_survive_creation_transport_and_reject_invalid_columns() {
        for mode in [LinkMode::Lookup, LinkMode::Copied] {
            let column = ColumnDefinition {
                name: "Customer".into(), field_type: "link(customers)".into(), link_mode: mode as i32,
                ..Default::default()
            };
            let json = serde_json::to_value(&column).unwrap();
            assert_eq!(json["link_mode"], mode as i32);
            let decoded: ColumnDefinition = serde_json::from_value(json).unwrap();
            validate_column_link_modes(&[decoded]).unwrap();
        }
        for column in [
            ColumnDefinition { field_type: "link(customers)".into(), link_mode: 2, ..Default::default() },
            ColumnDefinition { field_type: "text".into(), link_mode: LinkMode::Copied as i32, ..Default::default() },
            ColumnDefinition {
                link_mode: LinkMode::Copied as i32,
                linked_value: Some(LinkedValueDefinition { link_column: "Customer".into(), source_column: "Name".into(), ..Default::default() }),
                ..Default::default()
            },
        ] {
            assert!(validate_column_link_modes(&[column]).is_err());
        }
        let projection = ColumnDefinition {
            linked_value: Some(LinkedValueDefinition { link_column: "Customer".into(), source_column: "Name".into(), mode: LinkMode::Copied as i32, overridable: false }),
            ..Default::default()
        };
        validate_column_link_modes(&[projection.clone()]).unwrap();
        assert_eq!(serde_json::to_value(&projection).unwrap()["linked_value"],
            serde_json::json!({ "link_column": "Customer", "source_column": "Name", "mode": LinkMode::Copied as i32, "overridable": false }));
        let copied_link = ColumnDefinition {
            name: "Customer".into(), field_type: "link(customers)".into(), link_mode: LinkMode::Copied as i32,
            ..Default::default()
        };
        validate_column_link_modes(&[copied_link.clone(), projection.clone()]).unwrap();
        let mut lookup_value = projection;
        lookup_value.linked_value.as_mut().unwrap().mode = LinkMode::Lookup as i32;
        assert!(validate_column_link_modes(&[copied_link, lookup_value]).is_err());
    }
}
