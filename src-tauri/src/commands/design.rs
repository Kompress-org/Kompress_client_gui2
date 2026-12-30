use crate::state::AppState;
use common::proto::kompress::table_definition::TableDeletionNavigation;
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
    template_version_id: String,
    existing_tables: Option<common::proto::kompress::document_data::TextTemplateAttachment>,
    detach: bool,
    tables: serde_json::Value,
    field_bindings: serde_json::Value,
    issue_closure: Option<common::proto::kompress::document_data::IssueClosure>,
    clear_issue_closure: bool,
) -> Result<serde_json::Value, String> {
    let template_version_id = template_version_id
        .trim()
        .parse::<i64>()
        .map_err(|_| format!("Invalid template version ID: {template_version_id}"))?;
    if template_version_id <= 0 {
        return Err("Template version ID must be greater than zero".into());
    }
    let tables = serde_json::from_value(tables).map_err(crate::commands::command_error)?;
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
        tables,
        field_bindings,
        issue_closure,
        clear_issue_closure,
        template_version_id,
    };
    let response = client
        .apply_invoice_template_table(request)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
    if let Some(object) = value.as_object_mut() {
        object.insert(
            "template_version_id".into(),
            template_version_id.to_string().into(),
        );
    }
    Ok(value)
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
    serde_json::to_value(table).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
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
    serde_json::to_value(resp).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    super::builder::validate_column_link_modes(&req.columns)?;
    let resp = client
        .add_table_columns(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp).map_err(crate::commands::command_error)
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
    table_revision: String,
    removals: Vec<TableDeletionRemoval>,
    blockers: Vec<TableDeletionBlocker>,
    removed_navigations: Vec<ReviewedTableNavigation>,
}

// Keep the same wire shape when a template owns the table being removed.
#[derive(serde::Serialize, serde::Deserialize)]
#[serde(deny_unknown_fields)]
pub struct ReviewedTableNavigation {
    table_definition_id: String,
    profile_name: String,
    table_name: String,
    table_revision: String,
    column_id: String,
    column_name: String,
    link_table_definition_id: String,
    link_column_id: String,
    link_column_name: String,
}

impl From<TableDeletionNavigation> for ReviewedTableNavigation {
    fn from(value: TableDeletionNavigation) -> Self {
        Self {
            table_definition_id: value.table_definition_id.to_string(),
            profile_name: value.profile_name,
            table_name: value.table_name,
            table_revision: value.table_revision.to_string(),
            column_id: value.column_id.to_string(),
            column_name: value.column_name,
            link_table_definition_id: value.link_table_definition_id.to_string(),
            link_column_id: value.link_column_id.to_string(),
            link_column_name: value.link_column_name,
        }
    }
}

fn deletion_id(value: &str) -> Result<i64, String> {
    value.parse::<i64>().ok().filter(|id| *id > 0 && id.to_string() == value)
        .ok_or_else(invalid_table_deletion_plan)
}

impl TryFrom<ReviewedTableNavigation> for TableDeletionNavigation {
    type Error = String;

    fn try_from(value: ReviewedTableNavigation) -> Result<Self, String> {
        Ok(Self {
            table_definition_id: deletion_id(&value.table_definition_id)?,
            profile_name: value.profile_name,
            table_name: value.table_name,
            table_revision: deletion_id(&value.table_revision)?,
            column_id: deletion_id(&value.column_id)?,
            column_name: value.column_name,
            link_table_definition_id: deletion_id(&value.link_table_definition_id)?,
            link_column_id: deletion_id(&value.link_column_id)?,
            link_column_name: value.link_column_name,
        })
    }
}

#[cfg(test)]
mod deletion_tests {
    use super::*;

    #[test]
    fn table_deletion_round_trips_the_reviewed_reverse_navigation_and_outgoing_link() {
        let navigation = TableDeletionNavigation {
            table_definition_id: i64::MAX,
            profile_name: "global".into(),
            table_name: "Customers".into(),
            table_revision: 9_007_199_254_740_993,
            column_id: 9_007_199_254_740_995,
            column_name: "Invoices".into(),
            link_table_definition_id: 9_007_199_254_740_997,
            link_column_id: 9_007_199_254_740_999,
            link_column_name: "Customer".into(),
        };
        let mut wire = serde_json::to_value(ReviewedTableNavigation::from(navigation.clone())).unwrap();
        let received: ReviewedTableNavigation = serde_json::from_value(wire.clone()).unwrap();
        assert_eq!(TableDeletionNavigation::try_from(received).unwrap(), navigation);
        wire["link_column_id"] = serde_json::json!(42);
        assert!(serde_json::from_value::<ReviewedTableNavigation>(wire).is_err());
    }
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
        table_revision: plan.table_revision.to_string(),
        removals,
        blockers,
        removed_navigations: plan.removed_navigations.into_iter().map(ReviewedTableNavigation::from).collect(),
    })
}

#[tauri::command]
pub async fn delete_table(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    expected_table_revision: String,
    expected_removed_navigations: Vec<ReviewedTableNavigation>,
) -> Result<serde_json::Value, String> {
    let (channel, token) = {
        let g = crate::state::lock_state(&state.grpc, "connection")?;
        let c = g.as_ref().ok_or("not connected")?;
        (c.channel.clone(), c.auth_token.clone())
    };
    let mut client =
        crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
    client.auth_token = token;
    let req = common::proto::kompress::table_definition::DeleteTableRequest {
        profile_name,
        table_name,
        expected_table_revision: deletion_id(&expected_table_revision)?,
        expected_removed_navigations: expected_removed_navigations.into_iter()
            .map(TableDeletionNavigation::try_from).collect::<Result<Vec<_>, _>>()?,
    };
    let resp = client
        .delete_table(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp).map_err(crate::commands::command_error)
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
    serde_json::to_value(resp).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let resp = client
        .copy_profile(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let resp = client
        .export_profile_blueprint(req)
        .await
        .map_err(crate::commands::command_error)?;
    serde_json::to_value(resp).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let resp = client
        .plan_profile_blueprint_import(req)
        .await
        .map_err(crate::commands::command_error)?;
    serde_json::to_value(resp).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let resp = client
        .import_profile_blueprint(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp).map_err(crate::commands::command_error)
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
    serde_json::to_value(resp).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let resp = client
        .set_column_presentation(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let req = kompress_app::transport::authenticated_request(token.as_deref(), req)
        .map_err(crate::commands::command_error)?;
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let resp = client
        .set_row_display_columns(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp.into_inner()).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let req = kompress_app::transport::authenticated_request(token.as_deref(), req)
        .map_err(crate::commands::command_error)?;
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let resp = client
        .set_table_indexes(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp.into_inner()).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let req = kompress_app::transport::authenticated_request(token.as_deref(), req)
        .map_err(crate::commands::command_error)?;
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let resp = client
        .set_table_unique_groups(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp.into_inner()).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let req = kompress_app::transport::authenticated_request(token.as_deref(), req)
        .map_err(crate::commands::command_error)?;
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let resp = client
        .set_column_required(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp.into_inner()).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let req = kompress_app::transport::authenticated_request(token.as_deref(), req)
        .map_err(crate::commands::command_error)?;
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let resp = client
        .set_column_ledger_postings(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp.into_inner()).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let req = kompress_app::transport::authenticated_request(token.as_deref(), req)
        .map_err(crate::commands::command_error)?;
    let mut client = common::proto::kompress::table_definition::table_definition_client::TableDefinitionClient::new(channel);
    let resp = client
        .set_column_unique(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp.into_inner()).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let resp = client
        .set_column_option_aliases(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp).map_err(crate::commands::command_error)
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
        serde_json::from_value(payload).map_err(crate::commands::command_error)?;
    let resp = client
        .set_column_form_visibility(req)
        .await
        .map_err(crate::commands::command_error)?;
    state.table_structures.clear();
    serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[derive(serde::Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum TablePolicyAction {
    Read,
    Owner { column: Option<String>, expected: i64 },
    NegativeBalance { column: String, allowed: bool, expected: i64 },
}

#[derive(serde::Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum TablePolicyResult {
    Policy {
        revision: i64,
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
    let expected_row_version = match action {
        TablePolicyAction::Read => return Ok(TablePolicyResult::Policy {
            revision: current.table_revision, restricted: policy.nonnegative_ledger_columns,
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
        profile_name, table_name, policy: Some(policy), expected_row_version,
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
        revision: saved.table_revision,
        restricted: policy.nonnegative_ledger_columns,
    })
}

#[derive(serde::Serialize)]
pub struct TableQrInputConfigResult {
    pub config: common::qr_input_config::TableQrInputConfig,
    pub table_revision: i64,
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
        table_revision: resp.table_revision,
    })
}

#[tauri::command]
pub async fn set_table_qr_input_config(
    state: State<'_, AppState>,
    profile_name: String,
    table_name: String,
    config: common::qr_input_config::TableQrInputConfig,
    expected_row_version: i64,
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
            expected_row_version,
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
        table_revision: resp.table_revision,
    })
}
