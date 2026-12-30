use super::{
    AppState, State, TablesDataClient, Value, authenticated_request, command_error, connection,
    json, parse_record_id, wire,
};
use common::proto::kompress::common::CellValue;
use serde::Deserialize;

#[derive(Default, Deserialize)]
#[serde(default)]
struct Details {
    reasons: Vec<Reason>,
    changes: Vec<Change>,
    new_id: Option<i64>,
}

#[derive(Deserialize)]
struct Reason {
    cause: String,
    source: Option<Source>,
}

#[derive(Deserialize)]
struct Source {
    profile_name: String,
    table_name: String,
    id: i64,
}

#[derive(Deserialize)]
struct Change {
    column: String,
    before: Option<CellValue>,
    after: Option<CellValue>,
}

fn event_json(row: wire::RowAuditEvent) -> Result<Option<Value>, String> {
    use wire::RowAuditEventKind::{self, IssuedCopied, RecordUnlocked, RecordRelocked, UnlockedChange};
    let kind = RowAuditEventKind::try_from(row.event_kind).map_err(command_error)?;
    if !matches!(kind, RecordUnlocked | RecordRelocked | UnlockedChange | IssuedCopied) {
        return Ok(None);
    }
    let at = row
        .occurred_at
        .parse::<jiff::Timestamp>()
        .map_err(command_error)?;
    let details: Details = serde_json::from_str(&row.details_json).map_err(command_error)?;
    let mut reasons = Vec::new();
    for reason in details.reasons {
        let cause = wire::ProtectionCause::from_str_name(&reason.cause)
            .ok_or("Unknown protection cause")?;
        let source = reason.source.map(|s| {
            json!({
                "profile": s.profile_name, "table": s.table_name, "id": s.id.to_string(),
            })
        });
        reasons.push(json!({"cause": cause as i32, "source": source}));
    }
    let changes = details
        .changes
        .into_iter()
        .map(|change| {
            json!({
                "column": change.column,
                "before": super::super::cell_json(change.before.as_ref()),
                "after": super::super::cell_json(change.after.as_ref()),
            })
        })
        .collect::<Vec<_>>();
    Ok(Some(json!({
        "id": row.id.to_string(), "kind": kind as i32, "at": at.to_string(), "actor": row.actor_name,
        "revision": row.row_revision.map(|r| r.to_string()), "reasons": reasons, "changes": changes,
        "copy": details.new_id.map(|id| id.to_string()),
    })))
}

#[tauri::command]
pub async fn protection_history(
    state: State<'_, AppState>,
    profile: String,
    table: String,
    id: String,
) -> Result<Vec<Value>, String> {
    let client = connection(&state)?;
    let args = wire::ListRowAuditEventsRequest {
        profile_name: profile,
        table_name: table,
        id: parse_record_id(&id)?,
        limit: 1000,
    };
    let request =
        authenticated_request(client.auth_token.as_deref(), args).map_err(command_error)?;
    TablesDataClient::new(client.channel)
        .list_row_audit_events(request)
        .await
        .map_err(command_error)?
        .into_inner()
        .events
        .into_iter()
        .filter_map(|row| event_json(row).transpose())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use wire::RowAuditEventKind::{IssuedCopied, UnlockedChange};

    fn event(kind: wire::RowAuditEventKind, details: Value) -> Value {
        event_json(wire::RowAuditEvent {
            event_kind: kind.into(),
            occurred_at: "2026-03-01T10:00:00Z".into(),
            details_json: details.to_string(),
            ..Default::default()
        })
        .unwrap()
        .unwrap()
    }

    #[test]
    fn protection_history_shows_only_actor_names() {
        for name in ["Marta", ""] {
            let row = event_json(wire::RowAuditEvent {
                event_kind: UnlockedChange.into(),
                actor_name: name.into(),
                actor_id: Some("dc417323-5562-4c7b-9ba9-9976743e07d4".into()),
                occurred_at: "2026-03-01T10:00:00Z".into(),
                details_json: "{}".into(),
                ..Default::default()
            })
            .unwrap()
            .unwrap();
            assert_eq!(row["actor"], name);
        }
    }

    #[test]
    fn protection_history_preserves_cells_and_exact_ids() {
        let row = event(
            UnlockedChange,
            json!({
                "reasons": [{"cause": "PROTECTION_CAUSE_TAKEN_BY_RECORD", "source": {
                    "profile_name": "shop", "table_name": "Invoices", "id": i64::MAX
                }}],
                "changes": [
                    {"column": "price", "before": null, "after": {"kind":{"Money":{"currency":"EUR","amount":"10.50"}}}},
                    {"column": "item", "before": {"kind":{"Integer":i64::MAX}}, "after": null}
                ]
            }),
        );
        assert_eq!(row["reasons"][0]["source"]["id"], i64::MAX.to_string());
        assert_eq!(
            row["changes"][0]["after"]["Money"],
            json!({"currency":"EUR","amount":"10.50"})
        );
        assert!(row["changes"][0]["before"].is_null());
        assert_eq!(row["changes"][1]["before"]["Integer"], i64::MAX.to_string());
        assert!(row["changes"][1]["after"].is_null());
        assert_eq!(
            event(IssuedCopied, json!({"new_id": i64::MAX}))["copy"],
            i64::MAX.to_string()
        );
        assert!(event(IssuedCopied, json!({}))["copy"].is_null());
    }
}
