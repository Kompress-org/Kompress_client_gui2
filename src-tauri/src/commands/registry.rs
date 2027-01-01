//! Every command the page can call, and what may happen to it on the way.
//!
//! This is the only list of commands. The handler, the boundary around the active profile, the
//! reads that are repeated after an outage and the TypeScript contracts all come from it. A
//! command that says nothing gets the strictest policy: it never runs twice by itself, it stays
//! in the active and the shared profile, and a lost session is renewed before the next call.
//!
//! After a change here or in the types of a command run `yarn contracts`, see
//! `tools/contracts/README.md`.

use std::{collections::HashMap, sync::LazyLock};

use tauri::{Wry, ipc::Invoke};

use super::active_profile;
use crate::{commands, connection_management, ssh_auth, two_factor};

/// Whether the connection may run a command again by itself.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Repeat {
    /// A lost answer may belong to something that was done. Only the person does it again.
    Never,
    /// It only reads, so it is asked again once the server can be reached.
    Read,
    /// A read of the session itself. A timeout means a silent network here, not a slow query.
    SessionRead,
}

/// The profiles a command may name.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Scope {
    /// The active one and the shared one.
    ActiveProfile,
    /// Any of them. The comment at the command says why that is no way around the boundary.
    AnyProfile,
}

/// What a lost session means for a command.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SignIn {
    /// The session is renewed, and a read waits while the person signs in again.
    Renewed,
    /// The session is renewed, but the command does not wait for the person.
    Unheld,
    /// The command is a part of signing in, so the refusal is its own answer.
    Own,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Policy {
    pub repeat: Repeat,
    pub scope: Scope,
    pub sign_in: SignIn,
}

impl Policy {
    /// What a command gets that declares nothing, and a name that nobody registered.
    pub const RESTRICTED: Self = Self {
        repeat: Repeat::Never,
        scope: Scope::ActiveProfile,
        sign_in: SignIn::Renewed,
    };

    fn read(self) -> Self {
        Self { repeat: Repeat::Read, ..self }
    }

    fn session_read(self) -> Self {
        Self { repeat: Repeat::SessionRead, ..self }
    }

    fn any_profile(self) -> Self {
        Self { scope: Scope::AnyProfile, ..self }
    }

    fn unheld(self) -> Self {
        Self { sign_in: SignIn::Unheld, ..self }
    }

    fn own_sign_in(self) -> Self {
        Self { sign_in: SignIn::Own, ..self }
    }
}

/// The name the page calls. It is the one of the function unless the command was renamed.
fn command_name(path: &'static str, renamed: &[&'static str]) -> &'static str {
    renamed.first().copied().unwrap_or_else(|| path.rsplit(':').next().unwrap_or(path).trim())
}

/// One line for each command: its path, `as` its name when `#[tauri::command(rename = …)]` gives
/// it another one, and the policies that differ from [`Policy::RESTRICTED`].
macro_rules! registry {
    ($($(#[$($cfg:tt)*])* $($path:ident)::+ $(as $name:ident)? $(: $($policy:ident),+)?;)+) => {
        fn declared() -> Vec<(&'static str, Policy)> {
            let mut commands = Vec::new();
            $(
                $(#[$($cfg)*])*
                commands.push((
                    command_name(stringify!($($path)::+), &[$(stringify!($name))?]),
                    Policy::RESTRICTED $($(.$policy())+)?,
                ));
            )+
            commands
        }

        /// Runs the commands of the page. Every one is checked against the active profile first.
        pub fn handler() -> impl Fn(Invoke<Wry>) -> bool + Send + Sync + 'static {
            active_profile::guarded::<Wry>(tauri::generate_handler![$($(#[$($cfg)*])* $($path)::+),+])
        }
    };
}

static POLICIES: LazyLock<HashMap<&'static str, Policy>> = LazyLock::new(|| declared().into_iter().collect());

pub fn policy(command: &str) -> Policy {
    POLICIES.get(command).copied().unwrap_or(Policy::RESTRICTED)
}

registry! {
    commands::ui_guide::ui_guide_enabled;

    commands::availability::accounting_availability;
    commands::availability::nav_availability;

    commands::buffers::buffers_snapshot;
    commands::buffers::buffers_open_table;
    commands::buffers::buffers_pane;
    commands::buffers::buffers_activate;
    commands::buffers::buffers_switch;
    commands::buffers::buffers_keep_row;
    commands::buffers::buffers_release_row;
    commands::buffers::buffers_forget_shown;
    commands::buffers::buffers_drop_kept;
    commands::buffers::buffers_close;
    commands::buffers::buffers_clear;

    commands::record_form::record_form_key;
    commands::record_form::record_form_abandon_sequence;
    commands::record_form::record_form_close;

    // The developer guide only publishes which screen is shown.
    commands::ui_guide::ui_guide_publish: any_profile;

    commands::ai_helper::ai_helper_presets;
    commands::ai_helper::ai_helper_get_config;
    commands::ai_helper::ai_helper_provider_key_status;
    commands::ai_helper::ai_helper_delete_api_key;
    commands::ai_helper::ai_helper_save_config;
    commands::ai_helper::ai_helper_test_connection;
    commands::ai_helper::ai_helper_list_models;
    commands::ai_helper::ai_helper_send_message;
    commands::ai_helper::ai_helper_cancel;
    commands::ai_helper::ai_helper_clear_history;

    two_factor::complete_second_factor: own_sign_in;

    commands::custom_eshop_enabled;

    two_factor::cancel_second_factor: own_sign_in;
    two_factor::totp_status: read;
    two_factor::totp_begin: own_sign_in;
    two_factor::totp_confirm: own_sign_in;
    two_factor::totp_disable: own_sign_in;
    two_factor::totp_regenerate: own_sign_in;
    two_factor::totp_recover_codes: own_sign_in;
    two_factor::totp_cancel_setup;
    // Asked while the person signs in, so it does not wait for that.
    two_factor::security_settings: read, unheld;
    two_factor::save_security_settings: own_sign_in;
    two_factor::revoke_other_sessions;
    two_factor::verify_sensitive_action: own_sign_in;

    ssh_auth::ssh_agent_keys;
    ssh_auth::ssh_verify: own_sign_in;
    ssh_auth::ssh_login: own_sign_in;
    ssh_auth::ssh_register_key: own_sign_in;
    ssh_auth::ssh_registered_keys;
    ssh_auth::ssh_remove_key: own_sign_in;

    connection_management::login: own_sign_in;
    connection_management::register: own_sign_in;
    connection_management::logout;
    connection_management::change_password: own_sign_in;
    connection_management::restore_session: session_read, own_sign_in;
    connection_management::recover_session: session_read, own_sign_in;
    connection_management::reconnect_session;
    connection_management::get_endpoint;
    connection_management::connect_saved;
    connection_management::test_saved_connection;
    connection_management::detect_local_connection;
    connection_management::trust_server_identity;
    connection_management::connections;
    connection_management::repair_connection_history;
    connection_management::active_connection;
    connection_management::save_connection;
    connection_management::remove_connection;
    connection_management::connection_startup;
    connection_management::select_connection;
    connection_management::export_connections;
    connection_management::import_connections;
    connection_management::device_sessions: read;
    connection_management::revoke_device_session;
    connection_management::revoke_all_device_sessions;
    connection_management::connection_activity;
    connection_management::connection_failure;
    connection_management::set_endpoint;
    connection_management::test_connection;
    connection_management::ssh_tunnel_auth_status;
    connection_management::save_ssh_tunnel_auth;
    connection_management::clear_ssh_tunnel_auth;
    connection_management::trust_ssh_host_key;

    commands::health::get_server_health: read;

    commands::diagnostics::list_internal_errors: read;
    commands::diagnostics::get_internal_error: read;
    commands::diagnostics::log_blueprint_import_stage;

    commands::backup::start_backup;
    commands::backup::disable_pgbackrest;
    commands::backup::start_pgbackrest_setup;
    commands::backup::start_backup_check;
    commands::backup::start_database_dump;
    commands::backup::get_backup_operation: read;
    commands::backup::list_server_databases: read;
    commands::backup::create_server_database;
    commands::backup::run_server_database_migrations;
    commands::backup::list_server_database_dumps: read;
    commands::backup::copy_local_dump_to_server_directory;
    commands::backup::restore_server_database;

    commands::active_profile::select_active_profile;

    commands::profile::list_profiles: read;
    // The person manages the profiles themselves, and names each one.
    commands::profile::create_profile: any_profile;
    commands::profile::get_profile_tree: read;

    // Admin and the choosers show the structure of any profile without changing it.
    commands::catalog::get_table_catalog: read, any_profile;
    commands::catalog::get_table_structure: read, any_profile;
    commands::catalog::follow_currency_source: read;
    // Admin and the choosers show the structure of any profile without changing it.
    commands::catalog::get_profile_details: read, any_profile;
    commands::catalog::get_table_column_info: read, any_profile;

    commands::record::get_last_record: read;
    commands::record::get_record: read;
    commands::record::get_filtered_record: read;
    commands::record::count_child_records: read;
    commands::record::get_record_for_navigation: read;
    commands::record::get_record_at_position: read;
    commands::record::resolve_record_navigation_number: read;
    commands::record::get_adjacent_record: read;
    // Admin and the choosers show the structure of any profile without changing it.
    commands::record::get_record_count: read, any_profile;

    commands::record_scripts::prepare_record_script_preview;
    commands::record_scripts::calculate_record_script_preview;

    commands::record::create_record;

    commands::record::duplicate::record_duplicate;

    commands::record::copied_fields::copied_fields;

    commands::record::ledger_correction::ledger_sources;
    commands::record::ledger_correction::ledger_correction;

    commands::record::update_record;
    commands::record::delete_record;

    commands::record::history::list_record_versions: read;
    commands::record::history::create_record_version;
    commands::record::history::read_named_version: read;
    commands::record::history::read_document_sources: read;
    commands::record::history::get_record_version_policy: read;
    commands::record::history::set_record_version_policy;

    commands::record::actions::record_status;
    commands::record::actions::list_retired_records;
    commands::record::actions::change_record_status;
    commands::record::actions::list_deletion_blockers;

    commands::search::search_companies;
    commands::search::select_company;

    commands::record_sync::watch_record_changes;
    commands::record_sync::stop_record_changes;
    commands::record_sync::get_data_menu;
    commands::record_sync::put_data_menu;

    commands::search::watch_company_updates;
    commands::search::stop_company_updates;
    // A shared company lists the updates waiting in every year. Applying them is checked.
    commands::search::list_company_updates: read, any_profile;
    commands::search::preview_company_update: read, any_profile;
    commands::search::apply_company_updates;
    commands::search::search: read;
    commands::search::search_table: read;
    commands::search::search_table_by_column: read;
    commands::search::search_journals: read;
    commands::search::search_journals_page: read;

    commands::search_admin::reindex_table_chunk;
    commands::search_admin::reindex_table;
    commands::search_admin::reindex_profile;

    commands::accounting::normalize_account_number;
    commands::accounting::account_number_display;
    commands::accounting::account_report_tree;
    commands::accounting::get_journal: read;
    commands::accounting::get_accounting_period: read;
    commands::accounting::close_journal;
    commands::accounting::reopen_journal;
    commands::accounting::get_accounting_status: read;
    commands::accounting::list_unbalanced_journals: read;
    commands::accounting::configure_accounting_period;
    commands::accounting::close_accounting_period;
    commands::accounting::reopen_accounting_period;
    commands::accounting::approve_profile;
    commands::accounting::get_profile_approval: read;
    // Accounting compares with the previous year and carries its balances forward.
    commands::accounting::list_accounting_periods: read, any_profile;
    commands::accounting::short_date;
    commands::accounting::dates_outside_accounting_period: read;
    commands::accounting::list_period_balances: read;
    commands::accounting::get_trial_balance: read;
    commands::accounting::preview_financial_reports;
    commands::accounting::finalize_financial_reports;
    commands::accounting::get_financial_report: read;
    commands::accounting::list_financial_reports: read;
    commands::accounting::list_carry_forward: read;

    commands::carry_accounts::list_carry_accounts;
    commands::carry_accounts::copy_carry_accounts_closing_rules;

    commands::import_workflow::read_import_csv;
    commands::import_workflow::inspect_import_csv;
    commands::import_workflow::preview_import_csv;
    commands::import_workflow::start_import_csv;
    commands::import_workflow::get_import_progress: read;
    commands::import_workflow::get_current_import_progress: read;
    commands::import_workflow::dismiss_import;

    commands::import_export::preview_export;
    commands::import_export::export_csv;

    commands::documents::list_documents: read;
    // Lists what uses a shared table in every profile before it is renamed or imported into.
    commands::documents::list_enabled_document_templates: read, any_profile;
    commands::documents::list_document_templates: read;
    commands::documents::register_invoice_template;
    commands::documents::save_profile_document_template;
    commands::documents::delete_profile_document_template;
    commands::documents::review_document_template_deletion;
    commands::documents::delete_document_template;
    commands::documents::get_record_document;
    commands::documents::get_document: read;
    // The history of shared invoices opens files issued in every year. Issuing is checked.
    commands::documents::get_document_revision: read, any_profile;
    commands::documents::get_document_output: read, any_profile;
    commands::documents::get_document_template: read, any_profile;
    commands::documents::change_document_state;

    commands::settings::get_settings;

    commands::command_line::resolve_command_line;

    commands::settings::save_settings;
    commands::settings::list_themes;

    commands::ux::resolve_theme;

    commands::carry::get_carry_rules: read;
    commands::carry::save_carry_rules;
    commands::carry::reset_my_carry_rules;
    commands::carry::carry_default_changes;
    commands::carry::carry_rule_options;

    commands::settings::get_record_navigation: read;
    commands::settings::set_record_navigation;
    commands::settings::set_default_record_navigation;

    commands::permissions::list_grants: read;
    commands::permissions::list_roles: read;
    commands::permissions::list_users: read;
    commands::permissions::create_role;
    commands::permissions::remove_role;
    commands::permissions::assign_user_role;
    commands::permissions::reset_user_password;
    commands::permissions::revoke_user_sessions;
    commands::permissions::toggle_grant;
    commands::permissions::toggle_grant_for_role;
    commands::permissions::apply_grant_shortcut;
    commands::permissions::apply_grant_changes;
    commands::permissions::get_authorization: read;

    // Admin and the choosers show the structure of any profile without changing it.
    commands::design::get_table_definition: read, any_profile;
    commands::design::get_module_configuration: read, any_profile;
    commands::design::set_module_configuration;
    commands::design::parse_invoice_template_contract;
    commands::design::apply_invoice_template_table;
    commands::design::put_table_definition;
    commands::design::add_table_columns;
    commands::design::get_table_deletion_plan;
    commands::design::delete_table;
    // The person manages the profiles themselves, and names each one.
    commands::design::delete_profile: any_profile;
    commands::design::copy_profile: any_profile;
    commands::design::export_profile_blueprint;
    // The person manages the profiles themselves, and names each one.
    commands::design::plan_profile_blueprint_import: any_profile;
    commands::design::import_profile_blueprint: any_profile;

    commands::blueprint::read_blueprint;

    commands::connect_tables::connect_read_blueprint as read_blueprint_connections;

    commands::blueprint::blueprint_table_draft;

    commands::design::get_column_history: read;

    // Creates the first table of a new profile. The command itself refuses an existing one.
    commands::builder::create_table: any_profile;
    commands::builder::list_column_types: read;

    commands::scheme_lsp::start_scheme_lsp;
    commands::scheme_lsp::send_scheme_lsp;
    commands::scheme_lsp::stop_scheme_lsp;

    commands::logic::get_table_scripts: read;
    commands::logic::post_table_script;
    commands::logic::expand_logic_references;
    commands::logic::complete_logic_references;

    commands::interactions::get_table_interactions: read;
    commands::interactions::set_table_interactions;
    commands::interactions::evaluate_table_warnings;
    commands::interactions::validate_table_interaction_rules;

    commands::field_checks::field_value_checks;
    commands::field_checks::fx_rule_issue;
    commands::field_checks::today_word_date;

    commands::validation::get_table_validation: read;
    commands::validation::update_field_validation;
    commands::validation::upsert_rule;
    commands::validation::upsert_set;
    commands::validation::apply_set;
    commands::validation::list_validation_rules: read;
    commands::validation::list_validation_sets: read;

    commands::design::set_column_presentation;
    commands::design::set_row_display_columns;
    commands::design::set_table_indexes;
    commands::design::set_table_unique_groups;
    commands::design::set_column_required;
    commands::design::set_column_ledger_postings;
    commands::design::set_column_unique;
    commands::design::set_column_option_aliases;
    commands::design::set_column_form_visibility;
    commands::design::table_policy;
    commands::design::get_table_qr_input_config;
    commands::design::set_table_qr_input_config;

    commands::rates::get_profile_rate_settings: read;
    commands::rates::get_ecb_status: read;
    commands::rates::list_rate_sources: read;
    commands::rates::preview_conversion;
    commands::rates::list_evidence: read;

    #[cfg(feature = "custom_eshop")]
    commands::eshop::eshop_get_workspace: read;
    #[cfg(feature = "custom_eshop")]
    commands::eshop::eshop_connect;
    #[cfg(feature = "custom_eshop")]
    commands::eshop::eshop_create_tables;
    #[cfg(feature = "custom_eshop")]
    commands::eshop::eshop_synchronize;
    #[cfg(feature = "custom_eshop")]
    commands::eshop::eshop_refresh_table;
    #[cfg(feature = "custom_eshop")]
    commands::eshop::eshop_watch_sync;
    #[cfg(feature = "custom_eshop")]
    commands::eshop::eshop_publish;
    #[cfg(feature = "custom_eshop")]
    commands::eshop::eshop_resolve;
    #[cfg(feature = "custom_eshop")]
    commands::eshop::eshop_upload_image;
    #[cfg(feature = "custom_eshop")]
    commands::eshop::eshop_order_action;

    commands::sales::sales_setup: read;

    commands::bank_reconciliation::bank_workspace: read;
    commands::bank_reconciliation::bank_save_configuration;

    // Accounting compares with the previous year and carries its balances forward.
    commands::single_entry_accounting::single_entry_get_workspace: read, any_profile;
    commands::single_entry_accounting::single_entry_open_period;
    commands::single_entry_accounting::single_entry_save_cash_account;
    commands::single_entry_accounting::single_entry_save_category;
    commands::single_entry_accounting::single_entry_save_book_class;
    commands::single_entry_accounting::single_entry_save_form_line;
    commands::single_entry_accounting::single_entry_save_revaluation_rule;
    commands::single_entry_accounting::single_entry_post;
    commands::single_entry_accounting::single_entry_reverse;
    commands::single_entry_accounting::single_entry_save_obligation;
    commands::single_entry_accounting::single_entry_revalue;
    commands::single_entry_accounting::single_entry_save_register_item;
    // Accounting compares with the previous year and carries its balances forward.
    commands::single_entry_accounting::single_entry_get_statements: read, any_profile;
    commands::single_entry_accounting::single_entry_close_period;
    commands::single_entry_accounting::single_entry_reopen_period;
    commands::single_entry_accounting::single_entry_save_settings;
    commands::single_entry_accounting::single_entry_save_comparatives;
    commands::single_entry_accounting::single_entry_get_table_workflow: read;
    commands::single_entry_accounting::single_entry_save_table_workflow;

    commands::money::decimal_parse;
    commands::money::money_sum;
    commands::money::money_minimum;
    commands::money::single_entry_unclassified;

    commands::single_entry_accounting::single_entry_execute_batch;
    commands::single_entry_accounting::single_entry_get_book_summary: read;
    commands::single_entry_accounting::single_entry_get_closing_checklist: read;
    commands::single_entry_accounting::single_entry_save_inventory_count;

    commands::bank_reconciliation::bank_preview_import;
    commands::bank_reconciliation::bank_commit_import;
    commands::bank_reconciliation::bank_statement: read;
    commands::bank_reconciliation::bank_source_file: read;
    commands::bank_reconciliation::bank_suggest_matches: read;
    commands::bank_reconciliation::bank_confirm_match;
    commands::bank_reconciliation::bank_undo_match;
    commands::bank_reconciliation::bank_reconcile;
    commands::bank_reconciliation::bank_review_account;
    commands::bank_reconciliation::bank_resolve_transaction;
    commands::bank_reconciliation::bank_create_source_record;

    commands::posting_templates::describe_posting_template;
    commands::posting_templates::preview_posting_template;
    commands::posting_templates::apply_posting_template;

    commands::xml::xml_list_mappings: read;
    commands::xml::xml_get_mapping;
    commands::xml::xml_put_mapping;
    commands::xml::xml_delete_mapping;
    commands::xml::xml_export: read;
    commands::xml::xml_import;
    commands::xml::xml_create_tables;
    commands::xml::xml_list_imports: read;
    commands::xml::xml_get_import: read;
    commands::xml::xml_revise_import;

    // Lists what uses a shared table in every profile before it is renamed or imported into.
    commands::connect_tables::connect_list: read, any_profile;
    commands::connect_tables::connect_put;
    commands::connect_tables::connect_delete;
    commands::connect_tables::connect_sources: read;
    commands::connect_tables::connect_preview: read;
    commands::connect_tables::connect_allow;
    commands::connect_tables::connect_reopen;
    commands::connect_tables::connect_button: read;
    commands::connect_tables::connect_press;

    commands::einvoicing::local_validation::einvoicing_get_local_validator_settings: read;
    commands::einvoicing::local_validation::einvoicing_set_local_validator_settings;
    commands::einvoicing::local_validation::einvoicing_test_local_validator;

    commands::einvoicing::einvoicing_list_formats: read;
    commands::einvoicing::einvoicing_list_channels: read;
    commands::einvoicing::einvoicing_put_channel;
    commands::einvoicing::einvoicing_list_prepared: read;
    // The history of shared invoices opens files issued in every year. Issuing is checked.
    commands::einvoicing::einvoicing_preview_outgoing: read, any_profile;
    commands::einvoicing::einvoicing_issue_outgoing;
    commands::einvoicing::einvoicing_list_issued: read;
    // The history of shared invoices opens files issued in every year. Issuing is checked.
    commands::einvoicing::einvoicing_get_issued: read, any_profile;
    commands::einvoicing::einvoicing_mark_sent;
    commands::einvoicing::einvoicing_list_deliveries: read;

    commands::einvoicing::printed::einvoicing_list_printed: read;

    commands::einvoicing::record_documents::einvoicing_list_record_invoices: read;
    // The history of shared invoices opens files issued in every year. Issuing is checked.
    commands::einvoicing::record_documents::einvoicing_render_document: read, any_profile;

    commands::einvoicing::postman::einvoicing_get_delivery_evidence: read;
    commands::einvoicing::postman::einvoicing_pdf;
    commands::einvoicing::postman::einvoicing_open_file;
    commands::einvoicing::postman::einvoicing_set_threshold;

    commands::einvoicing::einvoicing_reconcile_delivery;
    commands::einvoicing::einvoicing_list_presets: read;
    commands::einvoicing::einvoicing_test_channel;
    commands::einvoicing::einvoicing_create_draft;
    commands::einvoicing::einvoicing_receive;

    commands::einvoicing::answers::einvoicing_get_answers: read;
    commands::einvoicing::answers::einvoicing_resolve_answer;

    commands::einvoicing::checklist::einvoicing_get_checklist: read;
    commands::einvoicing::checklist::einvoicing_set_item_needed;
    commands::einvoicing::checklist::einvoicing_create_missing;
    commands::einvoicing::checklist::einvoicing_decide;

    commands::einvoicing::einvoicing_import_again;
    commands::einvoicing::einvoicing_recheck_received;
    commands::einvoicing::einvoicing_list_received: read;
    commands::einvoicing::einvoicing_get_received: read;
    commands::einvoicing::einvoicing_list_providers: read;

    commands::legal_archive::legal_archive_store_file;
    commands::legal_archive::legal_archive_store_document;
    commands::legal_archive::legal_archive_store_xml;
    commands::legal_archive::legal_archive_get: read;
    commands::legal_archive::legal_archive_list: read;
    commands::legal_archive::legal_archive_verify_chain;

    commands::qr_decode::decode_qr_image;
    commands::qr_decode::decode_qr_luma;
    commands::qr_decode::decode_pay_by_square;

    commands::pricing::get_pricing_setup: read;

    commands::inventory::inventory_workspace: read;
    commands::inventory::inventory_refresh;
    commands::inventory::inventory_create_pool;
    commands::inventory::inventory_adopt_location;
    commands::inventory::inventory_preview;
    commands::inventory::inventory_get_operation: read;
    commands::inventory::inventory_apply;
    commands::inventory::inventory_cancel;
    commands::inventory::inventory_position: read;

    commands::pricing::get_pricing_catalog: read;
    commands::pricing::create_pricing_tables;
    commands::pricing::preview_pricing;
    commands::pricing::get_pricing_history: read;

    commands::analytics::get_catalog: read;
    commands::analytics::execute_query;

    // A report can be copied from another profile. Saving it is checked.
    commands::reporting::list_report_assets: read, any_profile;
    commands::reporting::get_report_asset: read, any_profile;
    commands::reporting::save_report_draft;
    commands::reporting::validate_report;
    commands::reporting::publish_report;
    commands::reporting::list_report_versions: read;
    commands::reporting::restore_report_draft;
    commands::reporting::set_report_retired;
    commands::reporting::delete_report_asset;
    commands::reporting::execute_report_dataset: read;
    commands::reporting::get_report_personal_views: read;
    commands::reporting::save_report_personal_view;
    commands::reporting::delete_report_personal_view;

    commands::print::render_template;
    commands::print::get_typst_status;
    // The history of shared invoices opens files issued in every year. Issuing is checked.
    commands::print::preview_document_pdf: any_profile;
    commands::print::render_invoice_pdf;
    commands::print::render_text_pdf;
    commands::print::render_text_invoice;

    commands::text_template::text_template_outline;
    commands::text_template::text_template_preview;
    commands::text_template::text_template_sample;
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::*;

    #[test]
    fn every_command_is_declared_once_under_the_name_the_page_calls() {
        let commands = declared();
        let names: HashSet<_> = commands.iter().map(|(name, _)| *name).collect();
        assert_eq!(names.len(), commands.len());
        assert!(names.iter().all(|name| name.chars().all(|char| char.is_ascii_lowercase() || char.is_ascii_digit() || char == '_')));
        assert!(names.contains("get_record") && names.contains("login") && names.contains("custom_eshop_enabled"));
        assert!(names.contains("read_blueprint_connections") && !names.contains("connect_read_blueprint"));
    }

    #[test]
    fn a_command_that_declares_nothing_gets_the_strictest_policy() {
        for command in ["create_record", "delete_table", "apply_posting_template", "start_import_csv", "a_new_command", ""] {
            assert_eq!(policy(command), Policy::RESTRICTED, "{command}");
        }
        assert_eq!(Policy::RESTRICTED, Policy { repeat: Repeat::Never, scope: Scope::ActiveProfile, sign_in: SignIn::Renewed });
    }

    #[test]
    fn each_policy_changes_only_its_own_part() {
        assert_eq!(policy("get_record"), Policy { repeat: Repeat::Read, ..Policy::RESTRICTED });
        assert_eq!(policy("create_profile"), Policy { scope: Scope::AnyProfile, ..Policy::RESTRICTED });
        assert_eq!(policy("get_table_catalog"), Policy { repeat: Repeat::Read, scope: Scope::AnyProfile, ..Policy::RESTRICTED });
        assert_eq!(policy("login"), Policy { sign_in: SignIn::Own, ..Policy::RESTRICTED });
        assert_eq!(policy("security_settings"), Policy { repeat: Repeat::Read, sign_in: SignIn::Unheld, ..Policy::RESTRICTED });
        assert_eq!(policy("recover_session"), Policy { repeat: Repeat::SessionRead, sign_in: SignIn::Own, ..Policy::RESTRICTED });
    }

    /// Each of these changes something. Repeating one could do it twice, and none may reach another year.
    #[test]
    fn nothing_that_writes_is_repeated() {
        for (command, policy) in declared() {
            let writes = ["create_", "save_", "set_", "delete_", "update_", "put_", "apply_", "start_", "restore_report", "finalize_",
                "close_", "reopen_", "approve_", "register_", "remove_", "change_", "publish_", "upsert_", "import_", "copy_"];
            if writes.iter().any(|prefix| command.starts_with(prefix)) {
                assert_eq!(policy.repeat, Repeat::Never, "{command}");
            }
        }
        for command in ["single_entry_post", "connect_allow", "connect_press", "einvoicing_issue_outgoing", "einvoicing_receive", "bank_commit_import"] {
            assert_eq!(policy(command), Policy::RESTRICTED, "{command}");
        }
    }
}
