pub mod accounting;
pub mod active_profile;
pub mod ai_helper;
pub mod analytics;
pub mod availability;
pub mod auth;
pub mod backup;
pub mod buffers;
pub mod blueprint;
pub mod builder;
pub mod carry;
pub mod catalog;
pub mod connection;
pub mod command_line;
pub mod design;
pub mod diagnostics;
pub mod documents;
pub mod field_checks;
pub mod health;
pub mod import_export;
pub mod import_workflow;
pub mod interactions;
pub mod inventory;
pub mod logic;
pub mod permissions;
pub mod posting_templates;
pub mod xml;
pub mod connect_tables;
pub mod einvoicing;
pub mod legal_archive;
pub mod pricing;
pub mod print;
pub mod qr_decode;
pub mod text_template;
pub mod profile;
pub mod rates;
pub mod record;
pub mod record_form;
pub mod record_scripts;
pub mod record_sync;
pub mod reporting;
pub mod scheme_lsp;
pub mod search;
pub mod search_admin;
pub mod settings;
pub mod ui_guide;
pub mod ux;
pub mod validation;

#[tauri::command]
pub fn custom_eshop_enabled() -> bool {
    cfg!(feature = "custom_eshop")
}

pub fn command_error<E>(error: E) -> String
where
    E: std::fmt::Display + 'static,
{
    let value = &error as &dyn std::any::Any;
    let status = value.downcast_ref::<tonic::Status>().or_else(|| {
        value
            .downcast_ref::<anyhow::Error>()?
            .chain()
            .find_map(|cause| cause.downcast_ref::<tonic::Status>())
    });
    if let Some(status) = status {
        return grpc_error(status).to_string();
    }
    format!("{error:#}")
}

const CALCULATED_CHECK: &str = "calculated-check";

fn is_calculated_check(status: &tonic::Status) -> bool {
    status.metadata().get(common::grpc_error::ERROR_REASON_METADATA_KEY)
        .is_some_and(|reason| reason == CALCULATED_CHECK)
}

fn grpc_error(status: &tonic::Status) -> serde_json::Value {
    use common::grpc_error::{DOCUMENT_RENDERER_BUSY_REASON, ERROR_REASON_METADATA_KEY};
    // The formula already explains the refusal. Only generic gRPC errors need a summary.
    let refusal = record::protection::refusal(status);
    let kind = if let Some((reason, _)) = &refusal {
        *reason
    } else if is_calculated_check(status) {
        CALCULATED_CHECK
    } else if status.code() == tonic::Code::ResourceExhausted
        && status.metadata().get(ERROR_REASON_METADATA_KEY).is_some_and(|reason| reason == DOCUMENT_RENDERER_BUSY_REASON)
    {
        DOCUMENT_RENDERER_BUSY_REASON
    } else {
        "grpc"
    };
    let mut error = serde_json::json!({
      "kind": kind,
      "code": status.code() as i32,
      "message": status.message(),
      "i18n_key": status.metadata().get("kompress-message-key").and_then(|value| value.to_str().ok()),
      "args": status.metadata().get_bin("kompress-message-args-bin")
        .and_then(|value| value.to_bytes().ok())
        .and_then(|value| serde_json::from_slice::<serde_json::Value>(&value).ok()),
    });
    if let Some((_, record)) = refusal {
        error["record"] = record;
    }
    error
}

#[test]
fn renderer_contention_is_distinct_from_file_limits_and_connection_errors() {
    use common::grpc_error::{DOCUMENT_RENDERER_BUSY_REASON, ERROR_REASON_METADATA_KEY};
    let mut busy = tonic::Status::resource_exhausted("busy");
    assert_eq!(grpc_error(&busy)["kind"], "grpc");
    busy.metadata_mut().insert(ERROR_REASON_METADATA_KEY, DOCUMENT_RENDERER_BUSY_REASON.parse().unwrap());
    let error = serde_json::from_str::<serde_json::Value>(&command_error(busy)).unwrap();
    assert_eq!(error["kind"], DOCUMENT_RENDERER_BUSY_REASON);
    let mut disconnected = tonic::Status::unavailable("busy");
    disconnected.metadata_mut().insert(ERROR_REASON_METADATA_KEY, DOCUMENT_RENDERER_BUSY_REASON.parse().unwrap());
    assert_eq!(grpc_error(&disconnected)["kind"], "grpc");
}

pub mod bank_reconciliation;
pub mod money;
pub mod single_entry_accounting;

pub mod sales;

#[cfg(feature = "custom_eshop")]
pub mod eshop;

pub mod carry_accounts;
