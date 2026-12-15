use common::text_template::{self, TagKind};
use serde_json::{Map, Value};
use std::collections::{HashMap, HashSet};

#[derive(serde::Deserialize)]
pub struct OutlineTable {
    pub name: String,
    pub columns: Vec<String>,
}

#[derive(serde::Serialize)]
pub struct TemplateOutline {
    pub tags: Vec<OutlineTag>,
    pub fields: Vec<String>,
    pub problem: Option<OutlineProblem>,
}

#[derive(serde::Serialize)]
pub struct OutlineTag {
    pub from: usize,
    pub to: usize,
    pub kind: OutlineTagKind,
    pub path: String,
    pub relative: String,
    pub link: Option<OutlineLink>,
}

#[derive(serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum OutlineTagKind {
    Field,
    Open,
    Close,
}

#[derive(serde::Serialize)]
pub struct OutlineLink {
    pub table: String,
    pub column: String,
}

#[derive(serde::Serialize)]
pub struct OutlineProblem {
    pub from: usize,
    pub to: usize,
    pub message: String,
}

#[derive(serde::Serialize)]
pub struct PreviewSegment {
    pub text: String,
    pub field: Option<PreviewField>,
}

#[derive(serde::Serialize)]
pub struct PreviewField {
    pub path: String,
    pub from: usize,
    pub to: usize,
    pub missing: bool,
}

fn utf16_offset(source: &str, byte_offset: usize) -> usize {
    source[..byte_offset].encode_utf16().count()
}

#[tauri::command]
pub fn text_template_outline(source: String, tables: Vec<OutlineTable>) -> TemplateOutline {
    let outline = text_template::outline(&source);
    TemplateOutline {
        tags: outline
            .tags
            .into_iter()
            .map(|tag| {
                let link = if tag.kind == TagKind::Field {
                    common::typst_contract::path_segments(&tag.relative).ok().and_then(|parts| {
                        let [table_name, column_name] = parts.as_slice() else { return None };
                        tables
                            .iter()
                            .any(|table| &table.name == table_name && table.columns.contains(column_name))
                            .then(|| OutlineLink {
                                table: table_name.clone(),
                                column: column_name.clone(),
                            })
                    })
                } else {
                    None
                };
                OutlineTag {
                    from: utf16_offset(&source, tag.offset),
                    to: utf16_offset(&source, tag.offset + tag.len),
                    kind: match tag.kind {
                        TagKind::Field => OutlineTagKind::Field,
                        TagKind::Open => OutlineTagKind::Open,
                        TagKind::Close => OutlineTagKind::Close,
                    },
                    path: tag.path,
                    relative: tag.relative,
                    link,
                }
            })
            .collect(),
        fields: outline.fields,
        problem: outline.problem.map(|problem| OutlineProblem {
            from: utf16_offset(&source, problem.offset),
            to: utf16_offset(&source, problem.offset + problem.len),
            message: problem.error.to_string(),
        }),
    }
}

#[tauri::command]
pub fn text_template_preview(
    source: String,
    data_json: String,
) -> Result<Vec<PreviewSegment>, String> {
    let data: Value = serde_json::from_str(&data_json)
        .map_err(|e| format!("Invoice data is not valid JSON: {e}"))?;
    let segments =
        text_template::preview(&source, &data).map_err(crate::commands::command_error)?;
    Ok(segments
        .into_iter()
        .map(|segment| PreviewSegment {
            text: segment.text,
            field: segment.field.map(|field| PreviewField {
                path: field.path,
                from: utf16_offset(&source, field.offset),
                to: utf16_offset(&source, field.offset + field.len),
                missing: field.missing,
            }),
        })
        .collect())
}

#[tauri::command]
pub fn text_template_sample(
    source: String,
    list_rows: HashMap<String, u32>,
    linked_rows: HashMap<String, Map<String, Value>>,
) -> Result<String, String> {
    serde_json::to_string_pretty(&build_sample(&source, &list_rows, &linked_rows))
        .map_err(crate::commands::command_error)
}

fn build_sample(
    source: &str,
    list_rows: &HashMap<String, u32>,
    linked_rows: &HashMap<String, Map<String, Value>>,
) -> Value {
    let outline = text_template::outline(source);
    let fields = if outline.problem.is_some() {
        let mut seen = HashSet::new();
        outline
            .tags
            .into_iter()
            .filter(|tag| tag.kind == TagKind::Field && seen.insert(tag.path.clone()))
            .map(|tag| tag.path)
            .collect()
    } else {
        outline.fields
    };
    let mut data = Value::Object(Map::new());
    for path in fields {
        let Ok(parts) = common::typst_contract::path_segments(&path) else { continue };
        let tail_start = parts
            .iter()
            .rposition(|part| part.ends_with("[]"))
            .map_or(0, |index| index + 1);
        let linked = match &parts[tail_start..] {
            [table, column] => linked_rows.get(table).and_then(|row| row.get(column)),
            [_, _, .., column] => linked_rows.get(&path).and_then(|row| row.get(column)),
            _ => None,
        }.map(|value| match value {
            Value::String(text) => text.clone(),
            Value::Null => String::new(),
            value => value.to_string(),
        });
        insert_sample(&mut data, &parts, list_rows, "", None, linked.as_deref());
    }
    data
}

fn insert_sample(
    data: &mut Value,
    parts: &[String],
    list_rows: &HashMap<String, u32>,
    parent: &str,
    item: Option<u32>,
    linked: Option<&str>,
) {
    if !data.is_object() {
        *data = Value::Object(Map::new());
    }
    let path = if parent.is_empty() {
        parts[0].to_string()
    } else {
        format!("{parent}.{}", parts[0])
    };
    let object = data.as_object_mut().unwrap();
    if let Some(name) = parts[0].strip_suffix("[]") {
        let value = object.entry(name).or_insert(Value::Null);
        // A name used as a field and as a list keeps the list.
        if !value.is_array() {
            *value = Value::Array(
                (0..list_rows.get(&path).copied().unwrap_or(2))
                    .map(|_| Value::Object(Map::new()))
                    .collect(),
            );
        }
        let Value::Array(rows) = value else {
            unreachable!("the list was just created")
        };
        for (index, row) in rows.iter_mut().enumerate() {
            insert_sample(
                row,
                &parts[1..],
                list_rows,
                &path,
                Some(index as u32 + 1),
                linked,
            );
        }
    } else if parts.len() == 1 {
        let text = linked.map(str::to_owned).unwrap_or_else(|| match item {
            Some(index) => format!("{} {index}", parts[0]),
            None => parts[0].clone(),
        });
        object.insert(parts[0].clone(), Value::String(text));
    } else {
        let child = object
            .entry(parts[0].as_str())
            .or_insert_with(|| Value::Object(Map::new()));
        insert_sample(child, &parts[1..], list_rows, &path, item, linked);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn utf16_offsets_cover_tags_preview_and_problems() {
        for (prefix, start) in [("Čaj ", 4), ("😀 ", 3)] {
            let source = format!("{prefix}{{{{x}}}}");
            let outline = text_template_outline(source.clone(), vec![]);
            assert_eq!(
                (outline.tags[0].from, outline.tags[0].to),
                (start, start + 5)
            );
            let segments = text_template_preview(source, "{}".into()).unwrap();
            let field = segments.last().unwrap().field.as_ref().unwrap();
            assert_eq!(
                (field.from, field.to, field.missing),
                (start, start + 5, true)
            );
            let problem = text_template_outline(format!("{prefix}{{{{x"), vec![])
                .problem
                .unwrap();
            assert_eq!((problem.from, problem.to), (start, start + 3));
            assert!(!problem.message.is_empty());
        }
    }

    #[test]
    fn links_require_exactly_two_parts_and_a_known_column() {
        let outline = text_template_outline(
            "{{adresar.Nazov}} {{adresar.unknown}} {{adresar.Nazov.extra}} {{Adresar.Nazov}} {{#adresar.Nazov}}{{adresar.Nazov}}{{/adresar.Nazov}}".into(),
            vec![OutlineTable { name: "adresar".into(), columns: vec!["Nazov".into()] }],
        );
        let link = outline.tags[0].link.as_ref().unwrap();
        assert_eq!((&*link.table, &*link.column), ("adresar", "Nazov"));
        for index in [1, 2, 3, 4, 6] {
            assert!(outline.tags[index].link.is_none());
        }
        assert!(outline.tags[5].link.is_some());
    }

    #[test]
    fn sample_merges_fields_and_uses_linked_values() {
        let source = "{{cislo}} {{adresar.Nazov}} {{#polozky}}{{nazov}}{{/polozky}}";
        let linked = HashMap::from([(
            "adresar".into(),
            json!({"Nazov": "Firma s.r.o."})
                .as_object()
                .unwrap()
                .clone(),
        )]);
        let result = text_template_sample(source.into(), HashMap::new(), linked).unwrap();
        assert_eq!(
            serde_json::from_str::<Value>(&result).unwrap(),
            json!({
                "cislo": "cislo", "adresar": {"Nazov": "Firma s.r.o."},
                "polozky": [{"nazov": "nazov 1"}, {"nazov": "nazov 2"}]
            })
        );
    }

    #[test]
    fn sample_keeps_a_list_whose_name_is_also_a_field() {
        assert_eq!(
            build_sample(
                "{{rows}}{{#rows}}{{name}}{{/rows}}",
                &HashMap::from([("rows[]".into(), 1)]),
                &HashMap::new(),
            ),
            json!({"rows": [{"name": "name 1"}]})
        );
    }

    #[test]
    fn sample_allows_empty_lists() {
        assert_eq!(
            build_sample(
                "{{#rows}}{{name}}{{/rows}}",
                &HashMap::from([("rows[]".into(), 0)]),
                &HashMap::new(),
            ),
            json!({"rows": []})
        );
    }

    #[test]
    fn sample_nests_lists_and_merges_shared_prefixes() {
        let sample = build_sample(
            "{{#rows}}{{name}}{{detail.code}}{{#children}}{{name}}{{other}}{{/children}}{{/rows}}",
            &HashMap::new(),
            &HashMap::new(),
        );
        for (index, row) in sample["rows"].as_array().unwrap().iter().enumerate() {
            assert_eq!(row["name"], format!("name {}", index + 1));
            assert_eq!(row["detail"]["code"], format!("code {}", index + 1));
            assert_eq!(
                row["children"],
                json!([
                    {"name": "name 1", "other": "other 1"},
                    {"name": "name 2", "other": "other 2"}
                ])
            );
        }
    }

    #[test]
    fn sample_uses_separate_counts_for_lists_and_nested_lists() {
        let sample = build_sample(
            "{{#rows}}{{name}}{{#children}}{{x}}{{/children}}{{/rows}}{{#other}}{{x}}{{/other}}",
            &HashMap::from([
                ("rows[]".into(), 1),
                ("other[]".into(), 3),
                ("rows[].children[]".into(), 4),
            ]),
            &HashMap::new(),
        );
        assert_eq!(sample["rows"].as_array().unwrap().len(), 1);
        assert_eq!(sample["other"].as_array().unwrap().len(), 3);
        assert_eq!(sample["rows"][0]["children"].as_array().unwrap().len(), 4);
    }

    #[test]
    fn sample_uses_fields_read_before_a_problem() {
        assert_eq!(
            build_sample(
                "{{cislo}} {{cislo}} {{#rows}}{{name}} {{",
                &HashMap::from([("rows[]".into(), 1)]),
                &HashMap::new()
            ),
            json!({
                "cislo": "cislo", "rows": [{"name": "name 1"}]
            })
        );
    }

    #[test]
    fn linked_scalars_are_strings_and_list_scope_is_not_a_link() {
        let linked = HashMap::from([
            (
                "table".into(),
                json!({"number": 12, "flag": true, "empty": null})
                    .as_object()
                    .unwrap()
                    .clone(),
            ),
            (
                "rows[]".into(),
                json!({"name": "wrong"}).as_object().unwrap().clone(),
            ),
        ]);
        assert_eq!(
            build_sample(
                "{{table.number}}{{table.flag}}{{table.empty}}{{#rows}}{{name}}{{table.number}}{{/rows}}",
                &HashMap::from([("rows[]".into(), 1)]),
                &linked
            ),
            json!({
                "table": {"number": "12", "flag": "true", "empty": ""},
                "rows": [{"name": "name 1", "table": {"number": "12"}}]
            })
        );
    }

    #[test]
    fn linked_sample_rows_are_selected_by_field_inside_collections() {
        let rows = HashMap::from([(
            r#"items[].Orders.Buyer."C.Name""#.into(),
            json!({"C.Name": "Lisa"}).as_object().unwrap().clone(),
        )]);
        let sample = build_sample(
            r#"{{#items}}{{ Orders.Buyer."C.Name" }}{{/items}}"#,
            &HashMap::from([("items[]".into(), 1)]),
            &rows,
        );
        assert_eq!(sample, json!({"items": [{"Orders": {"Buyer": {"C.Name": "Lisa"}}}]}));
    }

    #[test]
    fn dotted_and_spaced_column_names_link_and_populate_samples() {
        let source = r#"{{ adresar."tel." }} {{ Zakazka."C.Faktury" }} {{ #polozky }}{{ Tovar.DPH % }}{{ /polozky }}"#;
        let outline = text_template_outline(
            source.into(),
            vec![
                OutlineTable { name: "adresar".into(), columns: vec!["tel.".into()] },
                OutlineTable { name: "Zakazka".into(), columns: vec!["C.Faktury".into()] },
                OutlineTable { name: "Tovar".into(), columns: vec!["DPH %".into()] },
            ],
        );
        assert!(outline.problem.is_none());
        assert_eq!(
            outline
                .tags
                .iter()
                .filter_map(|tag| tag.link.as_ref().map(|link| (link.table.as_str(), link.column.as_str())))
                .collect::<Vec<_>>(),
            [("adresar", "tel."), ("Zakazka", "C.Faktury"), ("Tovar", "DPH %")]
        );
        let linked = HashMap::from([
            ("adresar".into(), json!({"tel.": "+421 900"}).as_object().unwrap().clone()),
            ("Zakazka".into(), json!({"C.Faktury": "1508"}).as_object().unwrap().clone()),
            ("Tovar".into(), json!({"DPH %": "23"}).as_object().unwrap().clone()),
        ]);
        assert_eq!(
            build_sample(source, &HashMap::from([("polozky[]".into(), 1)]), &linked),
            json!({
                "adresar": {"tel.": "+421 900"},
                "Zakazka": {"C.Faktury": "1508"},
                "polozky": [{"Tovar": {"DPH %": "23"}}]
            })
        );
    }
}
