#[derive(serde::Serialize)]
pub struct ReferenceCompletion {
    query: kompress_app::logic::SuggestionQuery,
    items: Vec<kompress_app::logic::SuggestionItem>,
    awaiting_table: Option<String>,
}

#[tauri::command]
pub fn complete_logic_references(
    source: String,
    cursor: usize,
    context: kompress_app::logic::ReferenceContext,
) -> Option<ReferenceCompletion> {
    let query = context.suggestion_query(&source, cursor.min(source.chars().count()))?;
    let items = context.suggestions(&query.query);
    Some(ReferenceCompletion {
        query,
        items,
        awaiting_table: context.awaiting_column_autocomplete(),
    })
}

#[tauri::command]
pub fn expand_logic_references(script: String) -> String {
    kompress_app::logic::expand_script_reference_shorthand(&script)
}

use crate::state::AppState;
use common::proto::kompress::table_script::{
    ScriptDependency, ScriptDependencyKind, script_dependency::Operation,
};
use common::script_operations::{AggregateOperation, LedgerEffectOperation};
use tauri::State;

fn validate_script_dependency(dependency: &ScriptDependency) -> Result<(), String> {
    let kind = ScriptDependencyKind::try_from(dependency.dependency_type)
        .map_err(crate::commands::command_error)?;
    match (kind, &dependency.operation) {
        (ScriptDependencyKind::ColumnAccess, None) => Ok(()),
        (ScriptDependencyKind::RelatedAggregate, Some(Operation::AggregateOperation(value))) => {
            let operation =
                AggregateOperation::try_from(*value).map_err(crate::commands::command_error)?;
            let row_operation = matches!(
                operation,
                AggregateOperation::CountRows | AggregateOperation::Exists
            );
            if row_operation != dependency.column.is_empty() {
                return Err("Aggregate dependency has invalid column arguments".to_string());
            }
            Ok(())
        }
        (ScriptDependencyKind::LedgerEffect, Some(Operation::LedgerOperation(value))) => {
            LedgerEffectOperation::try_from(*value).map_err(crate::commands::command_error)?;
            Ok(())
        }
        _ => Err("Script dependency has an invalid kind or operation".to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use common::proto::kompress::table_script::{
        AggregateOperation as ProtoAggregate, LedgerEffectOperation as ProtoLedger,
    };

    #[test]
    fn script_dependencies_require_matching_operations() {
        let mut dependency = ScriptDependency {
            dependency_type: ScriptDependencyKind::ColumnAccess as i32,
            column: "amount".to_string(),
            ..Default::default()
        };
        assert!(validate_script_dependency(&dependency).is_ok());
        dependency.operation = Some(Operation::AggregateOperation(ProtoAggregate::Sum as i32));
        assert!(validate_script_dependency(&dependency).is_err());
        dependency.dependency_type = ScriptDependencyKind::RelatedAggregate as i32;
        assert!(validate_script_dependency(&dependency).is_ok());
        dependency.operation = Some(Operation::LedgerOperation(ProtoLedger::Add as i32));
        assert!(validate_script_dependency(&dependency).is_err());
        dependency.dependency_type = ScriptDependencyKind::LedgerEffect as i32;
        assert!(validate_script_dependency(&dependency).is_ok());
        dependency.operation = None;
        assert!(validate_script_dependency(&dependency).is_err());
    }

    #[test]
    fn script_dependencies_reject_unknown_and_unspecified_enums() {
        for value in [0, -1, 999] {
            let mut dependency = ScriptDependency {
                dependency_type: value,
                ..Default::default()
            };
            assert!(validate_script_dependency(&dependency).is_err());
            dependency.dependency_type = ScriptDependencyKind::RelatedAggregate as i32;
            dependency.operation = Some(Operation::AggregateOperation(value));
            assert!(validate_script_dependency(&dependency).is_err());
            dependency.dependency_type = ScriptDependencyKind::LedgerEffect as i32;
            dependency.operation = Some(Operation::LedgerOperation(value));
            assert!(validate_script_dependency(&dependency).is_err());
        }
    }

    #[test]
    fn aggregate_dependencies_distinguish_rows_from_columns() {
        for operation in [
            ProtoAggregate::CountRows,
            ProtoAggregate::Exists,
            ProtoAggregate::Sum,
            ProtoAggregate::Count,
        ] {
            let mut dependency = ScriptDependency {
                dependency_type: ScriptDependencyKind::RelatedAggregate as i32,
                operation: Some(Operation::AggregateOperation(operation as i32)),
                ..Default::default()
            };
            let row_operation = matches!(
                operation,
                ProtoAggregate::CountRows | ProtoAggregate::Exists
            );
            assert_eq!(
                validate_script_dependency(&dependency).is_ok(),
                row_operation
            );
            dependency.column = "amount".to_string();
            assert_eq!(
                validate_script_dependency(&dependency).is_ok(),
                !row_operation
            );
        }
    }
}

#[tauri::command]
pub async fn get_table_scripts(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .get_table_scripts(profile_name, table_name)
        .await
        .map_err(crate::commands::command_error)?;
    for script in &resp.scripts {
        for dependency in &script.dependencies {
            validate_script_dependency(dependency)?;
        }
    }
    serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn post_table_script(
    state: State<'_, AppState>,
    mut payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    use common::proto::kompress::table_script::ScriptEnforcement;
    if let Some(fields) = payload.as_object_mut() {
        fields.entry("enforcement").or_insert_with(|| (ScriptEnforcement::Strict as i32).into());
        fields.entry("display_equation").or_insert_with(|| String::new().into());
    }
    let req: common::proto::kompress::table_script::PostTableScriptRequest =
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    ScriptEnforcement::try_from(req.enforcement).map_err(crate::commands::command_error)?;
    let scope = state.active_profile.scope();
    let visible = client
        .get_profile_details(scope.active().unwrap_or(profile_scope::SHARED_PROFILE).to_owned())
        .await
        .map_err(crate::commands::command_error)?;
    super::active_profile::check_script_table(&scope, &visible, req.table_definition_id)?;
    let resp = client
        .post_table_script(req)
        .await
        .map_err(crate::commands::command_error)?;
    serde_json::to_value(resp).map_err(crate::commands::command_error)
}
