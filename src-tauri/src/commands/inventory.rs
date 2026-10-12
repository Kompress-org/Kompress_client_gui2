use common::proto::komp_ac::inventory_valuation::{
    self as api, inventory_valuation_client::InventoryValuationClient,
};
use tauri::State;

use crate::commands::command_error;
use crate::state::AppState;

macro_rules! inventory_command {
    ($name:ident, $method:ident, $request:ty, $response:ty) => {
        #[tauri::command]
        pub async fn $name(
            state: State<'_, AppState>,
            payload: $request,
        ) -> Result<$response, String> {
            let client = state
                .grpc
                .lock()
                .unwrap()
                .as_ref()
                .cloned()
                .ok_or_else(|| "not connected".to_string())?;
            let request =
                komp_app::transport::authenticated_request(client.auth_token.as_deref(), payload)
                    .map_err(command_error)?;
            InventoryValuationClient::new(client.channel.clone())
                .$method(request)
                .await
                .map(|response| response.into_inner())
                .map_err(command_error)
        }
    };
}

inventory_command!(
    inventory_save_binding,
    save_binding,
    api::SaveBindingRequest,
    api::DocumentBinding
);
inventory_command!(
    inventory_adopt_location,
    adopt_location,
    api::AdoptLocationRequest,
    api::Pool
);

inventory_command!(
    inventory_workspace,
    get_workspace,
    api::WorkspaceRequest,
    api::Workspace
);
inventory_command!(
    inventory_create_pool,
    create_pool,
    api::CreatePoolRequest,
    api::Pool
);
inventory_command!(
    inventory_preview,
    preview_operation,
    api::PreviewRequest,
    api::OperationPreview
);
inventory_command!(
    inventory_get_operation,
    get_operation,
    api::OperationRequest,
    api::OperationPreview
);
inventory_command!(
    inventory_apply,
    apply_operation,
    api::ApplyRequest,
    api::AppliedOperation
);
inventory_command!(
    inventory_cancel,
    cancel_operation,
    api::CancelRequest,
    api::Empty
);
inventory_command!(
    inventory_position,
    get_position,
    api::PositionRequest,
    api::Position
);

inventory_command!(
    inventory_refresh,
    refresh_inventory,
    api::WorkspaceRequest,
    api::Workspace
);
