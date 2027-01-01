//! Reads the table connections of a blueprint file. Whatever else it holds is neither
//! checked nor returned.

use std::path::Path;

use common::blueprint::{self, ParseError};
use common::proto::kompress::connect_tables::Connection;
use serde::Deserialize;

use super::{parse_error, sibling_connections_path, translated};

#[derive(Default, Deserialize)]
#[serde(default)]
struct File {
    format: String,
    version: u32,
    /// Filled in a connections file.
    table_connections: Vec<Connection>,
    /// Filled in a profile blueprint.
    profile: Profile,
}

#[derive(Default, Deserialize)]
#[serde(default)]
struct Profile {
    table_connections: Vec<Connection>,
}

/// The connections in the blueprint at `path`. A profile without any takes the
/// connections file next to it, as importing the whole profile does.
#[tauri::command]
pub fn read_blueprint_connections(path: String) -> Result<Vec<Connection>, String> {
    let mut found = read(&path)?;
    if found.is_empty()
        && let Some(sibling) = sibling_connections_path(&path)
        && Path::new(&sibling).exists()
    {
        found = read(&sibling)?;
    }
    if found.is_empty() {
        return Err(translated("connect-import-none", serde_json::json!({})));
    }
    Ok(found)
}

fn read(path: &str) -> Result<Vec<Connection>, String> {
    let json = std::fs::read_to_string(path).map_err(crate::commands::command_error)?;
    let file: File = serde_json::from_str(&json)
        .map_err(|error| parse_error(ParseError::Invalid(error.to_string())))?;
    match (file.format.as_str(), file.version) {
        (blueprint::FORMAT, blueprint::VERSION) => Ok(file.profile.table_connections),
        ("kompress-table-connections", 1) => Ok(file.table_connections),
        _ => Err(parse_error(ParseError::Unsupported { format: file.format, version: file.version })),
    }
}

#[cfg(test)]
mod tests {
    use super::super::tests::Folder;
    use super::*;
    use serde_json::{Value, json};

    fn connections_file(names: &[&str]) -> String {
        let connections: Vec<Value> = names.iter()
            .map(|name| json!({ "name": name, "source": { "name": "Orders" }, "groups": [] })).collect();
        json!({ "format": "kompress-table-connections", "version": 1, "table_connections": connections }).to_string()
    }

    fn names(path: String) -> Result<Vec<String>, String> {
        read_blueprint_connections(path).map(|found| found.into_iter().map(|connection| connection.name).collect())
    }

    #[test]
    fn only_the_connections_of_a_profile_are_read() {
        let folder = Folder::new();
        let contents = json!({
            "format": blueprint::FORMAT, "version": blueprint::VERSION,
            "profile": { "table_connections": [{ "name": "Issue" }], "unknown_setting": { "a": 1 } },
            "tables": [{ "name": "Broken", "columns": "not a list" }],
        }).to_string();
        let path = folder.write("sales.json", &contents);
        assert_eq!(names(path.clone()).unwrap(), ["Issue"]);
        assert_eq!(std::fs::read_to_string(path).unwrap(), contents);
    }

    #[test]
    fn a_connections_file_is_read_alone_or_next_to_its_profile() {
        let folder = Folder::new();
        let profile = json!({ "format": blueprint::FORMAT, "version": blueprint::VERSION, "profile": {} }).to_string();
        let profile = folder.write("sales.kompress-profile.json", &profile);
        assert_eq!(names(profile.clone()), Err(translated("connect-import-none", json!({}))));
        let connections = folder.write("sales.kompress-connections.json", &connections_file(&["Issue", "Receipt"]));
        assert_eq!(names(connections).unwrap(), ["Issue", "Receipt"]);
        assert_eq!(names(profile).unwrap(), ["Issue", "Receipt"]);
    }

    #[test]
    fn files_without_usable_connections_say_why() {
        let folder = Folder::new();
        let newer = blueprint::VERSION + 1;
        for (contents, key, args) in [
            ("{".to_owned(), "blueprint-invalid-draft", json!({})),
            (r#"{"name": "sales"}"#.to_owned(), "blueprint-invalid-draft", json!({})),
            (connections_file(&[]), "connect-import-none", json!({})),
            (
                json!({ "format": blueprint::FORMAT, "version": newer }).to_string(),
                "blueprint-unsupported-version", json!({ "version": newer, "supported": blueprint::VERSION }),
            ),
        ] {
            assert_eq!(names(folder.write("file.json", &contents)), Err(translated(key, args)));
        }
    }
}
