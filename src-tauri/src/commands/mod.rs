pub mod analytics;
pub mod reporting;
pub mod accounting;
pub mod builder;
pub mod backup;
pub mod catalog;
pub mod connection;
pub mod design;
pub mod diagnostics;
pub mod documents;
pub mod health;
pub mod history;
pub mod import_export;
pub mod import_workflow;
pub mod logic;
pub mod scheme_lsp;
pub mod permissions;
pub mod print;
pub mod profile;
pub mod rates;
pub mod pricing;
pub mod posting_templates;
pub mod inventory;
pub mod record;
pub mod search;
pub mod search_admin;
pub mod settings;
pub mod carry;
pub mod auth;
pub mod validation;
pub mod ux;

#[tauri::command]
pub fn custom_eshop_enabled() -> bool {
  cfg!(feature = "custom_eshop")
}

pub fn command_error<E>(error: E) -> String
where
  E: std::fmt::Display + 'static,
{
  let value = &error as &dyn std::any::Any;
  let status = value
    .downcast_ref::<tonic::Status>()
    .or_else(|| value.downcast_ref::<anyhow::Error>()?.chain().find_map(|cause| cause.downcast_ref::<tonic::Status>()));
  if let Some(status) = status {
    return serde_json::json!({
      "kind": "grpc",
      "code": status.code() as i32,
      "message": status.message(),
      "i18n_key": status.metadata().get("komp-ac-message-key").and_then(|value| value.to_str().ok()),
      "args": status.metadata().get_bin("komp-ac-message-args-bin")
        .and_then(|value| value.to_bytes().ok())
        .and_then(|value| serde_json::from_slice::<serde_json::Value>(&value).ok()),
    }).to_string();
  }
  format!("{error:#}")
}

pub mod bank_reconciliation;
pub mod single_entry_accounting;

pub mod sales;

#[cfg(feature = "custom_eshop")]
pub mod eshop;
