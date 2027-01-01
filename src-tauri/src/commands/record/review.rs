//! What a change does, as the page shows it before the person confirms it.

use common::proto::kompress::common::{CellValue, cell_value::Kind};
use common::proto::kompress::tables_data::{self as wire, RecordFieldKind, RecordValueMode};
use serde::Serialize;

use crate::{commands::command_error, wire::Wire};

/// The answer of a command that first shows what it would do. Asked with an empty token it only
/// previews. With the token of that preview, or without any, it is done.
#[derive(Debug, Serialize)]
#[serde(untagged)]
pub enum Reviewable<T> {
    Preview(OwnerMovePreview),
    Done(T),
}

/// A value with its protobuf variant. An empty value has one too, a value nobody knows has none.
pub(super) fn cell(value: Option<CellValue>) -> Option<Wire<Kind>> {
    value.and_then(|value| value.kind).map(Wire)
}

pub(super) fn field_kind(raw: i32) -> Result<RecordFieldKind, String> {
    match RecordFieldKind::try_from(raw) {
        Ok(RecordFieldKind::Unspecified) | Err(_) => Err(format!("Invalid record field kind {raw}")),
        Ok(kind) => Ok(kind),
    }
}

/// Where a value comes from. A change of the value alone names none.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ValueMode {
    Manual,
    Calculated,
    Copied,
}

fn value_mode(raw: i32) -> Result<Option<ValueMode>, String> {
    Ok(match RecordValueMode::try_from(raw).map_err(command_error)? {
        RecordValueMode::Unspecified => None,
        RecordValueMode::Manual => Some(ValueMode::Manual),
        RecordValueMode::Calculated => Some(ValueMode::Calculated),
        RecordValueMode::Copied => Some(ValueMode::Copied),
    })
}

/// Every item of a message in the form of the page, or the first one that has none.
pub(super) fn each<T, U: TryFrom<T, Error = String>>(items: Vec<T>) -> Result<Vec<U>, String> {
    items.into_iter().map(U::try_from).collect()
}

#[derive(Debug, Serialize)]
pub struct ValueChange {
    column: String,
    field_type: RecordFieldKind,
    before: Option<Wire<Kind>>,
    after: Option<Wire<Kind>>,
    retained_manual: Option<Wire<Kind>>,
    mode_before: Option<ValueMode>,
    mode_after: Option<ValueMode>,
}

impl TryFrom<wire::DuplicateValueChange> for ValueChange {
    type Error = String;

    fn try_from(change: wire::DuplicateValueChange) -> Result<Self, String> {
        Ok(Self {
            column: change.column,
            field_type: field_kind(change.field_type)?,
            before: cell(change.before),
            after: cell(change.after),
            retained_manual: cell(change.retained_manual),
            mode_before: value_mode(change.mode_before)?,
            mode_after: value_mode(change.mode_after)?,
        })
    }
}

/// An amount a row puts into a ledger. `target_id` is the record whose ledger it is.
#[derive(Debug, Serialize)]
pub struct LedgerPosting {
    table_name: String,
    column: String,
    target_id: Wire<Option<i64>>,
    value: Option<Wire<Kind>>,
    effective_on: Option<String>,
}

impl TryFrom<wire::DuplicateMovement> for LedgerPosting {
    type Error = String;

    fn try_from(movement: wire::DuplicateMovement) -> Result<Self, String> {
        let day = movement.effective_on.map(jiff::civil::Date::try_from).transpose()?;
        Ok(Self {
            table_name: movement.table_name,
            column: movement.column,
            target_id: Wire(movement.target_id),
            value: cell(movement.value),
            effective_on: day.map(|date| date.to_string()),
        })
    }
}

/// A row that is written again or a second time, with everything that follows from it.
#[derive(Debug, Serialize)]
pub struct RowChange {
    table_name: String,
    id: Wire<i64>,
    movements: Vec<LedgerPosting>,
    underlying_copies: Vec<ValueChange>,
    changes: Vec<ValueChange>,
}

impl TryFrom<wire::DuplicateSourceRow> for RowChange {
    type Error = String;

    fn try_from(row: wire::DuplicateSourceRow) -> Result<Self, String> {
        Ok(Self {
            table_name: row.table_name,
            id: Wire(row.id),
            movements: each(row.movements)?,
            underlying_copies: each(row.underlying_copies)?,
            changes: each(row.changes)?,
        })
    }
}

/// Another record that changes with this one. A blocked column keeps the change from being saved.
#[derive(Debug, Serialize)]
pub struct RecordChange {
    table_name: String,
    id: Wire<i64>,
    changes: Vec<ValueChange>,
    blocked_columns: Vec<String>,
}

impl TryFrom<wire::owner_move_preview::RecordChange> for RecordChange {
    type Error = String;

    fn try_from(row: wire::owner_move_preview::RecordChange) -> Result<Self, String> {
        Ok(Self {
            table_name: row.table_name,
            id: Wire(row.id),
            changes: each(row.changes)?,
            blocked_columns: row.blocked_columns,
        })
    }
}

/// A source whose values are copied again, from the revision and the ledger entry it had to those it has.
#[derive(Debug, Serialize)]
pub struct RefreshedSource {
    column: String,
    source_id: Wire<i64>,
    before_revision: Wire<i64>,
    after_revision: Wire<i64>,
    before_entry_id: Wire<Option<i64>>,
    after_entry_id: Wire<Option<i64>>,
}

/// The record a row belongs to, before and after.
#[derive(Debug, Serialize)]
pub struct OwnerMove {
    table_name: String,
    old_id: Wire<i64>,
    new_id: Wire<i64>,
}

#[derive(Debug, Serialize)]
pub struct OwnerMovePreview {
    preview_token: String,
    refreshed_sources: Vec<RefreshedSource>,
    underlying_copies: Vec<ValueChange>,
    changes: Vec<ValueChange>,
    records: Vec<RecordChange>,
    owner: Option<OwnerMove>,
    /// Records this person may not see that change too.
    hidden_records: u32,
}

impl TryFrom<wire::OwnerMovePreview> for OwnerMovePreview {
    type Error = String;

    fn try_from(preview: wire::OwnerMovePreview) -> Result<Self, String> {
        let refreshed_sources = preview.refreshed_sources.into_iter().map(|source| RefreshedSource {
            column: source.column,
            source_id: Wire(source.source_id),
            before_revision: Wire(source.before_revision),
            after_revision: Wire(source.after_revision),
            before_entry_id: Wire(source.before_entry_id),
            after_entry_id: Wire(source.after_entry_id),
        });
        Ok(Self {
            preview_token: preview.preview_token,
            refreshed_sources: refreshed_sources.collect(),
            underlying_copies: each(preview.underlying_copies)?,
            changes: each(preview.changes)?,
            records: each(preview.records)?,
            owner: preview.owner.map(|owner| OwnerMove {
                table_name: owner.table_name,
                old_id: Wire(owner.old_id),
                new_id: Wire(owner.new_id),
            }),
            hidden_records: preview.hidden_records,
        })
    }
}

impl<T> Reviewable<T> {
    pub(crate) fn preview(preview: wire::OwnerMovePreview) -> Result<Self, String> {
        preview.try_into().map(Self::Preview)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    const WIDE: i64 = 9_007_199_254_740_993;

    fn integer(value: i64) -> Option<CellValue> {
        Some(CellValue { kind: Some(Kind::Integer(value)) })
    }

    fn change(field_type: i32) -> wire::DuplicateValueChange {
        wire::DuplicateValueChange {
            column: "Cena".into(), field_type, before: integer(WIDE), after: None,
            mode_before: RecordValueMode::Manual.into(), ..Default::default()
        }
    }

    #[test]
    fn a_preview_keeps_every_identity_exact_and_an_unknown_value_apart_from_an_empty_one() {
        let preview = wire::OwnerMovePreview {
            preview_token: "reviewed".into(),
            changes: vec![change(RecordFieldKind::BigInteger.into())],
            records: vec![wire::owner_move_preview::RecordChange {
                table_name: "Sklad".into(), id: WIDE, blocked_columns: vec!["Stav".into()], ..Default::default()
            }],
            refreshed_sources: vec![wire::RefreshedSource {
                column: "Karta".into(), source_id: WIDE, before_revision: WIDE - 2, after_revision: WIDE,
                before_entry_id: None, after_entry_id: Some(WIDE),
            }],
            owner: Some(wire::OwnerMove { table_name: "Faktury".into(), old_id: 7, new_id: WIDE }),
            hidden_records: 3,
            ..Default::default()
        };
        let answer = serde_json::to_value(Reviewable::<Value>::preview(preview).unwrap()).unwrap();
        let wide = WIDE.to_string();
        assert_eq!(answer, json!({
            "preview_token": "reviewed", "underlying_copies": [], "hidden_records": 3,
            "changes": [{
                "column": "Cena", "field_type": "big_integer", "before": { "Integer": wide }, "after": null,
                "retained_manual": null, "mode_before": "manual", "mode_after": null,
            }],
            "records": [{ "table_name": "Sklad", "id": wide, "changes": [], "blocked_columns": ["Stav"] }],
            "refreshed_sources": [{
                "column": "Karta", "source_id": wide, "before_revision": "9007199254740991", "after_revision": wide,
                "before_entry_id": null, "after_entry_id": wide,
            }],
            "owner": { "table_name": "Faktury", "old_id": "7", "new_id": wide },
        }));
    }

    #[test]
    fn a_change_that_is_done_answers_as_it_did_without_a_preview() {
        let done: Reviewable<Value> = Reviewable::Done(json!({ "id": "1" }));
        assert_eq!(serde_json::to_value(done).unwrap(), json!({ "id": "1" }));
    }

    #[test]
    fn a_change_of_an_unknown_kind_is_never_shown() {
        for kind in [0, 99] {
            assert!(ValueChange::try_from(change(kind)).is_err(), "{kind}");
            let preview = wire::OwnerMovePreview { changes: vec![change(kind)], ..Default::default() };
            assert!(Reviewable::<Value>::preview(preview).is_err(), "{kind}");
        }
    }
}
