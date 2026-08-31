
mod auth_client;
mod commands;
mod grpc;
mod state;
mod storage;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  tauri::Builder::default()
    .plugin(tauri_plugin_shell::init())
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_fs::init())
    .setup(|app| {
      let handle = app.handle().clone();
      // load persisted auth / window state
      let _ = storage::ensure_state_dir();
      Ok(())
    })
    .manage(state::AppState::new())
    .invoke_handler(tauri::generate_handler![
      commands::auth::login,
      commands::auth::register,
      commands::auth::logout,
      commands::auth::change_password,
      commands::auth::restore_session,
      commands::connection::get_endpoint,
      commands::connection::set_endpoint,
      commands::connection::test_connection,
      commands::backup::get_server_health,
      commands::backup::start_backup,
      commands::backup::start_backup_check,
      commands::backup::start_database_dump,
      commands::backup::get_backup_operation,
      commands::backup::list_server_databases,
      commands::backup::create_server_database,
      commands::backup::run_server_database_migrations,
      commands::profile::list_profiles,
      commands::profile::get_profile_tree,
      commands::catalog::get_table_catalog,
      commands::catalog::get_table_structure,
      commands::catalog::get_profile_details,
      commands::record::get_last_record,
      commands::record::get_record,
      commands::record::get_record_for_navigation,
      commands::record::resolve_record_navigation_number,
      commands::record::get_adjacent_record,
      commands::record::get_record_count,
      commands::record::create_record,
      commands::record::update_record,
      commands::record::delete_record,
      commands::record::archive_record,
      commands::record::get_record_version,
      commands::search::search,
      commands::search::search_table,
      commands::search::search_table_by_column,
      commands::search::search_versions,
      commands::search::search_journals,
      commands::accounting::get_journal,
      commands::import_export::preview_csv,
      commands::import_export::import_csv,
      commands::import_export::preview_export,
      commands::import_export::export_csv,
      commands::documents::list_documents,
      commands::documents::list_enabled_document_templates,
      commands::documents::list_document_templates,
      commands::documents::register_invoice_template,
      commands::documents::generate_invoice_document,
      commands::documents::get_document,
      commands::documents::get_document_version,
      commands::documents::get_document_template,
      commands::documents::save_document,
      commands::documents::update_document,
      commands::history::search_history,
      commands::settings::get_settings,
      commands::settings::save_settings,
      commands::settings::list_themes,
      commands::ux::resolve_theme,
      commands::settings::get_record_navigation,
      commands::settings::set_record_navigation,
      commands::settings::set_default_record_navigation,
      commands::permissions::list_grants,
      commands::permissions::list_roles,
      commands::permissions::list_users,
      commands::permissions::create_role,
      commands::permissions::remove_role,
      commands::permissions::assign_user_role,
      commands::permissions::reset_user_password,
      commands::permissions::revoke_user_sessions,
      commands::permissions::toggle_grant,
      commands::permissions::toggle_grant_for_role,
      commands::permissions::apply_grant_shortcut,
      commands::permissions::get_authorization,
      commands::design::get_table_definition,
      commands::design::parse_invoice_template_contract,
      commands::design::apply_invoice_template_table,
      commands::design::put_table_definition,
      commands::design::add_table_columns,
      commands::design::delete_table,
      commands::design::copy_profile,
      commands::design::get_column_history,
      commands::builder::create_table,
      commands::builder::list_column_types,
      commands::logic::get_table_scripts,
      commands::logic::post_table_script,
      commands::validation::get_table_validation,
      commands::validation::update_field_validation,
      commands::validation::upsert_rule,
      commands::validation::upsert_set,
      commands::validation::apply_set,
      commands::validation::list_validation_rules,
      commands::validation::list_validation_sets,
      commands::design::set_column_presentation,
      commands::design::set_column_form_visibility,
      commands::rates::get_profile_rate_settings,
      commands::rates::add_currency_source,
      commands::rates::get_ecb_status,
      commands::rates::list_rate_sources,
      commands::rates::preview_conversion,
      commands::rates::list_evidence,
      commands::analytics::get_catalog,
      commands::analytics::execute_query,
      commands::print::render_template,
      commands::print::get_typst_status,
      commands::print::render_invoice_pdf,
    ])
    .run(tauri::generate_context!())
    .expect("error while running tauri application");
}
