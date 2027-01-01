use super::{KEPT_LOG_FILES, open_log_file, subscriber};
use std::path::PathBuf;

/// An app state directory, removed when the test ends.
struct StateDir(PathBuf);

impl StateDir {
    fn new() -> Self {
        let id = uuid::Uuid::new_v4();
        let path = std::env::temp_dir().join(format!("kompress-logging-{id}"));
        std::fs::create_dir(&path).unwrap();
        Self(path)
    }

    fn logs(&self) -> PathBuf {
        self.0.join("logs")
    }

    fn log_files(&self) -> Vec<PathBuf> {
        std::fs::read_dir(self.logs())
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .filter(|path| path.extension().is_some_and(|ext| ext == "log"))
            .collect()
    }
}

impl Drop for StateDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn only_own_events_from_info_up_reach_the_log_file() {
    let state_dir = StateDir::new();
    let file = open_log_file(&state_dir.0).unwrap();
    tracing::subscriber::with_default(subscriber(Some(file)), || {
        tracing::info!("page load");
        tracing::warn!(target: "kompress_app::ssh_tunnel", "host key not stored");
        tracing::debug!("own detail");
        tracing::debug!(target: "kompress_app::ssh_tunnel", "tunnel detail");
        tracing::debug!(target: "tui_pages::command::resolver", "typed command");
        tracing::info!(target: "h2::codec", "authorization header");
        tracing::error!(target: "tonic::transport", "request body");
    });

    let files = state_dir.log_files();
    assert_eq!(files.len(), 1, "{files:?}");
    let log = std::fs::read_to_string(&files[0]).unwrap();
    let lines: Vec<&str> = log.lines().collect();
    assert_eq!(lines.len(), 2, "{log}");
    assert!(lines[0].ends_with(": page load"), "{log}");
    assert!(lines[1].ends_with(": host key not stored"), "{log}");
}

#[test]
fn events_are_recorded_without_a_log_file() {
    tracing::subscriber::with_default(subscriber(None), || {
        assert!(tracing::enabled!(tracing::Level::INFO));
        assert!(!tracing::enabled!(tracing::Level::DEBUG));
    });
}

#[test]
fn opening_the_log_removes_only_the_oldest_log_files() {
    let state_dir = StateDir::new();
    std::fs::create_dir(state_dir.logs()).unwrap();
    for day in 1..=KEPT_LOG_FILES + 3 {
        let name = format!("client-diagnostics.2026-01-{day:02}.log");
        std::fs::write(state_dir.logs().join(name), "old").unwrap();
    }
    let note = state_dir.logs().join("note.txt");
    std::fs::write(&note, "mine").unwrap();

    open_log_file(&state_dir.0).unwrap();

    assert_eq!(state_dir.log_files().len(), KEPT_LOG_FILES);
    assert!(note.exists());
}

#[cfg(unix)]
#[test]
fn only_the_user_can_read_the_log_directory() {
    use std::os::unix::fs::PermissionsExt;

    let state_dir = StateDir::new();
    open_log_file(&state_dir.0).unwrap();

    let metadata = std::fs::metadata(state_dir.logs()).unwrap();
    assert_eq!(metadata.permissions().mode() & 0o777, 0o700);
}
