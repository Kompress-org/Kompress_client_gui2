//! Connected tables: the saved setup, the review of one source record and the buttons on it.
use common::proto::kompress::connect_tables::{
    self as api, connect_tables_review_client::ConnectTablesReviewClient,
    connect_tables_setup_client::ConnectTablesSetupClient,
};
use tauri::State;

use crate::{commands::command_error, state::AppState};
use super::record::parse_record_id;

fn request<T>(
    state: &State<'_, AppState>,
    payload: T,
) -> Result<(tonic::transport::Channel, tonic::Request<T>), String> {
    let guard = crate::state::lock_state(&state.grpc, "connection")?;
    let client = guard.as_ref().ok_or("not connected")?;
    let request = kompress_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
        .map_err(command_error)?;
    Ok((client.channel.clone(), request))
}

macro_rules! commands {
    ($($client:ident { $($name:ident: $method:ident($input:ident) -> $output:ident;)+ })+) => {$($(
        #[tauri::command]
        pub async fn $name(state: State<'_, AppState>, payload: api::$input) -> Result<api::$output, String> {
            let (channel, request) = request(&state, payload)?;
            Ok($client::new(channel).$method(request).await.map_err(command_error)?.into_inner())
        }
    )+)+};
}

commands! {
    ConnectTablesSetupClient {
        connect_list: list_connections(ConnectionsRequest) -> Connections;
        connect_export: export_connections(ExportConnectionsRequest) -> ConnectionsFile;
        connect_plan_import: plan_connections_import(ConnectionsImportRequest) -> ConnectionsImportPlan;
        connect_import: import_connections(ApplyConnectionsImportRequest) -> ImportConnectionsResponse;
        connect_put: put_connection(PutConnectionRequest) -> Connection;
        connect_delete: delete_connection(DeleteConnectionRequest) -> DeleteConnectionResponse;
    }
    ConnectTablesReviewClient {
        connect_sources: list_sources(SourcesRequest) -> Sources;
        connect_preview: preview_review(ReviewRequest) -> Review;
        connect_allow: allow_review(AllowRequest) -> Allowed;
        connect_reopen: reopen_row(ReopenRowRequest) -> ReopenRowResponse;
    }
}

// Keep record IDs and revisions as decimal text on the JavaScript side.
#[derive(serde::Deserialize)]
pub struct ButtonRequest {
    profile: String,
    connection: String,
    source: String,
    revision: String,
}

impl ButtonRequest {
    fn into_proto(self) -> Result<api::ButtonRequest, String> {
        Ok(api::ButtonRequest {
            profile: self.profile,
            connection: self.connection,
            source: parse_record_id(&self.source)?,
            revision: parse_record_id(&self.revision)?,
        })
    }
}

#[tauri::command]
pub async fn connect_button(
    state: State<'_, AppState>,
    payload: ButtonRequest,
) -> Result<api::ButtonStatus, String> {
    let (channel, request) = request(&state, payload.into_proto()?)?;
    Ok(ConnectTablesReviewClient::new(channel).get_button(request).await.map_err(command_error)?.into_inner())
}

#[tauri::command]
pub async fn connect_press(
    state: State<'_, AppState>,
    payload: ButtonRequest,
) -> Result<serde_json::Value, String> {
    let (channel, request) = request(&state, payload.into_proto()?)?;
    let result = ConnectTablesReviewClient::new(channel).press_button(request).await.map_err(command_error)?.into_inner();
    let mut value = serde_json::to_value(&result).map_err(command_error)?;
    for (index, row) in result.differences.iter().enumerate() {
        value["differences"][index]["item"] = row.item.to_string().into();
    }
    Ok(value)
}
