use crate::{Cursor, copies::project_copies, json as reply, metadata, rows};
use common::blueprint::ScriptEnforcement;
use common::field_type::FieldType;
use common::proto::kompress::{
    common::{CellValue, Money, cell_value::Kind},
    search2::{FilterType, Search2Response, search2_response::Hit},
    table_definition::{
        ColumnDefinition, GetTableCatalogResponse, LinkMode, LinkedValueDefinition, TableDetail,
        profile_tree_response::{Dependency, Table},
    },
    tables_data::{
        CopiedField, GetTableDataResponse, ResolvedTableLink, ResolvedTableLinkStatus,
        ResolvedTableLinkVersion, ValueOverride,
    },
};
use common::script_operations::AggregateOperation;
use kompress_app::scripts::{ScriptDependency, ScriptDependencyKind, TableScript};
use serde_json::{Value, json};

fn table(name: &str, links: &[(&str, &str)]) -> Table {
    Table {
        profile_name: "sales".into(), name: name.into(),
        depends_on: links.iter().map(|(column, target)| Dependency {
            column_name: (*column).into(), table_name: (*target).into(),
        }).collect(),
        ..Default::default()
    }
}

#[test]
fn map_catalog_preserves_projected_links_and_hides_unknown_tables() {
    let mut tables = metadata::project_catalog(GetTableCatalogResponse {
        tables: vec![table("DPH_polozka", &[("Polozka", "Tovar"), ("X", "Hidden")]), table("Tovar", &[])],
    });
    metadata::attach_sources(&mut tables, vec![TableDetail {
        name: "DPH_polozka".into(), profile_name: "sales".into(),
        columns: vec![ColumnDefinition {
            name: "PC".into(),
            linked_value: Some(LinkedValueDefinition {
                link_column: "Polozka".into(), source_column: "PC".into(), mode: LinkMode::Lookup.into(),
                ..Default::default()
            }),
            ..Default::default()
        }],
        ..Default::default()
    }]).unwrap();
    let projected = serde_json::to_value(tables).unwrap();
    assert_eq!(projected[0]["links"], json!([{"target":"Tovar","column":"Polozka"}]));
    assert_eq!(projected[0]["sources"]["PC"]["linked_value"]["source_table"], "Tovar");
}

#[test]
fn map_aggregate_refuses_ambiguous_and_reciprocal_links() {
    let resolve = |owner: Table, child: Table, explicit: Option<&str>| {
        let tables = metadata::project_catalog(GetTableCatalogResponse { tables: vec![owner, child] });
        metadata::child_link(&tables, "Sale", "Line", explicit)
    };
    let line = table("Line", &[("Owner", "Sale")]);
    assert_eq!(resolve(table("Sale", &[]), line.clone(), None).unwrap(), "Owner");
    assert!(resolve(table("Sale", &[("Chosen", "Line")]), line, None).is_err());
    let multiple = table("Line", &[("Buyer", "Sale"), ("Seller", "Sale")]);
    assert!(resolve(table("Sale", &[]), multiple.clone(), None).is_err());
    assert_eq!(resolve(table("Sale", &[]), multiple.clone(), Some("Seller")).unwrap(), "Seller");
    assert!(resolve(table("Sale", &[]), multiple, Some("Missing")).is_err());
}

#[test]
fn map_aggregate_keeps_target_separate_from_via_table() {
    let script = TableScript {
        id: 1, target_column: "Net".into(), target_column_type: FieldType::Money,
        script: String::new(), display_equation: String::new(), description: String::new(),
        enforcement: ScriptEnforcement::Strict, client_evaluable: true,
        dependencies: vec![ScriptDependency {
            target_table: "Tovar".into(), link_column: String::new(), name_in_script: "Tovar".into(),
            presence_only: false,
            kind: ScriptDependencyKind::RelatedAggregate {
                via_table: "DPH_polozka".into(), column: Some("PC".into()), operation: AggregateOperation::Sum,
            },
        }],
    };
    assert_eq!(metadata::aggregate_targets(&script)[&0], "Tovar");
}

#[test]
fn map_row_preserves_exact_versions_and_blocks_restricted_links() {
    let id = 9_007_199_254_740_993_i64;
    let link = ResolvedTableLink {
        id, status: ResolvedTableLinkStatus::Superseded.into(),
        saved: Some(ResolvedTableLinkVersion { version: id, ..Default::default() }),
        ..Default::default()
    };
    let mut response = GetTableDataResponse { row_version: id, ..Default::default() };
    for key in ["id", "row_revision", "Owner", "Denied"] {
        response.data.insert(key.into(), id.to_string());
    }
    response.resolved_links.insert("Owner".into(), link.clone());
    response.resolved_links.insert("Denied".into(), ResolvedTableLink {
        status: ResolvedTableLinkStatus::Restricted.into(), ..link
    });
    response.data.insert("Amount".into(), "0.00".into());
    response.data.insert("Note".into(), "x".repeat(rows::MAX_VALUE + 1));
    response.value_overrides.push(ValueOverride {
        column: "Amount".into(), expected_value: "5.00".into(), ..Default::default()
    });
    assert!(rows::project_record(id, Some(99), vec![], response.clone()).is_err());
    let fields = ["Owner", "Denied", "Amount", "Note"].map(String::from).to_vec();
    let row = serde_json::to_value(rows::project_record(id, Some(id), fields, response).unwrap()).unwrap();
    assert_eq!(row["revision"], id.to_string());
    assert_eq!(row["links"]["Owner"]["version"], id.to_string());
    assert_eq!(row["links"]["Denied"]["blocked"], true);
    assert!(row["links"]["Denied"].get("version").is_none());
    assert_eq!(row["data"]["Amount"], "0.00");
    assert_eq!(row["expected"]["Amount"], "5.00");
    assert_eq!(row["overrides"], json!(["Amount"]));
    assert_eq!(row["omitted"], json!(["Note"]));
    assert!(row["data"].get("id").is_none());
}

#[test]
fn map_independent_copies_keep_distinct_positions_and_manual_intent() {
    let copy = |name: &str, version: i64| CopiedField {
        column: name.into(), source_id: 1, source_table: "Inventory".into(), source_version: version,
        copied: Some(CellValue { kind: Some(Kind::Money(Money { amount: "12.5".into(), currency: "EUR".into() })) }),
        ..Default::default()
    };
    let fields = vec![
        copy("List", 3),
        CopiedField { manual: Some(CellValue::default()), ..copy("Paid", 7) },
        CopiedField { source_entry_id: Some(11), ..copy("Balance", 7) },
    ];
    let value = serde_json::to_value(project_copies(fields).unwrap()).unwrap();
    assert_eq!(value["List"]["version"], "3");
    assert_eq!(value["Paid"]["version"], "7");
    assert_eq!(value["Paid"]["manual"], true);
    assert_eq!(value["Paid"]["expected"], "12.50 EUR");
    assert!(value.get("Balance").is_none());
}

fn hits(ids: impl Iterator<Item = i64>, count: i32) -> Search2Response {
    Search2Response {
        total_count: count,
        hits: ids.map(|id| Hit {
            id, content_json: json!({"id":id.to_string(),"row_revision":"9","Order":"5","Net":"12.50","Other":"x"}).to_string(),
            ..Default::default()
        }).collect(),
    }
}

fn page(cursor: Option<&Cursor>, offset: u32, hits: Search2Response) -> anyhow::Result<Value> {
    Ok(serde_json::to_value(rows::project_page(
        "5", "Order".into(), vec!["Net".into()], offset, cursor, hits,
    )?)?)
}

#[test]
fn map_children_use_exact_keyset_pages_and_preserve_order() {
    let request = |cursor: &Cursor| rows::page_request(
        "sales".into(), "Line".into(), "Order", "5", Some(cursor),
    ).unwrap();
    let first = page(None, 0, hits(1..=21, 42)).unwrap();
    assert_eq!(first["total"], "42");
    assert_eq!(first["hasMore"], true);
    assert_eq!(first["rows"].as_array().unwrap().len(), 20);
    assert_eq!(first["rows"][19]["id"], "20");
    assert_eq!(first["rows"][19]["data"], json!({"Net":"12.50"}));
    let cursor = Cursor::Next { id: "20".into(), link_column: "Order".into() };
    let query = request(&cursor);
    assert_eq!(query.limit, Some(21));
    assert_eq!(query.column_filters[0].filter_type, FilterType::Equals as i32);
    assert_eq!(query.column_filters[0].value, "5");
    assert_eq!(query.column_filters[1].filter_type, FilterType::GreaterThan as i32);
    assert_eq!(query.column_filters[1].value, "20");
    assert_eq!(page(Some(&cursor), 20, hits(21..=41, 22)).unwrap()["rows"][0]["id"], "21");
    let reverse = Cursor::Previous { id: "41".into(), link_column: "Order".into() };
    assert_eq!(request(&reverse).column_filters[1].filter_type, FilterType::LessThan as i32);
    assert_eq!(request(&reverse).order_desc, Some(true));
    let previous = page(Some(&reverse), 20, hits((20..=40).rev(), 40)).unwrap();
    assert_eq!(previous["rows"][0]["id"], "21");
    assert_eq!(previous["rows"][19]["id"], "40");
    assert_eq!(page(None, 0, Search2Response::default()).unwrap()["total"], "0");
}

#[test]
fn map_children_refuse_changed_membership_and_invalid_pages() {
    let mut moved = hits(1..=21, 21);
    moved.hits[20].content_json = json!({"Order":"55"}).to_string();
    assert!(page(None, 0, moved).is_err());
    assert!(page(None, 0, hits(1..=2, 3)).is_err());
    assert!(page(None, 0, hits([1, 1].into_iter(), 2)).is_err());
    let stale = Cursor::Next { id: "41".into(), link_column: "Order".into() };
    assert!(page(Some(&stale), 40, hits(41..=42, 2)).is_err());
}

#[test]
fn map_cursor_hint_never_replaces_current_visibility_or_link_identity() {
    let cursor: Cursor = serde_json::from_value(json!({
        "direction": "next", "id": "20", "linkColumn": "Order",
    })).unwrap();
    let resolve = |tables| {
        let visible = metadata::project_catalog(GetTableCatalogResponse { tables });
        metadata::child_link(&visible, "Sale", "Line", None)
    };
    let parent = table("Sale", &[]);
    let child = table("Line", &[("Order", "Sale")]);
    let search = || Ok(hits(21..=22, 2));
    let same = resolve(vec![parent.clone(), child.clone()]);
    assert!(rows::verified_search(&cursor, same, search()).is_ok());
    let hidden = resolve(vec![parent.clone()]);
    assert!(rows::verified_search(&cursor, hidden, search()).is_err());
    let mut other_profile = child;
    other_profile.profile_name = "other".into();
    let moved = resolve(vec![parent.clone(), other_profile]);
    assert!(rows::verified_search(&cursor, moved, search()).is_err());
    let changed = resolve(vec![parent, table("Line", &[("NewOwner", "Sale")])]);
    let result = rows::verified_search(&cursor, changed, Err(anyhow::anyhow!("sensitive search error")));
    assert_eq!(result.unwrap_err().to_string(), "Map relationship changed");
}

#[test]
fn map_reply_limit_counts_escaped_bytes() {
    assert!(reply("x".repeat(crate::MAX_REPLY - 2)).is_ok());
    assert!(reply("\n".repeat(crate::MAX_REPLY / 2)).is_err());
}
