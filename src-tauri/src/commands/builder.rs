use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub async fn create_table(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req: common::proto::komp_ac::table_definition::PostTableDefinitionRequest =
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    validate_sourced_columns(req.columns.iter())?;
    let resp = client
        .post_table_definition(req)
        .await
        .map_err(crate::commands::command_error)?;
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

pub(super) fn validate_sourced_columns<'a>(
    columns: impl Iterator<Item = &'a common::proto::komp_ac::table_definition::ColumnDefinition>,
) -> Result<(), String> {
    use common::proto::komp_ac::table_definition::value_source_definition::Source;
    for column in columns {
        let Some(definition) = &column.sourced_value else { continue; };
        if definition.sources.is_empty() {
            return Err("A sourced value needs at least one source".into());
        }
        let mut manual = false;
        let mut tables = std::collections::HashSet::new();
        for source in &definition.sources {
            match &source.source {
                Some(Source::Manual(_)) if !manual => manual = true,
                Some(Source::Table(source)) if !source.table.trim().is_empty()
                    && !source.column.trim().is_empty()
                    && tables.insert(source.table.to_lowercase()) => {},
                _ => return Err("Invalid or duplicate value source".into()),
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod sourced_value_tests {
    use common::proto::komp_ac::table_definition::ColumnDefinition;

    #[test]
    fn sourced_value_definition_survives_the_native_json_boundary() {
        let mut json = serde_json::to_value(ColumnDefinition::default()).unwrap();
        json["name"] = "Price".into();
        json["field_type"] = "numeric".into();
        json["sourced_value"] = serde_json::json!({"sources": [
            {"source": {"Table": {"table": "prices", "column": "Cost"}}},
            {"source": {"Manual": {}}}
        ]});
        let column: ColumnDefinition = serde_json::from_value(json.clone()).unwrap();
        super::validate_sourced_columns(std::iter::once(&column)).unwrap();
        assert_eq!(serde_json::to_value(column).unwrap()["sourced_value"], json["sourced_value"]);
    }

    #[test]
    fn sourced_value_definition_rejects_duplicate_manual_sources() {
        let mut json = serde_json::to_value(ColumnDefinition::default()).unwrap();
        json["sourced_value"] = serde_json::json!({"sources": [
            {"source": {"Manual": {}}}, {"source": {"Manual": {}}}
        ]});
        let column: ColumnDefinition = serde_json::from_value(json).unwrap();
        assert!(super::validate_sourced_columns(std::iter::once(&column)).is_err());
    }
}
