use std::collections::{HashMap, hash_map::Entry};
use std::sync::Mutex;

use common::field_type::FieldType;
use kompress_app::field_behaviour::phone_number_field_index;
use kompress_app::gui_keymap::{Step, stroke_from_step};
use serde::{Deserialize, Serialize};
use tui_canvas::canvas::state::SelectionState;
use tui_canvas::{
    ActionResult, AppMode, BuiltinCanvasKeybindingPreset, CanvasAction, CanvasKeybindingProfile,
    CursorColumnPlacement, DataProvider, FieldVisibility,
    FieldVisibilityContext, PhoneNumberCountry, PhoneNumberField, PhoneNumberFieldGroup,
};
use tui_canvas::TextFormState;
use tui_canvas::integration::focus_handoff::{HostKeyEventOutcome, handle_key_stroke_for_host};
use tui_pages::Key;

use super::command_error;
use crate::state::lock_state;

#[derive(Default)]
pub struct RecordForms(Mutex<RecordFormState>);

#[derive(Default)]
struct RecordFormState {
    entries: HashMap<u64, RecordFormEntry>,
    profile: Option<CanvasKeybindingProfile>,
}

struct RecordFormEntry {
    row_id: String,
    editor: TextFormState<GuiRecordForm>,
}

impl RecordForms {
    pub(super) fn set_profile(&self, profile: CanvasKeybindingProfile) -> Result<(), String> {
        let mut state = lock_state(&self.0, "Record forms")?;
        if state.profile.as_ref().is_some_and(|current| {
            current.preset() == profile.preset()
                && current.current().entries() == profile.current().entries()
        }) {
            return Ok(());
        }
        for entry in state.entries.values_mut() {
            entry.editor.abandon_sequence();
            entry.editor.set_keybindings(profile.current().clone());
        }
        state.profile = Some(profile);
        Ok(())
    }
}

#[derive(Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
struct RecordFormField {
    name: String,
    data_key: String,
    data_type: String,
    script_computed: bool,
    locked: bool,
    read_only: bool,
}

impl RecordFormField {
    fn editable(&self) -> bool {
        !self.read_only && !self.locked && !self.script_computed
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordFormSync {
    row_id: String,
    fields: Vec<RecordFormField>,
    values: Vec<String>,
    active: usize,
    left_insert_at: Option<usize>,
    phone_country: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordFormResponse {
    outcome: Outcome,
    mode: Mode,
    field: usize,
    cursor: usize,
    selection: Option<Selection>,
    values: Vec<String>,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
enum Outcome {
    Consumed,
    Pending,
    NotHandled,
}

#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
enum Mode {
    Nor,
    Ins,
    Sel,
}

#[derive(Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum Selection {
    Chars {
        anchor_field: usize,
        anchor_cursor: usize,
    },
    Lines {
        anchor_field: usize,
    },
}

struct GuiRecordForm {
    fields: Vec<RecordFormField>,
    values: Vec<String>,
    phone_group: PhoneNumberFieldGroup,
    extension_numbers: Vec<Option<usize>>,
}

impl GuiRecordForm {
    fn new(fields: Vec<RecordFormField>, values: Vec<String>, phone_country: &str) -> Self {
        let field_types: Vec<_> = fields
            .iter()
            .map(|field| FieldType::parse(&field.data_type).ok())
            .collect();
        let extension_numbers = fields
            .iter()
            .zip(&field_types)
            .map(|(field, field_type)| {
                phone_number_field_index(
                    &field.data_key,
                    field_type.as_ref(),
                    fields
                        .iter()
                        .zip(&field_types)
                        .map(|(field, field_type)| (field.data_key.as_str(), field_type.as_ref())),
                )
            })
            .collect();
        Self {
            fields,
            values,
            phone_group: phone_group(phone_country),
            extension_numbers,
        }
    }

    fn sync_field_value(&mut self, index: usize, value: String) {
        self.values[index] = value;
    }
}

fn phone_group(country: &str) -> PhoneNumberFieldGroup {
    let country = country
        .trim()
        .to_ascii_uppercase()
        .parse::<PhoneNumberCountry>();
    PhoneNumberFieldGroup::new(
        country
            .map(PhoneNumberField::with_default_country)
            .unwrap_or_else(|_| PhoneNumberField::international()),
    )
}

impl DataProvider for GuiRecordForm {
    fn field_count(&self) -> usize {
        self.fields.len()
    }

    fn field_name(&self, index: usize) -> &str {
        self.fields
            .get(index)
            .map(|field| field.name.as_str())
            .unwrap_or_default()
    }

    fn field_value(&self, index: usize) -> &str {
        self.values
            .get(index)
            .map(String::as_str)
            .unwrap_or_default()
    }

    fn set_field_value(&mut self, index: usize, value: String) {
        if self
            .fields
            .get(index)
            .is_some_and(RecordFormField::editable)
        {
            self.values[index] = value;
        }
    }

    fn field_visibility(&self, index: usize, context: FieldVisibilityContext) -> FieldVisibility {
        let Some(&Some(number)) = self.extension_numbers.get(index) else {
            return FieldVisibility::Visible;
        };
        self.phone_group.extension_visibility(
            &self.values[number],
            &self.values[index],
            context,
            number,
            index,
        )
    }
}

fn sync_entry<'a>(
    entry: Entry<'a, u64, RecordFormEntry>,
    sync: RecordFormSync,
    profile: &CanvasKeybindingProfile,
) -> Result<&'a mut RecordFormEntry, String> {
    if sync.fields.len() != sync.values.len() {
        return Err(command_error("Record form field and value counts differ"));
    }

    let place_cursor = |editor: &mut TextFormState<GuiRecordForm>, placement| {
        let location = editor.place_cursor(sync.active, placement);
        // Host placement clears the selection. Restore Helix's cursor selection so
        // the first yank after opening a record or clicking a field has a target.
        if location.is_some() && profile.preset() == BuiltinCanvasKeybindingPreset::Helix {
            editor.set_mode(AppMode::Nor);
        }
    };

    let entry = match entry {
        Entry::Occupied(entry)
            if entry.get().row_id == sync.row_id
                && entry.get().editor.data_provider().fields == sync.fields =>
        {
            entry.into_mut()
        }
        entry => {
            let provider = GuiRecordForm::new(sync.fields, sync.values, &sync.phone_country);
            let mut editor = TextFormState::new(provider);
            editor.set_keybindings(profile.current().clone());
            place_cursor(&mut editor, CursorColumnPlacement::Start);
            return Ok(entry
                .insert_entry(RecordFormEntry {
                    row_id: sync.row_id,
                    editor,
                })
                .into_mut());
        }
    };

    let editor = &mut entry.editor;
    editor.data_provider_mut().phone_group = phone_group(&sync.phone_country);
    for (index, value) in sync.values.into_iter().enumerate() {
        if editor.data_provider().field_value(index) == value {
            continue;
        }
        if editor.data_provider().fields[index].editable() {
            editor.set_field_value(index, value);
        } else {
            editor.data_provider_mut().sync_field_value(index, value);
        }
    }

    if editor.mode() == AppMode::Ins || sync.left_insert_at.is_some() {
        if let Some(column) = sync.left_insert_at {
            if editor.mode() != AppMode::Ins {
                editor.enter_edit_mode();
            }
            editor.place_cursor(sync.active, CursorColumnPlacement::Column(column));
        }
        if let ActionResult::Error(error) = editor.execute(CanvasAction::ExitEditMode) {
            return Err(command_error(error));
        }
    }
    if sync.active != editor.current_field() {
        place_cursor(editor, CursorColumnPlacement::Preserve);
    }
    Ok(entry)
}

fn dispatch_key(editor: &mut TextFormState<GuiRecordForm>, step: &Step) -> HostKeyEventOutcome {
    let Some(mut stroke) = stroke_from_step(step) else {
        return HostKeyEventOutcome::NotHandled;
    };
    if matches!(stroke.key, Key::Char(_)) && !stroke.ctrl && !stroke.alt {
        stroke.shift = false;
    }
    handle_key_stroke_for_host(editor, stroke.into())
}

fn apply_key(entry: &mut RecordFormEntry, step: &Step) -> RecordFormResponse {
    let editor = &mut entry.editor;
    let outcome = match dispatch_key(editor, step) {
        HostKeyEventOutcome::Consumed(_) if editor.is_sequence_pending() => Outcome::Pending,
        HostKeyEventOutcome::PendingSequence => Outcome::Pending,
        HostKeyEventOutcome::Consumed(_) | HostKeyEventOutcome::ExitCanvas(_) => Outcome::Consumed,
        HostKeyEventOutcome::NotHandled => Outcome::NotHandled,
    };
    let mode = match editor.mode() {
        AppMode::Ins => Mode::Ins,
        AppMode::Sel => Mode::Sel,
        AppMode::Nor | AppMode::General | AppMode::Command => Mode::Nor,
    };
    let selection = match *editor.selection_state() {
        SelectionState::None => None,
        SelectionState::Characterwise {
            anchor: (anchor_field, anchor_cursor),
        } => Some(Selection::Chars {
            anchor_field,
            anchor_cursor,
        }),
        SelectionState::Linewise { anchor_field } => Some(Selection::Lines { anchor_field }),
    };
    RecordFormResponse {
        outcome,
        mode,
        field: editor.current_field(),
        cursor: editor.cursor_position(),
        selection,
        values: editor.data_provider().values.clone(),
    }
}

#[tauri::command]
pub fn record_form_key(
    buffer: u64,
    step: Step,
    sync: Option<RecordFormSync>,
    forms: tauri::State<'_, RecordForms>,
) -> Result<RecordFormResponse, String> {
    let mut state = lock_state(&forms.inner().0, "Record forms")?;
    let RecordFormState { entries, profile } = &mut *state;
    let entry = if let Some(sync) = sync {
        let profile = match profile {
            Some(profile) => profile,
            None => profile.insert(super::settings::load_record_form_profile()?),
        };
        sync_entry(entries.entry(buffer), sync, profile)?
    } else {
        entries
            .get_mut(&buffer)
            .ok_or_else(|| command_error("Missing record form sync"))?
    };
    Ok(apply_key(entry, &step))
}

#[tauri::command]
pub fn record_form_abandon_sequence(
    buffer: u64,
    forms: tauri::State<'_, RecordForms>,
) -> Result<(), String> {
    if let Some(entry) = lock_state(&forms.inner().0, "Record forms")?
        .entries
        .get_mut(&buffer)
    {
        entry.editor.abandon_sequence();
    }
    Ok(())
}

#[tauri::command]
pub fn record_form_close(buffer: u64, forms: tauri::State<'_, RecordForms>) -> Result<(), String> {
    lock_state(&forms.inner().0, "Record forms")?
        .entries
        .remove(&buffer);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const OFFICE: usize = 1;
    const DERIVED: usize = 3;
    const MOBILE: usize = 4;
    const NOTE: usize = 5;
    const SUMMARY: usize = 6;

    fn sync() -> RecordFormSync {
        let fields = [
            ("office_ext", "phone_extension", false),
            ("office", "phone", false),
            ("mobile_ext", "phone_extension", false),
            ("derived", "text", true),
            ("mobile", "phone", false),
            ("note", "text", false),
            ("summary", "text", true),
        ]
        .into_iter()
        .map(|(key, data_type, script_computed)| RecordFormField {
            name: key.into(),
            data_key: key.into(),
            data_type: data_type.into(),
            script_computed,
            locked: false,
            read_only: script_computed,
        })
        .collect();
        RecordFormSync {
            row_id: "row-1".into(),
            fields,
            values: ["", "", "", "derived", "", "one two", "summary"]
                .map(String::from)
                .into(),
            active: NOTE,
            left_insert_at: None,
            phone_country: "SK".into(),
        }
    }

    fn key(entry: &mut RecordFormEntry, key: &str) -> RecordFormResponse {
        apply_key(
            entry,
            &Step {
                key: key.into(),
                ctrl: false,
                alt: false,
                shift: false,
                meta: false,
            },
        )
    }

    #[test]
    fn helix_selects_on_placement_and_preserves_selection_on_resync() {
        let mut entries = HashMap::new();
        let profile = BuiltinCanvasKeybindingPreset::Helix.profile();
        let entry = sync_entry(entries.entry(1), sync(), &profile).unwrap();
        assert!(matches!(
            entry.editor.selection_state(),
            SelectionState::Characterwise { anchor: (NOTE, 0) }
        ));

        key(entry, "x");
        let entry = sync_entry(entries.entry(1), sync(), &profile).unwrap();
        assert!(matches!(
            entry.editor.selection_state(),
            SelectionState::Linewise { anchor_field: NOTE }
        ));

        let mut clicked = sync();
        clicked.active = SUMMARY;
        let entry = sync_entry(entries.entry(1), clicked, &profile).unwrap();
        assert!(matches!(
            entry.editor.selection_state(),
            SelectionState::Characterwise { anchor: (SUMMARY, 0) }
        ));
    }

    #[test]
    fn vim_navigation_skips_hidden_extensions_but_stops_on_script_computed_fields() {
        let mut entries = HashMap::new();
        let profile = BuiltinCanvasKeybindingPreset::Vim.profile();
        let entry = sync_entry(entries.entry(1), sync(), &profile).unwrap();

        assert_eq!(key(entry, "g").outcome, Outcome::Pending);
        assert_eq!(key(entry, "g").field, OFFICE);
        assert_eq!(key(entry, "j").field, DERIVED);
        assert_eq!(key(entry, "j").field, MOBILE);
        assert_eq!(key(entry, "k").field, DERIVED);
        assert_eq!(key(entry, "k").field, OFFICE);
        assert_eq!(key(entry, "G").field, SUMMARY);
        let bottom = key(entry, "j");
        assert_eq!(bottom.outcome, Outcome::Consumed);
        assert_eq!(bottom.field, SUMMARY);
    }

    #[test]
    fn script_computed_field_keeps_its_value() {
        let mut entries = HashMap::new();
        let profile = BuiltinCanvasKeybindingPreset::Vim.profile();
        let mut initial = sync();
        initial.active = DERIVED;
        let entry = sync_entry(entries.entry(1), initial, &profile).unwrap();

        assert_eq!(key(entry, "x").values[DERIVED], "derived");
        assert_eq!(key(entry, "d").outcome, Outcome::Pending);
        assert_eq!(key(entry, "w").values[DERIVED], "derived");
    }

    #[test]
    fn vim_delete_operator_changes_the_value() {
        let mut entries = HashMap::new();
        let profile = BuiltinCanvasKeybindingPreset::Vim.profile();
        let entry = sync_entry(entries.entry(1), sync(), &profile).unwrap();

        assert_eq!(key(entry, "d").outcome, Outcome::Pending);
        let response = key(entry, "w");
        assert_eq!(response.outcome, Outcome::Consumed);
        assert_ne!(response.values[NOTE], "one two");
    }

    #[test]
    fn synced_insert_value_is_one_undo_step() {
        let mut entries = HashMap::new();
        let profile = BuiltinCanvasKeybindingPreset::Vim.profile();
        let entry = sync_entry(entries.entry(1), sync(), &profile).unwrap();
        assert_eq!(key(entry, "i").mode, Mode::Ins);

        let mut typed = sync();
        typed.values[NOTE] = "new value".into();
        let entry = sync_entry(entries.entry(1), typed, &profile).unwrap();
        assert_eq!(entry.editor.data_provider().field_value(NOTE), "new value");
        assert_eq!(key(entry, "u").values[NOTE], "one two");
        assert!(!entry.editor.can_undo());
    }

    #[test]
    fn insert_handoff_clamps_the_scalar_caret_like_exit_edit_mode() {
        for canvas_entered_insert in [false, true] {
            let mut entries = HashMap::new();
            let profile = BuiltinCanvasKeybindingPreset::Vim.profile();
            let mut initial = sync();
            initial.values[NOTE] = "a😀bc".into();
            let entry = sync_entry(entries.entry(1), initial, &profile).unwrap();
            if canvas_entered_insert {
                assert_eq!(key(entry, "i").mode, Mode::Ins);
            }

            let mut handoff = sync();
            handoff.values[NOTE] = "a😀bc".into();
            handoff.left_insert_at = Some(4);
            let entry = sync_entry(entries.entry(1), handoff, &profile).unwrap();
            let response = key(entry, "unidentified");
            assert_eq!(response.mode, Mode::Nor);
            assert_eq!(response.cursor, 3);
        }
    }

    #[test]
    fn changing_row_resets_history() {
        let mut entries = HashMap::new();
        let profile = BuiltinCanvasKeybindingPreset::Vim.profile();
        sync_entry(entries.entry(1), sync(), &profile).unwrap();
        let mut edited = sync();
        edited.values[NOTE] = "edited".into();
        let entry = sync_entry(entries.entry(1), edited, &profile).unwrap();
        assert!(entry.editor.can_undo());

        let mut different_row = sync();
        different_row.row_id = "row-2".into();
        different_row.values[NOTE] = "new row".into();
        let entry = sync_entry(entries.entry(1), different_row, &profile).unwrap();
        assert!(!entry.editor.can_undo());
        assert_eq!(key(entry, "u").values[NOTE], "new row");
    }

    #[test]
    fn locked_field_rejects_set_field_value_but_accepts_sync() {
        let mut entries = HashMap::new();
        let profile = BuiltinCanvasKeybindingPreset::Vim.profile();
        let mut initial = sync();
        initial.fields[NOTE].locked = true;
        let entry = sync_entry(entries.entry(1), initial, &profile).unwrap();
        entry.editor.set_field_value(NOTE, "rejected".into());
        assert_eq!(entry.editor.data_provider().field_value(NOTE), "one two");

        entry.editor.clear_history();
        let mut updated = sync();
        updated.fields[NOTE].locked = true;
        updated.values[NOTE] = "host value".into();
        let entry = sync_entry(entries.entry(1), updated, &profile).unwrap();
        assert_eq!(entry.editor.data_provider().field_value(NOTE), "host value");
        assert!(!entry.editor.can_undo());
    }
}
