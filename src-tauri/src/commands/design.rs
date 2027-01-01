use crate::state::AppState;
use common::domain::{ReviewToken, Reviewed, TableId, TableRevision};
use tauri::State;

#[derive(Clone, serde::Serialize, serde::Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum ModuleScopeInput {
    Defaults {},
    Profile { profile_name: String },
}

impl ModuleScopeInput {
    fn into_proto(self) -> common::proto::kompress::table_definition::ModuleScope {
        use common::proto::kompress::table_definition::{ModuleScope, module_scope::Target};
        ModuleScope {
            target: Some(match self {
                Self::Defaults {} => Target::Defaults(common::proto::kompress::common::Empty {}),
                Self::Profile { profile_name } => Target::ProfileName(profile_name),
            }),
        }
    }
}

fn module_configuration_json(
    response: common::proto::kompress::table_definition::ModuleConfiguration,
) -> Result<serde_json::Value, String> {
    use common::proto::kompress::table_definition::module_scope::Target;
    let scope = match response.scope.and_then(|scope| scope.target) {
        Some(Target::Defaults(_)) => ModuleScopeInput::Defaults {},
        Some(Target::ProfileName(profile_name)) => ModuleScopeInput::Profile { profile_name },
        None => return Err("Server omitted the module scope".into()),
    };
    Ok(serde_json::json!({
      "scope": scope,
      "available_modules": response.available_modules,
      "modules": response.modules,
      "selected_modules": response.selected_modules,
      "effective_modules": response.effective_modules,
      "accounting_currency": response.accounting_currency,
      "data_access_requests": response.data_access_requests,
    }))
}

#[cfg(test)]
mod module_tests {
    use super::*;
    use common::proto::kompress::table_definition::{ModuleConfiguration, module_scope::Target};

    #[test]
    fn module_scopes_preserve_defaults_and_profile_oneof_targets() {
        let global: ModuleScopeInput =
            serde_json::from_value(serde_json::json!({ "kind": "defaults" })).unwrap();
        assert!(matches!(
            global.into_proto().target,
            Some(Target::Defaults(_))
        ));
        let profile: ModuleScopeInput = serde_json::from_value(
            serde_json::json!({ "kind": "profile", "profile_name": "books" }),
        )
        .unwrap();
        let value = module_configuration_json(ModuleConfiguration {
            modules: vec![],
            data_access_requests: vec![],
            accounting_currency: String::new(),
            scope: Some(profile.into_proto()),
            available_modules: vec!["accounting".into()],
            selected_modules: vec!["accounting".into()],
            effective_modules: vec!["accounting".into()],
        })
        .unwrap();
        assert_eq!(
            value["scope"],
            serde_json::json!({ "kind": "profile", "profile_name": "books" })
        );
        assert_eq!(value["selected_modules"], serde_json::json!(["accounting"]));
        assert_eq!(value["selected_modules"], value["effective_modules"]);
        assert!(
            serde_json::from_value::<ModuleScopeInput>(
                serde_json::json!({ "kind": "defaults", "profile_name": "books" })
            )
            .is_err()
        );
        assert!(
            serde_json::from_value::<ModuleScopeInput>(serde_json::json!({ "kind": "profile" }))
                .is_err()
        );
    }
}

#[tauri::command]
pub async fn get_module_configuration(
    state: State<'_, AppState>,
    scope: ModuleScopeInput,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let grpc = crate::state::lock_state(&state.grpc, "connection")?;
        let client = grpc.as_ref().ok_or("not connected")?;
        (client.channel.clone(), client.auth_token.clone())
    };
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let request = kompress_app::transport::authenticated_request(
        token.as_deref(),
        common::proto::kompress::table_definition::GetModuleConfigurationRequest {
            scope: Some(scope.into_proto()),
        },
    )
    .map_err(crate::commands::command_error)?;
    let response = client
        .get_module_configuration(request)
        .await
        .map_err(crate::commands::command_error)?;
    module_configuration_json(response.into_inner())
}

#[tauri::command]
pub async fn set_module_configuration(
    state: State<'_, AppState>,
    scope: ModuleScopeInput,
    enabled_modules: Vec<String>,
    accounting_currency: String,
    data_access_updates: Vec<common::proto::kompress::table_definition::ModuleDataAccessUpdate>,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let grpc = crate::state::lock_state(&state.grpc, "connection")?;
        let client = grpc.as_ref().ok_or("not connected")?;
        (client.channel.clone(), client.auth_token.clone())
    };
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let request = kompress_app::transport::authenticated_request(
        token.as_deref(),
        common::proto::kompress::table_definition::SetModuleConfigurationRequest {
            data_access_updates,
            accounting_currency,
            scope: Some(scope.into_proto()),
            enabled_modules,
        },
    )
    .map_err(crate::commands::command_error)?;
    let response = client
        .set_module_configuration(request)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    module_configuration_json(response.into_inner())
}

#[tauri::command]
pub fn parse_invoice_template_contract(
    template_source: String,
    format: crate::commands::documents::InvoiceTemplateFormat,
) -> Result<Vec<String>, String> {
    use crate::commands::documents::InvoiceTemplateFormat;
    match format {
        InvoiceTemplateFormat::Typst => kompress_app::typst::parse_contract(&template_source)
            .map(|contract| contract.field_paths)
            .map_err(crate::commands::command_error),
        InvoiceTemplateFormat::Text => common::text_template::fields(&template_source)
            .map_err(crate::commands::command_error),
    }
}

#[tauri::command]
pub async fn apply_invoice_template_table(
    state: State<'_, AppState>,
    profile_name: String,
    template_name: String,
    template_revision_id: String,
    existing_tables: Option<common::proto::kompress::document_data::TextTemplateAttachment>,
    detach: bool,
    field_bindings: serde_json::Value,
    issue_closure: Option<common::proto::kompress::document_data::IssueClosure>,
    clear_issue_closure: bool,
) -> Result<serde_json::Value, String> {
    let template_revision_id = template_revision_id
        .trim()
        .parse::<i64>()
        .map_err(|_| format!("Invalid template revision ID: {template_revision_id}"))?;
    if template_revision_id <= 0 {
        return Err("Template revision ID must be greater than zero".into());
    }
    let field_bindings =
        serde_json::from_value(field_bindings).map_err(crate::commands::command_error)?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let request = common::proto::kompress::table_definition::ApplyInvoiceTemplateTableRequest {
        profile_name,
        template_name,
        existing_tables,
        detach,
        // The interface only attaches templates to tables that exist.
        tables: Vec::new(),
        field_bindings,
        issue_closure,
        clear_issue_closure,
        template_revision_id,
    };
    let response = client
        .apply_invoice_template_table(request)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(response)
}

#[tauri::command]
pub async fn get_table_definition(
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
    let catalog = client
        .get_table_catalog(super::catalog::catalog_profile_name(Some(
            profile_name.clone(),
        )))
        .await
        .map_err(crate::commands::command_error)?;
    let table = catalog
        .tables
        .into_iter()
        .find(|t| t.name == table_name)
        .ok_or("table not found")?;
    crate::wire::to_json(table)
}

#[tauri::command]
pub async fn put_table_definition(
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
    let req: common::proto::kompress::table_definition::PutTableDefinitionRequest =
        crate::wire::from_json(payload)?;
    super::builder::validate_column_link_modes(&req.add_columns)?;
    if let Some(replacement) = &req.replacement {
        for column in &replacement.columns {
            if let Some(common::proto::kompress::table_definition::empty_table_column::Column::NewColumn(column)) = &column.column {
                super::builder::validate_column_link_modes(std::slice::from_ref(column))?;
            }
        }
    }
    let resp = client
        .put_table_definition(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp)
}

#[tauri::command]
pub async fn add_table_columns(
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
    let req: common::proto::kompress::table_definition::AddTableColumnsRequest =
        crate::wire::from_json(payload)?;
    super::builder::validate_column_link_modes(&req.columns)?;
    let resp = client
        .add_table_columns(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum TableDeletionRemovalKind {
    Script,
    ValidationRule,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum TableDeletionBlockerKind {
    HasRows,
    RowHistory,
    IncomingLink,
    LinkedValueSource,
    ScriptReads,
    LedgerPosting,
    CarriedTable,
    Module,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableDeletionRemoval {
    kind: TableDeletionRemovalKind,
    column: String,
    description: String,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableDeletionBlocker {
    kind: TableDeletionBlockerKind,
    profile_name: String,
    table: String,
    column: String,
    message: String,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TableDeletionPlan {
    /// The reviewed table itself. Another one under the same name has another ID.
    table_id: TableId,
    /// Everything the review covered. The server refuses the deletion once any of it changed.
    review_token: ReviewToken,
    /// The profile goes too when this person confirms.
    deletes_profile: bool,
    version_policy_count: u32,
    removals: Vec<TableDeletionRemoval>,
    blockers: Vec<TableDeletionBlocker>,
}

fn invalid_table_deletion_plan() -> String {
    crate::commands::command_error(serde_json::json!({
        "i18n_key": "td-delete-plan-invalid",
    }).to_string())
}

#[tauri::command]
pub async fn get_table_deletion_plan(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
) -> Result<TableDeletionPlan, String> {
    use common::proto::kompress::table_definition as proto;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let plan = client
        .get_table_deletion_plan(proto::GetTableDeletionPlanRequest { profile_name, table_name })
        .await
        .map_err(crate::commands::command_error)?;
    table_deletion_plan(plan)
}

fn table_deletion_plan(
    plan: common::proto::kompress::table_definition::TableDeletionPlan,
) -> Result<TableDeletionPlan, String> {
    use common::proto::kompress::table_definition as proto;
    let Reviewed { subject: table_id, token: review_token } =
        Reviewed::<TableId>::try_from(&plan).map_err(|_| invalid_table_deletion_plan())?;
    let removals = plan.removals.into_iter().map(|removal| {
        let kind = match proto::TableDeletionRemovalKind::try_from(removal.kind)
            .map_err(|_| invalid_table_deletion_plan())? {
            proto::TableDeletionRemovalKind::Script => TableDeletionRemovalKind::Script,
            proto::TableDeletionRemovalKind::ValidationRule => TableDeletionRemovalKind::ValidationRule,
            proto::TableDeletionRemovalKind::Unspecified => return Err(invalid_table_deletion_plan()),
        };
        Ok(TableDeletionRemoval { kind, column: removal.column, description: removal.description })
    }).collect::<Result<Vec<_>, String>>()?;
    let blockers = plan.blockers.into_iter().map(|blocker| {
        let kind = match proto::TableDeletionBlockerKind::try_from(blocker.kind)
            .map_err(|_| invalid_table_deletion_plan())? {
            proto::TableDeletionBlockerKind::HasRows => TableDeletionBlockerKind::HasRows,
            proto::TableDeletionBlockerKind::RowHistory => TableDeletionBlockerKind::RowHistory,
            proto::TableDeletionBlockerKind::IncomingLink => TableDeletionBlockerKind::IncomingLink,
            proto::TableDeletionBlockerKind::LinkedValueSource => TableDeletionBlockerKind::LinkedValueSource,
            proto::TableDeletionBlockerKind::ScriptReads => TableDeletionBlockerKind::ScriptReads,
            proto::TableDeletionBlockerKind::LedgerPosting => TableDeletionBlockerKind::LedgerPosting,
            proto::TableDeletionBlockerKind::CarriedTable => TableDeletionBlockerKind::CarriedTable,
            proto::TableDeletionBlockerKind::Module => TableDeletionBlockerKind::Module,
            proto::TableDeletionBlockerKind::Unspecified => return Err(invalid_table_deletion_plan()),
        };
        Ok(TableDeletionBlocker { kind, profile_name: blocker.profile_name, table: blocker.table, column: blocker.column, message: blocker.message })
    }).collect::<Result<Vec<_>, String>>()?;
    Ok(TableDeletionPlan {
        table_id, review_token,
        deletes_profile: plan.deletes_profile, version_policy_count: plan.version_policy_count,
        removals, blockers,
    })
}

/// Deletes the table of the plan the person confirmed. Nothing is read again here, so a table
/// that changed since is refused instead of reviewed for them.
#[tauri::command]
pub async fn delete_table(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    table_id: TableId,
    review_token: ReviewToken,
) -> Result<serde_json::Value, String> {
    let req = Reviewed::new(table_id, review_token).delete_request(profile_name, table_name);
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let resp = client
        .delete_table(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp)
}

#[tauri::command]
pub async fn delete_profile(
    state: State<'_, AppState>,
    profile_name: String,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req = common::proto::kompress::table_definition::DeleteProfileRequest { profile_name };
    let resp = client
        .delete_profile(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp)
}

#[tauri::command]
pub async fn copy_profile(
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
    let req: common::proto::kompress::table_definition::CopyProfileRequest =
        crate::wire::from_json(payload)?;
    let resp = client
        .copy_profile(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp)
}

#[tauri::command]
pub async fn export_profile_blueprint(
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
    let req: common::proto::kompress::table_definition::ExportProfileBlueprintRequest =
        crate::wire::from_json(payload)?;
    let resp = client
        .export_profile_blueprint(req)
        .await
        .map_err(crate::commands::command_error)?;
    crate::wire::to_json(resp)
}

#[tauri::command]
pub async fn plan_profile_blueprint_import(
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
    let req: common::proto::kompress::table_definition::PlanProfileBlueprintImportRequest =
        crate::wire::from_json(payload)?;
    let resp = client
        .plan_profile_blueprint_import(req)
        .await
        .map_err(crate::commands::command_error)?;
    crate::wire::to_json(resp)
}

#[tauri::command]
pub async fn import_profile_blueprint(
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
    let req: common::proto::kompress::table_definition::ImportProfileBlueprintRequest =
        crate::wire::from_json(payload)?;
    let resp = client
        .import_profile_blueprint(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp)
}

#[tauri::command]
pub async fn get_column_history(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: Option<String>,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let table_definition_id = if let Some(table_name) = table_name {
        let catalog = client
            .get_table_catalog(super::catalog::catalog_profile_name(Some(
                profile_name.clone(),
            )))
            .await
            .map_err(crate::commands::command_error)?;
        Some(
            catalog
                .tables
                .into_iter()
                .find(|table| table.name == table_name)
                .ok_or("table not found")?
                .id,
        )
    } else {
        None
    };
    let req = common::proto::kompress::table_definition::GetAliasChangeHistoryRequest {
        profile_name,
        table_definition_id,
        column_id: None,
        alias_kind: common::proto::kompress::table_definition::AliasChangeKind::Column as i32,
        option_value: None,
        limit: 0,
    };
    let resp = client
        .get_alias_change_history(req)
        .await
        .map_err(crate::commands::command_error)?;
    crate::wire::to_json(resp)
}

#[tauri::command]
pub async fn set_column_presentation(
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
    let req: common::proto::kompress::table_definition::SetColumnPresentationRequest =
        crate::wire::from_json(payload)?;
    let resp = client
        .set_column_presentation(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp)
}

#[tauri::command]
pub async fn set_row_display_columns(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let req: common::proto::kompress::table_definition::SetRowDisplayColumnsRequest =
        crate::wire::from_json(payload)?;
    let req = kompress_app::transport::authenticated_request(token.as_deref(), req)
        .map_err(crate::commands::command_error)?;
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let resp = client
        .set_row_display_columns(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp.into_inner())
}

#[tauri::command]
pub async fn set_table_indexes(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let req: common::proto::kompress::table_definition::SetTableIndexesRequest =
        crate::wire::from_json(payload)?;
    let req = kompress_app::transport::authenticated_request(token.as_deref(), req)
        .map_err(crate::commands::command_error)?;
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let resp = client
        .set_table_indexes(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp.into_inner())
}

#[tauri::command]
pub async fn set_table_unique_groups(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let req: common::proto::kompress::table_definition::SetTableUniqueGroupsRequest =
        crate::wire::from_json(payload)?;
    let req = kompress_app::transport::authenticated_request(token.as_deref(), req)
        .map_err(crate::commands::command_error)?;
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let resp = client
        .set_table_unique_groups(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp.into_inner())
}

#[tauri::command]
pub async fn set_column_required(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let req: common::proto::kompress::table_definition::SetColumnRequiredRequest =
        crate::wire::from_json(payload)?;
    let req = kompress_app::transport::authenticated_request(token.as_deref(), req)
        .map_err(crate::commands::command_error)?;
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let resp = client
        .set_column_required(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp.into_inner())
}

#[tauri::command]
pub async fn set_column_ledger_postings(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let req: common::proto::kompress::table_definition::SetColumnLedgerPostingsRequest =
        crate::wire::from_json(payload)?;
    let req = kompress_app::transport::authenticated_request(token.as_deref(), req)
        .map_err(crate::commands::command_error)?;
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let resp = client
        .set_column_ledger_postings(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp.into_inner())
}

#[tauri::command]
pub async fn set_column_unique(
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let req: common::proto::kompress::table_definition::SetColumnUniqueRequest =
        crate::wire::from_json(payload)?;
    let req = kompress_app::transport::authenticated_request(token.as_deref(), req)
        .map_err(crate::commands::command_error)?;
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let resp = client
        .set_column_unique(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp.into_inner())
}

#[tauri::command]
pub async fn set_column_option_aliases(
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
    let req: common::proto::kompress::table_definition::SetColumnOptionAliasesRequest =
        crate::wire::from_json(payload)?;
    let resp = client
        .set_column_option_aliases(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp)
}

#[tauri::command]
pub async fn set_column_form_visibility(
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
    let req: common::proto::kompress::table_definition::SetColumnFormVisibilityRequest =
        crate::wire::from_json(payload)?;
    let resp = client
        .set_column_form_visibility(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    crate::wire::to_json(resp)
}

#[derive(serde::Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum TablePolicyAction {
    Read,
    Owner { column: Option<String>, expected: TableRevision },
    NegativeBalance { column: String, allowed: bool, expected: TableRevision },
}

#[derive(serde::Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum TablePolicyResult {
    Policy {
        revision: TableRevision,
        restricted: Vec<String>,
    },
    Blocked { records: Vec<String>, more: bool },
}

#[tauri::command]
pub async fn table_policy(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    action: TablePolicyAction,
) -> Result<TablePolicyResult, String> {
    use common::proto::kompress::table_definition::{
        GetTableLifecyclePolicyRequest, SetTableLifecyclePolicyRequest,
        table_definition_client::TableDefinitionClient,
    };
    use kompress_app::transport::authenticated_request;
    use crate::commands::command_error;

    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client = TableDefinitionClient::new(channel);
    let get = GetTableLifecyclePolicyRequest {
        profile_name: profile_name.clone(),
        table_name: table_name.clone(),
    };
    let current = client
        .get_table_lifecycle_policy(authenticated_request(token.as_deref(), get).map_err(command_error)?)
        .await.map_err(command_error)?.into_inner();
    let mut policy = current.policy.ok_or("Missing lifecycle policy")?;
    let expected_table_revision = match action {
        TablePolicyAction::Read => return Ok(TablePolicyResult::Policy {
            revision: table_revision(current.table_revision)?, restricted: policy.nonnegative_ledger_columns,
        }),
        TablePolicyAction::Owner { column, expected } => {
            policy.owner_link_column = column;
            expected
        }
        TablePolicyAction::NegativeBalance { column, allowed, expected } => {
            policy.nonnegative_ledger_columns.retain(|name| name != &column);
            if !allowed {
                policy.nonnegative_ledger_columns.push(column);
            }
            expected
        }
    };
    // Keep the editor's revision so a concurrent policy change cannot be overwritten.
    let set = SetTableLifecyclePolicyRequest {
        profile_name, table_name, policy: Some(policy), expected_table_revision: expected_table_revision.get(),
    };
    let saved = match client
        .set_table_lifecycle_policy(authenticated_request(token.as_deref(), set).map_err(command_error)?)
        .await
    {
        Ok(response) => response.into_inner(),
        Err(status) => {
            if let Some(blockers) = common::grpc_error::negative_balance_blockers(&status) {
                return Ok(TablePolicyResult::Blocked {
                    records: blockers.row_ids.into_iter().map(|id| id.to_string()).collect(),
                    more: blockers.more,
                });
            }
            return Err(command_error(status));
        }
    };
    state.table_structures.clear();
    let policy = saved.policy.ok_or("Missing lifecycle policy")?;
    Ok(TablePolicyResult::Policy {
        revision: table_revision(saved.table_revision)?,
        restricted: policy.nonnegative_ledger_columns,
    })
}

pub(super) fn table_revision(value: i64) -> Result<TableRevision, String> {
    value.try_into().map_err(crate::commands::command_error::<common::domain::InvalidValue>)
}

#[derive(serde::Serialize)]
pub struct TableQrInputConfigResult {
    pub config: common::qr_input_config::TableQrInputConfig,
    pub table_revision: TableRevision,
}

#[tauri::command]
pub async fn get_table_qr_input_config(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
) -> Result<TableQrInputConfigResult, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(
            channel,
        );
    let request = kompress_app::transport::authenticated_request(
        token.as_deref(),
        common::proto::kompress::table_definition::GetTableQrInputConfigRequest {
            profile_name,
            table_name,
        },
    )
    .map_err(crate::commands::command_error)?;
    let resp = client
        .get_table_qr_input_config(request)
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    let config = common::qr_input_config::TableQrInputConfig::from_proto(resp.config)
        .map_err(|error| error.to_string())?;
    Ok(TableQrInputConfigResult {
        config,
        table_revision: table_revision(resp.table_revision)?,
    })
}

#[tauri::command]
pub async fn set_table_qr_input_config(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    config: common::qr_input_config::TableQrInputConfig,
    expected_table_revision: TableRevision,
) -> Result<TableQrInputConfigResult, String> {
    config
        .validate_invariants()
        .map_err(|error| error.to_string())?;
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(
            channel,
        );
    let request = kompress_app::transport::authenticated_request(
        token.as_deref(),
        common::proto::kompress::table_definition::SetTableQrInputConfigRequest {
            profile_name,
            table_name,
            config: Some(config.to_proto()),
            expected_table_revision: expected_table_revision.get(),
        },
    )
    .map_err(crate::commands::command_error)?;
    let resp = client
        .set_table_qr_input_config(request)
        .await
        .map_err(crate::commands::command_error)?
        .into_inner();
    state.table_structures.clear();
    let saved = common::qr_input_config::TableQrInputConfig::from_proto(resp.config)
        .map_err(|error| error.to_string())?;
    Ok(TableQrInputConfigResult {
        config: saved,
        table_revision: table_revision(resp.table_revision)?,
    })
}

#[cfg(test)]
mod table_deletion_tests {
    use super::*;
    use common::proto::kompress::table_definition as proto;

    const WIDE: i64 = 9_007_199_254_740_993;

    fn plan() -> proto::TableDeletionPlan {
        proto::TableDeletionPlan {
            table_id: WIDE,
            review_token: "reviewed".into(),
            removals: vec![proto::TableDeletionRemoval {
                kind: proto::TableDeletionRemovalKind::Script as i32,
                column: "Total".into(),
                ..Default::default()
            }],
            ..Default::default()
        }
    }

    #[test]
    fn the_confirmed_deletion_names_the_reviewed_table_and_its_review() {
        let reviewed = serde_json::to_value(table_deletion_plan(plan()).unwrap()).unwrap();
        assert_eq!(reviewed["tableId"], WIDE.to_string());
        assert_eq!(reviewed["reviewToken"], "reviewed");
        assert_eq!(reviewed["removals"][0]["kind"], "script");

        let request = Reviewed::new(
            serde_json::from_value::<TableId>(reviewed["tableId"].clone()).unwrap(),
            serde_json::from_value(reviewed["reviewToken"].clone()).unwrap(),
        ).delete_request("y2026".into(), "Orders".into());
        assert_eq!(request.table_id, WIDE);
        assert_eq!(request.review_token, "reviewed");
        assert_eq!((request.profile_name.as_str(), request.table_name.as_str()), ("y2026", "Orders"));
    }

    #[test]
    fn the_plan_tells_about_the_profile_and_the_version_rules() {
        let shown = |plan| {
            let plan = serde_json::to_value(table_deletion_plan(plan).unwrap()).unwrap();
            (plan["deletesProfile"].clone(), plan["versionPolicyCount"].clone())
        };
        assert_eq!(shown(plan()), (false.into(), 0.into()));
        assert_eq!(shown(proto::TableDeletionPlan { deletes_profile: true, version_policy_count: 2, ..plan() }), (true.into(), 2.into()));
    }

    #[test]
    fn a_plan_or_a_deletion_without_its_review_is_refused() {
        assert!(table_deletion_plan(proto::TableDeletionPlan { table_id: 0, ..plan() }).is_err());
        assert!(table_deletion_plan(proto::TableDeletionPlan { review_token: String::new(), ..plan() }).is_err());
        assert!(table_deletion_plan(proto::TableDeletionPlan {
            removals: vec![proto::TableDeletionRemoval::default()], ..plan()
        }).is_err());
        // The arguments of the command itself. A number may already be another table.
        for table_id in [serde_json::json!(WIDE), serde_json::json!("0"), serde_json::json!("")] {
            assert!(serde_json::from_value::<TableId>(table_id).is_err());
        }
        assert!(serde_json::from_value::<ReviewToken>(serde_json::json!("")).is_err());
    }

    #[test]
    fn policy_changes_carry_the_exact_table_revision_they_were_based_on() {
        let action = serde_json::from_value::<TablePolicyAction>(serde_json::json!({
            "kind": "owner", "column": null, "expected": WIDE.to_string(),
        })).unwrap();
        assert!(matches!(action, TablePolicyAction::Owner { column: None, expected } if expected.get() == WIDE));
        let saved = serde_json::to_value(TablePolicyResult::Policy { revision: table_revision(WIDE).unwrap(), restricted: Vec::new() }).unwrap();
        assert_eq!(saved["revision"], WIDE.to_string());
    }
}
