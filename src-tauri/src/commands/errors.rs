//! What a command that failed tells the page: one JSON object with the key of its text, the
//! status code of the server, a reason the page can rely on and the named values of the text.
//! The page never looks for words in `message`.

use std::{collections::BTreeMap, fmt};

use common::grpc_error::{
    ACCOUNT_NOT_FOUND_REASON, COMPUTED_VALUE_MISMATCH_REASON, DOCUMENT_RENDERER_BUSY_REASON, ERROR_REASON_METADATA_KEY,
    REVIEW_REQUIRED_REASON, ROW_ID_CONFLICT_REASON, ROW_STALE_REASON,
};
use serde::Serialize;

const CALCULATED_CHECK_REASON: &str = "calculated-check";

/// Who answers the error on the page.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ErrorKind {
    /// The server refused or was not reached. The page says so in front of the text.
    Grpc,
    /// A formula refused a value and explains it itself.
    CalculatedCheck,
    DocumentRendererBusy,
    /// The form compares with the saved record.
    RowStale,
    /// The form shows what else would change.
    ReviewRequired,
    /// This app refused by itself and nothing was sent.
    App,
}

/// Why something was refused. The server sends the names of `common::grpc_error` and the rest is
/// decided here.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum ErrorReason {
    CalculatedCheck,
    ComputedValueMismatch,
    AccountNotFound,
    RowStale,
    RowIdConflict,
    ReviewRequired,
    DocumentRendererBusy,
    /// The command names another profile than the active one.
    ProfileScope,
    /// The table got other fields or rules after its columns were read for the import.
    ImportContractChanged,
    /// Another table has the name now.
    ImportContractReplaced,
    /// A plan of a deletion does not say everything the person has to see.
    DeletionPlanInvalid,
    /// The server names a reason this version does not know.
    Unknown,
}

impl ErrorReason {
    /// The reason a status names itself. Never read from its message.
    fn of(status: &tonic::Status) -> Option<Self> {
        let name = status.metadata().get(ERROR_REASON_METADATA_KEY)?;
        Some(match name.to_str().unwrap_or_default() {
            CALCULATED_CHECK_REASON => Self::CalculatedCheck,
            COMPUTED_VALUE_MISMATCH_REASON => Self::ComputedValueMismatch,
            ACCOUNT_NOT_FOUND_REASON => Self::AccountNotFound,
            ROW_STALE_REASON => Self::RowStale,
            ROW_ID_CONFLICT_REASON => Self::RowIdConflict,
            REVIEW_REQUIRED_REASON => Self::ReviewRequired,
            DOCUMENT_RENDERER_BUSY_REASON => Self::DocumentRendererBusy,
            _ => Self::Unknown,
        })
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct CommandError {
    pub(super) kind: ErrorKind,
    /// The gRPC status code as the server sent it. None when this app refused by itself.
    pub(super) code: Option<i32>,
    pub(super) reason: Option<ErrorReason>,
    /// The sentence of the sender. The page shows it when it has no text for the key.
    pub(super) message: String,
    pub(super) message_key: Option<String>,
    pub(super) args: Option<BTreeMap<String, String>>,
}

impl CommandError {
    /// A refusal of this app itself.
    pub(super) fn refusal(reason: ErrorReason, key: &str, message: impl Into<String>, args: &[(&str, &str)]) -> Self {
        let args: BTreeMap<_, _> = args.iter().map(|(name, value)| ((*name).to_owned(), (*value).to_owned())).collect();
        Self {
            kind: ErrorKind::App,
            code: None,
            reason: Some(reason),
            message: message.into(),
            message_key: Some(key.to_owned()),
            args: (!args.is_empty()).then_some(args),
        }
    }

    /// A refusal of a write that the record form answers itself, by comparing with the saved
    /// record or by showing a review. Only its kind differs.
    pub(super) fn of_record(status: &tonic::Status) -> Self {
        let error = Self::from(status);
        let kind = match error.reason {
            Some(ErrorReason::RowStale) => ErrorKind::RowStale,
            Some(ErrorReason::ReviewRequired) => ErrorKind::ReviewRequired,
            _ => error.kind,
        };
        Self { kind, ..error }
    }
}

impl From<&tonic::Status> for CommandError {
    fn from(status: &tonic::Status) -> Self {
        let reason = ErrorReason::of(status);
        // The formula already explains the refusal. Only generic gRPC errors need a summary.
        let kind = match reason {
            Some(ErrorReason::CalculatedCheck) => ErrorKind::CalculatedCheck,
            Some(ErrorReason::DocumentRendererBusy) if status.code() == tonic::Code::ResourceExhausted => {
                ErrorKind::DocumentRendererBusy
            }
            _ => ErrorKind::Grpc,
        };
        let metadata = status.metadata();
        Self {
            kind,
            code: Some(status.code() as i32),
            reason,
            message: status.message().to_owned(),
            message_key: metadata.get("kompress-message-key").and_then(|value| value.to_str().ok()).map(str::to_owned),
            args: metadata.get_bin("kompress-message-args-bin")
                .and_then(|value| value.to_bytes().ok())
                .and_then(|value| serde_json::from_slice(&value).ok()),
        }
    }
}

/// The JSON of the error, which is what a command returns in its place.
impl fmt::Display for CommandError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&serde_json::to_string(self).map_err(|_| fmt::Error)?)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn refused(code: tonic::Code, reason: Option<&'static str>) -> tonic::Status {
        let mut status = tonic::Status::new(code, "As the server says it");
        if let Some(reason) = reason {
            status.metadata_mut().insert(ERROR_REASON_METADATA_KEY, tonic::metadata::MetadataValue::from_static(reason));
        }
        status
    }

    fn on_the_page(error: &CommandError) -> Value {
        serde_json::from_str(&error.to_string()).unwrap()
    }

    #[test]
    fn an_error_of_the_server_keeps_its_code_its_key_and_its_named_values() {
        let mut status = refused(tonic::Code::FailedPrecondition, None);
        status.metadata_mut().insert("kompress-message-key", "server-period-closed".parse().unwrap());
        status.metadata_mut().insert_bin(
            "kompress-message-args-bin", tonic::metadata::MetadataValue::from_bytes(br#"{"period":"2026"}"#),
        );
        assert_eq!(on_the_page(&CommandError::from(&status)), json!({
            "kind": "grpc", "code": 9, "reason": null, "message": "As the server says it",
            "message_key": "server-period-closed", "args": { "period": "2026" },
        }));
    }

    #[test]
    fn every_reason_of_the_contract_has_its_own_name_and_another_one_is_never_taken_for_it() {
        for reason in [
            CALCULATED_CHECK_REASON, COMPUTED_VALUE_MISMATCH_REASON, ACCOUNT_NOT_FOUND_REASON, ROW_STALE_REASON,
            ROW_ID_CONFLICT_REASON, REVIEW_REQUIRED_REASON, DOCUMENT_RENDERER_BUSY_REASON,
        ] {
            let error = CommandError::from(&refused(tonic::Code::FailedPrecondition, Some(reason)));
            assert_eq!(on_the_page(&error)["reason"], reason);
        }
        let error = CommandError::from(&refused(tonic::Code::FailedPrecondition, Some("row-stale-later")));
        assert_eq!((error.kind, error.reason), (ErrorKind::Grpc, Some(ErrorReason::Unknown)));
        assert_eq!(CommandError::from(&refused(tonic::Code::Aborted, None)).reason, None);
    }

    #[test]
    fn renderer_contention_is_distinct_from_file_limits_and_connection_errors() {
        let kind = |code, reason| CommandError::from(&refused(code, reason)).kind;
        assert_eq!(kind(tonic::Code::ResourceExhausted, None), ErrorKind::Grpc);
        assert_eq!(kind(tonic::Code::ResourceExhausted, Some(DOCUMENT_RENDERER_BUSY_REASON)), ErrorKind::DocumentRendererBusy);
        assert_eq!(kind(tonic::Code::Unavailable, Some(DOCUMENT_RENDERER_BUSY_REASON)), ErrorKind::Grpc);
    }

    #[test]
    fn a_refusal_of_this_app_has_a_reason_and_no_code() {
        let error = CommandError::refusal(ErrorReason::ProfileScope, "profile-scope-none", "Choose a profile", &[("profile", "y2026")]);
        assert_eq!(on_the_page(&error), json!({
            "kind": "app", "code": null, "reason": "profile-scope", "message": "Choose a profile",
            "message_key": "profile-scope-none", "args": { "profile": "y2026" },
        }));
    }
}
