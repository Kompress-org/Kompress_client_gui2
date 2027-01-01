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
pub mod errors;
pub mod field_checks;
pub mod health;
pub mod import_contract;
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
pub mod registry;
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
            .downcast_ref::<anyhow::Error>()
            .and_then(status_in)
    });
    if let Some(status) = status {
        return errors::CommandError::from(status).to_string();
    }
    format!("{error:#}")
}

fn status_in(error: &anyhow::Error) -> Option<&tonic::Status> {
    error.chain().find_map(|cause| cause.downcast_ref::<tonic::Status>())
}

pub mod bank_reconciliation;
pub mod money;
pub mod single_entry_accounting;

pub mod sales;

#[cfg(feature = "custom_eshop")]
pub mod eshop;

pub mod carry_accounts;
