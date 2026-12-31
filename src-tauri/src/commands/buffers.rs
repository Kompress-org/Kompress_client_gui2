//! Record buffers of the GUI, kept in the same `tui_pages::BufferState` the TUI
//! uses. The form supplies saved row identity for sharing tabs between editors.

use std::collections::BTreeMap;
use std::sync::Mutex;

use profile_scope::Scope;
use serde::{Deserialize, Serialize};
use tauri::State;
use tui_pages::{BufferState, FocusWrap, PaneId, PaneSplit};

use crate::commands::record::SaveOperation;
use crate::state::{AppState, lock_state};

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
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct ValueOverrideEntry {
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
    /// Filled in by another page and not by the person.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    given: Option<bool>,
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

/// Kept rows belong to one buffer, even if another shows the same table.
/// Closing it discards them. `opened` is the row's place in the tab
/// order. While the row is on screen its edits are back in the form (`None`)
/// and it holds that place, so leaving it again puts its tab back there.
#[derive(Debug, Clone, PartialEq, Eq)]
struct KeptTableRow {
    key: u64,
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
    panes: Option<RecordPanes>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PaneDirection {
    Vertical,
    Horizontal,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
struct RecordPanes {
    direction: PaneDirection,
    keys: [u64; 2],
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PaneTarget {
    Buffer { key: u64 },
    Table { profile: String, table: String },
}

#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PaneAction {
    Split { direction: PaneDirection },
    Focus { forward: bool },
    Close,
    Reset,
    Beside { target: PaneTarget },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TabScope {
    All,
    FocusedPane,
}

/// One saved record, with a preferred editor and all its views in opening order.
#[derive(Debug, Deserialize)]
pub struct SharedTab {
    key: u64,
    members: Vec<u64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CloseReason {
    Tab,
    FocusedBuffer,
    UnusedView(Vec<SharedTab>),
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
    /// Each pane remembers the buffers shown there, in visit order.
    buffers: BufferState<GuiView, Vec<u64>>,
    next_key: u64,
    kept: Vec<KeptTableRow>,
    /// The place switching starts from: the tab last landed on.
    at: Option<u64>,
    /// Buffer keys, most recently visited last, for closing as helix does.
    visited: Vec<u64>,
    /// The sign-in these buffers belong to. Another person never sees them.
    sign_in: u64,
}

/// Retiring a duplicate editor leaves its tab open. If both editors were
/// shown in this pane, keep the position of the most recent visit.
fn merge_pane_history(history: &mut Vec<u64>, retired: u64, survivor: u64) {
    let Some(index) = history.iter().position(|&key| key == retired) else { return };
    if let Some(other) = history.iter().position(|&key| key == survivor) {
        history[index.max(other)] = survivor;
        history.remove(index.min(other));
    } else {
        history[index] = survivor;
    }
}

impl Default for Workspace {
    fn default() -> Self {
        Self {
            buffers: BufferState::new_with_pane_state(GuiView::Start, Vec::new()),
            next_key: 1,
            kept: Vec::new(),
            at: None,
            visited: Vec::new(),
            sign_in: 0,
        }
    }
}

impl Workspace {
    /// Keys keep counting, so a new buffer never takes an old one's editor state.
    fn clear(&mut self) {
        self.buffers = BufferState::new_with_pane_state(GuiView::Start, Vec::new());
        self.kept.clear();
        self.at = None;
        self.visited.clear();
    }

    /// Drops the buffers of whoever was signed in before.
    fn belong_to(&mut self, scope: &Scope) {
        if self.sign_in != scope.sign_in() {
            self.clear();
            self.sign_in = scope.sign_in();
        }
    }

    /// A buffer of a profile the person left stays open but hidden. Only its own profile may show it.
    fn check_shown(&self, key: u64, scope: &Scope) -> Result<(), String> {
        let record = self.record(key).ok_or_else(|| format!("No record buffer {key}"))?;
        Ok(scope.check(&record.profile)?)
    }

    /// What `pane` would open or show must belong to the scope.
    fn check_pane(&self, action: &PaneAction, scope: &Scope) -> Result<(), String> {
        match action {
            PaneAction::Split { .. } => self.active_key().map_or(Ok(()), |key| self.check_shown(key, scope)),
            PaneAction::Beside { target: PaneTarget::Buffer { key } } => self.check_shown(*key, scope),
            PaneAction::Beside { target: PaneTarget::Table { profile, .. } } => Ok(scope.check(profile.trim())?),
            PaneAction::Focus { .. } | PaneAction::Close | PaneAction::Reset => Ok(()),
        }
    }

    fn snapshot(&self) -> BuffersSnapshot {
        let record = |view: &GuiView| match view {
            GuiView::Record(record) => Some(record.clone()),
            GuiView::Start => None,
        };
        BuffersSnapshot {
            panes: self.panes(),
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

    /// The buffer's kept rows in the order they were opened.
    fn kept_for(&self, record: &RecordView) -> Vec<KeptEdits> {
        self.places_of(record)
            .filter_map(|kept| kept.edits.clone())
            .collect()
    }

    fn places_of<'a>(&'a self, record: &'a RecordView) -> impl Iterator<Item = &'a KeptTableRow> {
        self.kept
            .iter()
            .filter(|kept| kept.key == record.key)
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

    fn visit(&mut self) {
        if let Some(key) = self.active_key() {
            let remember = |history: &mut Vec<u64>| {
                history.retain(|visited| *visited != key);
                history.push(key);
            };
            remember(&mut self.visited);
            if let Some(pane) = self.buffers.workspace.active_pane_mut() {
                remember(&mut pane.state);
            }
        }
    }

    /// Leaving a row with edits: a row kept before gets its tab back in its
    /// old place, a new one goes last, like a newly opened helix buffer.
    fn keep(&mut self, key: u64, edits: KeptEdits) {
        if self.record(key).is_none() {
            return;
        }
        let at_shown_kept = self.at.is_some_and(|at| {
            self.kept
                .iter()
                .any(|kept| kept.key == key && kept.edits.is_none() && kept.opened == at)
        });
        // The buffer shows one row: a row it showed before is no longer on screen.
        self.kept
            .retain(|kept| kept.key != key || kept.edits.is_some() || kept.row == edits.row);
        if at_shown_kept {
            self.at = Some(key);
        }
        if let Some(kept) = self
            .kept
            .iter_mut()
            .find(|kept| kept.key == key && kept.row == edits.row)
        {
            kept.edits = Some(edits);
            return;
        }
        self.kept.push(KeptTableRow {
            key,
            row: edits.row.clone(),
            opened: self.next_key,
            edits: Some(edits),
        });
        self.next_key += 1;
    }

    /// The row is on screen again with its edits: its tab gives way to its
    /// buffer's tab but holds its place until saved, discarded or left clean.
    fn release(&mut self, key: u64, row: &RowKey) {
        self.kept
            .retain(|kept| kept.key != key || kept.edits.is_some() || kept.row == *row);
        if let Some(kept) = self
            .kept
            .iter_mut()
            .find(|kept| kept.key == key && kept.row == *row)
        {
            kept.edits = None;
        }
    }

    /// The restored kept row was saved, discarded or left clean: drop its
    /// hidden placeholder and return switching to the buffer's own tab if needed.
    fn forget_shown(&mut self, key: u64) {
        let at_shown_kept = self.at.is_some_and(|at| {
            self.kept
                .iter()
                .any(|kept| kept.key == key && kept.edits.is_none() && kept.opened == at)
        });
        self.kept
            .retain(|kept| kept.key != key || kept.edits.is_some());
        if at_shown_kept {
            self.at = Some(key);
        }
    }

    fn position(&self, key: u64) -> Option<usize> {
        self.buffers
            .history
            .iter()
            .position(|view| matches!(view, GuiView::Record(record) if record.key == key))
    }

    fn panes(&self) -> Option<RecordPanes> {
        let [first, second] = self.buffers.panes() else { return None };
        let (GuiView::Record(first), GuiView::Record(second)) = (&first.view, &second.view) else {
            return None;
        };
        let direction = match self.buffers.split_direction()? {
            PaneSplit::Vertical => PaneDirection::Vertical,
            PaneSplit::Horizontal => PaneDirection::Horizontal,
        };
        Some(RecordPanes { direction, keys: [first.key, second.key] })
    }

    fn pane_for(&self, key: u64) -> Option<PaneId> {
        self.buffers.panes().iter().find_map(|pane| {
            matches!(&pane.view, GuiView::Record(record) if record.key == key).then_some(pane.pane_id)
        })
    }

    fn pane(&mut self, action: PaneAction) -> Result<(), String> {
        match action {
            PaneAction::Split { direction } => {
                let split = match direction {
                    PaneDirection::Vertical => PaneSplit::Vertical,
                    PaneDirection::Horizontal => PaneSplit::Horizontal,
                };
                if self.buffers.is_split() {
                    self.buffers.workspace.split = Some(split);
                } else if let Some(GuiView::Record(record)) = self.buffers.get_active_view().cloned() {
                    self.buffers.split_active_pane(split);
                    self.create_table(&record.profile, &record.table);
                }
                return Ok(());
            }
            PaneAction::Beside { target } => {
                // Validate before changing focus. A request for the source itself
                // gets an independent editor, just as a plain split does.
                let target = match target {
                    PaneTarget::Buffer { key } => {
                        let record = self.record(key).ok_or_else(|| format!("No record buffer {key}"))?;
                        if self.active_key() == Some(key) {
                            PaneTarget::Table { profile: record.profile.clone(), table: record.table.clone() }
                        } else {
                            PaneTarget::Buffer { key }
                        }
                    }
                    PaneTarget::Table { profile, table } => PaneTarget::Table {
                        profile: required(profile, "profile")?,
                        table: required(table, "table")?,
                    },
                };
                if self.buffers.is_split() {
                    self.buffers.focus_next_pane(FocusWrap::Wrap);
                } else if self.active_key().is_some() {
                    self.buffers.split_active_pane(PaneSplit::Vertical);
                }
                match target {
                    PaneTarget::Buffer { key } => return self.activate(key, None),
                    PaneTarget::Table { profile, table } => self.create_table(&profile, &table),
                }
                return Ok(());
            }
            PaneAction::Focus { forward } => {
                let changed = if forward {
                    self.buffers.focus_next_pane(FocusWrap::Wrap)
                } else {
                    self.buffers.focus_previous_pane(FocusWrap::Wrap)
                };
                if !changed {
                    return Ok(());
                }
            }
            PaneAction::Close => {
                if !self.buffers.close_active_pane() {
                    return Ok(());
                }
            }
            PaneAction::Reset => {
                // A profile change keeps the selected tab and drops only its layout.
                if self.buffers.focus_next_pane(FocusWrap::Wrap) {
                    self.buffers.close_active_pane();
                }
                return Ok(());
            }
        }
        self.at = self.active_key();
        self.visit();
        Ok(())
    }

    fn activate_index(&mut self, index: usize) {
        if let GuiView::Record(record) = &self.buffers.history[index]
            && let Some(pane) = self.pane_for(record.key)
        {
            self.buffers.focus_pane(pane);
            return;
        }
        self.buffers.active_index = index;
        self.buffers.sync_active_pane_to_active_buffer();
    }

    /// Reuse the active or a hidden editor. Navigating the focused pane must
    /// never send a different record or a carried new entry to its sibling.
    fn open_table(&mut self, profile: &str, table: &str, protected: &[u64]) {
        let shows = |view: &GuiView| {
            matches!(view, GuiView::Record(record) if record.profile == profile
                && record.table == table && !protected.contains(&record.key))
        };
        if self.buffers.get_active_view().is_some_and(shows) {
            return;
        }
        if let Some(index) = self.buffers.history.iter().position(|view| {
            shows(view) && matches!(view, GuiView::Record(record) if self.pane_for(record.key).is_none())
        }) {
            self.activate_index(index);
            self.at = self.active_key();
            self.visit();
            return;
        }
        self.create_table(profile, table);
    }

    fn create_table(&mut self, profile: &str, table: &str) {
        let view = GuiView::Record(RecordView {
            key: self.next_key,
            profile: profile.to_owned(),
            table: table.to_owned(),
        });
        self.next_key += 1;
        if self.buffers.history == [GuiView::Start] {
            self.buffers = BufferState::new_with_pane_state(view, Vec::new());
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
    /// helix's `gn`/`gp` go through its buffers. Skip the sibling only when
    /// both panes are visible. A kept row returns to its own buffer.
    fn switch(
        &mut self,
        forward: bool,
        scope: TabScope,
        shared: &[SharedTab],
        visible: impl Fn(&RecordView) -> bool,
    ) -> Option<RowKey> {
        let mut places = self.places();
        // Keep the first slot in the tab strip even when a later editor has
        // focus. Kept drafts retain their own slots and their original owner.
        places.retain_mut(|place| {
            if place.row.is_some() {
                return true;
            }
            let Some(tab) = shared.iter().find(|tab| tab.members.contains(&place.key)) else {
                return true;
            };
            if tab.members.first() != Some(&place.key) {
                return false;
            }
            place.key = tab.key;
            place.opened = tab.key;
            true
        });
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
                    && (scope == TabScope::All || place.key == active || self.pane_for(place.key).is_none())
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

    fn close_views(
        &mut self,
        keys: &[u64],
        reason: CloseReason,
        visible: impl Fn(&RecordView) -> bool,
    ) -> Result<(), String> {
        if let CloseReason::FocusedBuffer = &reason {
            let [key] = keys else { return Err("Closing a focused buffer requires exactly one key".into()) };
            if self.active_key() != Some(*key) || !self.record(*key).is_some_and(&visible) {
                return Ok(());
            }
            // Replacing the editor first makes closing it a hidden-buffer removal.
            // If this pane has no other available buffer, close its pane as usual.
            if self.buffers.is_split()
                && let Some(pane) = self.buffers.workspace.active_pane()
                && let Some(previous) = pane.state.iter().rev().copied().find(|candidate| {
                    self.pane_for(*candidate).is_none() && self.record(*candidate).is_some_and(&visible)
                })
            {
                self.activate(previous, None)?;
            }
            return self.close(*key, visible);
        }
        for &key in keys {
            if self.record(key).is_none() {
                continue;
            }
            if let CloseReason::UnusedView(shared) = &reason {
                if self.pane_for(key).is_some() || self.kept.iter().any(|row| row.key == key && row.edits.is_some()) {
                    continue;
                }
                let Some(tab) = shared.iter().find(|tab| tab.members.contains(&key)) else { continue };
                if tab.key == key || self.record(tab.key).is_none() {
                    continue;
                }
                for pane in &mut self.buffers.workspace.panes {
                    merge_pane_history(&mut pane.state, key, tab.key);
                }
            }
            self.close(key, &visible)?;
        }
        Ok(())
    }

    /// Closes any buffer and drops its kept rows. The active one stays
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
        for pane in &mut self.buffers.workspace.panes {
            pane.state.retain(|visited| *visited != key);
        }
        self.kept.retain(|kept| kept.key != key);
        if self.buffers.is_split() {
            if let Some(pane) = self.pane_for(key) {
                self.buffers.close_pane(pane);
            }
            // Removing a hidden tab must not replace either visible editor.
            self.buffers.history.remove(index);
            self.buffers.sync_active_history_to_active_pane();
        } else {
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
            self.activate_index(index);
            self.buffers.close_active_buffer(GuiView::Start);
            if let Some(index) = next.and_then(|next| self.position(next)) {
                self.activate_index(index);
            }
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
    state: &AppState,
    change: impl FnOnce(&mut Workspace, &Scope) -> Result<(), String>,
) -> Result<BuffersSnapshot, String> {
    let scope = state.active_profile.scope();
    let mut workspace = lock_state(&buffers.0, "record buffers")?;
    workspace.belong_to(&scope);
    change(&mut workspace, &scope)?;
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
    buffers: State<'_, RecordBuffers>,
    state: State<'_, AppState>,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, &state, |_, _| Ok(()))
}

#[tauri::command]
pub fn buffers_open_table(
    buffers: State<'_, RecordBuffers>,
    state: State<'_, AppState>,
    profile: String,
    table: String,
    protected: Vec<u64>,
) -> Result<BuffersSnapshot, String> {
    let profile = required(profile, "profile")?;
    let table = required(table, "table")?;
    with_workspace(&buffers, &state, |workspace, _| {
        workspace.open_table(&profile, &table, &protected);
        Ok(())
    })
}

#[tauri::command]
pub fn buffers_pane(
    buffers: State<'_, RecordBuffers>,
    state: State<'_, AppState>,
    action: PaneAction,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, &state, |workspace, scope| {
        workspace.check_pane(&action, scope)?;
        workspace.pane(action)
    })
}

#[tauri::command]
pub fn buffers_activate(
    buffers: State<'_, RecordBuffers>,
    state: State<'_, AppState>,
    key: u64,
    row: Option<RowKey>,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, &state, |workspace, scope| {
        workspace.check_shown(key, scope)?;
        workspace.activate(key, row.as_ref())
    })
}

/// Buffers of profiles outside the active one are hidden, so they are skipped.
#[tauri::command]
pub fn buffers_switch(
    buffers: State<'_, RecordBuffers>,
    state: State<'_, AppState>,
    forward: bool,
    scope: TabScope,
    shared: Vec<SharedTab>,
) -> Result<BufferSwitch, String> {
    let active = state.active_profile.scope();
    let mut workspace = lock_state(&buffers.0, "record buffers")?;
    workspace.belong_to(&active);
    let open = workspace.switch(forward, scope, &shared, |record| active.contains(&record.profile));
    Ok(BufferSwitch {
        snapshot: workspace.snapshot(),
        open,
    })
}

#[tauri::command]
pub fn buffers_keep_row(
    buffers: State<'_, RecordBuffers>,
    state: State<'_, AppState>,
    key: u64,
    edits: KeptEdits,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, &state, |workspace, _| {
        workspace.keep(key, edits);
        Ok(())
    })
}

#[tauri::command]
pub fn buffers_release_row(
    buffers: State<'_, RecordBuffers>,
    state: State<'_, AppState>,
    key: u64,
    row: RowKey,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, &state, |workspace, _| {
        workspace.release(key, &row);
        Ok(())
    })
}

#[tauri::command]
pub fn buffers_forget_shown(
    buffers: State<'_, RecordBuffers>,
    state: State<'_, AppState>,
    key: u64,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, &state, |workspace, _| {
        workspace.forget_shown(key);
        Ok(())
    })
}

/// Throwing away the whole workspace's unsaved work drops every kept row.
#[tauri::command]
pub fn buffers_drop_kept(
    buffers: State<'_, RecordBuffers>,
    state: State<'_, AppState>,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, &state, |workspace, _| {
        workspace.kept.clear();
        workspace.at = workspace.active_key();
        Ok(())
    })
}

#[tauri::command]
pub fn buffers_close(
    buffers: State<'_, RecordBuffers>,
    state: State<'_, AppState>,
    keys: Vec<u64>,
    reason: CloseReason,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, &state, |workspace, scope| {
        workspace.close_views(&keys, reason, |record| scope.contains(&record.profile))
    })
}

#[tauri::command]
pub fn buffers_clear(
    buffers: State<'_, RecordBuffers>,
    state: State<'_, AppState>,
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, &state, |workspace, _| {
        workspace.clear();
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
            "total": { "intent": "manual", "baseline": "automatic", "actual": "15", "given": true },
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
        workspace.open_table("p", "invoices", &[]);
        workspace.open_table("p", "items", &[]);
        workspace.open_table("p", "invoices", &[]);
        assert_eq!(keys(&workspace), (vec![1, 2], Some(1)));
        workspace.open_table("q", "invoices", &[]);
        assert_eq!(keys(&workspace), (vec![1, 2, 3], Some(3)));
    }

    #[test]
    fn switching_wraps_and_skips_hidden_profiles() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a", &[]);
        workspace.open_table("q", "b", &[]);
        workspace.open_table("p", "c", &[]);
        let shown = |record: &RecordView| record.profile == "p";
        workspace.switch(true, TabScope::All, &[], shown);
        assert_eq!(workspace.snapshot().active, Some(1));
        workspace.switch(false, TabScope::All, &[], shown);
        assert_eq!(workspace.snapshot().active, Some(3));
        workspace.switch(true, TabScope::All, &[], |_| false);
        assert_eq!(workspace.snapshot().active, Some(3));
    }

    #[test]
    fn closing_keeps_the_active_buffer_and_the_last_returns_to_start() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a", &[]);
        workspace.open_table("p", "b", &[]);
        workspace.open_table("p", "c", &[]);
        let all = |_: &RecordView| true;
        workspace.close(1, all).unwrap();
        assert_eq!(keys(&workspace), (vec![2, 3], Some(3)));
        workspace.close(3, all).unwrap();
        assert_eq!(keys(&workspace), (vec![2], Some(2)));
        workspace.close(2, all).unwrap();
        assert_eq!(keys(&workspace), (vec![], None));
        workspace.open_table("p", "d", &[]);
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
    fn split_focus_and_pane_close_keep_both_tabs_and_drafts() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a", &[]);
        workspace.pane(PaneAction::Split { direction: PaneDirection::Vertical }).unwrap();
        assert_eq!(keys(&workspace), (vec![1, 2], Some(2)));
        assert_eq!(workspace.panes().unwrap().keys, [1, 2]);
        workspace.keep(2, kept(5, 1));
        workspace.pane(PaneAction::Split { direction: PaneDirection::Horizontal }).unwrap();
        assert_eq!(workspace.panes(), Some(RecordPanes {
            direction: PaneDirection::Horizontal, keys: [1, 2],
        }));
        workspace.pane(PaneAction::Focus { forward: true }).unwrap();
        assert_eq!(workspace.active_key(), Some(1));
        workspace.pane(PaneAction::Focus { forward: false }).unwrap();
        assert_eq!(workspace.active_key(), Some(2));
        workspace.pane(PaneAction::Close).unwrap();
        assert_eq!(workspace.panes(), None);
        assert_eq!(keys(&workspace), (vec![1, 2], Some(1)));
        assert_eq!(workspace.snapshot().buffers[1].kept, vec![kept(5, 1)]);
    }

    #[test]
    fn tab_switching_uses_the_shared_slot_even_when_the_second_editor_is_focused() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "orders", &[]);
        workspace.open_table("p", "customers", &[]);
        workspace.activate(1, None).unwrap();
        workspace.pane(PaneAction::Split { direction: PaneDirection::Vertical }).unwrap();
        let shared = [SharedTab { key: 3, members: vec![1, 3] }];
        assert_eq!(workspace.panes().unwrap().keys, [1, 3]);
        workspace.switch(true, TabScope::All, &shared, |_| true);
        assert_eq!(workspace.panes().unwrap().keys, [1, 2]);
        assert_eq!(workspace.active_key(), Some(2));
        let shared = [SharedTab { key: 1, members: vec![1, 3] }];
        workspace.switch(false, TabScope::FocusedPane, &shared, |_| true);
        assert_eq!(workspace.active_key(), Some(2));
        workspace.switch(false, TabScope::All, &shared, |_| true);
        assert_eq!(workspace.active_key(), Some(1));
    }

    #[test]
    fn leaving_a_shared_pane_releases_only_hidden_views_without_kept_edits() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "orders", &[]);
        workspace.pane(PaneAction::Split { direction: PaneDirection::Vertical }).unwrap();
        let unused = || CloseReason::UnusedView(vec![SharedTab { key: 1, members: vec![1, 2] }]);
        workspace.close_views(&[1, 2], unused(), |_| true).unwrap();
        assert_eq!(keys(&workspace), (vec![1, 2], Some(2)));
        workspace.keep(2, kept(5, 1));
        workspace.pane(PaneAction::Close).unwrap();
        workspace.close_views(&[2], unused(), |_| true).unwrap();
        assert_eq!(workspace.snapshot().buffers[1].kept, vec![kept(5, 1)]);
        workspace.release(2, &RowKey::Record { id: 5 });
        workspace.forget_shown(2);
        workspace.close_views(&[2], unused(), |_| true).unwrap();
        assert_eq!(keys(&workspace), (vec![1], Some(1)));
    }

    #[test]
    fn closing_after_a_shared_view_is_retired_restores_the_surviving_tab() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "orders", &[]);
        workspace.pane(PaneAction::Split { direction: PaneDirection::Vertical }).unwrap();
        workspace.open_table("p", "customers", &[]);
        let unused = serde_json::from_value(serde_json::json!({
            "unusedView": [{ "key": 1, "members": [1, 2] }]
        })).unwrap();
        workspace.close_views(&[2], unused, |_| true).unwrap();
        assert_eq!(workspace.panes().unwrap().keys, [1, 3]);

        workspace.activate(1, None).unwrap();
        workspace.open_table("p", "invoices", &[]);
        workspace.activate(3, None).unwrap();
        workspace.close_views(&[3], CloseReason::FocusedBuffer, |_| true).unwrap();
        assert_eq!(workspace.panes().unwrap().keys, [4, 1]);
        assert_eq!(keys(&workspace), (vec![1, 4], Some(1)));
    }

    #[test]
    fn merging_shared_editors_keeps_the_latest_visit_in_each_pane() {
        for mut history in [vec![1, 3, 2, 4], vec![2, 3, 1, 4]] {
            merge_pane_history(&mut history, 2, 1);
            assert_eq!(history, [3, 1, 4]);
        }
        let mut unrelated = vec![3, 4];
        merge_pane_history(&mut unrelated, 2, 1);
        assert_eq!(unrelated, [3, 4]);
    }

    #[test]
    fn closing_focused_buffers_retraces_their_pane_then_closes_it() {
        for direction in [PaneDirection::Vertical, PaneDirection::Horizontal] {
            let mut workspace = Workspace::default();
            workspace.open_table("p", "customers", &[]);
            workspace.open_table("p", "orders", &[]);
            workspace.pane(PaneAction::Beside {
                target: PaneTarget::Table { profile: "p".into(), table: "stock".into() },
            }).unwrap();
            workspace.pane(PaneAction::Split { direction }).unwrap();
            workspace.open_table("p", "items", &[]);
            workspace.open_table("p", "prices", &[]);
            workspace.activate(4, None).unwrap();
            workspace.activate(2, None).unwrap();
            workspace.open_table("p", "invoices", &[]);
            workspace.activate(4, None).unwrap();

            for (closing, previous) in [(4, 5), (5, 3)] {
                workspace.close_views(&[closing], CloseReason::FocusedBuffer, |_| true).unwrap();
                assert_eq!(workspace.panes(), Some(RecordPanes { direction, keys: [6, previous] }));
                assert_eq!(workspace.active_key(), Some(previous));
            }
            // Both hidden tabs belong to the other pane.
            workspace.close_views(&[3], CloseReason::FocusedBuffer, |_| true).unwrap();
            assert_eq!(workspace.panes(), None);
            assert_eq!(keys(&workspace), (vec![1, 2, 6], Some(6)));
        }
    }

    #[test]
    fn closing_in_the_first_pane_skips_closed_hidden_and_sibling_buffers() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "orders", &[]);
        workspace.open_table("p", "items", &[]);
        workspace.open_table("p", "closed", &[]);
        workspace.open_table("q", "another profile", &[]);
        workspace.open_table("p", "customers", &[]);
        workspace.pane(PaneAction::Beside { target: PaneTarget::Buffer { key: 2 } }).unwrap();
        workspace.keep(2, kept(7, 1));
        workspace.close(3, |_| true).unwrap();
        workspace.activate(5, None).unwrap();

        let shown = |record: &RecordView| record.profile == "p";
        workspace.close_views(&[5], CloseReason::FocusedBuffer, shown).unwrap();
        assert_eq!(workspace.panes().unwrap().keys, [1, 2]);
        assert_eq!(keys(&workspace), (vec![1, 2, 4], Some(1)));
        assert_eq!(workspace.snapshot().buffers[1].kept, vec![kept(7, 1)]);
    }

    #[test]
    fn closing_a_focused_buffer_rejects_stale_focus_and_preserves_a_shared_sibling() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "orders", &[]);
        workspace.pane(PaneAction::Split { direction: PaneDirection::Vertical }).unwrap();
        let before = workspace.snapshot();
        workspace.close_views(&[1], CloseReason::FocusedBuffer, |_| true).unwrap();
        assert_eq!(workspace.snapshot(), before);
        workspace.close_views(&[2], CloseReason::FocusedBuffer, |_| true).unwrap();
        assert_eq!(workspace.panes(), None);
        assert_eq!(keys(&workspace), (vec![1], Some(1)));
    }

    #[test]
    fn closing_a_shared_tab_closes_both_views_and_preserves_the_other_tabs() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "customers", &[]);
        workspace.open_table("p", "orders", &[]);
        workspace.pane(PaneAction::Split { direction: PaneDirection::Horizontal }).unwrap();
        workspace.close_views(&[2, 3], CloseReason::Tab, |_| true).unwrap();
        assert_eq!(workspace.panes(), None);
        assert_eq!(keys(&workspace), (vec![1], Some(1)));
    }

    #[test]
    fn compact_tabs_can_reach_both_panes_and_restore_the_split() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "orders", &[]);
        workspace.pane(PaneAction::Split { direction: PaneDirection::Vertical }).unwrap();
        let layout = workspace.panes().unwrap();
        assert_eq!(workspace.active_key(), Some(2));
        workspace.switch(true, TabScope::All, &[], |_| true);
        assert_eq!(workspace.active_key(), Some(1));
        workspace.switch(false, TabScope::All, &[], |_| true);
        assert_eq!(workspace.active_key(), Some(2));
        assert_eq!(workspace.panes().unwrap(), layout);
        workspace.switch(true, TabScope::FocusedPane, &[], |_| true);
        assert_eq!(workspace.active_key(), Some(2));
    }

    #[test]
    fn cycling_skips_the_sibling_and_its_kept_rows_in_both_directions() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a", &[]);
        workspace.keep(1, kept(5, 1));
        workspace.open_table("p", "b", &[]);
        workspace.activate(1, None).unwrap();
        workspace.pane(PaneAction::Split { direction: PaneDirection::Vertical }).unwrap();
        assert_eq!(workspace.panes().unwrap().keys, [1, 4]);
        assert_eq!(workspace.switch(true, TabScope::FocusedPane, &[], |_| true), None);
        assert_eq!(workspace.panes().unwrap().keys, [1, 3]);
        assert_eq!(workspace.active_key(), Some(3));
        assert_eq!(workspace.switch(false, TabScope::FocusedPane, &[], |_| true), None);
        assert_eq!(workspace.panes().unwrap().keys, [1, 4]);
        assert_eq!(workspace.active_key(), Some(4));
        workspace.activate(1, None).unwrap();
        assert_eq!(workspace.panes().unwrap().keys, [1, 4]);
        assert_eq!(workspace.switch(true, TabScope::FocusedPane, &[], |_| true), Some(RowKey::Record { id: 5 }));
    }

    #[test]
    fn same_table_buffers_isolate_kept_rows_and_restored_places() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a", &[]);
        workspace.pane(PaneAction::Split { direction: PaneDirection::Vertical }).unwrap();
        let row = RowKey::Record { id: 5 };
        let mut left = kept(5, 1);
        let mut right = kept(5, 2);
        left.draft.values.insert("memo".into(), "left".into());
        right.draft.values.insert("memo".into(), "right".into());
        workspace.keep(1, left.clone());
        workspace.keep(2, right.clone());
        workspace.release(1, &row);
        assert!(workspace.snapshot().buffers[0].kept.is_empty());
        assert_eq!(workspace.snapshot().buffers[1].kept, vec![right.clone()]);
        workspace.forget_shown(2);
        workspace.keep(1, left.clone());
        assert_eq!(workspace.snapshot().tabs[2], Tab::Kept { key: 1, row });
        assert_eq!(workspace.snapshot().buffers[0].kept, vec![left]);
        workspace.close(1, |_| true).unwrap();
        assert_eq!(workspace.panes(), None);
        assert_eq!(keys(&workspace), (vec![2], Some(2)));
        assert_eq!(workspace.snapshot().buffers[0].kept, vec![right]);
    }

    #[test]
    fn opening_beside_and_closing_tabs_preserve_the_source_pane() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a", &[]);
        workspace.open_table("p", "b", &[]);
        workspace.pane(PaneAction::Beside { target: PaneTarget::Buffer { key: 1 } }).unwrap();
        assert_eq!(workspace.panes().unwrap().keys, [2, 1]);
        assert_eq!(workspace.active_key(), Some(1));
        workspace.pane(PaneAction::Beside {
            target: PaneTarget::Table { profile: "p".into(), table: "a".into() },
        }).unwrap();
        assert_eq!(workspace.panes().unwrap().keys, [3, 1]);
        workspace.close(2, |_| true).unwrap();
        assert_eq!(workspace.panes().unwrap().keys, [3, 1]);
        assert_eq!(workspace.active_key(), Some(3));
        workspace.close(3, |_| true).unwrap();
        assert_eq!(keys(&workspace), (vec![1], Some(1)));
        assert_eq!(workspace.panes(), None);
    }

    #[test]
    fn opening_a_table_avoids_the_sibling_and_profile_reset_only_collapses_the_layout() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a", &[]);
        workspace.pane(PaneAction::Split { direction: PaneDirection::Vertical }).unwrap();
        workspace.open_table("p", "b", &[]);
        workspace.close(2, |_| true).unwrap();
        workspace.open_table("p", "a", &[]);
        assert_eq!(workspace.panes().unwrap().keys, [1, 4]);
        workspace.open_table("p", "a", &[4]);
        assert_eq!(workspace.panes().unwrap().keys, [1, 5]);
        workspace.pane(PaneAction::Reset).unwrap();
        assert_eq!(workspace.panes(), None);
        assert_eq!(keys(&workspace), (vec![1, 3, 4, 5], Some(5)));
    }

    #[test]
    fn closing_the_active_buffer_returns_to_the_visible_one_visited_before() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a", &[]);
        workspace.open_table("p", "b", &[]);
        workspace.open_table("q", "hidden", &[]);
        workspace.open_table("p", "c", &[]);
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
        workspace.open_table("p", "a", &[]);
        workspace.open_table("p", "b", &[]);
        workspace.activate(1, None).unwrap();
        workspace.keep(1, kept(9, 9));
        workspace.keep(1, KeptEdits { row: RowKey::New, position: 11, draft: RowDraft::default() });
        workspace.open_table("p", "c", &[]);
        workspace.activate(1, None).unwrap();
        workspace.keep(1, kept(5, 5));
        let row = |id| Tab::Kept { key: 1, row: RowKey::Record { id } };
        let new = Tab::Kept { key: 1, row: RowKey::New };
        let buffer = |key| Tab::Buffer { key };
        assert_eq!(workspace.snapshot().tabs, vec![buffer(1), buffer(2), row(9), new.clone(), buffer(5), row(5)]);
        let shown = |_: &RecordView| true;
        assert_eq!(workspace.switch(true, TabScope::All, &[], shown), None);
        assert_eq!(workspace.snapshot().active, Some(2));
        assert_eq!(workspace.switch(true, TabScope::All, &[], shown), Some(RowKey::Record { id: 9 }));
        assert_eq!(workspace.snapshot().active, Some(1));
        // Showing the row hides its tab; switching goes on from its place.
        workspace.release(1, &RowKey::Record { id: 9 });
        assert_eq!(workspace.switch(true, TabScope::All, &[], shown), Some(RowKey::New));
        // Leaving row 9 with edits again puts its tab back where it was.
        workspace.keep(1, kept(9, 9));
        workspace.release(1, &RowKey::New);
        assert_eq!(workspace.snapshot().tabs, vec![buffer(1), buffer(2), row(9), buffer(5), row(5)]);
        assert_eq!(workspace.switch(false, TabScope::All, &[], shown), Some(RowKey::Record { id: 9 }));
        assert_eq!(workspace.switch(false, TabScope::All, &[], shown), None);
        assert_eq!(workspace.snapshot().active, Some(2));
    }

    #[test]
    fn switching_from_a_kept_row_skips_its_own_active_buffer_and_forgetting_resets_place() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a", &[]);
        workspace.keep(1, kept(9, 9));
        workspace.open_table("p", "b", &[]);
        workspace.open_table("p", "c", &[]);
        let shown = |_: &RecordView| true;
        // Landing on a:9 right after a(1), then pressing previous must skip a(1) and wrap to c(4).
        workspace.activate(3, None).unwrap();
        assert_eq!(workspace.switch(false, TabScope::All, &[], shown), Some(RowKey::Record { id: 9 }));
        workspace.release(1, &RowKey::Record { id: 9 });
        assert_eq!(workspace.switch(false, TabScope::All, &[], shown), None);
        assert_eq!(workspace.snapshot().active, Some(4));

        // Saving or discarding a restored kept row forgets its hidden placeholder and returns to a(1).
        workspace.activate(1, Some(&RowKey::Record { id: 9 })).unwrap();
        workspace.release(1, &RowKey::Record { id: 9 });
        workspace.forget_shown(1);
        assert_eq!(workspace.switch(true, TabScope::All, &[], shown), None);
        assert_eq!(workspace.snapshot().active, Some(3));
    }

    #[test]
    fn keeping_dirty_row_during_same_table_switch_preserves_target_place() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a", &[]);
        workspace.keep(1, kept(9, 9));
        workspace.open_table("p", "b", &[]);
        workspace.activate(1, None).unwrap();
        let shown = |_: &RecordView| true;
        // Switch from a(1) onto a:9(2); React then keeps row 10 before release(9) runs.
        assert_eq!(workspace.switch(true, TabScope::All, &[], shown), Some(RowKey::Record { id: 9 }));
        workspace.keep(1, kept(10, 10));
        assert_eq!(workspace.at, Some(2));
        workspace.release(1, &RowKey::Record { id: 9 });
        assert_eq!(workspace.switch(true, TabScope::All, &[], shown), None);
        assert_eq!(workspace.snapshot().active, Some(3));
    }

    #[test]
    fn keeping_again_replaces_and_closing_drops_the_tables_kept_rows() {
        let mut workspace = Workspace::default();
        workspace.open_table("p", "a", &[]);
        workspace.open_table("p", "b", &[]);
        workspace.keep(1, kept(5, 5));
        workspace.keep(1, kept(5, 4));
        workspace.keep(2, kept(7, 7));
        assert_eq!(workspace.snapshot().buffers[0].kept, vec![kept(5, 4)]);
        workspace.release(1, &RowKey::Record { id: 5 });
        assert_eq!(workspace.snapshot().buffers[0].kept, vec![]);
        workspace.keep(1, kept(5, 5));
        assert_eq!(workspace.snapshot().tabs[2], Tab::Kept { key: 1, row: RowKey::Record { id: 5 } });
        workspace.close(1, |_| true).unwrap();
        workspace.open_table("p", "a", &[]);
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

    fn signed_in(active: &profile_scope::ActiveProfile, user_id: &str) -> Scope {
        active.signed_in(profile_scope::Owner { server_id: "server".into(), user_id: user_id.into() })
    }

    #[test]
    fn a_buffer_of_a_left_profile_stays_open_but_cannot_be_shown() {
        let active = profile_scope::ActiveProfile::default();
        signed_in(&active, "ana");
        let mut workspace = Workspace::default();
        workspace.open_table("y2025", "bills", &[]);
        workspace.open_table("global", "units", &[]);
        let scope = active.select("y2026").unwrap();
        workspace.belong_to(&scope);
        assert_eq!(keys(&workspace).0, Vec::<u64>::new(), "buffers of nobody are dropped at sign-in");

        workspace.open_table("y2025", "bills", &[]);
        workspace.open_table("global", "units", &[]);
        assert!(workspace.check_shown(3, &scope).is_err());
        assert!(workspace.check_shown(4, &scope).is_ok());
        assert!(workspace.check_pane(&PaneAction::Beside { target: PaneTarget::Buffer { key: 3 } }, &scope).is_err());
        let other = PaneTarget::Table { profile: "y2025".into(), table: "bills".into() };
        assert!(workspace.check_pane(&PaneAction::Beside { target: other }, &scope).is_err());
        assert!(workspace.check_pane(&PaneAction::Split { direction: PaneDirection::Vertical }, &scope).is_ok());

        let back = active.select("y2025").unwrap();
        workspace.belong_to(&back);
        assert!(workspace.check_shown(3, &back).is_ok(), "a switch keeps the buffers");
        assert!(workspace.check_shown(3, &active.select("global").unwrap()).is_err());
    }

    #[test]
    fn another_person_starts_without_buffers_and_the_same_one_keeps_them() {
        let active = profile_scope::ActiveProfile::default();
        let mut workspace = Workspace::default();
        workspace.belong_to(&signed_in(&active, "ana"));
        workspace.open_table("global", "units", &[]);
        workspace.belong_to(&signed_in(&active, "ana"));
        assert_eq!(keys(&workspace).0, vec![1]);
        workspace.belong_to(&signed_in(&active, "ben"));
        assert_eq!(keys(&workspace).0, Vec::<u64>::new());
        workspace.open_table("global", "units", &[]);
        assert_eq!(keys(&workspace).0, vec![2], "a key is never used twice");
        active.signed_out();
        workspace.belong_to(&active.scope());
        assert_eq!(keys(&workspace).0, Vec::<u64>::new());
    }
}
