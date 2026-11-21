//! Record buffers of the GUI, kept in the same `tui_pages::BufferState` the TUI
//! uses. React only draws them; opening, switching and closing happen here.

use std::collections::BTreeMap;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tui_pages::{BufferState, FocusWrap};

use crate::commands::record::SaveOperation;
use crate::state::lock_state;

/// One record buffer: a table of a profile. `key` tells apart two buffers of
/// the same table.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordView {
    key: u64,
    profile: String,
    table: String,
}

/// `Start` is the empty workspace, like the TUI's intro buffer. It is never
/// listed, and the first record buffer replaces it.
#[derive(Debug, Clone, PartialEq, Eq)]
enum GuiView {
    Start,
    Record(RecordView),
}

/// A row of a table: a saved record, or the table's new entry.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum RowKey {
    Record {
        #[serde(with = "record_id_text")]
        id: i64,
    },
    New,
}

/// React keeps record ids as text so large ids stay exact; they are parsed here.
mod record_id_text {
    use serde::{Deserialize, Deserializer, Serializer, de::Error};

    pub fn serialize<S: Serializer>(id: &i64, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(id)
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<i64, D::Error> {
        let text = String::deserialize(deserializer)?;
        text.parse::<i64>()
            .ok()
            .filter(|id| *id > 0)
            .ok_or_else(|| D::Error::custom(format!("Not a record id: {text}")))
    }
}

/// The unsaved edits of one row, by column name, as React's form holds them.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RowDraft {
    values: BTreeMap<String, String>,
    baseline_values: BTreeMap<String, String>,
    row_revision: i64,
    sticky_values: BTreeMap<String, String>,
    last_row_values: BTreeMap<String, String>,
    company_queries: BTreeMap<String, String>,
    create_operation: Option<SaveOperation>,
}

/// A row whose unsaved edits were kept when the user moved off it, like the
/// TUI's form drafts. They live only here, in memory, until saved or reverted.
/// `position` only labels the tab (`invoices:5`); the row is found by `row`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct KeptEdits {
    row: RowKey,
    position: u64,
    draft: RowDraft,
}

/// Kept rows belong to the table, as in the TUI; closing its buffer (after the
/// user confirmed) throws them away.
#[derive(Debug, Clone, PartialEq, Eq)]
struct KeptTableRow {
    profile: String,
    table: String,
    edits: KeptEdits,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BufferView {
    #[serde(flatten)]
    record: RecordView,
    kept: Vec<KeptEdits>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuffersSnapshot {
    buffers: Vec<BufferView>,
    active: Option<u64>,
}

/// `open` is the kept row the switch landed on, for the active buffer to show.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BufferSwitch {
    snapshot: BuffersSnapshot,
    open: Option<RowKey>,
}

#[derive(Debug)]
struct Workspace {
    buffers: BufferState<GuiView>,
    next_key: u64,
    kept: Vec<KeptTableRow>,
}

impl Default for Workspace {
    fn default() -> Self {
        Self {
            buffers: BufferState::new(GuiView::Start),
            next_key: 1,
            kept: Vec::new(),
        }
    }
}

/// One stop of buffer switching: a buffer, or one of its kept rows.
enum SwitchTarget {
    Buffer(usize),
    Kept(usize, RowKey),
}

impl Workspace {
    fn snapshot(&self) -> BuffersSnapshot {
        let record = |view: &GuiView| match view {
            GuiView::Record(record) => Some(record.clone()),
            GuiView::Start => None,
        };
        BuffersSnapshot {
            buffers: self
                .buffers
                .history
                .iter()
                .filter_map(record)
                .map(|record| BufferView {
                    kept: self.kept_for(&record),
                    record,
                })
                .collect(),
            active: self
                .buffers
                .get_active_view()
                .and_then(record)
                .map(|record| record.key),
        }
    }

    /// The table's kept rows in position order, as the TUI lists them.
    fn kept_for(&self, record: &RecordView) -> Vec<KeptEdits> {
        let mut kept: Vec<KeptEdits> = self
            .kept
            .iter()
            .filter(|kept| kept.profile == record.profile && kept.table == record.table)
            .map(|kept| kept.edits.clone())
            .collect();
        kept.sort_by_key(|edits| edits.position);
        kept
    }

    fn keep(&mut self, profile: &str, table: &str, edits: KeptEdits) {
        self.release(profile, table, &edits.row);
        self.kept.push(KeptTableRow {
            profile: profile.to_owned(),
            table: table.to_owned(),
            edits,
        });
    }

    fn release(&mut self, profile: &str, table: &str, row: &RowKey) {
        self.kept.retain(|kept| {
            kept.profile != profile || kept.table != table || kept.edits.row != *row
        });
    }

    fn position(&self, key: u64) -> Option<usize> {
        self.buffers
            .history
            .iter()
            .position(|view| matches!(view, GuiView::Record(record) if record.key == key))
    }

    fn activate_index(&mut self, index: usize) {
        self.buffers.active_index = index;
        self.buffers.sync_active_pane_to_active_buffer();
    }

    /// A table has one buffer, as in the TUI: the active one if it shows the
    /// table, else the first buffer of the table, else a new one.
    fn open_table(&mut self, profile: &str, table: &str) {
        let shows = |view: &GuiView| {
            matches!(view, GuiView::Record(record) if record.profile == profile && record.table == table)
        };
        if self.buffers.get_active_view().is_some_and(shows) {
            return;
        }
        if let Some(index) = self.buffers.history.iter().position(shows) {
            self.activate_index(index);
            return;
        }
        let view = GuiView::Record(RecordView {
            key: self.next_key,
            profile: profile.to_owned(),
            table: table.to_owned(),
        });
        self.next_key += 1;
        if self.buffers.history == [GuiView::Start] {
            self.buffers = BufferState::new(view);
        } else {
            self.buffers.update_history(view);
        }
    }

    fn activate(&mut self, key: u64) -> Result<(), String> {
        let index = self
            .position(key)
            .ok_or_else(|| format!("No record buffer {key}"))?;
        self.activate_index(index);
        Ok(())
    }

    /// Next or previous buffer or kept row, skipping buffers that are not
    /// `visible`. Like the TUI, each buffer is followed by its table's kept rows.
    fn switch(
        &mut self,
        forward: bool,
        visible: impl Fn(&RecordView) -> bool,
    ) -> Option<RowKey> {
        let mut targets = Vec::new();
        for (index, view) in self.buffers.history.iter().enumerate() {
            let GuiView::Record(record) = view else { continue };
            if !visible(record) {
                continue;
            }
            targets.push(SwitchTarget::Buffer(index));
            targets.extend(
                self.kept_for(record)
                    .into_iter()
                    .map(|edits| SwitchTarget::Kept(index, edits.row)),
            );
        }
        let active = self.buffers.active_index;
        let Some(current) = targets
            .iter()
            .position(|target| matches!(target, SwitchTarget::Buffer(index) if *index == active))
        else {
            self.switch_buffers(forward, visible);
            return None;
        };
        let next = if forward {
            (current + 1) % targets.len()
        } else {
            (current + targets.len() - 1) % targets.len()
        };
        match targets.swap_remove(next) {
            SwitchTarget::Buffer(index) => {
                self.activate_index(index);
                None
            }
            SwitchTarget::Kept(index, row) => {
                self.activate_index(index);
                Some(row)
            }
        }
    }

    /// From a buffer that is not shown: the next shown buffer.
    fn switch_buffers(&mut self, forward: bool, visible: impl Fn(&RecordView) -> bool) {
        let start = self.buffers.active_index;
        for _ in 0..self.buffers.history.len() {
            if !self.buffers.switch_buffer(forward, FocusWrap::Wrap) {
                return;
            }
            if matches!(self.buffers.get_active_view(), Some(GuiView::Record(record)) if visible(record)) {
                return;
            }
        }
        self.activate_index(start);
    }

    /// Closes any buffer and drops its table's kept rows; the active one stays
    /// active unless it is the one closed.
    fn close(&mut self, key: u64) -> Result<(), String> {
        let active = self.snapshot().active.filter(|active| *active != key);
        self.activate(key)?;
        if let Some(GuiView::Record(record)) = self.buffers.get_active_view() {
            let (profile, table) = (record.profile.clone(), record.table.clone());
            self.kept.retain(|kept| kept.profile != profile || kept.table != table);
        }
        self.buffers.close_active_buffer(GuiView::Start);
        if let Some(index) = active.and_then(|active| self.position(active)) {
            self.activate_index(index);
        }
        Ok(())
    }
}

#[derive(Debug, Default)]
pub struct RecordBuffers(Mutex<Workspace>);

fn with_workspace(
    buffers: &RecordBuffers,
    change: impl FnOnce(&mut Workspace) -> Result<(), String>,
) -> Result<BuffersSnapshot, String> {
    let mut workspace = lock_state(&buffers.0, "record buffers")?;
    change(&mut workspace)?;
    Ok(workspace.snapshot())
}

fn required(value: String, label: &str) -> Result<String, String> {
    let value = value.trim().to_owned();
    if value.is_empty() {
        return Err(format!("A record buffer needs a {label}"));
    }
    Ok(value)
}

#[tauri::command]
pub fn buffers_snapshot(
    buffers: tauri::State<'_, RecordBuffers>,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, |_| Ok(()))
}

#[tauri::command]
pub fn buffers_open_table(
    buffers: tauri::State<'_, RecordBuffers>,
    profile: String,
    table: String,
) -> Result<BuffersSnapshot, String> {
    let profile = required(profile, "profile")?;
    let table = required(table, "table")?;
    with_workspace(&buffers, |workspace| {
        workspace.open_table(&profile, &table);
        Ok(())
    })
}

#[tauri::command]
pub fn buffers_activate(
    buffers: tauri::State<'_, RecordBuffers>,
    key: u64,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, |workspace| workspace.activate(key))
}

/// `profiles` are the profiles whose buffers are shown; the others are skipped.
#[tauri::command]
pub fn buffers_switch(
    buffers: tauri::State<'_, RecordBuffers>,
    forward: bool,
    profiles: Vec<String>,
) -> Result<BufferSwitch, String> {
    let mut workspace = lock_state(&buffers.0, "record buffers")?;
    let open = workspace.switch(forward, |record| profiles.contains(&record.profile));
    Ok(BufferSwitch {
        snapshot: workspace.snapshot(),
        open,
    })
}

#[tauri::command]
pub fn buffers_keep_row(
    buffers: tauri::State<'_, RecordBuffers>,
    profile: String,
    table: String,
    edits: KeptEdits,
) -> Result<BuffersSnapshot, String> {
    let profile = required(profile, "profile")?;
    let table = required(table, "table")?;
    with_workspace(&buffers, |workspace| {
        workspace.keep(&profile, &table, edits);
        Ok(())
    })
}

#[tauri::command]
pub fn buffers_release_row(
    buffers: tauri::State<'_, RecordBuffers>,
    profile: String,
    table: String,
    row: RowKey,
) -> Result<BuffersSnapshot, String> {
    let profile = required(profile, "profile")?;
    let table = required(table, "table")?;
    with_workspace(&buffers, |workspace| {
        workspace.release(&profile, &table, &row);
        Ok(())
    })
}

/// Throwing away the whole workspace's unsaved work drops every kept row.
#[tauri::command]
pub fn buffers_drop_kept(
    buffers: tauri::State<'_, RecordBuffers>,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, |workspace| {
        workspace.kept.clear();
        Ok(())
    })
}

#[tauri::command]
pub fn buffers_close(
    buffers: tauri::State<'_, RecordBuffers>,
    key: u64,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, |workspace| workspace.close(key))
}

#[tauri::command]
pub fn buffers_clear(
    buffers: tauri::State<'_, RecordBuffers>,
) -> Result<BuffersSnapshot, String> {
    // Keys keep counting, so a new buffer never takes an old one's editor state.
    with_workspace(&buffers, |workspace| {
        workspace.buffers = BufferState::new(GuiView::Start);
        workspace.kept.clear();
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn keys(workspace: &Workspace) -> (Vec<u64>, Option<u64>) {
        let snapshot = workspace.snapshot();
        (
            snapshot.buffers.iter().map(|buffer| buffer.record.key).collect(),
            snapshot.active,
        )
    }

    #[test]
    fn a_table_reuses_its_buffer_and_the_first_replaces_the_start() {
        let mut workspace = Workspace::default();
        assert_eq!(keys(&workspace), (vec![], None));
        workspace.open_table("p", "invoices");
        workspace.open_table("p", "items");
        workspace.open_table("p", "invoices");
        assert_eq!(keys(&workspace), (vec![1, 2], Some(1)));
        workspace.open_table("q", "invoices");
        assert_eq!(keys(&workspace), (vec![1, 2, 3], Some(3)));
    }

    #[test]
    fn switching_wraps_and_skips_hidden_profiles() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a");
        workspace.open_table("q", "b");
        workspace.open_table("p", "c");
        let shown = |record: &RecordView| record.profile == "p";
        workspace.switch(true, shown);
        assert_eq!(workspace.snapshot().active, Some(1));
        workspace.switch(false, shown);
        assert_eq!(workspace.snapshot().active, Some(3));
        workspace.switch(true, |_| false);
        assert_eq!(workspace.snapshot().active, Some(3));
    }

    #[test]
    fn closing_keeps_the_active_buffer_and_the_last_returns_to_start() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a");
        workspace.open_table("p", "b");
        workspace.open_table("p", "c");
        workspace.close(1).unwrap();
        assert_eq!(keys(&workspace), (vec![2, 3], Some(3)));
        workspace.close(3).unwrap();
        assert_eq!(keys(&workspace), (vec![2], Some(2)));
        workspace.close(2).unwrap();
        assert_eq!(keys(&workspace), (vec![], None));
        workspace.open_table("p", "d");
        assert_eq!(keys(&workspace), (vec![4], Some(4)));
    }

    fn kept(id: i64, position: u64) -> KeptEdits {
        KeptEdits {
            row: RowKey::Record { id },
            position,
            draft: RowDraft::default(),
        }
    }

    #[test]
    fn switching_stops_on_kept_rows_after_their_buffer() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a");
        workspace.open_table("p", "b");
        workspace.activate(1).unwrap();
        workspace.keep("p", "a", kept(9, 9));
        workspace.keep("p", "a", KeptEdits { row: RowKey::New, position: 11, draft: RowDraft::default() });
        workspace.keep("p", "a", kept(5, 5));
        let shown = |_: &RecordView| true;
        assert_eq!(workspace.switch(true, shown), Some(RowKey::Record { id: 5 }));
        assert_eq!(workspace.snapshot().active, Some(1));
        // Showing the row releases it; the buffer is the current stop again.
        workspace.release("p", "a", &RowKey::Record { id: 5 });
        assert_eq!(workspace.switch(true, shown), Some(RowKey::Record { id: 9 }));
        workspace.release("p", "a", &RowKey::Record { id: 9 });
        assert_eq!(workspace.switch(false, shown), None);
        assert_eq!(workspace.snapshot().active, Some(2));
        assert_eq!(workspace.switch(true, shown), None);
        assert_eq!(workspace.snapshot().active, Some(1));
        assert_eq!(workspace.switch(true, shown), Some(RowKey::New));
    }

    #[test]
    fn keeping_again_replaces_and_closing_drops_the_tables_kept_rows() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a");
        workspace.open_table("p", "b");
        workspace.keep("p", "a", kept(5, 5));
        workspace.keep("p", "a", kept(5, 4));
        workspace.keep("p", "b", kept(7, 7));
        assert_eq!(workspace.snapshot().buffers[0].kept, vec![kept(5, 4)]);
        workspace.release("p", "a", &RowKey::Record { id: 5 });
        assert_eq!(workspace.snapshot().buffers[0].kept, vec![]);
        workspace.keep("p", "a", kept(5, 5));
        workspace.close(1).unwrap();
        workspace.open_table("p", "a");
        assert_eq!(workspace.snapshot().buffers[1].kept, vec![]);
        assert_eq!(workspace.snapshot().buffers[0].kept, vec![kept(7, 7)]);
    }

    #[test]
    fn record_ids_cross_as_text_and_must_be_ids() {
        let row: RowKey = serde_json::from_str(r#"{"kind":"record","id":"9007199254740993"}"#).unwrap();
        assert_eq!(row, RowKey::Record { id: 9007199254740993 });
        assert_eq!(serde_json::to_string(&row).unwrap(), r#"{"kind":"record","id":"9007199254740993"}"#);
        assert!(serde_json::from_str::<RowKey>(r#"{"kind":"record","id":"abc"}"#).is_err());
        assert!(serde_json::from_str::<RowKey>(r#"{"kind":"record","id":"0"}"#).is_err());
    }
}
