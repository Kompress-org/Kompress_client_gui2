/**
 * What crosses the bridge although no source of ours says how. Everything else is read from the
 * Rust types. The generator stops at a type that is neither there nor here, so nothing turns into
 * `unknown` by itself.
 */

/** Types of other crates, by the path they are used under. */
export const OUTSIDE: Record<string, string> = {
  "uuid::Uuid": "string",
  "std::path::PathBuf": "string",
  "jiff::Timestamp": "string",
  "jiff::civil::Date": "string",
  "jiff::civil::DateTime": "string",
};

/** Types of ours that write or read themselves by hand. */
export const BY_HAND: Record<string, string> = {
  // The name of a column type, such as `numeric(10, 2)`.
  "common::field_type::FieldType": "string",
};

/** The modules and functions behind `#[serde(with = …)]` and its two halves. */
export const WITH: Record<string, string> = {
  // src-tauri, buffers.rs
  "record_id_text": "Int64",
  "record_id_text::serialize": "Int64",
  "record_id_text::revision": "Int64",
  // src-tauri, pricing.rs: the number of a `PricingChoiceKind` other than the unspecified one.
  "choice_kind": "1 | 2 | 3",
  // kompress-app, connection_management/model.rs
  "timestamp_text": "string | null",
  // common: amounts are text, and money never comes without its currency.
  "crate::decimal::serde": "string",
  "crate::money::rounding_serde": "\"none\" | \"half_up\"",
  "common::iso_money::serde": "{ amount: string; currency: string }",
};

/**
 * 64-bit integers that cross as JavaScript numbers all the same, by the type or the command that
 * has them, each with the reason why it never gets near 2^53. An identity, a revision or a value
 * of a record is never one of them. It belongs into `Wire` or is a type of `common::domain`.
 */
export const ROUNDED_NUMBERS: Record<string, string> = {
  // Counted up by this process while it runs.
  "crate::commands::buffers::PaneTarget": "A handle.",
  "crate::commands::buffers::RecordView": "A handle.",
  "crate::commands::buffers::RecordPanes": "A handle.",
  "crate::commands::buffers::SharedTab": "A handle.",
  "crate::commands::buffers::BuffersSnapshot": "A handle.",
  "crate::commands::buffers::Tab": "A handle.",
  "buffers_activate": "A handle.",
  "buffers_close": "A handle.",
  "buffers_forget_shown": "A handle.",
  "buffers_keep_row": "A handle.",
  "buffers_open_table": "A handle.",
  "buffers_release_row": "A handle.",
  "record_form_key": "A handle.",
  "record_form_abandon_sequence": "A handle.",
  "record_form_close": "A handle.",
  "start_scheme_lsp": "A handle.",
  "send_scheme_lsp": "A handle.",
  "stop_scheme_lsp": "A handle.",
  "crate::commands::buffers::KeptEdits": "The place of a row in its list.",
  // Amounts of something that is shown.
  "get_record_count": "How many rows a table has.",
  "crate::commands::record::actions::BlockerGroup": "How many records belong to this one.",
  "get_adjacent_record": "The position of a row among the shown ones.",
  "common::proto::kompress::search::ReindexResponse": "How many rows and tables were indexed again.",
  "crate::commands::import_workflow::ImportProgress": "Rows, seconds and rows per second of a running import.",
  "crate::commands::import_workflow::ImportScriptInput": "How many rows a script counted.",
  "crate::commands::settings::GuiSettings": "The size of a font.",
  "kompress_app::ai_helper::providers::ConnectionTestResult": "Milliseconds of an answer.",
  "kompress_app::analytics::QueryResult": "Rows and milliseconds of a query. Its values are text.",
  "common::proto::kompress::analytics::ReportDatasetVersionRef": "Only in `read_blueprint`. A blueprint file keeps its numbers as they are written.",
};
