use serde::Serialize;
use std::collections::HashMap;
use toml_edit::DocumentMut;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum CommandLineAction {
    Save,
    SaveAndNextEntry,
    Revert,
    RevertAndPreviousEntry,
    DeleteEntry,
    ArchiveEntry,
    Print,
    Keybindings,
    ToggleFilter,
    NextBuffer,
    PreviousBuffer,
    CloseBuffer,
    JumpToRow { id: String },
}

/// The commands the GUI command line knows; default aliases come from `default_config.toml`.
const COMMANDS: [(&str, CommandLineAction); 12] = [
    ("save", CommandLineAction::Save),
    ("save_and_next_entry", CommandLineAction::SaveAndNextEntry),
    ("revert", CommandLineAction::Revert),
    (
        "revert_and_previous_entry",
        CommandLineAction::RevertAndPreviousEntry,
    ),
    ("delete_entry", CommandLineAction::DeleteEntry),
    ("archive_entry", CommandLineAction::ArchiveEntry),
    ("print", CommandLineAction::Print),
    ("keybindings", CommandLineAction::Keybindings),
    ("toggle_filter", CommandLineAction::ToggleFilter),
    ("next_buffer", CommandLineAction::NextBuffer),
    ("previous_buffer", CommandLineAction::PreviousBuffer),
    ("close_buffer", CommandLineAction::CloseBuffer),
];

/// Old `[commands]` keys whose command now has another name.
const RENAMED: [(&str, &str); 1] = [("delete", "delete_entry")];

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CommandIssueKind {
    NotATable,
    UnknownCommand,
    ExpectedArray,
    ExpectedString,
    EmptyAlias,
}

/// A `[commands]` line the GUI ignored.
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct CommandIssue {
    pub key: Option<String>,
    pub value: String,
    pub kind: CommandIssueKind,
    pub rename_to: Option<&'static str>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct CommandEntry {
    pub name: &'static str,
    pub action: CommandLineAction,
    pub aliases: Vec<String>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct CommandsReport {
    pub commands: Vec<CommandEntry>,
    pub issues: Vec<CommandIssue>,
}

fn apply_commands(
    commands: &mut [CommandEntry],
    doc: &DocumentMut,
    issues: &mut Vec<CommandIssue>,
) {
    let Some(section) = doc.get("commands") else {
        return;
    };
    let Some(section) = section.as_table_like() else {
        issues.push(CommandIssue {
            key: None,
            value: section.to_string().trim().to_string(),
            kind: CommandIssueKind::NotATable,
            rename_to: None,
        });
        return;
    };
    for (key, value) in section.iter() {
        let issue = |kind| CommandIssue {
            key: Some(key.to_string()),
            value: value.to_string().trim().to_string(),
            kind,
            rename_to: None,
        };
        let Some(entry) = commands.iter_mut().find(|entry| entry.name == key) else {
            issues.push(CommandIssue {
                rename_to: RENAMED
                    .iter()
                    .find(|(old, _)| *old == key)
                    .map(|(_, new)| *new),
                ..issue(CommandIssueKind::UnknownCommand)
            });
            continue;
        };
        let Some(values) = value.as_array() else {
            issues.push(issue(CommandIssueKind::ExpectedArray));
            continue;
        };
        let mut chosen = Vec::new();
        for value in values {
            let kind = match value.as_str() {
                None => CommandIssueKind::ExpectedString,
                Some(alias) if alias.trim().is_empty() => CommandIssueKind::EmptyAlias,
                Some(alias) => {
                    if !chosen.iter().any(|known| known == alias) {
                        chosen.push(alias.to_string());
                    }
                    continue;
                }
            };
            issues.push(issue(kind));
        }
        if values.is_empty() || !chosen.is_empty() {
            entry.aliases = chosen;
        }
    }
}

/// Builds the command list from `default_config.toml`, then layers the user's `[commands]`.
/// Bad lines are reported and skipped; they never disable the rest.
pub(super) fn commands_report(doc: &DocumentMut) -> CommandsReport {
    let mut commands: Vec<CommandEntry> = COMMANDS
        .iter()
        .map(|(name, action)| CommandEntry {
            name: *name,
            action: action.clone(),
            aliases: Vec::new(),
        })
        .collect();
    let defaults: DocumentMut = super::settings::DEFAULT_CONFIG
        .parse()
        .expect("valid bundled default config.toml");
    let mut default_issues = Vec::new();
    apply_commands(&mut commands, &defaults, &mut default_issues);
    debug_assert!(default_issues.is_empty(), "bundled default [commands] issues: {default_issues:?}");
    let mut issues = Vec::new();
    apply_commands(&mut commands, doc, &mut issues);
    CommandsReport { commands, issues }
}

pub(super) struct CommandLineRegistry {
    aliases: HashMap<String, CommandLineAction>,
}

impl CommandLineRegistry {
    pub(super) fn from_document(doc: &DocumentMut) -> Self {
        let mut aliases = HashMap::new();
        for entry in commands_report(doc).commands {
            aliases.insert(entry.name.to_string(), entry.action.clone());
            for alias in entry.aliases {
                aliases.insert(alias, entry.action.clone());
            }
        }
        Self { aliases }
    }

    fn resolve(&self, input: &str) -> Option<CommandLineAction> {
        let input = input.trim();
        if let Some(action) = self.aliases.get(input) {
            return Some(action.clone());
        }
        let digits = input.strip_prefix(':').unwrap_or(input);
        if digits.is_empty() || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
            return None;
        }
        let id = digits.parse::<i64>().ok()?;
        (id > 0).then(|| CommandLineAction::JumpToRow { id: id.to_string() })
    }
}

#[tauri::command]
pub fn resolve_command_line(input: String) -> Result<Option<CommandLineAction>, String> {
    let (doc, ..) = super::settings::load_document()?;
    Ok(CommandLineRegistry::from_document(&doc).resolve(&input))
}

#[cfg(test)]
mod tests {
    use super::{
        CommandIssue, CommandIssueKind, CommandLineAction, CommandLineRegistry, commands_report,
    };

    fn registry(config: &str) -> CommandLineRegistry {
        CommandLineRegistry::from_document(&config.parse().unwrap())
    }

    #[test]
    fn defaults_resolve() {
        let registry = registry("");
        for (input, expected) in [
            ("w", CommandLineAction::Save),
            ("write", CommandLineAction::Save),
            ("save", CommandLineAction::Save),
            ("save_and_next_entry", CommandLineAction::SaveAndNextEntry),
            ("r", CommandLineAction::Revert),
            ("revert", CommandLineAction::Revert),
            (
                "revert_and_previous_entry",
                CommandLineAction::RevertAndPreviousEntry,
            ),
            ("delete", CommandLineAction::DeleteEntry),
            ("delete_entry", CommandLineAction::DeleteEntry),
            ("archive", CommandLineAction::ArchiveEntry),
            ("archive_entry", CommandLineAction::ArchiveEntry),
            ("print", CommandLineAction::Print),
            ("keybindings", CommandLineAction::Keybindings),
            ("filter", CommandLineAction::ToggleFilter),
            ("toggle_filter", CommandLineAction::ToggleFilter),
            ("bn", CommandLineAction::NextBuffer),
            ("bnext", CommandLineAction::NextBuffer),
            ("buffer-next", CommandLineAction::NextBuffer),
            ("next_buffer", CommandLineAction::NextBuffer),
            ("bp", CommandLineAction::PreviousBuffer),
            ("bprev", CommandLineAction::PreviousBuffer),
            ("buffer-previous", CommandLineAction::PreviousBuffer),
            ("previous_buffer", CommandLineAction::PreviousBuffer),
            ("bc", CommandLineAction::CloseBuffer),
            ("bclose", CommandLineAction::CloseBuffer),
            ("buffer-close", CommandLineAction::CloseBuffer),
            ("close_buffer", CommandLineAction::CloseBuffer),
        ] {
            assert_eq!(registry.resolve(input), Some(expected), "{input}");
        }
        assert_eq!(registry.resolve("  w  "), Some(CommandLineAction::Save));
        assert_eq!(registry.resolve("W"), None);
    }

    #[test]
    fn user_alias_overrides_defaults_and_precedes_row_jump() {
        let registry = registry("[commands]\nsave = ['persist', '123']\nclose_buffer = []");
        for input in ["persist", "save", "123"] {
            assert_eq!(registry.resolve(input), Some(CommandLineAction::Save));
        }
        assert_eq!(registry.resolve("w"), None);
        assert_eq!(registry.resolve("write"), None);
        assert_eq!(registry.resolve("bc"), None);
        assert_eq!(registry.resolve("close_buffer"), Some(CommandLineAction::CloseBuffer));
    }

    #[test]
    fn bad_lines_are_reported_and_the_rest_still_works() {
        let doc = "[commands]\nquit = ['q']\ndelete = ['delete']\nprint = 'p'\nsave = [1, '', '  ', 'persist']"
            .parse()
            .unwrap();
        let report = commands_report(&doc);
        let issue = |key: &str, value: &str, kind, rename_to| CommandIssue {
            key: Some(key.to_string()),
            value: value.to_string(),
            kind,
            rename_to,
        };
        assert_eq!(
            report.issues,
            vec![
                issue("quit", "['q']", CommandIssueKind::UnknownCommand, None),
                issue(
                    "delete",
                    "['delete']",
                    CommandIssueKind::UnknownCommand,
                    Some("delete_entry")
                ),
                issue("print", "'p'", CommandIssueKind::ExpectedArray, None),
                issue(
                    "save",
                    "[1, '', '  ', 'persist']",
                    CommandIssueKind::ExpectedString,
                    None
                ),
                issue(
                    "save",
                    "[1, '', '  ', 'persist']",
                    CommandIssueKind::EmptyAlias,
                    None
                ),
                issue(
                    "save",
                    "[1, '', '  ', 'persist']",
                    CommandIssueKind::EmptyAlias,
                    None
                ),
            ]
        );
        let registry = CommandLineRegistry::from_document(&doc);
        assert_eq!(registry.resolve("persist"), Some(CommandLineAction::Save));
        assert_eq!(registry.resolve("w"), None);
        assert_eq!(registry.resolve("print"), Some(CommandLineAction::Print));
        assert_eq!(registry.resolve("q"), None);
    }

    #[test]
    fn commands_that_are_not_a_table_are_reported() {
        let report = commands_report(&"commands = []".parse().unwrap());
        assert_eq!(report.issues[0].kind, CommandIssueKind::NotATable);
        assert_eq!(report.commands[0].aliases, vec!["w", "write"]);
    }

    #[test]
    fn report_lists_each_alias_once() {
        let report = commands_report(&"[commands]\nsave = ['w', 'persist', 'w']".parse().unwrap());
        assert_eq!(report.commands[0].aliases, vec!["w", "persist"]);
    }

    #[test]
    fn positive_ascii_row_ids_resolve_to_decimal_strings() {
        let registry = registry("");
        for input in ["123", ":123", "  :00123  "] {
            assert_eq!(
                registry.resolve(input),
                Some(CommandLineAction::JumpToRow { id: "123".into() })
            );
        }
        assert_eq!(
            registry.resolve("9223372036854775807"),
            Some(CommandLineAction::JumpToRow {
                id: i64::MAX.to_string()
            })
        );
        for input in [
            "12a",
            "0",
            "-1",
            "",
            ":",
            ":0",
            "+1",
            "１２３",
            "9223372036854775808",
            ": 123",
        ] {
            assert_eq!(registry.resolve(input), None, "{input}");
        }
    }

    #[test]
    fn bundled_default_config_has_no_issues() {
        let doc = super::super::settings::DEFAULT_CONFIG.parse().unwrap();
        assert_eq!(commands_report(&doc).issues, vec![]);
    }

    #[test]
    fn action_serialization_is_tagged() {
        assert_eq!(
            serde_json::to_value(CommandLineAction::Save).unwrap(),
            serde_json::json!({ "kind": "save" })
        );
        assert_eq!(
            serde_json::to_value(CommandLineAction::JumpToRow { id: "123".into() }).unwrap(),
            serde_json::json!({ "kind": "jump_to_row", "id": "123" })
        );
    }
}
