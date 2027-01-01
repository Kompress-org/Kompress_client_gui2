//! Reads the table connections of a blueprint file and nothing else in it. Its tables,
//! settings and documents are neither checked nor returned, so one of them that this
//! version refuses does not stand in the way.

use std::collections::HashSet;
use std::io::ErrorKind;

use common::blueprint::{self, ParseError};
use common::proto::kompress::connect_tables::Connection;
use serde::Deserialize;
use serde_json::json;

use super::{parse_error, sibling_connections_path, translated};

const CONNECTIONS_FORMAT: &str = "kompress-table-connections";
const CONNECTIONS_VERSION: u32 = 1;

#[derive(Deserialize)]
struct Header {
    format: String,
    version: u32,
}

/// A connections file has them at the top, a profile among its settings.
#[derive(Default, Deserialize)]
struct Connections {
    #[serde(default)]
    table_connections: Vec<Connection>,
}

#[derive(Deserialize)]
struct Profile {
    #[serde(default)]
    modules: Vec<String>,
    #[serde(default)]
    profile: Connections,
}

/// The connections in the blueprint at `path`. A profile without its own takes the
/// matching connections file next to it, as importing the whole profile does.
#[tauri::command]
pub fn read_blueprint_connections(path: String) -> Result<Vec<Connection>, String> {
    let json = std::fs::read_to_string(&path).map_err(read_error)?;
    let header = header(&json)?;
    let found = if header.format == CONNECTIONS_FORMAT {
        connections_file(&json)?
    } else if header.format == blueprint::FORMAT {
        // An older profile holds its connections in the same shape.
        check_version(header.version, blueprint::VERSION)?;
        let file: Profile = read(&json)?;
        let own = file.profile.table_connections;
        if own.is_empty() && file.modules.iter().any(|module| module == "connect_tables") {
            beside(&path)?
        } else {
            own
        }
    } else {
        return Err(not_a_blueprint());
    };
    check(found)
}

fn read_error(error: std::io::Error) -> String {
    match error.kind() {
        ErrorKind::InvalidData => not_a_blueprint(),
        _ => crate::commands::command_error(error),
    }
}

fn not_a_blueprint() -> String {
    translated("connect-import-invalid", json!({}))
}

fn header(json: &str) -> Result<Header, String> {
    if json.len() > blueprint::MAX_SIZE {
        return Err(parse_error(ParseError::TooLarge));
    }
    serde_json::from_str(json).map_err(|error| {
        // Valid JSON that names no format is some other file.
        if error.is_data() { not_a_blueprint() } else { unreadable(error) }
    })
}

fn read<'a, T: Deserialize<'a>>(json: &'a str) -> Result<T, String> {
    serde_json::from_str(json).map_err(unreadable)
}

fn unreadable(error: serde_json::Error) -> String {
    translated("connect-import-unreadable", json!({ "line": error.line().to_string() }))
}

fn check_version(version: u32, newest: u32) -> Result<(), String> {
    if version == 0 || version > newest {
        return Err(translated(
            "blueprint-unsupported-version",
            json!({ "version": version, "supported": newest }),
        ));
    }
    Ok(())
}

fn connections_file(json: &str) -> Result<Vec<Connection>, String> {
    let header = header(json)?;
    if header.format != CONNECTIONS_FORMAT {
        return Err(not_a_blueprint());
    }
    check_version(header.version, CONNECTIONS_VERSION)?;
    Ok(read::<Connections>(json)?.table_connections)
}

fn beside(path: &str) -> Result<Vec<Connection>, String> {
    let Some(sibling) = sibling_connections_path(path) else {
        return Ok(Vec::new());
    };
    match std::fs::read_to_string(sibling) {
        Ok(json) => connections_file(&json),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(Vec::new()),
        Err(error) => Err(read_error(error)),
    }
}

/// Every connection can be told apart and has something to write, as the server asks of a blueprint.
fn check(found: Vec<Connection>) -> Result<Vec<Connection>, String> {
    if found.is_empty() {
        return Err(translated("connect-import-none", json!({})));
    }
    let mut names = HashSet::new();
    for (index, connection) in found.iter().enumerate() {
        let name = connection.name.trim();
        if name.is_empty() || connection.groups.is_empty() || !names.insert(name.to_lowercase()) {
            let name = if name.is_empty() { format!("#{}", index + 1) } else { name.to_owned() };
            return Err(translated("connect-import-incomplete", json!({ "name": name })));
        }
    }
    Ok(found)
}

#[cfg(test)]
mod tests {
    use super::super::tests::Folder;
    use super::*;
    use serde_json::Value;

    fn connection(name: &str) -> Value {
        json!({ "name": name, "source": { "name": "Orders" }, "groups": [{ "key": "goods", "main": "issue" }] })
    }

    fn connections_json(connections: Value) -> String {
        json!({
            "format": CONNECTIONS_FORMAT, "version": CONNECTIONS_VERSION, "table_connections": connections,
        }).to_string()
    }

    fn names(path: String) -> Vec<String> {
        read_blueprint_connections(path).unwrap().into_iter().map(|connection| connection.name).collect()
    }

    fn refused(contents: &str) -> String {
        let folder = Folder::new();
        read_blueprint_connections(folder.write("file.json", contents)).unwrap_err()
    }

    #[test]
    fn only_the_connections_of_a_profile_are_read() {
        let folder = Folder::new();
        let contents = json!({
            "format": blueprint::FORMAT, "version": blueprint::VERSION,
            "profile": { "table_connections": [connection("Issue")], "unknown_setting": { "a": 1 } },
            "tables": [{ "name": "Broken", "columns": "not a list" }],
        }).to_string();
        let path = folder.write("sales.json", &contents);
        let found = read_blueprint_connections(path.clone()).unwrap();
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].source.as_ref().unwrap().name, "Orders");
        assert_eq!(found[0].groups[0].key, "goods");
        assert_eq!(std::fs::read_to_string(path).unwrap(), contents);
    }

    #[test]
    fn a_connections_file_is_read_alone_or_next_to_its_profile() {
        let folder = Folder::new();
        let profile = folder.write("sales.kompress-profile.json", &json!({
            "format": blueprint::FORMAT, "version": blueprint::VERSION - 1,
            "modules": ["connect_tables"], "profile": {},
        }).to_string());
        assert_eq!(
            read_blueprint_connections(profile.clone()).unwrap_err(),
            translated("connect-import-none", json!({})),
        );
        let beside = folder.write(
            "sales.kompress-connections.json",
            &connections_json(json!([connection("Issue"), connection("Receipt")])),
        );
        assert_eq!(names(beside), ["Issue", "Receipt"]);
        assert_eq!(names(profile), ["Issue", "Receipt"]);
    }

    #[test]
    fn files_without_usable_connections_say_why() {
        assert_eq!(refused("{\n\"format\":"), translated("connect-import-unreadable", json!({ "line": "2" })));
        for other in [r#"{"format": "other", "version": 1}"#, r#"{"name": "sales"}"#, "[1, 2]"] {
            assert_eq!(refused(other), translated("connect-import-invalid", json!({})));
        }
        assert_eq!(refused(&connections_json(json!([]))), translated("connect-import-none", json!({})));
        assert_eq!(
            refused(&json!({ "format": CONNECTIONS_FORMAT, "version": 2 }).to_string()),
            translated("blueprint-unsupported-version", json!({ "version": 2, "supported": 1 })),
        );
        for (connections, name) in [
            (json!([connection("Issue"), connection("ISSUE")]), "ISSUE"),
            (json!([{ "name": "Empty", "groups": [] }]), "Empty"),
            (json!([connection("Issue"), connection(" ")]), "#2"),
        ] {
            assert_eq!(
                refused(&connections_json(connections)),
                translated("connect-import-incomplete", json!({ "name": name })),
            );
        }
    }
}
