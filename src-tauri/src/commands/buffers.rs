//! Record buffers of the GUI, kept in the same `tui_pages::BufferState` the TUI
//! uses. React only draws them; opening, switching and closing happen here.

use std::sync::Mutex;

use serde::Serialize;
use tui_pages::{BufferState, FocusWrap};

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

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuffersSnapshot {
    buffers: Vec<RecordView>,
    active: Option<u64>,
}

#[derive(Debug)]
struct Workspace {
    buffers: BufferState<GuiView>,
    next_key: u64,
}

impl Default for Workspace {
    fn default() -> Self {
        Self {
            buffers: BufferState::new(GuiView::Start),
            next_key: 1,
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
            buffers: self.buffers.history.iter().filter_map(record).collect(),
            active: self
                .buffers
                .get_active_view()
                .and_then(record)
                .map(|record| record.key),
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

    /// Next or previous buffer, skipping buffers that are not `visible`.
    fn switch(&mut self, forward: bool, visible: impl Fn(&RecordView) -> bool) {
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

    /// Closes any buffer; the active one stays active unless it is the one closed.
    fn close(&mut self, key: u64) -> Result<(), String> {
        let active = self.snapshot().active.filter(|active| *active != key);
        self.activate(key)?;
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
) -> Result<BuffersSnapshot, String> {
    with_workspace(&buffers, |workspace| {
        workspace.switch(forward, |record| profiles.contains(&record.profile));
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
    // Keys keep counting, so a new buffer never takes an old one's drafts.
    with_workspace(&buffers, |workspace| {
        workspace.buffers = BufferState::new(GuiView::Start);
        Ok(())
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn keys(workspace: &Workspace) -> (Vec<u64>, Option<u64>) {
        let snapshot = workspace.snapshot();
        (
            snapshot.buffers.iter().map(|record| record.key).collect(),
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
}
