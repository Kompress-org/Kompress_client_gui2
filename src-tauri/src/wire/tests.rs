use std::collections::{BTreeMap, HashMap};

use common::proto::kompress::{
    analytics::{ExecuteReportDatasetRequest, ReportAssetSummary, execute_report_dataset_request::Source},
    table_definition::{ColumnBehavior, EmptyTableColumn, PutTableDefinitionRequest, TableDetail, empty_table_column::Column},
};
use serde::{Deserialize, Serialize};
use serde_json::json;

use super::{Number, Wire, from_json, to_json};

/// The first whole number a JavaScript double cannot hold. It becomes 9007199254740992.
const ROUNDED: i64 = (1 << 53) + 1;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
enum Shape {
    Unit,
    One(i64),
    Two(i64, i32),
    Named { wide: u64, narrow: u32 },
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
struct Everything {
    wide: i64,
    unsigned: u64,
    narrow: i32,
    ratio: f64,
    text: String,
    nothing: Option<i64>,
    something: Option<i64>,
    list: Vec<i64>,
    pair: (i64, bool),
    by_name: BTreeMap<String, i64>,
    shapes: Vec<Shape>,
}

fn everything() -> Everything {
    Everything {
        wide: ROUNDED,
        unsigned: u64::MAX,
        narrow: i32::MAX,
        ratio: 0.5,
        text: "9007199254740993".into(),
        nothing: None,
        something: Some(i64::MIN),
        list: vec![1, i64::MAX],
        pair: (ROUNDED, true),
        by_name: BTreeMap::from([("profile".into(), ROUNDED)]),
        shapes: vec![Shape::Unit, Shape::One(ROUNDED), Shape::Two(ROUNDED, 7), Shape::Named { wide: u64::MAX, narrow: 7 }],
    }
}

#[test]
fn only_64_bit_integers_become_text_wherever_they_are() {
    let value = to_json(everything()).unwrap();
    assert_eq!(value, json!({
        "wide": "9007199254740993",
        "unsigned": "18446744073709551615",
        "narrow": i32::MAX,
        "ratio": 0.5,
        "text": "9007199254740993",
        "nothing": null,
        "something": "-9223372036854775808",
        "list": ["1", "9223372036854775807"],
        "pair": ["9007199254740993", true],
        "by_name": { "profile": "9007199254740993" },
        "shapes": ["Unit", { "One": "9007199254740993" }, { "Two": ["9007199254740993", 7] },
            { "Named": { "wide": "18446744073709551615", "narrow": 7 } }],
    }));
    assert_eq!(from_json::<Everything>(value).unwrap(), everything());
}

#[test]
fn a_64_bit_integer_is_read_from_text_only() {
    for (text, value) in [("9007199254740993", ROUNDED), ("-9223372036854775808", i64::MIN), ("0", 0)] {
        assert_eq!(from_json::<i64>(json!(text)).unwrap(), value);
    }
    for invalid in [json!(ROUNDED), json!(1), json!(1.0), json!("9223372036854775808"), json!("1.5"), json!(" 1"), json!(""), json!(null), json!(true), json!(["1"])] {
        assert!(from_json::<i64>(invalid.clone()).is_err(), "{invalid}");
    }
    assert!(from_json::<u64>(json!("-1")).is_err());
    // A narrower field keeps its number and never takes text.
    assert!(from_json::<i32>(json!("1")).is_err());
}

#[test]
fn table_definitions_cross_with_exact_ids_and_revisions() {
    let detail = to_json(TableDetail {
        id: ROUNDED,
        table_revision: i64::MAX,
        table_kind: 1,
        column_behaviors: HashMap::from([("Amount".into(), ColumnBehavior { column_id: ROUNDED, ..Default::default() })]),
        ..Default::default()
    }).unwrap();
    assert_eq!(detail["id"], ROUNDED.to_string());
    assert_eq!(detail["table_revision"], i64::MAX.to_string());
    assert_eq!(detail["table_kind"], 1);
    assert_eq!(detail["column_behaviors"]["Amount"]["column_id"], ROUNDED.to_string());

    let mut request = to_json(PutTableDefinitionRequest { expected_table_revision: 1, ..Default::default() }).unwrap();
    request["expected_table_revision"] = json!(detail["table_revision"]);
    request["remove_column_ids"] = json!([detail["id"]]);
    request["replacement"] = json!({ "columns": [{ "column": { "ExistingColumnId": detail["id"] } }] });
    let request = from_json::<PutTableDefinitionRequest>(request).unwrap();
    assert_eq!(request.expected_table_revision, i64::MAX);
    assert_eq!(request.remove_column_ids, [ROUNDED]);
    assert_eq!(request.replacement.unwrap().columns, [EmptyTableColumn { column: Some(Column::ExistingColumnId(ROUNDED)) }]);
}

#[test]
fn report_revisions_and_versions_keep_every_digit_in_both_directions() {
    let revision = u64::try_from(ROUNDED).unwrap();
    let summary = serde_json::to_value(Wire(ReportAssetSummary { draft_revision: revision, published_version: u64::MAX, kind: 1, ..Default::default() })).unwrap();
    assert_eq!(summary["draft_revision"], ROUNDED.to_string());
    assert_eq!(summary["published_version"], u64::MAX.to_string());
    assert_eq!(summary["kind"], 1);

    for (source, name) in [(Source::DraftRevision(revision), "DraftRevision"), (Source::PublishedVersion(revision), "PublishedVersion")] {
        let request = ExecuteReportDatasetRequest { source: Some(source), ..Default::default() };
        let json = to_json(&request).unwrap();
        assert_eq!(json["source"][name], ROUNDED.to_string());
        assert_eq!(from_json::<ExecuteReportDatasetRequest>(json).unwrap(), request);
    }
}

#[test]
fn an_enum_of_a_message_crosses_as_the_number_the_message_has() {
    use common::proto::kompress::tables_data::{RecordDelivery, RecordStatus};
    let status = serde_json::to_value(Number(RecordDelivery::SendAgain)).unwrap();
    assert_eq!(status, json!(RecordStatus { delivery_state: RecordDelivery::SendAgain.into(), ..Default::default() }.delivery_state));
}
