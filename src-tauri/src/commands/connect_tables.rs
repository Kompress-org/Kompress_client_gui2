//! Connected tables: the saved setup and the review of one source record.
use common::proto::kompress::connect_tables::{
    self as api, connect_tables_review_client::ConnectTablesReviewClient,
    connect_tables_setup_client::ConnectTablesSetupClient,
};
use tauri::State;

use crate::{commands::command_error, state::AppState};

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
        connect_put: put_connection(PutConnectionRequest) -> Connection;
        connect_delete: delete_connection(DeleteConnectionRequest) -> DeleteConnectionResponse;
    }
    ConnectTablesReviewClient {
        connect_preview_opening: preview_opening(OpeningRequest) -> OpeningReview;
        connect_save_opening: save_opening(SaveOpeningRequest) -> Allowed;
        connect_sources: list_sources(SourcesRequest) -> Sources;
        connect_preview: preview_review(ReviewRequest) -> Review;
        connect_allow: allow_review(AllowRequest) -> Allowed;
        connect_reopen: reopen_row(ReopenRowRequest) -> ReopenRowResponse;
    }
}
