use crate::state::AppState;
use tauri::State;

#[tauri::command]
pub fn parse_invoice_template_contract(typst_source: String) -> Result<Vec<String>, String> {
  komp_app::typst::parse_contract(&typst_source)
    .map(|contract| contract.field_paths)
    .map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn apply_invoice_template_table(
  state: State<'_, AppState>,
  profile_name: String,
  template_name: String,
  template_version_id: String,
  tables: serde_json::Value,
  field_bindings: serde_json::Value,
) -> Result<serde_json::Value, String> {
  let template_version_id = template_version_id.trim().parse::<i64>()
    .map_err(|_| format!("Invalid template version ID: {template_version_id}"))?;
  if template_version_id <= 0 { return Err("Template version ID must be greater than zero".into()); }
  let tables = serde_json::from_value(tables).map_err(crate::commands::command_error)?;
  let field_bindings = serde_json::from_value(field_bindings).map_err(crate::commands::command_error)?;
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let request = common::proto::komp_ac::table_definition::ApplyInvoiceTemplateTableRequest {
    profile_name,
    template_name,
    tables,
    field_bindings,
    template_version_id,
  };
  let response = client.apply_invoice_template_table(request).await.map_err(crate::commands::command_error)?;
  let mut value = serde_json::to_value(response).map_err(crate::commands::command_error)?;
  if let Some(object) = value.as_object_mut() {
    object.insert("template_version_id".into(), template_version_id.to_string().into());
  }
  Ok(value)
}

#[tauri::command]
pub async fn get_table_definition(state: State<'_, AppState>, profile_name: String, table_name: String) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let catalog = client.get_table_catalog(super::catalog::catalog_profile_name(Some(profile_name.clone()))).await.map_err(crate::commands::command_error)?;
  let table = catalog.tables.into_iter().find(|t| t.name == table_name).ok_or("table not found")?;
  serde_json::to_value(table).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn put_table_definition(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::PutTableDefinitionRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let resp = client.put_table_definition(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn add_table_columns(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::AddTableColumnsRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let resp = client.add_table_columns(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn delete_table(state: State<'_, AppState>, profile_name: String, table_name: String) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req = common::proto::komp_ac::table_definition::DeleteTableRequest { profile_name, table_name };
  let resp = client.delete_table(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn delete_profile(state: State<'_, AppState>, profile_name: String) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req = common::proto::komp_ac::table_definition::DeleteProfileRequest { profile_name };
  let resp = client.delete_profile(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn copy_profile(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::CopyProfileRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let resp = client.copy_profile(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn export_profile_blueprint(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::ExportProfileBlueprintRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let resp = client.export_profile_blueprint(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn plan_profile_blueprint_import(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::PlanProfileBlueprintImportRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let resp = client.plan_profile_blueprint_import(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn import_profile_blueprint(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::ImportProfileBlueprintRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let resp = client.import_profile_blueprint(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn get_column_history(state: State<'_, AppState>, profile_name: String, table_name: Option<String>) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let table_definition_id = if let Some(table_name) = table_name {
    let catalog = client.get_table_catalog(super::catalog::catalog_profile_name(Some(profile_name.clone()))).await.map_err(crate::commands::command_error)?;
    Some(catalog.tables.into_iter().find(|table| table.name == table_name).ok_or("table not found")?.id)
  } else {
    None
  };
  let req = common::proto::komp_ac::table_definition::GetAliasChangeHistoryRequest {
    profile_name,
    table_definition_id,
    column_id: None,
    alias_kind: common::proto::komp_ac::table_definition::AliasChangeKind::Column as i32,
    option_value: None,
    limit: 0,
  };
  let resp = client.get_alias_change_history(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn set_column_presentation(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::SetColumnPresentationRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let resp = client.set_column_presentation(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn set_row_display_columns(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let req: common::proto::komp_ac::table_definition::SetRowDisplayColumnsRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let req = komp_app::transport::authenticated_request(token.as_deref(), req).map_err(crate::commands::command_error)?;
  let mut client = common::proto::komp_ac::table_definition::table_definition_client::TableDefinitionClient::new(channel);
  let resp = client.set_row_display_columns(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp.into_inner()).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn set_table_indexes(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let req: common::proto::komp_ac::table_definition::SetTableIndexesRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let req = komp_app::transport::authenticated_request(token.as_deref(), req).map_err(crate::commands::command_error)?;
  let mut client = common::proto::komp_ac::table_definition::table_definition_client::TableDefinitionClient::new(channel);
  let resp = client.set_table_indexes(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp.into_inner()).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn set_column_required(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let req: common::proto::komp_ac::table_definition::SetColumnRequiredRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let req = komp_app::transport::authenticated_request(token.as_deref(), req).map_err(crate::commands::command_error)?;
  let mut client = common::proto::komp_ac::table_definition::table_definition_client::TableDefinitionClient::new(channel);
  let resp = client.set_column_required(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp.into_inner()).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn set_column_option_aliases(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::SetColumnOptionAliasesRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let resp = client.set_column_option_aliases(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}

#[tauri::command]
pub async fn set_column_form_visibility(state: State<'_, AppState>, payload: serde_json::Value) -> Result<serde_json::Value, String> {
  let (channel, token) = {
    let g = state.grpc.lock().unwrap();
    let c = g.as_ref().ok_or("not connected")?;
    (c.channel.clone(), c.auth_token.clone())
  };
  let mut client = crate::grpc::GrpcClient::from_channel(channel).map_err(crate::commands::command_error)?;
  client.auth_token = token;
  let req: common::proto::komp_ac::table_definition::SetColumnFormVisibilityRequest = serde_json::from_value(payload).map_err(crate::commands::command_error)?;
  let resp = client.set_column_form_visibility(req).await.map_err(crate::commands::command_error)?;
  serde_json::to_value(resp).map_err(crate::commands::command_error)
}
