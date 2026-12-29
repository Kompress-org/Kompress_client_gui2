use super::{AppState, State, actions::connection, parse_record_id};
use crate::commands::command_error;
use common::proto::kompress::warehouse_dispatch::{
    self as wire, warehouse_dispatch_client::WarehouseDispatchClient,
};
use kompress_app::transport::authenticated_request;
use serde_json::{Value, json};

#[derive(serde::Deserialize)]
pub struct Order {
    profile: String,
    table: String,
    id: String,
    revision: String,
}

impl TryFrom<Order> for wire::OrderRequest {
    type Error = String;

    fn try_from(order: Order) -> Result<Self, Self::Error> {
        Ok(Self {
            profile: order.profile,
            table: order.table,
            row_id: parse_record_id(&order.id)?,
            row_revision: parse_record_id(&order.revision)?,
        })
    }
}

#[tauri::command]
pub async fn warehouse_dispatch_status(
    state: State<'_, AppState>,
    order: Order,
) -> Result<wire::DispatchState, String> {
    let client = connection(&state)?;
    let request = authenticated_request(
        client.auth_token.as_deref(),
        wire::OrderRequest::try_from(order)?,
    )
    .map_err(command_error)?;
    let status = WarehouseDispatchClient::new(client.channel.clone())
        .get_status(request)
        .await
        .map_err(command_error)?
        .into_inner();
    match wire::DispatchState::try_from(status.state).map_err(command_error)? {
        wire::DispatchState::Unspecified => Err("Missing warehouse dispatch status".into()),
        state => Ok(state),
    }
}

#[tauri::command]
pub async fn warehouse_dispatch(state: State<'_, AppState>, order: Order) -> Result<Value, String> {
    let client = connection(&state)?;
    let request = authenticated_request(
        client.auth_token.as_deref(),
        wire::OrderRequest::try_from(order)?,
    )
    .map_err(command_error)?;
    let result = WarehouseDispatchClient::new(client.channel.clone())
        .dispatch(request)
        .await
        .map_err(command_error)?
        .into_inner();
    dispatch_result(result)
}

fn dispatch_result(result: wire::DispatchResult) -> Result<Value, String> {
    let outcome = wire::DispatchOutcome::try_from(result.outcome).map_err(command_error)?;
    if outcome == wire::DispatchOutcome::Unspecified {
        return Err("Missing warehouse dispatch outcome".into());
    }
    let discrepancies = result
        .discrepancies
        .into_iter()
        .map(|row| {
            json!({
                "cardId": row.card_id.to_string(),
                "card": row.card,
                "product": row.product,
                "required": row.required,
                "available": row.available,
                "missing": row.missing,
            })
        })
        .collect::<Vec<_>>();
    Ok(json!({ "outcome": outcome, "discrepancies": discrepancies }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dispatch_preserves_large_order_and_card_ids_and_exact_quantities() {
        let order = wire::OrderRequest::try_from(Order {
            profile: "Year".into(),
            table: "Orders".into(),
            id: i64::MAX.to_string(),
            revision: (i64::MAX - 1).to_string(),
        })
        .unwrap();
        assert_eq!((order.row_id, order.row_revision), (i64::MAX, i64::MAX - 1));
        let result = dispatch_result(wire::DispatchResult {
            outcome: wire::DispatchOutcome::Shortage.into(),
            discrepancies: vec![wire::Discrepancy {
                card_id: i64::MAX,
                required: "9007199254740993.001".into(),
                available: "9007199254740993".into(),
                missing: "0.001".into(),
                ..Default::default()
            }],
            ..Default::default()
        })
        .unwrap();
        assert_eq!(result["outcome"], "Shortage");
        let row = &result["discrepancies"][0];
        assert_eq!(row["cardId"], i64::MAX.to_string());
        assert_eq!(row["required"], "9007199254740993.001");
        assert_eq!(row["missing"], "0.001");
    }
}
