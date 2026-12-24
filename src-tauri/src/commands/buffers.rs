//! Record buffers of the GUI, kept in the same `tui_pages::BufferState` the TUI
//! uses. React only draws them; opening, switching and closing happen here.

use std::collections::BTreeMap;
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tui_pages::BufferState;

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

    pub fn revision<'de, D: Deserializer<'de>>(deserializer: D) -> Result<i64, D::Error> {
        let text = String::deserialize(deserializer)?;
        text.parse::<i64>()
            .ok()
            .filter(|value| *value >= 0)
            .ok_or_else(|| D::Error::custom("Invalid row revision"))
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<i64, D::Error> {
        let text = String::deserialize(deserializer)?;
        text.parse::<i64>()
            .ok()
            .filter(|id| *id > 0)
            .ok_or_else(|| D::Error::custom(format!("Not a record id: {text}")))
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum ValueIntent {
    Omitted,
    Automatic,
    Manual,
    Reset,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum StoredMode {
    Manual,
    Automatic,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct LedgerReview {
    entry: Option<String>,
    currency: String,
    amount: String,
    original: Option<String>,
    base: Option<String>,
    carry: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ValueOverrideEntry {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    ledger: Option<LedgerReview>,
    intent: ValueIntent,
    baseline: StoredMode,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    expected: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    actual: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    overridden_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    overridden_by: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    live_expected: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    saved_expected: Option<String>,
}

/// The unsaved edits of one row, by column name, as React's form holds them.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct RowDraft {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    value_overrides: Option<BTreeMap<String, ValueOverrideEntry>>,
    values: BTreeMap<String, String>,
    baseline_values: BTreeMap<String, String>,
    #[serde(serialize_with = "record_id_text::serialize", deserialize_with = "record_id_text::revision")]
    row_revision: i64,
    sticky_values: BTreeMap<String, String>,
    last_row_values: BTreeMap<String, String>,
    company_queries: BTreeMap<String, String>,
    create_operation: Option<SaveOperation>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    duplicate_source: Option<super::record::duplicate::DuplicateSource>,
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
/// user confirmed) throws them away. `opened` is the row's place in the tab
/// order. While the row is on screen its edits are back in the form (`None`)
/// and it holds that place, so leaving it again puts its tab back there.
#[derive(Debug, Clone, PartialEq, Eq)]
struct KeptTableRow {
    profile: String,
    table: String,
    row: RowKey,
    opened: u64,
    edits: Option<KeptEdits>,
}

/// One tab, in the order the tabs were opened, as helix lists its buffers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Tab {
    Buffer { key: u64 },
    Kept { key: u64, row: RowKey },
}

/// A place in the tab order: a buffer's tab (`row` is `None`) or a kept row's.
/// `listed` is false for a kept row on screen, which has no tab of its own.
struct Place {
    opened: u64,
    key: u64,
    row: Option<RowKey>,
    listed: bool,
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
    tabs: Vec<Tab>,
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
/// Buffer keys and kept rows' places come from one counter, `next_key`, so
/// together they give the order the tabs were opened in.
struct Workspace {
    buffers: BufferState<GuiView>,
    next_key: u64,
    kept: Vec<KeptTableRow>,
    /// The place switching starts from: the tab last landed on.
    at: Option<u64>,
    /// Buffer keys, most recently visited last, for closing as helix does.
    visited: Vec<u64>,
}

impl Default for Workspace {
    fn default() -> Self {
        Self {
            buffers: BufferState::new(GuiView::Start),
            next_key: 1,
            kept: Vec::new(),
            at: None,
            visited: Vec::new(),
        }
    }
}

impl Workspace {
    fn snapshot(&self) -> BuffersSnapshot {
        let record = |view: &GuiView| match view {
            GuiView::Record(record) => Some(record.clone()),
            GuiView::Start => None,
        };
        BuffersSnapshot {
            tabs: self
                .places()
                .into_iter()
                .filter(|place| place.listed)
                .map(|place| match place.row {
                    None => Tab::Buffer { key: place.key },
                    Some(row) => Tab::Kept {
                        key: place.key,
                        row,
                    },
                })
                .collect(),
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

    /// The table's kept rows in the order they were opened.
    fn kept_for(&self, record: &RecordView) -> Vec<KeptEdits> {
        self.places_of(record)
            .filter_map(|kept| kept.edits.clone())
            .collect()
    }

    fn places_of<'a>(&'a self, record: &'a RecordView) -> impl Iterator<Item = &'a KeptTableRow> {
        self.kept
            .iter()
            .filter(|kept| kept.profile == record.profile && kept.table == record.table)
    }

    /// Every buffer and kept row in the order they were opened.
    fn places(&self) -> Vec<Place> {
        let mut places = Vec::new();
        for view in &self.buffers.history {
            let GuiView::Record(record) = view else { continue };
            places.push(Place {
                opened: record.key,
                key: record.key,
                row: None,
                listed: true,
            });
            places.extend(self.places_of(record).map(|kept| Place {
                opened: kept.opened,
                key: record.key,
                row: Some(kept.row.clone()),
                listed: kept.edits.is_some(),
            }));
        }
        places.sort_by_key(|place| place.opened);
        places
    }

    fn record(&self, key: u64) -> Option<&RecordView> {
        self.buffers.history.iter().find_map(|view| match view {
            GuiView::Record(record) if record.key == key => Some(record),
            _ => None,
        })
    }

    fn active_key(&self) -> Option<u64> {
        match self.buffers.get_active_view() {
            Some(GuiView::Record(record)) => Some(record.key),
            _ => None,
        }
    }

    fn table_key(&self, profile: &str, table: &str) -> Option<u64> {
        self.buffers.history.iter().find_map(|view| match view {
            GuiView::Record(record) if record.profile == profile && record.table == table => {
                Some(record.key)
            }
            _ => None,
        })
    }

    fn visit(&mut self) {
        if let Some(key) = self.active_key() {
            self.visited.retain(|visited| *visited != key);
            self.visited.push(key);
        }
    }

    /// Leaving a row with edits: a row kept before gets its tab back in its
    /// old place, a new one goes last, like a newly opened helix buffer.
    fn keep(&mut self, profile: &str, table: &str, edits: KeptEdits) {
        let same_table = |kept: &KeptTableRow| kept.profile == profile && kept.table == table;
        let at_shown_kept = self.at.is_some_and(|at| {
            self.kept
                .iter()
                .any(|kept| same_table(kept) && kept.edits.is_none() && kept.opened == at)
        });
        // The table shows one row: a row it showed before is no longer on screen.
        self.kept
            .retain(|kept| !same_table(kept) || kept.edits.is_some() || kept.row == edits.row);
        if at_shown_kept {
            self.at = self.table_key(profile, table);
        }
        if let Some(kept) = self
            .kept
            .iter_mut()
            .find(|kept| same_table(kept) && kept.row == edits.row)
        {
            kept.edits = Some(edits);
            return;
        }
        self.kept.push(KeptTableRow {
            profile: profile.to_owned(),
            table: table.to_owned(),
            row: edits.row.clone(),
            opened: self.next_key,
            edits: Some(edits),
        });
        self.next_key += 1;
    }

    /// The row is on screen again with its edits: its tab gives way to its
    /// table's tab but holds its place until saved, discarded or left clean.
    fn release(&mut self, profile: &str, table: &str, row: &RowKey) {
        let same_table = |kept: &KeptTableRow| kept.profile == profile && kept.table == table;
        self.kept
            .retain(|kept| !same_table(kept) || kept.edits.is_some() || kept.row == *row);
        if let Some(kept) = self
            .kept
            .iter_mut()
            .find(|kept| same_table(kept) && kept.row == *row)
        {
            kept.edits = None;
        }
    }

    /// The restored kept row was saved, discarded or left clean: drop its
    /// hidden placeholder and return switching to the table's own tab if needed.
    fn forget_shown(&mut self, profile: &str, table: &str) {
        let same_table = |kept: &KeptTableRow| kept.profile == profile && kept.table == table;
        let at_shown_kept = self.at.is_some_and(|at| {
            self.kept
                .iter()
                .any(|kept| same_table(kept) && kept.edits.is_none() && kept.opened == at)
        });
        self.kept
            .retain(|kept| !same_table(kept) || kept.edits.is_some());
        if at_shown_kept {
            self.at = self.table_key(profile, table);
        }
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
            self.at = self.active_key();
            self.visit();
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
        self.at = self.active_key();
        self.visit();
    }

    fn activate(&mut self, key: u64, row: Option<&RowKey>) -> Result<(), String> {
        let index = self
            .position(key)
            .ok_or_else(|| format!("No record buffer {key}"))?;
        self.activate_index(index);
        self.at = row
            .and_then(|row| {
                self.record(key).and_then(|record| {
                    self.places_of(record)
                        .find(|kept| kept.row == *row)
                        .map(|kept| kept.opened)
                })
            })
            .or(Some(key));
        self.visit();
        Ok(())
    }

    /// The next or previous tab from the one last landed on, wrapping, as
    /// helix's `gn`/`gp` go through its buffers. Buffers that are not `visible`
    /// are skipped. Landing on a kept row returns it for its buffer to show.
    fn switch(
        &mut self,
        forward: bool,
        visible: impl Fn(&RecordView) -> bool,
    ) -> Option<RowKey> {
        let places = self.places();
        let active = self.active_key()?;
        let at = self
            .at
            .filter(|at| places.iter().any(|place| place.opened == *at))
            .unwrap_or(active);
        let current = places.iter().position(|place| place.opened == at)?;
        let len = places.len();
        let next = (1..len)
            .map(|step| if forward { (current + step) % len } else { (current + len - step) % len })
            .find(|index| {
                let place = &places[*index];
                place.listed
                    && !(place.key == active && place.row.is_none())
                    && self.record(place.key).is_some_and(&visible)
            })?;
        let place = &places[next];
        let (key, opened, row) = (place.key, place.opened, place.row.clone());
        let index = self.position(key)?;
        self.activate_index(index);
        self.at = Some(opened);
        self.visit();
        row
    }

    /// Closes any buffer and drops its table's kept rows. The active one stays
    /// active unless it is the one closed; then, as in helix, the visible buffer
    /// visited last before it takes over.
    fn close(
        &mut self,
        key: u64,
        visible: impl Fn(&RecordView) -> bool,
    ) -> Result<(), String> {
        let index = self
            .position(key)
            .ok_or_else(|| format!("No record buffer {key}"))?;
        self.visited.retain(|visited| *visited != key);
        let next = self
            .active_key()
            .filter(|active| *active != key)
            .or_else(|| {
                self.visited
                    .iter()
                    .rev()
                    .copied()
                    .find(|visited| self.record(*visited).is_some_and(&visible))
            })
            .or_else(|| self.visited.last().copied());
        if let Some(GuiView::Record(record)) = self.buffers.history.get(index) {
            let (profile, table) = (record.profile.clone(), record.table.clone());
            self.kept.retain(|kept| kept.profile != profile || kept.table != table);
        }
        self.activate_index(index);
        self.buffers.close_active_buffer(GuiView::Start);
        if let Some(index) = next.and_then(|next| self.position(next)) {
            self.activate_index(index);
        }
        if self.at.is_none_or(|at| self.places().iter().all(|place| place.opened != at)) {
            self.at = self.active_key();
        }
        self.visit();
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
    row: Option<RowKey>,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, |workspace| workspace.activate(key, row.as_ref()))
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

#[tauri::command]
pub fn buffers_forget_shown(
    buffers: tauri::State<'_, RecordBuffers>,
    profile: String,
    table: String,
) -> Result<BuffersSnapshot, String> {
    let profile = required(profile, "profile")?;
    let table = required(table, "table")?;
    with_workspace(&buffers, |workspace| {
        workspace.forget_shown(&profile, &table);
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
        workspace.at = workspace.active_key();
        Ok(())
    })
}

#[tauri::command]
pub fn buffers_close(
    buffers: tauri::State<'_, RecordBuffers>,
    key: u64,
    profiles: Option<Vec<String>>,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, |workspace| {
        workspace.close(key, |record| {
            profiles
                .as_ref()
                .is_none_or(|profiles| profiles.contains(&record.profile))
        })
    })
}

#[tauri::command]
pub fn buffers_clear(
    buffers: tauri::State<'_, RecordBuffers>,
) -> Result<BuffersSnapshot, String> {
    // Keys keep counting, so a new buffer never takes an old one's editor state.
    with_workspace(&buffers, |workspace| {
        workspace.buffers = BufferState::new(GuiView::Start);
        workspace.kept.clear();
        workspace.at = None;
        workspace.visited.clear();
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kept_edits_require_known_value_modes_and_preserve_explicit_resets() {
        let mut json = serde_json::to_value(RowDraft::default()).unwrap();
        json["valueOverrides"] = serde_json::json!({
            "price": { "intent": "reset", "baseline": "manual", "savedExpected": "15" },
            "total": { "intent": "manual", "baseline": "automatic", "actual": "15" },
        });
        let draft = serde_json::from_value::<RowDraft>(json.clone()).unwrap();
        assert_eq!(serde_json::to_value(draft).unwrap(), json);
        json["valueOverrides"]["price"]["intent"] = serde_json::json!("invalid");
        assert!(serde_json::from_value::<RowDraft>(json).is_err());
    }

    #[test]
    fn kept_edits_round_trip_exact_revisions_including_a_new_row() {
        for row_revision in [0, 9_007_199_254_740_993, i64::MAX] {
            let draft = RowDraft { row_revision, ..Default::default() };
            let json = serde_json::to_value(&draft).unwrap();
            assert_eq!(json["rowRevision"], row_revision.to_string());
            assert_eq!(serde_json::from_value::<RowDraft>(json).unwrap(), draft);
        }
    }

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
        let all = |_: &RecordView| true;
        workspace.close(1, all).unwrap();
        assert_eq!(keys(&workspace), (vec![2, 3], Some(3)));
        workspace.close(3, all).unwrap();
        assert_eq!(keys(&workspace), (vec![2], Some(2)));
        workspace.close(2, all).unwrap();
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
    fn closing_the_active_buffer_returns_to_the_visible_one_visited_before() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a");
        workspace.open_table("p", "b");
        workspace.open_table("q", "hidden");
        workspace.open_table("p", "c");
        workspace.activate(1, None).unwrap();
        let shown = |record: &RecordView| record.profile == "p";
        workspace.close(1, shown).unwrap();
        assert_eq!(keys(&workspace), (vec![2, 3, 4], Some(4)));
        workspace.close(4, shown).unwrap();
        assert_eq!(keys(&workspace), (vec![2, 3], Some(2)));
    }

    #[test]
    fn tabs_keep_their_opening_order_and_switching_goes_on_from_the_last_one() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a");
        workspace.open_table("p", "b");
        workspace.activate(1, None).unwrap();
        workspace.keep("p", "a", kept(9, 9));
        workspace.keep("p", "a", KeptEdits { row: RowKey::New, position: 11, draft: RowDraft::default() });
        workspace.open_table("p", "c");
        workspace.activate(1, None).unwrap();
        workspace.keep("p", "a", kept(5, 5));
        let row = |id| Tab::Kept { key: 1, row: RowKey::Record { id } };
        let new = Tab::Kept { key: 1, row: RowKey::New };
        let buffer = |key| Tab::Buffer { key };
        assert_eq!(workspace.snapshot().tabs, vec![buffer(1), buffer(2), row(9), new.clone(), buffer(5), row(5)]);
        let shown = |_: &RecordView| true;
        assert_eq!(workspace.switch(true, shown), None);
        assert_eq!(workspace.snapshot().active, Some(2));
        assert_eq!(workspace.switch(true, shown), Some(RowKey::Record { id: 9 }));
        assert_eq!(workspace.snapshot().active, Some(1));
        // Showing the row hides its tab; switching goes on from its place.
        workspace.release("p", "a", &RowKey::Record { id: 9 });
        assert_eq!(workspace.switch(true, shown), Some(RowKey::New));
        // Leaving row 9 with edits again puts its tab back where it was.
        workspace.keep("p", "a", kept(9, 9));
        workspace.release("p", "a", &RowKey::New);
        assert_eq!(workspace.snapshot().tabs, vec![buffer(1), buffer(2), row(9), buffer(5), row(5)]);
        assert_eq!(workspace.switch(false, shown), Some(RowKey::Record { id: 9 }));
        assert_eq!(workspace.switch(false, shown), None);
        assert_eq!(workspace.snapshot().active, Some(2));
    }

    #[test]
    fn switching_from_a_kept_row_skips_its_own_active_buffer_and_forgetting_resets_place() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a");
        workspace.keep("p", "a", kept(9, 9));
        workspace.open_table("p", "b");
        workspace.open_table("p", "c");
        let shown = |_: &RecordView| true;
        // Landing on a:9 right after a(1), then pressing previous must skip a(1) and wrap to c(4).
        workspace.activate(3, None).unwrap();
        assert_eq!(workspace.switch(false, shown), Some(RowKey::Record { id: 9 }));
        workspace.release("p", "a", &RowKey::Record { id: 9 });
        assert_eq!(workspace.switch(false, shown), None);
        assert_eq!(workspace.snapshot().active, Some(4));

        // Saving or discarding a restored kept row forgets its hidden placeholder and returns to a(1).
        workspace.activate(1, Some(&RowKey::Record { id: 9 })).unwrap();
        workspace.release("p", "a", &RowKey::Record { id: 9 });
        workspace.forget_shown("p", "a");
        assert_eq!(workspace.switch(true, shown), None);
        assert_eq!(workspace.snapshot().active, Some(3));
    }

    #[test]
    fn keeping_dirty_row_during_same_table_switch_preserves_target_place() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a");
        workspace.keep("p", "a", kept(9, 9));
        workspace.open_table("p", "b");
        workspace.activate(1, None).unwrap();
        let shown = |_: &RecordView| true;
        // Switch from a(1) onto a:9(2); React then keeps row 10 before release(9) runs.
        assert_eq!(workspace.switch(true, shown), Some(RowKey::Record { id: 9 }));
        workspace.keep("p", "a", kept(10, 10));
        assert_eq!(workspace.at, Some(2));
        workspace.release("p", "a", &RowKey::Record { id: 9 });
        assert_eq!(workspace.switch(true, shown), None);
        assert_eq!(workspace.snapshot().active, Some(3));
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
        assert_eq!(workspace.snapshot().tabs[2], Tab::Kept { key: 1, row: RowKey::Record { id: 5 } });
        workspace.close(1, |_| true).unwrap();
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
